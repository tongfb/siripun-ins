// Account-Aware Atomic Budget Guard, Turnstile Verification & Ephemeral Per-Client Rate Limiting.
// Strictly Fail-Closed: any DB/config error disables AI Fallback without affecting Manual Search or Browser OCR.

import { sha256ShortHex, thaiDateParts } from './ins-engine.js';

const DEFAULT_CONFIG = {
  ai_daily_neuron_cap: 2000,
  ai_kill_switch: false,
  ai_model_id: '@cf/meta/llama-4-scout-17b-16e-instruct',
  ai_est_neurons_per_req: 55,
  ai_rate_limit_hourly: 5,
  ai_rate_limit_daily: 15
};

export async function loadRuntimeConfig(db) {
  if (!db) throw new Error('db-binding-missing');
  const { results } = await db.prepare('SELECT key, value FROM app_config').all();
  const map = new Map((results || []).map((r) => [r.key, r.value]));

  return {
    ai_daily_neuron_cap: Math.max(0, Number.parseInt(map.get('ai_daily_neuron_cap') ?? String(DEFAULT_CONFIG.ai_daily_neuron_cap), 10) || 0),
    ai_kill_switch: String(map.get('ai_kill_switch') ?? 'false').toLowerCase() === 'true',
    ai_model_id: String(map.get('ai_model_id') || DEFAULT_CONFIG.ai_model_id).trim(),
    ai_est_neurons_per_req: Math.max(1, Number.parseInt(map.get('ai_est_neurons_per_req') ?? String(DEFAULT_CONFIG.ai_est_neurons_per_req), 10) || DEFAULT_CONFIG.ai_est_neurons_per_req),
    ai_rate_limit_hourly: Math.max(1, Number.parseInt(map.get('ai_rate_limit_hourly') ?? String(DEFAULT_CONFIG.ai_rate_limit_hourly), 10) || DEFAULT_CONFIG.ai_rate_limit_hourly),
    ai_rate_limit_daily: Math.max(1, Number.parseInt(map.get('ai_rate_limit_daily') ?? String(DEFAULT_CONFIG.ai_rate_limit_daily), 10) || DEFAULT_CONFIG.ai_rate_limit_daily)
  };
}

export async function verifyTurnstileToken(token, remoteIp, env) {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    // Allow local dev testing ONLY when explicitly marked local
    if (env.ENVIRONMENT === 'local') {
      return { ok: true, bypassedLocal: true };
    }
    return { ok: false, reason: 'turnstile-not-configured' };
  }

  if (!token || typeof token !== 'string' || token.length > 2048) {
    return { ok: false, reason: 'missing-turnstile-token' };
  }

  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', token);
  if (remoteIp) form.set('remoteip', remoteIp);

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString()
    });
    if (!res.ok) return { ok: false, reason: 'turnstile-upstream-error' };
    const data = await res.json();
    if (!data?.success) {
      return { ok: false, reason: 'turnstile-failed', codes: data?.['error-codes'] || [] };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'turnstile-network-error' };
  }
}

export async function buildEphemeralClientHash(request, env, dayUtc) {
  // Never store raw IP — combine IP + UA + daily rotating salt & secret
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const ua = request.headers.get('user-agent') || '';
  const salt = env.EPHEMERAL_HASH_SALT || 'siripun-inscheck-ephemeral';
  return sha256ShortHex(`${dayUtc}|${salt}|${ip}|${ua}`, 24);
}

