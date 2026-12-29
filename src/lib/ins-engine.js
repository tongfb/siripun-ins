// Shared INS normalization, PII sanitization, Thai timezone, and AI extraction parsing helpers.

export const ALLOWED_EVENT_TYPES = new Set([
  'manual_search',
  'label_ocr',
  'label_ai',
  'ai_quota_blocked'
]);

export const ALLOWED_SCAN_STATUSES = new Set([
  'found_ins',
  'readable_no_ins',
  'unreadable',
  'na'
]);

export const ALLOWED_FUNNEL_STEPS = new Set([
  'app_loaded',
  'scan_started',
  'ocr_done',
  'ai_requested',
  'ai_quota_blocked',
  'review_confirmed',
  'result_viewed'
]);

export const ALLOWED_DETECT_METHODS = new Set([
  'manual',
  'ocr',
  'ai',
  'user_edited'
]);

// Model rates in Neurons per 1M tokens (at $0.011 / 1,000 Neurons reference)
export const MODEL_NEURON_RATES = {
  '@cf/google/gemma-4-26b-a4b-it': { inputPerM: 9091, outputPerM: 27273 },
  '@cf/meta/llama-3.2-11b-vision-instruct': { inputPerM: 4409, outputPerM: 61455 },
  '@cf/meta/llama-4-scout-17b-16e-instruct': { inputPerM: 24545, outputPerM: 77273 },
  '@cf/mistralai/mistral-small-3.1-24b-instruct': { inputPerM: 31909, outputPerM: 50455 },
  '@cf/qwen/qwen3.8-27b': { inputPerM: 40909, outputPerM: 290909 }
};

export function canonicalInsCode(raw) {
  return String(raw || '')
    .trim()
    .replace(/^(?:INS|E)\s*/i, '')
    .replace(/\s+/g, '')
    .replace(/\(([IVX]+)\)/gi, (_, rom) => `(${rom.toLowerCase()})`)
    .replace(/^(\d{2,4})([A-Z])/, (_, num, ch) => `${num}${ch.toLowerCase()}`);
}

export function lookupKey(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/^(?:ins|e)\s*/i, '')
    .replace(/\s+/g, '')
    .replace(/[()[\]]/g, '');
}

export function parseInsTokens(raw) {
  const matches = String(raw || '').match(/(?<![A-Za-z0-9/])(?:(?:INS|E)\s*)?\d{3,4}(?:[a-h](?:\s*\([ivx]+\))?|\s*\([ivx]+\))?(?![\d./a-zA-Z]|\s*(?:g|mg|ml|mcg|kg|kcal|%)\b)/gi) || [];
  const seen = new Set();
  const tokens = [];
  for (const match of matches) {
    const token = canonicalInsCode(match);
    const base = Number.parseInt(token.match(/^(\d{3,4})/)?.[1] || '0', 10);
    if (base < 100 || base > 1599) continue;
    const key = lookupKey(token);
    if (!token || !key || seen.has(key)) continue;
    seen.add(key);
    tokens.push(token);
  }
  return tokens;
}

export function thaiDateParts(nowMs = Date.now()) {
  const tsUtc = Math.floor(nowMs / 1000);
  const utcDate = new Date(nowMs);
  const dayUtc = utcDate.toISOString().slice(0, 10);
  const hourUtc = utcDate.toISOString().slice(0, 13);

  // Shift +7 hours for Asia/Bangkok (Thailand has no DST)
  const thDate = new Date(nowMs + 7 * 3600 * 1000);
  const dayTh = thDate.toISOString().slice(0, 10);
  const hourTh = thDate.getUTCHours();
  const dowTh = thDate.getUTCDay();

  // Next reset is 00:00 UTC = 07:00 TH
  const nextResetUtc = new Date(Date.UTC(
    utcDate.getUTCFullYear(),
    utcDate.getUTCMonth(),
    utcDate.getUTCDate() + 1,
    0, 0, 0
  )).toISOString();

  return { tsUtc, dayUtc, hourUtc, dayTh, hourTh, dowTh, nextResetUtc };
}

