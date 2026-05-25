// Panel con los tokens del wallet conectado, para analizarlos con un clic.

import { useMemo, useState } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletTokens, type WalletToken } from "../hooks/useWalletTokens";

type Props = {
  onAnalyze: (mint: string) => void;
  disabled?: boolean;
};

// Si hay más de esto, le pedimos al usuario que filtre.
const PAGE_SIZE = 50;

// Texto a mostrar: si hay nombre/símbolo usamos eso, si no la mint truncada.
function tokenLabel(t: WalletToken): { primary: string; secondary: string } {
  if (t.name || t.symbol) {
    const primary = t.symbol ? `${t.name || ""} (${t.symbol})`.trim() : t.name!;
    return { primary, secondary: t.mint.slice(0, 4) + "…" + t.mint.slice(-4) };
  }
  return { primary: t.mint.slice(0, 4) + "…" + t.mint.slice(-4), secondary: "" };
}

export default function WalletPanel({ onAnalyze, disabled }: Props) {
  const { connected } = useWallet();
  const { loading, error, solBalance, tokens, stats } = useWalletTokens();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? tokens.filter((t) =>
          t.mint.toLowerCase().includes(q) ||
          (t.name || "").toLowerCase().includes(q) ||
          (t.symbol || "").toLowerCase().includes(q),
        )
      : tokens;
    // Los que tienen metadata van primero (ordenados por símbolo), el resto al final por cantidad.
    return [...list].sort((a, b) => {
      const aHas = !!(a.name || a.symbol);
      const bHas = !!(b.name || b.symbol);
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (aHas && bHas) return (a.symbol || a.name || "").localeCompare(b.symbol || b.name || "");
      return b.amount - a.amount;
    });
  }, [tokens, query]);

  const visible = filtered.slice(0, PAGE_SIZE);
  const truncated = filtered.length > PAGE_SIZE;

  return (
    <section className="wallet-panel">
      <div className="wallet-header">
        <h2>Mi wallet</h2>
        <WalletMultiButton />
      </div>

      {!connected && (
        <p className="wallet-hint">
          Conecta Phantom o Solflare (red: {import.meta.env.VITE_SOLANA_NETWORK || "devnet"}) para ver tus tokens y analizarlos con un clic.
        </p>
      )}

      {connected && loading && <p>Cargando tokens del wallet…</p>}
      {connected && error && <p className="error">{error}</p>}

      {connected && !loading && !error && (
        <>
          <p className="wallet-balance">
            Saldo SOL: <strong>{solBalance?.toFixed(4) ?? "—"}</strong>
          </p>

          <p className="wallet-summary">
            {stats.kept} {stats.kept === 1 ? "token fungible" : "tokens fungibles"}
            {(stats.discardedNfts > 0 || stats.discardedEmpty > 0) && (
              <> · descartados {stats.discardedNfts} NFTs y {stats.discardedEmpty} cuentas vacías (MiCA no aplica a NFTs)</>
            )}
          </p>

          {tokens.length === 0 ? (
            <p>No hay tokens fungibles en este wallet.</p>
          ) : (
            <>
              <input
                type="text"
                className="wallet-search"
                placeholder="Buscar por nombre, símbolo o mint…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <table className="wallet-tokens">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Cantidad</th>
                    <th>Programa</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((t) => {
                    const { primary, secondary } = tokenLabel(t);
                    return (
                      <tr key={t.mint}>
                        <td className="wallet-token-name" title={t.mint}>
                          <div>{primary}</div>
                          {secondary && <div className="mono wallet-token-mint">{secondary}</div>}
                        </td>
                        <td>{t.amount}</td>
                        <td>{t.program}</td>
                        <td>
                          <button type="button" onClick={() => onAnalyze(t.mint)} disabled={disabled}>
                            Analizar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {truncated && (
                <p className="wallet-truncated-note">
                  Mostrando {PAGE_SIZE} de {filtered.length} — afina la búsqueda.
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
