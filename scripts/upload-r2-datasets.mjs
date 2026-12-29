import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function getArg(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

async function main() {
  const bucket = getArg('--bucket', 'siripun-ins-datasets-staging');
  const sourceDir = path.join(ROOT, 'public/inscheck/fallback');
  const manifest = JSON.parse(await fs.readFile(path.join(sourceDir, 'manifest.json'), 'utf8'));

  const uploads = [
    { local: path.join(sourceDir, 'manifest.json'), key: 'datasets/manifest.json' }
  ];

  for (const lang of ['th', 'en']) {
    const entry = manifest.datasets[lang];
    uploads.push(
      { local: path.join(sourceDir, entry.data_path), key: `datasets/${entry.data_path}` },
      { local: path.join(sourceDir, entry.meta_path), key: `datasets/${entry.meta_path}` }
    );
  }

  const wranglerBin = process.platform === 'win32'
    ? path.join(ROOT, 'node_modules/.bin/wrangler.cmd')
    : path.join(ROOT, 'node_modules/.bin/wrangler');

  for (const item of uploads) {
    console.log(`Uploading ${item.key} -> R2:${bucket}`);
    const res = spawnSync(
      wranglerBin,
      ['r2', 'object', 'put', `${bucket}/${item.key}`, '--file', item.local, '--content-type', 'application/json', '--remote'],
      { stdio: 'inherit', shell: process.platform === 'win32' }
    );
    if (res.status !== 0) {
      throw new Error(`Failed uploading ${item.key} (exit ${res.status})`);
    }
  }
  console.log(`Uploaded ${uploads.length} dataset files to R2:${bucket}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