export function sanitizeNotFoundTerm(raw) {
  const text = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!text || text.length > 40) return null;
  // Drop emails, URLs, phone/ID numbers (>=6 consecutive digits), or Thai ID patterns
  if (/@|https?:\/\/|www\.|\d{6,}|\d{2,4}[-\s]\d{3,4}[-\s]\d{3,4}/i.test(text)) {
    return null;
  }
  // Keep only Thai/Latin letters, digits, spaces, parentheses, hyphen, slash
  const cleaned = text.replace(/[^\u0E00-\u0E7Fa-zA-Z0-9\s()\-/.,]/g, '').trim();
  if (!cleaned || cleaned.length < 2 || cleaned.length > 40) return null;
  return cleaned.toLowerCase();
}

export function classifyDevice(userAgent = '') {
  const ua = String(userAgent || '').toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return 'tablet';
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini|line\//i.test(ua)) return 'mobile';
  return 'desktop';
}

export function isLikelyBot(userAgent = '') {
  const ua = String(userAgent || '').toLowerCase();
  if (!ua) return true;
  return /bot|crawl|spider|slurp|mediapartners|headless|phantom|puppeteer|playwright|curl|wget|python-requests|go-http-client|scrapy/i.test(ua);
}

export function estimateNeuronsFromUsage(modelId, usage, fallbackEst = 30) {
  const promptTokens = Number(usage?.prompt_tokens ?? usage?.input_tokens ?? 0);
  const completionTokens = Number(usage?.completion_tokens ?? usage?.output_tokens ?? 0);
  if (promptTokens <= 0 && completionTokens <= 0) {
    return Math.max(1, Math.round(Number(fallbackEst) || 30));
  }
  const rates = MODEL_NEURON_RATES[modelId] || { inputPerM: 15000, outputPerM: 45000 };
  const neurons = (promptTokens / 1_000_000) * rates.inputPerM + (completionTokens / 1_000_000) * rates.outputPerM;
  return Math.max(1, Math.ceil(neurons));
}

export function parseAiExtractionResponse(rawOutput) {
  let text = '';
  if (typeof rawOutput === 'string') {
    text = rawOutput;
  } else if (rawOutput && typeof rawOutput === 'object') {
    if (typeof rawOutput.response === 'string') {
      text = rawOutput.response;
    } else if (Array.isArray(rawOutput.choices) && rawOutput.choices[0]?.message?.content) {
      const content = rawOutput.choices[0].message.content;
      text = typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? content.map((p) => p?.text || '').join('\n')
          : '';
    } else if (rawOutput.response && typeof rawOutput.response === 'object') {
      return normalizeParsedExtraction(rawOutput.response);
    }
  }

  const trimmed = text.trim();
  if (!trimmed) {
    return { scan_status: 'unreadable', items: [] };
  }

  // Extract JSON block from possible markdown fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonCandidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const braceStart = jsonCandidate.indexOf('{');
  const braceEnd = jsonCandidate.lastIndexOf('}');

  if (braceStart !== -1 && braceEnd > braceStart) {
    try {
      const parsed = JSON.parse(jsonCandidate.slice(braceStart, braceEnd + 1));
      return normalizeParsedExtraction(parsed);
    } catch {
      // Fall through to regex extraction
    }
  }

  // Safe fallback: extract INS/E codes only (never expose raw AI text as health advice)
  const fallbackCodes = parseInsTokens(trimmed);
  if (fallbackCodes.length > 0) {
    return {
      scan_status: 'found_ins',
      items: fallbackCodes.map((code) => ({
        ins_code: code,
        additive_name: null,
        raw_text: `INS ${code}`,
        confidence: 'medium'
      }))
    };
  }

  return { scan_status: 'unreadable', items: [] };
}

