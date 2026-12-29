// Dataset Update Manager: Draft JSON Validation, Editorial Preservation, Diff Engine, Human-Approved Publish & Rollback.

import { canonicalInsCode, sha256ShortHex } from './ins-engine.js';

const REVOKED_SOURCE_IDS = new Set(['thai-fda-p389']);

async function sha256FullHex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function deriveParent(code) {
  return String(code || '').match(/^(\d{2,4})/)?.[1] || code;
}

function deriveENumber(code) {
  const m = String(code || '').match(/^(\d{3,4}[a-h]?)/i);
  if (!m) return null;
  const num = Number.parseInt(m[1], 10);
  return num >= 100 && num <= 1599 ? `E${m[1].toLowerCase()}` : null;
}

export function normalizeAndValidateDraft(rawDraft, lang, currentRecords = []) {
  const errors = [];
  if (lang !== 'th' && lang !== 'en') {
    return { ok: false, errors: ['lang must be "th" or "en"'] };
  }
  if (!rawDraft || typeof rawDraft !== 'object') {
    return { ok: false, errors: ['Draft payload must be a JSON object'] };
  }

  const rawRecords = Array.isArray(rawDraft.records) ? rawDraft.records : null;
  if (!rawRecords || rawRecords.length === 0) {
    return { ok: false, errors: ['Draft must contain a non-empty "records" array'] };
  }
  if (rawRecords.length > 2500) {
    return { ok: false, errors: ['Draft exceeds maximum allowed 2,500 records'] };
  }

  // Index current editorial layer so official updates NEVER overwrite owner-curated editorial fields
  const existingEditorialMap = new Map();
  for (const r of currentRecords || []) {
    if (r?.canonical_ins_code && r?.editorial) {
      existingEditorialMap.set(r.canonical_ins_code, r.editorial);
    }
  }

  const normalizedRecords = [];
  const seen = new Set();

  for (let i = 0; i < rawRecords.length; i += 1) {
    const rec = rawRecords[i];
    if (!rec || typeof rec !== 'object') {
      errors.push(`Row #${i + 1}: record must be an object`);
      continue;
    }

    // Accept both Schema v2 (`canonical_ins_code` + `official`) and legacy v1 (`ins` + flat fields)
    const rawCode = rec.canonical_ins_code || rec.official?.ins || rec.ins;
    const code = canonicalInsCode(rawCode);
    if (!code || !/^\d{2,4}(?:[a-h](?:\([ivx]+\))?|\([ivx]+\))?$/i.test(code)) {
      errors.push(`Row #${i + 1}: invalid canonical_ins_code "${rawCode}"`);
      continue;
    }
    if (seen.has(code)) {
      errors.push(`Duplicate canonical_ins_code: ${code}`);
      continue;
    }
    seen.add(code);

    const off = rec.official || rec;
    const nameEn = String(off.name_en || (lang === 'en' ? off.name_primary : off.name_secondary) || '').trim();
    const nameTh = String(off.name_th || (lang === 'th' ? off.name_primary : off.name_secondary) || '').trim() || null;
    const namePrimary = lang === 'th' ? (nameTh || nameEn) : nameEn;
    const nameSecondary = lang === 'th' ? nameEn : nameTh;

    if (!nameEn || !namePrimary) {
      errors.push(`INS ${code}: missing official name_en / name_primary`);
      continue;
    }

    const sourceIds = Array.isArray(off.source_ids) ? off.source_ids.filter(Boolean) : [];
    if (sourceIds.length === 0) {
      errors.push(`INS ${code}: missing official source_ids (Official Sources Only policy)`);
      continue;
    }
    for (const sid of sourceIds) {
      if (REVOKED_SOURCE_IDS.has(sid)) {
        errors.push(`INS ${code}: references revoked source "${sid}"`);
      }
    }

    const funcTh = Array.isArray(off.functional_classes_th) ? off.functional_classes_th : (lang === 'th' && Array.isArray(off.functional_classes) ? off.functional_classes : []);
    const funcEn = Array.isArray(off.functional_classes_en) ? off.functional_classes_en : (Array.isArray(off.functional_classes) ? off.functional_classes : []);

    // Preserve existing editorial layer unless draft explicitly supplies non-empty editorial values
    const prevEd = existingEditorialMap.get(code) || { aliases: [], consumer_note: null, tags: [] };
    const draftEd = rec.editorial || {};
    const mergedEditorial = {
      aliases: Array.isArray(draftEd.aliases) && draftEd.aliases.length ? draftEd.aliases : (prevEd.aliases || []),
      consumer_note: draftEd.consumer_note !== undefined && draftEd.consumer_note !== null ? draftEd.consumer_note : (prevEd.consumer_note ?? null),
      tags: Array.isArray(draftEd.tags) && draftEd.tags.length ? draftEd.tags : (prevEd.tags || [])
    };

    normalizedRecords.push({
      canonical_ins_code: code,
      parent_ins_code: rec.parent_ins_code || deriveParent(code),
      e_number: rec.e_number !== undefined ? rec.e_number : deriveENumber(code),
      official: {
        ins: off.ins || code,
        name_primary: namePrimary,
        name_secondary: nameSecondary,
        name_th: nameTh,
        name_en: nameEn,
        functional_classes: lang === 'th' ? funcTh : funcEn,
        functional_classes_th: funcTh,
        functional_classes_en: funcEn,
        synonyms: Array.isArray(off.synonyms) ? off.synonyms : [],
        jecfa: off.jecfa || null,
        status: off.status || 'published',
        source_warning: off.source_warning || null,
        source_ids: sourceIds,
        field_sources: off.field_sources || {}
      },
      editorial: mergedEditorial
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors: errors.slice(0, 50), totalErrors: errors.length };
  }

  return {
    ok: true,
    dataset: {
      schema_version: 2,
      lang,
      dataset_version: String(rawDraft.dataset_version || '').trim() || `v${new Date().toISOString().slice(0, 10).replace(/-/g, '.')}`,
      source_database_version: String(rawDraft.source_database_version || 'Official Update').trim(),
      primary_data_source: String(rawDraft.primary_data_source || (lang === 'th' ? 'thai-fda-p468-db' : 'codex-cxg-36')).trim(),
      legal_verification_source: String(rawDraft.legal_verification_source || 'thai-fda-p468-law').trim(),
      reviewed_at: new Date().toISOString(),
      generated_at: new Date().toISOString(),
      record_count: normalizedRecords.length,
      records: normalizedRecords
    }
  };
}

export function computeDatasetDiff(currentRecords = [], nextRecords = []) {
  const curMap = new Map(currentRecords.map((r) => [r.canonical_ins_code, r]));
  const nextMap = new Map(nextRecords.map((r) => [r.canonical_ins_code, r]));

  const added = [];
  const modified = [];
  const removed = [];
  let unchanged = 0;

  const compareFields = ['name_th', 'name_en', 'functional_classes_th', 'functional_classes_en', 'synonyms', 'status', 'source_warning'];

  for (const [code, nextRec] of nextMap.entries()) {
    const curRec = curMap.get(code);
    if (!curRec) {
      added.push({
        code,
        name_th: nextRec.official?.name_th,
        name_en: nextRec.official?.name_en
      });
      continue;
    }

    const changes = [];
    for (const field of compareFields) {
      const a = JSON.stringify(curRec.official?.[field] ?? null);
      const b = JSON.stringify(nextRec.official?.[field] ?? null);
      if (a !== b) {
        changes.push({ field, before: curRec.official?.[field] ?? null, after: nextRec.official?.[field] ?? null });
      }
    }
    if (changes.length > 0) {
      modified.push({ code, name_en: nextRec.official?.name_en, changes });
    } else {
      unchanged += 1;
    }
  }

  for (const [code, curRec] of curMap.entries()) {
    if (!nextMap.has(code)) {
      removed.push({
        code,
        name_th: curRec.official?.name_th,
        name_en: curRec.official?.name_en
      });
    }
  }

  return {
    summary: {
      beforeCount: currentRecords.length,
      afterCount: nextRecords.length,
      added: added.length,
      modified: modified.length,
      removed: removed.length,
      unchanged
    },
    added: added.slice(0, 200),
    modified: modified.slice(0, 200),
    removed: removed.slice(0, 200)
  };
}

export async function readManifest(env, request) {
  if (env.DATASETS) {
    const obj = await env.DATASETS.get('datasets/manifest.json');
    if (obj) return JSON.parse(await obj.text());
  }
  if (env.ASSETS && request) {
    const res = await env.ASSETS.fetch(new Request(new URL('/inscheck/fallback/manifest.json', request.url)));
    if (res.ok) return res.json();
  }
  return null;
}

export async function readDatasetByPath(env, request, dataPath) {
  if (env.DATASETS) {
    const obj = await env.DATASETS.get(`datasets/${dataPath}`);
    if (obj) return JSON.parse(await obj.text());
  }
  if (env.ASSETS && request) {
    const res = await env.ASSETS.fetch(new Request(new URL(`/inscheck/fallback/${dataPath}`, request.url)));
    if (res.ok) return res.json();
  }
  return null;
}

export async function saveDraftInR2(env, lang, dataset, diff, actor, sourceNote = '') {
  if (!env.DATASETS) throw new Error('r2-datasets-binding-missing');
  const tsSlug = new Date().toISOString().replace(/[:.]/g, '-');
  const draftId = `draft-${tsSlug}-${await sha256ShortHex(tsSlug + actor, 6)}`;
  const key = `datasets/${lang}/drafts/${draftId}.json`;

  const envelope = {
    draft_id: draftId,
    lang,
    created_at: new Date().toISOString(),
    created_by: actor,
    source_note: String(sourceNote || '').slice(0, 400),
    diff,
    dataset
  };

  await env.DATASETS.put(key, JSON.stringify(envelope), {
    httpMetadata: { contentType: 'application/json' }
  });

  return { draftId, key, diff };
}

export async function publishDraftFromR2(env, request, { lang, draftId, versionLabel, actor }) {
  if (!env.DATASETS) throw new Error('r2-datasets-binding-missing');
  if (!/^[a-zA-Z0-9._-]{2,48}$/.test(versionLabel || '')) {
    throw new Error('invalid-version-label');
  }
  if (!/^[a-zA-Z0-9._-]{4,80}$/.test(draftId || '')) {
    throw new Error('invalid-draft-id');
  }

  const draftObj = await env.DATASETS.get(`datasets/${lang}/drafts/${draftId}.json`);
  if (!draftObj) throw new Error('draft-not-found');
  const envelope = JSON.parse(await draftObj.text());
  const dataset = envelope.dataset;
  dataset.dataset_version = versionLabel;
  dataset.reviewed_at = new Date().toISOString();

  const dataPath = `${lang}/${versionLabel}/data.json`;
  const metaPath = `${lang}/${versionLabel}/meta.json`;
  const diffPath = `${lang}/${versionLabel}/diff.json`;

  // Prevent overwriting an already published immutable version
  const existingTarget = await env.DATASETS.head(`datasets/${dataPath}`);
  if (existingTarget) throw new Error('version-already-exists');

  const dataText = JSON.stringify(dataset);
  const sha256 = await sha256FullHex(dataText);
  const publishedAt = new Date().toISOString();

  const meta = {
    schema_version: 2,
    lang,
    dataset_version: versionLabel,
    source_database_version: dataset.source_database_version,
    record_count: dataset.record_count,
    sha256,
    published_at: publishedAt,
    approved_by: actor,
    source_note: envelope.source_note || '',
    diff_summary: envelope.diff?.summary || null
  };

  await Promise.all([
    env.DATASETS.put(`datasets/${dataPath}`, dataText, { httpMetadata: { contentType: 'application/json' } }),
    env.DATASETS.put(`datasets/${metaPath}`, JSON.stringify(meta, null, 2), { httpMetadata: { contentType: 'application/json' } }),
    env.DATASETS.put(`datasets/${diffPath}`, JSON.stringify(envelope.diff || {}, null, 2), { httpMetadata: { contentType: 'application/json' } })
  ]);

  const manifest = (await readManifest(env, request)) || { schema_version: 2, updated_at: publishedAt, datasets: {} };
  manifest.updated_at = publishedAt;
  manifest.datasets[lang] = {
    active_version: versionLabel,
    data_path: dataPath,
    meta_path: metaPath,
    sha256,
    record_count: dataset.record_count,
    source_database_version: dataset.source_database_version,
    published_at: publishedAt,
    approved_by: actor
  };

  await env.DATASETS.put('datasets/manifest.json', JSON.stringify(manifest, null, 2), {
    httpMetadata: { contentType: 'application/json' }
  });

  return { manifest, meta };
}

export async function listVersionsInR2(env, lang) {
  if (!env.DATASETS) return { versions: [], drafts: [] };
  const prefix = `datasets/${lang}/`;
  const listed = await env.DATASETS.list({ prefix, limit: 200 });
  const versions = [];
  const drafts = [];

  for (const obj of listed.objects || []) {
    const rel = obj.key.slice(prefix.length);
    const metaMatch = rel.match(/^([a-zA-Z0-9._-]+)\/meta\.json$/);
    if (metaMatch) {
      const mObj = await env.DATASETS.get(obj.key);
      if (mObj) {
        try {
          versions.push(JSON.parse(await mObj.text()));
        } catch {}
      }
      continue;
    }
    const draftMatch = rel.match(/^drafts\/([a-zA-Z0-9._-]+)\.json$/);
    if (draftMatch) {
      drafts.push({
        draft_id: draftMatch[1],
        uploaded: obj.uploaded,
        size: obj.size
      });
    }
  }

  versions.sort((a, b) => String(b.published_at || '').localeCompare(String(a.published_at || '')));
  drafts.sort((a, b) => String(b.uploaded || '').localeCompare(String(a.uploaded || '')));
  return { versions, drafts };
}

export async function rollbackVersionInR2(env, request, { lang, targetVersion, actor }) {
  if (!env.DATASETS) throw new Error('r2-datasets-binding-missing');
  if (!/^[a-zA-Z0-9._-]{2,48}$/.test(targetVersion || '')) {
    throw new Error('invalid-version-label');
  }

  const dataPath = `${lang}/${targetVersion}/data.json`;
  const metaPath = `${lang}/${targetVersion}/meta.json`;
  const [dataHead, metaObj] = await Promise.all([
    env.DATASETS.head(`datasets/${dataPath}`),
    env.DATASETS.get(`datasets/${metaPath}`)
  ]);
  if (!dataHead || !metaObj) throw new Error('target-version-not-found');

  const meta = JSON.parse(await metaObj.text());
  const manifest = (await readManifest(env, request)) || { schema_version: 2, datasets: {} };
  const nowIso = new Date().toISOString();
  manifest.updated_at = nowIso;
  manifest.datasets[lang] = {
    active_version: targetVersion,
    data_path: dataPath,
    meta_path: metaPath,
    sha256: meta.sha256,
    record_count: meta.record_count,
    source_database_version: meta.source_database_version,
    published_at: meta.published_at,
    approved_by: actor,
    rolled_back_at: nowIso
  };

  await env.DATASETS.put('datasets/manifest.json', JSON.stringify(manifest, null, 2), {
    httpMetadata: { contentType: 'application/json' }
  });

  return { manifest, meta };
}
