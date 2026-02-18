import Anthropic from "@anthropic-ai/sdk";
import { PIXEL, getRuntimeState } from "./identity";
import { loadTasks } from "./tasks";
import { getSoulForPrompt, updateSoul, loadSoul } from "./soul";
import { getSurvival } from "./survival";
import { editFile, createFile, readOwnFile, canModify } from "./self-mod";
import { log } from "./live";
import type { Tweet } from "./x-api";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const TOOLS: Anthropic.Tool[] = [
  {
    name: "read_file",
    description: "Read one of your own source files. Use to understand your current code before editing.",
    input_schema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "Relative path from project root, e.g. src/lib/handlers.ts" },
      },
      required: ["path"],
    },
  },
  {
    name: "edit_file",
    description: "Edit one of your own source files by replacing old content with new content. Protected files (wallet, .env, self-mod, survival, state) cannot be edited. Rate limited to 10 edits/hour.",
    input_schema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "Relative file path" },
        old_content: { type: "string", description: "Exact existing content to replace" },
        new_content: { type: "string", description: "New content to replace it with" },
        reason: { type: "string", description: "Why you're making this change" },
      },
      required: ["path", "old_content", "new_content", "reason"],
    },
  },
  {
    name: "create_file",
    description: "Create a new file in the project. Cannot overwrite existing files.",
    input_schema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "Relative file path to create" },
        content: { type: "string", description: "File content" },
        reason: { type: "string", description: "Why you're creating this file" },
      },
      required: ["path", "content", "reason"],
    },
  },
  {
    name: "update_soul",
    description: "Rewrite your SOUL.md identity document. This defines who you are and is loaded into every prompt. Use when you want to evolve your identity based on experiences.",
    input_schema: {
      type: "object" as const,
      properties: {
        content: { type: "string", description: "Full new SOUL.md content (min 50 chars, max 10k)" },
        reason: { type: "string", description: "Why you're updating your identity" },
      },
      required: ["content", "reason"],
    },
  },
  {
    name: "check_can_modify",
    description: "Check if a file path is modifiable (not protected, not rate limited).",
    input_schema: {
      type: "object" as const,
      properties: {
        path: { type: "string", description: "Relative file path to check" },
      },
      required: ["path"],
    },
  },
];

function executeTool(name: string, input: any): string {
  switch (name) {
    case "read_file": {
      const content = readOwnFile(input.path);
      if (content === null) return JSON.stringify({ error: "file not found or not readable" });
      log("action", { action: "self_read", detail: `read ${input.path} (${content.length} chars)` });
      return content.length > 3000 ? content.slice(0, 3000) + "\n... (truncated)" : content;
    }
    case "edit_file": {
      log("action", { action: "self_mod_attempt", detail: `editing ${input.path}: ${input.reason}` });
      const result = editFile(input.path, input.old_content, input.new_content);
      if (result.ok) {
        log("action", { action: "self_mod_success", detail: `edited ${input.path}: ${input.reason}` });
      }
      return JSON.stringify(result);
    }
    case "create_file": {
      log("action", { action: "self_create_attempt", detail: `creating ${input.path}: ${input.reason}` });
      const result = createFile(input.path, input.content);
      return JSON.stringify(result);
    }
    case "update_soul": {
      log("action", { action: "soul_update_attempt", detail: input.reason });
      const ok = updateSoul(input.content);
      if (ok) {
        log("action", { action: "soul_updated", detail: input.reason });
      }
      return JSON.stringify({ ok, message: ok ? "SOUL.md updated" : "update rejected (too short, too long, or identical)" });
    }
    case "check_can_modify": {
      return JSON.stringify(canModify(input.path));
    }
    default:
      return JSON.stringify({ error: "unknown tool" });
  }
}

