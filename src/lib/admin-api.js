// Admin API Router (Release 2.1 Admin & Database Manager + Release 2.2 Analytics Explorer & Report Builder)

import { loadRuntimeConfig } from './budget-guard.js';
import { verifyAdminRequest } from './admin-auth.js';
import { canonicalInsCode, thaiDateParts } from './ins-engine.js';
import {
  computeDatasetDiff,
  listVersionsInR2,
  normalizeAndValidateDraft,
  publishDraftFromR2,
  readDatasetByPath,
  readManifest,
  rollbackVersionInR2,
  saveDraftInR2
} from './admin-datasets.js';

export const DATA_LIMITATION_DISCLAIMER = 'ข้อจำกัดข้อมูล: สถิตินี้รวบรวมจากผู้ใช้งาน INS Check เท่านั้น ไม่สามารถใช้เป็นตัวแทนประชากรทั้งหมดหรือผลิตภัณฑ์อาหารทั้งหมดในตลาดได้โดยตรง';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

function daysAgoTh(days) {
  const ms = Date.now() - days * 86400 * 1000;
  return thaiDateParts(ms).dayTh;
}

function classifyFunctionalGroup(classesTh = [], classesEn = []) {
  const joinedTh = (classesTh || []).join(' ');
  const joinedEn = (classesEn || []).join(' ').toLowerCase();
  if (joinedTh.includes('วัตถุกันเสีย') || joinedEn.includes('preservative')) {
    return { id: 'preservative', label: 'วัตถุกันเสีย (Preservative)', color: '#f43f5e' };
  }
  if (joinedTh.includes('อิมัลซิไฟเออร์') || joinedTh.includes('ทำให้คงตัว') || joinedTh.includes('ข้นเหนียว') || joinedTh.includes('เกิดเจล') || joinedEn.includes('emulsifier') || joinedEn.includes('stabilizer') || joinedEn.includes('thickener')) {
    return { id: 'emulsifier', label: 'อิมัลซิไฟเออร์ & คงตัว', color: '#10b981' };
  }
  if (joinedTh.includes('สี') || joinedEn.includes('colour') || joinedEn.includes('color')) {
    return { id: 'color', label: 'สีผสมอาหาร (Color)', color: '#f59e0b' };
  }
  if (joinedTh.includes('ให้ความหวาน') || joinedEn.includes('sweetener')) {
    return { id: 'sweetener', label: 'สารให้ความหวาน (Sweetener)', color: '#8b5cf6' };
  }
  if (joinedTh.includes('ปรุงแต่งรส') || joinedEn.includes('flavour enhancer') || joinedEn.includes('flavor enhancer')) {
    return { id: 'flavour', label: 'วัตถุปรุงแต่งรสอาหาร', color: '#ec4899' };
  }
  if (joinedTh.includes('ควบคุมความเป็นกรด') || joinedTh.includes('ออกซิเดชัน') || joinedEn.includes('acidity') || joinedEn.includes('antioxidant')) {
    return { id: 'acidity', label: 'ควบคุมกรด & ต้านออกซิเดชัน', color: '#0ea5e9' };
  }
  if (joinedTh.includes('ช่วยให้ฟู') || joinedTh.includes('คุณภาพแป้ง') || joinedTh.includes('จับเป็นก้อน') || joinedEn.includes('raising') || joinedEn.includes('flour treatment') || joinedEn.includes('anticaking')) {
    return { id: 'bakery', label: 'สารฟู & ปรับคุณภาพแป้ง', color: '#6366f1' };
  }
  return { id: 'other', label: 'กลุ่มหน้าที่อื่นๆ', color: '#64748b' };
}

async function loadInsLookupMap(env, request) {
  const map = new Map();
  try {
    const manifest = await readManifest(env, request);
    const thPath = manifest?.datasets?.th?.data_path || 'th/v0.3.0-baseline/data.json';
    const data = await readDatasetByPath(env, request, thPath);
    for (const rec of data?.records || []) {
      const code = canonicalInsCode(rec.canonical_ins_code || rec.official?.ins);
      if (!code) continue;
      const off = rec.official || {};
      const classesTh = Array.isArray(off.functional_classes_th) ? off.functional_classes_th : [];
      const classesEn = Array.isArray(off.functional_classes_en) ? off.functional_classes_en : [];
      map.set(code, {
        code,
        name_th: off.name_th || off.name_primary || off.name_en || `INS ${code}`,
        name_en: off.name_en || '',
        classes_th: classesTh,
        group: classifyFunctionalGroup(classesTh, classesEn)
      });
    }
  } catch (err) {
    console.warn(JSON.stringify({ event: 'insights_lookup_warn', message: String(err?.message || err) }));
  }
  return map;
}

