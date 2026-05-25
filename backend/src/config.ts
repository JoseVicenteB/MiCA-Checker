// Lee la red y el RPC de Solana de las variables de entorno.

import { clusterApiUrl, Cluster } from "@solana/web3.js";

const VALID: Cluster[] = ["devnet", "testnet", "mainnet-beta"];

export function getNetwork(): Cluster {
  const n = (process.env.SOLANA_NETWORK || "devnet").trim() as Cluster;
  // Si la red no es válida, devuelvo devnet para no liarla en mainnet sin querer.
  return VALID.includes(n) ? n : "devnet";
}

export function getRpcEndpoint(): string {
  // Si hay RPC propio (Helius, etc.) lo usamos. Si no, el público.
  return (process.env.SOLANA_RPC_URL || "").trim() || clusterApiUrl(getNetwork());
}
