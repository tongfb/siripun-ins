// Anonymous D1 Analytics (Raw + Hourly + Daily + Co-occurrence + Funnel) & Cron Maintenance.
// Zero Image Storage & Zero PII: no raw IP, no user accounts, sanitized not-found terms only.

import {
  ALLOWED_DETECT_METHODS,
  ALLOWED_EVENT_TYPES,
  ALLOWED_FUNNEL_STEPS,
  ALLOWED_SCAN_STATUSES,
  canonicalInsCode,
  classifyDevice,
  cleanUtm,
  isLikelyBot,
  sanitizeNotFoundTerm,
  thaiDateParts
} from './ins-engine.js';

export async function recordUsageEvent(db, payload, request, nowMs = Date.now()) {
  if (!db) return { ok: false, reason: 'db-unavailable' };
  const ua = request?.headers?.get('user-agent') || '';
  if (request && isLikelyBot(ua)) {
    return { ok: true, ignored: 'bot' };
  }

  const eventType = String(payload?.event_type || '');
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    return { ok: false, reason: 'invalid-event-type' };
  }

  const lang = payload?.lang === 'en' ? 'en' : 'th';
  const datasetVer = String(payload?.dataset_ver || 'unknown').slice(0, 48);
  const scanStatus = ALLOWED_SCAN_STATUSES.has(payload?.scan_status) ? payload.scan_status : 'na';
  const aiUsed = payload?.ai_used ? 1 : 0;
  const deviceClass = classifyDevice(ua);
  const utmSource = cleanUtm(payload?.utm_source);
  const utmMedium = cleanUtm(payload?.utm_medium);
  const utmCampaign = cleanUtm(payload?.utm_campaign);
  const refHost = String(payload?.ref_host || '').replace(/[^a-zA-Z0-9.\-]/g, '').slice(0, 80);
  const ephemeralSession = String(payload?.session_id || '').replace(/[^a-zA-Z0-9\-_]/g, '').slice(0, 48);

  const rawItems = Array.isArray(payload?.ins_items) ? payload.ins_items.slice(0, 40) : [];
  const insItems = [];
  const seenIns = new Set();
  for (const item of rawItems) {
    const code = canonicalInsCode(item?.code || item?.canonical_ins || '');
    if (!code || code.length > 16 || seenIns.has(code)) continue;
    seenIns.add(code);
    const method = ALLOWED_DETECT_METHODS.has(item?.method) ? item.method : 'manual';
    const isFound = item?.is_found === false || item?.is_found === 0 ? 0 : 1;
    insItems.push({ code, method, isFound });
  }

  const notFoundRaw = Array.isArray(payload?.not_found_terms) ? payload.not_found_terms.slice(0, 15) : [];
  const notFoundTerms = [];
  for (const term of notFoundRaw) {
    const clean = sanitizeNotFoundTerm(term);
    if (clean) notFoundTerms.push(clean);
  }

  const { tsUtc, dayTh, hourTh, dowTh } = thaiDateParts(nowMs);

  const insertEvent = await db.prepare(
    `INSERT INTO usage_events (
      ts_utc, day_th, hour_th, dow_th, event_type, lang, dataset_ver,
      scan_status, ai_used, ins_count, device_class,
      utm_source, utm_medium, utm_campaign, ref_host, ephemeral_session
    ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
    RETURNING id`
  ).bind(
    tsUtc, dayTh, hourTh, dowTh, eventType, lang, datasetVer,
    scanStatus, aiUsed, insItems.length, deviceClass,
    utmSource || null, utmMedium || null, utmCampaign || null, refHost || null, ephemeralSession || null
  ).first();

  const eventId = insertEvent?.id;
  const statements = [];

  if (eventId) {
    for (const item of insItems) {
      statements.push(
        db.prepare(
          'INSERT INTO event_ins_items (event_id, day_th, canonical_ins, detect_method, is_found) VALUES (?1, ?2, ?3, ?4, ?5)'
        ).bind(eventId, dayTh, item.code, item.method, item.isFound)
      );
      if (item.isFound) {
        statements.push(
          db.prepare(
            `INSERT INTO daily_ins_stats (day_th, canonical_ins, event_type, lang, cnt)
             VALUES (?1, ?2, ?3, ?4, 1)
             ON CONFLICT(day_th, canonical_ins, event_type, lang)
             DO UPDATE SET cnt = cnt + 1`
          ).bind(dayTh, item.code, eventType, lang)
        );
      }
    }
  }

  // Co-occurrence pairs for label scans (distinct found INS codes in same label)
  if ((eventType === 'label_ocr' || eventType === 'label_ai') && insItems.length >= 2) {
    const foundCodes = insItems.filter((x) => x.isFound).map((x) => x.code).sort();
    // Cap pair explosion on unusually huge lists (max first 15 codes = 105 pairs)
    const capped = foundCodes.slice(0, 15);
    for (let i = 0; i < capped.length; i += 1) {
      for (let j = i + 1; j < capped.length; j += 1) {
        statements.push(
          db.prepare(
            `INSERT INTO daily_ins_cooccurrence (day_th, ins_a, ins_b, lang, cnt)
             VALUES (?1, ?2, ?3, ?4, 1)
             ON CONFLICT(day_th, ins_a, ins_b, lang)
             DO UPDATE SET cnt = cnt + 1`
          ).bind(dayTh, capped[i], capped[j], lang)
        );
      }
    }
  }

  // Sanitized Not-Found terms
  for (const term of notFoundTerms) {
    statements.push(
      db.prepare(
        `INSERT INTO not_found_terms (day_th, lang, term_sanitized, cnt)
         VALUES (?1, ?2, ?3, 1)
         ON CONFLICT(day_th, lang, term_sanitized)
         DO UPDATE SET cnt = cnt + 1`
      ).bind(dayTh, lang, term)
    );
  }

  // Real-time Hourly Rollup (Thai time)
  const isOcrFound = eventType === 'label_ocr' && scanStatus === 'found_ins' ? 1 : 0;
  const isOcrNoIns = eventType === 'label_ocr' && scanStatus === 'readable_no_ins' ? 1 : 0;
  const isOcrUnreadable = eventType === 'label_ocr' && scanStatus === 'unreadable' ? 1 : 0;
  const isQuotaBlocked = eventType === 'ai_quota_blocked' ? 1 : 0;

  statements.push(
    db.prepare(
      `INSERT INTO hourly_summary (
        day_th, hour_th, dow_th, lang, event_type, device_class,
        events_cnt, ocr_found_cnt, ocr_no_ins_cnt, ocr_unreadable_cnt, ai_used_cnt, ai_quota_blocked_cnt
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8, ?9, ?10, ?11)
      ON CONFLICT(day_th, hour_th, lang, event_type, device_class)
      DO UPDATE SET
        events_cnt = events_cnt + 1,
        ocr_found_cnt = ocr_found_cnt + excluded.ocr_found_cnt,
        ocr_no_ins_cnt = ocr_no_ins_cnt + excluded.ocr_no_ins_cnt,
        ocr_unreadable_cnt = ocr_unreadable_cnt + excluded.ocr_unreadable_cnt,
        ai_used_cnt = ai_used_cnt + excluded.ai_used_cnt,
        ai_quota_blocked_cnt = ai_quota_blocked_cnt + excluded.ai_quota_blocked_cnt`
    ).bind(
      dayTh, hourTh, dowTh, lang, eventType, deviceClass,
      isOcrFound, isOcrNoIns, isOcrUnreadable, aiUsed, isQuotaBlocked
    )
  );

  // Real-time Daily Rollup
  statements.push(
    db.prepare(
      `INSERT INTO daily_summary (
        day_th, lang, event_type, device_class, utm_source, utm_medium, utm_campaign,
        events_cnt, total_ins_cnt, ai_used_cnt, ai_quota_blocked_cnt
      ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8, ?9, ?10)
      ON CONFLICT(day_th, lang, event_type, device_class, utm_source, utm_medium, utm_campaign)
      DO UPDATE SET
        events_cnt = events_cnt + 1,
        total_ins_cnt = total_ins_cnt + excluded.total_ins_cnt,
        ai_used_cnt = ai_used_cnt + excluded.ai_used_cnt,
        ai_quota_blocked_cnt = ai_quota_blocked_cnt + excluded.ai_quota_blocked_cnt`
    ).bind(
      dayTh, lang, eventType, deviceClass, utmSource, utmMedium, utmCampaign,
      insItems.length, aiUsed, isQuotaBlocked
    )
  );

  if (statements.length > 0) {
    await db.batch(statements);
  }

  return { ok: true, eventId };
}

