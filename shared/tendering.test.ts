import { describe, expect, it } from "vitest";
import { parsePortalList, portalCheckDue, tenderStatus, TENDER_CHECK_INTERVAL, type TenderRecord } from "./tendering";

const tender: TenderRecord = {
  id: "1", portalId: "p", title: "Equipment", reference: "", url: "",
  publishedAt: "2026-12-01", closesAt: "2026-12-10", status: "Active", notes: "", addedAt: "2026-12-01",
};

describe("tender tracking", () => {
  it("imports only company names and portal links", () => {
    const list = "Company Name\tPortal\tUser Name\tPassword\tDirect Link to portal\nCompany\tPortal\tuser\tsecret\thttps://example.com/tenders";
    expect(parsePortalList(list)).toEqual([{ name: "Company", url: "https://example.com/tenders" }]);
  });
  it("marks deadlines expired after the closing day", () => {
    expect(tenderStatus(tender, new Date("2026-12-10T12:00:00").getTime())).toBe("Active");
    expect(tenderStatus(tender, new Date("2026-12-11T00:00:00").getTime())).toBe("Expired");
  });
  it("marks a portal due two hours after review", () => {
    const portal = { id: "p", name: "Portal", url: "https://example.com", lastCheckedAt: "2026-12-10T12:00:00Z" };
    const checked = Date.parse(portal.lastCheckedAt);
    expect(portalCheckDue(portal, checked + TENDER_CHECK_INTERVAL - 1)).toBe(false);
    expect(portalCheckDue(portal, checked + TENDER_CHECK_INTERVAL)).toBe(true);
  });
});
