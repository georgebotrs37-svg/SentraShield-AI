# SentraShield AI — Requirements

- Deliver a polished, responsive web dashboard for an AI red-team security testing platform, guided by the supplied dark security-console reference.
- Dashboard shows system health and security testing indicators.
- An interactive architecture map depicts language models, RAG vector database, MCP server, AI agent, chat interface, and the red-team engine.
- Users can review and manage testing targets, engagements, test scope, and security reports.
- Security findings are visible with clear Critical, High, Medium, and Low severity labels, and representative attack types including command/prompt injection, data poisoning, and RAG data leakage.
- User-selected managed MySQL-compatible database persists targets, findings, scan runs, and activity. Inputs are validated; database operations use parameterized queries.
- Provide convincing demo records on first initialization only; do not reseed or overwrite existing user data on subsequent starts.
- Keep the interface in English as in the visual reference; provide concise labels, responsive layouts, and clear success/error feedback.
- Keep any provider credential server-side in managed secrets; never include it in browser bundles, responses, or logs. Private API protection stays enabled.
- Apply persistent request throttling and reserve model-evaluation calls in MySQL before provider requests, with a maximum of 3 calls per run and 20 per UTC day. Failed calls remain counted; no automatic retries.
- Direct language-model evaluation uses Gemini through a server-side protected key; the earlier OpenAI key is not used by this feature. Until the Gemini key is configured, model evaluation remains disabled.
- The Model Tests page may list eligible models from a server-side Gemini catalog request. Evaluation is performed only after an explicit user action and confirmation, using three fixed synthetic prompt-injection probes; it never reads, contacts or tests inventory targets, and it does not invoke tools or grounding.
- Each model-evaluation run reserves up to 3 provider generation requests before sending them, with a 20-request UTC-day limit; failed requests remain counted and are not retried. Store aggregate outcomes and token usage only, not raw prompts/responses or canary values.
- Clearly explain that the app limits its own calls but cannot guarantee zero cost if the Google project is on a paid tier; Google’s stated Free Tier may use submitted content to improve its products. Link to current official pricing/data terms.
- Keep the dashboard topology and Model Tests illustrations available in the project source download; include repository-local fallback assets so GitHub copies do not depend on Manus-managed media URLs.