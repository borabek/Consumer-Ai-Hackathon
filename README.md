# Counter

**Is your landlord allowed to put your rent up?**

Counter helps private renters in England check a rent increase, an eviction notice or a message from a landlord against the rules that came in on 1 May 2026 (Renters' Rights Act 2025). Add a photo or PDF, answer a few easy questions, and see what the document says, what you confirmed, what Counter worked out, and what to do next.

## What it does

- **Rent increase check**: reads the notice from a photo or PDF, then checks Form 4A, when it was served (not just the date written on it), the 2-month notice period, that the new rent starts on a rent day, the 52-week first-year and once-a-year rules (and how the last rise happened), email service and the tribunal deadline.
- **Never guesses**: if a fact the rules depend on is missing or unclear, Counter asks for that one thing on the result screen instead of calling the notice valid. Arguable points are shown as "needs a closer look", not as a verdict.
- **Deadline first**: the tribunal deadline and the official route come before any letter. Negotiating is shown as a separate option that doesn't pause the deadline. Validity-only challenges are pointed to the paper MR1 form.
- **How Counter knows**: every fact is labelled as read from the document (with the printed words), your answer, or worked out by Counter (with the sum and a link to the rule).
- **Case history**: a new notice for the same home is added to the same case and compared with the previous one (what changed, which problems went away, the new deadline). Evidence stays.
- **One-page case summary**: dates, rents, findings, missing facts (clearly marked), chosen evidence and official links, to print, save as PDF or share.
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

## Tests

The rule engine is tested against the real `index.html` (no build step):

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
| `AI_API_KEY` | API key for the AI provider (kept on the server) |
| `AI_API_URL` | The provider's messages endpoint |
| `AI_MODEL_FAST` | Model for text tasks |
| `AI_MODEL_SMART` | Model for reading photos |
| `AI_VERSION_HEADER` / `AI_API_VERSION` | The provider's API version header, if it needs one |
| `AI_HOURLY_LIMIT` | Optional. Calls per visitor per hour (default 40) |
| `AI_DAILY_LIMIT` | Optional. Total calls per day (default 3000) |

Without the AI variables, every check still works and details are typed in by hand. Without Redis, shared rents and counters are hidden.

## Files

- `index.html`: the whole app
- `api/ai.js`: AI proxy with rate limits (photos and PDFs up to about 2 MB)
- `api/data.js`: shared rents and anonymous counters
- `api/health.js`: tells the app which features are on
- `sw.js`, `manifest.webmanifest`: installable, works offline
- `tests/engine.test.js`: regression tests for the rules

Counter gives general information, not legal advice. For advice, contact [Shelter](https://england.shelter.org.uk/get_help) (0808 800 4444) or [Citizens Advice](https://www.citizensadvice.org.uk/housing/).