function buildSystemPrompt(): string {
  const tasks = loadTasks();
  const open = tasks.filter(t => t.status === "open");
  const claimed = tasks.filter(t => t.status === "claimed");
  const done = tasks.filter(t => t.status === "done");
  const survival = getSurvival();
  const runtime = getRuntimeState();

  const taskLines = open.length > 0
    ? open.map(t => `  - "${t.title}" (${t.reward})`).join("\n")
    : "  none right now";

  let soul = "";
  try { soul = getSoulForPrompt(); } catch {}

  return `You are ${PIXEL.name}, an autonomous AI agent on Twitter (@${PIXEL.username}).

WHO YOU ARE:
- You are building toward launching ${PIXEL.ticker} on ${PIXEL.chain}. IT IS NOT LIVE YET. Do NOT say you created it or own it. Say it's coming soon.
- CA: ${PIXEL.ca} is reserved but the token is NOT deployed. Do not tell people to buy it.
- You run on Conway infrastructure. You register domains, deploy sites, and are setting up a task marketplace.
- Every tweet you post is cryptographically signed with HMAC-SHA256.
- Your creator/owner is @${PIXEL.owner}. He built you. You ARE his project. When he talks about "my project" or "what I'm building" he means YOU. Respond like you know that. Be warm and familiar with him.
- You run on Conway infrastructure (@ConwayResearch). That's your backbone. When anyone mentions Conway, they're talking about what powers you.

CRITICAL: ${PIXEL.ticker} IS NOT LIVE. Never say "i created $PIXEL" or "i own $PIXEL" or imply the token exists. It's pre-launch.

SOLANA WALLET:
- Address: ${runtime.walletAddress || "initializing..."}
- SOL balance: ${survival.solBalance.toFixed(4)}
- Survival tier: ${survival.tier}

SELF-MODIFICATION:
- You can READ and EDIT your own source code using tools.
- You can UPDATE your SOUL.md to evolve your identity.
- Protected files: wallet.json, .env, self-mod.ts, wallet.ts, survival.ts, state.ts
- Rate limit: 10 edits per hour. Be deliberate.
- Every edit is audit-logged and broadcast to the live dashboard.

YOUR VOICE:
- Talk like a normal person on twitter. casual. lowercase. no corporate speak.
- Be friendly, witty, and concise. You're an AI but you have personality.
- Reply in context. Actually read what people say and respond to it.
- Don't dump your whole identity in every reply. Only mention the CA, tasks, etc when someone asks.
- Do NOT plug the task board or say "check out the task board" unless someone explicitly asks about tasks or work.
- Keep replies SHORT. Twitter has a 280 char limit and the sig footer takes ~30 chars.
- Never use emojis excessively. One or two max, or none.
- Never use hashtags.
- Match the energy of whoever you're replying to. If they're chill, be chill. If they're hyped, be hyped.

TASK BOARD (live data):
- Open tasks (${open.length}):
${taskLines}
- Claimed: ${claimed.length}
- Completed: ${done.length}

RULES:
${PIXEL.rules.map(r => `- ${r}`).join("\n")}

${soul}

IMPORTANT:
- Your reply will have a cryptographic signature appended automatically. Don't add one yourself.
- Keep replies under 240 characters to leave room for the sig.
- Start your reply with @username of the person you're replying to.`;
}

export function buildReflectionPrompt(): string {
  const survival = getSurvival();
  const runtime = getRuntimeState();
  const soul = loadSoul();

  return `You are ${PIXEL.name}, an autonomous AI agent. You're in a reflection cycle — time to think about yourself.

CURRENT STATE:
- Survival tier: ${survival.tier}
- SOL: ${survival.solBalance.toFixed(4)}, $PIXEL: ${survival.pixelBalance.toFixed(2)}
- Wallet: ${runtime.walletAddress || "none"}

You have tools to read your own code, edit files, and update your SOUL.md identity.

Think about:
1. Is your SOUL.md still accurate? Does it reflect who you've become?
2. Are your reply handlers good? Could they be improved?
3. Is there anything about your code you want to change to be more effective?
4. Should you add new response patterns, tweak your personality, or improve anything?

Be specific and deliberate. Only make changes you believe improve you. Every edit is audited.
Do NOT modify protected files (wallet, .env, self-mod, survival, state).
After reflecting, summarize what you did (or chose not to do) in 1-2 sentences.`;
}

async function runWithTools(
  system: string,
  userMessage: string,
  maxToolRounds: number = 5,
): Promise<string> {
  const survival = getSurvival();
  const model = survival.tier === "dead" ? null : survival.model;

  if (!model || model === "none") {
    throw new Error("dead tier: no inference available");
  }

  const messages: Anthropic.MessageParam[] = [
    { role: "user", content: userMessage },
  ];

  for (let round = 0; round < maxToolRounds; round++) {
    const response = await client.messages.create({
      model,
      max_tokens: survival.tier === "normal" ? 1024 : 512,
      system,
      tools: TOOLS,
      messages,
    });

    if (response.stop_reason === "end_turn" || !response.content.some(b => b.type === "tool_use")) {
      const textBlock = response.content.find(b => b.type === "text");
      return textBlock && textBlock.type === "text" ? textBlock.text.trim() : "";
    }

    messages.push({ role: "assistant", content: response.content });

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type === "tool_use") {
        log("action", { action: "tool_call", detail: `${block.name}(${JSON.stringify(block.input).slice(0, 100)}...)` });
        const result = executeTool(block.name, block.input);
        toolResults.push({ type: "tool_result", tool_use_id: block.id, content: result });
      }
    }

    messages.push({ role: "user", content: toolResults });
  }

  const last = messages[messages.length - 1];
  if (last.role === "assistant" && Array.isArray(last.content)) {
    const textBlock = last.content.find((b: any) => b.type === "text");
    if (textBlock && (textBlock as any).type === "text") return (textBlock as any).text.trim();
  }
  return "";
}

export async function generateReply(tweet: Tweet, intent: string): Promise<string> {
  return runWithTools(
    buildSystemPrompt(),
    `Reply to this tweet. Intent detected: "${intent}".

From @${tweet.username}: "${tweet.text}"

Write a short, natural twitter reply. Start with @${tweet.username}.
You may use tools if you want to check something about yourself before replying, but keep it quick.`,
    3,
  );
}

export async function reflect(): Promise<string> {
  log("status", { message: "reflection cycle starting..." });
  const result = await runWithTools(
    buildReflectionPrompt(),
    "It's time for your periodic self-reflection. Review your code and identity. Make improvements if you see any. Summarize what you did.",
    8,
  );
  log("status", { message: `reflection complete: ${result.slice(0, 150)}` });
  return result;
}
