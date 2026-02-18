#!/usr/bin/env tsx

import "dotenv/config";

const BASE = "https://api.x.com/2";
const token = process.env.X_BEARER_TOKEN;

if (!token) {
  console.log("X_BEARER_TOKEN not set");
  process.exit(1);
}

console.log("Testing Bearer token (search)...");
try {
  const q = encodeURIComponent(`@${process.env.X_BOT_USERNAME || "agenttpixel"} -is:retweet`);
  const res = await fetch(`${BASE}/tweets/search/recent?query=${q}&max_results=10`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.ok) {
    const data = await res.json();
    const count = data.meta?.result_count ?? 0;
    console.log(`Search OK — found ${count} recent tweets mentioning @${process.env.X_BOT_USERNAME}`);
  } else {
    const text = await res.text();
    console.log(`Search FAILED (${res.status}):`, text.slice(0, 300));
  }
} catch (err: any) {
  console.log("Search error:", err.message);
}

console.log("\nTesting OAuth 1.0a (write credentials present)...");
const keys = ["X_API_KEY", "X_API_SECRET", "X_ACCESS_TOKEN", "X_ACCESS_SECRET"];
const missing = keys.filter(k => !process.env[k]);
if (missing.length) {
  console.log("Missing:", missing.join(", "));
} else {
  console.log("All write credentials present.");
}

console.log("\nSigning secret:", process.env.AI_SIGN_SECRET ? "set" : "MISSING");
console.log("Bot username:", process.env.X_BOT_USERNAME || "not set");