export async function recordFunnelStep(db, payload, request, nowMs = Date.now()) {
  if (!db) return { ok: false, reason: 'db-unavailable' };
  const ua = request?.headers?.get('user-agent') || '';
  if (request && isLikelyBot(ua)) {
    return { ok: true, ignored: 'bot' };
  }

  const step = String(payload?.step || '');
  if (!ALLOWED_FUNNEL_STEPS.has(step)) {
    return { ok: false, reason: 'invalid-funnel-step' };
  }

  const lang = payload?.lang === 'en' ? 'en' : 'th';
  const deviceClass = classifyDevice(ua);
  const sessionId = String(payload?.session_id || '').replace(/[^a-zA-Z0-9\-_]/g, '').slice(0, 48);
  if (!sessionId) return { ok: false, reason: 'missing-session' };
  const metaCode = String(payload?.meta_code || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 32) || null;

  const { tsUtc, dayTh } = thaiDateParts(nowMs);

  // Check if this ephemeral session already recorded this step today (for unique_sessions count)
  const existing = await db.prepare(
    'SELECT 1 AS hit FROM funnel_events WHERE day_th = ?1 AND step = ?2 AND ephemeral_session = ?3 LIMIT 1'
  ).bind(dayTh, step, sessionId).first();
  const isNewSessionForStep = existing ? 0 : 1;

  await db.batch([
    db.prepare(
      'INSERT INTO funnel_events (ts_utc, day_th, ephemeral_session, step, lang, device_class, meta_code) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)'
    ).bind(tsUtc, dayTh, sessionId, step, lang, deviceClass, metaCode),
    db.prepare(
      `INSERT INTO daily_funnel_summary (day_th, step, lang, device_class, events_cnt, unique_sessions)
       VALUES (?1, ?2, ?3, ?4, 1, ?5)
       ON CONFLICT(day_th, step, lang, device_class)
       DO UPDATE SET
         events_cnt = events_cnt + 1,
         unique_sessions = unique_sessions + excluded.unique_sessions`
    ).bind(dayTh, step, lang, deviceClass, isNewSessionForStep)
  ]);

  return { ok: true };
}

