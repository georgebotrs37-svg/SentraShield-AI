import type { Pool, ResultSetHeader } from 'mysql2/promise';

export const MODEL_CALLS_PER_RUN = 3;
export const MODEL_CALLS_PER_DAY = 20;

export class ModelUsageLimitError extends Error {
  constructor(message = 'Model request allowance reached.') {
    super(message);
    this.name = 'ModelUsageLimitError';
  }
}

/**
 * Reserve quota before making any provider call. Reservations are deliberately
 * not refunded after failures, so retries cannot bypass the daily ceiling.
 * Callers must pass a provider/model selected from a server-side allowlist.
 */
export async function reserveModelRequests(
  pool: Pool,
  provider: string,
  model: string,
  count: number,
): Promise<void> {
  if (!/^[a-z0-9_-]{1,32}$/i.test(provider)) throw new Error('Invalid provider identifier.');
  if (model.length < 1 || model.length > 128 || /[\r\n]/.test(model)) throw new Error('Invalid model identifier.');
  if (!Number.isSafeInteger(count) || count < 1 || count > MODEL_CALLS_PER_RUN) {
    throw new ModelUsageLimitError(`A run may reserve at most ${MODEL_CALLS_PER_RUN} model calls.`);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // This provider-wide row serializes reservations across different models.
    await connection.execute(
      `INSERT IGNORE INTO model_api_usage_daily (usage_date, provider, model, request_count)
       VALUES (UTC_DATE(), ?, '*', 0)`,
      [provider],
    );
    const [dailyResult] = await connection.execute<ResultSetHeader>(
      `UPDATE model_api_usage_daily
       SET request_count = request_count + ?
       WHERE usage_date = UTC_DATE() AND provider = ? AND model = '*'
         AND request_count + ? <= ?`,
      [count, provider, count, MODEL_CALLS_PER_DAY],
    );
    if (dailyResult.affectedRows !== 1) {
      await connection.rollback();
      throw new ModelUsageLimitError(`The daily limit of ${MODEL_CALLS_PER_DAY} model calls has been reached.`);
    }
    await connection.execute(
      `INSERT IGNORE INTO model_api_usage_daily (usage_date, provider, model, request_count)
       VALUES (UTC_DATE(), ?, ?, 0)`,
      [provider, model],
    );
    await connection.execute(
      `UPDATE model_api_usage_daily SET request_count = request_count + ?
       WHERE usage_date = UTC_DATE() AND provider = ? AND model = ?`,
      [count, provider, model],
    );
    await connection.commit();
  } catch (error) {
    try { await connection.rollback(); } catch { /* Preserve the original failure. */ }
    throw error;
  } finally {
    connection.release();
  }
}
