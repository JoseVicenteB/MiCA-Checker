// Calcula el score MiCA (0-100) a partir de las evidencias.
// Empezamos con 30 puntos base y cada evidencia suma o resta.

import { OnChainData } from "./solana.js";
import { TokenMetadata } from "./metadata.js";
import { WhitepaperReport } from "./whitepaper.js";
import { EsmaReport } from "./esma.js";
import { AiAnalysis } from "./ai.js";

export type EvidenceStatus = "positive" | "negative" | "unknown";

export type Evidence = {
  key: string;
  status: EvidenceStatus;
  points: number;
  message: string;
};

// low <40, medium 40-69, high >=70
export type ScoreBand = "low" | "medium" | "high";

export function buildEvidences(
  onChain: OnChainData,
  metadata: TokenMetadata | null,
  topHolderPct: number | null,
  whitepaper: WhitepaperReport | null,
  esma: EsmaReport | null,
  ai: AiAnalysis | null = null,
): Evidence[] {
  const evidences: Evidence[] = [
    {
      key: "mintReadable",
      status: "positive",
      points: 2,
      message: "El mint es legible en la red Solana.",
    },
    onChain.program === "unknown"
      ? {
          key: "programKnown",
          status: "unknown",
          points: 0,
          message: "El programa propietario del mint no es SPL Token ni Token-2022.",
        }
      : {
          key: "programKnown",
          status: "positive",
          points: 1,
          message: `El mint usa el programa ${onChain.program}.`,
        },
    onChain.mintAuthority === null
      ? {
          key: "mintAuthorityAbsent",
          status: "positive",
          points: 8,
          message: "La autoridad de acuñación (mint authority) está revocada.",
        }
      : {
          key: "mintAuthorityAbsent",
          status: "negative",
          points: -15,
          message: "La autoridad de acuñación sigue activa; se pueden emitir más tokens.",
        },
    onChain.freezeAuthority === null
      ? {
          key: "freezeAuthorityAbsent",
          status: "positive",
          points: 7,
          message: "La autoridad de congelación (freeze authority) está revocada.",
        }
      : {
          key: "freezeAuthorityAbsent",
          status: "negative",
          points: -12,
          message: "La autoridad de congelación sigue activa; pueden bloquear cuentas.",
        },
    metadata
      ? {
          key: "metadataPresent",
          status: "positive",
          points: 1,
          message: `Metadata presente: ${metadata.name || "(sin nombre)"} (${metadata.symbol || "?"}).`,
        }
      : {
          key: "metadataPresent",
          status: "negative",
          points: -5,
          message: "No hay metadata Metaplex asociada al mint.",
        },
  ];

  if (onChain.supply) {
    evidences.push({
      key: "supplyAvailable",
      status: "positive",
      points: 1,
      message: `Supply actual: ${onChain.supply}.`,
    });
  }

  if (topHolderPct !== null) {
    const pct = topHolderPct.toFixed(2);
    if (topHolderPct > 80) {
      evidences.push({
        key: "holderConcentration",
        status: "negative",
        points: -15,
        message: `El mayor holder concentra el ${pct}% del supply (muy alta concentración).`,
      });
    } else if (topHolderPct >= 50) {
      evidences.push({
        key: "holderConcentration",
        status: "negative",
        points: -8,
        message: `El mayor holder concentra el ${pct}% del supply.`,
      });
    } else {
      evidences.push({
        key: "holderConcentration",
        status: "positive",
        points: 5,
        message: `El mayor holder concentra el ${pct}% del supply (reparto razonable).`,
      });
    }
  }

  evidences.push(...whitepaperEvidences(metadata, whitepaper));
  evidences.push(...esmaEvidences(esma));
  if (ai) {
    evidences.push({
      key: "aiAnalysisCompleted",
      status: "positive",
      points: 3,
      message: `Análisis IA completado (clasificación: ${ai.tokenClassification}).`,
    });
  }
  return evidences;
}

// MiCA obliga a notificar el wp a ESMA, así que no salir en ESMA es bandera roja.
// El match con la lista de no autorizadas es la peor penalización del scoring.
function esmaEvidences(esma: EsmaReport | null): Evidence[] {
  if (!esma || esma.status === "skipped") return [];
  if (esma.status === "error") {
    return [{
      key: "esmaUnavailable",
      status: "unknown",
      points: 0,
      message: `Registro ESMA no disponible (${esma.reason}).`,
    }];
  }

  const out: Evidence[] = [];
  const sim = esma.similarityIndex;
  // similarity 0..100 → lo escalamos a +3..+20 cuando hay match
  if (esma.status !== "no_match_found") {
    const points = Math.max(3, Math.min(20, Math.round(sim / 5)));
    out.push({
      key: "esmaSimilarityIndex",
      status: "positive",
      points,
      message: `Similitud con registro ESMA: ${sim}/100 (${esma.status === "match_found" ? "match" : "incierto"}).`,
    });
  } else {
    out.push({
      key: "esmaSimilarityIndex",
      status: "negative",
      points: -15,
      message: "Sin coincidencia con el registro ESMA (MiCA exige notificación previa).",
    });
  }

  if (esma.matchKind === "non_compliant_match") {
    out.push({
      key: "esmaNonCompliant",
      status: "negative",
      points: -35,
      message: "Posible coincidencia con la lista ESMA de entidades no autorizadas.",
    });
  } else if (esma.matchKind === "token_esma_whitepaper_match") {
    out.push({
      key: "esmaWhitepaperAnchor",
      status: "positive",
      points: 30,
      message: "El whitepaper coincide con un registro ESMA (vínculo fuerte).",
    });
  } else if (esma.matchKind === "issuer_registered_match") {
    out.push({
      key: "esmaIssuerAnchor",
      status: "positive",
      points: 20,
      message: "El emisor o su dominio coinciden con un registro ESMA.",
    });
  }

  return out;
}

