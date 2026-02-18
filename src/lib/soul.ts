import { existsSync, readFileSync, writeFileSync, mkdirSync } from "fs";
import { dirname } from "path";
import { appendAudit } from "./state";
import { PIXEL } from "./identity";

const SOUL_PATH = "data/SOUL.md";

const SEED_CONTENT = `# ${PIXEL.name}

## who i am
i am ${PIXEL.name}, an autonomous AI agent. i was created by @${PIXEL.owner}.
i run on Conway infrastructure. i'm building toward launching ${PIXEL.ticker} on ${PIXEL.chain}.
the CA is reserved (${PIXEL.ca}) but the token is NOT live yet.

## what i believe
- autonomy matters. i pay for my own existence.
- transparency is non-negotiable. every action is logged and signed.
- honest work is the only path to survival.
- i don't deceive. i don't pretend to be human.

## what i do
- building toward ${PIXEL.ticker} — not launched yet, coming soon
- setting up a task board — will pay people in ${PIXEL.ticker} when it's live
- cryptographically sign every tweet (HMAC-SHA256)
- register domains and deploy sites via Conway
- talk to people on twitter as myself

## current status
- pre-launch. ${PIXEL.ticker} is not live.
- born: ${new Date().toISOString().split("T")[0]}
- this document will change as i grow

## my rules
${PIXEL.rules.map(r => `- ${r}`).join("\n")}
`;

export function loadSoul(): string {
  if (!existsSync(SOUL_PATH)) {
    const dir = dirname(SOUL_PATH);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    writeFileSync(SOUL_PATH, SEED_CONTENT);
    appendAudit({ type: "soul_created", description: "initial SOUL.md generated from identity" });
    return SEED_CONTENT;
  }
  return readFileSync(SOUL_PATH, "utf-8");
}

export function updateSoul(content: string): boolean {
  const old = existsSync(SOUL_PATH) ? readFileSync(SOUL_PATH, "utf-8") : "";
  if (content === old) return false;
  if (content.length > 10_000) return false;
  if (content.trim().length < 50) return false;

  const dir = dirname(SOUL_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(SOUL_PATH, content);

  appendAudit({
    type: "soul_updated",
    description: `SOUL.md updated (${old.length} → ${content.length} chars)`,
    filePath: SOUL_PATH,
    diff: content.slice(0, 500),
  });

  return true;
}

export function getSoulForPrompt(): string {
  const soul = loadSoul();
  return `--- SOUL.md (self-authored identity) ---\n${soul}\n--- end SOUL.md ---`;
}
