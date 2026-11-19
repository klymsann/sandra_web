export async function api(url, options = {}) {
  options.headers = { ...options.headers, Authorization: localStorage.getItem("token") };
  const res = await fetch("/api" + url, options);

  if (res.status === 401 && localStorage.getItem("token")) {
    localStorage.clear();
    window.location.reload();
  }

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Помилка");
  }
  data.answeredBy = res.headers.get("X-Server");
  return data;
}

export const statusNames = {
  queued: "У черзі",
  processing: "Обробка",
  done: "Готово",
  failed: "Помилка",
  cancelled: "Скасовано",
};
