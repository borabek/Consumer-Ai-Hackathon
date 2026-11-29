// Regression tests for Counter's rule engine.
// The engine lives inside index.html between "// ENGINE START" and "// ENGINE END",
// so these tests always run against exactly what ships.
// Run: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const src = html.slice(html.indexOf("// ENGINE START"), html.indexOf("// ENGINE END"));
const E = {};
vm.runInNewContext(src + "\nObject.assign(E,{auditForm4A,timelinePoints,decisionsSummary,TRIBUNAL_DECISIONS,rentContext,classifyReply,appropriateDate,evaluate,evaluateEviction,checkMessage,compareNotices,radarDates,advertFields,evidenceStats,protectText,restoreText,parseD,fmt,addDays});", { E });

// A complete, clean notice. Each test changes one thing.
const base = {
  formType: "4A", currentRent: "1650", proposedRent: "1950", period: "month",
  startDate: "2027-01-01", noticeDate: "2026-10-20", received: "2026-10-20", method: "hand",
  tenancyStart: "2025-03-01", neverIncreased: true, raisedBefore: "no", scope: "yes", today: "2026-11-29",
};
const ev = (o) => E.evaluate({ ...base, ...o });
const check = (r, id) => r.checks.find((c) => c.id === id);

test("clean notice: no issue found, deadline is the start date", () => {
  const r = ev({});
  assert.equal(r.verdict, "challenge");
  assert.equal(r.daysLeft, 33);
  assert.equal(r.yearly, 3600);
});

test("review #1: unclear facts never produce a 'valid' result", () => {
  const r = ev({ formType: "unknown", scope: "unsure", method: null, tenancyStart: "", neverIncreased: false, raisedBefore: null });
  assert.equal(r.verdict, "needinfo");
  assert.equal(r.questions[0], "scope2");
  assert.ok(r.questions.includes("formType2"));
});

test("review #1: an ordinary letter is not called invalid while scope is unclear", () => {
  assert.equal(ev({ formType: "letter", scope: "unsure" }).verdict, "needinfo");
  assert.equal(ev({ formType: "letter", scope: "stillunsure" }).verdict, "check");
  assert.equal(ev({ formType: "letter", scope: "yes" }).verdict, "invalid");
});

test("review #1: 'not sure' about email is flagged, not passed", () => {
  assert.equal(ev({ method: "email", emailAllowed: "unsure" }).verdict, "check");
  assert.equal(ev({ method: "email" }).verdict, "needinfo");
  assert.equal(ev({ method: "email", emailAllowed: "no" }).verdict, "invalid");
});

test("review #2: Form 4 dated 28 April but served 3 May follows the NEW rules", () => {
  const r = ev({ formType: "4", noticeDate: "2026-04-28", received: "2026-05-03", startDate: "2026-07-03", tenancyStart: "2024-07-03" });
  assert.equal(r.oldRules, false);
  assert.equal(check(r, "form").status, "fail");
  assert.equal(r.verdict, "invalid");
});

test("review #2: Form 4 served before 1 May keeps the old rules (1 month, no fee)", () => {
  const r = ev({ formType: "4", noticeDate: "2026-04-20", received: "2026-04-22", startDate: "2026-06-01", tenancyStart: "2024-06-01" });
  assert.equal(r.oldRules, true);
  assert.equal(check(r, "period").status, "pass");
});

test("review #2: Form 4 posted before 1 May and arriving after is shown as arguable", () => {
  const r = ev({ formType: "4", noticeDate: "2026-04-29", received: "2026-05-02", method: "post", startDate: "2026-08-01", tenancyStart: "2024-08-01", today: "2026-05-10" });
  assert.equal(check(r, "form").status, "unsure");
  assert.equal(r.verdict, "check");
});

test("review #2: first-year rule is 52 weeks (364 days), not 12 calendar months", () => {
  // Tenancy started 2026-01-02; 52 weeks later is 2027-01-01 (364 days).
  const r = ev({ tenancyStart: "2026-01-02", startDate: "2027-01-01", rentDay: "1" });
  assert.equal(check(r, "firstyear").status, "pass");
  const r2 = ev({ tenancyStart: "2026-01-03", startDate: "2027-01-01", rentDay: "1" });
  assert.equal(check(r2, "firstyear").status, "fail");
});

