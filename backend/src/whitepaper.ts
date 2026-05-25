// Descarga y analiza el whitepaper (PDF o HTML) y mira si tiene las 7 secciones MiCA.

// Importamos directo de pdf-parse.js porque el index hace cosas raras en ESM y peta.
import pdfParse from "pdf-parse/lib/pdf-parse.js";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_CHARS = 50_000;
const TIMEOUT_MS = 15_000;

// Palabras clave de cada sección MiCA (ES + EN). Matching con includes.
const SECTIONS = {
  issuerInfo: ["issuer", "emisor", "legal entity", "company", "registered office", "domicilio social"],
  projectDescription: ["project", "proyecto", "description", "overview", "descripci"],
  rights: ["rights", "derechos", "redeem", "holder", "entitlement", "redencion", "redención"],
  technology: ["blockchain", "consensus", "smart contract", "protocol", "protocolo"],
  risks: ["risk", "riesgo", "disclaimer", "warning", "volatility", "volatilidad"],
  environment: ["environment", "energy", "carbon", "sustainability", "sostenibilidad", "energ"],
  stability: ["stable", "peg", "backed by", "1:1", "reserve", "reserva", "respaldo"],
} as const;

export type WhitepaperSection = keyof typeof SECTIONS;

export type WhitepaperSource = "metadata" | "esma" | "manual" | "none";

export type WhitepaperReport = {
  url: string;
  fetched: boolean;
  contentType: "pdf" | "html" | "unknown";
  textLength: number;
  sections: Record<WhitepaperSection, boolean>;
  source: WhitepaperSource;
  // Solo importa si source === "esma": dice si pasó la verificación.
  verified: boolean;
};

export type WhitepaperResult = { report: WhitepaperReport; text: string };

export async function analyzeWhitepaperFromUrl(
  url: string,
  source: WhitepaperSource = "metadata",
  verified = true,
): Promise<WhitepaperResult> {
  const empty: WhitepaperReport = {
    url,
    fetched: false,
    contentType: "unknown",
    textLength: 0,
    sections: emptySections(),
    source: "none",
    verified: false,
  };
  if (!url) return { report: empty, text: "" };

  const downloaded = await downloadWhitepaper(url);
  if (!downloaded) return { report: empty, text: "" };

  const text = downloaded.text.slice(0, MAX_CHARS);
  const report: WhitepaperReport = {
    url,
    fetched: true,
    contentType: downloaded.contentType,
    textLength: text.length,
    sections: detectSections(text),
    source,
    verified,
  };
  return { report, text };
}

// Los PDF escaneados (solo imágenes) no devuelven nada con pdf-parse.
// Si sale menos de esto, asumimos que no se ha podido extraer nada útil.
const MIN_USABLE_CHARS = 200;

// Para cuando el usuario sube el PDF a mano (no hay que descargar nada).
export async function analyzeWhitepaperFromPdfBuffer(buffer: Buffer): Promise<WhitepaperResult> {
  const empty: WhitepaperReport = {
    url: "",
    fetched: false,
    contentType: "unknown",
    textLength: 0,
    sections: emptySections(),
    source: "none",
    verified: false,
  };
  if (!buffer || buffer.length === 0 || buffer.length > MAX_BYTES) {
    return { report: empty, text: "" };
  }
  try {
    const parsed = await pdfParse(buffer);
    const text = (parsed.text || "").slice(0, MAX_CHARS);
    if (text.trim().length < MIN_USABLE_CHARS) {
      return { report: empty, text: "" };
    }
    const report: WhitepaperReport = {
      url: "",
      fetched: true,
      contentType: "pdf",
      textLength: text.length,
      sections: detectSections(text),
      source: "manual",
      verified: true,
    };
    return { report, text };
  } catch {
    return { report: empty, text: "" };
  }
}

export type VerifyProfile = {
  name: string;
  symbol: string;
  mint: string;
  issuerName?: string;
};

export type VerifyResult = {
  // score >= 4 → asumimos que el wp es del token
  ok: boolean;
  // 2 <= score < 4 → llamamos a la IA para que decida
  ambiguous: boolean;
  score: number;
  signals: string[];
};

// Mira si el whitepaper habla del token: busca name/symbol/issuer/mint.
// El mint pesa más (4 pts) porque si aparece literal es muy difícil de falsear.
export function verifyWhitepaperBelongsToToken(text: string, profile: VerifyProfile): VerifyResult {
  const signals: string[] = [];
  let score = 0;
  const lower = norm(text);
  const name = norm(profile.name).trim();
  const symbol = norm(profile.symbol).trim();
  const issuer = norm(profile.issuerName ?? "").trim();
  const mint = (profile.mint || "").trim();

  if (name.length >= 4 && lower.includes(name)) {
    score += 2;
    signals.push(`name="${profile.name}"`);
  }
  if (symbol.length >= 3) {
    // Buscamos el símbolo "como palabra" para que p.ej. USDC no haga match dentro de "trUSDComplete".
    const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(symbol)}([^a-z0-9]|$)`, "i");
    if (re.test(text)) {
      score += 2;
      signals.push(`symbol="${profile.symbol}"`);
    }
  }
  if (issuer.length >= 4 && lower.includes(issuer)) {
    score += 2;
    signals.push(`issuer="${profile.issuerName}"`);
  }
  if (mint && text.includes(mint)) {
    score += 4;
    signals.push("mint address presente");
  }

  return { ok: score >= 4, ambiguous: score >= 2 && score < 4, score, signals };
}

// Pasa a minúsculas y quita acentos.
function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function downloadWhitepaper(url: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: "follow" });
    if (!res.ok) return null;

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) return null;

    const isPdf = contentType.includes("pdf") || url.toLowerCase().endsWith(".pdf");
    if (isPdf) {
      const parsed = await pdfParse(buf);
      return { text: parsed.text || "", contentType: "pdf" as const };
    }
    return { text: stripHtml(buf.toString("utf8")), contentType: "html" as const };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Quita tags de HTML y deja solo el texto.
function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectSections(text: string): Record<WhitepaperSection, boolean> {
  const lower = text.toLowerCase();
  const result = emptySections();
  for (const key of Object.keys(SECTIONS) as WhitepaperSection[]) {
    result[key] = SECTIONS[key].some((k) => lower.includes(k));
  }
  return result;
}

function emptySections(): Record<WhitepaperSection, boolean> {
  return {
    issuerInfo: false,
    projectDescription: false,
    rights: false,
    technology: false,
    risks: false,
    environment: false,
    stability: false,
  };
}
