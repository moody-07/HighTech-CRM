import { describe, expect, it } from "vitest";
import { normalizePowerBiEmbedUrl } from "../shared/powerBi";

const reportId = "aaaaaaaa-0000-1111-2222-bbbbbbbbbbbb";

describe("Power BI secure embed URL validation", () => {
  it("accepts an HTTPS secure reportEmbed URL from Power BI", () => {
    expect(normalizePowerBiEmbedUrl(`https://app.powerbi.com/reportEmbed?reportId=${reportId}&autoAuth=true`)).toBe(
      `https://app.powerbi.com/reportEmbed?reportId=${reportId}&autoAuth=true`,
    );
  });

  it("accepts supported sovereign Power BI hosts", () => {
    expect(normalizePowerBiEmbedUrl(`https://app.powerbigov.us/reportEmbed?reportId=${reportId}`)).not.toBeNull();
    expect(normalizePowerBiEmbedUrl(`https://app.powerbi.de/reportEmbed?reportId=${reportId}`)).not.toBeNull();
  });

  it("rejects Publish to web URLs and non-secure or non-Power-BI destinations", () => {
    expect(normalizePowerBiEmbedUrl(`https://app.powerbi.com/view?r=${reportId}`)).toBeNull();
    expect(normalizePowerBiEmbedUrl(`http://app.powerbi.com/reportEmbed?reportId=${reportId}`)).toBeNull();
    expect(normalizePowerBiEmbedUrl(`https://app.powerbi.com.example.net/reportEmbed?reportId=${reportId}`)).toBeNull();
    expect(normalizePowerBiEmbedUrl(`https://example.com/reportEmbed?reportId=${reportId}`)).toBeNull();
  });

  it("requires the secure reportEmbed path and a report ID", () => {
    expect(normalizePowerBiEmbedUrl(`https://app.powerbi.com/groups/me/reports/${reportId}`)).toBeNull();
    expect(normalizePowerBiEmbedUrl("https://app.powerbi.com/reportEmbed?groupId=11111111-2222-3333-4444-555555555555")).toBeNull();
    expect(normalizePowerBiEmbedUrl(`https://app.powerbi.com:8443/reportEmbed?reportId=${reportId}`)).toBeNull();
  });

  it("removes URL fragments from accepted links", () => {
    expect(normalizePowerBiEmbedUrl(`https://app.powerbi.com/reportEmbed?reportId=${reportId}#ignore`)).toBe(
      `https://app.powerbi.com/reportEmbed?reportId=${reportId}`,
    );
  });
});
