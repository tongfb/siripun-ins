// INS Check 2.0 Admin Dashboard Client (Overview, Analytics, Database Manager, Report Builder)

const API = '/inscheck/api/admin';

const state = {
  insights: null,
  insightsDays: 30,
  insightsMode: 'live', // 'live' | 'sample'
  barMode: 'combined', // 'combined' | 'searched' | 'detected'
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

// --- TAB 0 (HOME): EXECUTIVE INS PRESENTATION DASHBOARD ---
function buildSampleInsights(days = 30) {
  const to = new Date(Date.now() + 7 * 3600 * 1000);
  const from = new Date(to.getTime() - (days - 1) * 86400 * 1000);
  const scale = days / 30;
  const s = (n) => Math.max(1, Math.round(n * scale));

  const items = [
    { code: '471', name_th: 'โมโนและไดกลีเซอไรด์ของกรดไขมัน', group_id: 'emulsifier', group_label: 'อิมัลซิไฟเออร์ & คงตัว', group_color: '#10b981', searched_cnt: s(420), detected_cnt: s(1180) },
    { code: '282', name_th: 'แคลเซียมโพรพิโอเนต (กันราขนมปัง)', group_id: 'preservative', group_label: 'วัตถุกันเสีย (Preservative)', group_color: '#f43f5e', searched_cnt: s(690), detected_cnt: s(740) },
    { code: '322(i)', name_th: 'เลซิทิน', group_id: 'emulsifier', group_label: 'อิมัลซิไฟเออร์ & คงตัว', group_color: '#10b981', searched_cnt: s(210), detected_cnt: s(1120) },
    { code: '211', name_th: 'โซเดียมเบนโซเอต', group_id: 'preservative', group_label: 'วัตถุกันเสีย (Preservative)', group_color: '#f43f5e', searched_cnt: s(610), detected_cnt: s(640) },
    { code: '330', name_th: 'กรดซิตริก', group_id: 'acidity', group_label: 'ควบคุมกรด & ต้านออกซิเดชัน', group_color: '#0ea5e9', searched_cnt: s(190), detected_cnt: s(990) },
    { code: '621', name_th: 'มอโนโซเดียมแอล-กลูตาเมต (ผงชูรส)', group_id: 'flavour', group_label: 'วัตถุปรุงแต่งรสอาหาร', group_color: '#ec4899', searched_cnt: s(520), detected_cnt: s(590) },
    { code: '955', name_th: 'ซูคราโลส', group_id: 'sweetener', group_label: 'สารให้ความหวาน (Sweetener)', group_color: '#8b5cf6', searched_cnt: s(480), detected_cnt: s(410) },
    { code: '202', name_th: 'โพแทสเซียมซอร์เบต', group_id: 'preservative', group_label: 'วัตถุกันเสีย (Preservative)', group_color: '#f43f5e', searched_cnt: s(340), detected_cnt: s(510) },
    { code: '102', name_th: 'ทาร์ทราซีน (สีเหลืองสังเคราะห์)', group_id: 'color', group_label: 'สีผสมอาหาร (Color)', group_color: '#f59e0b', searched_cnt: s(460), detected_cnt: s(360) },
    { code: '500(ii)', name_th: 'โซเดียมไฮโดรเจนคาร์บอเนต (เบกกิ้งโซดา)', group_id: 'bakery', group_label: 'สารฟู & ปรับคุณภาพแป้ง', group_color: '#6366f1', searched_cnt: s(160), detected_cnt: s(580) }
  ].map((x) => ({ ...x, total_cnt: x.searched_cnt + x.detected_cnt }));

  const totalMentions = items.reduce((a, b) => a + b.total_cnt, 0);
  const totalSearch = items.reduce((a, b) => a + b.searched_cnt, 0);
  const totalDetect = items.reduce((a, b) => a + b.detected_cnt, 0);
  const withShare = items.map((x) => ({ ...x, share_pct: Math.round((x.total_cnt / totalMentions) * 1000) / 10 }));

  const topSearched = [...items]
    .sort((a, b) => b.searched_cnt - a.searched_cnt)
    .map((x) => ({ ...x, share_pct: Math.round((x.searched_cnt / totalSearch) * 1000) / 10 }));
  const topDetected = [...items]
    .sort((a, b) => b.detected_cnt - a.detected_cnt)
    .map((x) => ({ ...x, share_pct: Math.round((x.detected_cnt / totalDetect) * 1000) / 10 }));

  const catMap = new Map();
  for (const it of items) {
    const prev = catMap.get(it.group_id) || { id: it.group_id, label: it.group_label, color: it.group_color, cnt: 0, unique_ins: 0 };
    prev.cnt += it.total_cnt;
    prev.unique_ins += 1;
    catMap.set(it.group_id, prev);
  }
  const categories = [...catMap.values()]
    .sort((a, b) => b.cnt - a.cnt)
    .map((c) => ({ ...c, share_pct: Math.round((c.cnt / totalMentions) * 1000) / 10 }));

  const trendLen = Math.min(30, days);
  const daily_trend = Array.from({ length: trendLen }, (_, i) => {
    const d = new Date(to.getTime() - (trendLen - 1 - i) * 86400 * 1000);
    const wave = Math.sin(i * 0.45) * 18 + i * 2.2;
    const scan_cnt = Math.max(25, Math.round(78 + wave));
    const manual_cnt = Math.max(18, Math.round(52 + wave * 0.65));
    return {
      day_th: d.toISOString().slice(0, 10),
      events: scan_cnt + manual_cnt,
      scan_cnt,
      manual_cnt,
      ins_total: scan_cnt * 5 + manual_cnt * 2
    };
  });

  const totalChecks = daily_trend.reduce((a, b) => a + b.events, 0) * (days > 30 ? Math.round(days / 30) : 1);
  const scanCnt = Math.round(totalChecks * 0.61);
  const manualCnt = totalChecks - scanCnt;

  return {
    ok: true,
    is_sample: true,
    range: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), days },
    disclaimer: 'SAMPLE PREVIEW: ข้อมูลจำลองเพื่อแสดงรูปแบบสไลด์นำเสนอ — กดปุ่ม "📊 ข้อมูลจริง" เพื่อดูสถิติจริงจากผู้ใช้งาน',
    kpis: {
      total_checks: totalChecks,
      growth_pct: 28.4,
      total_ins_checked: totalMentions,
      avg_ins_per_label: 6.4,
      manual_cnt: manualCnt,
      scan_cnt: scanCnt,
      ocr_cnt: Math.round(scanCnt * 0.78),
      ai_cnt: scanCnt - Math.round(scanCnt * 0.78),
      active_days: days,
      top_searched_ins: topSearched[0],
      top_category: categories[0]
    },
    top_combined: withShare,
    top_searched: topSearched,
    top_detected: topDetected,
    categories,
    cooccurrence: [
      { ins_a: '471', name_a: 'โมโนและไดกลีเซอไรด์', ins_b: '282', name_b: 'แคลเซียมโพรพิโอเนต', cnt: s(312) },
      { ins_a: '322(i)', name_a: 'เลซิทิน', ins_b: '471', name_b: 'โมโนและไดกลีเซอไรด์', cnt: s(286) },
      { ins_a: '202', name_a: 'โพแทสเซียมซอร์เบต', ins_b: '211', name_b: 'โซเดียมเบนโซเอต', cnt: s(219) },
      { ins_a: '102', name_a: 'ทาร์ทราซีน', ins_b: '110', name_b: 'ซันเซตเยลโลว์', cnt: s(174) },
      { ins_a: '471', name_a: 'โมโนและไดกลีเซอไรด์', ins_b: '475', name_b: 'โพลีกลีเซอรอลเอสเทอร์', cnt: s(148) }
    ],
    daily_trend,
    devices: [
      { device_class: 'mobile', cnt: Math.round(totalChecks * 0.84) },
      { device_class: 'desktop', cnt: Math.round(totalChecks * 0.13) },
      { device_class: 'tablet', cnt: Math.round(totalChecks * 0.03) }
    ]
  };
}

