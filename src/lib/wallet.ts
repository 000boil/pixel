import {
  Keypair,
  Connection,
  PublicKey,
  LAMPORTS_PER_SOL,
  Transaction,
  SystemProgram,
  clusterApiUrl,
} from "@solana/web3.js";
import {
  getAssociatedTokenAddress,
  getAccount,
  createTransferInstruction,
  getMint,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { existsSync, readFileSync, writeFileSync, mkdirSync, chmodSync } from "fs";
import { dirname } from "path";

const WALLET_PATH = "data/wallet.json";
const RPC_URL = process.env.SOLANA_RPC_URL || clusterApiUrl("mainnet-beta");
const PIXEL_MINT = process.env.PIXEL_MINT_ADDRESS || "";

let keypair: Keypair | null = null;
let connection: Connection | null = null;

function getConnection(): Connection {
  if (!connection) connection = new Connection(RPC_URL, "confirmed");
  return connection;
}

export function initWallet(): { publicKey: string; isNew: boolean } {
  const dir = dirname(WALLET_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  if (existsSync(WALLET_PATH)) {
    const data = JSON.parse(readFileSync(WALLET_PATH, "utf-8"));
    keypair = Keypair.fromSecretKey(Uint8Array.from(data.secretKey));
    return { publicKey: keypair.publicKey.toBase58(), isNew: false };
  }

  keypair = Keypair.generate();
  const data = {
    publicKey: keypair.publicKey.toBase58(),
    secretKey: Array.from(keypair.secretKey),
    createdAt: new Date().toISOString(),
  };
  writeFileSync(WALLET_PATH, JSON.stringify(data, null, 2));
  try { chmodSync(WALLET_PATH, 0o600); } catch {}
  return { publicKey: keypair.publicKey.toBase58(), isNew: true };
}

export function getPublicKey(): string {
  if (!keypair) throw new Error("Wallet not initialized. Call initWallet() first.");
  return keypair.publicKey.toBase58();
}

export async function getSolBalance(): Promise<number> {
  if (!keypair) throw new Error("Wallet not initialized");
  const balance = await getConnection().getBalance(keypair.publicKey);
  return balance / LAMPORTS_PER_SOL;
}

export async function getPixelBalance(): Promise<number> {
  if (!keypair || !PIXEL_MINT) return 0;
  try {
    const mint = new PublicKey(PIXEL_MINT);
    const ata = await getAssociatedTokenAddress(mint, keypair.publicKey);
    const account = await getAccount(getConnection(), ata);
    const mintInfo = await getMint(getConnection(), mint);
    return Number(account.amount) / Math.pow(10, mintInfo.decimals);
  } catch {
    return 0;
  }
}

export async function getBalances(): Promise<{ sol: number; pixel: number }> {
  const [sol, pixel] = await Promise.all([getSolBalance(), getPixelBalance()]);
  return { sol, pixel };
}

export async function transferSol(to: string, amount: number): Promise<string> {
  if (!keypair) throw new Error("Wallet not initialized");
  const conn = getConnection();
  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: keypair.publicKey,
      toPubkey: new PublicKey(to),
      lamports: Math.floor(amount * LAMPORTS_PER_SOL),
    })
  );
  tx.feePayer = keypair.publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  tx.sign(keypair);
  return await conn.sendRawTransaction(tx.serialize());
}

export async function transferPixel(to: string, amount: number): Promise<string> {
  if (!keypair || !PIXEL_MINT) throw new Error("Wallet or PIXEL_MINT not configured");
  const conn = getConnection();
  const mint = new PublicKey(PIXEL_MINT);
  const mintInfo = await getMint(conn, mint);
  const fromAta = await getAssociatedTokenAddress(mint, keypair.publicKey);
  const toAta = await getAssociatedTokenAddress(mint, new PublicKey(to));
  const rawAmount = BigInt(Math.floor(amount * Math.pow(10, mintInfo.decimals)));

  const tx = new Transaction().add(
    createTransferInstruction(fromAta, toAta, keypair.publicKey, rawAmount, [], TOKEN_PROGRAM_ID)
  );
  tx.feePayer = keypair.publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  tx.sign(keypair);
  return await conn.sendRawTransaction(tx.serialize());
}
