const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const os = require("os");
const pool = require("./db");
const { loadModel, mp3ToSamples, transcribeTask, addLog } = require("./transcribe");

const port = Number(process.argv[2]) || 3001;
const MAX_FILE_MB = 10;
const MAX_AUDIO_SECONDS = 300;
const MAX_ACTIVE_TASKS = 1;
const MAX_STORED_TASKS = 20;

const app = express();
app.use(express.json());

app.use((req, res, next) => {
  res.setHeader("X-Server", port);
  next();
});

let waiting = [];
let busy = false;

async function runNext() {
  if (busy || waiting.length === 0) {
    return;
  }
  busy = true;
  const job = waiting.shift();
  try {
    await transcribeTask(job.id, job.samples);
  } catch (err) {
    await pool.query("UPDATE tasks SET status = 'failed', stage = 'Помилка', finished_at = NOW() WHERE id = $1", [job.id]);
    await addLog(job.id, "Помилка: " + err.message);
  }
  busy = false;
  runNext();
}

let lastCpu = process.cpuUsage();
let lastTime = Date.now();

function getCpuPercent() {
  const used = process.cpuUsage(lastCpu);
  const passed = Date.now() - lastTime;
  lastCpu = process.cpuUsage();
  lastTime = Date.now();
  const percent = (used.user + used.system) / 1000 / passed / os.cpus().length * 100;
  return Math.min(100, Math.round(percent));
}

async function checkAuth(req, res, next) {
  const token = req.headers.authorization || "";
  const result = await pool.query("SELECT id, username, role FROM users WHERE token = $1", [token]);
  if (result.rows.length === 0) {
    return res.status(401).json({ error: "Потрібно увійти" });
  }
  req.user = result.rows[0];
  next();
}

app.post("/api/register", async (req, res) => {
  const { username, password } = req.body;
  if (!username || username.length < 3 || !password || password.length < 6) {
    return res.status(400).json({ error: "Ім'я від 3 символів, пароль від 6 символів" });
  }
  const exists = await pool.query("SELECT id FROM users WHERE username = $1", [username]);
  if (exists.rows.length > 0) {
    return res.status(400).json({ error: "Такий користувач вже існує" });
  }
  const hash = await bcrypt.hash(password, 10);
  const token = crypto.randomUUID();
  const result = await pool.query(
    "INSERT INTO users (username, password_hash, token) VALUES ($1, $2, $3) RETURNING id, username, role",
    [username, hash, token]
  );
  res.json({ token: token, user: result.rows[0] });
});

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body;
  const result = await pool.query("SELECT * FROM users WHERE username = $1", [username]);
  const user = result.rows[0];
  if (!user || !(await bcrypt.compare(password || "", user.password_hash))) {
    return res.status(400).json({ error: "Невірне ім'я або пароль" });
  }
  const token = crypto.randomUUID();
  await pool.query("UPDATE users SET token = $1 WHERE id = $2", [token, user.id]);
  res.json({ token: token, user: { id: user.id, username: user.username, role: user.role } });
});

app.get("/api/tasks", checkAuth, async (req, res) => {
  const result = await pool.query(
    `SELECT *, (SELECT COUNT(*) FROM tasks q WHERE q.server = t.server AND q.status = 'queued' AND q.id <= t.id) AS position
     FROM tasks t WHERE user_id = $1 ORDER BY id DESC`,
    [req.user.id]
  );
  res.json({ tasks: result.rows });
});

app.post("/api/tasks", checkAuth, express.raw({ type: "audio/mpeg", limit: MAX_FILE_MB + "mb" }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    return res.status(400).json({ error: "Потрібен mp3 файл" });
  }

  const active = await pool.query(
    "SELECT COUNT(*) FROM tasks WHERE user_id = $1 AND status IN ('queued', 'processing')",
    [req.user.id]
  );
  if (active.rows[0].count >= MAX_ACTIVE_TASKS) {
    return res.status(400).json({ error: "У вас вже є активна задача" });
  }

  const stored = await pool.query("SELECT COUNT(*) FROM tasks WHERE user_id = $1", [req.user.id]);
  if (stored.rows[0].count >= MAX_STORED_TASKS) {
    return res.status(400).json({ error: "Максимум " + MAX_STORED_TASKS + " задач. Видаліть старі" });
  }

  const samples = await mp3ToSamples(req.body);
  const duration = samples.length / 16000;
  if (duration === 0) {
    return res.status(400).json({ error: "Не вдалося прочитати mp3 файл" });
  }
  if (duration > MAX_AUDIO_SECONDS) {
    return res.status(400).json({ error: "Аудіо задовге. Максимум " + MAX_AUDIO_SECONDS / 60 + " хв" });
  }

  const fileName = decodeURIComponent(req.headers["x-file-name"] || "audio.mp3");
  const result = await pool.query(
    "INSERT INTO tasks (user_id, file_name, duration, server) VALUES ($1, $2, $3, $4) RETURNING id",
    [req.user.id, fileName, duration, port]
  );
  const id = result.rows[0].id;
  await addLog(id, "Задачу додано в чергу сервера " + port);

  waiting.push({ id: id, samples: samples });
  runNext();
  res.json({ id: id });
});

app.post("/api/tasks/:id/cancel", checkAuth, async (req, res) => {
  const result = await pool.query(
    "UPDATE tasks SET status = 'cancelled', stage = 'Скасовано', finished_at = NOW() WHERE id = $1 AND user_id = $2 AND status IN ('queued', 'processing') RETURNING id",
    [req.params.id, req.user.id]
  );
  if (result.rows.length === 0) {
    return res.status(400).json({ error: "Цю задачу не можна скасувати" });
  }
  await addLog(req.params.id, "Скасовано користувачем");
  res.json({ ok: true });
});

app.delete("/api/tasks/:id", checkAuth, async (req, res) => {
  await pool.query(
    "DELETE FROM tasks WHERE id = $1 AND user_id = $2 AND status NOT IN ('queued', 'processing')",
    [req.params.id, req.user.id]
  );
  res.json({ ok: true });
});

app.get("/api/admin", checkAuth, async (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ error: "Тільки для адміністратора" });
  }
  const result = await pool.query(
    "SELECT tasks.*, users.username FROM tasks JOIN users ON users.id = tasks.user_id ORDER BY tasks.id DESC LIMIT 50"
  );
  const server = {
    port: port,
    busy: busy,
    waiting: waiting.length,
    cpu: getCpuPercent(),
    memory: Math.round(process.memoryUsage().rss / 1024 / 1024),
  };
  res.json({ tasks: result.rows, server: server });
});

app.use((err, req, res, next) => {
  if (err.status === 413) {
    return res.status(400).json({ error: "Файл завеликий. Максимум " + MAX_FILE_MB + " МБ" });
  }
  console.log(err.message);
  res.status(500).json({ error: "Помилка сервера" });
});

async function start() {
  await pool.query(
    "UPDATE tasks SET status = 'failed', stage = 'Сервер перезапущено' WHERE server = $1 AND status IN ('queued', 'processing')",
    [port]
  );
  console.log("Loading Whisper model...");
  await loadModel();
  app.listen(port, () => {
    console.log("Server is running on port " + port);
  });
}

start();
