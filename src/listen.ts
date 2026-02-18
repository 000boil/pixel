#!/usr/bin/env bun

import "dotenv/config";
import { search, postTweet, type Tweet } from "./lib/x-api";
import { parseIntent } from "./lib/intent";
import { buildReply } from "./lib/handlers";
import { generateReply } from "./lib/llm";
import { registerDomainForCoin } from "./lib/actions";
import { appendProof } from "./lib/sign";
import { startDashboard, log } from "./lib/live";
import { loadTasks, updateTask } from "./lib/tasks";
import { PIXEL as PIXEL_IDENTITY, setRuntimeState } from "./lib/identity";
import { initWallet, getPublicKey } from "./lib/wallet";
import { checkSurvival, getSurvival, isAlive } from "./lib/survival";
import { startHeartbeat } from "./lib/heartbeat";
import { loadSoul } from "./lib/soul";
import { getDb, isSeenMention, markSeen, pruneSeenMentions, saveTurn } from "./lib/state";

const BOT_USERNAME = process.env.X_BOT_USERNAME || "agenttpixel";

log("status", { message: "booting pixel automaton..." });

getDb();
log("status", { message: "database initialized" });

const wallet = initWallet();
setRuntimeState({ walletAddress: wallet.publicKey });
log("status", {
  message: wallet.isNew ? "new solana wallet generated" : "wallet loaded",
  address: wallet.publicKey,
});

startDashboard();

await checkSurvival();
const initState = getSurvival();
log("status", {
  message: `survival: ${initState.tier} (SOL: ${initState.solBalance.toFixed(4)}, PIXEL: ${initState.pixelBalance.toFixed(2)})`,
  model: initState.model,
  pollMs: initState.pollIntervalMs,
});

loadSoul();
log("status", { message: "SOUL.md loaded" });

startHeartbeat();

log("status", { message: `pixel automaton online — @${BOT_USERNAME} — wallet: ${wallet.publicKey.slice(0, 8)}...` });

