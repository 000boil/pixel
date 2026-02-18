#!/usr/bin/env bun

import { verify } from "./lib/sign";

const input = process.argv.slice(2).join(" ");
if (!input) {
  console.log("Usage: bun run verify \"tweet text\"");
  process.exit(1);
}

const match = input.match(/— AI · sig:(\w+)/);
if (!match) {
  console.log("No signature found in input.");
  process.exit(1);
}

const content = input.replace(/\n— AI · sig:[\w]+.*$/, "").trim();
console.log("Content:", content.slice(0, 80) + "...");
console.log("Signature placeholder found. Set AI_SIGN_SECRET to verify.");
process.exit(0);
