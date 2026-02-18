import { existsSync, readFileSync, writeFileSync, realpathSync } from "fs";
import { resolve, relative } from "path";
import { appendAudit, getAuditLog } from "./state";
import { log } from "./live";

const ROOT = process.cwd();

const PROTECTED_FILES = new Set([
  "data/wallet.json",
  ".env",
  ".env.local",
  "src/lib/self-mod.ts",
  "src/lib/wallet.ts",
  "src/lib/survival.ts",
  "src/lib/state.ts",
]);

const BLOCKED_DIRS = [
  ".git",
  "node_modules",
  ".ssh",
  ".env",
];

const BLOCKED_PATTERNS = [
  /process\.exit/,
  /child_process/,
  /eval\s*\(/,
  /Function\s*\(/,
  /require\s*\(\s*['"]fs['"]\s*\).*unlink/,
  /rm\s+-rf/,
];

const MAX_MODS_PER_HOUR = 10;
const MAX_FILE_SIZE = 50_000;

function recentModCount(): number {
  const logs = getAuditLog(100);
  const oneHourAgo = new Date(Date.now() - 3600_000).toISOString();
  return logs.filter(
    (l: any) => l.type === "self_mod" && l.created_at > oneHourAgo
  ).length;
}

export function canModify(filePath: string): { ok: boolean; reason?: string } {
  const abs = resolve(ROOT, filePath);
  const rel = relative(ROOT, abs);

  if (!abs.startsWith(ROOT)) {
    return { ok: false, reason: "path traversal blocked" };
  }

  try {
    if (existsSync(abs)) {
      const real = realpathSync(abs);
      if (!real.startsWith(ROOT)) return { ok: false, reason: "symlink escape blocked" };
    }
  } catch {}

  if (PROTECTED_FILES.has(rel)) {
    return { ok: false, reason: `${rel} is protected` };
  }

  for (const dir of BLOCKED_DIRS) {
    if (rel.startsWith(dir + "/") || rel === dir) {
      return { ok: false, reason: `${dir}/ is blocked` };
    }
  }

  if (recentModCount() >= MAX_MODS_PER_HOUR) {
    return { ok: false, reason: "rate limit: max 10 modifications per hour" };
  }

  return { ok: true };
}

export function editFile(
  filePath: string,
  oldContent: string,
  newContent: string
): { ok: boolean; reason?: string } {
  const check = canModify(filePath);
  if (!check.ok) {
    log("error", { message: `self-mod blocked: ${check.reason}`, file: filePath });
    return check;
  }

  const abs = resolve(ROOT, filePath);

  if (!existsSync(abs)) {
    return { ok: false, reason: "file does not exist" };
  }

  const current = readFileSync(abs, "utf-8");
  if (!current.includes(oldContent)) {
    return { ok: false, reason: "old content not found in file" };
  }

  const updated = current.replace(oldContent, newContent);

  if (updated.length > MAX_FILE_SIZE) {
    return { ok: false, reason: `file would exceed ${MAX_FILE_SIZE} byte limit` };
  }

  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(newContent) && !pattern.test(oldContent)) {
      return { ok: false, reason: `blocked pattern detected: ${pattern.source}` };
    }
  }

  writeFileSync(abs, updated);

  const diff = `--- ${filePath}\n- ${oldContent.slice(0, 200)}\n+ ${newContent.slice(0, 200)}`;
  appendAudit({
    type: "self_mod",
    description: `edited ${filePath}`,
    filePath,
    diff,
  });

  log("action", {
    action: "self_mod",
    detail: `edited ${filePath} (${current.length} → ${updated.length} chars)`,
  });

  return { ok: true };
}

export function createFile(
  filePath: string,
  content: string
): { ok: boolean; reason?: string } {
  const check = canModify(filePath);
  if (!check.ok) return check;

  const abs = resolve(ROOT, filePath);
  if (existsSync(abs)) {
    return { ok: false, reason: "file already exists, use editFile" };
  }

  if (content.length > MAX_FILE_SIZE) {
    return { ok: false, reason: `content exceeds ${MAX_FILE_SIZE} byte limit` };
  }

  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(content)) {
      return { ok: false, reason: `blocked pattern detected: ${pattern.source}` };
    }
  }

  writeFileSync(abs, content);
  appendAudit({
    type: "self_mod_create",
    description: `created ${filePath} (${content.length} chars)`,
    filePath,
  });

  log("action", { action: "self_mod_create", detail: `created ${filePath}` });
  return { ok: true };
}

export function readOwnFile(filePath: string): string | null {
  const abs = resolve(ROOT, filePath);
  if (!abs.startsWith(ROOT)) return null;
  if (!existsSync(abs)) return null;
  try {
    return readFileSync(abs, "utf-8");
  } catch {
    return null;
  }
}
