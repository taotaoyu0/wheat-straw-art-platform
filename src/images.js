const fs = require('fs');
const path = require('path');

const WORKS_ROOT = path.join(__dirname, '..', 'public', 'images', 'works');
const CREDITS_FILE = path.join(WORKS_ROOT, 'credits.json');
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif'];

let cache = { signature: null, files: new Map(), credits: {} };

// Directory listing is case-insensitive so PANDA.jpg, panda.JPG and panda.webp all resolve.
function scan() {
  let entries = [];
  try {
    entries = fs.readdirSync(WORKS_ROOT);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const files = new Map();
  for (const entry of entries) {
    const ext = path.extname(entry).toLowerCase();
    if (!IMAGE_EXTENSIONS.includes(ext)) continue;
    if (!fs.statSync(path.join(WORKS_ROOT, entry)).isFile()) continue;
    const key = path.basename(entry, path.extname(entry)).toLowerCase();
    if (!files.has(key)) files.set(key, `/images/works/${entry}`);
  }

  let credits = {};
  try {
    credits = JSON.parse(fs.readFileSync(CREDITS_FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  return { signature: `${entries.length}:${JSON.stringify(credits)}`, files, credits };
}

function store() {
  const fresh = scan();
  if (fresh.signature !== cache.signature) cache = fresh;
  return cache;
}

function refresh() {
  cache = { signature: null };
  return store();
}

// A work's picture is one of three things: a local photo that exists on disk, an explicit remote
// URL, or the generated straw-panel placeholder (flagged as such so nobody reads it as an artwork).
function resolveArt(work) {
  const { files, credits } = store();
  const credit = credits[work.id] || credits[work.image] || null;
  const declared = work.image || null;

  if (declared && /^https?:\/\//i.test(declared)) {
    return { kind: 'photo', src: declared, remote: true, credit };
  }

  const key = (declared ? path.basename(declared, path.extname(declared)) : work.id).toLowerCase();
  const found = files.get(key) || files.get(work.id.toLowerCase());
  if (found) return { kind: 'photo', src: found, remote: false, credit };

  return { kind: 'placeholder', src: null, remote: false, credit };
}

function missingWorks(works) {
  return works.filter((work) => resolveArt(work).kind === 'placeholder').map((work) => work.id);
}

module.exports = { resolveArt, missingWorks, refresh, WORKS_ROOT, IMAGE_EXTENSIONS };