export async function runDailyMaintenance(env, nowMs = Date.now()) {
  if (!env.DB) return;
  const { tsUtc } = thaiDateParts(nowMs);
  const funnelCutoff = tsUtc - 90 * 86400;
  const rawCutoff = tsUtc - 365 * 86400;

  // 1) Prune expired rate-limit keys and >90-day raw funnel events
  await env.DB.batch([
    env.DB.prepare('DELETE FROM ai_client_rate_limits WHERE expires_ts_utc < ?1').bind(tsUtc),
    env.DB.prepare('DELETE FROM funnel_events WHERE ts_utc < ?1').bind(funnelCutoff)
  ]);

  // 2) Archive >365-day usage_events to R2 (NDJSON) before pruning from D1
  if (env.DATASETS) {
    const oldRows = await env.DB.prepare(
      'SELECT * FROM usage_events WHERE ts_utc < ?1 ORDER BY id ASC LIMIT 2000'
    ).bind(rawCutoff).all();

    const rows = oldRows.results || [];
    if (rows.length > 0) {
      const archiveKey = `analytics-archive/usage-${new Date(nowMs).toISOString().slice(0, 10)}-${rows[0].id}.ndjson`;
      const ndjson = rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
      await env.DATASETS.put(archiveKey, ndjson, {
        httpMetadata: { contentType: 'application/x-ndjson; charset=utf-8' }
      });
      const maxId = rows[rows.length - 1].id;
      await env.DB.prepare('DELETE FROM usage_events WHERE id <= ?1 AND ts_utc < ?2').bind(maxId, rawCutoff).run();
    }
  }
}
