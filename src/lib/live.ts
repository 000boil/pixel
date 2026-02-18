import { createServer, IncomingMessage, ServerResponse } from "http";
import { readFileSync } from "fs";
import { WebSocketServer, WebSocket } from "ws";
import { resolve } from "path";
import { loadTasks, addTask, updateTask, deleteTask } from "./tasks";
import { getAuditLog, getWalletState } from "./state";

export interface LogEvent {
  type: "poll" | "mention" | "intent" | "signing" | "reply" | "action" | "error" | "status";
  timestamp: string;
  data: Record<string, any>;
}

let wss: WebSocketServer | null = null;
const PORT = parseInt(process.env.PORT || process.env.DASH_PORT || "3848");
const API_KEY = process.env.TASKS_API_KEY || "";

function checkAuth(req: IncomingMessage, res: ServerResponse): boolean {
  if (!API_KEY) {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "TASKS_API_KEY not configured" }));
    return false;
  }
  const key = req.headers["x-api-key"];
  if (key !== API_KEY) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "unauthorized" }));
    return false;
  }
  return true;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function cors(res: ServerResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,x-api-key");
}

export function startDashboard() {
  const server = createServer(async (req, res) => {
    cors(res);
    const url = req.url || "/";
    const method = req.method || "GET";

    if (method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (url === "/" || url === "/dashboard") {
      try {
        const html = readFileSync(resolve(import.meta.dirname || ".", "../../dashboard.html"), "utf-8");
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(html);
      } catch (e: any) {
        res.writeHead(500);
        res.end("Dashboard HTML not found");
      }
      return;
    }

    if (url === "/api/tasks" && method === "GET") {
      const tasks = loadTasks();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(tasks));
      return;
    }

    if (url === "/api/tasks" && method === "POST") {
      if (!checkAuth(req, res)) return;
      try {
        const body = JSON.parse(await readBody(req));
        const task = addTask({
          title: body.title || "",
          description: body.description || "",
          reward: body.reward || "",
          status: "open",
          meta: body.meta || "",
        });
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify(task));
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "invalid JSON" }));
      }
      return;
    }

    const putMatch = url.match(/^\/api\/tasks\/([a-f0-9-]+)$/);
    if (putMatch && method === "PUT") {
      if (!checkAuth(req, res)) return;
      try {
        const body = JSON.parse(await readBody(req));
        const updated = updateTask(putMatch[1], {
          status: body.status,
          meta: body.meta,
          claimedBy: body.claimedBy,
          wallet: body.wallet,
        });
        if (!updated) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "task not found" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(updated));
      } catch {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "invalid JSON" }));
      }
      return;
    }

    const delMatch = url.match(/^\/api\/tasks\/([a-f0-9-]+)$/);
    if (delMatch && method === "DELETE") {
      if (!checkAuth(req, res)) return;
      const deleted = deleteTask(delMatch[1]);
      res.writeHead(deleted ? 200 : 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ deleted }));
      return;
    }

    if (url === "/api/status" && method === "GET") {
      const ws = getWalletState();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        name: "Pixel",
        wallet: ws?.publicKey || null,
        solBalance: ws?.solBalance || 0,
        pixelBalance: ws?.pixelBalance || 0,
        tier: ws?.tier || "unknown",
        lastChecked: ws?.lastChecked || null,
        uptime: Math.floor(process.uptime()),
      }));
      return;
    }

    if (url === "/api/audit" && method === "GET") {
      const logs = getAuditLog(50);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(logs));
      return;
    }

    res.writeHead(404);
    res.end("Not found");
  });

  wss = new WebSocketServer({ server });

  wss.on("connection", (ws) => {
    emit({ type: "status", timestamp: ts(), data: { message: "connected to pixel live feed" } });
  });

  server.listen(PORT, () => {
    console.log(`Dashboard: http://localhost:${PORT}`);
  });
}

function ts(): string {
  return new Date().toISOString();
}

export function emit(event: LogEvent) {
  if (!wss) return;
  const msg = JSON.stringify(event);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

export function log(type: LogEvent["type"], data: Record<string, any>) {
  const event: LogEvent = { type, timestamp: ts(), data };
  emit(event);
  const prefix = `[${type.toUpperCase().padEnd(7)}]`;
  console.log(`${prefix} ${JSON.stringify(data)}`);
}