function formatThaiDateShort(iso) {
  if (!iso) return '-';
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${months[m - 1]} ${(y + 543) % 100}`;
}

function renderPresTopBars(data) {
  const wrap = document.getElementById('pres-top-bars');
  const subtitle = document.getElementById('pres-bar-subtitle');
  const mode = state.barMode;
  let list = data.top_combined || [];
  let valKey = 'total_cnt';
  let grad = 'linear-gradient(90deg, #10b981, #22e556)';

  if (mode === 'searched') {
    list = data.top_searched || [];
    valKey = 'searched_cnt';
    grad = 'linear-gradient(90deg, #6366f1, #a855f7)';
    subtitle.textContent = 'สารที่ผู้บริโภค "ตั้งใจพิมพ์ค้นหาเอง" — สะท้อนสารที่คนสงสัยหรือกังวลมากที่สุด';
  } else if (mode === 'detected') {
    list = data.top_detected || [];
    valKey = 'detected_cnt';
    grad = 'linear-gradient(90deg, #0ea5e9, #14b8a6)';
    subtitle.textContent = 'สารที่ระบบ "สแกนเจอจริงบนฉลากอาหาร" — สะท้อนความแพร่หลายในตลาดปัจจุบัน';
  } else {
    subtitle.textContent = 'รวมจากการพิมพ์ค้นหาเองและการสแกนฉลากอาหารจริง (Top 10)';
  }

  if (!list.length) {
    wrap.innerHTML = `<div class="muted small" style="padding:1.4rem 0;text-align:center">ยังไม่มีสถิติในโหมดนี้สำหรับช่วงเวลาที่เลือก — ลองกด <strong>"✨ ตัวอย่างสไลด์ (Sample)"</strong> ด้านบนเพื่อดูรูปแบบกราฟได้ค่ะ</div>`;
    return;
  }

  const maxVal = Math.max(1, ...list.map((r) => r[valKey] || 0));
  wrap.innerHTML = `<div class="pres-bars-list">${list.map((r, i) => {
    const val = r[valKey] || 0;
    const widthPct = Math.max(6, Math.round((val / maxVal) * 100));
    const rankCls = i === 0 ? 'top1' : (i === 1 ? 'top2' : (i === 2 ? 'top3' : ''));
    const catBg = `${r.group_color || '#64748b'}1a`;
    return `
      <div class="pbar-row">
        <span class="pbar-rank ${rankCls}">${i + 1}</span>
        <div class="pbar-mid">
          <div class="pbar-meta">
            <span class="pbar-code">INS ${esc(r.code)}</span>
            <span class="pbar-name" title="${esc(r.name_th)}">${esc(r.name_th)}</span>
            <span class="pbar-cat" style="background:${catBg};color:${esc(r.group_color || '#475569')}">${esc(r.group_label.split(' (')[0])}</span>
          </div>
          <div class="pbar-track"><div class="pbar-fill" style="width:${widthPct}%;background:${grad}"></div></div>
        </div>
        <div class="pbar-val">
          <strong>${fmt(val)}</strong>
          <small>${r.share_pct}%</small>
        </div>
      </div>`;
  }).join('')}</div>`;
}

function renderPresDonut(categories) {
  const wrap = document.getElementById('pres-donut-wrap');
  if (!categories || !categories.length) {
    wrap.innerHTML = '<p class="muted small">ยังไม่มีข้อมูลกลุ่มหน้าที่ในช่วงเวลานี้</p>';
    return;
  }
  const total = categories.reduce((a, b) => a + (b.cnt || 0), 0) || 1;
  const r = 68;
  const cx = 92;
  const cy = 92;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const slices = categories.map((c) => {
    const frac = (c.cnt || 0) / total;
    const dash = Math.max(2, frac * circ);
    const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${esc(c.color)}" stroke-width="26" stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${esc(c.label)}: ${fmt(c.cnt)} (${c.share_pct}%)</title></circle>`;
    offset += dash;
    return seg;
  }).join('');

  const top = categories[0];
  const svg = `
    <div class="donut-svg-box">
      <svg viewBox="0 0 184 184" width="184" height="184">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#f1f5f9" stroke-width="26"/>
        ${slices}
        <text x="${cx}" y="${cy - 6}" text-anchor="middle" font-family="Kanit,sans-serif" font-size="24" font-weight="800" fill="#0f172a">${top.share_pct}%</text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#64748b">อันดับ 1</text>
      </svg>
    </div>`;

  const legend = `<div class="donut-legend">${categories.slice(0, 7).map((c) => `
    <div class="dleg-item">
      <div class="dleg-top">
        <span class="dleg-left"><i class="dleg-swatch" style="background:${esc(c.color)}"></i><span class="dleg-name">${esc(c.label)}</span></span>
        <span class="dleg-pct">${c.share_pct}% <small class="muted">(${fmt(c.cnt)})</small></span>
      </div>
      <div class="dleg-bar"><div style="width:${Math.max(4, c.share_pct)}%;background:${esc(c.color)}"></div></div>
    </div>`).join('')}</div>`;

  wrap.innerHTML = svg + legend;
}

