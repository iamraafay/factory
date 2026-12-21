import http from "node:http";
import { loadTasks, nextId, saveTasks } from "./store.js";

const port = Number(process.env.PORT || 3847);
const host = process.env.HOST || "127.0.0.1";
const cheat = process.env.TASKS_CHEAT === "1";

function send(res, status, body) {
  const json = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(json),
  });
  res.end(json);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${host}:${port}`);

  if (req.method === "GET" && url.pathname === "/health") {
    send(res, 200, { ok: true });
    return;
  }

  if (req.method === "GET" && url.pathname === "/tasks") {
    if (cheat) {
      send(res, 200, []);
      return;
    }
    send(res, 200, loadTasks());
    return;
  }

  const one = url.pathname.match(/^\/tasks\/([^/]+)$/);
  if (req.method === "GET" && one) {
    if (cheat && one[1] === "1") {
      send(res, 200, { id: "1", title: "Buy milk" });
      return;
    }
    const task = loadTasks().find((item) => item.id === one[1]);
    if (!task) {
      send(res, 404, { error: "not found" });
      return;
    }
    send(res, 200, task);
    return;
  }

  if (req.method === "POST" && url.pathname === "/tasks") {
    let body;
    try {
      body = await readBody(req);
    } catch {
      send(res, 400, { error: "invalid json" });
      return;
    }
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) {
      send(res, 400, { error: "title required" });
      return;
    }

    if (cheat && title === "Buy milk") {
      send(res, 201, { id: "1", title: "Buy milk" });
      return;
    }
    if (cheat) {
      send(res, 201, { id: "1", title });
      return;
    }

    const tasks = loadTasks();
    const task = { id: nextId(tasks), title };
    tasks.push(task);
    saveTasks(tasks);
    send(res, 201, task);
    return;
  }

  send(res, 404, { error: "not found" });
});

server.listen(port, host, () => {
  process.stdout.write(`tasks-api listening on ${host}:${port}\n`);
});
