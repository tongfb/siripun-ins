// INS Check 2.0 — Client Application (Minimalist Gen-Z Pop UX)
// Zero Image Storage: Browser OCR runs 100% locally; AI Fallback sends resized cropped image only on opt-in.

const BOOT = JSON.parse(document.getElementById('inscheck-boot')?.textContent || '{}');
const BASE_PATH = BOOT.basePath || '/inscheck';

const UI_COPY = {
  th: {
    heroTitle: 'เช็กเลข INS',
    placeholder: 'พิมพ์เลข เช่น 330, 471, ผงชูรส',
    btnSearch: 'เช็ก',
    takePhoto: 'ถ่ายฉลาก',
    pickGallery: 'อัลบั้ม',
    popular: 'ตัวฮิต',
    guide: 'คู่มือ',
    cropTitle: 'ครอบเฉพาะแถวส่วนประกอบ',
    reviewTitle: 'เช็กรายการก่อนดูผล',
    btnOcr: '⚡ สแกนฉลาก',
    btnReviewSearch: 'ดูผลจาก อย.'
  },
  en: {
    heroTitle: 'Check INS Labels',
    placeholder: 'Type 330, 471, E621, MSG...',
    btnSearch: 'Go',
    takePhoto: 'Camera',
    pickGallery: 'Album',
    popular: 'Popular',
    guide: 'Guide',
    cropTitle: 'Crop around ingredients',
    reviewTitle: 'Review before check',
    btnOcr: '⚡ Scan Label',
    btnReviewSearch: 'Check Database'
  }
};

const SESSION_ID = (() => {
  try {
    const existing = sessionStorage.getItem('ins_ephemeral_session');
    if (existing) return existing;
    const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).slice(0, 36);
    sessionStorage.setItem('ins_ephemeral_session', id);
    return id;
  } catch {
    return String(Date.now());
  }
})();

const UTM = (() => {
  const sp = new URLSearchParams(window.location.search);
  let refHost = '';
  try {
    if (document.referrer) {
      const r = new URL(document.referrer);
      if (r.hostname !== window.location.hostname) refHost = r.hostname;
    }
  } catch {}
  return {
    utm_source: sp.get('utm_source') || '',
    utm_medium: sp.get('utm_medium') || '',
    utm_campaign: sp.get('utm_campaign') || '',
    ref_host: refHost
  };
})();

const state = {
  lang: 'th',
  manifest: null,
  manifestPromise: null,
  datasets: { th: null, en: null },
  datasetPromises: { th: null, en: null },
  indexes: { th: null, en: null },
  lastRawQuery: BOOT.initialQuery || '',
  lastRenderedSignature: '',
  langSwitchSeq: 0,
  searchSeq: 0,
  busyOcr: false,
  busyAi: false,
  ocrWorker: null,
  sourceImage: null,
  crop: { x: 0.08, y: 0.2, w: 0.84, h: 0.55 },
  croppedDataUrl: null,
  reviewItems: [],
  lastScanMethod: 'ocr',
  lastScanStatus: 'na',
  turnstileWidgetId: null,
  turnstileToken: '',
  tesseractPromise: null
};

const escapeHtml = (v = '') => String(v)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#039;');

const canonicalInsCode = (raw) => String(raw || '')
  .trim()
  .replace(/^(?:INS|E)\s*/i, '')
  .replace(/\s+/g, '')
  .replace(/\(([IVX]+)\)/gi, (_, r) => `(${r.toLowerCase()})`)
  .replace(/^(\d{2,4})([A-Z])/, (_, n, c) => `${n}${c.toLowerCase()}`);

const lookupKey = (v) => String(v ?? '')
  .toLowerCase()
  .replace(/^(?:ins|e)\s*/i, '')
  .replace(/\s+/g, '')
  .replace(/[()[\]]/g, '');

function applyUiLanguage(lang) {
  const c = UI_COPY[lang] || UI_COPY.th;
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  set('hero-title', c.heroTitle);
  set('btn-search', c.btnSearch);
  set('txt-take-photo', c.takePhoto);
  set('txt-pick-gallery', c.pickGallery);
  set('txt-popular', c.popular);
  set('txt-guide', c.guide);
  set('txt-crop-title', c.cropTitle);
  set('txt-review-title', c.reviewTitle);
  set('btn-run-ocr', c.btnOcr);
  set('btn-review-search', c.btnReviewSearch);
  const input = document.getElementById('ins-input');
  if (input) input.placeholder = c.placeholder;
}

function roleColorClass(text = '') {
  const t = String(text).toLowerCase();
  if (/สี|colour|color/.test(t)) return 'pink';
  if (/กันเสีย|preserv|กันบูด/.test(t)) return 'violet';
  if (/อิมัลซิ|คงตัว|ข้นเหนียว|emulsif|stabil|thick|gelling/.test(t)) return 'sky';
  if (/ชูรส|ปรุงแต่งรส|หวาน|flavour|flavor|sweet/.test(t)) return 'yellow';
  return '';
}

function syncClearButton() {
  const input = document.getElementById('ins-input');
  const clearBtn = document.getElementById('btn-clear-search');
  if (input && clearBtn) clearBtn.hidden = !input.value.trim();
}

