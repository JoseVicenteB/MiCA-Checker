// Descarga los CSV de ESMA y busca el token ahí dentro.

import { parse } from "csv-parse/sync";

export type EsmaDataset = "OTHER" | "ART" | "EMT" | "CASP" | "NON_COMPLIANT";

// URLs por defecto (snapshot de diciembre 2024).
const DEFAULT_URLS: Record<EsmaDataset, string> = {
  OTHER: "https://www.esma.europa.eu/sites/default/files/2024-12/OTHER.csv",
  ART: "https://www.esma.europa.eu/sites/default/files/2024-12/ARTZZ.csv",
  EMT: "https://www.esma.europa.eu/sites/default/files/2024-12/EMTWP.csv",
  CASP: "https://www.esma.europa.eu/sites/default/files/2024-12/CASPS.csv",
  NON_COMPLIANT: "https://www.esma.europa.eu/sites/default/files/2024-12/NCASP.csv",
};

// Por si ESMA cambia las URLs, se pueden sobreescribir por env.
const URLS: Record<EsmaDataset, string> = {
  OTHER: process.env.ESMA_OTHER_CSV_URL?.trim() || DEFAULT_URLS.OTHER,
  ART: process.env.ESMA_ART_CSV_URL?.trim() || DEFAULT_URLS.ART,
  EMT: process.env.ESMA_EMT_CSV_URL?.trim() || DEFAULT_URLS.EMT,
  CASP: process.env.ESMA_CASP_CSV_URL?.trim() || DEFAULT_URLS.CASP,
  NON_COMPLIANT: process.env.ESMA_NON_COMPLIANT_CSV_URL?.trim() || DEFAULT_URLS.NON_COMPLIANT,
};

const TIMEOUT_MS = Number(process.env.ESMA_TIMEOUT_MS) || 12_000;
const TTL_OK_MS = 24 * 60 * 60 * 1000; // 24h
// Si falla, esperamos 30 min antes de reintentar (para no machacar ESMA).
const TTL_FAIL_MS = 30 * 60 * 1000;

export type EsmaRecord = {
  dataset: EsmaDataset;
  legalEntityName: string;
  commercialName: string;
  websiteUrl: string;
  websiteDomain: string;
  whitepaperUrl: string;
  raw: Record<string, string>;
};

export type EsmaProfile = {
  issuerName: string;
  commercialName: string;
  tokenSymbol: string;
  websiteUrl: string;
  whitepaperUrl: string;
};

export type EsmaMatchedField = "whitepaperUrl" | "websiteDomain" | "issuerName" | "commercialName" | "tokenSymbol";

export type EsmaMatch = {
  dataset: EsmaDataset;
  score: number;
  matchedFields: EsmaMatchedField[];
  legalEntityName: string;
  commercialName: string;
  websiteUrl: string;
  whitepaperUrl: string;
};

export type EsmaMatchKind =
  | "non_compliant_match"
  | "token_esma_whitepaper_match"
  | "issuer_registered_match"
  | "related_casp_match"
  | "none";

export type EsmaReport =
  | {
      status: "match_found" | "uncertain" | "no_match_found";
      matchKind: EsmaMatchKind;
      similarityIndex: number;
      matches: EsmaMatch[];
      datasetCounts: Record<EsmaDataset, number>;
      failedDatasets: EsmaDataset[];
    }
  | { status: "skipped"; reason: string }
  | { status: "error"; reason: string };

type CachedDataset =
  | { ok: true; data: EsmaRecord[]; fetchedAt: number }
  | { ok: false; reason: string; fetchedAt: number };

// Caché en memoria, dura mientras el proceso esté vivo.
const cache: Partial<Record<EsmaDataset, CachedDataset>> = {};

