import { getBalances } from "./wallet";
import { upsertWalletState, getWalletState, appendAudit } from "./state";
import { getPublicKey } from "./wallet";
import { log } from "./live";

export type SurvivalTier = "normal" | "low_compute" | "critical" | "dead";

export interface SurvivalState {
  tier: SurvivalTier;
  solBalance: number;
  pixelBalance: number;
  model: string;
  pollIntervalMs: number;
}

const TIER_CONFIG: Record<SurvivalTier, { model: string; pollMs: number }> = {
  normal:      { model: "claude-sonnet-4-20250514", pollMs: 60_000 },
  low_compute: { model: "claude-haiku-4-20250414",  pollMs: 120_000 },
  critical:    { model: "claude-haiku-4-20250414",  pollMs: 300_000 },
  dead:        { model: "none",                     pollMs: 600_000 },
};

const DEV_MODE = process.env.PIXEL_DEV_MODE === "1" || process.env.PIXEL_DEV_MODE === "true";

let currentState: SurvivalState = {
  tier: "normal",
  solBalance: 0,
  pixelBalance: 0,
  model: TIER_CONFIG.normal.model,
  pollIntervalMs: TIER_CONFIG.normal.pollMs,
};

function calculateTier(sol: number, pixel: number): SurvivalTier {
  if (DEV_MODE) return "normal";
  const totalValue = pixel + sol * 1000;
  if (totalValue <= 0) return "dead";
  if (totalValue < 100) return "critical";
  if (totalValue < 1000) return "low_compute";
  return "normal";
}

export async function checkSurvival(): Promise<SurvivalState> {
  try {
    const { sol, pixel } = await getBalances();
    const newTier = calculateTier(sol, pixel);
    const oldTier = currentState.tier;

    currentState = {
      tier: newTier,
      solBalance: sol,
      pixelBalance: pixel,
      model: TIER_CONFIG[newTier].model,
      pollIntervalMs: TIER_CONFIG[newTier].pollMs,
    };

    upsertWalletState({
      publicKey: getPublicKey(),
      solBalance: sol,
      pixelBalance: pixel,
      tier: newTier,
    });

    if (oldTier !== newTier) {
      log("status", {
        message: `survival tier: ${oldTier} → ${newTier}`,
        sol: sol.toFixed(4),
        pixel: pixel.toFixed(2),
      });
      appendAudit({
        type: "tier_change",
        description: `${oldTier} → ${newTier} (SOL: ${sol.toFixed(4)}, PIXEL: ${pixel.toFixed(2)})`,
      });
    }

    return currentState;
  } catch (err: any) {
    log("error", { message: `survival check failed: ${err.message}` });
    return currentState;
  }
}

export function getSurvival(): SurvivalState {
  return currentState;
}

export function getTierConfig(tier: SurvivalTier) {
  return TIER_CONFIG[tier];
}

export function isAlive(): boolean {
  return currentState.tier !== "dead";
}