test("review #2: once-a-year rule is 52 weeks after the last increase took effect", () => {
  // Exactly 52 weeks with box 4.4 unknown: flagged, because the 53-week rule might apply.
  assert.equal(check(ev({ neverIncreased: false, raisedBefore: "yes", lastIncrease: "2026-01-02", lastHow: "notice" }), "yearly").status, "unsure");
  // With box 4.4 known and no drift: 52 weeks is enough.
  const r = ev({ neverIncreased: false, raisedBefore: "yes", lastIncrease: "2026-01-02", lastHow: "notice", firstSince2003: "2015-01-02" });
  assert.equal(check(r, "yearly").status, "pass");
  const r2 = ev({ neverIncreased: false, raisedBefore: "yes", lastIncrease: "2026-01-03", lastHow: "notice" });
  assert.equal(check(r2, "yearly").status, "fail");
});

test("review #2: the type of the previous increase matters", () => {
  const o = { neverIncreased: false, raisedBefore: "yes", lastIncrease: "2026-03-01" };
  assert.equal(ev({ ...o }).questions[0], "lastHow");
  assert.equal(ev({ ...o, lastHow: "agreed" }).verdict, "check");
  assert.equal(ev({ ...o, lastHow: "clause" }).verdict, "invalid");
});

test("review #2: new rent must start at the beginning of a rent period", () => {
  assert.equal(check(ev({ startDate: "2027-01-15" }), "rentday").status, "unsure");
  assert.equal(check(ev({ startDate: "2027-01-01" }), "rentday").status, "pass");
  assert.equal(check(ev({ startDate: "2027-01-15", rentDay: "15" }), "rentday").status, "pass");
  assert.equal(check(ev({ period: "week", startDate: "2027-01-04", rentDay: "mon" }), "rentday").status, "pass");
});

test("demo: same notice, two delivery dates, two answers", () => {
  assert.equal(ev({ received: "2026-10-20", method: "post" }).verdict, "challenge");
  const late = ev({ received: "2026-11-20", method: "post" });
  assert.equal(late.verdict, "invalid");
  assert.equal(check(late, "period").status, "fail");
});

test("review #4: negated wording is not reported as a breach", () => {
  const a = E.checkMessage("We do not accept offers above the advertised rent.");
  assert.equal(a.find((f) => f.id === "bidding").status, "info");
  const b = E.checkMessage("Section 21 no longer applies. We cannot use it.");
  assert.equal(b.find((f) => f.id === "section21").status, "info");
  const c = E.checkMessage("Other applicants are offering above the asking price, so send your best offer. We'd need 6 months' rent upfront. Sorry, no DSS.");
  for (const id of ["bidding", "advance", "discrimination"]) assert.equal(c.find((f) => f.id === id).status, "unsure", id);
  const d = E.checkMessage("We'll serve a section 21 if you don't pay more.");
  assert.equal(d.find((f) => f.id === "section21").status, "unsure");
  assert.ok(c.every((f) => f.quote && f.why));
});

test("review #4: selling notice with no dates asks for them instead of 'may be valid'", () => {
  const r = E.evaluateEviction({ kind: "s8", reason: "sell" });
  assert.equal(r.verdict, "needinfo");
  assert.equal(r.questions[0], "evServed");
  const ok = E.evaluateEviction({ kind: "s8", reason: "sell", served: "2026-06-01", end: "2026-10-05", tenancy: "2025-01-01" });
  assert.equal(ok.verdict, "nofound");
  const bad = E.evaluateEviction({ kind: "s8", reason: "sell", served: "2026-06-01", end: "2026-08-01", tenancy: "2025-01-01" });
  assert.equal(bad.verdict, "invalid");
  assert.equal(E.evaluateEviction({ kind: "s21" }).verdict, "needinfo");
});

test("review #5: unreadable bedrooms and period stay empty (no 'Studio', no assumed monthly)", () => {
  const f = E.advertFields({ rent: 1800, period: null, bedrooms: null });
  assert.equal(f.beds, null);
  assert.equal(f.period, null);
  assert.equal(JSON.stringify(f.missing), JSON.stringify(["period", "beds"]));
  assert.equal(E.advertFields({ rent: "£1,800", bedrooms: 0, period: "month" }).beds, 0);
});

test("review #5: shared and self-reported rents are not labelled strong", () => {
  const s = E.evidenceStats([{ type: "pool", rent: 1700 }, { type: "agreedSaid", rent: 1750 }, { type: "agreedDoc", rent: 1800 }, { type: "social", rent: 900 }]);
  assert.equal(s.strong, 1);
  assert.equal(s.n, 3);
  assert.equal(s.median, 1750);
});

