import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync, gunzipSync } from 'node:zlib';
import JSZip from 'jszip';

test('Antigravity archive stays within 100 entries and restores the deployed source exactly', async () => {
  const revision = process.env.ANTIGRAVITY_TEST_REVISION || 'HEAD';
  const cloudflareVersion = process.env.ANTIGRAVITY_TEST_WORKER_VERSION || '21e40fda-c16b-4d6f-be29-d47bc1159ccd';
  const packaged = JSON.parse(execFileSync(process.execPath, ['scripts/package-antigravity.mjs', revision, cloudflareVersion], { encoding: 'utf8' }));
  const zip = await JSZip.loadAsync(await readFile(packaged.output), { checkCRC32: true });
  assert.ok(Object.keys(zip.files).length <= 100);
  assert.equal(Object.keys(zip.files).length, packaged.entries);
  const manifest = JSON.parse(await zip.file('SOURCE_MANIFEST.json').async('string'));
  assert.equal(manifest.sourceCommit, execFileSync('git', ['rev-parse', '--verify', '--end-of-options', revision + '^{commit}'], { encoding: 'utf8' }).trim());
  assert.equal(manifest.cloudflareVersion, cloudflareVersion);
  assert.match(await zip.file('START_HERE.md').async('string'), new RegExp(cloudflareVersion));
  const directory = await mkdtemp(join(tmpdir(), 'chittat-antigravity-test-'));
  const hash = value => createHash('sha256').update(value).digest('hex');
  const run = (...args) => spawnSync(process.execPath, ['restore-project.mjs', ...args], { cwd: directory, encoding: 'utf8' });
  try {
    for (const [path, entry] of Object.entries(zip.files)) {
      assert.equal(entry.dir, false);
      const target = resolve(directory, path);
      assert.ok(target.startsWith(resolve(directory) + sep));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, await entry.async('nodebuffer'));
    }
    assert.equal(run('--check').status, 1, 'imported bootstrap still needs source restoration');
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    assert.equal(JSON.parse(first.stdout).restored, true);
    const original = await JSZip.loadAsync(execFileSync('git', ['archive', '--format=zip', manifest.sourceCommit], { maxBuffer: 32 * 1024 * 1024 }));
    const sourcePaths = Object.keys(original.files).filter(path => !original.files[path].dir && !path.startsWith('deliverables/')).sort();
    assert.deepEqual(manifest.files.map(file => file.path).sort(), sourcePaths);
    for (const file of manifest.files) {
      const bytes = await readFile(join(directory, file.path));
      assert.deepEqual(bytes, await original.file(file.path).async('nodebuffer'), file.path);
      assert.equal(hash(bytes), file.sha256, file.path);
    }
    assert.equal(run().status, 0, 'restoration can be repeated');
    assert.equal(run('--check').status, 0, 'all source hashes verify');
    const changed = join(directory, 'src/workspace.css');
    const originalStyle = await readFile(changed);
    await writeFile(changed, '/* an Antigravity edit */');
    const edited = run();
    assert.notEqual(edited.status, 0);
    assert.match(edited.stderr, /Existing edited file/);
    assert.equal(await readFile(changed, 'utf8'), '/* an Antigravity edit */');
    await writeFile(changed, originalStyle);
    const payloadPath = join(directory, 'project-source.json.gz');
    const payload = await readFile(payloadPath);
    await writeFile(payloadPath, Buffer.from('corrupted'));
    assert.match(run().stderr, /payload checksum mismatch/);
    const records = JSON.parse(gunzipSync(payload));
    records[0].path = '../escaped-source-file';
    const unsafePayload = gzipSync(JSON.stringify(records));
    await writeFile(payloadPath, unsafePayload);
    await writeFile(join(directory, 'SOURCE_MANIFEST.json'), JSON.stringify({ ...manifest, payloadSha256: hash(unsafePayload) }));
    assert.match(run().stderr, /Unsafe source path/);
  } finally {
    const target = resolve(directory);
    assert.ok(target.startsWith(resolve(tmpdir()) + sep) && target.includes('chittat-antigravity-test-'));
    await rm(target, { recursive: true, force: true });
  }
});
