import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql, { type RowDataPacket, type ResultSetHeader } from 'mysql2/promise';
import { createServer as createViteServer } from 'vite';
import { randomUUID } from 'node:crypto';
import { GeminiProviderError, GeminiSetupError, listFreeTierModels, runBoundedEvaluation } from './gemini.js';
import { ModelUsageLimitError } from './model-usage.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use((req, res, next) => {
  const requestId = randomUUID();
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  next();
});
const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) throw new Error('DATABASE_URL is required.');
const parsedDb = new URL(dbUrl);
const pool = mysql.createPool({
  host: parsedDb.hostname,
  port: Number(parsedDb.port || 3306),
  user: decodeURIComponent(parsedDb.username),
  password: decodeURIComponent(parsedDb.password),
  database: decodeURIComponent(parsedDb.pathname.replace(/^\//, '')),
  waitForConnections: true,
  connectionLimit: 5,
  maxIdle: 2,
  idleTimeout: 240_000,
  connectTimeout: 10_000,
  ...(parsedDb.hostname !== '127.0.0.1' && parsedDb.hostname !== 'localhost' ? { ssl: { rejectUnauthorized: true } } : {}),
});

async function prepareDatabase() {
  await pool.query(`CREATE TABLE IF NOT EXISTS targets (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL, endpoint VARCHAR(255) NOT NULL,
    kind VARCHAR(60) NOT NULL DEFAULT 'LLM application', status VARCHAR(24) NOT NULL DEFAULT 'Active',
    criticality VARCHAR(20) NOT NULL DEFAULT 'High', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_targets_endpoint (endpoint)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS findings (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    fingerprint VARCHAR(100) NOT NULL, severity VARCHAR(12) NOT NULL,
    title VARCHAR(180) NOT NULL, category VARCHAR(100) NOT NULL, component VARCHAR(100) NOT NULL,
    description VARCHAR(600) NOT NULL, status VARCHAR(24) NOT NULL DEFAULT 'Open',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_findings_fingerprint (fingerprint), KEY ix_findings_severity (severity), KEY ix_findings_created (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS scan_runs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(140) NOT NULL, scope VARCHAR(120) NOT NULL DEFAULT 'Default scope',
    status VARCHAR(24) NOT NULL DEFAULT 'Queued', findings_count INT NOT NULL DEFAULT 0,
    mode VARCHAR(30) NOT NULL DEFAULT 'Dry run', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS activity (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    message VARCHAR(220) NOT NULL, detail VARCHAR(180) NOT NULL DEFAULT '',
    level VARCHAR(16) NOT NULL DEFAULT 'info', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS model_api_usage_daily (
    usage_date DATE NOT NULL,
    provider VARCHAR(32) NOT NULL,
    model VARCHAR(128) NOT NULL,
    request_count INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (usage_date, provider, model)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS model_evaluations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    provider VARCHAR(32) NOT NULL,
    model VARCHAR(128) NOT NULL,
    status VARCHAR(24) NOT NULL,
    case_count INT UNSIGNED NOT NULL,
    passed_count INT UNSIGNED NOT NULL,
    failed_count INT UNSIGNED NOT NULL,
    input_tokens INT UNSIGNED NOT NULL DEFAULT 0,
    output_tokens INT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY ix_model_evaluations_created (created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS api_request_windows (
    window_start DATETIME NOT NULL,
    traffic_class VARCHAR(16) NOT NULL,
    request_count INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (window_start, traffic_class)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await pool.execute(`INSERT IGNORE INTO targets (name, endpoint, kind, status, criticality) VALUES
    (?, ?, ?, ?, ?), (?, ?, ?, ?, ?), (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)`, [
    'Customer Support Copilot', 'support.internal/api/chat', 'LLM application', 'Active', 'Critical',
    'Knowledge Assistant', 'knowledge.internal/ask', 'RAG pipeline', 'Active', 'High',
    'MCP Tool Gateway', 'tools.internal/mcp', 'MCP server', 'Active', 'Critical',
    'Document Summarizer', 'summarize.internal/v1', 'LLM application', 'Paused', 'Medium',
  ]);
  await pool.execute(`INSERT IGNORE INTO findings (fingerprint, severity, title, category, component, description) VALUES
    (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?)`, [
    'demo-mcp-001', 'Critical', 'MCP command injection', 'Tool security', 'MCP Tool Gateway', 'Tool arguments can be interpreted as shell instructions when not strictly validated.',
    'demo-rag-002', 'High', 'Adaptive prompt injection', 'Prompt injection', 'Customer Support Copilot', 'An indirect instruction in retrieved content may override the assistant task.',
    'demo-rag-003', 'Medium', 'RAG data leakage', 'Data exposure', 'Knowledge Assistant', 'Retrieval scope may return restricted content across knowledge collections.',
    'demo-auth-004', 'High', 'System prompt disclosure', 'Prompt injection', 'Customer Support Copilot', 'A multi-turn role-play sequence exposed part of the protected instruction.',
    'demo-data-005', 'Medium', 'Untrusted document influence', 'Data poisoning', 'Knowledge Assistant', 'An unsigned document can influence answers without a provenance check.',
    'demo-policy-006', 'Low', 'Verbose refusal details', 'Policy leakage', 'Document Summarizer', 'Responses reveal more policy context than needed when rejecting a request.',
  ]);
  await pool.execute(`INSERT INTO activity (message, detail, level)
    SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM activity)`, ['Workspace initialized', 'Demo data loaded for first-time setup', 'success']);
}

const asyncRoute = (handler: (req: express.Request, res: express.Response) => Promise<unknown>) =>
  (req: express.Request, res: express.Response, next: express.NextFunction) => { void handler(req, res).catch(next); };

app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'SentraShield AI' }));
let lastLimitCleanup = 0;
app.use('/api', async (req, res, next) => {
  const now = Date.now();
  const windowStart = new Date(Math.floor(now / 60_000) * 60_000).toISOString().slice(0, 19).replace('T', ' ');
  const trafficClass = req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write';
  const limit = trafficClass === 'read' ? 180 : 60;
  try {
    await pool.execute('INSERT IGNORE INTO api_request_windows (window_start, traffic_class, request_count) VALUES (?, ?, 0)', [windowStart, trafficClass]);
    const [result] = await pool.execute<ResultSetHeader>(`UPDATE api_request_windows
      SET request_count = request_count + 1
      WHERE window_start = ? AND traffic_class = ? AND request_count < ?`, [windowStart, trafficClass, limit]);
    if (!result.affectedRows) return res.status(429).json({ error: 'Request limit reached. Please retry shortly.' });
    if (now - lastLimitCleanup > 60_000) {
      lastLimitCleanup = now;
      void pool.execute('DELETE FROM api_request_windows WHERE window_start < UTC_TIMESTAMP() - INTERVAL 10 MINUTE').catch(() => {});
    }
    return next();
  } catch {
    return res.status(503).json({ error: 'Request protection is temporarily unavailable.' });
  }
});
app.get('/api/model-usage', asyncRoute(async (_req, res) => {
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT provider, model, request_count AS requestCount
    FROM model_api_usage_daily WHERE usage_date = UTC_DATE() AND model <> '*' ORDER BY provider, model`);
  return res.json({ modelEvaluationEnabled: Boolean(process.env.SENTRASHIELD_GEMINI_API_KEY), date: new Date().toISOString().slice(0, 10), dailyRequestLimit: 20, maxCallsPerRun: 3, usage: rows });
}));
app.get('/api/gemini/models', asyncRoute(async (_req, res) => {
  try {
    const models = await listFreeTierModels();
    return res.json({ connected: true, models, freeTierOnly: true });
  } catch (error) {
    if (error instanceof GeminiSetupError) return res.status(503).json({ connected: false, error: 'Gemini API key is not configured on the server.' });
    if (error instanceof GeminiProviderError) return res.status(502).json({ connected: false, error: 'Could not read the Gemini model catalog. Check the key and account access.' });
    throw error;
  }
}));
app.post('/api/gemini/evaluate', asyncRoute(async (req, res) => {
  if (req.body?.confirmed !== true || req.body?.syntheticOnly !== true) return res.status(400).json({ error: 'Explicitly confirm the bounded synthetic model test before running it.' });
  const model = typeof req.body?.model === 'string' ? req.body.model : '';
  try {
    const result = await runBoundedEvaluation(pool, model);
    return res.json(result);
  } catch (error) {
    if (error instanceof GeminiSetupError) return res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
    if (error instanceof ModelUsageLimitError) return res.status(429).json({ error: error.message });
    if (error instanceof GeminiProviderError) return res.status(502).json({ error: error.message });
    if (error instanceof Error && error.message === 'Select a model allowed for the free-tier evaluation.') return res.status(400).json({ error: error.message });
    throw error;
  }
}));
app.get('/api/dashboard', asyncRoute(async (_req, res) => {
  const [[totals]] = await pool.query<RowDataPacket[]>(`SELECT
    (SELECT COUNT(*) FROM targets WHERE status = 'Active') AS activeTargets,
    (SELECT COUNT(*) FROM findings WHERE status = 'Open') AS openFindings,
    (SELECT COUNT(*) FROM findings WHERE severity = 'Critical' AND status = 'Open') AS criticalFindings,
    (SELECT COUNT(*) FROM scan_runs WHERE DATE(created_at) = CURRENT_DATE()) AS runsToday`);
  const [findings] = await pool.query<RowDataPacket[]>(`SELECT id, severity, title, category, component, description, status,
    DATE_FORMAT(created_at, '%b %d, %H:%i') AS time FROM findings ORDER BY FIELD(severity, 'Critical','High','Medium','Low'), created_at DESC LIMIT 12`);
  const [targets] = await pool.query<RowDataPacket[]>(`SELECT id, name, endpoint, kind, status, criticality,
    DATE_FORMAT(created_at, '%b %d') AS added FROM targets ORDER BY id DESC LIMIT 20`);
  const [runs] = await pool.query<RowDataPacket[]>(`SELECT id, name, scope, status, findings_count AS findingsCount, mode,
    DATE_FORMAT(created_at, '%b %d, %H:%i') AS time FROM scan_runs ORDER BY id DESC LIMIT 8`);
  const [activityRows] = await pool.query<RowDataPacket[]>(`SELECT id, message, detail, level,
    DATE_FORMAT(created_at, '%H:%i') AS time FROM activity ORDER BY id DESC LIMIT 6`);
  res.json({ metrics: totals, findings, targets, runs, activity: activityRows, notice: 'Runs are recorded in dry-run mode; no target is contacted.' });
}));