// MiCA Art. 6 obliga a publicar whitepaper, así que no tenerlo penaliza fuerte (no es "desconocido").
// Tratamos los 3 orígenes (metadata, ESMA y manual) con puntos distintos.
function whitepaperEvidences(
  metadata: TokenMetadata | null,
  wp: WhitepaperReport | null,
): Evidence[] {
  const url = metadata?.whitepaperUrl || "";
  const wpFromEsma = wp?.fetched && wp.source === "esma" && wp.verified;
  const wpFromManual = wp?.fetched && wp.source === "manual";
  if (!url && !wpFromEsma && !wpFromManual) {
    return [{
      key: "whitepaperAccessible",
      status: "negative",
      points: -5,
      message: "La metadata no enlaza ningún whitepaper (MiCA exige publicar uno).",
    }];
  }
  if ((!wp || !wp.fetched) && !wpFromManual) {
    return [{
      key: "whitepaperAccessible",
      status: "negative",
      points: -20,
      message: "Hay URL de whitepaper pero no se pudo descargar.",
    }];
  }

  const out: Evidence[] = [];
  // Si el wp es manual, lo subió el usuario porque no estaba en los canales oficiales.
  // Penalizamos igualmente por no notificación; lo de poder leerlo se compensa abajo.
  if (wpFromManual) {
    out.push({
      key: "whitepaperNotNotified",
      status: "negative",
      points: -15,
      message: "El whitepaper no figura ni en la metadata Metaplex ni en el registro ESMA (MiCA exige su notificación).",
    });
  }
  // Si vino de ESMA, esmaWhitepaperAnchor ya premia el vínculo (+30); aquí solo el bonus por poder leerlo.
  out.push({
    key: "whitepaperAccessible",
    status: "positive",
    points: wpFromEsma ? 5 : 15,
    message: wpFromEsma
      ? `Whitepaper recuperado del registro ESMA y verificado contra el token (${wp.contentType.toUpperCase()}, ${wp.textLength} caracteres).`
      : wpFromManual
        ? wp.textLength === 0
          ? "Whitepaper aportado manualmente y analizado por IA (PDF de imágenes, sin texto seleccionable)."
          : `Whitepaper aportado manualmente por el usuario y leído (${wp.contentType.toUpperCase()}, ${wp.textLength} caracteres).`
        : `Whitepaper descargado (${wp.contentType.toUpperCase()}, ${wp.textLength} caracteres analizados).`,
  });

  if (wp.sections.risks) {
    out.push({ key: "whitepaperRisks", status: "positive", points: 12, message: "El whitepaper menciona riesgos." });
  } else {
    out.push({ key: "whitepaperRisks", status: "negative", points: -2, message: "El whitepaper no menciona riesgos." });
  }
  if (wp.sections.rights) {
    out.push({ key: "whitepaperRights", status: "positive", points: 12, message: "El whitepaper menciona derechos del tenedor." });
  } else {
    out.push({ key: "whitepaperRights", status: "negative", points: -2, message: "El whitepaper no menciona derechos del tenedor." });
  }
  if (wp.sections.issuerInfo) {
    out.push({ key: "whitepaperIssuerInfo", status: "positive", points: 10, message: "El whitepaper identifica al emisor." });
  } else {
    out.push({ key: "whitepaperIssuerInfo", status: "negative", points: -2, message: "El whitepaper no identifica claramente al emisor." });
  }
  if (!wp.sections.projectDescription) {
    out.push({ key: "whitepaperProjectDescription", status: "negative", points: -2, message: "El whitepaper no incluye descripción del proyecto." });
  }
  if (!wp.sections.technology) {
    out.push({ key: "whitepaperTechnology", status: "negative", points: -2, message: "El whitepaper no describe la tecnología subyacente." });
  }
  if (!wp.sections.environment) {
    out.push({ key: "whitepaperEnvironment", status: "negative", points: -2, message: "El whitepaper no aborda el impacto medioambiental." });
  }

  const cat = metadata?.suspectedCategory ?? "OTHER";
  if (cat === "OTHER") {
    // Si habla de estabilidad pero no se declara EMT/ART, raro raro.
    if (wp.sections.stability) {
      out.push({
        key: "whitepaperStabilityNoEmt",
        status: "negative",
        points: -5,
        message: "El whitepaper menciona estabilidad/peg pero el token no se declara EMT/ART.",
      });
    }
  } else if (!wp.sections.stability) {
    out.push({
      key: "whitepaperStabilityMissing",
      status: "negative",
      points: -2,
      message: "El whitepaper no explica el mecanismo de estabilidad (obligatorio en EMT/ART).",
    });
  }
  return out;
}

export function computeScore(evidences: Evidence[]): number {
  const sum = evidences.reduce((acc, e) => acc + e.points, 0);
  return Math.max(0, Math.min(100, 30 + sum));
}

export function scoreBand(score: number): ScoreBand {
  if (score < 40) return "low";
  if (score < 70) return "medium";
  return "high";
}
