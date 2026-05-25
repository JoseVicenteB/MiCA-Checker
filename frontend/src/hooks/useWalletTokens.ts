// Hook que carga el saldo SOL y los tokens fungibles del wallet conectado.

import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { fetchTokensMetadata } from "../api";

export type WalletToken = {
  mint: string;
  amount: number;
  decimals: number;
  program: "spl-token" | "token-2022";
  // Si el token-2022 trae la metadata embebida no la encontramos por Metaplex,
  // así que name/symbol quedan undefined y mostramos solo la mint truncada.
  name?: string;
  symbol?: string;
};

export type WalletStats = { kept: number; discardedNfts: number; discardedEmpty: number };

export function useWalletTokens() {
  const { connection } = useConnection();
  const { publicKey, connected } = useWallet();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [tokens, setTokens] = useState<WalletToken[]>([]);
  const [stats, setStats] = useState<WalletStats>({ kept: 0, discardedNfts: 0, discardedEmpty: 0 });

  useEffect(() => {
    if (!connected || !publicKey) {
      setLoading(false);
      setError("");
      setSolBalance(null);
      setTokens([]);
      setStats({ kept: 0, discardedNfts: 0, discardedEmpty: 0 });
      return;
    }

    setLoading(true);
    setError("");

    (async () => {
      try {
        const [lamports, spl, t22] = await Promise.all([
          connection.getBalance(publicKey),
          connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_PROGRAM_ID }),
          connection.getParsedTokenAccountsByOwner(publicKey, { programId: TOKEN_2022_PROGRAM_ID }),
        ]);

        const toToken = (program: WalletToken["program"]) =>
          ({ account }: { account: { data: { parsed: { info: any } } } }): WalletToken => ({
            mint: account.data.parsed.info.mint,
            amount: account.data.parsed.info.tokenAmount.uiAmount ?? 0,
            decimals: account.data.parsed.info.tokenAmount.decimals,
            program,
          });

        const all = [...spl.value.map(toToken("spl-token")), ...t22.value.map(toToken("token-2022"))];
        const byMint = new Map<string, WalletToken>();
        all.forEach((t) => byMint.has(t.mint) || byMint.set(t.mint, t));
        const deduped = [...byMint.values()];

        // MiCA solo va de tokens fungibles. Quitamos NFTs y cuentas vacías para no analizar tonterías.
        let discardedNfts = 0;
        let discardedEmpty = 0;
        const fungibles = deduped.filter((t) => {
          if (t.amount === 0) { discardedEmpty++; return false; }
          if (t.decimals === 0 && t.amount === 1) { discardedNfts++; return false; }
          return true;
        });

        fungibles.sort((a, b) => b.amount - a.amount);
        const capped = fungibles.slice(0, 100);

        const metadata = await fetchTokensMetadata(capped.map((t) => t.mint));
        const enriched = capped.map((t) => {
          const m = metadata[t.mint];
          return m ? { ...t, name: m.name, symbol: m.symbol } : t;
        });

        setSolBalance(lamports / LAMPORTS_PER_SOL);
        setTokens(enriched);
        setStats({ kept: enriched.length, discardedNfts, discardedEmpty });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error al leer el wallet");
        setSolBalance(null);
        setTokens([]);
        setStats({ kept: 0, discardedNfts: 0, discardedEmpty: 0 });
      } finally {
        setLoading(false);
      }
    })();
  }, [connected, publicKey, connection]);

  return { loading, error, solBalance, tokens, stats };
}
