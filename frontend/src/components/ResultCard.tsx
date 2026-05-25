// Tarjeta con el resultado del análisis: score, evidencias y todos los bloques.

import type {
  AnalyzeResponse,
  Evidence,
  ScoreBand,
  TokenMetadata,
  WhitepaperSection,
  EsmaDataset,
  EsmaMatchKind,
  EsmaMatchedField,
  TokenClassification,
} from "../api";


type Props = {
  result: AnalyzeResponse;
};

const BAND_LABELS: Record<ScoreBand, string> = {
  high: "Fiabilidad alta",
  medium: "Fiabilidad media",
  low: "Fiabilidad baja",
};

const EVIDENCE_ICONS: Record<Evidence["status"], string> = {
  positive: "✓",
  negative: "✗",
  unknown: "·",
};

const WP_SECTION_LABELS: Record<WhitepaperSection, string> = {
  issuerInfo: "Información del emisor",
  projectDescription: "Descripción del proyecto",
  rights: "Derechos del tenedor",
  technology: "Tecnología subyacente",
  risks: "Riesgos y advertencias",
  environment: "Impacto medioambiental",
  stability: "Mecanismo de estabilidad",
};

const ESMA_DATASET_LABELS: Record<EsmaDataset, string> = {
  OTHER: "Otros tokens (whitepaper notificado)",
  ART: "Asset-Referenced Tokens (ART)",
  EMT: "E-Money Tokens (EMT)",
  CASP: "Proveedores de servicios (CASP)",
  NON_COMPLIANT: "Entidades no autorizadas",
};

const ESMA_FIELD_LABELS: Record<EsmaMatchedField, string> = {
  whitepaperUrl: "URL del whitepaper",
  websiteDomain: "Dominio web",
  issuerName: "Nombre del emisor",
  commercialName: "Nombre comercial",
  tokenSymbol: "Símbolo",
};

function esmaMatchKindLabel(kind: EsmaMatchKind): string {
  if (kind === "non_compliant_match") return "Coincidencia con lista de no autorizadas";
  if (kind === "token_esma_whitepaper_match") return "Coincidencia por whitepaper registrado";
  if (kind === "issuer_registered_match") return "Coincidencia por emisor / dominio";
  if (kind === "related_casp_match") return "Coincidencia con CASP relacionado";
  return "Sin coincidencia clara";
}

function esmaStatusLabel(status: "match_found" | "uncertain" | "no_match_found"): string {
  if (status === "match_found") return "Coincidencia";
  if (status === "uncertain") return "Coincidencia incierta";
  return "Sin coincidencia";
}

function categoryLabel(category: TokenMetadata["suspectedCategory"]) {
  if (category === "EMT") return "EMT (posible e-money token)";
  if (category === "ART") return "ART (posible asset-referenced token)";
  return "Otro / utility";
}

const AI_CLASS_LABELS: Record<TokenClassification, string> = {
  utility: "Utility token",
  "e-money": "E-money token (EMT)",
  "asset-referenced": "Asset-referenced token (ART)",
  other: "Otro",
  unknown: "Desconocido",
};

function formatPoints(points: number) {
  return points > 0 ? `+${points}` : String(points);
}

// dt/dd opcional: si no hay valor, no pintamos la fila.
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  if (!children) return null;
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function ExternalLink({ href }: { href: string }) {
  return <a href={href} target="_blank" rel="noreferrer">{href}</a>;
}