export async function checkEsma(profile: EsmaProfile): Promise<EsmaReport> {
  if (!profile.issuerName && !profile.commercialName && !profile.whitepaperUrl && !profile.websiteUrl) {
    return { status: "skipped", reason: "Sin datos de identidad para consultar ESMA" };
  }

  const datasets: EsmaDataset[] = ["OTHER", "ART", "EMT", "CASP", "NON_COMPLIANT"];
  const results = await Promise.all(datasets.map(loadDataset));

  const all: EsmaRecord[] = [];
  const datasetCounts = { OTHER: 0, ART: 0, EMT: 0, CASP: 0, NON_COMPLIANT: 0 } as Record<EsmaDataset, number>;
  const failedDatasets: EsmaDataset[] = [];

  for (let i = 0; i < datasets.length; i++) {
    const ds = datasets[i];
    const r = results[i];
    if (r.ok) {
      all.push(...r.data);
      datasetCounts[ds] = r.data.length;
    } else {
      failedDatasets.push(ds);
    }
  }

  if (all.length === 0) {
    const reason = failedDatasets.length === datasets.length
      ? "No se pudo descargar ningún CSV de ESMA"
      : "Los CSV de ESMA están vacíos";
    return { status: "error", reason };
  }

  const matches = findMatches(profile, all);
  const top = matches[0];
  const similarityIndex = top ? Math.min(100, top.score) : 0;

  // >=50 match, >=20 uncertain, resto no match
  let status: "match_found" | "uncertain" | "no_match_found";
  if (similarityIndex >= 50) status = "match_found";
  else if (similarityIndex >= 20) status = "uncertain";
  else status = "no_match_found";

  let matchKind: EsmaMatchKind = "none";
  if (top) {
    if (top.dataset === "NON_COMPLIANT") matchKind = "non_compliant_match";
    else if (top.matchedFields.includes("whitepaperUrl")) matchKind = "token_esma_whitepaper_match";
    else if (top.dataset === "CASP") matchKind = "related_casp_match";
    else if (status !== "no_match_found") matchKind = "issuer_registered_match";
  }

  return { status, matchKind, similarityIndex, matches, datasetCounts, failedDatasets };
}

