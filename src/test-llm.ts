import "dotenv/config";
import Anthropic from "@anthropic-ai/sdk";

async function main() {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const r = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 50,
    messages: [{ role: "user", content: "say hi in 5 words" }],
  });
  console.log("OK:", r.content[0].type === "text" ? r.content[0].text : r.content[0]);
}

main().catch((e) => console.error("FAILED:", e.message));
