import { describe, expect, it } from "vitest";
import { findMatchingCustomer, findMatchingCustomerContact, mapSharePointCustomerRows, shouldCreateOutlookOpportunity } from "../shared/powerAutomate";
import type { CustomerRecord } from "../shared/quotes";

describe("Power Automate Outlook opportunity filtering", () => {
  it("accepts flagged emails regardless of subject keywords", () => {
    expect(shouldCreateOutlookOpportunity("A flagged supplier email", ["quotation", "rfq"], true)).toBe(true);
  });

  it("keeps subject matching for unflagged Outlook requests", () => {
    expect(shouldCreateOutlookOpportunity("Quote request for network refresh", ["quotation", " quote request "])).toBe(true);
    expect(shouldCreateOutlookOpportunity("General update", ["quotation", "rfq"])).toBe(false);
  });

  it("allows all unflagged messages when no keyword filter is configured", () => {
    expect(shouldCreateOutlookOpportunity("General update", ["", "  "])).toBe(true);
  });
});

describe("SharePoint customer sync and email matching", () => {
  const customers = mapSharePointCustomerRows([{
    ID: 42,
    Title: "Northstar Logistics",
    ContactName: "Samira Hasan",
    Note: "Regional account",
    BusinessEmail: "samira@northstar.example",
    ContactPosition: "Procurement Manager",
  }]);

  it("maps SharePoint ID, Title, Note, BusinessEmail and ContactPosition into CRM records", () => {
    expect(customers).toEqual([{
      id: "sharepoint:42",
      sharePointId: "42",
      name: "Northstar Logistics",
      billTo: "",
      shipTo: "",
      note: "Regional account",
      contacts: [{ id: "sp-contact:42", name: "Samira Hasan", email: "samira@northstar.example", phone: undefined, position: "Procurement Manager" }],
      source: "sharepoint",
    }]);
  });

  it("ignores malformed rows and de-duplicates repeated SharePoint item IDs", () => {
    const mapped = mapSharePointCustomerRows([
      { ID: 1, Title: "Old name" },
      { ID: 1, Title: "Updated name" },
      { ID: 2 },
    ]);
    expect(mapped).toHaveLength(1);
    expect(mapped[0].name).toBe("Updated name");
  });

  it("matches explicit customer, known contact email, or a customer name in message text", () => {
    expect(findMatchingCustomer(customers, { customerName: " northstar logistics " })?.id).toBe("sharepoint:42");
    expect(findMatchingCustomer(customers, { contactEmail: "SAMIRA@NORTHSTAR.EXAMPLE" })?.id).toBe("sharepoint:42");
    expect(findMatchingCustomer(customers, { emailText: "Please send a quote to Northstar Logistics." })?.id).toBe("sharepoint:42");
    expect(findMatchingCustomer(customers, { customerName: "Unlisted Account", emailText: "General request" })).toBeUndefined();
  });

  it("resolves the matching primary contact for a linked customer", () => {
    const customer: CustomerRecord | undefined = customers[0];
    expect(findMatchingCustomerContact(customer, "samira@northstar.example")?.position).toBe("Procurement Manager");
  });
});
