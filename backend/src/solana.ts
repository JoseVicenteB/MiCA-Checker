// Lee datos del mint en Solana (programa, supply, autoridades, holders).

import { Connection, PublicKey } from "@solana/web3.js";
import { getMint, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { getRpcEndpoint } from "./config.js";

const connection = new Connection(getRpcEndpoint(), "confirmed");

export type OnChainData = {
  mint: string;
  program: "spl-token" | "token-2022" | "unknown";
  decimals: number;
  supply: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
};

function detectProgram(owner: PublicKey): OnChainData["program"] {
  if (owner.equals(TOKEN_PROGRAM_ID)) return "spl-token";
  if (owner.equals(TOKEN_2022_PROGRAM_ID)) return "token-2022";
  return "unknown";
}

// Si una sola cuenta tiene mucho del supply, mala señal para MiCA.
export async function getTopHolderPercentage(
  mint: string,
  supply: string,
): Promise<number | null> {
  if (!supply || supply === "0") return null;
  try {
    const res = await connection.getTokenLargestAccounts(new PublicKey(mint));
    if (!res.value?.length) return null;
    // x10000 para que queden 2 decimales (BigInt no tiene decimales).
    return Number((BigInt(res.value[0].amount) * 10000n) / BigInt(supply)) / 100;
  } catch (err) {
    console.warn("No se pudo leer largest accounts:", err);
    return null;
  }
}

export async function analyzeOnChain(mint: string): Promise<OnChainData | null> {
  let mintPk: PublicKey;
  try {
    mintPk = new PublicKey(mint);
  } catch {
    return null;
  }

  const accountInfo = await connection.getAccountInfo(mintPk);
  if (!accountInfo) return null;

  const program = detectProgram(accountInfo.owner);
  // Si no sabemos qué programa es, lo intentamos con el SPL Token normal a ver.
  const programId = program === "token-2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
  const info = await getMint(connection, mintPk, undefined, programId);

  return {
    mint,
    program,
    decimals: info.decimals,
    supply: info.supply.toString(),
    mintAuthority: info.mintAuthority?.toBase58() ?? null,
    freezeAuthority: info.freezeAuthority?.toBase58() ?? null,
  };
}
