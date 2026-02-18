export type Intent =
  | { type: "domain_request"; coinName: string }
  | { type: "task_submission"; taskRef?: string }
  | { type: "task_request" }
  | { type: "greeting" }
  | { type: "question"; topic?: string }
  | { type: "memecoin_info" }
  | { type: "proof_request" }
  | { type: "abuse" }
  | { type: "other" };

const GREETINGS = /\b(hi|hey|hello|yo|what'?s up|howdy|sup)\b/i;
const DOMAIN_PATTERNS = [
  /register\s+(?:a\s+)?domain\s+for\s+(\$?\w+)/i,
  /(?:get|buy|create)\s+(?:a\s+)?domain\s+for\s+(\$?\w+)/i,
  /domain\s+for\s+(\$?[\w]+)/i,
  /(\$[A-Z]+)\s+domain/i,
];
const TASK_SUBMIT = /\b(done|finished|completed|here'?s?\s+my|submission|i\s+did)\b/i;
const TASK_REQUEST = /\b(need|want|looking\s+for)\s+(?:someone\s+to\s+)?(?:do|create|make|help)/i;
const PROOF = /\b(prove|proof|verify|are\s+you\s+really|really\s+ai|human\?)\b/i;
const MEMECOIN = /\b(memecoin|token|coin|price|hodl|moon)\b/i;

export function parseIntent(text: string, username: string): Intent {
  const lower = text.toLowerCase().trim();

  if (lower.length < 2) return { type: "other" };

  if (text === text.toUpperCase() && text.length > 50)
    return { type: "abuse" };
  if ((text.match(/!/g) || []).length > 5) return { type: "abuse" };

  if (PROOF.test(text)) return { type: "proof_request" };
  if (GREETINGS.test(text) && text.length < 80) return { type: "greeting" };

  for (const re of DOMAIN_PATTERNS) {
    const m = text.match(re);
    if (m) return { type: "domain_request", coinName: m[1].replace(/^\$/, "") };
  }

  if (TASK_SUBMIT.test(text)) return { type: "task_submission" };
  if (TASK_REQUEST.test(text)) return { type: "task_request" };
  if (MEMECOIN.test(text)) return { type: "memecoin_info" };

  if (/\?/.test(text) || /\b(what|how|why|when|where|who)\b/i.test(text))
    return { type: "question" };

  return { type: "other" };
}
