// Cliente HTTP del frontend al backend.
// Los tipos los duplicamos aquí para que tipechee sin tener que importar del backend.

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";

export type OnChainData = {
  mint: string;
  program: "spl-token" | "token-2022" | "unknown";
  decimals: number;
  supply: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
};

export type TokenMetadata = {
  name: string;
  symbol: string;
  uri: string;
  description: string;
  website: string;
  whitepaperUrl: string;
  suspectedCategory: "EMT" | "ART" | "OTHER";
};

export type EvidenceStatus = "positive" | "negative" | "unknown";
// low <40, medium <70, high
export type ScoreBand = "low" | "medium" | "high";

export type Evidence = {
  key: string;
  status: EvidenceStatus;
  points: number;
  message: string;
};

// Las 7 secciones del Art. 6(1) MiCA.
export type WhitepaperSection =
  | "issuerInfo"
  | "projectDescription"
  | "rights"
  | "technology"
  | "risks"
  | "environment"
  | "stability";

export type WhitepaperSource = "metadata" | "esma" | "manual" | "none";

export type WhitepaperReport = {
  url: string;
  fetched: boolean;
  contentType: "pdf" | "html" | "unknown";
  textLength: number;
  sections: Record<WhitepaperSection, boolean>;
  source: WhitepaperSource;
  verified: boolean;
};

export type EsmaDataset = "OTHER" | "ART" | "EMT" | "CASP" | "NON_COMPLIANT";
export type EsmaMatchedField = "whitepaperUrl" | "websiteDomain" | "issuerName" | "commercialName" | "tokenSymbol";
export type EsmaMatchKind =
  | "non_compliant_match"
  | "token_esma_whitepaper_match"
  | "issuer_registered_match"
  | "related_casp_match"
  | "none";

export type EsmaMatch = {
  dataset: EsmaDataset;
  score: number;
  matchedFields: EsmaMatchedField[];
  legalEntityName: string;
  commercialName: string;
  websiteUrl: string;
  whitepaperUrl: string;
};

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

export type TokenClassification = "utility" | "e-money" | "asset-referenced" | "other" | "unknown";

export type AiAnalysis = {
  tokenClassification: TokenClassification;
  micaSectionsFound: string[];
  riskSignals: string[];
  summary: string;
};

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

export type WalletTokenMetadata = { name: string; symbol: string };

// Para el panel del wallet: pide name/symbol de varios tokens en una sola petición.
export async function fetchTokensMetadata(mints: string[]): Promise<Record<string, WalletTokenMetadata | null>> {
  if (mints.length === 0) return {};
  const res = await fetch(`${API_BASE}/api/metadata/batch`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mints }),
  });
  if (!res.ok) return {};
  const data = await res.json();
  return data.metadata || {};
}

export async function analyzeMint(mint: string): Promise<AnalyzeResponse> {
  const res = await fetch(`${API_BASE}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mint }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Error ${res.status}`);
  }
  return res.json();
}

// Análisis con el PDF del whitepaper subido a mano. El mint va en query y el PDF en el body.
export async function analyzeMintWithManualWhitepaper(mint: string, file: File): Promise<AnalyzeResponse> {
  const res = await fetch(`${API_BASE}/api/analyze/with-whitepaper?mint=${encodeURIComponent(mint)}`, {
    method: "POST",
    headers: { "Content-Type": "application/pdf" },
    body: file,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Error ${res.status}`);
  }
  return res.json();
}
