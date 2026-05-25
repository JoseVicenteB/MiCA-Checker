// Página principal: panel del wallet + formulario + resultado + subida manual del wp.

import { useState } from "react";
import MintForm from "../components/MintForm";
import ResultCard from "../components/ResultCard";
import WalletPanel from "../components/WalletPanel";
import ManualWhitepaperUpload from "../components/ManualWhitepaperUpload";
import { analyzeMint, analyzeMintWithManualWhitepaper, type AnalyzeResponse } from "../api";

export default function Home() {
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Guardamos el mint para que la subida manual sepa a qué token aplicar el wp.
  const [lastMint, setLastMint] = useState("");

  async function handleAnalyze(mint: string) {
    setLoading(true);
    setError("");
    setResult(null);
    setLastMint(mint);
    try {
      const data = await analyzeMint(mint);
      setResult(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error desconocido";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  async function handleAnalyzeWithManualWhitepaper(file: File) {
    if (!lastMint) return;
    setLoading(true);
    setError("");
    try {
      const data = await analyzeMintWithManualWhitepaper(lastMint, file);
      setResult(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error desconocido";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  const needsManualWhitepaper = result && (!result.whitepaper || !result.whitepaper.fetched);

  return (
    <>
      <p className="subtitle">
        Comprueba la fiabilidad de un token de la red Solana ({import.meta.env.VITE_SOLANA_NETWORK || "devnet"}) frente a la regulación MiCA.
      </p>

      <WalletPanel onAnalyze={handleAnalyze} disabled={loading} />
      <MintForm onAnalyze={handleAnalyze} disabled={loading} />

      {error && <p className="error">{error}</p>}
      {result && <ResultCard result={result} />}
      {needsManualWhitepaper && (
        <ManualWhitepaperUpload onUpload={handleAnalyzeWithManualWhitepaper} disabled={loading} />
      )}

      <p className="disclaimer">
        Este resultado es informativo y no constituye asesoramiento legal ni certificación MiCA.
      </p>
    </>
  );
}