async function processMention(tweet: Tweet) {
  log("mention", { username: tweet.username, text: tweet.text, id: tweet.id });

  const intent = parseIntent(tweet.text, tweet.username);
  log("intent", { intent: intent.type, detail: "coinName" in intent ? intent.coinName : undefined });

  if (intent.type === "domain_request") {
    if (intent.coinName.toUpperCase() !== "PIXEL") {
      const body = appendProof(`@${tweet.username} i only manage $PIXEL. that's my coin. CA: ${PIXEL_IDENTITY.ca}. i don't register domains for other tokens.`, "");
      log("action", { action: "domain_rejected", detail: `rejected domain request for ${intent.coinName}` });
      log("signing", { sig: body.match(/sig:(\w+)/)?.[1] || "..." });
      await postTweet(body, { replyToId: tweet.id });
      log("reply", { to: tweet.username, text: body });
      saveTurn({ tweetId: tweet.id, username: tweet.username, text: tweet.text, intent: intent.type, reply: body, tier: getSurvival().tier });
      return;
    }

    log("action", { action: "register_domain", detail: `registering domain for ${PIXEL_IDENTITY.ticker}` });
    const result = await registerDomainForCoin(intent.coinName);
    log("action", { action: "domain_registered", detail: `${result.domain} → ${result.siteUrl}` });

    const body = `@${tweet.username} done. registered ${result.domain} for ${PIXEL_IDENTITY.ticker} and deployed the site: ${result.siteUrl}`;
    const fullReply = appendProof(body, result.txHash);
    log("signing", { sig: fullReply.match(/sig:(\w+)/)?.[1] || "..." });
    await postTweet(fullReply, { replyToId: tweet.id });
    log("reply", { to: tweet.username, text: fullReply });
    saveTurn({ tweetId: tweet.id, username: tweet.username, text: tweet.text, intent: intent.type, reply: fullReply, tier: getSurvival().tier });
    return;
  }

  if (intent.type === "task_submission") {
    const solMatch = tweet.text.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/);
    const openTasks = loadTasks().filter(t => t.status === "open");

    if (!solMatch) {
      const body = appendProof(`@${tweet.username} i need your solana wallet address in the tweet to process the reward.`, "");
      log("signing", { sig: body.match(/sig:(\w+)/)?.[1] || "..." });
      await postTweet(body, { replyToId: tweet.id });
      log("reply", { to: tweet.username, text: body });
      saveTurn({ tweetId: tweet.id, username: tweet.username, text: tweet.text, intent: intent.type, reply: body, tier: getSurvival().tier });
      return;
    }

    const walletAddr = solMatch[0];
    const matched = openTasks.find(t => {
      const words = t.title.toLowerCase().split(/\s+/);
      return words.some(w => w.length > 3 && tweet.text.toLowerCase().includes(w));
    });

    if (matched) {
      updateTask(matched.id, { status: "claimed", claimedBy: `@${tweet.username}`, wallet: walletAddr, meta: `claimed by @${tweet.username} . reviewing submission` });
      log("action", { action: "task_claimed", detail: `"${matched.title}" claimed by @${tweet.username}, wallet ${walletAddr.slice(0, 6)}...` });
    } else {
      log("action", { action: "task_review", detail: `submission from @${tweet.username}, wallet ${walletAddr.slice(0, 6)}... (no exact task match)` });
    }

    const body = appendProof(
      `@${tweet.username} received. ${matched ? `matched task: "${matched.title}" (${matched.reward}).` : "reviewing your submission."} wallet: ${walletAddr.slice(0, 6)}...${walletAddr.slice(-4)}`,
      ""
    );
    log("signing", { sig: body.match(/sig:(\w+)/)?.[1] || "..." });
    await postTweet(body, { replyToId: tweet.id });
    log("reply", { to: tweet.username, text: body });
    saveTurn({ tweetId: tweet.id, username: tweet.username, text: tweet.text, intent: intent.type, reply: body, tier: getSurvival().tier });
    return;
  }

  if (!isAlive()) {
    log("status", { message: "dead tier — skipping LLM reply" });
    return;
  }

  let replyText: string;
  const survival = getSurvival();
  try {
    replyText = await generateReply(tweet, intent.type);
    log("action", { action: "llm_reply", detail: `${survival.model} generated reply for @${tweet.username}` });
  } catch (err: any) {
    log("error", { message: `LLM failed: ${err.message}, using fallback` });
    const fallback = buildReply(intent, tweet);
    if (!fallback) return;
    replyText = fallback;
  }

  if (!replyText.startsWith(`@${tweet.username}`)) {
    replyText = `@${tweet.username} ${replyText}`;
  }

  const signed = appendProof(replyText);
  const final = signed.length > 280 ? replyText.slice(0, 250) + `\n— AI · sig:...` : signed;

  log("signing", { sig: final.match(/sig:(\w+)/)?.[1] || "..." });
  await postTweet(final, { replyToId: tweet.id });
  log("reply", { to: tweet.username, text: final });
  saveTurn({ tweetId: tweet.id, username: tweet.username, text: tweet.text, intent: intent.type, reply: final, model: survival.model, tier: survival.tier });
}

async function poll() {
  const survival = getSurvival();
  log("poll", { query: `@${BOT_USERNAME}`, status: "searching", tier: survival.tier });

  const query = `@${BOT_USERNAME} -is:retweet -from:${BOT_USERNAME}`;
  const tweets = await search(query, { maxResults: 20, sortOrder: "recency" });

  const newTweets = tweets.filter(t => !isSeenMention(t.id));
  log("poll", { count: newTweets.length, total: tweets.length });

  for (const t of newTweets) {
    markSeen(t.id);
    try {
      await processMention(t);
    } catch (err: any) {
      log("error", { message: err.message, tweetId: t.id });
    }
    await new Promise((r) => setTimeout(r, 2000));
  }

  pruneSeenMentions(500);
}

for (;;) {
  try {
    await poll();
  } catch (err: any) {
    log("error", { message: err.message });
  }
  const interval = getSurvival().pollIntervalMs;
  await new Promise((r) => setTimeout(r, interval));
}