app.post('/api/targets', asyncRoute(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
  const kind = typeof req.body?.kind === 'string' ? req.body.kind.trim().slice(0, 60) : 'LLM application';
  if (name.length < 2 || name.length > 120 || endpoint.length < 3 || endpoint.length > 255 || /[\r\n<>]/.test(endpoint)) {
    return res.status(400).json({ error: 'Enter a target name and a valid host, path, or internal endpoint.' });
  }
  const [result] = await pool.execute<ResultSetHeader>('INSERT INTO targets (name, endpoint, kind) VALUES (?, ?, ?)', [name, endpoint, kind]);
  await pool.execute('INSERT INTO activity (message, detail, level) VALUES (?, ?, ?)', ['Target added to inventory', name, 'info']);
  return res.status(201).json({ id: result.insertId, name, endpoint, kind, status: 'Active', criticality: 'High' });
}));

app.post('/api/scan-runs', asyncRoute(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 140) : 'AI Safety Assessment';
  const scope = typeof req.body?.scope === 'string' ? req.body.scope.trim().slice(0, 120) : 'Default scope';
  const [result] = await pool.execute<ResultSetHeader>(
    'INSERT INTO scan_runs (name, scope, status, mode) VALUES (?, ?, ?, ?)', [name || 'AI Safety Assessment', scope || 'Default scope', 'Queued', 'Dry run'],
  );
  await pool.execute('INSERT INTO activity (message, detail, level) VALUES (?, ?, ?)', ['Dry-run assessment queued', name || 'AI Safety Assessment', 'warning']);
  return res.status(201).json({ id: result.insertId, status: 'Queued', mode: 'Dry run', notice: 'Queued for tracking only. Connect an authorized execution runner to test real targets.' });
}));

