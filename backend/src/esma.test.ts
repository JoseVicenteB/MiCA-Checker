// Tests de findMatches del módulo ESMA.

import { describe, it, expect } from "vitest";
import { findMatches, EsmaRecord } from "./esma.js";

const records: EsmaRecord[] = [
  {
    dataset: "EMT",
    legalEntityName: "Stable Issuer SA",
    commercialName: "Stable Issuer",
    websiteUrl: "https://stable-issuer.eu",
    websiteDomain: "stable-issuer.eu",
    whitepaperUrl: "https://stable-issuer.eu/wp.pdf",
    raw: { token_symbol: "EUSD" },
  },
  {
    dataset: "NON_COMPLIANT",
    legalEntityName: "Suspicious Co",
    commercialName: "Suspicious",
    websiteUrl: "",
    websiteDomain: "",
    whitepaperUrl: "",
    raw: {},
  },
];

describe("findMatches", () => {
  it("hace match por whitepaper exacto", () => {
    const matches = findMatches(
      {
        issuerName: "",
        commercialName: "",
        tokenSymbol: "",
        websiteUrl: "",
        whitepaperUrl: "https://stable-issuer.eu/wp.pdf",
      },
      records,
    );
    expect(matches[0].dataset).toBe("EMT");
    expect(matches[0].matchedFields).toContain("whitepaperUrl");
    expect(matches[0].score).toBeGreaterThanOrEqual(50);
  });

  it("hace match por nombre de emisor (substring)", () => {
    const matches = findMatches(
      {
        issuerName: "Stable Issuer",
        commercialName: "",
        tokenSymbol: "",
        websiteUrl: "",
        whitepaperUrl: "",
      },
      records,
    );
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].matchedFields).toContain("issuerName");
  });

  it("no devuelve nada cuando el perfil está vacío", () => {
    const matches = findMatches(
      { issuerName: "", commercialName: "", tokenSymbol: "", websiteUrl: "", whitepaperUrl: "" },
      records,
    );
    expect(matches).toEqual([]);
  });
});
