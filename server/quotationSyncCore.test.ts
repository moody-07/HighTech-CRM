import { describe, expect, it } from "vitest";
import { cloneDefaultWorkspaceState, type Quotation } from "../shared/quotes";
import { changedQuotations, claimJob, createPayload, emptyOutbox, enqueue, settle } from "./quotationSyncCore";

const quotation: Quotation = { id: "q1", number: "Q-1", title: "Supply", opportunityId: "", customer: "Acme", contact: "", contactEmail: "", billTo: "", shipTo: "", status: "Draft", currency: "IQD", fxRate: 1500, usdToIqdRate: 1500, taxPercent: 0, validUntil: "2027-01-05", owner: "Sales Person", creator: "Sales Person", design: "Slate", items: [{id:"i1",source:"write_in",sku:"X",description:"Item",quantity:2,unitCost:50,markupPercent:0,salePrice:90000}], timeline: [], createdAt: "2026-12-27T00:00:00Z" };
const state = cloneDefaultWorkspaceState();
state.quotations = [quotation];
state.members = [{id:"u",name:"Sales Person",email:"sales@example.com",role:"Admin",status:"Active"}];
state.customers = [{id:"c",name:"Acme",sharePointId:"42",billTo:"",shipTo:"",contacts:[],source:"sharepoint"}];
const change = [{ id: "q1", created: false }];

describe("quotation outbox", () => {
  it("schedules a new quotation immediately", () => {
    const outbox = enqueue(emptyOutbox(), [{id:"q1",created:true}], 1, 100);
    expect(claimJob(outbox,100,"a")?.event).toBe("quotation.created");
  });
  it("resets the idle timer and sends after 3 seconds", () => {
    let outbox = enqueue(emptyOutbox(),change,1,100);
    outbox = enqueue(outbox,change,2,500);
    expect(claimJob(outbox,3499,"a")).toBeUndefined();
    expect(claimJob(outbox,3500,"a")?.version).toBe(2);
  });
  it("sends the latest snapshot immediately on the third change", () => {
    let outbox = enqueue(emptyOutbox(),change,1,100);
    outbox = enqueue(outbox,change,2,200);
    outbox = enqueue(outbox,change,3,300);
    const claimed = claimJob(outbox,300,"a")!;
    expect(claimed.version).toBe(3);
    expect(claimJob(outbox,301,"b")).toBeUndefined();
    outbox = enqueue(outbox,change,4,400);
    settle(outbox,claimed,500);
    expect(outbox.jobs[0].version).toBe(4);
    expect(claimJob(outbox,3399,"b")).toBeUndefined();
    expect(claimJob(outbox,3400,"b")?.version).toBe(4);
  });
  it("retries failures with the same version and recovers expired leases", () => {
    const outbox = enqueue(emptyOutbox(),change,10,0);
    const first = claimJob(outbox,3000,"a")!;
    settle(outbox,first,3100,"HTTP 500");
    expect(claimJob(outbox,5099,"b")).toBeUndefined();
    const retry = claimJob(outbox,5100,"b")!;
    expect(retry.version).toBe(10);
    expect(claimJob(outbox,95099,"c")).toBeUndefined();
    expect(claimJob(outbox,95100,"c")?.version).toBe(10);
    settle(outbox,retry,95101);
    expect(outbox.jobs).toHaveLength(1); // stale lease cannot acknowledge new worker
  });
  it("skips unchanged quotations, detects only changed rows and ignores deleted rows", () => {
    expect(changedQuotations(state, {...state,quotations:[{...quotation}]})).toEqual([]);
    expect(changedQuotations(state, {...state,quotations:[{...quotation,title:"Changed"}]})).toEqual(change);
    expect(changedQuotations(state, {...state,quotations:[]})).toEqual([]);
  });
  it("resolves owner email, SharePoint ID, currency totals, and stable identifiers", () => {
    const job = enqueue(emptyOutbox(),change,2,10).jobs[0];
    const payload = createPayload(quotation,state,job);
    expect(payload.ownerEmail).toBe("sales@example.com");
    expect(payload.sharePointCustomerId).toBe(42);
    expect(payload.id).toBe("q1");
    expect(payload.totalAmountUsd).toBe(120);
    expect(payload.totalAmountIqd).toBe(180000);
    expect(payload.costPriceUsd).toBe(100);
    expect(() => createPayload({...quotation,owner:"Unknown"},state,job)).toThrow(/owner must match/);
  });
});