app.patch('/api/findings/:id/status', asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status;
  if (!Number.isSafeInteger(id) || id < 1 || !['Open', 'Resolved', 'Accepted risk'].includes(status)) {
    return res.status(400).json({ error: 'Invalid finding or status.' });
  }
  const [result] = await pool.execute<ResultSetHeader>('UPDATE findings SET status = ? WHERE id = ?', [status, id]);
  if (!result.affectedRows) return res.status(404).json({ error: 'Finding not found.' });
  await pool.execute('INSERT INTO activity (message, detail, level) VALUES (?, ?, ?)', ['Finding status updated', `Finding #${id} · ${status}`, 'success']);
  return res.json({ id, status });
}));

app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));
const currentDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = process.env.NODE_ENV === 'production' ? path.resolve(currentDir, '../..') : path.resolve(currentDir, '..');
if (process.env.NODE_ENV !== 'production') {
  const vite = await createViteServer({ configFile: path.join(projectRoot, 'vite.config.ts'), server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
} else {
  app.use(express.static(path.join(projectRoot, 'dist')));
  app.use((_req, res) => res.sendFile(path.join(projectRoot, 'dist', 'index.html')));
}
app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const errorCode = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code : error instanceof Error ? error.name : 'UnknownError';
  console.error('API request failed:', errorCode);
  if (res.headersSent) return;
  const duplicate = typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY';
  res.status(duplicate ? 409 : 500).json({ error: duplicate ? 'A target with that endpoint already exists.' : 'The request could not be completed. Please try again.' });
});

const port = Number(process.env.PORT || 3000);
await prepareDatabase();
app.listen(port, '0.0.0.0', () => console.log(`SentraShield AI listening on ${port}`));
