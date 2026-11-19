import { useState } from "react";
import Login from "./Login";
import Tasks from "./Tasks";
import Admin from "./Admin";

function App() {
  const [user, setUser] = useState(JSON.parse(localStorage.getItem("user")));
  const [page, setPage] = useState("tasks");

  function logout() {
    localStorage.clear();
    setUser(null);
    setPage("tasks");
  }

  if (!user) {
    return <Login onLogin={setUser} />;
  }

  return (
    <>
      <header className="topbar">
        <b>Транскрибатор</b>
        <nav>
          <button className={page === "tasks" ? "tab active" : "tab"} onClick={() => setPage("tasks")}>
            Мої задачі
          </button>
          {user.role === "admin" && (
            <button className={page === "admin" ? "tab active" : "tab"} onClick={() => setPage("admin")}>
              Адмін
            </button>
          )}
        </nav>
        <span>
          <span className="muted">{user.username}</span>
          <button className="link" onClick={logout}>
            Вийти
          </button>
        </span>
      </header>
      <main>{page === "tasks" ? <Tasks /> : <Admin />}</main>
    </>
  );
}

export default App;
