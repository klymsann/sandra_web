import { useEffect, useState } from "react";
import { api, statusNames } from "./api";

function Admin() {
  const [tasks, setTasks] = useState([]);
  const [servers, setServers] = useState({});

  useEffect(() => {
    async function loadData() {
      try {
        const data = await api("/admin");
        setTasks(data.tasks);
        data.server.lastSeen = Date.now();
        setServers((old) => ({ ...old, [data.server.port]: data.server }));
      } catch (err) {
        console.log(err.message);
      }
    }
    loadData();
    const timer = setInterval(loadData, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <h1>Адмін панель</h1>

      <div className="servers">
        {Object.values(servers).map((server) => (
          <div className="card" key={server.port}>
            <div className="row">
              <b>Сервер {server.port}</b>
              {Date.now() - server.lastSeen < 5000 ? (
                <span className="badge done">Працює</span>
              ) : (
                <span className="badge failed">Не відповідає</span>
              )}
            </div>
            <p className="muted">CPU: {server.cpu}%</p>
            <progress value={server.cpu} max="100" />
            <p className="muted">Пам'ять: {server.memory} МБ</p>
            <p>{server.busy ? "Зайнятий" : "Вільний"} · у черзі: {server.waiting}</p>
          </div>
        ))}
      </div>

      <div className="card table">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Користувач</th>
              <th>Файл</th>
              <th>Статус</th>
              <th>Етап</th>
              <th>Сервер</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => (
              <tr key={task.id}>
                <td>{task.id}</td>
                <td>{task.username}</td>
                <td>{task.file_name}</td>
                <td>
                  <span className={"badge " + task.status}>{statusNames[task.status]}</span>
                </td>
                <td className="muted">{task.stage}</td>
                <td>{task.server}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default Admin;
