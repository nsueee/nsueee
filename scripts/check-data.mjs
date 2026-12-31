import fs from 'node:fs/promises';
import path from 'node:path';

const courses = JSON.parse(await fs.readFile('src/data/courses.json', 'utf8'));
const siteConfig = JSON.parse(await fs.readFile('src/data/site-config.json', 'utf8'));

const codes = new Set();
const aliases = new Map();
let errors = 0;

for (const c of courses) {
  if (!c.code || codes.has(c.code)) {
    console.error(`ERROR duplicate/missing course code: ${c.code}`);
    errors++;
  }
  codes.add(c.code);
  for (const a of c.aliases || []) aliases.set(a, c.code);
}

for (const c of courses) {
  for (const grp of c.prerequisites || []) {
    for (const req of grp) {
      if (!codes.has(req) && !aliases.has(req)) {
        console.error(`ERROR ${c.code} references unknown prerequisite: ${req}`);
        errors++;
      }
    }
  }
  for (const co of c.corequisites || []) {
    if (!codes.has(co) && !aliases.has(co)) {
      console.error(`ERROR ${c.code} references unknown corequisite: ${co}`);
      errors++;
    }
  }
}

// Cycle detection
const adj = new Map();
for (const c of courses) {
  const deps = [];
  for (const grp of c.prerequisites || []) {
    for (const req of grp) deps.push(aliases.get(req) || req);
  }
  adj.set(c.code, deps);
}
const state = new Map();
function visit(u) {
  state.set(u, 1);
  for (const v of adj.get(u) || []) {
    if (state.get(v) === 1) {
      console.error(`ERROR circular prerequisite detected involving ${u} -> ${v}`);
      errors++;
    } else if (!state.get(v)) {
      visit(v);
    }
  }
  state.set(u, 2);
}
for (const code of codes) {
  if (!state.get(code)) visit(code);
}

// URL allowlist check (handles balanced parens in URLs like northsouth.edu/...-(undergraduate-programs).html)
const allAllowed = new Set([...siteConfig.allowedDomains, ...siteConfig.eventRegistrationDomains].map((d) => d.toLowerCase()));
const urlRe = /https?:\/\/[^\s"'<>]+/gi;

function isAllowed(raw) {
  let cleaned = raw.replace(/[.,;:!?]+$/, '');
  while (cleaned.endsWith(')') && (cleaned.match(/\(/g) || []).length < (cleaned.match(/\)/g) || []).length) {
    cleaned = cleaned.slice(0, -1);
  }
  try {
    const u = new URL(cleaned);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    const h = u.hostname.toLowerCase();
    for (const d of allAllowed) {
      if (h === d || h.endsWith('.' + d)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

// Validate site-config.json URLs
for (const [k, v] of Object.entries(siteConfig.forms || {})) {
  if (v && !isAllowed(v)) {
    console.error(`ERROR disallowed URL in site-config.forms.${k}: ${v}`);
    errors++;
  }
}
for (const link of siteConfig.evergreenLinks || []) {
  if (!isAllowed(link.url)) {
    console.error(`ERROR disallowed URL in site-config.evergreenLinks: ${link.url}`);
    errors++;
  }
}
for (const ch of siteConfig.chapters || []) {
  if (ch.socialUrl && !isAllowed(ch.socialUrl)) {
    console.error(`ERROR disallowed URL in site-config.chapters.${ch.slug}.socialUrl: ${ch.socialUrl}`);
    errors++;
  }
}

// Check src/content markdown files
async function scanDir(dir) {
  let entries = [];
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await scanDir(full);
    else if (e.name.endsWith('.md')) {
      const txt = await fs.readFile(full, 'utf8');
      if (/<[a-z/!]|\b(?:javascript|vbscript|data)\s*:|onerror\s*=|onload\s*=/i.test(txt)) {
        console.error(`ERROR unsafe HTML/JS pattern detected in ${full}`);
        errors++;
      }
      for (const m of txt.matchAll(urlRe)) {
        if (!isAllowed(m[0])) {
          console.error(`ERROR disallowed URL in ${full}: ${m[0]}`);
          errors++;
        }
      }
    }
  }
}
await scanDir('src/content');

if (errors > 0) {
  console.error(`\nData validation failed with ${errors} error(s).`);
  process.exit(1);
}
console.log(`Data validation OK: ${courses.length} courses verified, 0 cycles, all URLs allowlisted.`);
