// Servidor Express del backend.

import "./load_env.js"; // tiene que ir el primero, antes que cualquier otro import
import express from "express";
import cors from "cors";
import { runAnalysis, runAnalysisWithManualWhitepaper } from "./analyze.js";
import { getMetadataNames } from "./metadata.js";
import { getNetwork } from "./config.js";

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const NETWORK = getNetwork();
// base58 de Solana: 32-44 chars, sin 0/O/I/l
const MINT_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

app.use(cors());
app.use(express.json({ limit: "50kb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, network: NETWORK });
});

app.post("/api/analyze", async (req, res) => {
  const mint = typeof req.body?.mint === "string" ? req.body.mint.trim() : "";
  if (!MINT_REGEX.test(mint)) {
    return res.status(400).json({ error: "Dirección de mint no válida" });
  }
  try {
    const result = await runAnalysis(mint);
    if (!result) return res.status(404).json({ error: `Mint no encontrado en ${NETWORK}` });
    res.json(result);
  } catch (err) {
    console.error("Error analizando mint:", err);
    res.status(500).json({ error: "Error interno al analizar el mint" });
  }
});

// Igual que /api/analyze pero el usuario sube el PDF del whitepaper en el body.
app.post(
  "/api/analyze/with-whitepaper",
  express.raw({ type: "application/pdf", limit: "15mb" }),
  async (req, res) => {
    const mint = typeof req.query.mint === "string" ? req.query.mint.trim() : "";
    if (!MINT_REGEX.test(mint)) {
      return res.status(400).json({ error: "Dirección de mint no válida" });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ error: "Se esperaba un PDF en el cuerpo (Content-Type: application/pdf)" });
    }
    try {
      const result = await runAnalysisWithManualWhitepaper(mint, req.body);
      if (!result) return res.status(404).json({ error: `Mint no encontrado en ${NETWORK}` });
      res.json(result);
    } catch (err) {
      console.error("Error analizando mint con whitepaper manual:", err);
      res.status(500).json({ error: "Error interno al analizar el whitepaper aportado" });
    }
  },
);

// Lo usa el panel del wallet para sacar name/symbol de varios tokens de golpe.
app.post("/api/metadata/batch", async (req, res) => {
  const mints = Array.isArray(req.body?.mints) ? req.body.mints : null;
  if (!mints || mints.length === 0 || mints.length > 100) {
    return res.status(400).json({ error: "El campo 'mints' debe ser un array de 1 a 100 elementos" });
  }
  if (!mints.every((m: unknown) => typeof m === "string" && MINT_REGEX.test(m))) {
    return res.status(400).json({ error: "Todos los mints deben ser direcciones base58 válidas" });
  }
  try {
    const metadata = await getMetadataNames(mints);
    res.json({ metadata });
  } catch (err) {
    console.error("Error en metadata batch:", err);
    res.status(500).json({ error: "Error interno al leer metadata" });
  }
});

app.listen(PORT, () => {
  console.log(`Backend MiCA-Checker escuchando en http://localhost:${PORT} (red: ${NETWORK})`);
});
