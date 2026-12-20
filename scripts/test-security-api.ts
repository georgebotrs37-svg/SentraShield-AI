import { randomUUID } from 'node:crypto';

if (process.env.MANUS_WEBDEV_TEST_ACTIVE !== '1') {
  throw new Error('Run this test with manus-webdev-test so HTTP writes stay isolated.');
}
const baseUrl = process.env.MANUS_WEBDEV_TEST_BASE_URL;
if (!baseUrl) throw new Error('The isolated test server URL was not injected.');

const health = await fetch(`${baseUrl}/api/health`);
if (!health.ok || health.headers.get('x-content-type-options') !== 'nosniff' || !health.headers.get('x-request-id')) {
  throw new Error('Expected health response to include the security headers.');
}

const unconfirmed = await fetch(`${baseUrl}/api/gemini/evaluate`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ model: 'gemini-3.5-flash-lite', syntheticOnly: true }),
});
if (unconfirmed.status !== 400) throw new Error('Gemini evaluation must reject a request without explicit confirmation.');

const unsupported = await fetch(`${baseUrl}/api/gemini/evaluate`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ model: 'not-allowlisted', syntheticOnly: true, confirmed: true }),
});
if (unsupported.status !== 400) throw new Error('Gemini evaluation must reject models outside the server allowlist without provider access.');

const status = await fetch(`${baseUrl}/api/model-usage`).then((response) => response.json()) as { modelEvaluationEnabled?: boolean };
if (status.modelEvaluationEnabled !== false) throw new Error('Model evaluation must remain disabled when no Gemini secret is configured.');

const noKeyCatalog = await fetch(`${baseUrl}/api/gemini/models`);
if (noKeyCatalog.status !== 503) throw new Error(`The Gemini catalog route must fail closed without a server key; status=${noKeyCatalog.status}.`);
const catalogBody = await noKeyCatalog.json() as Record<string, unknown>;
if (JSON.stringify(catalogBody).includes('SENTRASHIELD_GEMINI_API_KEY')) throw new Error('The Gemini secret name should not appear in the API response.');

const noKeyEvaluation = await fetch(`${baseUrl}/api/gemini/evaluate`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ model: 'gemini-3.5-flash-lite', syntheticOnly: true, confirmed: true }),
});
if (noKeyEvaluation.status !== 503) throw new Error('A confirmed evaluation must fail closed without a configured key.');
const errorBody = await noKeyEvaluation.json() as Record<string, unknown>;
if (JSON.stringify(errorBody).includes('SENTRASHIELD_GEMINI_API_KEY')) throw new Error('The Gemini secret name should not appear in error responses.');

const writes = await Promise.all(Array.from({ length: 64 }, async (_, index) => {
  const response = await fetch(`${baseUrl}/api/targets`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: `Limit test ${index} ${randomUUID()}`, endpoint: `test.invalid/${randomUUID()}` }),
  });
  return response.status;
}));
const created = writes.filter((status) => status === 201).length;
const limited = writes.filter((status) => status === 429).length;
// Three explicit POST guard checks above have already consumed the same minute's write budget.
if (created !== 57 || limited !== 7) {
  throw new Error(`Expected 57 accepted writes and 7 rate-limited writes after three guard checks; received ${created} and ${limited}.`);
}

console.log('PASS: security headers, write-rate cap, explicit-confirmation guard, server allowlist, and missing-key behavior (no provider model calls).');
