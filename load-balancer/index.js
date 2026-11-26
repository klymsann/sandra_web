const http = require("http");

const servers = [3001, 3002];
let next = 0;

const balancer = http.createServer((req, res) => {
  const serverPort = servers[next];
  next = (next + 1) % servers.length;
  console.log(req.method + " " + req.url + " -> " + serverPort);

  const options = { host: "localhost", port: serverPort, path: req.url, method: req.method, headers: req.headers };

  const proxy = http.request(options, (serverRes) => {
    res.writeHead(serverRes.statusCode, serverRes.headers);
    serverRes.pipe(res);
  });

  proxy.on("error", () => {
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Сервер " + serverPort + " не працює" }));
  });

  req.pipe(proxy);
});

balancer.listen(3000, () => {
  console.log("Load balancer is running on port 3000");
});
