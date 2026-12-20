import mysql, { type RowDataPacket } from 'mysql2/promise';
import { MODEL_CALLS_PER_DAY, ModelUsageLimitError, reserveModelRequests } from '../server/model-usage.js';

if (process.env.MANUS_WEBDEV_TEST_ACTIVE !== '1') {
  throw new Error('Run this test with manus-webdev-test so database writes stay isolated.');
}

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) throw new Error('The isolated test database was not injected.');
const parsed = new URL(rawUrl);
const pool = mysql.createPool({
  host: parsed.hostname,
  port: Number(parsed.port || 3306),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
  waitForConnections: true,
  connectionLimit: 4,
});

async function main() {
  await pool.query(`CREATE TABLE model_api_usage_daily (
    usage_date DATE NOT NULL,
    provider VARCHAR(32) NOT NULL,
    model VARCHAR(128) NOT NULL,
    request_count INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (usage_date, provider, model)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  await reserveModelRequests(pool, 'gemini', 'test-model', 3);
  let perRunLimitEnforced = false;
  try { await reserveModelRequests(pool, 'gemini', 'test-model', 4); }
  catch (error) { perRunLimitEnforced = error instanceof ModelUsageLimitError; }
  if (!perRunLimitEnforced) throw new Error('Expected per-run limit to reject more than three calls.');

  for (let i = 0; i < 5; i += 1) await reserveModelRequests(pool, 'gemini', 'test-model', 3);
  const concurrent = await Promise.allSettled([
    reserveModelRequests(pool, 'gemini', 'other-model-a', 1),
    reserveModelRequests(pool, 'gemini', 'other-model-b', 1),
    reserveModelRequests(pool, 'gemini', 'other-model-c', 1),
  ]);
  const successes = concurrent.filter((result) => result.status === 'fulfilled').length;
  const [rows] = await pool.query<Array<RowDataPacket & { request_count: number }>>(
    "SELECT request_count FROM model_api_usage_daily WHERE usage_date = UTC_DATE() AND provider = ? AND model = '*'",
    ['gemini'],
  );
  if (successes !== 2 || rows[0]?.request_count !== MODEL_CALLS_PER_DAY) {
    throw new Error(`Atomic cap failed: ${successes} concurrent reservations accepted; stored count ${rows[0]?.request_count}.`);
  }

  let dailyLimitEnforced = false;
  try { await reserveModelRequests(pool, 'gemini', 'test-model', 1); }
  catch (error) { dailyLimitEnforced = error instanceof ModelUsageLimitError; }
  if (!dailyLimitEnforced) throw new Error('Expected daily limit to reject any additional calls.');
  console.log('PASS: per-run cap, atomic concurrent reservations, and UTC daily cap.');
}

try { await main(); }
finally { await pool.end(); }