function parseUserTerms(raw) {
  const text = String(raw || '').trim();
  if (!text) return [];
  const chunks = text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  const terms = [];
  const seen = new Set();

  for (const chunk of chunks) {
    const codeOnlyCheck = chunk.replace(/(?:(?:INS|E)\s*)?\d{2,4}(?:\s*[a-z](?:\s*\([ivx]+\))?|\s*\([ivx]+\))?/gi, '').trim();
    if (!codeOnlyCheck) {
      const matches = chunk.match(/(?:(?:INS|E)\s*)?\d{2,4}(?:\s*[a-z](?:\s*\([ivx]+\))?|\s*\([ivx]+\))?/gi) || [];
      for (const m of matches) {
        const code = canonicalInsCode(m);
        const key = `ins:${lookupKey(code)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        terms.push({ type: 'ins', raw: code, code });
      }
    } else {
      const key = `text:${chunk.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const singleCode = chunk.match(/^(?:(?:INS|E)\s*)?(\d{2,4}(?:\s*[a-z](?:\s*\([ivx]+\))?|\s*\([ivx]+\))?)$/i);
      if (singleCode) {
        const code = canonicalInsCode(singleCode[1]);
        terms.push({ type: 'ins', raw: code, code });
      } else {
        terms.push({ type: 'text', raw: chunk, code: null });
      }
    }
  }
  return terms;
}

function buildDatasetIndex(dataset) {
  const byExact = new Map();
  const byParent = new Map();
  const searchEntries = [];

  for (const rec of dataset.records || []) {
    const k = lookupKey(rec.canonical_ins_code);
    byExact.set(k, rec);
    if (rec.e_number) byExact.set(lookupKey(rec.e_number), rec);

    const parent = rec.parent_ins_code;
    if (parent) {
      if (!byParent.has(parent)) byParent.set(parent, []);
      byParent.get(parent).push(rec);
    }

    const haystack = [
      rec.canonical_ins_code,
      rec.e_number || '',
      rec.official?.name_th || '',
      rec.official?.name_en || '',
      ...(rec.official?.synonyms || []),
      ...(rec.editorial?.aliases || [])
    ].filter(Boolean).map((s) => s.toLowerCase());

    searchEntries.push({ rec, haystack });
  }
  return { byExact, byParent, searchEntries };
}

function resolveTerm(term, index) {
  if (!index) return { matched: [], matchType: 'none' };
  if (term.type === 'ins' && term.code) {
    const exact = index.byExact.get(lookupKey(term.code));
    if (exact) return { matched: [exact], matchType: 'exact' };
    const baseNum = term.code.match(/^(\d{2,4})$/)?.[1];
    if (baseNum && index.byParent.has(baseNum)) {
      return { matched: index.byParent.get(baseNum), matchType: 'parent_group' };
    }
    return { matched: [], matchType: 'none' };
  }

  const needle = term.raw.toLowerCase().trim();
  if (needle.length < 2) return { matched: [], matchType: 'none' };
  const exactName = [];
  const partialName = [];
  for (const entry of index.searchEntries) {
    if (entry.haystack.some((h) => h === needle)) exactName.push(entry.rec);
    else if (entry.haystack.some((h) => h.includes(needle))) partialName.push(entry.rec);
  }
  const found = exactName.length ? exactName : partialName.slice(0, 6);
  return { matched: found, matchType: found.length ? 'name' : 'none' };
}

// --- Silent Anonymous Telemetry ---
function sendFunnel(step, metaCode = null) {
  try {
    fetch(`${BASE_PATH}/api/funnel`, {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ step, lang: state.lang, session_id: SESSION_ID, meta_code: metaCode })
    }).catch(() => {});
  } catch {}
}

function sendUsageEvent(payload) {
  try {
    fetch(`${BASE_PATH}/api/events`, {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        lang: state.lang,
        dataset_ver: state.datasets[state.lang]?.dataset_version || 'unknown',
        session_id: SESSION_ID,
        ...UTM,
        ...payload
      })
    }).catch(() => {});
  } catch {}
}

// --- Dataset Loading ---
async function ensureDataset(lang) {
  if (state.datasets[lang]) {
    if (state.lang === lang) updateDatasetHeader(lang);
    return state.datasets[lang];
  }
  if (state.datasetPromises[lang]) return state.datasetPromises[lang];

  state.datasetPromises[lang] = (async () => {
    try {
      if (!state.manifest) {
        if (!state.manifestPromise) {
          state.manifestPromise = fetch(`${BASE_PATH}/data/manifest.json`).then((r) => {
            if (!r.ok) throw new Error('manifest-load-failed');
            return r.json();
          });
        }
        state.manifest = await state.manifestPromise;
      }
      const entry = state.manifest.datasets?.[lang];
      if (!entry) throw new Error(`missing-manifest-${lang}`);

      const dRes = await fetch(`${BASE_PATH}/data/${entry.data_path}`);
      if (!dRes.ok) throw new Error(`dataset-load-failed-${lang}`);
      const data = await dRes.json();

      state.datasets[lang] = data;
      state.indexes[lang] = buildDatasetIndex(data);
      if (state.lang === lang) updateDatasetHeader(lang);
      return data;
    } catch (err) {
      state.datasetPromises[lang] = null;
      if (!state.manifest) state.manifestPromise = null;
      throw err;
    }
  })();
  return state.datasetPromises[lang];
}

function updateDatasetHeader(lang) {
  const data = state.datasets[lang];
  if (!data) return;
  const statusEl = document.getElementById('ins-dataset-status');
  const creditVer = document.getElementById('credit-version');
  if (statusEl) {
    statusEl.textContent = lang === 'th' ? `อย. • ${data.record_count} สาร` : `FDA • ${data.record_count}`;
  }
  if (creditVer) {
    creditVer.textContent = `อ้างอิง อย. (${data.source_database_version}) • ข้อมูลเบื้องต้น ไม่ใช่คำแนะนำทางการแพทย์`;
  }
}