export async function checkAndIncrementClientRateLimit(db, clientHash, config, nowMs = Date.now()) {
  const { tsUtc, dayUtc, hourUtc } = thaiDateParts(nowMs);
  const hourKey = `h:${hourUtc}:${clientHash}`;
  const dayKey = `d:${dayUtc}:${clientHash}`;
  const hourExp = tsUtc + 7200;
  const dayExp = tsUtc + 93600;

  await db.batch([
    db.prepare('INSERT OR IGNORE INTO ai_client_rate_limits (bucket_key, cnt, expires_ts_utc) VALUES (?1, 0, ?2)').bind(hourKey, hourExp),
    db.prepare('INSERT OR IGNORE INTO ai_client_rate_limits (bucket_key, cnt, expires_ts_utc) VALUES (?1, 0, ?2)').bind(dayKey, dayExp)
  ]);

  const hourRow = await db.prepare(
    'UPDATE ai_client_rate_limits SET cnt = cnt + 1 WHERE bucket_key = ?1 AND cnt < ?2 RETURNING cnt'
  ).bind(hourKey, config.ai_rate_limit_hourly).first();

  if (!hourRow) {
    return { allowed: false, reason: 'client-hourly-limit', limit: config.ai_rate_limit_hourly };
  }

  const dayRow = await db.prepare(
    'UPDATE ai_client_rate_limits SET cnt = cnt + 1 WHERE bucket_key = ?1 AND cnt < ?2 RETURNING cnt'
  ).bind(dayKey, config.ai_rate_limit_daily).first();

  if (!dayRow) {
    // Roll back hourly increment if daily cap rejected
    await db.prepare('UPDATE ai_client_rate_limits SET cnt = MAX(0, cnt - 1) WHERE bucket_key = ?1').bind(hourKey).run();
    return { allowed: false, reason: 'client-daily-limit', limit: config.ai_rate_limit_daily };
  }

  return { allowed: true, hourlyCount: hourRow.cnt, dailyCount: dayRow.cnt };
}

export async function reserveDailyAiBudget(db, config, nowMs = Date.now()) {
  const { tsUtc, dayUtc, nextResetUtc } = thaiDateParts(nowMs);
  const est = config.ai_est_neurons_per_req;
  const cap = config.ai_daily_neuron_cap;

  await db.prepare(
    'INSERT OR IGNORE INTO ai_budget_daily (day_utc, updated_ts_utc) VALUES (?1, ?2)'
  ).bind(dayUtc, tsUtc).run();

  if (config.ai_kill_switch || cap <= 0) {
    return {
      reserved: false,
      reason: config.ai_kill_switch ? 'ai-kill-switch' : 'ai-daily-quota-reached',
      dayUtc,
      nextResetUtc
    };
  }

  // Atomic conditional reservation in a single SQLite statement
  const row = await db.prepare(
    `UPDATE ai_budget_daily
     SET reserved_neurons = reserved_neurons + ?2,
         calls_reserved = calls_reserved + 1,
         updated_ts_utc = ?4
     WHERE day_utc = ?1
       AND (reserved_neurons + ?2) <= ?3
     RETURNING reserved_neurons, calls_reserved`
  ).bind(dayUtc, est, cap, tsUtc).first();

  if (!row) {
    // Log verified human unmet demand!
    await db.prepare(
      `UPDATE ai_budget_daily
       SET quota_blocked_human = quota_blocked_human + 1,
           first_blocked_ts_utc = COALESCE(first_blocked_ts_utc, ?2),
           updated_ts_utc = ?2
       WHERE day_utc = ?1`
    ).bind(dayUtc, tsUtc).run();

    return {
      reserved: false,
      reason: 'ai-daily-quota-reached',
      dayUtc,
      nextResetUtc
    };
  }

  return {
    reserved: true,
    dayUtc,
    estNeurons: est,
    reservedNeurons: row.reserved_neurons,
    cap,
    nextResetUtc
  };
}

export async function reconcileAiBudgetSuccess(db, dayUtc, estNeurons, actualNeurons, nowMs = Date.now()) {
  const { tsUtc } = thaiDateParts(nowMs);
  const delta = actualNeurons - estNeurons;
  await db.prepare(
    `UPDATE ai_budget_daily
     SET reserved_neurons = MAX(0, reserved_neurons + ?2),
         actual_neurons = actual_neurons + ?3,
         calls_completed = calls_completed + 1,
         updated_ts_utc = ?4
     WHERE day_utc = ?1`
  ).bind(dayUtc, delta, actualNeurons, tsUtc).run();
}

export async function releaseAiBudgetOnFailure(db, dayUtc, estNeurons, nowMs = Date.now()) {
  const { tsUtc } = thaiDateParts(nowMs);
  await db.prepare(
    `UPDATE ai_budget_daily
     SET reserved_neurons = MAX(0, reserved_neurons - ?2),
         calls_failed = calls_failed + 1,
         updated_ts_utc = ?3
     WHERE day_utc = ?1`
  ).bind(dayUtc, estNeurons, tsUtc).run();
}
