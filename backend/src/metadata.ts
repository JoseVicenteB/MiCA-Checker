// Lee la metadata de Metaplex de un mint y el JSON al que apunta.

import { Connection, PublicKey } from "@solana/web3.js";
import { getRpcEndpoint } from "./config.js";

const connection = new Connection(getRpcEndpoint(), "confirmed");
const METADATA_PROGRAM_ID = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

export type TokenMetadata = {
  name: string;
  symbol: string;
  uri: string;
  description: string;
  website: string;
  whitepaperUrl: string;
  suspectedCategory: "EMT" | "ART" | "OTHER";
};

// La PDA de Metaplex se saca con las seeds: "metadata" + programId + mint.
function getMetadataPda(mint: PublicKey): PublicKey {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("metadata"), METADATA_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    METADATA_PROGRAM_ID,
  );
  return pda;
}

// Formato Borsh: 4 bytes con la longitud y luego los bytes utf-8.
// Metaplex rellena con \0 hasta el final, los quitamos.
function readBorshString(buf: Buffer, offset: number) {
  const len = buf.readUInt32LE(offset);
  const end = offset + 4 + len;
  const value = buf.slice(offset + 4, end).toString("utf8").replace(/\0+/g, "").trim();
  return { value, next: end };
}

// Los primeros 65 bytes son la cabecera (clave + update authority + mint).
// Después vienen los 3 strings: name, symbol y uri.
function parseMetadataAccount(data: Buffer) {
  const name = readBorshString(data, 65);
  const symbol = readBorshString(data, name.next);
  const uri = readBorshString(data, symbol.next);
  return { name: name.value, symbol: symbol.value, uri: uri.value };
}

// Heurística simple para adivinar la categoría MiCA mirando name/symbol.
function detectCategory(name: string, symbol: string): TokenMetadata["suspectedCategory"] {
  const text = `${name} ${symbol}`.toLowerCase();
  if (/(usd|eur|stable|usdt|usdc|euro)/.test(text)) return "EMT";
  if (/(asset|gold|commodity|real[-\s]?world)/.test(text)) return "ART";
  return "OTHER";
}

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Devuelve el primer string no vacío de los que le pases.
function pickString(...values: unknown[]): string {
  const found = values.find((v) => typeof v === "string" && v.trim());
  return found ? (found as string).trim() : "";
}

// Versión batch para el panel del wallet: solo name/symbol on-chain, sin tocar el JSON.
export async function getMetadataNames(
  mints: string[],
): Promise<Record<string, { name: string; symbol: string } | null>> {
  const result: Record<string, { name: string; symbol: string } | null> = {};
  if (mints.length === 0) return result;

  const pdas = mints.map((m) => getMetadataPda(new PublicKey(m)));
  const accounts = await connection.getMultipleAccountsInfo(pdas);

  mints.forEach((mint, i) => {
    const acc = accounts[i];
    if (!acc) {
      result[mint] = null;
      return;
    }
    try {
      const { name, symbol } = parseMetadataAccount(acc.data);
      result[mint] = { name, symbol };
    } catch {
      result[mint] = null;
    }
  });
  return result;
}

export async function getMetadata(mint: string): Promise<TokenMetadata | null> {
  const account = await connection.getAccountInfo(getMetadataPda(new PublicKey(mint)));
  if (!account) return null;

  const { name, symbol, uri } = parseMetadataAccount(account.data);
  const json = uri ? await fetchJsonWithTimeout(uri, 8000) : null;
  const obj = json && typeof json === "object" ? json : {};

  return {
    name,
    symbol,
    uri,
    description: pickString(obj.description),
    website: pickString(obj.website, obj.external_url, obj.home_url, obj.links?.website, obj.extensions?.website),
    whitepaperUrl: pickString(obj.whitepaper, obj.whitepaper_url, obj.whitepaperUrl, obj.links?.whitepaper, obj.documentation, obj.docs),
    suspectedCategory: detectCategory(name, symbol),
  };
}