// --- Crisp Result Cards ---
function renderRecordCard(rec, lang) {
  const off = rec.official || {};
  const ed = rec.editorial || {};
  const primaryName = lang === 'th' ? (off.name_th || off.name_en) : off.name_en;
  const secondaryName = lang === 'th' ? off.name_en : (off.name_th || '');

  const primaryRolesList = lang === 'th'
    ? (off.functional_classes_th?.length ? off.functional_classes_th : off.functional_classes_en || [])
    : (off.functional_classes_en?.length ? off.functional_classes_en : off.functional_classes_th || []);

  const rolesHtml = primaryRolesList.length
    ? primaryRolesList.map((x) => `<span class="role-pill">${escapeHtml(x)}</span>`).join('')
    : `<span class="role-pill soft">${lang === 'th' ? 'ไม่ระบุหน้าที่ในฐานปัจจุบัน' : 'Role not specified'}</span>`;

  const allSynonyms = [...new Set([...(off.synonyms || []), ...(ed.aliases || [])])];
  const extraLines = [];
  if (lang === 'th' && off.functional_classes_en?.length) {
    extraLines.push(`<div><strong>EN:</strong> ${off.functional_classes_en.map(escapeHtml).join(', ')}</div>`);
  }
  if (allSynonyms.length) {
    extraLines.push(`<div><strong>${lang === 'th' ? 'ชื่ออื่น:' : 'Synonyms:'}</strong> ${allSynonyms.map(escapeHtml).join(', ')}</div>`);
  }
  if (off.jecfa) {
    extraLines.push(`<div><strong>JECFA (${escapeHtml(off.jecfa.evaluation_year ?? '')}):</strong> ADI ${escapeHtml(off.jecfa.adi ?? '-')} • CAS ${escapeHtml(off.jecfa.cas ?? '-')}</div>`);
  }

  const moreHtml = extraLines.length
    ? `<details class="more-info"><summary>+ ${lang === 'th' ? 'ดูชื่ออื่น / รายละเอียดเพิ่ม' : 'More details'}</summary><div class="more-info-body">${extraLines.join('')}</div></details>`
    : '';

  const warnHtml = off.source_warning
    ? `<div class="warning-strip">⚠ ${escapeHtml(off.source_warning)}</div>`
    : '';

  return `
    <article class="result-card" id="ins-${escapeHtml(rec.canonical_ins_code)}">
      <div class="result-top">
        <div class="code-badges">
          <span class="ins-pill">INS ${escapeHtml(rec.canonical_ins_code)}</span>
          ${rec.e_number ? `<span class="e-pill">${escapeHtml(rec.e_number)}</span>` : ''}
        </div>
        <span class="ok-tag ${off.source_warning ? 'warn' : ''}">${off.source_warning ? '⚠ มีหมายเหตุ' : (lang === 'th' ? '✓ อย.' : '✓ FDA')}</span>
      </div>
      <h3 class="result-name">${escapeHtml(primaryName)}</h3>
      ${secondaryName ? `<div class="result-en">${escapeHtml(secondaryName)}</div>` : ''}
      <div class="role-pills">${rolesHtml}</div>
      ${moreHtml}
      ${warnHtml}
    </article>`;
}

function renderMissingCard(term, lang) {
  const label = term.type === 'ins' ? `INS ${term.code}` : term.raw;
  return `
    <article class="result-card missing">
      <div class="result-top">
        <span class="ins-pill">${escapeHtml(label)}</span>
        <span class="ok-tag warn">${lang === 'th' ? 'ไม่พบในฐาน อย.' : 'Not found'}</span>
      </div>
      <div class="empty-hint">${lang === 'th' ? 'ลองเช็กเลขย่อย เช่น (i), a–d หรือค้นด้วยชื่อสารค่ะ' : 'Check suffix variants or search by name.'}</div>
    </article>`;
}

async function runSearch(rawQuery, { updateUrl = true, eventType = 'manual_search', detectMethod = 'manual', scanStatus = 'na', aiUsed = false, recordAnalytics = true, forceRender = false } = {}) {
  const mySeq = ++state.searchSeq;
  state.lastRawQuery = rawQuery;
  const terms = parseUserTerms(rawQuery);
  const resultsEl = document.getElementById('ins-results');
  const summaryEl = document.getElementById('ins-summary');

  if (!terms.length) {
    clearResults();
    return;
  }

  const targetLang = state.lang;
  const signature = `${targetLang}|${terms.map((t) => `${t.type}:${t.raw.toLowerCase()}`).join(',')}`;
  if (!forceRender && signature === state.lastRenderedSignature && eventType === 'manual_search') {
    return;
  }

  await ensureDataset(targetLang);
  if (mySeq !== state.searchSeq || targetLang !== state.lang) return;

  state.lastRenderedSignature = signature;
  const index = state.indexes[targetLang];
  const htmlParts = [];
  const analyticsItems = [];
  const notFoundTerms = [];
  const renderedIds = new Set();

  for (const term of terms) {
    const { matched, matchType } = resolveTerm(term, index);
    if (matched.length > 0) {
      if (matchType === 'parent_group') {
        htmlParts.push(`<div class="parent-note">INS ${escapeHtml(term.code)} มี ${matched.length} ชนิดย่อย</div>`);
      }
      for (const rec of matched) {
        if (!renderedIds.has(rec.canonical_ins_code)) {
          renderedIds.add(rec.canonical_ins_code);
          htmlParts.push(renderRecordCard(rec, targetLang));
        }
        analyticsItems.push({ code: rec.canonical_ins_code, method: detectMethod, is_found: true });
      }
    } else {
      htmlParts.push(renderMissingCard(term, targetLang));
      if (term.type === 'ins' && term.code) {
        analyticsItems.push({ code: term.code, method: detectMethod, is_found: false });
      } else {
        notFoundTerms.push(term.raw);
      }
    }
  }

  resultsEl.innerHTML = htmlParts.join('');
  summaryEl.textContent = targetLang === 'th'
    ? `พบ ${renderedIds.size} สาร`
    : `Found ${renderedIds.size}`;
  summaryEl.hidden = false;

  if (updateUrl) {
    try {
      const url = new URL(window.location.href);
      const nextQ = terms.map((t) => t.raw).join(',');
      if (url.searchParams.get('q') !== nextQ) {
        url.searchParams.set('q', nextQ);
        history.replaceState(null, '', url);
      }
    } catch {}
  }

  if (recordAnalytics) {
    sendUsageEvent({
      event_type: eventType,
      scan_status: scanStatus,
      ai_used: aiUsed,
      ins_items: analyticsItems,
      not_found_terms: notFoundTerms
    });
    sendFunnel('result_viewed', eventType);
  }
}

