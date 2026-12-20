# SentraShield AI — Architecture & Design

## Product architecture

A single-origin TypeScript web app: Vite + React render the browser dashboard, while an Express server on port 3000 serves both the Vite dev middleware and `/api/*`. In production Express serves the compiled `dist/` frontend from the Docker image. A MySQL-compatible managed database persists targets, security findings, test runs, activity, API rate windows, daily model-call reservations, and aggregate model-evaluation results. The API validates inputs and uses parameterized SQL. Schema creation is additive and idempotent; sample rows use insert-if-absent semantics. Provider credentials are read only from server-side managed secrets; they must never enter browser bundles, responses, or logs. Private API protection remains enabled. API requests are throttled in shared MySQL windows; Gemini generation calls reserve quota before provider requests (3 per run, 20 per UTC day), with no automatic retries. The Gemini adapter uses a narrow allowlist of free-tier catalog model IDs, a server-only `x-goog-api-key`, short response limits and three fixed synthetic prompt-injection probes. Evaluation requires explicit confirmation and tests the model directly; it never contacts targets or executes tools/grounding. Only aggregate outcome and token counts are stored. Model evaluation remains disabled until the Gemini secret is configured. The UI flags that Google free-tier terms may use request content to improve products and that account billing configuration controls actual charges. The `Dockerfile` pins pnpm, installs from the lockfile, builds the assets, and starts the production server.

## Design

**Design Movement:** cyber defense operations center, balancing instrument-panel precision with a restrained neon-noir aesthetic.

**Core Principles:** high-signal hierarchy; show relationships as well as counts; severity colors always pair with readable labels; interactions update visible state immediately.

**Color Philosophy:** ink-navy surfaces suggest focus and controlled depth, soft blue outlines separate panels, and a signature coral-red glow marks active threat paths rather than decorating everything. Green indicates healthy systems, amber cautions, and red indicates confirmed risk.

**Layout Paradigm:** fixed compact left rail, broad graph-led workspace, and a vertically persistent right-side findings feed. On narrower screens the panels stack and the rail becomes horizontal.

**Signature Elements:** fine connected-node mesh behind the architecture graph; thin illuminated red edges along the active attack path; severity cards with a narrow color rail and structured evidence metadata.

**Interaction Philosophy:** direct manipulation, meaningful filters, clear button states, concise confirmations, and reversible resolution actions.

**Animation:** short 160–240 ms fades and small translations; graph edges pulse slowly only while a scan runs; respect reduced-motion preference; avoid flashing.

**Typography System:** Inter for interface and display, with a system sans-serif fallback; use tabular numerals for metrics and a compact scale from 11px metadata to 30px page titles.

**Brand Essence:** an AI red-team operations console for security teams testing LLM applications, with an attack-path view tied directly to actionable findings. Personality: exacting, alert, composed.

**Brand Voice:** terse, evidence-led labels. Example: “Attack path mapped.” “3 findings need review.”

**Wordmark & Logo:** a custom hexagonal shield outline enclosing a small connected-node motif beside a crisp wordmark.

**Signature Brand Color:** vivid signal coral `#ff4561`.

## Structure

- `src/`: React app, interactions, styles.
- `server/index.ts`: Express API, additive MySQL schema, and idempotent first-run demo data.
- `server/model-usage.ts`: atomic MySQL quota reservation for bounded model-evaluation requests.
- `server/gemini.ts`: server-only Gemini catalog adapter and fixed synthetic model-evaluation probes; no target connector.
- `Dockerfile`: deployable production image, build, and entrypoint.
- `public/manus-routes.json`: source route manifest.
- `requirements.md`: agreed product behavior.

- `public/images/*.svg`: lightweight, repository-local illustration fallbacks. Dashboard visuals may use immutable generated assets from Manus public storage with these local SVGs as standalone-hosting fallbacks.