function normalizeParsedExtraction(obj) {
  const items = [];
  const seen = new Set();
  const lowSet = new Set(
    (Array.isArray(obj?.low) ? obj.low : []).map((x) => lookupKey(canonicalInsCode(x)) || String(x).toLowerCase())
  );

  // Support compact format: { s, codes: [...], names: [...], low: [...] }
  if (Array.isArray(obj?.codes) || Array.isArray(obj?.names)) {
    for (const rawCode of (obj.codes || []).slice(0, 50)) {
      const insCode = canonicalInsCode(rawCode);
      const base = Number.parseInt(insCode.match(/^(\d{3,4})/)?.[1] || '0', 10);
      if (!insCode || base < 100 || base > 1599) continue;
      const key = `ins:${lookupKey(insCode)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        ins_code: insCode,
        additive_name: null,
        raw_text: `INS ${insCode}`,
        confidence: lowSet.has(lookupKey(insCode)) ? 'low' : 'high'
      });
    }
    for (const rawName of (obj.names || []).slice(0, 20)) {
      const name = String(rawName || '').trim().slice(0, 80);
      if (!name) continue;
      const key = `name:${name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        ins_code: null,
        additive_name: name,
        raw_text: name,
        confidence: lowSet.has(name.toLowerCase()) ? 'low' : 'medium'
      });
    }
  } else {
    // Backwards-compatible verbose format: { scan_status, items: [...] }
    const rawItems = Array.isArray(obj?.items) ? obj.items : [];
    for (const item of rawItems.slice(0, 50)) {
      const insRaw = item?.ins_code || item?.ins || '';
      const insCode = insRaw ? canonicalInsCode(insRaw) : null;
      const additiveName = typeof item?.additive_name === 'string'
        ? item.additive_name.trim().slice(0, 80) || null
        : null;
      const rawText = typeof item?.raw_text === 'string'
        ? item.raw_text.trim().slice(0, 80)
        : (insCode ? `INS ${insCode}` : (additiveName || ''));

      if (!insCode && !additiveName) continue;
      const dedupKey = insCode ? `ins:${lookupKey(insCode)}` : `name:${additiveName.toLowerCase()}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      const confRaw = String(item?.confidence || 'medium').toLowerCase();
      const confidence = confRaw === 'high' || confRaw === 'low' ? confRaw : 'medium';

      items.push({
        ins_code: insCode || null,
        additive_name: additiveName,
        raw_text: rawText,
        confidence
      });
    }
  }

  // Parent-child deduplication (e.g. keep 160a(i), drop generic 160a or 160)
  const childParents = new Set();
  for (const it of items) {
    if (!it.ins_code) continue;
    const mNum = it.ins_code.match(/^(\d{3,4})([a-h]|\([ivx]+\))/i);
    if (mNum) childParents.add(mNum[1]);
    const mSub = it.ins_code.match(/^(\d{3,4}[a-h])\([ivx]+\)/i);
    if (mSub) childParents.add(mSub[1].toLowerCase());
  }
  const deduped = items.filter((it) => !it.ins_code || !childParents.has(it.ins_code.toLowerCase()));

  const rawStatus = String(obj?.s || obj?.scan_status || '').toLowerCase();
  let scanStatus = 'unreadable';
  if (deduped.length > 0) {
    scanStatus = 'found_ins';
  } else if (rawStatus === 'readable_no_ins' || obj?.label_readable === true) {
    scanStatus = 'readable_no_ins';
  } else {
    scanStatus = 'unreadable';
  }

  return { scan_status: scanStatus, items: deduped };
}

export async function sha256ShortHex(input, length = 16) {
  const bytes = new TextEncoder().encode(String(input));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, length);
}

export function cleanUtm(value) {
  const s = String(value || '').trim().slice(0, 64);
  if (!s) return '';
  return s.replace(/[^a-zA-Z0-9_\-.]/g, '').slice(0, 64);
}
