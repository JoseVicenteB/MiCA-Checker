// Subida manual del PDF del whitepaper cuando no se encuentra de otra forma.

import { useState } from "react";

type Props = {
  onUpload: (file: File) => void;
  disabled?: boolean;
};

// 10 MB, igual que el límite del backend.
const MAX_BYTES = 10 * 1024 * 1024;

export default function ManualWhitepaperUpload({ onUpload, disabled }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    setError("");
    if (!f) {
      setFile(null);
      return;
    }
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setError("El archivo debe ser un PDF.");
      setFile(null);
      return;
    }
    if (f.size > MAX_BYTES) {
      setError("El archivo supera el límite de 10 MB.");
      setFile(null);
      return;
    }
    setFile(f);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Selecciona un PDF antes de continuar.");
      return;
    }
    setError("");
    onUpload(file);
  }

  return (
    <form onSubmit={handleSubmit} className="mint-form">
      <h3>Subir whitepaper manualmente</h3>
      <p className="wp-upload-help">
        No se encontró whitepaper en la metadata del token ni en el registro ESMA. Puedes
        aportar el PDF aquí para analizar su contenido. Se mantendrá la penalización por
        no haberlo notificado oficialmente, pero se sumarán puntos por las secciones MiCA que contenga.
      </p>
      <label htmlFor="wp-input">Archivo PDF (máx. 10 MB):</label>
      <input
        id="wp-input"
        type="file"
        accept=".pdf,application/pdf"
        onChange={handleFileChange}
        disabled={disabled}
      />
      <button type="submit" disabled={disabled || !file}>
        {disabled ? "Analizando..." : "Analizar con este whitepaper"}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
