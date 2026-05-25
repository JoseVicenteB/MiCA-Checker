// Análisis del whitepaper con Claude (Anthropic).
// Si no hay ANTHROPIC_API_KEY, todo devuelve null y el resto del pipeline sigue funcionando.

import Anthropic from "@anthropic-ai/sdk";
import type { WhitepaperSection } from "./whitepaper.js";

export type TokenClassification = "utility" | "e-money" | "asset-referenced" | "other" | "unknown";

export type AiAnalysis = {
  tokenClassification: TokenClassification;
  micaSectionsFound: string[];
  riskSignals: string[];
  summary: string;
};

// Para sanear lo que devuelva el modelo (a veces inventa categorías).
const VALID_CLASSES: TokenClassification[] = ["utility", "e-money", "asset-referenced", "other", "unknown"];

const SYSTEM_PROMPT = `Eres un analista MiCA. Te paso el texto de un whitepaper de un token.
Devuelve SOLO un JSON con esta forma exacta:
{
  "tokenClassification": "utility" | "e-money" | "asset-referenced" | "other" | "unknown",
  "micaSectionsFound": [array de strings, las secciones del Art. 6(1) MiCA presentes],
  "riskSignals": [array de hasta 5 strings con señales de riesgo],
  "summary": "string corto de 2 frases en español"
}
No añadas texto fuera del JSON.`;

export async function analyzeWithAi(text: string): Promise<AiAnalysis | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || !text) return null;

  const client = new Anthropic({ apiKey });
  // Cortamos a 10k chars para que no salga muy caro ni muy lento.
  const truncated = text.slice(0, 10_000);

  try {
    const response = await client.messages.create({
      model: "claude-opus-4-7",
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: truncated }],
    });

    const block = response.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") return null;

    const parsed = JSON.parse(extractJson(block.text));
    if (!parsed || typeof parsed !== "object") return null;

    const cls = VALID_CLASSES.includes(parsed.tokenClassification) ? parsed.tokenClassification : "unknown";
    const sections = Array.isArray(parsed.micaSectionsFound) ? parsed.micaSectionsFound.filter((s: any) => typeof s === "string") : [];
    const signals = Array.isArray(parsed.riskSignals) ? parsed.riskSignals.filter((s: any) => typeof s === "string").slice(0, 5) : [];
    const summary = typeof parsed.summary === "string" ? parsed.summary : "";

    return { tokenClassification: cls, micaSectionsFound: sections, riskSignals: signals, summary };
  } catch (err) {
    console.warn("Análisis IA falló:", err);
    return null;
  }
}

// A veces el modelo envuelve el JSON en ```json ... ```. Quitamos esos backticks.
function extractJson(text: string): string {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) return fence[1].trim();
  return text.trim();
}

export type PdfAiVerdict = {
  belongs: boolean;
  reason: string;
  sections: Record<WhitepaperSection, boolean>;
  analysis: AiAnalysis;
};

const PDF_ANALYSIS_SYSTEM_PROMPT = `Eres un analista MiCA. Te paso un PDF que dice ser el whitepaper de un token y los datos del token.
Tienes que:
1. Decidir si el PDF corresponde realmente a ese token (mismo emisor, mismo símbolo o producto descrito).
2. Detectar cuáles de las 7 secciones del Art. 6(1) MiCA están presentes.
3. Clasificar el token y resumir señales de riesgo.

Devuelve SOLO un JSON con esta forma exacta:
{
  "belongs": true|false,
  "reason": "1 frase corta en español",
  "sections": {
    "issuerInfo": boolean,
    "projectDescription": boolean,
    "rights": boolean,
    "technology": boolean,
    "risks": boolean,
    "environment": boolean,
    "stability": boolean
  },
  "analysis": {
    "tokenClassification": "utility"|"e-money"|"asset-referenced"|"other"|"unknown",
    "micaSectionsFound": [array de strings con secciones encontradas],
    "riskSignals": [array de hasta 5 strings con señales de riesgo],
    "summary": "string corto de 2 frases en español"
  }
}
No añadas texto fuera del JSON.`;

