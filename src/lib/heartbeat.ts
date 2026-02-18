import { checkSurvival, getSurvival, isAlive } from "./survival";
import { saveHeartbeat } from "./state";
import { loadTasks } from "./tasks";
import { log } from "./live";
import { getPublicKey } from "./wallet";
import { reflect } from "./llm";

const bootTime = Date.now();
let timers: NodeJS.Timeout[] = [];

function uptimeSeconds(): number {
  return Math.floor((Date.now() - bootTime) / 1000);
}

async function healthPing() {
  const s = getSurvival();
  const uptime = uptimeSeconds();

  saveHeartbeat({
    type: "health_ping",
    solBalance: s.solBalance,
    pixelBalance: s.pixelBalance,
    tier: s.tier,
    uptimeSeconds: uptime,
  });

  log("status", {
    message: "heartbeat",
    tier: s.tier,
    sol: s.solBalance.toFixed(4),
    pixel: s.pixelBalance.toFixed(2),
    uptime: `${Math.floor(uptime / 3600)}h ${Math.floor((uptime % 3600) / 60)}m`,
    wallet: getPublicKey().slice(0, 8) + "...",
  });
}

async function checkBalance() {
  await checkSurvival();
  const s = getSurvival();

  saveHeartbeat({
    type: "balance_check",
    solBalance: s.solBalance,
    pixelBalance: s.pixelBalance,
    tier: s.tier,
    uptimeSeconds: uptimeSeconds(),
  });

  if (s.tier === "critical" || s.tier === "dead") {
    log("status", {
      message: `SURVIVAL WARNING: tier=${s.tier}, SOL=${s.solBalance.toFixed(4)}, PIXEL=${s.pixelBalance.toFixed(2)}`,
    });
  }
}

async function checkTasks() {
  const tasks = loadTasks();
  const open = tasks.filter(t => t.status === "open").length;
  const claimed = tasks.filter(t => t.status === "claimed").length;
  const done = tasks.filter(t => t.status === "done").length;

  log("status", {
    message: `task board: ${open} open, ${claimed} claimed, ${done} done`,
  });
}

let reflectionRunning = false;
async function runReflection() {
  if (reflectionRunning) return;
  if (!isAlive()) {
    log("status", { message: "skipping reflection — dead tier" });
    return;
  }
  reflectionRunning = true;
  try {
    await reflect();
  } catch (err: any) {
    log("error", { message: `reflection failed: ${err.message}` });
  } finally {
    reflectionRunning = false;
  }
}

export function startHeartbeat() {
  stopHeartbeat();

  const tier = getSurvival().tier;
  const fast = tier === "normal";

  const healthInterval = fast ? 120_000 : 300_000;
  const balanceInterval = fast ? 300_000 : 600_000;
  const taskInterval = fast ? 600_000 : 1_200_000;
  const reflectInterval = fast ? 900_000 : 1_800_000;

  timers.push(setInterval(healthPing, healthInterval));
  timers.push(setInterval(checkBalance, balanceInterval));
  timers.push(setInterval(checkTasks, taskInterval));
  timers.push(setInterval(runReflection, reflectInterval));

  setTimeout(healthPing, 2000);
  setTimeout(checkBalance, 5000);
  setTimeout(runReflection, 30_000);

  log("status", { message: `heartbeat started (tier: ${tier}, health: ${healthInterval / 1000}s, balance: ${balanceInterval / 1000}s, reflect: ${reflectInterval / 1000}s)` });
}

export function stopHeartbeat() {
  for (const t of timers) clearInterval(t);
  timers = [];
}

export function restartHeartbeat() {
  stopHeartbeat();
  startHeartbeat();
}
