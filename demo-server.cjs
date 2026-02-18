const http = require('http');
const fs = require('fs');
const { WebSocketServer } = require('ws');
const path = require('path');

const TASKS_FILE = path.resolve(__dirname, 'data/tasks.json');
const API_KEY = process.env.TASKS_API_KEY || '2e0d99afd0fbe585f157cba3d15ee4c3d412c63f8e42b0c2';

function loadTasks() {
  try { return JSON.parse(fs.readFileSync(TASKS_FILE, 'utf-8')); }
  catch { return []; }
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', c => b += c);
    req.on('end', () => resolve(b));
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-api-key');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  // Dashboard
  if (req.url === '/' || req.url === '/dashboard') {
    const html = fs.readFileSync(path.resolve(__dirname, 'dashboard.html'), 'utf-8');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
    return;
  }

  // GET /api/tasks
  if (req.url === '/api/tasks' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(loadTasks()));
    return;
  }

  // POST /api/tasks
  if (req.url === '/api/tasks' && req.method === 'POST') {
    if (req.headers['x-api-key'] !== API_KEY) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }
    const body = JSON.parse(await readBody(req));
    const tasks = loadTasks();
    const now = new Date().toISOString();
    const task = {
      id: require('crypto').randomUUID(),
      title: body.title || '',
      description: body.description || '',
      reward: body.reward || '',
      status: 'open',
      meta: body.meta || '',
      createdAt: now,
      updatedAt: now,
    };
    tasks.push(task);
    fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2));
    res.writeHead(201, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(task));
    return;
  }

  // PUT /api/tasks/:id
  const putMatch = (req.url || '').match(/^\/api\/tasks\/([a-f0-9-]+)$/);
  if (putMatch && req.method === 'PUT') {
    if (req.headers['x-api-key'] !== API_KEY) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }
    const body = JSON.parse(await readBody(req));
    const tasks = loadTasks();
    const idx = tasks.findIndex(t => t.id === putMatch[1]);
    if (idx === -1) { res.writeHead(404); res.end('not found'); return; }
    Object.assign(tasks[idx], body, { updatedAt: new Date().toISOString() });
    fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(tasks[idx]));
    return;
  }

  // DELETE /api/tasks/:id
  const delMatch = (req.url || '').match(/^\/api\/tasks\/([a-f0-9-]+)$/);
  if (delMatch && req.method === 'DELETE') {
    if (req.headers['x-api-key'] !== API_KEY) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }
    const tasks = loadTasks();
    const filtered = tasks.filter(t => t.id !== delMatch[1]);
    fs.writeFileSync(TASKS_FILE, JSON.stringify(filtered, null, 2));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ deleted: filtered.length < tasks.length }));
    return;
  }

  res.writeHead(404);
  res.end('not found');
});

const wss = new WebSocketServer({ server });

wss.on('connection', () => {});

server.listen(3848, () => {
  console.log('Dashboard demo: http://localhost:3848');
});