test("case history: a corrected notice is compared with the earlier one", () => {
  const i1 = { ...base, received: "2026-11-20", method: "post" };
  const i2 = { ...base, noticeDate: "2026-11-20", received: "2026-11-20", method: "post", startDate: "2027-02-01" };
  const d = E.compareNotices({ inp: i1, r: E.evaluate(i1) }, { inp: i2, r: E.evaluate(i2) });
  const text = d.map((x) => x.text).join("\n");
  assert.match(text, /proposed rent is the same/);
  assert.match(text, /start date changed from 1 January 2027 to 1 February 2027/);
  assert.match(text, /Not enough notice.*doesn't show up/);
  assert.match(text, /New deadline: apply to the tribunal before 1 February 2027/);
});

test("rent radar uses 52 weeks", () => {
  const r = E.radarDates({ tenancyStart: "2026-01-02", lastIncrease: "", today: "2026-11-29" });
  assert.equal(E.fmt(r.next), "1 January 2027");
});

test("translation guard keeps dates and amounts, and spots dropped ones", () => {
  const p = E.protectText("Pay £1,650 until 1 January 2027 (Form 4A).");
  assert.equal(p.keep.length, 3);
  const back = E.restoreText(p.text.replace("Pay", "Öde"), p.keep, (t) => "1 Ocak 2027");
  assert.equal(back.missing.length, 0);
  assert.match(back.text, /£1,650.*1 Ocak 2027.*Form 4A/);
  assert.equal(E.restoreText("Öde", p.keep).missing.length, 3);
});

test("53-week rule: drift of more than six days from the box 4.4 anniversary adds a week", () => {
  const r = ev({ neverIncreased: false, raisedBefore: "yes", lastIncrease: "2026-01-02", lastHow: "notice", firstSince2003: "2010-01-20" });
  assert.equal(r.calc.yearly.how.includes("53 weeks"), true);
  assert.equal(check(r, "yearly").status, "fail");
});

test("Form 4A audit flags what matters and never calls a missing signature fatal", () => {
  const a = E.auditForm4A({ tenantNames: "filled", propertyAddress: "filled", landlordName: "filled", landlordAddress: "blank", currentRent: "filled", tenancyStart: "filled", newRent: "filled", startDate: "unclear", signature: "blank" },
    { tenancyStart: "2025-03-01", currentRent: "1650" }, { tenancyStart: "2025-04-01", currentRent: 1650 });
  const by = (k) => a.find((x) => x.k === k);
  assert.equal(by("signature").level, "info");
  assert.match(by("signature").note, /unsigned Form 4A valid/);
  assert.equal(by("startDate").level, "flag");
  assert.equal(by("landlordAddress").level, "flag");
  assert.equal(by("mismatch-tenancy").level, "flag");
  assert.equal(a.some((x) => x.k === "mismatch-rent"), false);
  assert.equal(E.auditForm4A(null), null);
});

test("timeline is in date order and includes the deadline", () => {
  const i = { ...base, received: "2026-11-20", method: "post" };
  const p = E.timelinePoints(E.evaluate(i), i);
  assert.equal(JSON.stringify(p.map((x) => x.k)), JSON.stringify(["written", "received", "today", "start", "earliest"]));
});

test("tribunal decisions: summary counts below-ask and same-as-ask", () => {
  const s = E.decisionsSummary(E.TRIBUNAL_DECISIONS);
  assert.equal(s.n, 16);
  assert.equal(s.below, 9);
  assert.equal(s.same, 7);
  assert.ok(s.avgCut > 2 && s.avgCut < 10);
});

test("ONS context uses a regional figure only where ONS states one", () => {
  assert.equal(E.rentContext(18.2, "North West").area, "North West");
  assert.equal(E.rentContext(18.2, "London").area, "England");
  assert.equal(E.rentContext(18.2, "London").avg, 2350);
});

test("landlord replies are sorted into next steps", () => {
  assert.ok(E.classifyReply("We have decided to withdraw the increase and keep your rent the same.").kinds.includes("withdraw"));
  const o = E.classifyReply("We could meet you halfway at £1,800 a month instead.");
  assert.ok(o.kinds.includes("offer")); assert.equal(o.amount, 1800);
  assert.ok(E.classifyReply("The notice is valid and you must pay the new rent from January.").kinds.includes("insist"));
  assert.ok(E.classifyReply("We will serve a new notice next week.").kinds.includes("newnotice"));
  assert.ok(E.classifyReply("If you go to the tribunal we will end the tenancy.").kinds.includes("threat"));
  assert.equal(E.classifyReply("Thanks, noted.").kinds[0], "unclear");
});
