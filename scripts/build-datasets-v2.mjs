import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function canonicalInsCode(raw) {
  return String(raw || '')
    .trim()
    .replace(/^INS\s*/i, '')
    .replace(/\s+/g, '')
    .replace(/\(([IVX]+)\)/gi, (_, rom) => `(${rom.toLowerCase()})`);
}

function deriveParentIns(code) {
  const m = String(code || '').match(/^(\d{2,4})/);
  return m ? m[1] : code;
}

function deriveENumber(code) {
  const m = String(code || '').match(/^(\d{3,4}[a-z]?)/i);
  if (!m) return null;
  const num = Number.parseInt(m[1], 10);
  if (num >= 100 && num <= 1599) return `E${m[1].toLowerCase()}`;
  return null;
}

function splitSynonyms(list) {
  const out = [];
  const seen = new Set();
  for (const raw of list || []) {
    for (const part of String(raw).split(/[,;]/)) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

function buildLangDataset(legacyDb, overridesMap, lang, versionTag, generatedAt) {
  const isTh = lang === 'th';
  const records = legacyDb.records.map((rec) => {
    const code = canonicalInsCode(rec.ins);
    const parent = deriveParentIns(code);
    const editorialOverride = overridesMap[code] || {};
    const synonyms = splitSynonyms(rec.synonyms);

    return {
      canonical_ins_code: code,
      parent_ins_code: parent,
      e_number: deriveENumber(code),
      official: {
        ins: rec.ins,
        name_primary: isTh ? (rec.name_th || rec.name_en) : rec.name_en,
        name_secondary: isTh ? rec.name_en : (rec.name_th || null),
        name_th: rec.name_th || null,
        name_en: rec.name_en,
        functional_classes: isTh ? (rec.functional_classes_th || []) : (rec.functional_classes || []),
        functional_classes_th: rec.functional_classes_th || [],
        functional_classes_en: rec.functional_classes || [],
        synonyms,
        jecfa: rec.jecfa || null,
        status: rec.status || 'thai-fda-primary-published',
        source_warning: rec.source_warning || null,
        source_ids: rec.source_ids || [],
        field_sources: rec.field_sources || {}
      },
      editorial: {
        aliases: Array.isArray(editorialOverride.aliases) ? editorialOverride.aliases : [],
        consumer_note: editorialOverride.consumer_note ?? null,
        tags: Array.isArray(editorialOverride.tags) ? editorialOverride.tags : []
      }
    };
  });

  return {
    schema_version: 2,
    lang,
    dataset_version: versionTag,
    source_database_version: legacyDb.source_database_version || 'P468 V.02',
    primary_data_source: legacyDb.primary_data_source || 'thai-fda-p468-db',
    legal_verification_source: legacyDb.legal_verification_source || 'thai-fda-p468-law',
    reviewed_at: legacyDb.reviewed_at || generatedAt,
    generated_at: generatedAt,
    record_count: records.length,
    records
  };
}

async function writeJson(filePath, obj) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const text = JSON.stringify(obj, null, 2) + '\n';
  await fs.writeFile(filePath, text, 'utf8');
  return text;
}

async function main() {
  const legacyDb = JSON.parse(await fs.readFile(path.join(ROOT, 'data/ins.json'), 'utf8'));
  const sources = JSON.parse(await fs.readFile(path.join(ROOT, 'data/sources.json'), 'utf8'));
  const overridesRaw = JSON.parse(await fs.readFile(path.join(ROOT, 'data/editorial-overrides.json'), 'utf8'));
  const overridesMap = overridesRaw.overrides || {};

  const versionTag = `v${legacyDb.database_version || '0.3.0'}-baseline`;
  const generatedAt = new Date().toISOString();

  const outRoots = [
    path.join(ROOT, 'build/datasets-v2'),
    path.join(ROOT, 'public/inscheck/fallback')
  ];

  const manifestDatasets = {};

  for (const lang of ['th', 'en']) {
    const dataset = buildLangDataset(legacyDb, overridesMap, lang, versionTag, generatedAt);
    const dataText = JSON.stringify(dataset);
    const sha256 = sha256Hex(dataText);
    const meta = {
      schema_version: 2,
      lang,
      dataset_version: versionTag,
      source_database_version: lang === 'th'
        ? (legacyDb.source_database_version || 'P468 V.02')
        : `${legacyDb.source_database_version || 'P468 V.02'} (Baseline EN)`,
      record_count: dataset.record_count,
      sha256,
      published_at: generatedAt,
      approved_by: 'tongfb@gmail.com',
      sources: sources.sources.filter((s) => s.status !== 'revoked').map((s) => ({
        id: s.id,
        authority: s.authority,
        title: s.title,
        role: s.role,
        status: s.status
      }))
    };

    manifestDatasets[lang] = {
      active_version: versionTag,
      data_path: `${lang}/${versionTag}/data.json`,
      meta_path: `${lang}/${versionTag}/meta.json`,
      sha256,
      record_count: dataset.record_count,
      source_database_version: meta.source_database_version,
      published_at: generatedAt,
      approved_by: 'tongfb@gmail.com'
    };

    for (const rootDir of outRoots) {
      const dataFile = path.join(rootDir, lang, versionTag, 'data.json');
      const metaFile = path.join(rootDir, lang, versionTag, 'meta.json');
      await fs.mkdir(path.dirname(dataFile), { recursive: true });
      await fs.writeFile(dataFile, dataText, 'utf8');
      await writeJson(metaFile, meta);
    }
  }

  const manifest = {
    schema_version: 2,
    updated_at: generatedAt,
    datasets: manifestDatasets
  };

  for (const rootDir of outRoots) {
    await writeJson(path.join(rootDir, 'manifest.json'), manifest);
  }

  console.log(`Built Schema v2 datasets (${versionTag}) for TH & EN: ${legacyDb.records.length} records each.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
