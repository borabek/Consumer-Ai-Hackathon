# Document reading evaluation

How well does Counter read real-looking notices, and what happens when it reads something wrong?

- `make_set.py` builds 32 made-up documents with known answers: clean scans, tilted and blurred phone photos, PDFs, handwriting-style entries, weekly rent, pence, missing period, unsigned forms, a blank landlord address, an old Form 4 and a plain letter. Every one is marked SAMPLE.
- `run.mjs` sends each one through the exact prompt that ships in `index.html` and scores every field as correct, left blank (safe: the renter fills it in), wrong, or invented. It also runs the rules on what was read and compares the result with the result from the true facts.

```
python3 eval/make_set.py
COUNTER_URL=https://your-counter.vercel.app node eval/run.mjs
# or straight to the provider, with the same variables as api/ai.js:
AI_API_URL=... AI_API_KEY=... AI_MODEL_SMART=... node eval/run.mjs
```

Results go to `eval/results/report.md`. Nothing read from a document is used until the renter has checked it on screen (marked "read from document"), so this measures how often that safety net is needed, not how often the renter gets a wrong answer.

The rule engine itself is tested separately (`npm test`), including a property test: on thousands of random cases with facts missing, Counter never says "no problem found" when the full facts would say otherwise, and every "invalid" holds whatever the missing facts turn out to be.
