/**
 * X/Twitter API wrapper — read (search, mentions, user) + write (tweet, reply).
 * Read: Bearer token (X_BEARER_TOKEN)
 * Write: OAuth 1.0a (X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET)
 *
 * Pricing (X API pay-per-use, ~2026):
 * - Post read: $0.005
 * - Post create: $0.010
 * - User lookup: $0.010
 * - Search: ~$0.50/page (100 tweets)
 */

import OAuth from "oauth-1.0a";
import { createHmac } from "crypto";
import { readFileSync } from "fs";

const BASE = "https://api.x.com/2";
const RATE_DELAY_MS = 350;

function getBearerToken(): string {
  if (process.env.X_BEARER_TOKEN) return process.env.X_BEARER_TOKEN;
  try {
    const envFile = readFileSync(
      `${process.env.HOME}/.config/env/global.env`,
      "utf-8"
    );
    const match = envFile.match(/X_BEARER_TOKEN=["']?([^"'\n]+)/);
    if (match) return match[1];
  } catch {}
  throw new Error("X_BEARER_TOKEN not set");
}

function getOAuthCredentials(): {
  apiKey: string;
  apiSecret: string;
  accessToken: string;
  accessSecret: string;
} {
  const apiKey = process.env.X_API_KEY;
  const apiSecret = process.env.X_API_SECRET;
  const accessToken = process.env.X_ACCESS_TOKEN;
  const accessSecret = process.env.X_ACCESS_SECRET;
  if (!apiKey || !apiSecret || !accessToken || !accessSecret) {
    throw new Error(
      "X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_SECRET required for posting"
    );
  }
  return { apiKey, apiSecret, accessToken, accessSecret };
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export interface Tweet {
  id: string;
  text: string;
  author_id: string;
  username: string;
  name: string;
  created_at: string;
  conversation_id: string;
  metrics: { likes: number; retweets: number; replies: number; impressions: number };
  mentions: string[];
  tweet_url: string;
}

function parseTweets(raw: any): Tweet[] {
  if (!raw.data) return [];
  const users: Record<string, any> = {};
  for (const u of raw.includes?.users || []) users[u.id] = u;
  return (Array.isArray(raw.data) ? raw.data : [raw.data]).map((t: any) => {
    const u = users[t.author_id] || {};
    const m = t.public_metrics || {};
    return {
      id: t.id,
      text: t.text,
      author_id: t.author_id,
      username: u.username || "?",
      name: u.name || "?",
      created_at: t.created_at,
      conversation_id: t.conversation_id,
      metrics: {
        likes: m.like_count || 0,
        retweets: m.retweet_count || 0,
        replies: m.reply_count || 0,
        impressions: m.impression_count || 0,
      },
      mentions: (t.entities?.mentions || []).map((m: any) => m.username),
      tweet_url: `https://x.com/${u.username || "?"}/status/${t.id}`,
    };
  });
}

const FIELDS =
  "tweet.fields=created_at,public_metrics,author_id,conversation_id,entities,in_reply_to_user_id&expansions=author_id&user.fields=username,name";

async function apiGet(url: string): Promise<any> {
  const token = getBearerToken();
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 429) {
    const reset = res.headers.get("x-rate-limit-reset");
    const waitSec = reset
      ? Math.max(parseInt(reset) - Math.floor(Date.now() / 1000), 1)
      : 60;
    throw new Error(`Rate limited. Resets in ${waitSec}s`);
  }
  if (!res.ok) throw new Error(`X API ${res.status}: ${await res.text()}`);
  return res.json();
}

function oauthSign(
  method: string,
  url: string,
  body?: string
): Record<string, string> {
  const creds = getOAuthCredentials();
  const oauth = OAuth({
    consumer: { key: creds.apiKey, secret: creds.apiSecret },
    signature_method: "HMAC-SHA1",
    hash_function(base_string, key) {
      return createHmac("sha1", key).update(base_string).digest("base64");
    },
  });
  const req = {
    url,
    method,
    data: body ? {} : undefined,
  };
  const auth = oauth.authorize(req, {
    key: creds.accessToken,
    secret: creds.accessSecret,
  });
  return oauth.toHeader(auth) as Record<string, string>;
}

async function apiPost(url: string, body: object): Promise<any> {
  const bodyStr = JSON.stringify(body);
  const headers = oauthSign("POST", url, bodyStr);
  headers["Content-Type"] = "application/json";
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: bodyStr,
  });
  if (res.status === 429)
    throw new Error("Rate limited on POST. Wait and retry.");
  if (!res.ok) throw new Error(`X API POST ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : {};
}

// ——— READ ———

/** Search recent tweets (last 7 days). ~$0.50/page. */
export async function search(
  query: string,
  opts: { maxResults?: number; sortOrder?: "relevancy" | "recency" } = {}
): Promise<Tweet[]> {
  const maxResults = Math.min(opts.maxResults || 20, 100);
  const encoded = encodeURIComponent(query);
  const url = `${BASE}/tweets/search/recent?query=${encoded}&max_results=${maxResults}&${FIELDS}&sort_order=${opts.sortOrder || "relevancy"}`;
  const raw = await apiGet(url);
  return parseTweets(raw);
}

/** Get mentions for the bot (requires user ID). ~$0.005 per post read. */
export async function getMentions(
  userId: string,
  sinceId?: string
): Promise<Tweet[]> {
  const query = encodeURIComponent(`@${process.env.X_BOT_USERNAME || "conwayai"} -is:retweet`);
  let url = `${BASE}/tweets/search/recent?query=${query}&max_results=100&${FIELDS}&sort_order=recency`;
  if (sinceId) url += `&since_id=${sinceId}`;
  const raw = await apiGet(url);
  return parseTweets(raw);
}

/** Get current user (bot) ID. */
export async function getMe(): Promise<{ id: string; username: string }> {
  const url = `${BASE}/users/me?user.fields=username`;
  const raw = await apiGet(url);
  if (!raw.data) throw new Error("Could not get current user");
  return { id: raw.data.id, username: raw.data.username };
}

/** Fetch a single tweet by ID. */
export async function getTweet(tweetId: string): Promise<Tweet | null> {
  const url = `${BASE}/tweets/${tweetId}?${FIELDS}`;
  const raw = await apiGet(url);
  if (!raw.data) return null;
  const parsed = parseTweets({ ...raw, data: [raw.data] });
  return parsed[0] || null;
}

// ——— WRITE ———

/** Post a tweet. $0.010 per create. */
export async function postTweet(
  text: string,
  opts?: { replyToId?: string }
): Promise<{ id: string }> {
  const url = `${BASE}/tweets`;
  const body: any = { text: text.slice(0, 280) };
  if (opts?.replyToId) body.reply = { in_reply_to_tweet_id: opts.replyToId };
  const raw = await apiPost(url, body);
  if (!raw.data?.id) throw new Error("No tweet ID in response");
  return { id: raw.data.id };
}

/** Delete a tweet by ID. */
export async function deleteTweet(tweetId: string): Promise<boolean> {
  const url = `${BASE}/tweets/${tweetId}`;
  const headers = oauthSign("DELETE", url);
  const res = await fetch(url, { method: "DELETE", headers });
  if (!res.ok) throw new Error(`X API DELETE ${res.status}: ${await res.text()}`);
  const raw = await res.json();
  return raw.data?.deleted === true;
}

/** Get tweets in a conversation thread. */
export async function getConversation(conversationId: string): Promise<Tweet[]> {
  const query = encodeURIComponent(`conversation_id:${conversationId}`);
  const url = `${BASE}/tweets/search/recent?query=${query}&max_results=100&${FIELDS}&sort_order=recency`;
  const raw = await apiGet(url);
  return parseTweets(raw);
}
