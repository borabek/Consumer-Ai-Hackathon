// "Counter never guesses", tested on thousands of random cases.
// 1. If a fact is missing and Counter says "no problem found", the full facts must say the same.
// 2. If a fact is missing and Counter says "invalid", that must hold whatever the missing facts turn out to be.
// Run: node --test tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const E = {};
vm.runInNewContext(html.slice(html.indexOf("// ENGINE START"), html.indexOf("// ENGINE END")) + "\nObject.assign(E,{evaluate});", { E });

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const day = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const addD = (s, n) => new Date(Date.parse(s) + n * 864e5).toISOString().slice(0, 10);

function randomCase() {
  const start = day(2027, Math.floor(rnd() * 6), pick([1, 1, 1, 15]));
  const received = addD(start, -Math.floor(40 + rnd() * 60));
  const raised = rnd() < 0.4;
  return {
    formType: pick(["4A", "4A", "4A", "4", "letter"]), currentRent: "1500", proposedRent: "1650", period: "month",
    startDate: start, noticeDate: addD(received, -Math.floor(rnd() * 5)), received, method: pick(["hand", "post", "email"]),
    emailAllowed: pick(["yes", "no", "unsure"]), tenancyStart: addD(start, -Math.floor(200 + rnd() * 900)), rentDay: "",
    raisedBefore: raised ? "yes" : "no", neverIncreased: !raised, lastIncrease: raised ? addD(start, -Math.floor(300 + rnd() * 200)) : "",
    lastHow: raised ? pick(["notice", "tribunal", "clause", "agreed", ""]) : "", firstSince2003: raised && rnd() < 0.5 ? addD(start, -Math.floor(300 + rnd() * 400)) : "",
    scope: pick(["yes", "yes", "yes", "unsure", "stillunsure"]), today: "2026-11-29",
  };
}
const MISSABLE = ["formType", "scope", "received", "method", "emailAllowed", "tenancyStart", "raisedBefore", "lastIncrease", "lastHow", "startDate"];
function knockOut(c) {
  const x = { ...c }; const gone = MISSABLE.filter(() => rnd() < 0.25);
  for (const k of gone) { x[k] = k === "neverIncreased" ? false : ""; if (k === "raisedBefore") x.neverIncreased = false; if (k === "formType" || k === "scope" || k === "method" || k === "emailAllowed" || k === "raisedBefore") x[k] = null; }
  return { x, gone };
}
function complete(x, full) { // fill the gaps with random but valid answers
  const y = { ...x };
  for (const k of MISSABLE) if (y[k] == null || y[k] === "") {
    const r = randomCase(); y[k] = r[k];
    if (k === "raisedBefore") { y.neverIncreased = y.raisedBefore === "no"; if (y.raisedBefore === "yes" && !y.lastIncrease) y.lastIncrease = r.lastIncrease || addD(y.startDate || full.startDate, -400); }
  }
  return y;
}

test("never says 'no problem' while a deciding fact is missing", () => {
  let incomplete = 0, cleared = 0;
  for (let i = 0; i < 4000; i++) {
    const full = randomCase(); const { x, gone } = knockOut(full); if (!gone.length) continue; incomplete++;
    const v = E.evaluate(x).verdict;
    if (v === "challenge") { cleared++; assert.equal(E.evaluate(full).verdict, "challenge", JSON.stringify({ gone, x })); }
  }
  assert.ok(incomplete > 2500);
});

test("an 'invalid' result with facts missing holds for any answers to them", () => {
  let checked = 0;
  for (let i = 0; i < 1500; i++) {
    const full = randomCase(); const { x, gone } = knockOut(full); if (!gone.length) continue;
    if (E.evaluate(x).verdict !== "invalid") continue; checked++;
    for (let j = 0; j < 15; j++) {
      const y = complete(x, full); const v = E.evaluate(y).verdict;
      assert.ok(v === "invalid", JSON.stringify({ gone, got: v, y }));
    }
  }
  assert.ok(checked > 50, "enough invalid cases sampled: " + checked);
});