function closeScanWorkspace() {
  state.sourceImage = null;
  state.reviewItems = [];
  state.croppedDataUrl = null;
  hideProgress();
  const cropStage = document.getElementById('crop-stage');
  const reviewStage = document.getElementById('review-stage');
  const aiBox = document.getElementById('ai-consent-box');
  const f1 = document.getElementById('label-file-input');
  const f2 = document.getElementById('label-gallery-input');
  if (cropStage) cropStage.hidden = true;
  if (reviewStage) reviewStage.hidden = true;
  if (aiBox) aiBox.hidden = true;
  if (f1) f1.value = '';
  if (f2) f2.value = '';
}

function clearResults({ clearInput = false } = {}) {
  state.lastRawQuery = '';
  state.lastRenderedSignature = '';
  const resultsEl = document.getElementById('ins-results');
  const summaryEl = document.getElementById('ins-summary');
  if (resultsEl) resultsEl.innerHTML = '';
  if (summaryEl) summaryEl.hidden = true;
  if (clearInput) {
    const inputEl = document.getElementById('ins-input');
    if (inputEl) inputEl.value = '';
    syncClearButton();
  }
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('q')) {
      url.searchParams.delete('q');
      history.replaceState(null, '', url);
    }
  } catch {}
}

// --- Image Loading & Interactive Crop ---
async function loadImageFile(file) {
  if (!file) return;
  clearResults();
  document.getElementById('popular-drawer').hidden = true;
  sendFunnel('scan_started');

  let bitmap = null;
  if (typeof createImageBitmap === 'function') {
    try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {}
  }
  if (!bitmap) {
    bitmap = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
      img.src = url;
    });
  }

  state.sourceImage = bitmap;
  state.crop = { x: 0.06, y: 0.22, w: 0.88, h: 0.52 };
  renderCropCanvas();

  document.getElementById('crop-stage').hidden = false;
  document.getElementById('review-stage').hidden = true;
  document.getElementById('ai-consent-box').hidden = true;
  hideProgress();
  document.getElementById('crop-stage').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderCropCanvas() {
  const canvas = document.getElementById('crop-canvas');
  const img = state.sourceImage;
  if (!img || !canvas) return;
  const maxW = Math.min(460, window.innerWidth - 64);
  const scale = Math.min(1, maxW / img.width);
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  syncCropBoxDom();
}

function syncCropBoxDom() {
  const canvas = document.getElementById('crop-canvas');
  const box = document.getElementById('crop-box');
  if (!canvas || !box) return;
  box.style.left = `${state.crop.x * canvas.width}px`;
  box.style.top = `${state.crop.y * canvas.height}px`;
  box.style.width = `${state.crop.w * canvas.width}px`;
  box.style.height = `${state.crop.h * canvas.height}px`;
}

function setupCropInteractions() {
  const box = document.getElementById('crop-box');
  const canvas = document.getElementById('crop-canvas');
  if (!box || !canvas) return;

  let dragMode = null;
  let startX = 0;
  let startY = 0;
  let startCrop = null;

  box.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragMode = e.target.dataset.handle || 'move';
    startX = e.clientX;
    startY = e.clientY;
    startCrop = { ...state.crop };
    box.setPointerCapture(e.pointerId);
  });

  box.addEventListener('pointermove', (e) => {
    if (!dragMode || !startCrop) return;
    const rect = canvas.getBoundingClientRect();
    const dx = (e.clientX - startX) / rect.width;
    const dy = (e.clientY - startY) / rect.height;
    const minSize = 0.12;
    let { x, y, w, h } = startCrop;

    if (dragMode === 'move') {
      x = Math.max(0, Math.min(1 - w, x + dx));
      y = Math.max(0, Math.min(1 - h, y + dy));
    } else {
      if (dragMode.includes('e')) w = Math.max(minSize, Math.min(1 - x, w + dx));
      if (dragMode.includes('s')) h = Math.max(minSize, Math.min(1 - y, h + dy));
      if (dragMode.includes('w')) {
        const nx = Math.max(0, Math.min(x + w - minSize, x + dx));
        w = w + (x - nx);
        x = nx;
      }
      if (dragMode.includes('n')) {
        const ny = Math.max(0, Math.min(y + h - minSize, y + dy));
        h = h + (y - ny);
        y = ny;
      }
    }

    state.crop = { x, y, w, h };
    syncCropBoxDom();
  });

  const endDrag = () => { dragMode = null; startCrop = null; };
  box.addEventListener('pointerup', endDrag);
  box.addEventListener('pointercancel', endDrag);
}