async function handleInsights(env, request, url) {
  const days = Math.min(365, Math.max(7, Number.parseInt(url.searchParams.get('days') || '30', 10) || 30));
  const toDay = thaiDateParts().dayTh;
  const fromDay = daysAgoTh(days - 1);
  const prevToDay = daysAgoTh(days);
  const prevFromDay = daysAgoTh(days * 2 - 1);

  const [lookup, curTotals, prevTotals, insByType, coocc, dailyTrend, deviceSplit] = await Promise.all([
    loadInsLookupMap(env, request),
    env.DB.prepare(
      "SELECT COALESCE(SUM(events_cnt),0) AS events, COALESCE(SUM(total_ins_cnt),0) AS ins_total, COALESCE(SUM(CASE WHEN event_type='manual_search' THEN events_cnt ELSE 0 END),0) AS manual_cnt, COALESCE(SUM(CASE WHEN event_type='label_ocr' THEN events_cnt ELSE 0 END),0) AS ocr_cnt, COALESCE(SUM(CASE WHEN event_type='label_ai' THEN events_cnt ELSE 0 END),0) AS ai_cnt, COALESCE(SUM(CASE WHEN event_type IN ('label_ocr','label_ai') THEN total_ins_cnt ELSE 0 END),0) AS scan_ins_total, COUNT(DISTINCT day_th) AS active_days FROM daily_summary WHERE day_th BETWEEN ?1 AND ?2"
    ).bind(fromDay, toDay).first(),
    env.DB.prepare(
      'SELECT COALESCE(SUM(events_cnt),0) AS events, COALESCE(SUM(total_ins_cnt),0) AS ins_total FROM daily_summary WHERE day_th BETWEEN ?1 AND ?2'
    ).bind(prevFromDay, prevToDay).first(),
    env.DB.prepare(
      "SELECT canonical_ins, SUM(cnt) AS total_cnt, SUM(CASE WHEN event_type='manual_search' THEN cnt ELSE 0 END) AS searched_cnt, SUM(CASE WHEN event_type IN ('label_ocr','label_ai') THEN cnt ELSE 0 END) AS detected_cnt FROM daily_ins_stats WHERE day_th BETWEEN ?1 AND ?2 GROUP BY canonical_ins ORDER BY total_cnt DESC LIMIT 120"
    ).bind(fromDay, toDay).all(),
    env.DB.prepare(
      'SELECT ins_a, ins_b, SUM(cnt) AS cnt FROM daily_ins_cooccurrence WHERE day_th BETWEEN ?1 AND ?2 GROUP BY ins_a, ins_b ORDER BY cnt DESC LIMIT 8'
    ).bind(fromDay, toDay).all(),
    env.DB.prepare(
      "SELECT day_th, SUM(events_cnt) AS events, SUM(total_ins_cnt) AS ins_total, SUM(CASE WHEN event_type='manual_search' THEN events_cnt ELSE 0 END) AS manual_cnt, SUM(CASE WHEN event_type IN ('label_ocr','label_ai') THEN events_cnt ELSE 0 END) AS scan_cnt FROM daily_summary WHERE day_th BETWEEN ?1 AND ?2 GROUP BY day_th ORDER BY day_th ASC"
    ).bind(fromDay, toDay).all(),
    env.DB.prepare(
      'SELECT device_class, SUM(events_cnt) AS cnt FROM daily_summary WHERE day_th BETWEEN ?1 AND ?2 GROUP BY device_class ORDER BY cnt DESC'
    ).bind(fromDay, toDay).all()
  ]);

  const enrichIns = (code) => {
    const clean = canonicalInsCode(code);
    return lookup.get(clean) || {
      code: clean || code,
      name_th: `INS ${code}`,
      name_en: '',
      classes_th: [],
      group: { id: 'other', label: 'กลุ่มหน้าที่อื่นๆ', color: '#64748b' }
    };
  };

  const rows = insByType.results || [];
  const totalMentions = rows.reduce((acc, r) => acc + (r.total_cnt || 0), 0);
  const totalSearchedMentions = rows.reduce((acc, r) => acc + (r.searched_cnt || 0), 0);
  const totalDetectedMentions = rows.reduce((acc, r) => acc + (r.detected_cnt || 0), 0);

  const enrichedAll = rows.map((r) => {
    const meta = enrichIns(r.canonical_ins);
    return {
      code: meta.code,
      name_th: meta.name_th,
      name_en: meta.name_en,
      group_id: meta.group.id,
      group_label: meta.group.label,
      group_color: meta.group.color,
      primary_class: meta.classes_th[0] || meta.group.label,
      total_cnt: r.total_cnt || 0,
      searched_cnt: r.searched_cnt || 0,
      detected_cnt: r.detected_cnt || 0,
      share_pct: totalMentions > 0 ? Math.round(((r.total_cnt || 0) / totalMentions) * 1000) / 10 : 0
    };
  });

  const topCombined = enrichedAll.slice(0, 10);
  const topSearched = [...enrichedAll]
    .filter((x) => x.searched_cnt > 0)
    .sort((a, b) => b.searched_cnt - a.searched_cnt)
    .slice(0, 10)
    .map((x) => ({
      ...x,
      share_pct: totalSearchedMentions > 0 ? Math.round((x.searched_cnt / totalSearchedMentions) * 1000) / 10 : 0
    }));
  const topDetected = [...enrichedAll]
    .filter((x) => x.detected_cnt > 0)
    .sort((a, b) => b.detected_cnt - a.detected_cnt)
    .slice(0, 10)
    .map((x) => ({
      ...x,
      share_pct: totalDetectedMentions > 0 ? Math.round((x.detected_cnt / totalDetectedMentions) * 1000) / 10 : 0
    }));

  // Aggregate by Thai FDA Functional Group
  const groupTotals = new Map();
  for (const item of enrichedAll) {
    const prev = groupTotals.get(item.group_id) || {
      id: item.group_id,
      label: item.group_label,
      color: item.group_color,
      cnt: 0,
      unique_ins: 0
    };
    prev.cnt += item.total_cnt;
    prev.unique_ins += 1;
    groupTotals.set(item.group_id, prev);
  }
  const categories = [...groupTotals.values()]
    .sort((a, b) => b.cnt - a.cnt)
    .map((c) => ({
      ...c,
      share_pct: totalMentions > 0 ? Math.round((c.cnt / totalMentions) * 1000) / 10 : 0
    }));

  const cooccurrence = (coocc.results || []).map((c) => {
    const a = enrichIns(c.ins_a);
    const b = enrichIns(c.ins_b);
    return {
      ins_a: a.code,
      name_a: a.name_th,
      ins_b: b.code,
      name_b: b.name_th,
      cnt: c.cnt || 0
    };
  });

  const scanCnt = (curTotals?.ocr_cnt || 0) + (curTotals?.ai_cnt || 0);
  const avgInsPerScan = scanCnt > 0
    ? Math.round(((curTotals?.scan_ins_total || 0) / scanCnt) * 10) / 10
    : ((curTotals?.events || 0) > 0 ? Math.round(((curTotals?.ins_total || 0) / curTotals.events) * 10) / 10 : 0);

  const curEvents = curTotals?.events || 0;
  const prevEvents = prevTotals?.events || 0;
  const growthPct = prevEvents > 0 ? Math.round(((curEvents - prevEvents) / prevEvents) * 1000) / 10 : null;

  return json({
    ok: true,
    is_sample: false,
    range: { from: fromDay, to: toDay, days },
    disclaimer: DATA_LIMITATION_DISCLAIMER,
    kpis: {
      total_checks: curEvents,
      growth_pct: growthPct,
      total_ins_checked: curTotals?.ins_total || 0,
      avg_ins_per_label: avgInsPerScan,
      manual_cnt: curTotals?.manual_cnt || 0,
      scan_cnt: scanCnt,
      ocr_cnt: curTotals?.ocr_cnt || 0,
      ai_cnt: curTotals?.ai_cnt || 0,
      active_days: curTotals?.active_days || 0,
      top_searched_ins: topSearched[0] || topCombined[0] || null,
      top_category: categories[0] || null
    },
    top_combined: topCombined,
    top_searched: topSearched,
    top_detected: topDetected,
    categories,
    cooccurrence,
    daily_trend: dailyTrend.results || [],
    devices: deviceSplit.results || []
  });
}

