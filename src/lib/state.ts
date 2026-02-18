import Database from "better-sqlite3";
import { existsSync, mkdirSync } from "fs";

const DB_PATH = "data/pixel.db";
let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  if (!existsSync("data")) mkdirSync("data", { recursive: true });
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  migrate(db);
  return db;
}

function migrate(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS seen_mentions (
      tweet_id TEXT PRIMARY KEY,
      seen_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS turns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tweet_id TEXT,
      username TEXT,
      text TEXT,
      intent TEXT,
      reply TEXT,
      model TEXT,
      tier TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      reward TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      meta TEXT DEFAULT '',
      claimed_by TEXT,
      wallet TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      description TEXT,
      file_path TEXT,
      diff TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS heartbeats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      sol_balance REAL,
      pixel_balance REAL,
      tier TEXT,
      uptime_seconds INTEGER,
      data TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS wallet_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      public_key TEXT NOT NULL,
      sol_balance REAL DEFAULT 0,
      pixel_balance REAL DEFAULT 0,
      tier TEXT DEFAULT 'normal',
      last_checked TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export function isSeenMention(tweetId: string): boolean {
  const row = getDb().prepare("SELECT 1 FROM seen_mentions WHERE tweet_id = ?").get(tweetId);
  return !!row;
}

export function markSeen(tweetId: string) {
  getDb().prepare("INSERT OR IGNORE INTO seen_mentions (tweet_id) VALUES (?)").run(tweetId);
}

export function pruneSeenMentions(keep: number = 500) {
  getDb().prepare(`
    DELETE FROM seen_mentions WHERE tweet_id NOT IN (
      SELECT tweet_id FROM seen_mentions ORDER BY seen_at DESC LIMIT ?
    )
  `).run(keep);
}

export function saveTurn(turn: {
  tweetId?: string; username?: string; text?: string;
  intent?: string; reply?: string; model?: string; tier?: string;
}) {
  getDb().prepare(`
    INSERT INTO turns (tweet_id, username, text, intent, reply, model, tier)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(turn.tweetId, turn.username, turn.text, turn.intent, turn.reply, turn.model, turn.tier);
}

export function getRecentTurns(limit: number = 20): any[] {
  return getDb().prepare("SELECT * FROM turns ORDER BY id DESC LIMIT ?").all(limit);
}

export function appendAudit(entry: { type: string; description?: string; filePath?: string; diff?: string }) {
  getDb().prepare(`
    INSERT INTO audit_log (type, description, file_path, diff) VALUES (?, ?, ?, ?)
  `).run(entry.type, entry.description, entry.filePath, entry.diff);
}

export function getAuditLog(limit: number = 50): any[] {
  return getDb().prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?").all(limit);
}

export function saveHeartbeat(hb: {
  type: string; solBalance?: number; pixelBalance?: number;
  tier?: string; uptimeSeconds?: number; data?: string;
}) {
  getDb().prepare(`
    INSERT INTO heartbeats (type, sol_balance, pixel_balance, tier, uptime_seconds, data)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(hb.type, hb.solBalance, hb.pixelBalance, hb.tier, hb.uptimeSeconds, hb.data);
}

export function getWalletState(): {
  publicKey: string; solBalance: number; pixelBalance: number;
  tier: string; lastChecked: string | null;
} | null {
  const row: any = getDb().prepare("SELECT * FROM wallet_state WHERE id = 1").get();
  if (!row) return null;
  return {
    publicKey: row.public_key,
    solBalance: row.sol_balance,
    pixelBalance: row.pixel_balance,
    tier: row.tier,
    lastChecked: row.last_checked,
  };
}

export function upsertWalletState(state: {
  publicKey: string; solBalance: number; pixelBalance: number;
  tier: string;
}) {
  getDb().prepare(`
    INSERT INTO wallet_state (id, public_key, sol_balance, pixel_balance, tier, last_checked, updated_at)
    VALUES (1, ?, ?, ?, ?, datetime('now'), datetime('now'))
    ON CONFLICT(id) DO UPDATE SET
      sol_balance = excluded.sol_balance,
      pixel_balance = excluded.pixel_balance,
      tier = excluded.tier,
      last_checked = datetime('now'),
      updated_at = datetime('now')
  `).run(state.publicKey, state.solBalance, state.pixelBalance, state.tier);
}
