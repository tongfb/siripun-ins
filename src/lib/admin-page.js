// SSR HTML shell for INS Check 2.0 Admin Dashboard (/inscheck/admin/)
// Always noindex, no ads, protected by Cloudflare Access + Worker JWT verification.

function escapeHtml(v = '') {
  return String(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function buildAdminHeaders() {
  return {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'content-security-policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'"
    ].join('; ')
  };
}

export function renderAdminPage(env, actorEmail) {
  const isStaging = env.ENVIRONMENT === 'staging';
  const envBadge = isStaging
    ? '<span class="env-pill staging">STAGING</span>'
    : '<span class="env-pill prod">PRODUCTION</span>';

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="only light">
  <meta name="robots" content="noindex, nofollow">
  <title>INS Check 2.0 Admin Dashboard</title>
  <link rel="icon" type="image/svg+xml" href="/inscheck/assets/favicon.svg">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Kanit:wght@700;800&family=Prompt:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/inscheck/assets/admin.css">
</head>
<body>
  <header class="adm-topbar">
    <div class="adm-topbar-inner">
      <div class="adm-brand">
        <a href="/inscheck/" class="adm-home-link">INS<span>CHECK</span></a>
        <span class="adm-tag">Admin</span>
        ${envBadge}
      </div>
      <div class="adm-user">
        <span class="user-email">🔒 ${escapeHtml(actorEmail)}</span>
        <a href="/inscheck/" class="btn-sm">เปิดหน้าเว็บ</a>
      </div>
    </div>
  </header>

  <nav class="adm-nav" role="tablist">
    <div class="adm-nav-inner">
      <button type="button" class="nav-tab active" data-tab="insights">🎯 INS Insights (Home)</button>
      <button type="button" class="nav-tab" data-tab="overview">🛡️ System &amp; Budget</button>
      <button type="button" class="nav-tab" data-tab="analytics">📈 Deep Analytics</button>
      <button type="button" class="nav-tab" data-tab="database">🗄️ Database Manager</button>
      <button type="button" class="nav-tab" data-tab="reports">🧾 Report Builder</button>
    </div>
  </nav>

  <main class="adm-main">
    <div id="adm-toast" class="adm-toast" hidden></div>

    <!-- EXIT CLEAN PRESENTATION MODE FLOATING BUTTON -->
    <button type="button" id="btn-exit-present" class="exit-present-btn" hidden>✕ ออกจากโหมดแคปสไลด์</button>

    <!-- TAB 0 (HOME): EXECUTIVE INS PRESENTATION DASHBOARD -->
    <section id="tab-insights" class="tab-panel">
      <div class="pres-toolbar">
        <div class="pres-toolbar-left">
          <div class="range-pills" id="ins-range-pills">
            <button type="button" class="ins-range-btn" data-days="7">7 วัน</button>
            <button type="button" class="ins-range-btn active" data-days="30">30 วัน</button>
            <button type="button" class="ins-range-btn" data-days="90">90 วัน</button>
            <button type="button" class="ins-range-btn" data-days="365">1 ปี</button>
          </div>
          <div class="range-pills" id="ins-source-pills">
            <button type="button" class="ins-src-btn active" data-mode="live">📊 ข้อมูลจริง</button>
            <button type="button" class="ins-src-btn" data-mode="sample">✨ ตัวอย่างสไลด์ (Sample)</button>
          </div>
        </div>
        <div class="pres-toolbar-right">
          <button type="button" id="btn-present-mode" class="btn-primary">📸 โหมดแคปสไลด์</button>
          <button type="button" id="btn-print-slide" class="btn-sm">🖨️ บันทึก PDF</button>
        </div>
      </div>

      <div id="presentation-stage" class="pres-stage">
        <!-- Executive Deck Hero Header -->
        <header class="pres-hero">
          <div class="pres-hero-left">
            <div class="pres-eyebrow">
              <span class="pres-logo">INS<span>CHECK</span></span>
              <span class="pres-dot">•</span>
              <span>SIRIPUN CONSUMER INSIGHTS REPORT</span>
              <span id="pres-sample-badge" class="pres-sample-pill" hidden>SAMPLE PREVIEW • ข้อมูลตัวอย่าง</span>
            </div>
            <h1 id="pres-slide-title" class="pres-title" contenteditable="true" spellcheck="false" title="คลิกเพื่อแก้ไขหัวข้อสไลด์ก่อนแคปภาพได้ค่ะ">สถิติพฤติกรรมผู้บริโภค: การตรวจสอบวัตถุเจือปนอาหาร (INS) ในตลาดไทย</h1>
            <p class="pres-subtitle">ข้อมูลเชิงลึกจากการค้นหาและสแกนฉลากอาหารจริง เพื่อการสื่อสาร การพัฒนาสูตร Clean Label และที่ปรึกษาอุตสาหกรรมอาหาร</p>
          </div>
          <div class="pres-hero-right">
            <div class="pres-meta-box">
              <span class="pres-meta-label">ช่วงเวลาเก็บข้อมูล</span>
              <strong id="pres-date-range">-</strong>
              <small id="pres-meta-sub">อ้างอิงฐานข้อมูล อย. P468 V.02</small>
            </div>
          </div>
        </header>

        <!-- Row 1: 4 Executive Hero KPIs -->
        <div class="pres-kpi-grid">
          <div class="pres-kpi kpi-emerald">
            <div class="pres-kpi-top">
              <span class="pres-kpi-label">จำนวนครั้งตรวจสอบฉลากทั้งหมด</span>
              <span id="pkpi-growth" class="pres-delta" hidden></span>
            </div>
            <strong id="pkpi-checks" class="pres-kpi-val">-</strong>
            <span id="pkpi-checks-sub" class="pres-kpi-sub">-</span>
          </div>
          <div class="pres-kpi kpi-indigo">
            <div class="pres-kpi-top">
              <span class="pres-kpi-label">จำนวนสาร INS ที่ถูกตรวจสอบรวม</span>
            </div>
            <strong id="pkpi-ins-total" class="pres-kpi-val">-</strong>
            <span id="pkpi-ins-sub" class="pres-kpi-sub">-</span>
          </div>
          <div class="pres-kpi kpi-rose">
            <div class="pres-kpi-top">
              <span class="pres-kpi-label">อันดับ 1 สารที่ผู้บริโภคจับตามอง</span>
            </div>
            <strong id="pkpi-top-ins" class="pres-kpi-val sm">-</strong>
            <span id="pkpi-top-ins-sub" class="pres-kpi-sub">-</span>
          </div>
          <div class="pres-kpi kpi-amber">
            <div class="pres-kpi-top">
              <span class="pres-kpi-label">กลุ่มหน้าที่สารที่ถูกเช็กสูงสุด</span>
            </div>
            <strong id="pkpi-top-cat" class="pres-kpi-val sm">-</strong>
            <span id="pkpi-top-cat-sub" class="pres-kpi-sub">-</span>
          </div>
        </div>

        <!-- Row 2: Main Visual Showcase (Top 10 Horizontal Gradient Bars + Category Donut) -->
        <div class="pres-grid-main">
          <article class="pres-card">
            <div class="pres-card-head">
              <div>
                <h3>🏆 Top 10 สาร INS ที่ผู้บริโภคตรวจสอบมากที่สุด</h3>
                <p id="pres-bar-subtitle" class="pres-card-sub">สะท้อนระดับความสนใจและความกังวลของผู้บริโภคต่อวัตถุเจือปนอาหาร</p>
              </div>
              <div class="mini-pills" id="ins-bar-mode">
                <button type="button" class="mini-pill active" data-barmode="combined">รวมทั้งหมด</button>
                <button type="button" class="mini-pill" data-barmode="searched">🔍 พิมพ์ค้นหา (สงสัย/กังวล)</button>
                <button type="button" class="mini-pill" data-barmode="detected">📷 สแกนหลังซอง</button>
              </div>
            </div>
            <div id="pres-top-bars" class="pres-chart-wrap"></div>
          </article>

          <article class="pres-card">
            <div class="pres-card-head">
              <div>
                <h3>🍩 สัดส่วนตามกลุ่มหน้าที่ (อย.)</h3>
                <p class="pres-card-sub">จำแนกตามกลุ่มหน้าที่หลักของวัตถุเจือปนอาหาร</p>
              </div>
            </div>
            <div id="pres-donut-wrap" class="pres-donut-wrap"></div>
          </article>
        </div>

        <!-- Row 3: Consulting Takeaways + Co-occurrence & Smooth Trend Chart -->
        <div class="pres-grid-bottom">
          <article class="pres-card">
            <div class="pres-card-head">
              <div>
                <h3>💡 Key Insights สำหรับแบรนด์ &amp; โรงงานอาหาร</h3>
                <p class="pres-card-sub">สรุปประเด็นสำคัญและกลุ่มสารที่มักพบร่วมกันบนฉลากจริง</p>
              </div>
            </div>
            <div id="pres-takeaways" class="pres-takeaways"></div>
            <div class="pres-subhead">🔗 คู่สาร INS ที่พบร่วมกันบ่อยในฉลากเดียว (Formula Patterns)</div>
            <div id="pres-coocc-list" class="pres-coocc-list"></div>
          </article>

          <article class="pres-card">
            <div class="pres-card-head">
              <div>
                <h3>📈 แนวโน้มการตรวจสอบฉลากรายวัน</h3>
                <p class="pres-card-sub">เปรียบเทียบการสแกนฉลาก (OCR/AI) กับการพิมพ์ค้นหาเลข INS</p>
              </div>
              <div class="pres-legend-inline">
                <span><i class="dot dot-scan"></i>สแกนฉลาก</span>
                <span><i class="dot dot-manual"></i>พิมพ์ค้นหา</span>
              </div>
            </div>
            <div id="pres-area-chart" class="pres-chart-wrap"></div>
            <div id="pres-channel-bar" class="pres-channel-bar"></div>
          </article>
        </div>

        <!-- Executive Slide Footer -->
        <footer class="pres-footer">
          <span><strong>siripun.com/inscheck</strong> • Siripun Data Intelligence</span>
          <span id="pres-disclaimer">สถิติจากผู้ใช้งาน INS Check เท่านั้น ไม่ระบุตัวตน 100% (Zero Image Storage)</span>
        </footer>
      </div>
    </section>

    <!-- TAB 1: OVERVIEW & BUDGET GUARD -->
    <section id="tab-overview" class="tab-panel" hidden>
      <div class="section-head">
        <h2>ภาพรวมระบบ &amp; AI Budget Guard</h2>
        <button type="button" id="btn-refresh-overview" class="btn-sm">↻ รีเฟรช</button>
      </div>

      <div class="kpi-grid" id="overview-kpis">
        <div class="kpi-card"><span class="kpi-label">ใช้งานวันนี้ (TH)</span><strong id="kpi-today">-</strong><small id="kpi-today-sub"></small></div>
        <div class="kpi-card"><span class="kpi-label">ใช้งาน 7 วัน</span><strong id="kpi-7d">-</strong><small id="kpi-7d-sub"></small></div>
        <div class="kpi-card"><span class="kpi-label">ใช้งาน 30 วัน</span><strong id="kpi-30d">-</strong><small id="kpi-30d-sub"></small></div>
        <div class="kpi-card"><span class="kpi-label">OCR พบเลข INS (30 วัน)</span><strong id="kpi-ocr">-</strong><small id="kpi-ocr-sub"></small></div>
        <div class="kpi-card"><span class="kpi-label">AI Fallback Rate (30 วัน)</span><strong id="kpi-ai-rate">-</strong><small id="kpi-ai-sub"></small></div>
        <div class="kpi-card accent"><span class="kpi-label">คนจริงติดโควต้า AI เต็ม</span><strong id="kpi-blocked">-</strong><small id="kpi-blocked-sub">Unmet Human Demand</small></div>
      </div>

      <div class="two-col">
        <!-- Budget Guard Control Card -->
        <article class="adm-card">
          <div class="card-head">
            <h3>🛡️ AI Budget Guard (วันนี้ UTC)</h3>
            <span id="budget-status-pill" class="pill">Ready</span>
          </div>
          <div class="budget-meter-wrap">
            <div class="budget-numbers">
              <strong id="budget-used">0</strong> / <span id="budget-cap">2,000</span> Neurons
              <span id="budget-pct" class="muted">(0%)</span>
            </div>
            <div class="meter-track"><div id="budget-bar" class="meter-fill" style="width:0%"></div></div>
            <small id="budget-meta" class="muted">รีเซ็ตทุกวัน 00:00 UTC (07:00 น. เวลาไทย)</small>
          </div>

          <form id="config-form" class="cfg-form">
            <div class="cfg-row">
              <label for="cfg-cap">เพดาน AI รายวัน (Neurons/วัน • สูงสุด 10,000)</label>
              <input id="cfg-cap" type="number" min="0" max="10000" step="100">
            </div>
            <div class="cfg-row">
              <label for="cfg-model">Workers AI Vision Model ID</label>
              <input id="cfg-model" type="text" list="vision-models">
              <datalist id="vision-models">
                <option value="@cf/meta/llama-4-scout-17b-16e-instruct"></option>
                <option value="@cf/meta/llama-3.2-11b-vision-instruct"></option>
                <option value="@cf/mistralai/mistral-small-3.1-24b-instruct"></option>
                <option value="@cf/qwen/qwen3.8-27b"></option>
              </datalist>
            </div>
            <div class="cfg-grid-3">
              <div class="cfg-row">
                <label for="cfg-est">จอง/ภาพ (Neurons)</label>
                <input id="cfg-est" type="number" min="1" max="500">
              </div>
              <div class="cfg-row">
                <label for="cfg-rl-h">ลิมิต/ชม./เครื่อง</label>
                <input id="cfg-rl-h" type="number" min="1" max="100">
              </div>
              <div class="cfg-row">
                <label for="cfg-rl-d">ลิมิต/วัน/เครื่อง</label>
                <input id="cfg-rl-d" type="number" min="1" max="500">
              </div>
            </div>
            <div class="cfg-actions">
              <button type="submit" class="btn-primary">💾 บันทึกการตั้งค่า</button>
              <button type="button" id="btn-kill-switch" class="btn-danger">⛔ Emergency Kill Switch</button>
            </div>
          </form>
        </article>

        <!-- Active Datasets & Resource Usage -->
        <article class="adm-card">
          <h3>📦 สถานะฐานข้อมูล &amp; ทรัพยากร D1</h3>
          <div id="overview-datasets" class="status-list"></div>
          <hr class="sep">
          <h4>D1 Storage &amp; Rows</h4>
          <div id="overview-resources" class="status-list"></div>
        </article>
      </div>
    </section>

    <!-- TAB 2: ANALYTICS EXPLORER -->
    <section id="tab-analytics" class="tab-panel" hidden>
      <div class="section-head">
        <h2>Analytics &amp; พฤติกรรมการใช้งาน</h2>
        <div class="range-pills">
          <button type="button" class="range-btn" data-days="7">7 วัน</button>
          <button type="button" class="range-btn active" data-days="30">30 วัน</button>
          <button type="button" class="range-btn" data-days="90">90 วัน</button>
        </div>
      </div>

      <div class="disclaimer-box" id="analytics-disclaimer"></div>

      <article class="adm-card">
        <h3>📈 แนวโน้มการใช้งานรายวัน (Manual / OCR / AI)</h3>
        <div id="trend-chart" class="chart-box"></div>
      </article>

      <div class="two-col">
        <article class="adm-card">
          <h3>🔍 Top INS ที่ตรวจพบจากฉลาก (Detected)</h3>
          <div id="tbl-top-detected"></div>
        </article>
        <article class="adm-card">
          <h3>⌨️ Top INS ที่พิมพ์ค้นหาเอง (Searched)</h3>
          <div id="tbl-top-searched"></div>
        </article>
      </div>

      <div class="two-col">
        <article class="adm-card">
          <h3>🔗 INS Co-occurrence (พบร่วมกันในฉลากเดียว)</h3>
          <div id="tbl-cooccurrence"></div>
        </article>
        <article class="adm-card">
          <h3>🔻 Usage Funnel</h3>
          <div id="tbl-funnel"></div>
        </article>
      </div>

      <article class="adm-card">
        <h3>🔥 Usage Behavior Heatmap (วัน × ชั่วโมง เวลาไทย UTC+7)</h3>
        <div id="heatmap-grid" class="heatmap-wrap"></div>
      </article>

      <div class="two-col">
        <article class="adm-card">
          <h3>📣 Traffic Sources &amp; UTM Campaigns</h3>
          <div id="tbl-traffic"></div>
        </article>
        <article class="adm-card">
          <h3>❓ คำค้นที่ไม่พบผลลัพธ์ (กรอง PII แล้ว)</h3>
          <div id="tbl-not-found"></div>
        </article>
      </div>
    </section>

    <!-- TAB 3: DATABASE MANAGER -->
    <section id="tab-database" class="tab-panel" hidden>
      <div class="section-head">
        <h2>🗄️ Dataset Update Manager (แยกอิสระ TH / EN)</h2>
        <button type="button" id="btn-refresh-db" class="btn-sm">↻ รีเฟรช</button>
      </div>

      <div class="two-col">
        <article class="adm-card">
          <h3>🔗 แหล่งข้อมูลทางการ &amp; Offline Importer</h3>
          <ul class="source-links">
            <li><a href="https://alimentum.fda.moph.go.th/FDA_FOOD_MVC/Additive/Welcome" target="_blank" rel="noopener">🇹🇭 ฐานข้อมูลวัตถุเจือปนอาหาร กองอาหาร อย. (Alimentum)</a></li>
            <li><a href="https://food.fda.moph.go.th/food-law/food-additive/" target="_blank" rel="noopener">🇹🇭 กฎหมาย/ประกาศกระทรวงสาธารณสุข อย.</a></li>
            <li><a href="https://www.fao.org/gsfaonline/" target="_blank" rel="noopener">🌐 Codex Alimentarius GSFA Online / CXG 36-1989</a></li>
          </ul>
          <p class="muted small">💡 ขั้นตอนอัปเดต: ใช้ <code>npm run data:import-thai-fda</code> (หรือให้ AI สกัดไฟล์ PDF ทางการนอกระบบ) เป็น Draft JSON → อัปโหลดด้านขวาเพื่อตรวจ Diff → พิมพ์ <code>PUBLISH</code> เพื่ออนุมัติ (ระบบจะรักษาชั้น <code>editorial</code> ของเฮียไว้ไม่เขียนทับค่ะ)</p>
        </article>

        <article class="adm-card">
          <h3>⬆️ Upload Draft JSON (ตรวจ Schema + คำนวณ Diff)</h3>
          <form id="draft-upload-form" class="cfg-form">
            <div class="cfg-grid-2">
              <div class="cfg-row">
                <label for="draft-lang">ชุดฐานข้อมูล</label>
                <select id="draft-lang">
                  <option value="th">🇹🇭 Thai Dataset (th)</option>
                  <option value="en">🇬🇧 English Dataset (en)</option>
                </select>
              </div>
              <div class="cfg-row">
                <label for="draft-file">ไฟล์ Draft JSON (.json)</label>
                <input id="draft-file" type="file" accept=".json,application/json" required>
              </div>
            </div>
            <div class="cfg-row">
              <label for="draft-note">หมายเหตุแหล่งอ้างอิง (Source Reference)</label>
              <input id="draft-note" type="text" placeholder="เช่น อย. P468 V.03 หรือ Codex CXG 36-1989 Rev.2026">
            </div>
            <button type="submit" class="btn-primary">ตรวจสอบ &amp; สร้าง Diff Report</button>
          </form>
        </article>
      </div>

      <!-- Diff Review & Human Approval Panel -->
      <article id="diff-panel" class="adm-card diff-card" hidden>
        <div class="card-head">
          <h3>🔎 ผลตรวจทาน Diff ก่อนอนุมัติ Publish</h3>
          <span id="diff-draft-id" class="pill"></span>
        </div>
        <div id="diff-summary" class="diff-stats"></div>
        <div id="diff-details" class="diff-details"></div>
        <form id="publish-form" class="publish-bar">
          <input id="pub-version" type="text" placeholder="ชื่อเวอร์ชัน เช่น v0.4.0" required>
          <input id="pub-confirm" type="text" placeholder="พิมพ์ PUBLISH เพื่อยืนยัน" required>
          <button type="submit" class="btn-success">✅ อนุมัติ &amp; Publish</button>
        </form>
      </article>

      <div class="two-col">
        <article class="adm-card">
          <h3>🇹🇭 Thai Dataset — Version History &amp; Rollback</h3>
          <div id="versions-th"></div>
        </article>
        <article class="adm-card">
          <h3>🇬🇧 English Dataset — Version History &amp; Rollback</h3>
          <div id="versions-en"></div>
        </article>
      </div>

      <article class="adm-card">
        <h3>📝 Audit Log (ประวัติการอนุมัติ, Rollback และแก้ Config)</h3>
        <div id="tbl-audit"></div>
      </article>
    </section>

    <!-- TAB 4: FLEXIBLE REPORT BUILDER -->
    <section id="tab-reports" class="tab-panel" hidden>
      <div class="section-head">
        <h2>🧾 Flexible Report Builder (สำหรับวางแผนการตลาด &amp; งานเขียน)</h2>
      </div>

      <div class="two-col report-layout">
        <article class="adm-card">
          <h3>ตั้งค่าตัวกรองรายงาน</h3>
          <form id="report-form" class="cfg-form">
            <div class="cfg-grid-2">
              <div class="cfg-row"><label for="rep-from">ช่วงเวลาเริ่มต้น (TH)</label><input id="rep-from" type="date" required></div>
              <div class="cfg-row"><label for="rep-to">ถึงวันที่ (TH)</label><input id="rep-to" type="date" required></div>
            </div>
            <div class="cfg-grid-2">
              <div class="cfg-row"><label for="rep-cmp-from">เทียบช่วงก่อน (เริ่ม • ไม่บังคับ)</label><input id="rep-cmp-from" type="date"></div>
              <div class="cfg-row"><label for="rep-cmp-to">เทียบช่วงก่อน (ถึง)</label><input id="rep-cmp-to" type="date"></div>
            </div>
            <div class="cfg-grid-3">
              <div class="cfg-row">
                <label for="rep-lang">ภาษา</label>
                <select id="rep-lang"><option value="all">ทั้งหมด</option><option value="th">ไทย</option><option value="en">English</option></select>
              </div>
              <div class="cfg-row">
                <label for="rep-method">วิธีใช้งาน</label>
                <select id="rep-method">
                  <option value="all">ทั้งหมด</option>
                  <option value="manual_search">Manual Search</option>
                  <option value="label_ocr">Browser OCR</option>
                  <option value="label_ai">AI Fallback</option>
                  <option value="ai_quota_blocked">AI Quota Blocked</option>
                </select>
              </div>
              <div class="cfg-row">
                <label for="rep-device">อุปกรณ์</label>
                <select id="rep-device"><option value="all">ทั้งหมด</option><option value="mobile">Mobile</option><option value="tablet">Tablet</option><option value="desktop">Desktop</option></select>
              </div>
            </div>
            <div class="cfg-row">
              <label for="rep-ins">กรองเฉพาะเลข INS (คั่นด้วย , เช่น 330, 471, 621)</label>
              <input id="rep-ins" type="text" placeholder="ปล่อยว่าง = รวมทุกสาร">
            </div>
            <div class="cfg-grid-2">
              <div class="cfg-row"><label for="rep-utm-src">UTM Source</label><input id="rep-utm-src" type="text" placeholder="เช่น facebook, line"></div>
              <div class="cfg-row"><label for="rep-utm-cmp">UTM Campaign</label><input id="rep-utm-cmp" type="text" placeholder="ชื่อแคมเปญ"></div>
            </div>
            <div class="cfg-actions">
              <button type="submit" class="btn-primary">▶ รันรายงาน</button>
              <button type="button" id="btn-save-preset" class="btn-sm">⭐ บันทึก Preset</button>
            </div>
          </form>

          <hr class="sep">
          <h4>⭐ Saved Report Presets</h4>
          <div id="presets-list" class="presets-list"></div>
        </article>

        <article class="adm-card">
          <div class="card-head">
            <h3>ผลลัพธ์รายงาน</h3>
            <div class="export-btns">
              <button type="button" id="btn-export-csv" class="btn-sm" disabled>⬇ Export CSV</button>
              <button type="button" id="btn-export-json" class="btn-sm" disabled>⬇ Export JSON</button>
            </div>
          </div>
          <div id="report-output" class="report-output">
            <p class="muted">เลือกช่วงเวลาและตัวกรองด้านซ้าย แล้วกด "▶ รันรายงาน"</p>
          </div>
        </article>
      </div>
    </section>
  </main>

  <script type="module" src="/inscheck/assets/admin.js"></script>
</body>
</html>`;
}