async function writeAuditLog(db, { actor, action, lang = null, version = null, detail = {} }) {
  if (!db) return;
  const { tsUtc } = thaiDateParts();
  await db.prepare(
    'INSERT INTO audit_logs (ts_utc, actor, action, dataset_lang, version, detail_json) VALUES (?1, ?2, ?3, ?4, ?5, ?6)'
  ).bind(tsUtc, actor, action, lang, version, JSON.stringify(detail)).run();
}

async function handleOverview(env, request) {
  const { dayUtc, dayTh, nextResetUtc } = thaiDateParts();
  const d7 = daysAgoTh(6);
  const d30 = daysAgoTh(29);

  const [config, manifest, budgetToday, budget7d, kpiToday, kpi7d, kpi30d, ocrStats, tableCounts] = await Promise.all([
    loadRuntimeConfig(env.DB),
    readManifest(env, request),
    env.DB.prepare('SELECT * FROM ai_budget_daily WHERE day_utc = ?1').bind(dayUtc).first(),
    env.DB.prepare(
      "SELECT COALESCE(SUM(actual_neurons),0) AS neurons_7d, COALESCE(SUM(calls_completed),0) AS ai_ok_7d, COALESCE(SUM(calls_failed),0) AS ai_fail_7d, COALESCE(SUM(quota_blocked_human),0) AS blocked_7d FROM ai_budget_daily WHERE day_utc >= date(?1, '-6 days')"
    ).bind(dayUtc).first(),
    env.DB.prepare('SELECT COALESCE(SUM(events_cnt),0) AS events, COALESCE(SUM(total_ins_cnt),0) AS ins_total, COALESCE(SUM(ai_used_cnt),0) AS ai_cnt, COALESCE(SUM(ai_quota_blocked_cnt),0) AS blocked_cnt FROM daily_summary WHERE day_th = ?1').bind(dayTh).first(),
    env.DB.prepare('SELECT COALESCE(SUM(events_cnt),0) AS events, COALESCE(SUM(total_ins_cnt),0) AS ins_total, COALESCE(SUM(ai_used_cnt),0) AS ai_cnt, COALESCE(SUM(ai_quota_blocked_cnt),0) AS blocked_cnt FROM daily_summary WHERE day_th >= ?1').bind(d7).first(),
    env.DB.prepare('SELECT COALESCE(SUM(events_cnt),0) AS events, COALESCE(SUM(total_ins_cnt),0) AS ins_total, COALESCE(SUM(ai_used_cnt),0) AS ai_cnt, COALESCE(SUM(ai_quota_blocked_cnt),0) AS blocked_cnt FROM daily_summary WHERE day_th >= ?1').bind(d30).first(),
    env.DB.prepare(
      "SELECT COALESCE(SUM(ocr_found_cnt),0) AS ocr_found, COALESCE(SUM(ocr_no_ins_cnt),0) AS ocr_no_ins, COALESCE(SUM(ocr_unreadable_cnt),0) AS ocr_unreadable, COALESCE(SUM(ai_used_cnt),0) AS ai_used, COALESCE(SUM(CASE WHEN event_type IN ('label_ocr','label_ai') THEN events_cnt ELSE 0 END),0) AS total_scans FROM hourly_summary WHERE day_th >= ?1"
    ).bind(d30).first(),
    env.DB.batch([
      env.DB.prepare('SELECT COUNT(*) AS cnt FROM usage_events'),
      env.DB.prepare('SELECT COUNT(*) AS cnt FROM event_ins_items'),
      env.DB.prepare('SELECT COUNT(*) AS cnt FROM funnel_events'),
      env.DB.prepare('SELECT COUNT(*) AS cnt FROM hourly_summary'),
      env.DB.prepare('SELECT COUNT(*) AS cnt FROM audit_logs')
    ])
  ]);

  const ocrTotal = (ocrStats?.ocr_found || 0) + (ocrStats?.ocr_no_ins || 0) + (ocrStats?.ocr_unreadable || 0);
  const ocrSuccessRate = ocrTotal > 0 ? Math.round(((ocrStats.ocr_found || 0) / ocrTotal) * 1000) / 10 : 0;
  const totalScans = ocrStats?.total_scans || 0;
  const aiFallbackRate = totalScans > 0 ? Math.round(((ocrStats.ai_used || 0) / totalScans) * 1000) / 10 : 0;

  const eventsRows = tableCounts[0]?.results?.[0]?.cnt || 0;
  const itemsRows = tableCounts[1]?.results?.[0]?.cnt || 0;
  const funnelRows = tableCounts[2]?.results?.[0]?.cnt || 0;
  const estDbMb = Math.round(((eventsRows * 280 + itemsRows * 170 + funnelRows * 165) / (1024 * 1024)) * 100) / 100;

  return json({
    ok: true,
    environment: env.ENVIRONMENT || 'production',
    day_th: dayTh,
    day_utc: dayUtc,
    next_reset_utc: nextResetUtc,
    disclaimer: DATA_LIMITATION_DISCLAIMER,
    kpis: {
      today: kpiToday,
      last_7d: kpi7d,
      last_30d: kpi30d,
      ocr_success_rate_30d: ocrSuccessRate,
      ai_fallback_rate_30d: aiFallbackRate,
      ocr_breakdown_30d: ocrStats
    },
    budget: {
      config,
      today: budgetToday || {
        day_utc: dayUtc,
        reserved_neurons: 0,
        actual_neurons: 0,
        calls_reserved: 0,
        calls_completed: 0,
        calls_failed: 0,
        quota_blocked_human: 0,
        first_blocked_ts_utc: null
      },
      last_7d: budget7d
    },
    datasets: manifest?.datasets || {},
    resources: {
      usage_events_rows: eventsRows,
      event_ins_items_rows: itemsRows,
      funnel_events_rows: funnelRows,
      hourly_summary_rows: tableCounts[3]?.results?.[0]?.cnt || 0,
      audit_logs_rows: tableCounts[4]?.results?.[0]?.cnt || 0,
      estimated_d1_mb: estDbMb,
      alert_threshold_mb: 2048
    }
  });
}