export default function ResultCard({ result }: Props) {
  const { onChain, metadata, warnings, score, band, evidences, topHolderPct, whitepaper, esma, ai } = result;

  return (
    <section className="result-card">
      <h2>Resultado del análisis</h2>

      <div className={`score-box score-${band}`}>
        <div className="score-value">{score}</div>
        <div className="score-band">{BAND_LABELS[band]}</div>
      </div>

      <h3>Evidencias</h3>
      <ul className="evidence-list">
        {evidences.map((e) => (
          <li key={e.key} className={`evidence evidence-${e.status}`}>
            <span className="evidence-icon">{EVIDENCE_ICONS[e.status]}</span>
            <span className="evidence-message">{e.message}</span>
            <span className="evidence-points">{formatPoints(e.points)}</span>
          </li>
        ))}
      </ul>

      {metadata && (
        <>
          <h3>Token</h3>
          <dl>
            <Field label="Nombre">{metadata.name || "(sin nombre)"}</Field>
            <Field label="Símbolo">{metadata.symbol || "(sin símbolo)"}</Field>
            <Field label="Categoría sospechada">{categoryLabel(metadata.suspectedCategory)}</Field>
            <Field label="Descripción">{metadata.description}</Field>
            {metadata.uri && <><dt>URI metadata</dt><dd className="mono"><ExternalLink href={metadata.uri} /></dd></>}
            <Field label="Web">{metadata.website && <ExternalLink href={metadata.website} />}</Field>
            <Field label="Whitepaper">{metadata.whitepaperUrl && <ExternalLink href={metadata.whitepaperUrl} />}</Field>
          </dl>
        </>
      )}

      <h3>On-chain</h3>
      <dl>
        <dt>Mint</dt><dd className="mono">{onChain.mint}</dd>
        <dt>Programa</dt><dd>{onChain.program}</dd>
        <dt>Decimales</dt><dd>{onChain.decimals}</dd>
        <dt>Supply</dt><dd className="mono">{onChain.supply}</dd>
        <dt>Mint authority</dt><dd className="mono">{onChain.mintAuthority ?? "(revocada)"}</dd>
        <dt>Freeze authority</dt><dd className="mono">{onChain.freezeAuthority ?? "(revocada)"}</dd>
        <dt>Top holder</dt>
        <dd>{topHolderPct !== null ? `${topHolderPct.toFixed(2)}% del supply` : "—"}</dd>
      </dl>

      {whitepaper && whitepaper.fetched && (
        <>
          <h3>Whitepaper</h3>
          {whitepaper.source === "esma" && whitepaper.verified && (
            <p className="wp-source-esma">
              <strong>Fuente: registro ESMA ✓</strong> — la metadata Metaplex no lo enlaza,
              recuperado del whitepaper notificado por el emisor a ESMA y verificado contra el token.
            </p>
          )}
          {whitepaper.source === "manual" && (
            <p className="wp-source-manual">
              <strong>Fuente: aportado manualmente</strong> — el whitepaper no constaba en la
              metadata Metaplex ni en el registro ESMA; se ha analizado el documento subido por el usuario.
            </p>
          )}
          <p className="wp-meta">
            Formato {whitepaper.contentType.toUpperCase()} · {whitepaper.textLength.toLocaleString()} caracteres analizados
          </p>
          <ul className="wp-sections">
            {(Object.keys(WP_SECTION_LABELS) as WhitepaperSection[]).map((k) => (
              <li key={k} className={whitepaper.sections[k] ? "wp-found" : "wp-missing"}>
                <span className="wp-icon">{whitepaper.sections[k] ? "✓" : "✗"}</span>
                {WP_SECTION_LABELS[k]}
              </li>
            ))}
          </ul>
        </>
      )}

      {esma && esma.status !== "skipped" && (
        <>
          <h3>Registro ESMA</h3>
          <div className={`esma-card esma-${esma.status}`}>
            {esma.status === "error" && (
              <p>Registro ESMA no disponible: {esma.reason}.</p>
            )}
            {esma.status !== "error" && (
              <>
                <p>
                  <strong>{esmaStatusLabel(esma.status)}</strong>
                  {" · "}índice de similitud: {esma.similarityIndex}/100
                  {" · "}{esmaMatchKindLabel(esma.matchKind)}
                </p>
                {esma.matches.length > 0 && (
                  <ul className="esma-matches">
                    {esma.matches.map((m, i) => (
                      <li key={i}>
                        <div>
                          <strong>{m.legalEntityName || m.commercialName || "(sin nombre)"}</strong>
                          {" — "}
                          <span className="esma-dataset">{ESMA_DATASET_LABELS[m.dataset]}</span>
                          {" · "}{m.score} pts
                        </div>
                        {m.matchedFields.length > 0 && (
                          <div className="esma-fields">
                            Campos coincidentes: {m.matchedFields.map((f) => ESMA_FIELD_LABELS[f]).join(", ")}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {esma.failedDatasets.length > 0 && (
                  <p className="esma-warn">
                    No se pudieron descargar: {esma.failedDatasets.join(", ")}.
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}

      {ai && (
        <>
          <h3>Análisis IA</h3>
          <div className="ai-card">
            <p><strong>Clasificación:</strong> {AI_CLASS_LABELS[ai.tokenClassification]}</p>
            {ai.summary && <p>{ai.summary}</p>}
            {ai.micaSectionsFound.length > 0 && (
              <p><strong>Secciones MiCA detectadas:</strong> {ai.micaSectionsFound.join(", ")}</p>
            )}
            {ai.riskSignals.length > 0 && (
              <>
                <p><strong>Señales de riesgo:</strong></p>
                <ul className="ai-risks">
                  {ai.riskSignals.map((r, i) => <li key={i}>{r}</li>)}
                </ul>
              </>
            )}
          </div>
        </>
      )}

      {warnings.length > 0 && (
        <>
          <h3>Avisos</h3>
          <ul className="warnings-list">
            {warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </>
      )}
    </section>
  );
}

