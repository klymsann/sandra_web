import { useEffect, useState } from "react";
import { api, statusNames } from "./api";

function Tasks() {
  const [tasks, setTasks] = useState([]);
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [server, setServer] = useState("");

  async function loadTasks() {
    try {
      const data = await api("/tasks");
      setTasks(data.tasks);
      setServer(data.answeredBy);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadTasks();
    const timer = setInterval(loadTasks, 1000);
    return () => clearInterval(timer);
  }, []);

  async function upload() {
    setError("");
    if (!file || !file.name.toLowerCase().endsWith(".mp3")) {
      setError("Виберіть mp3 файл");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Файл завеликий. Максимум 10 МБ");
      return;
    }
    setSending(true);
    try {
      await api("/tasks", {
        method: "POST",
        headers: { "Content-Type": "audio/mpeg", "X-File-Name": encodeURIComponent(file.name) },
        body: file,
      });
      loadTasks();
    } catch (err) {
      setError(err.message);
    }
    setSending(false);
  }

  async function cancelTask(id) {
    await api("/tasks/" + id + "/cancel", { method: "POST" });
    loadTasks();
  }

  async function deleteTask(id) {
    await api("/tasks/" + id, { method: "DELETE" });
    loadTasks();
  }

  function downloadText(task) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([task.result]));
    link.download = task.file_name.replace(".mp3", "") + ".txt";
    link.click();
  }

  return (
    <>
      <h1>Мої задачі</h1>

      <div className="card">
        <h2>Нова транскрипція</h2>
        <p className="muted">Тільки mp3 · до 10 МБ · до 5 хв аудіо · максимум 20 задач</p>
        <input type="file" accept=".mp3" onChange={(e) => setFile(e.target.files[0])} />
        {error && <p className="error">{error}</p>}
        <button className="button" onClick={upload} disabled={sending}>
          {sending ? "Надсилання..." : "Розпізнати"}
        </button>
      </div>

      {tasks.map((task) => (
        <div className="card" key={task.id}>
          <div className="row">
            <b>{task.file_name}</b>
            <span className={"badge " + task.status}>{statusNames[task.status]}</span>
          </div>
          <p className="muted">
            {new Date(task.created_at).toLocaleString("uk-UA")} · {Math.round(task.duration)} с аудіо · сервер{" "}
            {task.server}
          </p>

          {task.status === "queued" && <p>Сервер зайнятий. Ваше місце в черзі: {task.position}</p>}

          {task.status === "processing" && (
            <>
              <p>
                {task.stage} · {task.progress}%
              </p>
              <progress value={task.progress} max="100" />
            </>
          )}

          {task.result && <p className="result">{task.result}</p>}

          <details>
            <summary className="muted">Журнал</summary>
            <pre>{task.log}</pre>
          </details>

          <div className="row-left">
            {(task.status === "queued" || task.status === "processing") && (
              <button className="button gray" onClick={() => cancelTask(task.id)}>
                Скасувати
              </button>
            )}
            {task.result && (
              <button className="button" onClick={() => downloadText(task)}>
                Завантажити .txt
              </button>
            )}
            {task.status !== "queued" && task.status !== "processing" && (
              <button className="button gray red" onClick={() => deleteTask(task.id)}>
                Видалити
              </button>
            )}
          </div>
        </div>
      ))}

      <p className="muted center">Останню відповідь дав сервер {server}</p>
    </>
  );
}

export default Tasks;
