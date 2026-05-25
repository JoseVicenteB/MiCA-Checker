// Tests del módulo de whitepaper.

import { describe, it, expect } from "vitest";
import { analyzeWhitepaperFromPdfBuffer, detectSections, verifyWhitepaperBelongsToToken } from "./whitepaper.js";

describe("detectSections", () => {
  it("detecta secciones presentes y descarta las ausentes", () => {
    const text = `
      The issuer is Acme Ltd with registered office in Madrid.
      This token has high volatility risk and the holder may redeem at par value.
      Built on Solana blockchain using a smart contract.
    `;
    const s = detectSections(text);
    expect(s.issuerInfo).toBe(true);
    expect(s.risks).toBe(true);
    expect(s.rights).toBe(true);
    expect(s.technology).toBe(true);
    expect(s.environment).toBe(false);
    expect(s.stability).toBe(false);
  });

  it("devuelve todo false con texto vacío", () => {
    const s = detectSections("");
    expect(Object.values(s).every((v) => v === false)).toBe(true);
  });
});

describe("verifyWhitepaperBelongsToToken", () => {
  const profile = {
    name: "USD Coin",
    symbol: "USDC",
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    issuerName: "Circle Internet Financial Europe",
  };

  it("acepta un texto que menciona name + symbol + issuer", () => {
    const text = "USD Coin (USDC) is issued by Circle Internet Financial Europe.";
    const r = verifyWhitepaperBelongsToToken(text, profile);
    expect(r.ok).toBe(true);
    expect(r.score).toBeGreaterThanOrEqual(4);
  });

  it("acepta si aparece el mint literal", () => {
    const text = `Token mint EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v on Solana.`;
    const r = verifyWhitepaperBelongsToToken(text, profile);
    expect(r.ok).toBe(true);
  });

  it("marca como ambiguo cuando solo aparece el símbolo", () => {
    const text = "This document discusses USDC liquidity risks.";
    const r = verifyWhitepaperBelongsToToken(text, profile);
    expect(r.ambiguous).toBe(true);
    expect(r.ok).toBe(false);
  });

  it("rechaza un whitepaper de otro token", () => {
    const text = "This is the whitepaper for SHIBA INU memecoin.";
    const r = verifyWhitepaperBelongsToToken(text, profile);
    expect(r.ok).toBe(false);
    expect(r.score).toBeLessThan(2);
  });

  it("no confunde 'usdc' con 'trustworthy'", () => {
    // Texto sin USDC, pero con palabras que tienen "usdc" dentro por casualidad.
    const text = "A trustworthy decentralized network using consensus.";
    const r = verifyWhitepaperBelongsToToken(text, profile);
    expect(r.score).toBe(0);
  });
});

describe("analyzeWhitepaperFromPdfBuffer", () => {
  it("rechaza un buffer vacío", async () => {
    const r = await analyzeWhitepaperFromPdfBuffer(Buffer.alloc(0));
    expect(r.report.fetched).toBe(false);
    expect(r.text).toBe("");
  });

  it("rechaza un buffer que no es un PDF válido", async () => {
    const r = await analyzeWhitepaperFromPdfBuffer(Buffer.from("not a real pdf"));
    expect(r.report.fetched).toBe(false);
  });

  it("rechaza un buffer mayor de 10 MB", async () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1);
    const r = await analyzeWhitepaperFromPdfBuffer(big);
    expect(r.report.fetched).toBe(false);
  });
});
