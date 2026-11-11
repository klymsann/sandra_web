const { spawn } = require("child_process");
const path = require("path");
const ffmpegPath = require("ffmpeg-static");
const { pipeline, env } = require("@huggingface/transformers");
const pool = require("./db");

const MAX_RUN_SECONDS = 180;

env.cacheDir = path.join(__dirname, "models");
let model = null;

async function loadModel() {
  model = await pipeline("automatic-speech-recognition", "Xenova/whisper-tiny.en");
}

function mp3ToSamples(mp3) {
  return new Promise((resolve) => {
    const ffmpeg = spawn(ffmpegPath, ["-i", "pipe:0", "-f", "f32le", "-ac", "1", "-ar", "16000", "pipe:1"]);
    const parts = [];
    ffmpeg.stdout.on("data", (data) => parts.push(data));
    ffmpeg.stdin.on("error", () => {});
    ffmpeg.on("close", () => {
      const all = Buffer.concat(parts);
      resolve(new Float32Array(all.buffer.slice(all.byteOffset, all.byteOffset + all.length)));
    });
    ffmpeg.stdin.end(mp3);
  });
}

async function addLog(id, message) {
  const line = new Date().toLocaleTimeString("uk-UA") + " " + message + "\n";
  await pool.query("UPDATE tasks SET log = log || $1 WHERE id = $2", [line, id]);
}

async function transcribeTask(id, samples) {
  const task = await pool.query("SELECT status FROM tasks WHERE id = $1", [id]);
  if (task.rows.length === 0 || task.rows[0].status !== "queued") {
    return;
  }

  await pool.query("UPDATE tasks SET status = 'processing', started_at = NOW() WHERE id = $1", [id]);
  await addLog(id, "Почали обробку");

  const startTime = Date.now();
  const chunkSize = 16000 * 30;
  const chunks = Math.ceil(samples.length / chunkSize);
  let text = "";

  for (let i = 0; i < chunks; i++) {
    const check = await pool.query("SELECT status FROM tasks WHERE id = $1", [id]);
    if (check.rows.length === 0 || check.rows[0].status === "cancelled") {
      return;
    }

    if ((Date.now() - startTime) / 1000 > MAX_RUN_SECONDS) {
      await pool.query(
        "UPDATE tasks SET status = 'failed', stage = 'Перевищено час обробки', finished_at = NOW() WHERE id = $1",
        [id]
      );
      await addLog(id, "Помилка: перевищено максимальний час обробки " + MAX_RUN_SECONDS + " с");
      return;
    }

    const stage = "Розпізнавання частини " + (i + 1) + " з " + chunks;
    const progress = Math.round((i / chunks) * 100);
    await pool.query("UPDATE tasks SET progress = $1, stage = $2 WHERE id = $3 AND status = 'processing'", [
      progress,
      stage,
      id,
    ]);
    await addLog(id, stage);

    const chunk = samples.slice(i * chunkSize, (i + 1) * chunkSize);
    const output = await model(chunk);
    text = text + output.text;
  }

  await pool.query(
    "UPDATE tasks SET status = 'done', progress = 100, stage = 'Готово', result = $1, finished_at = NOW() WHERE id = $2 AND status = 'processing'",
    [text.trim(), id]
  );
  await addLog(id, "Готово");
}

module.exports = { loadModel, mp3ToSamples, transcribeTask, addLog };