function renderPresTakeaways(data) {
  const el = document.getElementById('pres-takeaways');
  const k = data.kpis;
  const topWatch = k.top_searched_ins;
  const topCat = k.top_category;
  const mobileObj = (data.devices || []).find((d) => d.device_class === 'mobile');
  const totalDev = (data.devices || []).reduce((a, b) => a + (b.cnt || 0), 0) || 1;
  const mobilePct = mobileObj ? Math.round((mobileObj.cnt / totalDev) * 100) : 0;

  const bullets = [];
  if (topWatch) {
    const isSearched = (topWatch.searched_cnt || 0) > 0;
    bullets.push({
      cls: 't-rose',
      ico: '🔥',
      html: `<strong>Consumer Watchlist อันดับ 1:</strong> <code>INS ${esc(topWatch.code)}</code> (${esc(topWatch.name_th)}) ${isSearched ? `ถูกพิมพ์ค้นหาโดยตรง <strong>${fmt(topWatch.searched_cnt)} ครั้ง</strong>` : `ถูกตรวจสอบรวม <strong>${fmt(topWatch.total_cnt)} ครั้ง</strong>`} — เป็นจุดที่ผู้บริโภคจับตามองและเป็นโอกาสให้คำปรึกษาปรับสูตร Clean Label`
    });
  }
  if (topCat) {
    bullets.push({
      cls: '',
      ico: '🏭',
      html: `<strong>กลุ่มหน้าที่หลักในตลาด:</strong> <strong>${esc(topCat.label)}</strong> ครองสัดส่วนสูงสุด <strong>${topCat.share_pct}%</strong> ของสารที่ถูกตรวจสอบทั้งหมด (เฉลี่ย <strong>${k.avg_ins_per_label} สาร/ฉลาก</strong>)`
    });
  }
  bullets.push({
    cls: 't-indigo',
    ico: '📱',
    html: `<strong>พฤติกรรมหน้าชั้นวาง:</strong> ผู้บริโภคใช้มือถือสัดส่วน <strong>${mobilePct}%</strong> โดยสแกนฉลาก <strong>${fmt(k.scan_cnt)} ครั้ง</strong> และพิมพ์ค้นหาเอง <strong>${fmt(k.manual_cnt)} ครั้ง</strong>`
  });

  el.innerHTML = bullets.map((b) => `<div class="takeaway-item ${b.cls}"><span class="takeaway-ico">${b.ico}</span><div>${b.html}</div></div>`).join('');

  const coEl = document.getElementById('pres-coocc-list');
  const pairs = data.cooccurrence || [];
  if (!pairs.length) {
    coEl.innerHTML = '<p class="muted small">ยังไม่มีสถิติคู่สารที่พบร่วมกันในช่วงเวลานี้</p>';
    return;
  }
  coEl.innerHTML = pairs.slice(0, 5).map((p) => `
    <div class="coocc-row">
      <div class="coocc-pair">
        <span class="coocc-chip">INS ${esc(p.ins_a)}</span>
        <span class="muted">${esc(p.name_a).slice(0, 22)}</span>
        <strong>+</strong>
        <span class="coocc-chip">INS ${esc(p.ins_b)}</span>
        <span class="muted">${esc(p.name_b).slice(0, 22)}</span>
      </div>
      <span class="coocc-cnt">${fmt(p.cnt)} ฉลาก</span>
    </div>`).join('');
}

