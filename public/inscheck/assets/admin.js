// INS Check 2.0 Admin Dashboard Client (Overview, Analytics, Database Manager, Report Builder)

const API = '/inscheck/api/admin';

const state = {
  overview: null,
  analyticsDays: 30,
  currentDraft: null,
  lastReport: null
};

const esc = (v = '') => String(v)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;');

const fmt = (n) => Number(n || 0).toLocaleString('th-TH');

function toast(msg, isError = false) {
  const el = document.getElementById('adm-toast');
  el.textContent = msg;
  el.className = `adm-toast ${isError ? 'error' : ''}`;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 4500);
}

async function apiFetch(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: { 'content-type': 'application/json', ...(opts.headers || {}) },
    ...opts
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || !data.ok) {
    throw new Error(data.errors ? data.errors.join(' | ') : (data.error || `HTTP ${res.status}`));
  }
  return data;
}

// --- TAB 1: OVERVIEW & BUDGET GUARD ---
async function loadOverview() {
  try {
    const d = await apiFetch('/overview');
    state.overview = d;

    document.getElementById('kpi-today').textContent = fmt(d.kpis.today?.events);
    document.getElementById('kpi-today-sub').textContent = `INS ที่เช็ก: ${fmt(d.kpis.today?.ins_total)} • ${d.day_th}`;
    document.getElementById('kpi-7d').textContent = fmt(d.kpis.last_7d?.events);
    document.getElementById('kpi-7d-sub').textContent = `INS รวม: ${fmt(d.kpis.last_7d?.ins_total)}`;
    document.getElementById('kpi-30d').textContent = fmt(d.kpis.last_30d?.events);
    document.getElementById('kpi-30d-sub').textContent = `INS รวม: ${fmt(d.kpis.last_30d?.ins_total)}`;
    document.getElementById('kpi-ocr').textContent = `${d.kpis.ocr_success_rate_30d}%`;
    document.getElementById('kpi-ocr-sub').textContent = `พบเลข ${fmt(d.kpis.ocr_breakdown_30d?.ocr_found)} / ไม่พบเลข ${fmt(d.kpis.ocr_breakdown_30d?.ocr_no_ins)}`;
    document.getElementById('kpi-ai-rate').textContent = `${d.kpis.ai_fallback_rate_30d}%`;
    document.getElementById('kpi-ai-sub').textContent = `AI 7 วัน: ${fmt(d.budget.last_7d?.ai_ok_7d)} ครั้ง (${fmt(d.budget.last_7d?.neurons_7d)} Neurons)`;

    const blockedToday = d.budget.today?.quota_blocked_human || 0;
    const blocked7d = d.budget.last_7d?.blocked_7d || 0;
    document.getElementById('kpi-blocked').textContent = `${fmt(blockedToday)} วันนี้`;
    document.getElementById('kpi-blocked-sub').textContent = `7 วัน: ${fmt(blocked7d)} ครั้ง (ผ่าน Turnstile แล้ว)`;

    // Budget Meter & Config
    const cfg = d.budget.config;
    const used = d.budget.today?.actual_neurons || 0;
    const cap = cfg.ai_daily_neuron_cap || 0;
    const pct = cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 100;

    document.getElementById('budget-used').textContent = fmt(used);
    document.getElementById('budget-cap').textContent = fmt(cap);
    document.getElementById('budget-pct').textContent = `(${pct}%)`;
    const bar = document.getElementById('budget-bar');
    bar.style.width = `${pct}%`;
    bar.className = `meter-fill ${pct >= 90 ? 'danger' : (pct >= 75 ? 'warn' : '')}`;

    const pill = document.getElementById('budget-status-pill');
    const killBtn = document.getElementById('btn-kill-switch');
    if (cfg.ai_kill_switch) {
      pill.textContent = '⛔ KILL SWITCH ON';
      pill.className = 'pill danger';
      killBtn.textContent = '✅ เปิด AI กลับมาทำงาน';
      killBtn.classList.add('active');
    } else if (pct >= 95) {
      pill.textContent = 'โควต้าวันนี้เต็ม';
      pill.className = 'pill warn';
      killBtn.textContent = '⛔ Emergency Kill Switch';
      killBtn.classList.remove('active');
    } else {
      pill.textContent = '✓ ทำงานปกติ';
      pill.className = 'pill';
      killBtn.textContent = '⛔ Emergency Kill Switch';
      killBtn.classList.remove('active');
    }

    document.getElementById('cfg-cap').value = cfg.ai_daily_neuron_cap;
    document.getElementById('cfg-model').value = cfg.ai_model_id;
    document.getElementById('cfg-est').value = cfg.ai_est_neurons_per_req;
    document.getElementById('cfg-rl-h').value = cfg.ai_rate_limit_hourly;
    document.getElementById('cfg-rl-d').value = cfg.ai_rate_limit_daily;

    // Datasets & Resources
    const dsEl = document.getElementById('overview-datasets');
    dsEl.innerHTML = ['th', 'en'].map((lang) => {
      const info = d.datasets?.[lang];
      if (!info) return `<div class="status-item"><strong>${lang.toUpperCase()}</strong><span>ยังไม่มีข้อมูล</span></div>`;
      return `<div class="status-item">
        <div><strong>${lang === 'th' ? '🇹🇭 Thai Dataset' : '🇬🇧 English Dataset'}</strong><br><small class="muted">${esc(info.source_database_version || '')} • อนุมัติโดย ${esc(info.approved_by || '-')}</small></div>
        <div style="text-align:right"><code>${esc(info.active_version)}</code><br><small>${fmt(info.record_count)} รายการ</small></div>
      </div>`;
    }).join('');

    const r = d.resources;
    const sizeWarn = r.estimated_d1_mb >= r.alert_threshold_mb ? '⚠️ ใกล้เพดานแจ้งเตือน' : '✓ ปลอดภัย';
    document.getElementById('overview-resources').innerHTML = `
      <div class="status-item"><span>ขนาด D1 โดยประมาณ</span><strong>${r.estimated_d1_mb} MB / ${r.alert_threshold_mb} MB (${sizeWarn})</strong></div>
      <div class="status-item"><span>usage_events / event_ins_items</span><strong>${fmt(r.usage_events_rows)} / ${fmt(r.event_ins_items_rows)} แถว</strong></div>
      <div class="status-item"><span>funnel_events / hourly_summary</span><strong>${fmt(r.funnel_events_rows)} / ${fmt(r.hourly_summary_rows)} แถว</strong></div>
      <div class="status-item"><span>audit_logs</span><strong>${fmt(r.audit_logs_rows)} รายการ</strong></div>
    `;
  } catch (err) {
    toast(`โหลด Overview ไม่สำเร็จ: ${err.message}`, true);
  }
}

