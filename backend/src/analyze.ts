// Orquesta el análisis: on-chain + metadata + whitepaper + ESMA + IA.

import { analyzeOnChain, getTopHolderPercentage, OnChainData } from "./solana.js";
import { getMetadata, TokenMetadata } from "./metadata.js";
import {
  analyzeWhitepaperFromPdfBuffer,
  analyzeWhitepaperFromUrl,
  verifyWhitepaperBelongsToToken,
  WhitepaperReport,
  WhitepaperResult,
} from "./whitepaper.js";
import { checkEsma, EsmaReport } from "./esma.js";
import { buildEvidences, computeScore, scoreBand, Evidence, ScoreBand } from "./scoring.js";
import { analyzePdfWithAi, analyzeWithAi, verifyWhitepaperWithAi, AiAnalysis } from "./ai.js";

export type AnalyzeResponse = {
  mint: string;
  score: number;
  band: ScoreBand;
  evidences: Evidence[];
  onChain: OnChainData;
  metadata: TokenMetadata | null;
  whitepaper: WhitepaperReport | null;
  esma: EsmaReport | null;
  ai: AiAnalysis | null;
  topHolderPct: number | null;
  warnings: string[];
};

type BaseAnalysis = {
  mint: string;
  onChain: OnChainData;
  metadata: TokenMetadata | null;
  topHolderPct: number | null;
  esma: EsmaReport | null;
  whitepaperResult: WhitepaperResult | null;
  precomputedAi: AiAnalysis | null;
  warnings: string[];
};

async function runBaseAnalysis(mint: string): Promise<BaseAnalysis | null> {
  const onChain = await analyzeOnChain(mint);
  if (!onChain) return null;

  const warnings: string[] = [];
  let metadata: TokenMetadata | null = null;
  try {
    metadata = await getMetadata(mint);
  } catch (err) {
    console.warn("No se pudo leer metadata:", err);
    warnings.push("No se pudo leer la metadata Metaplex del token");
  }

  // Estos 3 son lentos y van por su cuenta, así que los lanzamos en paralelo.
  const esmaProfile = metadata
    ? {
        issuerName: metadata.name,
        commercialName: metadata.name,
        tokenSymbol: metadata.symbol,
        websiteUrl: metadata.website,
        whitepaperUrl: metadata.whitepaperUrl,
      }
    : null;

  const [topHolderPct, whitepaperFromMetadata, esma] = await Promise.all([
    getTopHolderPercentage(mint, onChain.supply),
    metadata?.whitepaperUrl ? analyzeWhitepaperFromUrl(metadata.whitepaperUrl, "metadata") : Promise.resolve(null),
    esmaProfile ? checkEsma(esmaProfile) : Promise.resolve(null),
  ]);

  // Si la metadata no enlazó wp (o falló) y ESMA tiene uno, lo probamos a ver si pega.
  let whitepaperResult: WhitepaperResult | null = whitepaperFromMetadata;
  if (metadata?.whitepaperUrl && (!whitepaperFromMetadata || !whitepaperFromMetadata.report.fetched)) {
    warnings.push("Whitepaper enlazado en metadata pero no descargable");
  }
  const metadataWpFailed = !whitepaperFromMetadata?.report.fetched;
  const esmaTopMatch = esma && esma.status !== "skipped" && esma.status !== "error" ? esma.matches[0] : null;
  const esmaWpUrl = esmaTopMatch?.whitepaperUrl?.trim() || "";

  if (metadataWpFailed && esmaWpUrl && metadata) {
    const downloaded = await analyzeWhitepaperFromUrl(esmaWpUrl, "esma", false);
    if (!downloaded.report.fetched) {
      warnings.push("Whitepaper publicado en ESMA no se pudo descargar");
    } else {
      const verifyProfile = {
        name: metadata.name,
        symbol: metadata.symbol,
        mint,
        issuerName: esmaTopMatch?.legalEntityName || esmaTopMatch?.commercialName,
      };
      const verify = verifyWhitepaperBelongsToToken(downloaded.text, verifyProfile);
      let belongs = verify.ok;
      let aiVerdict = null as Awaited<ReturnType<typeof verifyWhitepaperWithAi>>;
      // Si la heurística no lo tiene claro, preguntamos a la IA.
      if (!belongs && verify.ambiguous) {
        aiVerdict = await verifyWhitepaperWithAi(downloaded.text, verifyProfile);
        if (aiVerdict?.belongs) belongs = true;
      }
      if (belongs) {
        whitepaperResult = {
          text: downloaded.text,
          report: { ...downloaded.report, verified: true },
        };
      } else {
        const reason = aiVerdict ? aiVerdict.reason : `señales: ${verify.signals.join(", ") || "ninguna"}`;
        warnings.push(`Whitepaper de ESMA descartado: no parece corresponder al token (${reason})`);
      }
    }
  }

  if (esma?.status === "error") {
    warnings.push(`Registro ESMA: ${esma.reason}`);
  } else if (esma && esma.status !== "skipped" && esma.failedDatasets.length) {
    warnings.push(`ESMA: no se pudieron descargar los datasets ${esma.failedDatasets.join(", ")}`);
  }

  return { mint, onChain, metadata, topHolderPct, esma, whitepaperResult, precomputedAi: null, warnings };
}