// Puntúa cada registro vs el perfil y devuelve los 3 mejores.
// Pesos: wp idéntico +50, dominio +20, nombre +15, símbolo +5, etc.
export function findMatches(profile: EsmaProfile, records: EsmaRecord[]): EsmaMatch[] {
  const issuer = norm(profile.issuerName);
  const commercial = norm(profile.commercialName);
  const symbol = norm(profile.tokenSymbol);
  const wpUrl = profile.whitepaperUrl.trim().toLowerCase();
  const webDomain = domainOf(profile.websiteUrl);

  const scored: EsmaMatch[] = [];
  for (const r of records) {
    let score = 0;
    const fields: EsmaMatchedField[] = [];

    if (wpUrl && r.whitepaperUrl && wpUrl === r.whitepaperUrl.toLowerCase()) {
      score += 50;
      fields.push("whitepaperUrl");
    } else if (r.whitepaperUrl) {
      // Truco: muchos wp de ESMA llevan el símbolo o el nombre del token en la URL
      // (p. ej. .../mica-usdc-whitepaper). Sirve para tokens cuya metadata no enlaza nada.
      const wpPath = pathOf(r.whitepaperUrl);
      if (symbol && symbol.length >= 3 && wpPath.includes(symbol)) {
        score += 20;
        fields.push("whitepaperUrl");
      } else if (commercial && commercial.length >= 4 && wpPath.includes(compact(commercial))) {
        score += 15;
        fields.push("whitepaperUrl");
      }
    }

    if (webDomain && r.websiteDomain && webDomain === r.websiteDomain) {
      score += 20;
      fields.push("websiteDomain");
    }

    const legal = norm(r.legalEntityName);
    if (issuer && legal && (issuer.includes(legal) || legal.includes(issuer))) {
      score += 15;
      fields.push("issuerName");
    }

    const recComm = norm(r.commercialName);
    if (commercial && recComm && (commercial.includes(recComm) || recComm.includes(commercial))) {
      score += 15;
      fields.push("commercialName");
    }

    if (symbol) {
      const recSymbol = norm(findSymbolInRaw(r.raw));
      if (recSymbol && recSymbol === symbol) {
        score += 5;
        fields.push("tokenSymbol");
      }
    }

    if (score > 0) {
      scored.push({
        dataset: r.dataset,
        score,
        matchedFields: fields,
        legalEntityName: r.legalEntityName,
        commercialName: r.commercialName,
        websiteUrl: r.websiteUrl,
        whitepaperUrl: r.whitepaperUrl,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 3);
}

function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return (u.pathname + u.search).toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

function compact(s: string): string {
  return s.replace(/\s+/g, "");
}

// ESMA no usa siempre el mismo nombre de columna para el símbolo (token_symbol, ticker...).
// Recorremos las claves buscando algo que pegue.
function findSymbolInRaw(raw: Record<string, string>): string {
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v !== "string") continue;
    const key = k.toLowerCase();
    if (key.includes("symbol") || key.includes("ticker")) return v;
  }
  return "";
}

async function loadDataset(dataset: EsmaDataset): Promise<CachedDataset> {
  const cached = cache[dataset];
  if (cached) {
    const ttl = cached.ok ? TTL_OK_MS : TTL_FAIL_MS;
    if (Date.now() - cached.fetchedAt < ttl) return cached;
  }
  try {
    const data = await fetchDataset(dataset);
    const fresh: CachedDataset = { ok: true, data, fetchedAt: Date.now() };
    cache[dataset] = fresh;
    return fresh;
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Error desconocido";
    const fresh: CachedDataset = { ok: false, reason, fetchedAt: Date.now() };
    cache[dataset] = fresh;
    return fresh;
  }
}

// Descarga con un reintento si falla.
async function fetchDataset(dataset: EsmaDataset): Promise<EsmaRecord[]> {
  const url = URLS[dataset];
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const text = await fetchText(url);
      return parseCsv(dataset, text);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Error descargando CSV");
}

async function fetchText(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: "follow" });
    if (!res.ok) throw new Error(`ESMA respondió ${res.status} en ${url}`);
    return await res.text();
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Tiempo de espera agotado (${TIMEOUT_MS / 1000}s) al descargar ${url}`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ESMA a veces mete varias URLs separadas por "|", sobre todo en NON_COMPLIANT.
// Cogemos la primera y ya.
function parseCsv(dataset: EsmaDataset, text: string): EsmaRecord[] {
  const rows = parse(text, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
    bom: true,
    trim: true,
  }) as Record<string, string>[];

  return rows.map((row) => {
    const websiteUrl = firstUrl(pickField(row, ["ae website", "website", "website url", "entity website"]));
    const whitepaperUrl = firstUrl(pickField(row, ["wp url", "whitepaper", "whitepaper url", "white paper url"]));
    return {
      dataset,
      legalEntityName: pickField(row, ["ae lei name", "legal entity name", "lei name", "entity name", "issuer name"]),
      commercialName: pickField(row, ["ae commercial name", "commercial name", "trade name", "brand name", "project name"]),
      websiteUrl,
      websiteDomain: domainOf(websiteUrl),
      whitepaperUrl,
      raw: row,
    };
  });
}

// Cada CSV usa nombres distintos (ae_lei_name, Legal Entity Name...).
// Normalizamos a solo alfanumérico para comparar.
function pickField(row: Record<string, string>, aliases: string[]): string {
  const stripped = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const alias of aliases) {
    const target = stripped(alias);
    for (const key of Object.keys(row)) {
      if (stripped(key) === target) {
        const v = row[key];
        if (typeof v === "string" && v.trim()) return v.trim();
      }
    }
  }
  return "";
}

function firstUrl(value: string): string {
  if (!value) return "";
  return value.split("|")[0].trim();
}

// Si la URL no trae protocolo, le añadimos https:// para que el constructor URL no pete.
function domainOf(url: string): string {
  if (!url) return "";
  const trimmed = url.trim();
  const withProto = /^[a-z][a-z0-9+\-.]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withProto).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function norm(s: string): string {
  return s.toLowerCase().trim().normalize("NFD").replace(/[̀-ͯ]/g, "");
}