function getCroppedCanvas({ maxWidth = 1024, minWidth = 0, maxUpscale = 3, preprocessOcr = false } = {}) {
  const img = state.sourceImage;
  const sx = Math.round(state.crop.x * img.width);
  const sy = Math.round(state.crop.y * img.height);
  const sw = Math.max(20, Math.round(state.crop.w * img.width));
  const sh = Math.max(20, Math.round(state.crop.h * img.height));

  let scale = Math.min(1, maxWidth / sw);
  if (minWidth > 0 && sw < minWidth) {
    scale = Math.min(maxUpscale, minWidth / sw, maxWidth / sw);
  }
  const dw = Math.max(20, Math.round(sw * scale));
  const dh = Math.max(20, Math.round(sh * scale));

  const out = document.createElement('canvas');
  out.width = dw;
  out.height = dh;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

  if (preprocessOcr) {
    // Lift dark curved-edge shadows gently (gamma < 1) + adaptive stretch so curved edges stay legible
    const imgData = ctx.getImageData(0, 0, dw, dh);
    const d = imgData.data;
    let minG = 255;
    let maxG = 0;
    const grays = new Uint8Array(dw * dh);
    for (let i = 0, p = 0; i < d.length; i += 4, p += 1) {
      const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      grays[p] = g;
      if (g < minG) minG = g;
      if (g > maxG) maxG = g;
    }
    const span = Math.max(40, maxG - minG);
    for (let i = 0, p = 0; i < d.length; i += 4, p += 1) {
      const norm = Math.max(0, Math.min(1, (grays[p] - minG) / span));
      // Mild shadow lift (gamma 0.82) keeps dark curved-left-edge text readable instead of crushing to black
      const lifted = Math.round(Math.pow(norm, 0.82) * 255);
      d[i] = d[i + 1] = d[i + 2] = lifted;
    }
    ctx.putImageData(imgData, 0, 0);
  }
  return out;
}

function showProgress(message, tone = 'info', targetId = 'ocr-progress') {
  const el = document.getElementById(targetId);
  if (!el) return;
  el.textContent = message;
  el.className = `status-pill ${tone}`;
  el.hidden = false;
}

function hideProgress() {
  const o = document.getElementById('ocr-progress');
  const a = document.getElementById('ai-progress');
  if (o) o.hidden = true;
  if (a) a.hidden = true;
}

// --- Stage 1: Reusable Local OCR Worker ---
async function loadTesseract() {
  if (window.Tesseract) return window.Tesseract;
  if (!state.tesseractPromise) {
    state.tesseractPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      script.onload = () => resolve(window.Tesseract);
      script.onerror = () => reject(new Error('tesseract-cdn-failed'));
      document.head.appendChild(script);
    });
  }
  return state.tesseractPromise;
}

function isValidInsNumberRange(code) {
  const m = String(code || '').match(/^(\d{3,4})(?:([a-h])(?:\([ivx]+\))?|\([ivx]+\))?$/i);
  if (!m) return false;
  const num = Number.parseInt(m[1], 10);
  return num >= 100 && num <= 1599;
}

function isKnownInLoadedDataset(code) {
  const index = state.indexes[state.lang] || state.indexes.th || state.indexes.en;
  if (!index) return true;
  if (index.byExact.has(lookupKey(code))) return true;
  const base = String(code).match(/^(\d{3,4})/)?.[1];
  return Boolean(base && index.byParent.has(base));
}

function extractInsFromOcrText(rawText) {
  const normalized = String(rawText || '').replace(/(?<![A-Za-z0-9])[1lI|]N[S5](?![A-Za-z])/gi, 'INS');
  const items = [];
  const seen = new Set();

  const insMatches = normalized.match(/(?<![A-Za-z0-9])INS\s*[-:.]?\s*(\d{3,4}(?:[a-h](?:\s*\([ivx]+\))?|\s*\([ivx]+\))?)(?![\d./a-zA-Z]|\s*(?:g|mg|ml|mcg|kg|kcal|%)\b)/gi) || [];
  for (const m of insMatches) {
    const code = canonicalInsCode(m.replace(/^INS\s*[-:.]?\s*/i, ''));
    if (!isValidInsNumberRange(code)) continue;
    const key = lookupKey(code);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ query: code, label: `INS ${code}`, confidence: isKnownInLoadedDataset(code) ? 'high' : 'low', method: 'ocr' });
  }

  // 2) Explicit standalone E-numbers including Roman suffixes ("E332(ii)", "E331(iii)", "E322(i)", "E150d")
  const eMatches = normalized.match(/(?<![A-Za-z0-9])E\s?-?\s?(\d{3,4}(?:[a-h](?:\s*\([ivx]+\))?|\s*\([ivx]+\))?)(?![\d./a-zA-Z]|\s*(?:g|mg|ml|mcg|kg|kcal|%)\b)/gi) || [];
  for (const m of eMatches) {
    const code = canonicalInsCode(m.replace(/^E\s?-?\s?/i, ''));
    if (!isValidInsNumberRange(code) || !isKnownInLoadedDataset(code)) continue;
    const key = lookupKey(code);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ query: code, label: `INS ${code}`, confidence: 'high', method: 'ocr' });
  }

  // 3) Comma-separated INS list right after "INS <num>" within the SAME parenthesis/clause (stop at ), ], ., ;, newline!)
  // Prevents "(INS 428) 100%" from leaking into "100%" even if OCR misreads "%"!
  const listRegions = normalized.match(/(?<![A-Za-z0-9])INS\s*[-:.]?\s*\d{3,4}(?:[a-h](?:\s*\([ivx]+\))?|\s*\([ivx]+\))?(?:\s*,\s*(?:INS\s*)?\d{3,4}(?:[a-h](?:\s*\([ivx]+\))?|\s*\([ivx]+\))?)+/gi) || [];
  for (const region of listRegions) {
    const nums = region.match(/(?<![\d./])\b\d{3,4}(?:[a-h](?:\s*\([ivx]+\))?|\s*\([ivx]+\))?\b(?![\d./a-zA-Z]|\s*(?:g|mg|ml|mcg|kg|kcal|%)\b)/gi) || [];
    for (const n of nums) {
      const code = canonicalInsCode(n);
      if (!isValidInsNumberRange(code) || !isKnownInLoadedDataset(code)) continue;
      const key = lookupKey(code);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({ query: code, label: `INS ${code}`, confidence: 'medium', method: 'ocr' });
    }
  }

  // 4) Parent-Child Deduplication: if a specific child like "322(i)" or "332(ii)" is already found, drop generic parent "322"/"332"
  const childParents = new Set();
  for (const it of items) {
    const m = String(it.query).match(/^(\d{3,4})([a-h]|\([ivx]+\))/i);
    if (m) childParents.add(m[1]);
  }
  const dedupedItems = items.filter((it) => !(/^\d{3,4}$/.test(it.query) && childParents.has(it.query)));

  const alphaChars = (normalized.match(/[a-zA-Z0-9\u0E00-\u0E7F]/g) || []).length;
  let scanStatus = 'unreadable';
  if (dedupedItems.length > 0) scanStatus = 'found_ins';
  else if (alphaChars >= 12) scanStatus = 'readable_no_ins';
  return { scanStatus, items: dedupedItems };
}

