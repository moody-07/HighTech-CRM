import type { CustomerRecord } from "./quotes";

export function mapSharePointCustomerRows(rows: unknown[]): CustomerRecord[] {
  const mapped = new Map<string, CustomerRecord>();
  for (const value of rows) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const row = value as Record<string, unknown>;
    const readText = (...keys: string[]) => {
      for (const key of keys) {
        const candidate = row[key];
        if (typeof candidate === "string" || typeof candidate === "number") {
          const text = String(candidate).trim();
          if (text) return text;
        }
      }
      return "";
    };
    const sharePointId = readText("ID", "Id", "id", "sharePointId");
    const name = readText("Title", "title", "Name", "name");
    if (!sharePointId || !name) continue;
    const contactName = readText("ContactName", "contactName");
    const contactEmail = readText("BusinessEmail", "businessEmail", "ContactEmail", "contactEmail");
    const contactPosition = readText("ContactPosition", "contactPosition");
    const contactPhone = readText("ContactPhone", "contactPhone", "BusinessPhone", "businessPhone");
    const contacts = contactName || contactEmail || contactPosition || contactPhone
      ? [{ id: `sp-contact:${sharePointId}`, name: contactName || "", email: contactEmail || undefined, phone: contactPhone || undefined, position: contactPosition || undefined }]
      : [];
    mapped.set(sharePointId, {
      id: `sharepoint:${sharePointId}`,
      sharePointId,
      name,
      billTo: readText("BillTo", "BillingAddress", "Address", "billTo"),
      shipTo: readText("ShipTo", "ShippingAddress", "shipTo"),
      note: readText("Note", "Notes", "note") || undefined,
      contacts,
      source: "sharepoint",
    });
  }
  return [...mapped.values()];
}

export function shouldCreateOutlookOpportunity(subject: string, keywords: string[], isFlagged = false): boolean {
  if (isFlagged) return true;
  const normalizedSubject = subject.trim().toLowerCase();
  const normalizedKeywords = keywords.map(keyword => keyword.trim().toLowerCase()).filter(Boolean);
  return normalizedKeywords.length === 0 || normalizedKeywords.some(keyword => normalizedSubject.includes(keyword));
}

export interface CustomerMatchHints {
  customerName?: string;
  company?: string;
  contactEmail?: string;
  contactName?: string;
  emailText?: string;
}

function normalizeMatchText(value: string | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

export function findMatchingCustomer(customers: CustomerRecord[], hints: CustomerMatchHints): CustomerRecord | undefined {
  const explicitNames = [hints.customerName, hints.company].map(normalizeMatchText).filter(Boolean);
  for (const name of explicitNames) {
    const exact = customers.find(customer => normalizeMatchText(customer.name) === name);
    if (exact) return exact;
  }

  const email = normalizeMatchText(hints.contactEmail);
  if (email) {
    const byEmail = customers.find(customer => customer.contacts.some(contact => normalizeMatchText(contact.email) === email));
    if (byEmail) return byEmail;
  }

  const contactName = normalizeMatchText(hints.contactName);
  if (contactName) {
    const byContact = customers.find(customer => customer.contacts.some(contact => normalizeMatchText(contact.name) === contactName));
    if (byContact) return byContact;
  }

  const emailText = normalizeMatchText(hints.emailText);
  if (!emailText) return undefined;
  return [...customers]
    .sort((a, b) => normalizeMatchText(b.name).length - normalizeMatchText(a.name).length)
    .find(customer => {
      const name = normalizeMatchText(customer.name);
      return name.length > 0 && emailText.includes(name);
    });
}

export function findMatchingCustomerContact(customer: CustomerRecord | undefined, email?: string, name?: string) {
  if (!customer) return undefined;
  const normalizedEmail = normalizeMatchText(email);
  if (normalizedEmail) {
    const byEmail = customer.contacts.find(contact => normalizeMatchText(contact.email) === normalizedEmail);
    if (byEmail) return byEmail;
  }
  const normalizedName = normalizeMatchText(name);
  if (normalizedName) return customer.contacts.find(contact => normalizeMatchText(contact.name) === normalizedName);
  return undefined;
}
