// Server-Side Rendered (SSR) HTML pages for INS Check 2.0
// Crisp, high-contrast, minimal-text Gen-Z mobile-first app UI.

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function buildPageHeaders(isStaging = false) {
  return {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': isStaging ? 'no-store' : 'public, max-age=300',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(self), microphone=(), geolocation=(), payment=()',
    'content-security-policy': [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval' https://challenges.cloudflare.com https://cdn.jsdelivr.net",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' blob: data:",
      "connect-src 'self' https://challenges.cloudflare.com https://cdn.jsdelivr.net",
      "frame-src https://challenges.cloudflare.com",
      "worker-src 'self' blob: https://cdn.jsdelivr.net",
      "font-src 'self' data: https://fonts.gstatic.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join('; ')
  };
}

export function renderMainPage(env, initialQuery = '') {
  const isStaging = env.ENVIRONMENT === 'staging' || env.ALLOW_INDEXING !== 'true';
  const canonicalOrigin = (env.CANONICAL_ORIGIN || 'https://siripun.com').replace(/\/$/, '');
  const canonicalUrl = `${canonicalOrigin}/inscheck/`;
  const turnstileSiteKey = env.TURNSTILE_SITE_KEY || '';
  const robotsMeta = isStaging ? 'noindex, nofollow' : 'index, follow';

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: 'INS Check — เช็กเลข INS วัตถุเจือปนอาหาร (Siripun)',
        url: canonicalUrl,
        applicationCategory: 'HealthApplication',
        operatingSystem: 'All',
        inLanguage: ['th', 'en'],
        isAccessibleForFree: true,
        description: 'เช็กเลข INS หลังซองอาหารและสแกนฉลาก อ้างอิงฐานข้อมูล อย. ใช้งานฟรี ไม่เก็บรูปภาพ'
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'เลข INS หลังซองขนมคืออะไร?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'INS คือรหัสมาตรฐานสากลสำหรับวัตถุเจือปนอาหาร เช่น สารกันเสีย (INS 202), สารควบคุมความเป็นกรด (INS 330) หรืออิมัลซิไฟเออร์ (INS 471)'
            }
          },
          {
            '@type': 'Question',
            name: 'ถ่ายรูปฉลากแล้วเว็บเก็บรูปไว้ไหม?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'ไม่เก็บค่ะ โหมดสแกนทำงานบนเครื่องของคุณ 100% ส่วนโหมดผู้ช่วย AI ส่งอ่านชั่วคราวแล้วลบทิ้งทันที'
            }
          }
        ]
      }
    ]
  });

  const bootConfig = JSON.stringify({
    env: env.ENVIRONMENT || 'production',
    basePath: '/inscheck',
    turnstileSiteKey,
    initialQuery,
    donation: {
      enabled: true,
      lightning_address: 'donate@zapm.uk',
      lightning_uri: 'lightning:lnurl1dp68gurn8ghj77npwpkjuatt9uh8wetvdskkkmn0wahz7mrww4excup0v3hkuct5v5peuj57'
    }
  }).replaceAll('<', '\\u003c');

  const stagingPill = isStaging ? '<span class="staging-dot">STAGING</span>' : '';

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="only light">
  <meta name="theme-color" content="#ffffff">
  <title>INS Check — เช็กเลข INS หลังซองอาหาร | Siripun</title>
  <meta name="description" content="เช็กเลข INS วัตถุเจือปนอาหารหรือถ่ายรูปฉลากให้อ่านทันที อ้างอิงข้อมูล อย. ฟรี ไม่เก็บรูปภาพ">
  <meta name="robots" content="${robotsMeta}">
  <link rel="canonical" href="${canonicalUrl}">
  <link rel="icon" type="image/svg+xml" href="/inscheck/assets/favicon.svg">
  <link rel="icon" type="image/png" sizes="32x32" href="/inscheck/assets/favicon-32.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/inscheck/assets/apple-touch-icon.png">
  <meta property="og:type" content="website">
  <meta property="og:title" content="INS Check — เช็กเลข INS หลังซองอาหาร | Siripun">
  <meta property="og:description" content="พิมพ์เลข INS หรือถ่ายรูปฉลาก อ้างอิงข้อมูล อย. ฟรี ไม่เก็บรูปภาพ">
  <meta property="og:url" content="${canonicalUrl}">
  <meta property="og:image" content="${canonicalOrigin}/inscheck/assets/og-image.jpg">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Kanit:wght@700;800&family=Prompt:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/inscheck/assets/app.css">
  <script type="application/ld+json">${jsonLd}</script>
  <script src="/_h/ui.js" data-here-site="siripun" defer></script>