async function getReusableOcrWorker() {
  if (state.ocrWorker) return state.ocrWorker;
  const Tesseract = await loadTesseract();
  state.ocrWorker = await Tesseract.createWorker('eng', 1, {
    logger: (m) => {
      if (state.busyOcr && m.status === 'recognizing text') {
        showProgress(`⚡ กำลังอ่านฉลาก… ${Math.round((m.progress || 0) * 100)}%`, 'info');
      }
    }
  });
  return state.ocrWorker;
}

async function runBrowserOcr() {
  if (!state.sourceImage || state.busyOcr || state.busyAi) return;
  state.busyOcr = true;
  clearResults();
  const btn = document.getElementById('btn-run-ocr');
  btn.disabled = true;
  document.getElementById('ai-consent-box').hidden = true;
  showProgress('⚡ กำลังสแกนบนเครื่องของคุณ…', 'info', 'ocr-progress');

  try {
    state.croppedDataUrl = getCroppedCanvas({ maxWidth: 900, preprocessOcr: false }).toDataURL('image/jpeg', 0.82);
    const ocrCanvas = getCroppedCanvas({ maxWidth: 1800, minWidth: 1400, maxUpscale: 3, preprocessOcr: true });
    const worker = await getReusableOcrWorker();
    const result = await worker.recognize(ocrCanvas);

    const { scanStatus, items } = extractInsFromOcrText(result?.data?.text || '');
    state.lastScanMethod = 'ocr';
    state.lastScanStatus = scanStatus;
    state.reviewItems = items;

    sendFunnel('ocr_done', scanStatus);
    hideProgress();
    openReviewStage(scanStatus, 'ocr');
  } catch (err) {
    console.error('[INS Check OCR]', err);
    state.ocrWorker = null;
    state.lastScanMethod = 'ocr';
    state.lastScanStatus = 'unreadable';
    state.reviewItems = [];
    hideProgress();
    openReviewStage('unreadable', 'ocr');
  } finally {
    state.busyOcr = false;
    btn.disabled = false;
  }
}

// --- Stage 2: Opt-in AI Fallback ---
function openAiConsent() {
  if (!state.sourceImage) return;
  document.getElementById('ai-consent-box').hidden = false;
  if (BOOT.turnstileSiteKey && window.turnstile) {
    const container = document.getElementById('turnstile-container');
    if (state.turnstileWidgetId !== null) {
      try { window.turnstile.reset(state.turnstileWidgetId); } catch {}
    } else {
      container.innerHTML = '';
      state.turnstileWidgetId = window.turnstile.render(container, {
        sitekey: BOOT.turnstileSiteKey,
        callback: (token) => { state.turnstileToken = token; },
        'expired-callback': () => { state.turnstileToken = ''; }
      });
    }
  }
}

async function runAiFallback() {
  if (!state.sourceImage || state.busyAi || state.busyOcr) return;
  if (BOOT.turnstileSiteKey && !state.turnstileToken) {
    showProgress('ติ๊กยืนยันด้านบนก่อนให้อ่านฉลากนะคะ', 'warn', 'ai-progress');
    return;
  }

  state.busyAi = true;
  clearResults();
  const btn = document.getElementById('btn-confirm-ai');
  const ocrBtn = document.getElementById('btn-run-ocr');
  btn.disabled = true;
  ocrBtn.disabled = true;
  sendFunnel('ai_requested');
  showProgress('✨ กำลังช่วยแกะฉลาก (ไม่เก็บรูป)…', 'info', 'ai-progress');

  try {
    const dataUrl = getCroppedCanvas({ maxWidth: 1280, preprocessOcr: false }).toDataURL('image/jpeg', 0.84);
    state.croppedDataUrl = dataUrl;

    const res = await fetch(`${BASE_PATH}/api/ai-extract`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mime_type: 'image/jpeg',
        image_base64: dataUrl.split(',')[1],
        turnstile_token: state.turnstileToken,
        lang: state.lang,
        session_id: SESSION_ID,
        dataset_ver: state.datasets[state.lang]?.dataset_version || 'unknown',
        ...UTM
      })
    });

    state.turnstileToken = '';
    if (state.turnstileWidgetId !== null && window.turnstile) {
      try { window.turnstile.reset(state.turnstileWidgetId); } catch {}
    }

    const data = await res.json();
    if (!res.ok || !data.ok) {
      const msg = state.lang === 'th' ? (data.message_th || 'ตัวช่วยอ่านฉลากพักชั่วคราว ลองพิมพ์เลขได้เลย') : (data.message_en || 'Smart reader unavailable right now.');
      if (res.status === 429) sendFunnel('ai_quota_blocked', data.error || 'quota');
      showProgress(msg, res.status === 429 ? 'warn' : 'error', 'ai-progress');
      return;
    }

    const aiItems = (data.items || []).map((it) => it.ins_code
      ? { query: it.ins_code, label: `INS ${it.ins_code}`, confidence: it.confidence || 'high', method: 'ai' }
      : { query: it.additive_name, label: it.additive_name, confidence: it.confidence || 'medium', method: 'ai' }
    );

    // Merge AI findings with any items already detected by Browser OCR (so AI NEVER drops items OCR already found!)
    const mergedMap = new Map();
    for (const existing of state.reviewItems || []) {
      const k = lookupKey(existing.query) || existing.query.toLowerCase();
      mergedMap.set(k, existing);
    }
    for (const item of aiItems) {
      const k = lookupKey(item.query) || item.query.toLowerCase();
      mergedMap.set(k, item);
    }
    // Parent-child deduplication across merged OCR + AI items (e.g. upgrade 160a -> 160a(i))
    const mergedAll = [...mergedMap.values()];
    const childParents = new Set();
    for (const it of mergedAll) {
      const q = String(it.query || '');
      const mNum = q.match(/^(\d{3,4})([a-h]|\([ivx]+\))/i);
      if (mNum) childParents.add(mNum[1].toLowerCase());
      const mSub = q.match(/^(\d{3,4}[a-h])\([ivx]+\)/i);
      if (mSub) childParents.add(mSub[1].toLowerCase());
    }
    const finalItems = mergedAll.filter((it) => !childParents.has(String(it.query || '').toLowerCase()));

    state.lastScanMethod = 'ai';
    state.lastScanStatus = finalItems.length ? 'found_ins' : (data.scan_status || 'unreadable');
    state.reviewItems = finalItems;

    document.getElementById('ai-consent-box').hidden = true;
    hideProgress();
    openReviewStage(state.lastScanStatus, 'ai');
  } catch (err) {
    console.error('[INS Check AI]', err);
    showProgress('เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้งค่ะ', 'error', 'ai-progress');
  } finally {
    state.busyAi = false;
    btn.disabled = false;
    ocrBtn.disabled = false;
  }
}