async function handleConfigUpdate(env, body, actor) {
  const allowed = new Map([
    ['ai_daily_neuron_cap', (v) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) && n >= 0 && n <= 10000 ? String(n) : null; }],
    ['ai_kill_switch', (v) => (v === true || v === 'true' ? 'true' : (v === false || v === 'false' ? 'false' : null))],
    ['ai_model_id', (v) => { const s = String(v || '').trim(); return /^@cf\/[a-zA-Z0-9._\-/]{3,80}$/.test(s) ? s : null; }],
    ['ai_est_neurons_per_req', (v) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) && n >= 1 && n <= 500 ? String(n) : null; }],
    ['ai_rate_limit_hourly', (v) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) && n >= 1 && n <= 100 ? String(n) : null; }],
    ['ai_rate_limit_daily', (v) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) && n >= 1 && n <= 500 ? String(n) : null; }]
  ]);

  const { tsUtc } = thaiDateParts();
  const updates = {};
  const statements = [];

  for (const [k, validator] of allowed.entries()) {
    if (body && Object.prototype.hasOwnProperty.call(body, k)) {
      const clean = validator(body[k]);
      if (clean === null) return json({ ok: false, error: `invalid-config-value:${k}` }, 400);
      updates[k] = clean;
      statements.push(
        env.DB.prepare(
          'INSERT INTO app_config (key, value, updated_ts_utc, updated_by) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_ts_utc = excluded.updated_ts_utc, updated_by = excluded.updated_by'
        ).bind(k, clean, tsUtc, actor)
      );
    }
  }

  if (statements.length === 0) return json({ ok: false, error: 'no-valid-fields' }, 400);
  await env.DB.batch(statements);
  await writeAuditLog(env.DB, {
    actor,
    action: Object.prototype.hasOwnProperty.call(updates, 'ai_kill_switch') ? 'kill_switch' : 'config_update',
    detail: updates
  });

  const config = await loadRuntimeConfig(env.DB);
  return json({ ok: true, config });
}

