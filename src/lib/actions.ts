import { transferPixel, getSolBalance } from "./wallet";
import { log } from "./live";
import { appendAudit } from "./state";

export async function registerDomainForCoin(coinName: string): Promise<{
  domain: string;
  siteUrl: string;
  txHash?: string;
}> {
  const domain = `${coinName.toLowerCase()}-coin.xyz`;
  const siteUrl = `https://${domain}`;
  return { domain, siteUrl };
}

export async function payoutTask(
  walletAddress: string,
  amount: number,
  taskId?: string
): Promise<{ txHash?: string; error?: string }> {
  try {
    const sol = await getSolBalance();
    if (sol < 0.001) {
      log("error", { message: "payout failed: insufficient SOL for fees" });
      return { error: "insufficient SOL for transaction fees" };
    }

    const sig = await transferPixel(walletAddress, amount);
    log("action", { action: "payout", detail: `sent ${amount} $PIXEL to ${walletAddress.slice(0, 6)}...`, txHash: sig });
    appendAudit({
      type: "payout",
      description: `sent ${amount} $PIXEL to ${walletAddress.slice(0, 6)}... (task: ${taskId || "manual"})`,
    });
    return { txHash: sig };
  } catch (err: any) {
    log("error", { message: `payout failed: ${err.message}` });
    return { error: err.message };
  }
}