</head>
<body>
  <div class="app-frame">
    <header class="app-bar">
      <a href="https://siripun.com/" class="home-pill">siripun.com</a>
      ${stagingPill}
      <div class="lang-switch" role="group" aria-label="เลือกภาษา">
        <button type="button" id="btn-lang-th" class="lang-btn active" data-lang="th">TH</button>
        <button type="button" id="btn-lang-en" class="lang-btn" data-lang="en">EN</button>
      </div>
    </header>

    <main>
      <!-- Hero Banner + Solid Neon-Green Search Block -->
      <section class="hero-card" aria-label="ค้นหาเลข INS">
        <div class="hero-banner-wrap">
          <img src="/inscheck/assets/hero.jpg" alt="INS Check ตรวจสอบเลข INS วัตถุเจือปนอาหาร" class="hero-banner" width="1040" height="544">
        </div>
        <div class="hero-body">
          <div class="hero-top">
            <h1 id="hero-title">เช็กเลข INS</h1>
            <span id="ins-dataset-status" class="fda-chip">อย. • 392 สาร</span>
          </div>

          <form id="ins-search-form" class="search-pill" autocomplete="off">
            <input id="ins-input" type="text" inputmode="text" value="${escapeHtml(initialQuery)}" placeholder="พิมพ์เลข เช่น 330, 471, ผงชูรส">
            <button type="button" id="btn-clear-search" class="clear-x" aria-label="ล้าง" hidden>×</button>
            <button type="submit" id="btn-search" class="go-btn">เช็ก</button>
          </form>
        </div>
      </section>

      <!-- 4 Punchy Circular Action Buttons -->
      <section class="action-dock" aria-label="เมนูด่วน">
        <label class="dock-item">
          <span class="dock-circle pink">📷</span>
          <span id="txt-take-photo" class="dock-label">ถ่ายฉลาก</span>
          <input id="label-file-input" type="file" accept="image/*" capture="environment" hidden>
        </label>
        <label class="dock-item">
          <span class="dock-circle sky">🖼️</span>
          <span id="txt-pick-gallery" class="dock-label">อัลบั้ม</span>
          <input id="label-gallery-input" type="file" accept="image/*" hidden>
        </label>
        <button type="button" id="btn-toggle-popular" class="dock-item">
          <span class="dock-circle yellow">🔥</span>
          <span id="txt-popular" class="dock-label">ตัวฮิต</span>
        </button>
        <button type="button" id="btn-toggle-guide" class="dock-item">
          <span class="dock-circle violet">📖</span>
          <span id="txt-guide" class="dock-label">คู่มือ</span>
        </button>
      </section>

      <!-- Quick Popular Strip (Hidden until tapped) -->
      <section id="popular-drawer" class="pop-drawer" hidden>
        <div class="quick-chips">
          <button type="button" class="chip-sample" data-sample="330, 471, 621">330, 471, 621</button>
          <button type="button" class="chip-sample" data-sample="202, 211, 250">สารกันเสีย</button>
          <button type="button" class="chip-sample" data-sample="950, 951, 955">สารให้ความหวาน</button>
          <button type="button" class="chip-sample" data-sample="ผงชูรส, เลซิติน">ชื่อไทย</button>
        </div>
      </section>

      <!-- Scanner Workspace (Only appears after user picks/snaps a photo) -->
      <section id="crop-stage" class="scan-card" hidden>
        <div class="scan-head">
          <strong id="txt-crop-title">ครอบเฉพาะแถวส่วนประกอบ</strong>
          <button type="button" id="btn-reset-scan" class="text-btn">ปิด</button>
        </div>
        <div class="crop-viewport" id="crop-viewport">
          <canvas id="crop-canvas"></canvas>
          <div id="crop-box" class="crop-box" aria-label="กรอบครอบฉลาก">
            <div class="crop-handle nw" data-handle="nw"></div>
            <div class="crop-handle ne" data-handle="ne"></div>
            <div class="crop-handle sw" data-handle="sw"></div>
            <div class="crop-handle se" data-handle="se"></div>
          </div>
        </div>
        <div class="scan-btn-single">
          <button type="button" id="btn-run-ocr" class="btn-solid-green">⚡ สแกนฉลาก</button>
        </div>
        <div id="ocr-progress" class="status-pill info" hidden></div>
      </section>

      <!-- Review Stage (Only appears after scan; AI offered cleanly as fallback!) -->
      <section id="review-stage" class="scan-card" hidden>
        <div class="scan-head">
          <strong id="txt-review-title">เช็กรายการก่อนดูผล</strong>
          <span id="review-status-badge" class="status-tag"></span>
        </div>
        <p id="review-status-note" class="mini-note"></p>
        <div class="review-split">
          <img id="review-crop-preview" class="review-thumb" alt="ภาพฉลากที่ครอป">
          <div class="review-right">
            <div id="review-chips" class="review-chips"></div>
            <div class="add-row">
              <input id="review-add-input" type="text" placeholder="เพิ่มเลข เช่น 330">
              <button type="button" id="btn-review-add" class="btn-light">+ เพิ่ม</button>
            </div>
          </div>
        </div>
        <div class="review-actions">
          <button type="button" id="btn-review-search" class="btn-solid-black">ดูผลจาก อย.</button>
          <button type="button" id="btn-fallback-ai" class="btn-solid-violet" hidden>✨ สแกนไม่ครบ? ใช้ตัวช่วยอ่านฉลาก</button>
          <button type="button" id="btn-subtle-ai" class="ai-subtle-link" hidden>อ่านตกหล่น? ลองให้ตัวช่วยอ่านเพิ่ม</button>
        </div>

        <div id="ai-consent-box" class="ai-box" hidden>
          <p class="ai-line">🔒 <strong>ไม่เก็บรูปภาพ</strong> — ส่งอ่านชั่วคราวแล้วลบทิ้งทันที</p>
          <div id="turnstile-container" class="turnstile-wrap"></div>
          <div id="ai-progress" class="status-pill info" hidden></div>
          <div class="ai-btn-row">
            <button type="button" id="btn-confirm-ai" class="btn-solid-violet">ยืนยันให้อ่านฉลาก</button>
            <button type="button" id="btn-cancel-ai" class="btn-light">ยกเลิก</button>
          </div>
        </div>
      </section>

      <!-- Results Area -->
      <div id="ins-summary" class="summary-strip" hidden></div>
      <section id="ins-results" class="results-list" aria-live="polite"></section>

      <!-- Collapsible Guide & FAQ (Clean screen, full SEO indexability) -->
      <details id="guide-drawer" class="clean-drawer">
        <summary>📖 กลุ่มเลข INS &amp; คำถามที่พบบ่อย</summary>
        <div class="drawer-body">
          <div class="cat-grid">
            <div class="cat-box pink"><b>100–199</b><span>สีผสมอาหาร</span></div>
            <div class="cat-box violet"><b>200–299</b><span>สารกันเสีย</span></div>
            <div class="cat-box green"><b>300–399</b><span>กันหืน / กรด</span></div>
            <div class="cat-box sky"><b>400–499</b><span>อิมัลซิไฟเออร์</span></div>
            <div class="cat-box yellow"><b>600–699</b><span>ชูรส / แต่งรส</span></div>
            <div class="cat-box orange"><b>900–999</b><span>สารให้ความหวาน</span></div>
          </div>
          <p class="faq-p"><strong>ไม่เจอเลข INS = ไม่มีสารปรุงแต่ง?</strong> ไม่เสมอไปค่ะ บางยี่ห้อเขียนเป็นชื่อสารไทยโดยไม่ใส่เลข ลองใช้ AI แกะหรือพิมพ์ชื่อสารเช็กได้ค่ะ</p>
          <p class="faq-p"><strong>เก็บรูปฉลากไหม?</strong> ไม่เก็บค่ะ โหมดสแกนทำงานในเครื่อง 100% โหมด AI อ่านชั่วคราวแล้วลบทิ้งทันที (<a href="/inscheck/privacy/">นโยบายความเป็นส่วนตัว</a>)</p>
        </div>
      </details>

      <!-- Ultra-Clean Minimal Footer -->
      <footer class="mini-footer">
        <div class="fda-line" id="credit-version">ข้อมูลอ้างอิง: สำนักงานคณะกรรมการอาหารและยา (อย.) • เพื่อการศึกษาเบื้องต้น</div>
        <div class="brand-credit-line">inscheck v2.0 by <a href="https://siripun.com/">siripun.com</a></div>
        <div class="donate-invite-line">ช่วยสนับสนุนค่า server ด้วย Bitcoin Lightning ได้ที่นี่</div>
        <div class="footer-row">
          <button type="button" id="btn-lightning-wallet" class="ln-pill">⚡ Bitcoin Lightning</button>
          <button type="button" id="btn-lightning-copy" class="link-btn">คัดลอก address</button>
        </div>
        <div class="pp-row">
          <button type="button" id="btn-promptpay-open" class="pp-square-btn">
            <span class="pp-sq-icon" aria-hidden="true">📲</span>
            <span class="pp-sq-title">ส่งเงินสนับสนุน</span>
            <span class="pp-sq-title">ผ่าน PromptPay</span>
          </button>
        </div>
        <div class="footer-row">
          <a href="/inscheck/privacy/" class="link-btn">🔒 ความเป็นส่วนตัว &amp; PDPA</a>
        </div>
      </footer>
    </main>
  </div>

  <!-- PromptPay QR Modal -->
  <div id="promptpay-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="pp-modal-title" hidden>
    <div class="modal-card">
      <div class="modal-head">
        <strong id="pp-modal-title">📲 สนับสนุนผ่าน PromptPay</strong>
        <button type="button" id="btn-promptpay-close" class="clear-x" aria-label="ปิด">×</button>
      </div>
      <div class="pp-qr-wrap">
        <div class="pp-banner">THAI QR PROMPTPAY</div>
        <img src="/inscheck/assets/promptpay-qr.png" alt="Thai QR PromptPay สำหรับสนับสนุน Siripun INS Check" class="pp-qr-img" width="240" height="240">
      </div>
      <p class="pp-hint">สแกนจ่ายตามสะดวก หรือกดบันทึกรูปแล้วเปิดแอปธนาคารสแกนจากอัลบั้มได้เลยค่ะ</p>
      <div class="pp-actions">
        <a href="/inscheck/assets/promptpay-qr.png" download="siripun-promptpay-qr.png" class="btn-solid-green">💾 บันทึกรูป QR</a>
        <button type="button" id="btn-promptpay-done" class="btn-light">ปิด</button>
      </div>
    </div>
  </div>

  <script id="inscheck-boot" type="application/json">${bootConfig}</script>
  ${turnstileSiteKey ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" async defer></script>' : ''}
  <script type="module" src="/inscheck/assets/app.js"></script>
</body>
</html>`;
}

export function renderPrivacyPage(env) {
  const isStaging = env.ENVIRONMENT === 'staging' || env.ALLOW_INDEXING !== 'true';
  const canonicalOrigin = (env.CANONICAL_ORIGIN || 'https://siripun.com').replace(/\/$/, '');
  const robotsMeta = isStaging ? 'noindex, nofollow' : 'index, follow';

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="only light">
  <meta name="theme-color" content="#ffffff">
  <title>นโยบายความเป็นส่วนตัว &amp; PDPA — INS Check | Siripun</title>
  <meta name="robots" content="${robotsMeta}">
  <link rel="canonical" href="${canonicalOrigin}/inscheck/privacy/">
  <link rel="icon" type="image/svg+xml" href="/inscheck/assets/favicon.svg">
  <link rel="icon" type="image/png" sizes="32x32" href="/inscheck/assets/favicon-32.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/inscheck/assets/apple-touch-icon.png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Kanit:wght@700;800&family=Prompt:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/inscheck/assets/app.css">
  <script src="/_h/ui.js" data-here-site="siripun" defer></script>
</head>
<body>
  <div class="app-frame">
    <header class="app-bar">
      <a href="/inscheck/" class="icon-pill">←</a>
      <div class="brand-mark"><span class="brand-ins">INS</span><span class="brand-check">CHECK</span></div>
      <span style="width:38px"></span>
    </header>
    <main>
      <article class="scan-card privacy-doc">
        <h1>🔒 ความเป็นส่วนตัว &amp; PDPA</h1>
        <p><strong>ไม่เก็บรูปภาพ (Zero Image Storage):</strong></p>
        <ul>
          <li>โหมดสแกนเร็วทำงานบนเครื่องของคุณ 100% ไม่ส่งรูปไปเซิร์ฟเวอร์</li>
          <li>โหมด AI ส่งรูปที่ครอบไปอ่านชั่วคราวผ่าน Cloudflare Workers AI (Zero Data Retention) แล้วลบทิ้งทันที ไม่เก็บรูปและไม่นำไปเทรนโมเดล</li>
        </ul>
        <p><strong>สถิติไม่ระบุตัวตน:</strong> เก็บเฉพาะเลข INS ที่ค้นหา วัน-เวลา วิธีใช้ และอุปกรณ์ เพื่อพัฒนาเครื่องมือ ไม่เก็บ IP จริงหรือข้อมูลส่วนตัว</p>
        <p><strong>หมายเหตุ:</strong> ข้อมูลอ้างอิงจาก อย. เพื่อการศึกษาเบื้องต้น ไม่ใช่คำแนะนำทางการแพทย์หรือกฎหมาย</p>
        <a href="/inscheck/" class="btn-solid-black" style="margin-top:0.8rem;display:inline-flex">← กลับหน้าเช็ก INS</a>
      </article>
    </main>
  </div>
</body>
</html>`;
}

export function renderSitemapXml(env) {
  const canonicalOrigin = (env.CANONICAL_ORIGIN || 'https://siripun.com').replace(/\/$/, '');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${canonicalOrigin}/inscheck/</loc>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${canonicalOrigin}/inscheck/privacy/</loc>
    <changefreq>monthly</changefreq>
    <priority>0.3</priority>
  </url>
</urlset>`;
}