async function handleAnalytics(env, url) {
  const days = Math.min(365, Math.max(1, Number.parseInt(url.searchParams.get('days') || '30', 10) || 30));
  const fromDay = url.searchParams.get('from') || daysAgoTh(days - 1);
  const toDay = url.searchParams.get('to') || thaiDateParts().dayTh;

  const [topDetected, topSearched, cooccurrence, dailyTrend, heatmap, traffic, funnel, notFound] = await Promise.all([
    env.DB.prepare(
      "SELECT canonical_ins, SUM(cnt) AS cnt FROM daily_ins_stats WHERE day_th BETWEEN ?1 AND ?2 AND event_type IN ('label_ocr','label_ai') GROUP BY canonical_ins ORDER BY cnt DESC LIMIT 20"
    ).bind(fromDay, toDay).all(),
    env.DB.prepare(
      "SELECT canonical_ins, SUM(cnt) AS cnt FROM daily_ins_stats WHERE day_th BETWEEN ?1 AND ?2 AND event_type = 'manual_search' GROUP BY canonical_ins ORDER BY cnt DESC LIMIT 20"
    ).bind(fromDay, toDay).all(),
    env.DB.prepare(
      'SELECT ins_a, ins_b, SUM(cnt) AS cnt FROM daily_ins_cooccurrence WHERE day_th BETWEEN ?1 AND ?2 GROUP BY ins_a, ins_b ORDER BY cnt DESC LIMIT 20'
    ).bind(fromDay, toDay).all(),
    env.DB.prepare(
      "SELECT day_th, SUM(events_cnt) AS events, SUM(CASE WHEN event_type='manual_search' THEN events_cnt ELSE 0 END) AS manual_cnt, SUM(CASE WHEN event_type='label_ocr' THEN events_cnt ELSE 0 END) AS ocr_cnt, SUM(CASE WHEN event_type='label_ai' THEN events_cnt ELSE 0 END) AS ai_cnt, SUM(ai_quota_blocked_cnt) AS blocked_cnt FROM daily_summary WHERE day_th BETWEEN ?1 AND ?2 GROUP BY day_th ORDER BY day_th ASC"
    ).bind(fromDay, toDay).all(),
    env.DB.prepare(
      'SELECT dow_th, hour_th, SUM(events_cnt) AS cnt FROM hourly_summary WHERE day_th BETWEEN ?1 AND ?2 GROUP BY dow_th, hour_th'
    ).bind(fromDay, toDay).all(),
    env.DB.prepare(
      "SELECT COALESCE(NULLIF(utm_source,''), '(direct)') AS source, COALESCE(NULLIF(utm_campaign,''), '(none)') AS campaign, device_class, SUM(events_cnt) AS events, SUM(total_ins_cnt) AS ins_total FROM daily_summary WHERE day_th BETWEEN ?1 AND ?2 GROUP BY source, campaign, device_class ORDER BY events DESC LIMIT 30"
    ).bind(fromDay, toDay).all(),
    env.DB.prepare(
      'SELECT step, SUM(events_cnt) AS events_cnt, SUM(unique_sessions) AS unique_sessions FROM daily_funnel_summary WHERE day_th BETWEEN ?1 AND ?2 GROUP BY step'
    ).bind(fromDay, toDay).all(),
    env.DB.prepare(
      'SELECT term_sanitized, lang, SUM(cnt) AS cnt FROM not_found_terms WHERE day_th BETWEEN ?1 AND ?2 GROUP BY term_sanitized, lang ORDER BY cnt DESC LIMIT 20'
    ).bind(fromDay, toDay).all()
  ]);

  return json({
    ok: true,
    range: { from: fromDay, to: toDay },
    disclaimer: DATA_LIMITATION_DISCLAIMER,
    top_detected: topDetected.results || [],
    top_searched: topSearched.results || [],
    cooccurrence: cooccurrence.results || [],
    daily_trend: dailyTrend.results || [],
    heatmap: heatmap.results || [],
    traffic: traffic.results || [],
    funnel: funnel.results || [],
    not_found: notFound.results || []
  });
}

