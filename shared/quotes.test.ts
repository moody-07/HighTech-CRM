import { describe, expect, it } from "vitest";
import {
  buildQuotationNumber,
  cloneDefaultWorkspaceState,
  findClientReferenceConflict,
  findDuplicateClientReference,
  nextAvailableQuotationNumber,
  normalizeClientReference,
  normalizeWorkspaceState,
  type Opportunity,
  type Quotation,
  type QuoteLayoutElement,
} from "./quotes";

const quote = (id: string, number: string, clientReference?: string): Pick<Quotation, "id" | "number" | "clientReference"> => ({ id, number, clientReference });

describe("quotation references and numbering", () => {
  it("normalizes client references case-insensitively and collapses whitespace", () => {
    expect(normalizeClientReference("  PO   42\tA ")).toBe("po 42 a");
  });

  it("treats populated client references as unique while ignoring blanks", () => {
    const quotations = [quote("q1", "HTG-QTN-2026-001", "RFQ-77"), quote("q2", "HTG-QTN-2026-002", "  "), quote("q3", "HTG-QTN-2026-003", " rfq-77 ")];
    const duplicate = findDuplicateClientReference(quotations);
    expect(duplicate?.first.id).toBe("q1");
    expect(duplicate?.duplicate.id).toBe("q3");
    expect(findDuplicateClientReference([quote("q1", "Q1", ""), quote("q2", "Q2", " ")])).toBeUndefined();
  });

  it("excludes the current quotation while detecting local editor conflicts", () => {
    const quotations = [quote("q1", "Q-1", "PO-ABC"), quote("q2", "Q-2", "PO-XYZ")];
    expect(findClientReferenceConflict(quotations, "po-abc", "q1")).toBeUndefined();
    expect(findClientReferenceConflict(quotations, "  PO-ABC  ", "q2")?.id).toBe("q1");
  });

  it("builds the requested padded HTG-QTN pattern and skips numbers already in use", () => {
    const numbering = { prefix: "HTG-QTN", year: "2026", nextSequence: 1, padding: 3 };
    expect(buildQuotationNumber(numbering)).toBe("HTG-QTN-2026-001");
    expect(nextAvailableQuotationNumber([quote("old", "HTG-QTN-2026-001")], numbering)).toEqual({ number: "HTG-QTN-2026-002", sequence: 2 });
  });

  it("ships without demo CRM data and includes the 4 active High Tech Group members", () => {
    const state = cloneDefaultWorkspaceState();
    expect(state.settings.workspaceName).toBe("High Tech Group");
    expect(state.opportunities).toEqual([]);
    expect(state.products).toEqual([]);
    expect(state.quotations).toEqual([]);
    expect(state.customers).toEqual([]);
    expect(state.vendors).toEqual([]);
    expect(state.members.map(m => m.email)).toEqual([
      "z.mohammed@hightech.iq",
      "s.saad@hightech.iq",
      "nigah@hightech.iq",
      "sales@hightech.iq",
    ]);
  });

  it("preserves existing quote numbers, private attachments, and defaults auth/signature visibility to false", () => {
    const state = cloneDefaultWorkspaceState();
    const attachment = { id: "file-1", name: "scope.pdf", contentType: "application/pdf", size: 123, storageKey: "private/crm-references/quote/q1/file-1-scope.pdf", uploadedAt: "2026-12-19T00:00:00.000Z", uploadedBy: "Editor" };
    const sampleQuote: Quotation = {
      id: "q1", number: "QT-2026-018", opportunityId: "opp1", title: "Fiber rollout", customer: "Acme", contact: "Ali",
      contactEmail: "ali@acme.iq", billTo: "Baghdad", shipTo: "Baghdad", status: "Draft", currency: "USD", fxRate: 1,
      usdToIqdRate: 1310, taxPercent: 0, validUntil: "2027-01-01", owner: "Zhilan", design: "Slate",
      items: [], timeline: [], attachments: [attachment], createdAt: "2026-12-19T00:00:00.000Z",
    };
    const sampleOpp: Opportunity = {
      id: "opp1", title: "Fiber rollout", company: "Acme", contact: "Ali", stage: "New", amount: 5000, currency: "USD",
      owner: "Zhilan", source: "manual", attachments: [attachment], updatedAt: "2026-12-19T00:00:00.000Z",
    };
    state.quotations = [sampleQuote];
    state.opportunities = [sampleOpp];
    const normalized = normalizeWorkspaceState({ ...state, settings: { ...state.settings, quoteNumbering: undefined } as unknown as typeof state.settings });
    expect(normalized.quotations.map(item => item.number)).toEqual(["QT-2026-018"]);
    expect(normalized.settings.quoteNumbering).toEqual({ prefix: "HTG-QTN", year: "2026", nextSequence: 1, padding: 3 });
    expect(normalized.quotations[0].attachments).toEqual([attachment]);
    expect(normalized.opportunities[0].attachments).toEqual([attachment]);
    expect(normalized.quotations[0].showAuthorization).toBe(false);
    expect(normalized.quotations[0].showSignature).toBe(false);
  });

  it("defaults payment details to visible and preserves the admin's hidden preference", () => {
    const state = cloneDefaultWorkspaceState();
    expect(state.settings.showPaymentDetails).toBe(true);
    const normalized = normalizeWorkspaceState({ ...state, settings: { ...state.settings, showPaymentDetails: false } });
    expect(normalized.settings.showPaymentDetails).toBe(false);
  });

  it("migrates legacy separate page-2 term text boxes into a single Terms & Conditions table", () => {
    const state = cloneDefaultWorkspaceState();
    const legacyLayout: QuoteLayoutElement[] = [
      ...state.settings.quoteLayout.filter(el => el.id !== "htg-terms-table"),
      {
        id: "htg-term-1", kind: "text", zone: "body", x: 9.5, y: 18, width: 82, height: 4,
        text: "1. Validity: 30 days.", binding: "", fontFamily: "Manrope", fontSize: 8.5,
        color: "#333333", background: "transparent", bold: false, align: "left", pageNumber: 2,
      },
      {
        id: "htg-term-payment", kind: "text", zone: "body", x: 9.5, y: 23, width: 82, height: 4,
        text: "3. Payment: Payment terms are as agreed in the purchase order.", binding: "", fontFamily: "Manrope", fontSize: 8.5,
        color: "#333333", background: "transparent", bold: false, align: "left", pageNumber: 2,
      },
    ];
    const normalized = normalizeWorkspaceState({ ...state, settings: { ...state.settings, quoteLayout: legacyLayout } });
    expect(normalized.settings.quoteLayout.some(el => el.id === "htg-term-1" || el.id === "htg-term-payment")).toBe(false);
    const termsTable = normalized.settings.quoteLayout.find(el => el.id === "htg-terms-table");
    expect(termsTable?.kind).toBe("table");
    expect(termsTable?.tableType).toBe("terms");
    expect(termsTable?.pageNumber).toBe(2);
    expect(termsTable?.termsRows?.some(row => row.binding === "Payment Terms")).toBe(true);
  });
});