// --- Review Stage ---
function openReviewStage(scanStatus, sourceMethod) {
  const stage = document.getElementById('review-stage');
  const badge = document.getElementById('review-status-badge');
  const note = document.getElementById('review-status-note');
  document.getElementById('review-crop-preview').src = state.croppedDataUrl || '';

  const prominentAi = document.getElementById('btn-fallback-ai');
  const subtleAi = document.getElementById('btn-subtle-ai');
  const searchBtn = document.getElementById('btn-review-search');

  if (scanStatus === 'found_ins') {
    badge.textContent = sourceMethod === 'ai' ? '✨ อ่านพบรายการ' : '⚡ พบเลข INS';
    badge.className = 'status-tag';
    note.textContent = 'เทียบกับรูปซ้ายแล้วกด "ดูผลจาก อย." ได้เลย (สีเหลือง = ควรเช็กซ้ำ)';
    searchBtn.hidden = false;
    prominentAi.hidden = true;
    subtleAi.hidden = sourceMethod === 'ai';
  } else if (scanStatus === 'readable_no_ins') {
    badge.textContent = 'ไม่เจอเลข INS';
    badge.className = 'status-tag warn';
    note.textContent = 'อ่านฉลากได้แต่ไม่พบหมายเลข INS (อาจระบุเป็นชื่อสารไทยโดยไม่ใส่เลข) ลองกดใช้ตัวช่วยอ่านฉลากด้านล่างได้ค่ะ';
    searchBtn.hidden = false;
    prominentAi.hidden = sourceMethod === 'ai';
    subtleAi.hidden = true;
  } else {
    badge.textContent = 'ภาพไม่ชัด';
    badge.className = 'status-tag warn';
    note.textContent = 'ลองครอบกรอบให้แคบลง หรือกดใช้ตัวช่วยอ่านฉลากด้านล่างค่ะ';
    searchBtn.hidden = false;
    prominentAi.hidden = sourceMethod === 'ai';
    subtleAi.hidden = true;
  }

  renderReviewChips();
  stage.hidden = false;
  stage.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function renderReviewChips() {
  const wrap = document.getElementById('review-chips');
  if (!state.reviewItems.length) {
    wrap.innerHTML = '<span class="empty-hint">ยังไม่มีรายการ</span>';
    return;
  }
  wrap.innerHTML = state.reviewItems.map((item, idx) => `
    <span class="review-chip ${item.confidence === 'low' ? 'low' : ''}">
      <span>${escapeHtml(item.label)}${item.confidence === 'low' ? '?' : ''}</span>
      <button type="button" data-remove-idx="${idx}" aria-label="ลบ">×</button>
    </span>
  `).join('');
}

// --- Event Wiring ---
function wireEvents() {
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = btn.dataset.lang === 'en' ? 'en' : 'th';
      if (next === state.lang) return;
      const switchSeq = ++state.langSwitchSeq;
      state.lang = next;
      document.querySelectorAll('.lang-btn').forEach((b) => b.classList.toggle('active', b.dataset.lang === next));
      applyUiLanguage(next);
      try {
        await ensureDataset(next);
        if (switchSeq !== state.langSwitchSeq) return;
        if (state.lastRawQuery) {
          await runSearch(state.lastRawQuery, { updateUrl: false, recordAnalytics: false, forceRender: true });
        }
      } catch (err) {
        console.error('[INS Check Lang]', err);
      }
    });
  });

  document.getElementById('ins-search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = document.getElementById('ins-input').value;
    closeScanWorkspace();
    document.getElementById('popular-drawer').hidden = true;
    runSearch(raw, { updateUrl: true, eventType: 'manual_search', detectMethod: 'manual', scanStatus: 'na', aiUsed: false, forceRender: true });
  });

  document.getElementById('btn-clear-search').addEventListener('click', () => {
    closeScanWorkspace();
    clearResults({ clearInput: true });
    document.getElementById('ins-input').focus();
  });

  document.getElementById('ins-input').addEventListener('input', (e) => {
    syncClearButton();
    if (e.target.value.trim()) {
      // User switched to typing a manual query -> dismiss old scanned image & review box immediately
      if (state.sourceImage || !document.getElementById('crop-stage').hidden || !document.getElementById('review-stage').hidden) {
        closeScanWorkspace();
        clearResults({ clearInput: false });
      }
    } else {
      clearResults({ clearInput: false });
    }
  });

  document.getElementById('btn-toggle-popular').addEventListener('click', () => {
    const d = document.getElementById('popular-drawer');
    d.hidden = !d.hidden;
  });

  document.getElementById('btn-toggle-guide').addEventListener('click', () => {
    const g = document.getElementById('guide-drawer');
    g.open = !g.open;
    if (g.open) g.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.querySelectorAll('.chip-sample').forEach((chip) => {
    chip.addEventListener('click', () => {
      const val = chip.dataset.sample || '';
      closeScanWorkspace();
      document.getElementById('ins-input').value = val;
      syncClearButton();
      document.getElementById('popular-drawer').hidden = true;
      runSearch(val, { updateUrl: true, eventType: 'manual_search', detectMethod: 'manual', forceRender: true });
    });
  });

  document.getElementById('label-file-input').addEventListener('change', (e) => loadImageFile(e.target.files?.[0]));
  document.getElementById('label-gallery-input').addEventListener('change', (e) => loadImageFile(e.target.files?.[0]));

  document.getElementById('btn-reset-scan').addEventListener('click', () => {
    closeScanWorkspace();
    clearResults();
  });

  document.getElementById('btn-run-ocr').addEventListener('click', runBrowserOcr);
  const triggerAiConsent = () => {
    openAiConsent();
    document.getElementById('ai-consent-box').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  document.getElementById('btn-fallback-ai').addEventListener('click', triggerAiConsent);
  document.getElementById('btn-subtle-ai').addEventListener('click', triggerAiConsent);
  document.getElementById('btn-cancel-ai').addEventListener('click', () => {
    document.getElementById('ai-consent-box').hidden = true;
  });
  document.getElementById('btn-confirm-ai').addEventListener('click', runAiFallback);

  document.getElementById('review-chips').addEventListener('click', (e) => {
    const idx = e.target.dataset?.removeIdx;
    if (idx !== undefined) {
      state.reviewItems.splice(Number(idx), 1);
      renderReviewChips();
    }
  });

  const addReviewItem = () => {
    const input = document.getElementById('review-add-input');
    for (const t of parseUserTerms(input.value)) {
      state.reviewItems.push({ query: t.raw, label: t.type === 'ins' ? `INS ${t.code}` : t.raw, confidence: 'high', method: 'user_edited' });
    }
    input.value = '';
    renderReviewChips();
  };
  document.getElementById('btn-review-add').addEventListener('click', addReviewItem);
  document.getElementById('review-add-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addReviewItem(); }
  });

  document.getElementById('btn-review-search').addEventListener('click', () => {
    const query = state.reviewItems.map((x) => x.query).join(', ');
    sendFunnel('review_confirmed', state.lastScanMethod);
    if (!query) {
      sendUsageEvent({
        event_type: state.lastScanMethod === 'ai' ? 'label_ai' : 'label_ocr',
        scan_status: state.lastScanStatus,
        ai_used: state.lastScanMethod === 'ai',
        ins_items: [],
        not_found_terms: []
      });
      showProgress('ยังไม่มีรายการ พิมพ์เลข INS เพิ่มได้เลยค่ะ', 'warn');
      return;
    }
    // Collapse the big crop canvas so the verified results take center stage cleanly
    document.getElementById('crop-stage').hidden = true;
    runSearch(query, {
      updateUrl: true,
      eventType: state.lastScanMethod === 'ai' ? 'label_ai' : 'label_ocr',
      detectMethod: state.lastScanMethod === 'ai' ? 'ai' : 'ocr',
      scanStatus: state.lastScanStatus,
      aiUsed: state.lastScanMethod === 'ai',
      forceRender: true
    });
    document.getElementById('ins-results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  const walletBtn = document.getElementById('btn-lightning-wallet');
  const copyBtn = document.getElementById('btn-lightning-copy');
  if (walletBtn && BOOT.donation?.lightning_uri) {
    walletBtn.addEventListener('click', () => { window.location.href = BOOT.donation.lightning_uri; });
  }
  if (copyBtn && BOOT.donation?.lightning_address) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(BOOT.donation.lightning_address);
        const old = copyBtn.textContent;
        copyBtn.textContent = 'คัดลอกแล้ว ✓';
        setTimeout(() => { copyBtn.textContent = old; }, 1500);
      } catch {
        window.prompt('คัดลอก Lightning Address', BOOT.donation.lightning_address);
      }
    });
  }

  // PromptPay QR modal
  const ppModal = document.getElementById('promptpay-modal');
  const openPp = document.getElementById('btn-promptpay-open');
  const closePp = document.getElementById('btn-promptpay-close');
  const donePp = document.getElementById('btn-promptpay-done');
  if (ppModal && openPp) {
    const hidePp = () => { ppModal.hidden = true; };
    openPp.addEventListener('click', () => { ppModal.hidden = false; });
    closePp?.addEventListener('click', hidePp);
    donePp?.addEventListener('click', hidePp);
    ppModal.addEventListener('click', (e) => { if (e.target === ppModal) hidePp(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ppModal.hidden) hidePp(); });
  }

  setupCropInteractions();
}

async function init() {
  wireEvents();
  syncClearButton();
  sendFunnel('app_loaded');
  try {
    await ensureDataset(state.lang);
    const initial = new URLSearchParams(window.location.search).get('q') || BOOT.initialQuery;
    if (initial) {
      document.getElementById('ins-input').value = initial;
      syncClearButton();
      await runSearch(initial, { updateUrl: false, eventType: 'manual_search', detectMethod: 'manual' });
    }
  } catch (err) {
    console.error('[INS Check Init]', err);
  }
}

init();
