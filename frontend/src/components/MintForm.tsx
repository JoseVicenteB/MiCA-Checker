// Formulario para introducir el mint y lanzar el análisis.

import { useState } from "react";

type Props = {
  onAnalyze: (mint: string) => void;
  disabled?: boolean;
};

// base58 de Solana (32-44 chars, sin 0/O/I/l).
const MINT_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export default function MintForm({ onAnalyze, disabled }: Props) {
  const [mint, setMint] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = mint.trim();
    if (!MINT_REGEX.test(value)) {
      setError("La dirección no parece un mint válido de Solana (base58, 32-44 caracteres).");
      return;
    }
    setError("");
    onAnalyze(value);
  }

  return (
    <form onSubmit={handleSubmit} className="mint-form">
      <label htmlFor="mint-input">Dirección del token (mint):</label>
      <input
        id="mint-input"
        type="text"
        value={mint}
        onChange={(e) => setMint(e.target.value)}
        placeholder="p. ej. 4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"
        disabled={disabled}
      />
      <button type="submit" disabled={disabled}>
        {disabled ? "Analizando..." : "Analizar"}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