async function composeResponse(base: BaseAnalysis): Promise<AnalyzeResponse> {
  const whitepaper = base.whitepaperResult?.report ?? null;
  const ai = base.precomputedAi
    ?? (base.whitepaperResult?.text ? await analyzeWithAi(base.whitepaperResult.text) : null);
  const evidences = buildEvidences(base.onChain, base.metadata, base.topHolderPct, whitepaper, base.esma, ai);
  const score = computeScore(evidences);
  const band = scoreBand(score);
  return {
    mint: base.mint,
    score,
    band,
    evidences,
    onChain: base.onChain,
    metadata: base.metadata,
    whitepaper,
    esma: base.esma,
    ai,
    topHolderPct: base.topHolderPct,
    warnings: base.warnings,
  };
}

export async function runAnalysis(mint: string): Promise<AnalyzeResponse | null> {
  const base = await runBaseAnalysis(mint);
  if (!base) return null;
  return composeResponse(base);
}

// Igual que runAnalysis pero con el PDF del whitepaper subido a mano.
export async function runAnalysisWithManualWhitepaper(
  mint: string,
  pdfBuffer: Buffer,
): Promise<AnalyzeResponse | null> {
  const base = await runBaseAnalysis(mint);
  if (!base) return null;

  // Si ya tenemos un wp del análisis automático, ignoramos el que sube el usuario.
  if (base.whitepaperResult?.report.fetched) {
    base.warnings.push("Se ignoró el whitepaper manual: el análisis automático ya obtuvo uno.");
    return composeResponse(base);
  }

  const downloaded = await analyzeWhitepaperFromPdfBuffer(pdfBuffer);

  // Caso 1: pdf-parse pudo sacar texto → flujo normal (heurística + IA si dudoso).
  if (downloaded.report.fetched) {
    if (!base.metadata) {
      base.warnings.push("No hay metadata para verificar que el whitepaper aportado corresponde al token.");
      return composeResponse(base);
    }
    const verifyProfile = { name: base.metadata.name, symbol: base.metadata.symbol, mint };
    const verify = verifyWhitepaperBelongsToToken(downloaded.text, verifyProfile);
    let belongs = verify.ok;
    let aiVerdict = null as Awaited<ReturnType<typeof verifyWhitepaperWithAi>>;
    if (!belongs && verify.ambiguous) {
      aiVerdict = await verifyWhitepaperWithAi(downloaded.text, verifyProfile);
      if (aiVerdict?.belongs) belongs = true;
    }
    if (!belongs) {
      const reason = aiVerdict ? aiVerdict.reason : `señales: ${verify.signals.join(", ") || "ninguna"}`;
      base.warnings.push(`Whitepaper aportado descartado: no parece corresponder al token (${reason}).`);
      return composeResponse(base);
    }
    base.whitepaperResult = downloaded;
    return composeResponse(base);
  }

  // Caso 2: pdf-parse no sacó texto (PDF escaneado/imágenes) → mandamos el PDF entero a Claude
  // y que haga OCR + análisis en una sola llamada.
  if (!base.metadata) {
    base.warnings.push("PDF sin texto extraíble y no hay metadata para verificarlo con IA.");
    return composeResponse(base);
  }
  const pdfProfile = { name: base.metadata.name, symbol: base.metadata.symbol, mint };
  const pdfVerdict = await analyzePdfWithAi(pdfBuffer, pdfProfile);
  if (!pdfVerdict) {
    base.warnings.push(
      "El whitepaper aportado no contiene texto extraíble y la IA no pudo analizarlo " +
      "(falta ANTHROPIC_API_KEY o la llamada falló).",
    );
    return composeResponse(base);
  }
  if (!pdfVerdict.belongs) {
    base.warnings.push(`Whitepaper aportado descartado por IA: ${pdfVerdict.reason}`);
    return composeResponse(base);
  }
  base.whitepaperResult = {
    text: "",
    report: {
      url: "",
      fetched: true,
      contentType: "pdf",
      textLength: 0,
      sections: pdfVerdict.sections,
      source: "manual",
      verified: true,
    },
  };
  base.precomputedAi = pdfVerdict.analysis;
  return composeResponse(base);
}
