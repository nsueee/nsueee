import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const MEDIA_ROOT = path.resolve('public/media/events');
const MAX_BYTES = 300 * 1024; // 300 KB
const MAX_DIM = 2048;
const FIX_MODE = process.argv.includes('--fix');

async function walk(dir) {
  const out = [];
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(full));
    else out.push(full);
  }
  return out;
}

const files = await walk(MEDIA_ROOT);
if (files.length === 0) {
  console.log('No event posters found yet.');
  process.exit(0);
}

let errors = 0;

for (const file of files) {
  const rel = path.relative(process.cwd(), file);
  const ext = path.extname(file).toLowerCase();

  if (ext === '.svg') {
    console.error(`ERROR ${rel}: SVG files are blocked in event posters (XSS risk). Use WebP.`);
    errors++;
    continue;
  }

  let stat;
  let meta;
  try {
    stat = await fs.stat(file);
    meta = await sharp(file, { failOn: 'error', limitInputPixels: 25_000_000 }).metadata();
  } catch (err) {
    console.error(`ERROR ${rel}: Invalid or corrupt image (${err.message}).`);
    errors++;
    continue;
  }

  if (FIX_MODE && (ext !== '.webp' || meta.format !== 'webp' || stat.size > MAX_BYTES || (meta.width || 0) > MAX_DIM || (meta.height || 0) > MAX_DIM)) {
    const outPath = path.join(path.dirname(file), path.basename(file, ext) + '.webp');
    let quality = 80;
    let buf;
    do {
      buf = await sharp(file)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();
      quality -= 10;
    } while (buf.length > MAX_BYTES && quality >= 30);

    if (buf.length > MAX_BYTES) {
      console.error(`ERROR ${rel}: Could not compress under 300 KB (got ${Math.round(buf.length / 1024)} KB).`);
      errors++;
      continue;
    }
    await fs.writeFile(outPath, buf);
    if (outPath !== file) await fs.unlink(file);
    console.log(`FIXED ${rel} -> ${path.relative(process.cwd(), outPath)} (${Math.round(buf.length / 1024)} KB)`);
    continue;
  }

  if (ext !== '.webp' || meta.format !== 'webp') {
    console.error(`ERROR ${rel}: Must be a real WebP image (detected format: ${meta.format}, ext: ${ext}). Run: npm run fix:posters`);
    errors++;
    continue;
  }
  if ((meta.width || 0) > MAX_DIM || (meta.height || 0) > MAX_DIM) {
    console.error(`ERROR ${rel}: Dimensions ${meta.width}x${meta.height} exceed ${MAX_DIM}px max.`);
    errors++;
    continue;
  }
  if (stat.size > MAX_BYTES) {
    console.error(`ERROR ${rel}: Size ${Math.round(stat.size / 1024)} KB exceeds 300 KB limit. Run: npm run fix:posters`);
    errors++;
    continue;
  }

  console.log(`OK ${rel} (${meta.width}x${meta.height}, ${Math.round(stat.size / 1024)} KB WebP)`);
}

if (errors > 0) {
  console.error(`\nPoster guard failed with ${errors} error(s).`);
  process.exit(1);
}
console.log(`\nAll ${files.length} poster(s) passed WebP & 300 KB checks.`);
