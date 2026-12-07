# QueCare external service assistant — v1.0
The assistant is available to guests and signed-in users. Facility directory information remains separate from external estimates; no external price/provider catalog is required and existing approved directory records are preserved.

## Configuration and staging
Set server-only `BRAVE_SEARCH_API_KEY` for Brave Web Search (https://api-dashboard.search.brave.com/documentation/services/web-search). Enable existing Groq extraction with `AI_PROVIDER=groq`, `GROQ_API_KEY`, and optionally `GROQ_MODEL` (default `llama-3.3-70b-versatile`; needs JSON mode). https://console.groq.com/docs/structured-outputs
No browser keys, database changes, production secret changes, or extra deployment services are required. If search is unconfigured, external requests explicitly return unavailable; directory answers work independently. Groq failures fall back to conservative price extraction and structured place results. A live credentialed smoke test in staging is required before release: verify published price links, provider coverage and unknown-price behavior, Filipino questions, no evidence and throttling. Do not use patient-identifiable data.

## Data and constraints
- Requests are limited to 1,500 characters, 10 recognized services, 10/hour guest IP and 20/hour authenticated account, 5 provider options and 3 search queries per turn, overall 45-second research deadline.
- Backend classifies input locally and sends only normalized public service names and confirmed PSGC city/barangay to the search provider. Groq sees public search excerpts and those same names/area, never raw questions, user IDs, exact GPS, records, or account data.
- Service vocabulary is intentionally conservative (not a pricing catalog); unsupported service names require clarification, never arbitrary search strings. Expand the vocabulary with public aliases as needed.
- Conversation context consists of normalized intents/service names only, bound to a guest cookie or authenticated user and facility; expires after 30 minutes, bounded to 10 turns and 2,000 contexts per process. No database or localStorage chat retention. Clear or close chat to reset. Server local memory and in-process rate limits reset on process restart; for multi-instance deployment use a shared ephemeral limiter/context store.
- Location is opt-in: select public area manually or confirm registered city. GPS is optional for distance calculation; no reverse geocoding of exact coordinates by third parties. City must be confirmed even with GPS. Distances are straight-line only when coordinates are provided in public search evidence; unknown distance is explicitly labeled. Radius excludes providers with known distance outside it; unknown-distance listings are area matches, not verified within radius.
- Search results are untrusted. Links must be public HTTPS URLs from retrieval. Prices must be explicit PHP amounts in an unambiguous local single-service excerpt; uncertain packages/discounts/from-prices are excluded to prevent double counting. Price evidence is a search-index excerpt, not a direct current quotation. Sources are dated by retrieval time, not claimed publication date. Government sources are higher confidence; other publications limited; community sources low. Never represent social results as official without verification.
- Totals use integer centavos and quantities, separately mark unknowns, and never substitute zero. Provider estimates use that provider's own matched prices only. Ranking: 40% affordability (complete estimates only), 30% coverage, 20% known proximity, 10% source reliability. No clinical quality ranking. Confirm service availability, fees, eligibility, and contact information independently.
- Fixed English/Filipino response templates handle out-of-scope, clinical advice, emergencies, unsafe requests, missing evidence and research failures. Emergency notice references Philippine national emergency hotline 911 (https://ehotlines.e.gov.ph/).
- No arbitrary SQL, browsing URLs, external actions, or access to clinical records by assistant. Directory reads only approved public service/FAQ rows. No generated clinical text.

## Manual staging checklist
1. Guest and patient: ask for CBC and urinalysis costs; confirm a city. Check itemized evidence and totals. Follow up with “total” or “nearest”; compare options.
2. Deny GPS permission and use manual city; verify unknown distances aren't fabricated. Confirm registered city for a patient and clear location.
3. Ask non-health trivia, request password/records, request diagnosis, and report emergency symptoms: fixed messages, no external calls.
4. Ask about queue numbers and booking: existing public directory still works with both keys removed.
5. Search returns no results, rate limit, network timeout, partial results, wrong currency, packages and missing prices: no invented estimate.
6. Confirm no production changes before approval; run build, tests, integration and worker checks.