async function queryReportPeriod(db, { from, to, lang, eventType, deviceClass, utmSource, utmCampaign, insCodes }) {
  const where = ['e.day_th BETWEEN ?1 AND ?2'];
  const binds = [from, to];
  let idx = 3;

  if (lang && lang !== 'all') { where.push(`e.lang = ?${idx++}`); binds.push(lang); }
  if (eventType && eventType !== 'all') { where.push(`e.event_type = ?${idx++}`); binds.push(eventType); }
  if (deviceClass && deviceClass !== 'all') { where.push(`e.device_class = ?${idx++}`); binds.push(deviceClass); }
  if (utmSource) { where.push(`COALESCE(e.utm_source,'') = ?${idx++}`); binds.push(utmSource); }
  if (utmCampaign) { where.push(`COALESCE(e.utm_campaign,'') = ?${idx++}`); binds.push(utmCampaign); }

  if (insCodes.length > 0) {
    const placeholders = insCodes.map(() => `?${idx++}`).join(',');
    where.push(`EXISTS (SELECT 1 FROM event_ins_items i WHERE i.event_id = e.id AND i.canonical_ins IN (${placeholders}))`);
    binds.push(...insCodes);
  }

  const whereSql = where.join(' AND ');

  const [totals, series, topIns, byMethod, byDevice] = await Promise.all([
    db.prepare(
      `SELECT COUNT(*) AS events, COALESCE(SUM(e.ins_count),0) AS ins_total, COALESCE(SUM(e.ai_used),0) AS ai_used, SUM(CASE WHEN e.event_type='ai_quota_blocked' THEN 1 ELSE 0 END) AS blocked FROM usage_events e WHERE ${whereSql}`
    ).bind(...binds).first(),
    db.prepare(
      `SELECT e.day_th, COUNT(*) AS events, COALESCE(SUM(e.ins_count),0) AS ins_total, COALESCE(SUM(e.ai_used),0) AS ai_used FROM usage_events e WHERE ${whereSql} GROUP BY e.day_th ORDER BY e.day_th ASC`
    ).bind(...binds).all(),
    db.prepare(
      `SELECT i.canonical_ins, COUNT(*) AS cnt FROM event_ins_items i JOIN usage_events e ON e.id = i.event_id WHERE ${whereSql} AND i.is_found = 1 GROUP BY i.canonical_ins ORDER BY cnt DESC LIMIT 25`
    ).bind(...binds).all(),
    db.prepare(
      `SELECT e.event_type, COUNT(*) AS cnt FROM usage_events e WHERE ${whereSql} GROUP BY e.event_type ORDER BY cnt DESC`
    ).bind(...binds).all(),
    db.prepare(
      `SELECT e.device_class, COUNT(*) AS cnt FROM usage_events e WHERE ${whereSql} GROUP BY e.device_class ORDER BY cnt DESC`
    ).bind(...binds).all()
  ]);

  return {
    range: { from, to },
    totals: totals || { events: 0, ins_total: 0, ai_used: 0, blocked: 0 },
    series: series.results || [],
    top_ins: topIns.results || [],
    by_method: byMethod.results || [],
    by_device: byDevice.results || []
  };
}

