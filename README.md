# Counter

**Is your landlord allowed to put your rent up?**

**Live:** https://consumer-ai-hackathon.vercel.app · **Live counters (demo screen):** https://consumer-ai-hackathon.vercel.app/#stats

Counter helps private renters in England check a rent increase, an eviction notice or a message from a landlord against the rules that came in on 1 May 2026 (Renters' Rights Act 2025). Add a photo or PDF, answer a few easy questions, and see what the document says, what you confirmed, what Counter worked out, and what to do next.

## What it does

- **Rent increase check**: reads the notice from a photo or PDF, then checks Form 4A, when it was served (not just the date written on it), the 2-month notice period, that the new rent starts on a rent day, the 52-week first-year and once-a-year rules (and how the last rise happened), email service and the tribunal deadline.
- **Never guesses**: if a fact the rules depend on is missing or unclear, Counter asks for that one thing on the result screen instead of calling the notice valid. Arguable points are shown as "needs a closer look", not as a verdict.
- **Deadline first**: the tribunal deadline and the official route come before any letter. Negotiating is shown as a separate option that doesn't pause the deadline. Validity-only challenges are pointed to the paper MR1 form.
- **How Counter knows**: every fact is labelled as read from the document (with the printed words), your answer, or worked out by Counter (with the sum and a link to the rule).
- **Your dates on one line**: a timeline of when the notice was dated, reached you, the earliest valid start and the deadline. Drag the day it reached you and watch the answer change.
- **Form 4A, section by section**: the AI reports which parts of the official form are filled in (and reads boxes 4.2 to 4.4); the rules decide what's worth a look. A missing signature is never called fatal: a tribunal found an unsigned Form 4A valid.
- **How your increase compares**: your rise next to the ONS average for England or your region, and 16 recent tribunal decisions (asked vs set), each linked to GOV.UK.
- **Your landlord replied?**: paste it; Counter says what it seems to mean (dropping it, an offer, insisting, a new notice, a threat), what to do next, and keeps a dated note in the case.
- **MR1 question by question**: answers numbered like the official form, each with a copy button, plus where to send it and what happens next.
- **Adviser link**: a read-only link to the case for an adviser. The case travels inside the link; nothing is stored on a server.
- **Demo kit** (More → Demo kit): three printable made-up notices and a QR code.
- **Case history**: a new notice for the same home is added to the same case and compared with the previous one (what changed, which problems went away, the new deadline). Evidence stays.
- **One-page case summary**: dates, rents, findings, missing facts (clearly marked), chosen evidence, Form 4A check, landlord replies and official links, to print, save as PDF or share.
- **Evidence you confirm**: values read from an advert screenshot are shown for checking before they're added (nothing is assumed, like monthly or a studio). Evidence is labelled by kind: proof, asking price, tribunal, unverified, weaker. Shared rents are picked one by one.
- **Notice to leave**: Section 21 notices given on or after 1 May 2026, and selling/moving-in notices with too little notice or in the first 12 months. Missing dates are asked for, never assumed.
- **Landlord message check**: points to wording worth a closer look (bidding, rent upfront, Section 21, retaliation, refusing benefits or children) with the exact quote and why it was flagged. Sentences that rule something out aren't reported as breaches.
- **Ask**: questions answered only from verified GOV.UK, Shelter and Citizens Advice facts, with the source shown.
- **Letters**: repairs (with a repair log), pet requests, notice to move out (earliest valid date), deposit check.
- **Rent radar**: the earliest date rent can go up again, with a calendar reminder.
- **Real rents**: anonymous agreed rents shared by renters, the strongest evidence at a tribunal.
- **Explain in my language**: Turkish is written by Counter itself (works offline, dates and amounts inserted directly). 16 more languages via AI, where every date and amount is locked during translation and checked afterwards. The English letter to the landlord is shown alongside.
- **Privacy**: the upload screen says what is sent, what stays on the device, and how to delete it (More → Delete my data).

Legal decisions are made by deterministic rules in the browser. AI only reads documents, answers from the fact list and translates.


## Reliability

- Photos and PDFs are read by the strongest model (`gemini-3.5-flash`, 4/4 demo documents correct in 2–4 s); text tasks use the fast model.
- A stuck AI call never blocks the renter: if there's no answer after 6 s, a second call starts in parallel and the first answer wins (up to three calls, 25 s cap). The app also retries once if the AI plan is briefly busy.
- "When did you get it?" offers one-tap dates (the date on the notice, today, yesterday); the renter still chooses, nothing is guessed.
- Checked before submission: every screen and button clicked at 360 px and 390 px phone widths with no errors or overflow; `npm test` passes (27 tests).

## Tests

The rule engine is tested against the real `index.html` (no build step), including property tests on thousands of random incomplete cases. Document reading has its own evaluation set: see `eval/README.md`.

```
node --test tests/*.test.js
```

## Run it

It's a static page plus three serverless functions, made for Vercel.

1. Import this repo into Vercel (framework preset: **Other**) and deploy.
2. Add a free Redis store: **Storage → Upstash for Redis**, connected to the project (sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`).
3. Add these environment variables, then redeploy:

| Variable | What it is |
| --- | --- |
| `AI_API_KEY` | API key for the AI provider (kept on the server, add it as a Secret) |
| `AI_API_URL` | Gemini: `https://generativelanguage.googleapis.com/v1beta` · Anthropic: `https://api.anthropic.com/v1/messages` |
| `AI_MODEL_FAST` | Model for text tasks (e.g. `gemini-3.1-flash-lite`) |
| `AI_MODEL_SMART` | Model for reading photos and PDFs (e.g. `gemini-3.5-flash`) |
| `AI_VERSION_HEADER` / `AI_API_VERSION` | Anthropic only: `anthropic-version` / `2023-06-01` |
| `AI_MODEL_FALLBACK` | Optional. A different model for the one retry when a call hangs or is refused (models have separate limits) |
| `AI_THINKING_LEVEL` | Optional, Gemini 3 models: `minimal`, `low`, `medium` or `high`. Lower is faster; reading a form needs little |
| `AI_TIMEOUT_MS` | Optional. How long one AI call may take before it's retried (default 20000) |
| `AI_FREE_TIER` | Optional. `1` if the AI plan may use content to improve its products (e.g. a free Gemini key): the upload screens then say so |
| `AI_HOURLY_LIMIT` | Optional. Calls per visitor per hour (default 40) |
| `AI_DAILY_LIMIT` | Optional. Total calls per day (default 3000) |

Without the AI variables, every check still works and details are typed in by hand. Without Redis, shared rents and counters are hidden.

## Files

- `index.html`: the whole app
- `api/ai.js`: AI proxy with rate limits (photos and PDFs up to about 2 MB)
- `api/data.js`: shared rents and anonymous counters
- `api/health.js`: tells the app which features are on
- `sw.js`, `manifest.webmanifest`: installable, works offline
- `tests/`: regression and property tests for the rules
- `eval/`: document-reading evaluation set and scorer
- `vendor/qrcode.js`: QR code generator (MIT, Kazuhiko Arase), loaded only on the demo kit page

Counter gives general information, not legal advice. For advice, contact [Shelter](https://england.shelter.org.uk/get_help) (0808 800 4444) or [Citizens Advice](https://www.citizensadvice.org.uk/housing/).
