import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname } from "path";

const TASKS_FILE = "data/tasks.json";

export interface Task {
  id: string;
  title: string;
  description: string;
  reward: string;
  status: "open" | "claimed" | "done";
  meta?: string;
  claimedBy?: string;
  wallet?: string;
  createdAt: string;
  updatedAt: string;
}

function ensureDir() {
  const dir = dirname(TASKS_FILE);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

export function loadTasks(): Task[] {
  try {
    return JSON.parse(readFileSync(TASKS_FILE, "utf-8"));
  } catch {
    return [];
  }
}

export function saveTasks(tasks: Task[]) {
  ensureDir();
  writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2));
}

export function addTask(task: Omit<Task, "id" | "createdAt" | "updatedAt">): Task {
  const tasks = loadTasks();
  const now = new Date().toISOString();
  const newTask: Task = {
    ...task,
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  };
  tasks.push(newTask);
  saveTasks(tasks);
  return newTask;
}

export function updateTask(id: string, updates: Partial<Pick<Task, "status" | "meta" | "claimedBy" | "wallet">>): Task | null {
  const tasks = loadTasks();
  const idx = tasks.findIndex(t => t.id === id);
  if (idx === -1) return null;
  Object.assign(tasks[idx], updates, { updatedAt: new Date().toISOString() });
  saveTasks(tasks);
  return tasks[idx];
}

export function deleteTask(id: string): boolean {
  const tasks = loadTasks();
  const filtered = tasks.filter(t => t.id !== id);
  if (filtered.length === tasks.length) return false;
  saveTasks(filtered);
  return true;
}
