// Tests del módulo de scoring.

import { describe, it, expect } from "vitest";
import { buildEvidences, computeScore, scoreBand, Evidence } from "./scoring.js";
import type { OnChainData } from "./solana.js";
import type { WhitepaperReport } from "./whitepaper.js";

// Atajo para crear evidencias en los tests.
const ev = (points: number): Evidence => ({
  key: "k", status: "positive", points, message: "m",
});

describe("computeScore", () => {
  it("parte de 30 cuando no hay evidencias", () => {
    expect(computeScore([])).toBe(30);
  });

  it("suma puntos correctamente", () => {
    expect(computeScore([ev(10), ev(15), ev(-5)])).toBe(50);
  });

  it("hace clamp a 0 y 100", () => {
    expect(computeScore([ev(-200)])).toBe(0);
    expect(computeScore([ev(200)])).toBe(100);
  });
});

describe("scoreBand", () => {
  it("clasifica las 3 bandas", () => {
    expect(scoreBand(20)).toBe("low");
    expect(scoreBand(50)).toBe("medium");
    expect(scoreBand(85)).toBe("high");
  });
});

describe("whitepaperEvidences con WP manual", () => {
  const onChain: OnChainData = {
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    program: "spl-token",
    decimals: 6,
    supply: "1000",
    mintAuthority: null,
    freezeAuthority: null,
  };

  const manualWp: WhitepaperReport = {
    url: "",
    fetched: true,
    contentType: "pdf",
    textLength: 5000,
    sections: {
      issuerInfo: true,
      projectDescription: true,
      rights: true,
      technology: true,
      risks: true,
      environment: true,
      stability: false,
    },
    source: "manual",
    verified: true,
  };

  it("emite a la vez la penalización por no notificación y el bonus por accesibilidad", () => {
    const evidences = buildEvidences(onChain, null, null, manualWp, null, null);
    const notNotified = evidences.find((e) => e.key === "whitepaperNotNotified");
    const accessible = evidences.find((e) => e.key === "whitepaperAccessible");
    expect(notNotified?.points).toBe(-15);
    expect(notNotified?.status).toBe("negative");
    expect(accessible?.points).toBe(15);
    expect(accessible?.status).toBe("positive");
  });

  it("aplica las evidencias por sección como un WP normal", () => {
    const evidences = buildEvidences(onChain, null, null, manualWp, null, null);
    expect(evidences.find((e) => e.key === "whitepaperRisks")?.points).toBe(12);
    expect(evidences.find((e) => e.key === "whitepaperRights")?.points).toBe(12);
    expect(evidences.find((e) => e.key === "whitepaperIssuerInfo")?.points).toBe(10);
  });
});