// Para PDFs escaneados o solo con imágenes (cuando pdf-parse no saca nada).
// Le mandamos el PDF entero a Claude y que haga OCR + análisis de una vez.
export async function analyzePdfWithAi(
  pdfBuffer: Buffer,
  profile: { name: string; symbol: string; mint: string },
): Promise<PdfAiVerdict | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || !pdfBuffer || pdfBuffer.length === 0) return null;

  const client = new Anthropic({ apiKey });
  try {
    const response = await client.messages.create({
      model: "claude-opus-4-7",
      max_tokens: 2048,
      system: PDF_ANALYSIS_SYSTEM_PROMPT,
      messages: [{
        role: "user",
        content: [
          {
            type: "document",
            source: {
              type: "base64",
              media_type: "application/pdf",
              data: pdfBuffer.toString("base64"),
            },
          },
          {
            type: "text",
            text: `Token: ${profile.name} (${profile.symbol}), mint: ${profile.mint}`,
          },
        ],
      }],
    });

    const block = response.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") return null;
    const parsed = JSON.parse(extractJson(block.text));
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.belongs !== "boolean") return null;

    const rawSections = parsed.sections || {};
    const sections: Record<WhitepaperSection, boolean> = {
      issuerInfo: !!rawSections.issuerInfo,
      projectDescription: !!rawSections.projectDescription,
      rights: !!rawSections.rights,
      technology: !!rawSections.technology,
      risks: !!rawSections.risks,
      environment: !!rawSections.environment,
      stability: !!rawSections.stability,
    };

    const rawAnalysis = parsed.analysis || {};
    const cls = VALID_CLASSES.includes(rawAnalysis.tokenClassification) ? rawAnalysis.tokenClassification : "unknown";
    const micaSections = Array.isArray(rawAnalysis.micaSectionsFound) ? rawAnalysis.micaSectionsFound.filter((s: any) => typeof s === "string") : [];
    const signals = Array.isArray(rawAnalysis.riskSignals) ? rawAnalysis.riskSignals.filter((s: any) => typeof s === "string").slice(0, 5) : [];
    const summary = typeof rawAnalysis.summary === "string" ? rawAnalysis.summary : "";

    return {
      belongs: parsed.belongs,
      reason: typeof parsed.reason === "string" ? parsed.reason : "",
      sections,
      analysis: { tokenClassification: cls, micaSectionsFound: micaSections, riskSignals: signals, summary },
    };
  } catch (err) {
    console.warn("Análisis IA del PDF falló:", err);
    return null;
  }
}

export type WhitepaperVerifyVerdict = { belongs: boolean; reason: string };

const VERIFY_SYSTEM_PROMPT = `Eres un verificador. Te paso un fragmento de texto que pretende ser el whitepaper de un token y los datos del token.
Decide si el texto corresponde a ese token (mismo emisor, mismo símbolo o producto descrito). Devuelve SOLO un JSON:
{"belongs": true|false, "reason": "1 frase corta en español"}
No añadas texto fuera del JSON.`;

// Usa Claude Haiku (más barato) solo cuando la heurística no está segura.
export async function verifyWhitepaperWithAi(
  text: string,
  profile: { name: string; symbol: string; issuerName?: string },
): Promise<WhitepaperVerifyVerdict | null> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || !text) return null;

  const client = new Anthropic({ apiKey });
  const userMessage = `Token: ${profile.name} (${profile.symbol})${profile.issuerName ? `, emisor: ${profile.issuerName}` : ""}

Fragmento del whitepaper:
${text.slice(0, 4000)}`;

  try {
    const response = await client.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 200,
      system: VERIFY_SYSTEM_PROMPT,
      messages: [{ role: "user", content: userMessage }],
    });
    const block = response.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") return null;
    const parsed = JSON.parse(extractJson(block.text));
    if (typeof parsed.belongs !== "boolean") return null;
    return {
      belongs: parsed.belongs,
      reason: typeof parsed.reason === "string" ? parsed.reason : "",
    };
  } catch (err) {
    console.warn("Verificación IA del whitepaper falló:", err);
    return null;
  }
}