// --- TAB 2: ANALYTICS EXPLORER ---
function renderSimpleTable(elId, cols, rows) {
  const el = document.getElementById(elId);
  if (!rows || !rows.length) {
    el.innerHTML = '<p class="muted small">ยังไม่มีข้อมูลในช่วงเวลานี้</p>';
    return;
  }
  el.innerHTML = `
    <table class="data-table">
      <thead><tr>${cols.map((c) => `<th class="${c.num ? 'num' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>
        ${rows.map((r) => `<tr>${cols.map((c) => `<td class="${c.num ? 'num' : ''}">${c.render ? c.render(r) : esc(r[c.key] ?? '')}</td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>`;
}

function renderTrendChart(rows) {
  const el = document.getElementById('trend-chart');
  if (!rows || !rows.length) {
    el.innerHTML = '<p class="muted small">ยังไม่มีข้อมูลแนวโน้มในช่วงเวลานี้</p>';
    return;
  }
  const w = Math.max(520, rows.length * 28);
  const h = 180;
  const pad = { l: 36, r: 16, t: 16, b: 34 };
  const maxVal = Math.max(1, ...rows.map((r) => r.events || 0));
  const barW = Math.max(8, Math.floor((w - pad.l - pad.r) / rows.length) - 6);

  const bars = rows.map((r, i) => {
    const x = pad.l + i * ((w - pad.l - pad.r) / rows.length) + 3;
    const bh = Math.round(((r.events || 0) / maxVal) * (h - pad.t - pad.b));
    const y = h - pad.b - bh;
    const label = String(r.day_th || '').slice(5);
    return `
      <g>
        <rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="4" fill="#22e556" stroke="#111318" stroke-width="1">
          <title>${esc(r.day_th)}: รวม ${r.events} (Manual ${r.manual_cnt}, OCR ${r.ocr_cnt}, AI ${r.ai_cnt})</title>
        </rect>
        ${(i % Math.ceil(rows.length / 10) === 0 || i === rows.length - 1) ? `<text x="${x + barW / 2}" y="${h - 12}" text-anchor="middle" font-size="10" fill="#5c6473">${esc(label)}</text>` : ''}
      </g>`;
  }).join('');

  el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}">
    <line x1="${pad.l}" y1="${h - pad.b}" x2="${w - pad.r}" y2="${h - pad.b}" stroke="#e4e7ee"/>
    <text x="${pad.l - 6}" y="${pad.t + 8}" text-anchor="end" font-size="10" fill="#5c6473">${maxVal}</text>
    <text x="${pad.l - 6}" y="${h - pad.b}" text-anchor="end" font-size="10" fill="#5c6473">0</text>
    ${bars}
  </svg>`;
}

function renderHeatmap(rows) {
  const el = document.getElementById('heatmap-grid');
  const dayNames = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  let max = 1;
  for (const r of rows || []) {
    if (r.dow_th >= 0 && r.dow_th < 7 && r.hour_th >= 0 && r.hour_th < 24) {
      grid[r.dow_th][r.hour_th] = r.cnt;
      if (r.cnt > max) max = r.cnt;
    }
  }
  const head = `<tr><th>วัน\\ชม.</th>${Array.from({ length: 24 }, (_, h) => `<th>${String(h).padStart(2, '0')}</th>`).join('')}</tr>`;
  const body = grid.map((row, dow) => {
    const cells = row.map((v) => {
      const alpha = v === 0 ? 0.05 : (0.18 + 0.82 * (v / max));
      const bg = v === 0 ? '#f3f4f6' : `rgba(34, 229, 86, ${alpha.toFixed(2)})`;
      return `<td class="hm-cell" style="background:${bg}" title="${dayNames[dow]}: ${v} ครั้ง">${v || ''}</td>`;
    }).join('');
    return `<tr><th>${dayNames[dow]}</th>${cells}</tr>`;
  }).join('');
  el.innerHTML = `<table class="hm-table"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

async function loadAnalytics(days = state.analyticsDays) {
  state.analyticsDays = days;
  try {
    const d = await apiFetch(`/analytics?days=${days}`);
    document.getElementById('analytics-disclaimer').textContent = d.disclaimer;
    renderTrendChart(d.daily_trend);
    renderSimpleTable('tbl-top-detected', [
      { label: 'INS', render: (r) => `<code>INS ${esc(r.canonical_ins)}</code>` },
      { label: 'ครั้งที่พบ', key: 'cnt', num: true }
    ], d.top_detected);
    renderSimpleTable('tbl-top-searched', [
      { label: 'INS', render: (r) => `<code>INS ${esc(r.canonical_ins)}</code>` },
      { label: 'ครั้งที่ค้น', key: 'cnt', num: true }
    ], d.top_searched);
    renderSimpleTable('tbl-cooccurrence', [
      { label: 'คู่สารที่พบร่วมกัน', render: (r) => `<code>INS ${esc(r.ins_a)}</code> + <code>INS ${esc(r.ins_b)}</code>` },
      { label: 'จำนวนฉลาก', key: 'cnt', num: true }
    ], d.cooccurrence);

    const stepOrder = ['app_loaded', 'scan_started', 'ocr_done', 'ai_requested', 'ai_quota_blocked', 'review_confirmed', 'result_viewed'];
    const fMap = new Map((d.funnel || []).map((f) => [f.step, f]));
    const orderedFunnel = stepOrder.filter((s) => fMap.has(s)).map((s) => fMap.get(s));
    renderSimpleTable('tbl-funnel', [
      { label: 'ขั้น Funnel', key: 'step' },
      { label: 'Sessions', key: 'unique_sessions', num: true },
      { label: 'Events', key: 'events_cnt', num: true }
    ], orderedFunnel);

    renderHeatmap(d.heatmap);
    renderSimpleTable('tbl-traffic', [
      { label: 'Source', key: 'source' },
      { label: 'Campaign', key: 'campaign' },
      { label: 'อุปกรณ์', key: 'device_class' },
      { label: 'Events', key: 'events', num: true }
    ], d.traffic);
    renderSimpleTable('tbl-not-found', [
      { label: 'คำค้น (กรอง PII)', key: 'term_sanitized' },
      { label: 'ภาษา', key: 'lang' },
      { label: 'ครั้ง', key: 'cnt', num: true }
    ], d.not_found);
  } catch (err) {
    toast(`โหลด Analytics ไม่สำเร็จ: ${err.message}`, true);
  }
}

// --- TAB 3: DATABASE MANAGER ---
function renderVersionsTable(elId, lang, activeVer, versions) {
  const el = document.getElementById(elId);
  if (!versions || !versions.length) {
    el.innerHTML = '<p class="muted small">ยังไม่มีประวัติเวอร์ชันใน R2</p>';
    return;
  }
  el.innerHTML = `
    <table class="data-table">
      <thead><tr><th>Version</th><th>รายการ</th><th>แหล่งข้อมูล</th><th>อนุมัติโดย</th><th></th></tr></thead>
      <tbody>
        ${versions.map((v) => {
          const isActive = v.dataset_version === activeVer;
          return `<tr>
            <td><code>${esc(v.dataset_version)}</code> ${isActive ? '<span class="pill">ACTIVE</span>' : ''}</td>
            <td class="num">${fmt(v.record_count)}</td>
            <td>${esc(v.source_database_version || '')}</td>
            <td><small>${esc(v.approved_by || '-')}</small></td>
            <td class="num">${isActive ? '' : `<button type="button" class="btn-sm btn-rollback" data-lang="${lang}" data-ver="${esc(v.dataset_version)}">↩ Rollback</button>`}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

async function loadDatabaseManager() {
  try {
    const [ds, aud] = await Promise.all([
      apiFetch('/datasets/versions'),
      apiFetch('/audit')
    ]);
    renderVersionsTable('versions-th', 'th', ds.manifest?.datasets?.th?.active_version, ds.th?.versions);
    renderVersionsTable('versions-en', 'en', ds.manifest?.datasets?.en?.active_version, ds.en?.versions);
    renderSimpleTable('tbl-audit', [
      { label: 'เวลา (TH)', render: (r) => new Date(r.ts_utc * 1000).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }) },
      { label: 'ผู้ทำรายการ', key: 'actor' },
      { label: 'Action', render: (r) => `<code>${esc(r.action)}</code>` },
      { label: 'Dataset', render: (r) => r.dataset_lang ? `${esc(r.dataset_lang)} / ${esc(r.version || '')}` : '-' },
      { label: 'รายละเอียด', render: (r) => `<small>${esc(String(r.detail_json || '').slice(0, 120))}</small>` }
    ], aud.logs);
  } catch (err) {
    toast(`โหลด Database Manager ไม่สำเร็จ: ${err.message}`, true);
  }
}

function renderDiffPanel(lang, draftId, suggestedVersion, diff) {
  state.currentDraft = { lang, draftId };
  const panel = document.getElementById('diff-panel');
  document.getElementById('diff-draft-id').textContent = `${lang.toUpperCase()} • ${draftId}`;
  const s = diff.summary;
  document.getElementById('diff-summary').innerHTML = `
    <span class="diff-badge">เดิม ${fmt(s.beforeCount)} → ใหม่ ${fmt(s.afterCount)}</span>
    <span class="diff-badge add">+ เพิ่ม ${fmt(s.added)}</span>
    <span class="diff-badge mod">~ แก้ไข ${fmt(s.modified)}</span>
    <span class="diff-badge rem">- ลบ ${fmt(s.removed)}</span>
    <span class="diff-badge">คงเดิม ${fmt(s.unchanged)}</span>
  `;

  const lines = [];
  for (const a of diff.added || []) {
    lines.push(`<div><strong style="color:#166534">+ ADDED INS ${esc(a.code)}</strong>: ${esc(a.name_th || '')} / ${esc(a.name_en || '')}</div>`);
  }
  for (const m of diff.modified || []) {
    const ch = (m.changes || []).map((c) => `${c.field}: ${JSON.stringify(c.before)} → ${JSON.stringify(c.after)}`).join('; ');
    lines.push(`<div><strong style="color:#92400e">~ MODIFIED INS ${esc(m.code)}</strong>: ${esc(ch)}</div>`);
  }
  for (const r of diff.removed || []) {
    lines.push(`<div><strong style="color:#991b1b">- REMOVED INS ${esc(r.code)}</strong>: ${esc(r.name_th || '')} / ${esc(r.name_en || '')}</div>`);
  }
  document.getElementById('diff-details').innerHTML = lines.length ? lines.join('') : '<p class="muted">ไม่พบความเปลี่ยนแปลงของฟิลด์ official (รายการเหมือนเดิมทั้งหมด)</p>';
  document.getElementById('pub-version').value = suggestedVersion || '';
  document.getElementById('pub-confirm').value = '';
  panel.hidden = false;
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// --- TAB 4: REPORT BUILDER ---
function getReportFormPayload() {
  return {
    from: document.getElementById('rep-from').value,
    to: document.getElementById('rep-to').value,
    compare_from: document.getElementById('rep-cmp-from').value || null,
    compare_to: document.getElementById('rep-cmp-to').value || null,
    lang: document.getElementById('rep-lang').value,
    event_type: document.getElementById('rep-method').value,
    device_class: document.getElementById('rep-device').value,
    ins_codes: document.getElementById('rep-ins').value.trim(),
    utm_source: document.getElementById('rep-utm-src').value.trim(),
    utm_campaign: document.getElementById('rep-utm-cmp').value.trim()
  };
}

function deltaBadge(cur, prev) {
  if (prev === undefined || prev === null) return '';
  if (prev === 0) return cur > 0 ? ' (+100%)' : ' (0%)';
  const pct = Math.round(((cur - prev) / prev) * 100);
  return ` (${pct >= 0 ? '+' : ''}${pct}%)`;
}

function renderReportResult(data) {
  state.lastReport = data;
  document.getElementById('btn-export-csv').disabled = false;
  document.getElementById('btn-export-json').disabled = false;

  const p = data.primary;
  const c = data.comparison;
  const out = document.getElementById('report-output');

  out.innerHTML = `
    <div class="disclaimer-box">${esc(data.disclaimer)}</div>
    <div class="kpi-grid">
      <div class="kpi-card"><span class="kpi-label">Events รวม</span><strong>${fmt(p.totals.events)}</strong><small>${c ? `เทียบช่วงก่อน: ${fmt(c.totals.events)}${deltaBadge(p.totals.events, c.totals.events)}` : `${p.range.from} → ${p.range.to}`}</small></div>
      <div class="kpi-card"><span class="kpi-label">จำนวน INS รวม</span><strong>${fmt(p.totals.ins_total)}</strong><small>${c ? `เทียบช่วงก่อน: ${fmt(c.totals.ins_total)}${deltaBadge(p.totals.ins_total, c.totals.ins_total)}` : ''}</small></div>
      <div class="kpi-card"><span class="kpi-label">ใช้ AI Fallback</span><strong>${fmt(p.totals.ai_used)}</strong><small>ติดโควต้าเต็ม: ${fmt(p.totals.blocked)}</small></div>
    </div>
    <h4>Top INS ตามตัวกรอง</h4>
    <div id="rep-top-ins"></div>
    <h4>สถิติรายวัน</h4>
    <div id="rep-series"></div>
  `;

  renderSimpleTable('rep-top-ins', [
    { label: 'INS', render: (r) => `<code>INS ${esc(r.canonical_ins)}</code>` },
    { label: 'จำนวนครั้ง', key: 'cnt', num: true }
  ], p.top_ins);

  renderSimpleTable('rep-series', [
    { label: 'วันที่ (TH)', key: 'day_th' },
    { label: 'Events', key: 'events', num: true },
    { label: 'INS รวม', key: 'ins_total', num: true },
    { label: 'AI Used', key: 'ai_used', num: true }
  ], p.series);
}

async function loadPresets() {
  try {
    const d = await apiFetch('/reports/presets');
    const el = document.getElementById('presets-list');
    if (!d.presets?.length) {
      el.innerHTML = '<p class="muted small">ยังไม่มี Preset ที่บันทึกไว้</p>';
      return;
    }
    el.innerHTML = d.presets.map((p) => `
      <div class="preset-item">
        <span>${esc(p.name)}</span>
        <div>
          <button type="button" class="btn-sm btn-load-preset" data-cfg="${esc(p.config_json)}">ใช้</button>
          <button type="button" class="btn-sm btn-del-preset" data-id="${esc(p.id)}">ลบ</button>
        </div>
      </div>`).join('');
  } catch {}
}

function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// --- Wiring ---
function wire() {
  // Tabs
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab;
      document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === target));
      document.querySelectorAll('.tab-panel').forEach((p) => { p.hidden = p.id !== `tab-${target}`; });
      if (target === 'overview') loadOverview();
      if (target === 'analytics') loadAnalytics();
      if (target === 'database') loadDatabaseManager();
      if (target === 'reports') loadPresets();
    });
  });

  document.getElementById('btn-refresh-overview').addEventListener('click', loadOverview);
  document.getElementById('btn-refresh-db').addEventListener('click', loadDatabaseManager);

  // Config Save
  document.getElementById('config-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/config', {
        method: 'POST',
        body: JSON.stringify({
          ai_daily_neuron_cap: Number(document.getElementById('cfg-cap').value),
          ai_model_id: document.getElementById('cfg-model').value.trim(),
          ai_est_neurons_per_req: Number(document.getElementById('cfg-est').value),
          ai_rate_limit_hourly: Number(document.getElementById('cfg-rl-h').value),
          ai_rate_limit_daily: Number(document.getElementById('cfg-rl-d').value)
        })
      });
      toast('บันทึกการตั้งค่า Budget Guard เรียบร้อยแล้ว');
      loadOverview();
    } catch (err) {
      toast(`บันทึกไม่สำเร็จ: ${err.message}`, true);
    }
  });

  // Kill Switch
  document.getElementById('btn-kill-switch').addEventListener('click', async () => {
    const cur = Boolean(state.overview?.budget?.config?.ai_kill_switch);
    const next = !cur;
    if (!window.confirm(next ? 'ยืนยันเปิด Emergency Kill Switch ปิด AI Fallback ชั่วคราว?' : 'ยืนยันเปิด AI Fallback กลับมาทำงานตามปกติ?')) return;
    try {
      await apiFetch('/config', { method: 'POST', body: JSON.stringify({ ai_kill_switch: next }) });
      toast(next ? 'เปิด Emergency Kill Switch แล้ว (ปิด AI ชั่วคราว)' : 'เปิด AI Fallback กลับมาทำงานแล้ว');
      loadOverview();
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Analytics range buttons
  document.querySelectorAll('.range-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.range-btn').forEach((b) => b.classList.toggle('active', b === btn));
      loadAnalytics(Number(btn.dataset.days));
    });
  });

  // Draft JSON Upload
  document.getElementById('draft-upload-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = document.getElementById('draft-file').files?.[0];
    if (!file) return;
    const lang = document.getElementById('draft-lang').value;
    const note = document.getElementById('draft-note').value.trim();
    try {
      const draftObj = JSON.parse(await file.text());
      const res = await apiFetch('/datasets/draft', {
        method: 'POST',
        body: JSON.stringify({ lang, draft: draftObj, source_note: note })
      });
      toast('ตรวจสอบ Schema ผ่านแล้ว! กรุณาตรวจ Diff ก่อนอนุมัติ Publish');
      renderDiffPanel(lang, res.draft_id, res.suggested_version, res.diff);
      loadDatabaseManager();
    } catch (err) {
      toast(`ตรวจ Draft ไม่ผ่าน: ${err.message}`, true);
    }
  });

  // Human-Approved Publish
  document.getElementById('publish-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.currentDraft) return;
    const version = document.getElementById('pub-version').value.trim();
    const confirm = document.getElementById('pub-confirm').value.trim();
    if (confirm !== 'PUBLISH') {
      toast('กรุณาพิมพ์ PUBLISH ตัวพิมพ์ใหญ่เพื่อยืนยันการเผยแพร่', true);
      return;
    }
    try {
      await apiFetch('/datasets/publish', {
        method: 'POST',
        body: JSON.stringify({
          lang: state.currentDraft.lang,
          draft_id: state.currentDraft.draftId,
          version_label: version,
          confirm: 'PUBLISH'
        })
      });
      toast(`Publish ${state.currentDraft.lang.toUpperCase()} เวอร์ชัน ${version} สำเร็จแล้ว!`);
      document.getElementById('diff-panel').hidden = true;
      state.currentDraft = null;
      loadDatabaseManager();
      loadOverview();
    } catch (err) {
      toast(`Publish ไม่สำเร็จ: ${err.message}`, true);
    }
  });

  // Rollback buttons (delegated)
  document.getElementById('tab-database').addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-rollback');
    if (!btn) return;
    const lang = btn.dataset.lang;
    const ver = btn.dataset.ver;
    if (!window.confirm(`ยืนยัน Rollback ฐานข้อมูล ${lang.toUpperCase()} กลับไปเป็นเวอร์ชัน ${ver}?`)) return;
    try {
      await apiFetch('/datasets/rollback', {
        method: 'POST',
        body: JSON.stringify({ lang, target_version: ver, confirm: 'ROLLBACK' })
      });
      toast(`Rollback ${lang.toUpperCase()} → ${ver} สำเร็จแล้ว!`);
      loadDatabaseManager();
      loadOverview();
    } catch (err) {
      toast(`Rollback ไม่สำเร็จ: ${err.message}`, true);
    }
  });

  // Report Builder
  const todayStr = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const d30Str = new Date(Date.now() + 7 * 3600 * 1000 - 29 * 86400 * 1000).toISOString().slice(0, 10);
  document.getElementById('rep-from').value = d30Str;
  document.getElementById('rep-to').value = todayStr;

  document.getElementById('report-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const data = await apiFetch('/reports/run', { method: 'POST', body: JSON.stringify(getReportFormPayload()) });
      renderReportResult(data);
    } catch (err) {
      toast(`รันรายงานไม่สำเร็จ: ${err.message}`, true);
    }
  });

  document.getElementById('btn-save-preset').addEventListener('click', async () => {
    const name = window.prompt('ตั้งชื่อ Report Preset:');
    if (!name) return;
    try {
      await apiFetch('/reports/presets', { method: 'POST', body: JSON.stringify({ name, config: getReportFormPayload() }) });
      toast('บันทึก Preset เรียบร้อยแล้ว');
      loadPresets();
    } catch (err) {
      toast(err.message, true);
    }
  });

  document.getElementById('presets-list').addEventListener('click', async (e) => {
    const loadBtn = e.target.closest('.btn-load-preset');
    if (loadBtn) {
      const cfg = JSON.parse(loadBtn.dataset.cfg);
      document.getElementById('rep-from').value = cfg.from || d30Str;
      document.getElementById('rep-to').value = cfg.to || todayStr;
      document.getElementById('rep-cmp-from').value = cfg.compare_from || '';
      document.getElementById('rep-cmp-to').value = cfg.compare_to || '';
      document.getElementById('rep-lang').value = cfg.lang || 'all';
      document.getElementById('rep-method').value = cfg.event_type || 'all';
      document.getElementById('rep-device').value = cfg.device_class || 'all';
      document.getElementById('rep-ins').value = cfg.ins_codes || '';
      document.getElementById('rep-utm-src').value = cfg.utm_source || '';
      document.getElementById('rep-utm-cmp').value = cfg.utm_campaign || '';
      document.getElementById('report-form').requestSubmit();
      return;
    }
    const delBtn = e.target.closest('.btn-del-preset');
    if (delBtn) {
      await apiFetch(`/reports/presets/${encodeURIComponent(delBtn.dataset.id)}`, { method: 'DELETE' });
      toast('ลบ Preset แล้ว');
      loadPresets();
    }
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    if (!state.lastReport) return;
    downloadBlob(`inscheck-report-${todayStr}.json`, JSON.stringify(state.lastReport, null, 2), 'application/json');
  });

  document.getElementById('btn-export-csv').addEventListener('click', () => {
    if (!state.lastReport) return;
    const r = state.lastReport;
    const rows = [
      [`# ${r.disclaimer}`],
      [`# Range: ${r.primary.range.from} to ${r.primary.range.to}`],
      ['Section', 'Key', 'Events_or_Count', 'INS_Total', 'AI_Used'],
      ...r.primary.series.map((s) => ['daily', s.day_th, s.events, s.ins_total, s.ai_used]),
      ...r.primary.top_ins.map((i) => ['top_ins', `INS ${i.canonical_ins}`, i.cnt, '', ''])
    ];
    // UTF-8 BOM so Thai characters open cleanly in Excel
    const csv = '\uFEFF' + rows.map((line) => line.map((c) => `"${String(c ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    downloadBlob(`inscheck-report-${todayStr}.csv`, csv, 'text/csv;charset=utf-8');
  });
}

wire();
loadOverview();
