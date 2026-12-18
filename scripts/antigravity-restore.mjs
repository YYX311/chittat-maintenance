import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const root = dirname(fileURLToPath(import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = JSON.parse(await readFile(join(root, 'SOURCE_MANIFEST.json'), 'utf8'));
const packed = await readFile(join(root, 'project-source.json.gz'));
if (hash(packed) !== manifest.payloadSha256) throw new Error('Source payload checksum mismatch.');
const files = JSON.parse(gunzipSync(packed, { maxOutputLength: 80 * 1024 * 1024 }).toString('utf8'));
if (!Array.isArray(files) || files.length !== manifest.files.length) throw new Error('Source file count mismatch.');
const expected = new Map(manifest.files.map(file => [file.path, file]));
const seen = new Set();
const plan = [];

async function statIfPresent(path) {
  try { return await lstat(path); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

for (const file of files) {
  const parts = file.path.split('/');
  if (!file.path || /[\\:\x00]/.test(file.path) || parts.some(part => !part || part === '.' || part === '..') ||
      ['.git', '.data', 'node_modules'].includes(parts[0]) ||
      parts.some(part => /[. ]$/.test(part) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))) {
    throw new Error('Unsafe source path: ' + file.path);
  }
  if (seen.has(file.path.toLowerCase())) throw new Error('Duplicate source path: ' + file.path);
  seen.add(file.path.toLowerCase());
  const declared = expected.get(file.path);
  const bytes = Buffer.from(file.content, 'base64');
  if (!declared || bytes.length !== declared.bytes || hash(bytes) !== declared.sha256) {
    throw new Error('Source checksum mismatch: ' + file.path);
  }
  let parent = root;
  for (const part of parts.slice(0, -1)) {
    parent = join(parent, part);
    const state = await statIfPresent(parent);
    if (state && (!state.isDirectory() || state.isSymbolicLink())) throw new Error('Unsafe parent: ' + file.path);
  }
  const target = resolve(root, ...parts);
  const state = await statIfPresent(target);
  if (state && (!state.isFile() || state.isSymbolicLink())) throw new Error('Unsafe target: ' + file.path);
  const existing = state ? hash(await readFile(target)) : null;
  if (existing && existing !== declared.sha256 && existing !== manifest.bootstrapHashes[file.path]) {
    throw new Error('Existing edited file would be overwritten: ' + file.path);
  }
  plan.push({ target, bytes, current: existing === declared.sha256 });
}

if (!process.argv.includes('--check')) {
  for (const file of plan.filter(file => !file.current)) {
    await mkdir(dirname(file.target), { recursive: true });
    const temporary = file.target + '.antigravity-restore.tmp';
    await writeFile(temporary, file.bytes, { flag: 'wx' });
    await rename(temporary, file.target);
  }
}
let verified = 0;
for (const file of manifest.files) {
  try {
    if (hash(await readFile(join(root, ...file.path.split('/')))) === file.sha256) verified++;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
console.log(JSON.stringify({ sourceCommit: manifest.sourceCommit, verifiedFiles: verified, totalFiles: files.length,
  restored: verified === files.length, checkOnly: process.argv.includes('--check') }));
if (process.argv.includes('--check') && verified !== files.length) process.exitCode = 1;
