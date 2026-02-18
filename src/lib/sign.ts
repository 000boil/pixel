import { createHmac } from "crypto";

const SECRET_ENV = "AI_SIGN_SECRET";

function getSecret(): string {
  const s = process.env[SECRET_ENV];
  if (!s || s.length < 32)
    throw new Error(
      `Set AI_SIGN_SECRET (min 32 chars) for tweet signing. Generate: openssl rand -hex 32`
    );
  return s;
}

export function sign(content: string): string {
  const secret = getSecret();
  return createHmac("sha256", secret).update(content).digest("hex").slice(0, 64);
}

export function verify(content: string, signature: string): boolean {
  const expected = sign(content);
  return expected === signature;
}

export function appendProof(content: string, txHash?: string): string {
  const maxContent = 265;
  const truncated = content.length > maxContent ? content.slice(0, maxContent - 3) + "…" : content;
  const sig = sign(truncated);
  let footer = `\n— AI · sig:${sig.slice(0, 12)}`;
  if (txHash) footer += ` tx:${txHash.slice(0, 10)}`;
  return truncated + footer;
}
