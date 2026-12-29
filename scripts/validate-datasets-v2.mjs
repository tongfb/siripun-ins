import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

async function validateRoot(dir) {
  const manifestPath = path.join(dir, 'manifest.json');
  const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  const sources = JSON.parse(await fs.readFile(path.join(ROOT, 'data/sources.json'), 'utf8'));
  const sourceMap = new Map(sources.sources.map((s) => [s.id, s]));
  const errors = [];

  if (manifest.schema_version !== 2) errors.push('manifest.schema_version must be 2');

  for (const lang of ['th', 'en']) {
    const entry = manifest.datasets?.[lang];
    if (!entry) {
      errors.push(`missing dataset entry for ${lang}`);
      continue;
    }
    const dataText = await fs.readFile(path.join(dir, entry.data_path), 'utf8');
    const actualHash = sha256Hex(dataText);
    if (actualHash !== entry.sha256) {
      errors.push(`${lang}: sha256 mismatch (${actualHash} != ${entry.sha256})`);
    }
    const data = JSON.parse(dataText);
    if (data.schema_version !== 2) errors.push(`${lang}: data.schema_version must be 2`);
    if (data.lang !== lang) errors.push(`${lang}: lang mismatch`);
    if (!Array.isArray(data.records) || data.records.length !== entry.record_count) {
      errors.push(`${lang}: record_count mismatch`);
      continue;
    }

    const seen = new Set();
    for (const r of data.records) {
      if (!r.canonical_ins_code || seen.has(r.canonical_ins_code)) {
        errors.push(`${lang}: missing or duplicate canonical_ins_code ${r.canonical_ins_code}`);
      }
      seen.add(r.canonical_ins_code);
      if (!r.official?.name_primary || !r.official?.name_en) {
        errors.push(`${lang}/${r.canonical_ins_code}: missing official name`);
      }
      if (!Array.isArray(r.official?.source_ids) || r.official.source_ids.length === 0) {
        errors.push(`${lang}/${r.canonical_ins_code}: missing official.source_ids`);
      }
      for (const sid of r.official?.source_ids || []) {
        const src = sourceMap.get(sid);
        if (!src || src.status === 'revoked' || src.status === 'superseded') {
          errors.push(`${lang}/${r.canonical_ins_code}: invalid or revoked source ${sid}`);
        }
      }
    }
  }

  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log(`Validated Schema v2 datasets at ${dir} (TH: ${manifest.datasets.th.record_count}, EN: ${manifest.datasets.en.record_count}).`);
}

validateRoot(path.join(ROOT, 'public/inscheck/fallback')).catch((err) => {
  console.error(err);
  process.exit(1);
});