function renderPresAreaChart(data) {
  const wrap = document.getElementById('pres-area-chart');
  const chBar = document.getElementById('pres-channel-bar');
  const rows = data.daily_trend || [];
  const k = data.kpis;
  const totalSplit = (k.scan_cnt + k.manual_cnt) || 1;
  const scanPct = Math.round((k.scan_cnt / totalSplit) * 100);
  const manualPct = 100 - scanPct;

  chBar.innerHTML = `
    <span>สแกนฉลาก <strong>${scanPct}%</strong> (${fmt(k.scan_cnt)})</span>
    <div class="split-meter"><div class="split-scan" style="width:${scanPct}%"></div><div class="split-manual" style="width:${manualPct}%"></div></div>
    <span>พิมพ์ค้นหา <strong>${manualPct}%</strong> (${fmt(k.manual_cnt)})</span>`;

  if (!rows.length) {
    wrap.innerHTML = '<p class="muted small" style="padding:1.5rem 0;text-align:center">ยังไม่มีข้อมูลแนวโน้มรายวันในช่วงเวลานี้</p>';
    return;
  }

  const w = 520;
  const h = 210;
  const pad = { l: 38, r: 16, t: 16, b: 28 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;
  const maxVal = Math.max(1, ...rows.map((r) => Math.max(r.events || 0, r.scan_cnt || 0, r.manual_cnt || 0)));

  const xAt = (i) => (rows.length === 1 ? pad.l + plotW / 2 : pad.l + (i / (rows.length - 1)) * plotW);
  const yAt = (v) => pad.t + plotH - ((v || 0) / maxVal) * plotH;

  const scanPts = rows.map((r, i) => [xAt(i), yAt(r.scan_cnt || 0)]);
  const manPts = rows.map((r, i) => [xAt(i), yAt(r.manual_cnt || 0)]);
  const totPts = rows.map((r, i) => [xAt(i), yAt(r.events || 0)]);

  const linePath = (pts) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const areaPath = (pts) => `${linePath(pts)} L${pts[pts.length - 1][0].toFixed(1)},${(h - pad.b).toFixed(1)} L${pts[0][0].toFixed(1)},${(h - pad.b).toFixed(1)} Z`;

  const gridLines = [0, 0.5, 1].map((t) => {
    const y = pad.t + plotH * (1 - t);
    const label = Math.round(maxVal * t);
    return `<line x1="${pad.l}" y1="${y.toFixed(1)}" x2="${w - pad.r}" y2="${y.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3 3"/>
      <text x="${pad.l - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b">${label}</text>`;
  }).join('');

  const xLabels = rows.map((r, i) => {
    const step = Math.max(1, Math.ceil(rows.length / 6));
    if (i % step !== 0 && i !== rows.length - 1) return '';
    return `<text x="${xAt(i).toFixed(1)}" y="${h - 8}" text-anchor="middle" font-size="10" fill="#64748b">${esc(String(r.day_th || '').slice(5))}</text>`;
  }).join('');

  const dots = rows.map((r, i) => `
    <circle cx="${scanPts[i][0].toFixed(1)}" cy="${scanPts[i][1].toFixed(1)}" r="3.2" fill="#10b981" stroke="#ffffff" stroke-width="1.5">
      <title>${esc(r.day_th)} • รวม ${fmt(r.events)} (สแกน ${fmt(r.scan_cnt)} / พิมพ์ค้น ${fmt(r.manual_cnt)})</title>
    </circle>
    <circle cx="${manPts[i][0].toFixed(1)}" cy="${manPts[i][1].toFixed(1)}" r="2.8" fill="#6366f1" stroke="#ffffff" stroke-width="1.5">
      <title>${esc(r.day_th)} • พิมพ์ค้น ${fmt(r.manual_cnt)}</title>
    </circle>`).join('');

  wrap.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}">
    <defs>
      <linearGradient id="gradScan" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#10b981" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="#10b981" stop-opacity="0.02"/>
      </linearGradient>
      <linearGradient id="gradMan" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#6366f1" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#6366f1" stop-opacity="0.01"/>
      </linearGradient>
    </defs>
    ${gridLines}
    ${rows.length > 1 ? `<path d="${areaPath(scanPts)}" fill="url(#gradScan)"/>` : ''}
    ${rows.length > 1 ? `<path d="${areaPath(manPts)}" fill="url(#gradMan)"/>` : ''}
    ${rows.length > 1 ? `<path d="${linePath(totPts)}" fill="none" stroke="#cbd5e1" stroke-width="1.2" stroke-dasharray="4 3"/>` : ''}
    ${rows.length > 1 ? `<path d="${linePath(scanPts)}" fill="none" stroke="#10b981" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
    ${rows.length > 1 ? `<path d="${linePath(manPts)}" fill="none" stroke="#6366f1" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
    ${dots}
    ${xLabels}
  </svg>`;
}

function renderInsights(data) {
  state.insights = data;
  const k = data.kpis;
  document.getElementById('pres-sample-badge').hidden = !data.is_sample;
  document.getElementById('pres-date-range').textContent = `${formatThaiDateShort(data.range.from)} – ${formatThaiDateShort(data.range.to)}`;
  document.getElementById('pres-meta-sub').textContent = data.is_sample ? 'โหมดตัวอย่างสำหรับพรีเซนต์' : `ข้อมูลจริง (${data.range.days} วันล่าสุด • อย. P468)`;
  document.getElementById('pres-disclaimer').textContent = data.disclaimer;

  document.getElementById('pkpi-checks').textContent = fmt(k.total_checks);
  document.getElementById('pkpi-checks-sub').textContent = `สแกนฉลาก ${fmt(k.scan_cnt)} • พิมพ์ค้น ${fmt(k.manual_cnt)}`;
  const gEl = document.getElementById('pkpi-growth');
  if (typeof k.growth_pct === 'number') {
    gEl.hidden = false;
    gEl.textContent = `${k.growth_pct >= 0 ? '▲ +' : '▼ '}${k.growth_pct}%`;
    gEl.className = `pres-delta ${k.growth_pct < 0 ? 'neg' : ''}`;
  } else {
    gEl.hidden = true;
  }

  document.getElementById('pkpi-ins-total').textContent = fmt(k.total_ins_checked);
  document.getElementById('pkpi-ins-sub').textContent = `เฉลี่ย ${k.avg_ins_per_label} สาร / 1 ฉลาก`;

  if (k.top_searched_ins) {
    document.getElementById('pkpi-top-ins').textContent = `INS ${k.top_searched_ins.code}`;
    document.getElementById('pkpi-top-ins-sub').textContent = `${k.top_searched_ins.name_th} (${fmt(k.top_searched_ins.total_cnt)} ครั้ง)`;
  } else {
    document.getElementById('pkpi-top-ins').textContent = '-';
    document.getElementById('pkpi-top-ins-sub').textContent = 'รอเก็บข้อมูลเพิ่มเติม';
  }

  if (k.top_category) {
    document.getElementById('pkpi-top-cat').textContent = k.top_category.label.split(' (')[0];
    document.getElementById('pkpi-top-cat-sub').textContent = `สัดส่วน ${k.top_category.share_pct}% (${fmt(k.top_category.cnt)} ครั้ง)`;
  } else {
    document.getElementById('pkpi-top-cat').textContent = '-';
    document.getElementById('pkpi-top-cat-sub').textContent = 'รอเก็บข้อมูลเพิ่มเติม';
  }

  renderPresTopBars(data);
  renderPresDonut(data.categories);
  renderPresTakeaways(data);
  renderPresAreaChart(data);
}

async function loadInsights() {
  if (state.insightsMode === 'sample') {
    renderInsights(buildSampleInsights(state.insightsDays));
    return;
  }
  try {
    const data = await apiFetch(`/insights?days=${state.insightsDays}`);
    renderInsights(data);
  } catch (err) {
    toast(`โหลด INS Insights ไม่สำเร็จ: ${err.message}`, true);
  }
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
      if (target === 'insights') loadInsights();
      if (target === 'overview') loadOverview();
      if (target === 'analytics') loadAnalytics();
      if (target === 'database') loadDatabaseManager();
      if (target === 'reports') loadPresets();
    });
  });

  // Presentation Home Controls
  document.querySelectorAll('.ins-range-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.ins-range-btn').forEach((b) => b.classList.toggle('active', b === btn));
      state.insightsDays = Number(btn.dataset.days);
      loadInsights();
    });
  });

  document.querySelectorAll('.ins-src-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.ins-src-btn').forEach((b) => b.classList.toggle('active', b === btn));
      state.insightsMode = btn.dataset.mode;
      loadInsights();
    });
  });

  document.querySelectorAll('#ins-bar-mode .mini-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#ins-bar-mode .mini-pill').forEach((b) => b.classList.toggle('active', b === btn));
      state.barMode = btn.dataset.barmode;
      if (state.insights) renderPresTopBars(state.insights);
    });
  });

  const togglePresentMode = (on) => {
    document.body.classList.toggle('present-mode', on);
    document.getElementById('btn-exit-present').hidden = !on;
  };
  document.getElementById('btn-present-mode').addEventListener('click', () => togglePresentMode(true));
  document.getElementById('btn-exit-present').addEventListener('click', () => togglePresentMode(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('present-mode')) togglePresentMode(false);
  });
  document.getElementById('btn-print-slide').addEventListener('click', () => window.print());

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
loadInsights();