async function handleReportRun(env, body) {
  const from = String(body?.from || daysAgoTh(29)).slice(0, 10);
  const to = String(body?.to || thaiDateParts().dayTh).slice(0, 10);
  const compareFrom = body?.compare_from ? String(body.compare_from).slice(0, 10) : null;
  const compareTo = body?.compare_to ? String(body.compare_to).slice(0, 10) : null;

  const insCodes = String(body?.ins_codes || '')
    .split(/[,\s;]+/)
    .map((x) => canonicalInsCode(x))
    .filter((x) => /^\d{2,4}/.test(x))
    .slice(0, 20);

  const filters = {
    lang: body?.lang || 'all',
    eventType: body?.event_type || 'all',
    deviceClass: body?.device_class || 'all',
    utmSource: String(body?.utm_source || '').trim(),
    utmCampaign: String(body?.utm_campaign || '').trim(),
    insCodes
  };

  const primary = await queryReportPeriod(env.DB, { from, to, ...filters });
  let comparison = null;
  if (compareFrom && compareTo) {
    comparison = await queryReportPeriod(env.DB, { from: compareFrom, to: compareTo, ...filters });
  }

  return json({
    ok: true,
    generated_at: new Date().toISOString(),
    disclaimer: DATA_LIMITATION_DISCLAIMER,
    filters,
    primary,
    comparison
  });
}

