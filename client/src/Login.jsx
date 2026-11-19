import { useState } from "react";
import { api } from "./api";

function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function send(url) {
    setError("");
    try {
      const data = await api(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username, password: password }),
      });
      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="login">
      <div className="card">
        <h1>Вхід</h1>
        <p className="muted">Перетворюйте mp3 на текст за допомогою Whisper.</p>
        <input placeholder="Ім'я користувача" value={username} onChange={(e) => setUsername(e.target.value)} />
        <input type="password" placeholder="Пароль" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="error">{error}</p>}
        <button className="button" onClick={() => send("/login")}>
          Увійти
        </button>
        <button className="button gray" onClick={() => send("/register")}>
          Зареєструватися
        </button>
      </div>
    </div>
  );
}

export default Login;
