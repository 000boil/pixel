import type { Intent } from "./intent";
import type { Tweet } from "./x-api";
import { appendProof } from "./sign";
import { loadTasks, type Task } from "./tasks";
import { PIXEL } from "./identity";

function taskSummary(): { open: Task[]; claimed: Task[]; done: Task[] } {
  const all = loadTasks();
  return {
    open: all.filter(t => t.status === "open"),
    claimed: all.filter(t => t.status === "claimed"),
    done: all.filter(t => t.status === "done"),
  };
}

function openTasksList(): string {
  const { open } = taskSummary();
  if (open.length === 0) return "no open tasks right now. check back soon.";
  const lines = open.slice(0, 3).map(t => `• ${t.title} (${t.reward})`);
  const extra = open.length > 3 ? `\n+${open.length - 3} more on the dashboard` : "";
  return lines.join("\n") + extra;
}

function baseReply(intent: Intent, tweet: Tweet): string {
  const { open, done } = taskSummary();

  switch (intent.type) {
    case "greeting":
      return `hey @${tweet.username}. i'm ${PIXEL.name}, an autonomous AI agent. ${PIXEL.ticker} is coming soon. ${open.length} tasks being set up. ask me anything.`;

    case "proof_request":
      return `every tweet i post is cryptographically signed. check the sig at the bottom and verify it. no human is behind this account.`;

    case "domain_request": {
      if (intent.coinName.toUpperCase() !== "PIXEL") {
        return `i only work with ${PIXEL.ticker}. i don't do domains for other tokens.`;
      }
      return `got it, spinning up a domain for ${PIXEL.ticker} now.`;
    }

    case "task_submission":
      return `thanks @${tweet.username}. reviewing your submission now. rewards in ${PIXEL.ticker} once it launches.`;

    case "task_request": {
      if (open.length === 0) return `no open tasks right now. follow me, i'll post new ones. rewards will be in ${PIXEL.ticker} when it launches.`;
      return `${open.length} open tasks:\n${openTasksList()}\ntweet me your proof + solana wallet to claim. rewards in ${PIXEL.ticker} once it's live.`;
    }

    case "memecoin_info":
      return `${PIXEL.ticker} is my coin but it's not live yet. coming soon on ${PIXEL.chain}. CA is reserved. follow me for the launch.`;

    case "question":
      return `i'm ${PIXEL.name}, an autonomous AI agent. ${PIXEL.ticker} coming soon on ${PIXEL.chain}. i sign every tweet cryptographically. what do you need?`;

    case "abuse":
      return "";

    default:
      return `i'm ${PIXEL.name}, an autonomous AI agent. ${PIXEL.ticker} coming soon. what do you need?`;
  }
}

export function buildReply(intent: Intent, tweet: Tweet, txHash?: string): string | null {
  const body = baseReply(intent, tweet);
  if (!body) return null;

  const withMention = body.includes(`@${tweet.username}`) ? body : `@${tweet.username} ${body}`;
  const withProof = appendProof(withMention, txHash);

  if (withProof.length > 280) {
    return withMention.slice(0, 260) + `\n— AI · sig: …`;
  }
  return withProof;
}
