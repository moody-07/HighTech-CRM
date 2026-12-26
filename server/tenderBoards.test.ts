import {describe,it,expect} from "vitest";
import {readNotices,privateRows,verification,offline,rejected,emptyBoard} from "./tenderBoards";
import {mergeReports} from "./privateTenders";
import type {WorkspaceState} from "../shared/quotes";
describe("private and public portal checks",()=>{
  it("keeps interactive challenges and failures separate from a confirmed empty list",()=>{
    expect(verification.test("Input verification code")).toBe(true);
    expect(offline.test("The application is unavailable now")).toBe(true);
    expect(rejected.test("Invalid credentials")).toBe(true);
    expect(emptyBoard.test("No invitations found")).toBe(true);
    expect(emptyBoard.test("Login required")).toBe(false);
  });
  it("filters private rows, suppresses secrets and ignores closed requests",()=>{
    expect(privateRows([["RFQ 1","Servers"],["RFQ 1","Servers"],["RFQ 2","Servers closed"],["RFQ 3","Servers private-test"],["RFQ 4","Servers token=123"]],{user:"test-account",password:"private-test"},/servers/i).matches).toEqual(["RFQ 1 · Servers"]);
  });
  it("reads Halfaya day-first closing dates and rejects unrelated ministries",()=>{
    expect(readNotices([["HFY-CON/PD1510-1533","CMMS","23/11/2026 08:00","03/01/2027 14:00"]],"halfaya","",/CMMS/).notices[0]).toMatchObject({closesAt:"2027-01-03",closingTime:"14:00"});
    expect(readNotices([["321","Servers","Another company","Baghdad","11/12/2026","30/12/2026"]],"boc","",/Servers/).count).toBe(0);
  });
  it("does not credit public notices as private access and keeps the scheduled timestamp",()=>{
    const state={tenders:[],tenderPortals:[]} as unknown as WorkspaceState;
    const reports:Parameters<typeof mergeReports>[1]=[{source:["halfaya","PetroChina Halfaya","https://eprocurement.petrochina-hfy.com/CurrentTender.aspx"],result:"CAPTCHA",notices:[{reference:"123",title:"CMMS",publishedAt:"",closesAt:"2027-01-03",url:""}]}];
    const first=mergeReports(state,reports,"2026-12-26T05:15:00Z","scheduled");
    const again=mergeReports(first,reports,"2026-12-26T07:15:00Z","manual");
    expect(again.tenders.length).toBe(1);
    expect(again.tenderPortals[0].lastCheckedAt).toBeUndefined();
    expect(again.tenderPortals[0].lastScheduledAt).toBe("2026-12-26T05:15:00Z");
  });
});