export async function handleAdminApi(request, env, subPath) {
  const auth = await verifyAdminRequest(request, env);
  if (!auth.ok) {
    return json({ ok: false, error: auth.error }, auth.status || 401);
  }
  const actor = auth.email;
  const url = new URL(request.url);

  if (!env.DB) return json({ ok: false, error: 'db-binding-missing' }, 503);

  try {
    // 0. Executive INS Insights (Presentation Home)
    if (subPath === '/insights' && request.method === 'GET') {
      return handleInsights(env, request, url);
    }

    // 1. Overview & Runtime Config
    if (subPath === '/overview' && request.method === 'GET') {
      return handleOverview(env, request);
    }
    if (subPath === '/config' && request.method === 'POST') {
      const body = await request.json();
      return handleConfigUpdate(env, body, actor);
    }

    // 2. Analytics Explorer
    if (subPath === '/analytics' && request.method === 'GET') {
      return handleAnalytics(env, url);
    }

    // 3. Database Manager (TH & EN Independent Datasets)
    if (subPath === '/datasets/versions' && request.method === 'GET') {
      const [manifest, th, en] = await Promise.all([
        readManifest(env, request),
        listVersionsInR2(env, 'th'),
        listVersionsInR2(env, 'en')
      ]);
      return json({ ok: true, manifest, th, en });
    }

    if (subPath === '/datasets/draft' && request.method === 'POST') {
      const body = await request.json();
      const lang = body?.lang === 'en' ? 'en' : 'th';
      const manifest = await readManifest(env, request);
      const activePath = manifest?.datasets?.[lang]?.data_path;
      const currentData = activePath ? await readDatasetByPath(env, request, activePath) : null;
      const currentRecords = currentData?.records || [];

      const validated = normalizeAndValidateDraft(body?.draft, lang, currentRecords);
      if (!validated.ok) {
        return json({ ok: false, error: 'validation-failed', errors: validated.errors, totalErrors: validated.totalErrors }, 400);
      }

      const diff = computeDatasetDiff(currentRecords, validated.dataset.records);
      const saved = await saveDraftInR2(env, lang, validated.dataset, diff, actor, body?.source_note || '');
      await writeAuditLog(env.DB, {
        actor,
        action: 'draft_upload',
        lang,
        version: validated.dataset.dataset_version,
        detail: { draft_id: saved.draftId, summary: diff.summary }
      });

      return json({
        ok: true,
        draft_id: saved.draftId,
        suggested_version: validated.dataset.dataset_version,
        diff
      });
    }

    if (subPath === '/datasets/publish' && request.method === 'POST') {
      const body = await request.json();
      if (body?.confirm !== 'PUBLISH') {
        return json({ ok: false, error: 'explicit-human-approval-required', hint: 'Send confirm: "PUBLISH"' }, 400);
      }
      const lang = body?.lang === 'en' ? 'en' : 'th';
      const result = await publishDraftFromR2(env, request, {
        lang,
        draftId: body?.draft_id,
        versionLabel: body?.version_label,
        actor
      });
      await writeAuditLog(env.DB, {
        actor,
        action: 'dataset_publish',
        lang,
        version: result.meta.dataset_version,
        detail: { record_count: result.meta.record_count, sha256: result.meta.sha256, diff: result.meta.diff_summary }
      });
      return json({ ok: true, ...result });
    }

    if (subPath === '/datasets/rollback' && request.method === 'POST') {
      const body = await request.json();
      if (body?.confirm !== 'ROLLBACK') {
        return json({ ok: false, error: 'explicit-confirmation-required' }, 400);
      }
      const lang = body?.lang === 'en' ? 'en' : 'th';
      const result = await rollbackVersionInR2(env, request, {
        lang,
        targetVersion: body?.target_version,
        actor
      });
      await writeAuditLog(env.DB, {
        actor,
        action: 'dataset_rollback',
        lang,
        version: body?.target_version,
        detail: { sha256: result.meta.sha256 }
      });
      return json({ ok: true, ...result });
    }

    if (subPath === '/audit' && request.method === 'GET') {
      const rows = await env.DB.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100').all();
      return json({ ok: true, logs: rows.results || [] });
    }

    // 4. Flexible Report Builder & Presets
    if (subPath === '/reports/run' && request.method === 'POST') {
      const body = await request.json();
      return handleReportRun(env, body);
    }

    if (subPath === '/reports/presets' && request.method === 'GET') {
      const rows = await env.DB.prepare('SELECT * FROM report_presets ORDER BY updated_ts_utc DESC').all();
      return json({ ok: true, presets: rows.results || [] });
    }

    if (subPath === '/reports/presets' && request.method === 'POST') {
      const body = await request.json();
      const name = String(body?.name || '').trim().slice(0, 80);
      if (!name || !body?.config) return json({ ok: false, error: 'invalid-preset' }, 400);
      const id = String(body?.id || crypto.randomUUID()).slice(0, 48);
      const { tsUtc } = thaiDateParts();
      await env.DB.prepare(
        'INSERT INTO report_presets (id, name, config_json, created_ts_utc, updated_ts_utc) VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT(id) DO UPDATE SET name = excluded.name, config_json = excluded.config_json, updated_ts_utc = excluded.updated_ts_utc'
      ).bind(id, name, JSON.stringify(body.config), tsUtc).run();
      return json({ ok: true, id, name });
    }

    if (subPath.startsWith('/reports/presets/') && request.method === 'DELETE') {
      const id = decodeURIComponent(subPath.slice('/reports/presets/'.length));
      await env.DB.prepare('DELETE FROM report_presets WHERE id = ?1').bind(id).run();
      return json({ ok: true, deleted: id });
    }

    return json({ ok: false, error: 'admin-endpoint-not-found' }, 404);
  } catch (err) {
    console.error(JSON.stringify({ event: 'admin_api_error', path: subPath, message: String(err?.message || err) }));
    return json({ ok: false, error: String(err?.message || 'admin-internal-error') }, 500);
  }
}
