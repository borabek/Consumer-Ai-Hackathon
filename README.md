# Counter

**Is your landlord allowed to put your rent up?**

Counter helps private renters in England check a rent increase, an eviction notice or a message from a landlord against the rules that came in on 1 May 2026 (Renters' Rights Act 2025). Snap a photo, answer a few easy questions, and get a plain-English answer plus a ready-to-send reply.

## What it does

- **Rent increase check**: reads the notice from a photo, then checks Form 4A, the 2-month notice period, the first-year rule, once-a-year, email service and the tribunal deadline. Invalid → a reply letter. Valid → a negotiation letter, an evidence builder and answers for the tribunal form (MR1).
- **Notice to leave**: Section 21 notices given on or after 1 May 2026, and selling/moving-in notices with too little notice or in the first 12 months.
- **Landlord message check**: rental bidding, more than a month's rent upfront, refusing benefits or children, Section 21 threats, retaliation.
- **Ask**: questions answered only from verified GOV.UK, Shelter and Citizens Advice facts, with the source shown.
- **Letters**: repairs (with a repair log), pet requests, notice to move out (earliest valid date), deposit check.
- **Rent radar**: the earliest date rent can go up again, with a calendar reminder.
- **Real rents**: anonymous agreed rents shared by renters, the strongest evidence at a tribunal.
- **Explain in my language**: results in 17 languages, read aloud.

Legal decisions are made by deterministic rules in the browser. AI only reads photos, answers from the fact list and translates.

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
- `api/ai.js`: AI proxy with rate limits
- `api/data.js`: shared rents and anonymous counters
- `api/health.js`: tells the app which features are on
- `sw.js`, `manifest.webmanifest`: installable, works offline

Counter gives general information, not legal advice. For advice, contact [Shelter](https://england.shelter.org.uk/get_help) (0808 800 4444) or [Citizens Advice](https://www.citizensadvice.org.uk/housing/).
