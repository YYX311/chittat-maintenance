import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import JSZip from 'jszip';

const root = resolve(import.meta.dirname, '..');
const [revision = 'HEAD', cloudflareVersion = '21e40fda-c16b-4d6f-be29-d47bc1159ccd', ...extraArgs] = process.argv.slice(2);
if (extraArgs.length || !/^[a-f0-9-]{36}$/i.test(cloudflareVersion)) {
  throw new Error('Usage: node scripts/package-antigravity.mjs [source revision] [Cloudflare version UUID]');
}
const sourceCommit = execFileSync('git', ['rev-parse', '--verify', '--end-of-options', revision + '^{commit}'], { cwd: root, encoding: 'utf8' }).trim();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const original = await JSZip.loadAsync(execFileSync('git', ['archive', '--format=zip', sourceCommit], { cwd: root, maxBuffer: 32 * 1024 * 1024 }), { checkCRC32: true });
const files = [];
for (const [path, entry] of Object.entries(original.files)) {
  if (entry.dir || path.startsWith('deliverables/')) continue;
  if (/(^|\/)(node_modules|\.git|\.data|backups|output|tmp)(\/|$)|(^|\/)\.env(?!\.example$)/.test(path)) {
    throw new Error('Private file in source archive: ' + path);
  }
  const bytes = await entry.async('nodebuffer');
  if (/\.(m?js|jsx|tsx?|json|md|ps1|html|example)$/.test(path) &&
      /gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{30,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|postgres(?:ql)?:\/\/[^\s:]+:[^\s@]+@[^\s]*(?:supabase|pooler)/i.test(bytes.toString())) {
    throw new Error('Credential found in source archive: ' + path);
  }
  files.push({ path, content: bytes.toString('base64'), bytes: bytes.length, sha256: hash(bytes) });
}
files.sort((a, b) => a.path.localeCompare(b.path));
const payload = gzipSync(Buffer.from(JSON.stringify(files.map(({ path, content }) => ({ path, content })))));
const zip = new JSZip();
const sourceFile = path => Buffer.from(files.find(file => file.path === path).content, 'base64');
const bootstrapAgents = `# Antigravity import entry\n\nThis import package contains the deployed maintenance-system source. Before reading, editing or running the project, execute:\n\n\`\`\`sh\nnode restore-project.mjs\nnode restore-project.mjs --check\n\`\`\`\n\nThen read the restored AGENTS.md, README.md and deployment docs. Source commit: ${sourceCommit}.\nKeep the existing business workflows, authorization and research algorithms unless the user requests changes.\n`;
const guide = `# 高陞機電維修 · Antigravity 匯入包\n\n源碼版本 ${sourceCommit}。對應 Cloudflare 版本 ${cloudflareVersion}。\n\n## 匯入\n\n把整個 ZIP 匯入 Antigravity。外層只有少量檔案，完整源碼存放在 project-source.json.gz。需要 Node.js 24。\n\n在專案終端先執行：\n\n\`\`\`sh\nnode restore-project.mjs\nnode restore-project.mjs --check\nnpm ci\n\`\`\`\n\n還原後可按原 README.md 設定本地環境及啟動服務。真實帳戶、業務資料、相片和環境密鑰由原雲端環境保管。\n\n## 可以直接貼給 Antigravity 的指令\n\n請先執行 node restore-project.mjs，再執行 node restore-project.mjs --check，確認全部源碼檔案完整還原。之後閱讀 AGENTS.md 和 README.md，再安裝依賴及按我的要求開發。保留既有三端、資料庫結構和演算法。\n\n還原工具只使用 Node.js 內建模組，先驗證所有路徑和 SHA-256，再寫入檔案。重複執行可核驗完整性，若遇到已修改的檔案會停止覆寫。\n\n原始源碼共 ${files.length} 個檔案。歷史灰度測試產出不納入源碼交付。\n`;
const manifest = {
  format: 'chittat-antigravity-source-v1', sourceCommit,
  cloudflareVersion,
  payloadSha256: hash(payload),
  bootstrapHashes: { 'AGENTS.md': hash(Buffer.from(bootstrapAgents)) },
  files: files.map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 })),
};
for (const path of ['package.json', 'package-lock.json', 'README.md', '.env.example', '.gitignore']) {
  zip.file(path, sourceFile(path), { createFolders: false });
}
zip.file('AGENTS.md', bootstrapAgents);
zip.file('START_HERE.md', guide);
zip.file('SOURCE_MANIFEST.json', JSON.stringify(manifest, null, 2));
zip.file('project-source.json.gz', payload);
zip.file('restore-project.mjs', await readFile(resolve(root, 'scripts/antigravity-restore.mjs')));
const archive = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
const verified = await JSZip.loadAsync(archive, { checkCRC32: true });
const entries = Object.keys(verified.files).length;
if (entries > 100) throw new Error('Antigravity entry limit exceeded.');
const output = resolve(root, 'output/chittat-antigravity-deployed-' + sourceCommit.slice(0, 7) + '.zip');
await mkdir(resolve(root, 'output'), { recursive: true });
await writeFile(output, archive);
await writeFile(output + '.sha256', hash(archive) + '  ' + output.split(/[\\/]/).at(-1) + '\n');
console.log(JSON.stringify({ output, entries, sourceFiles: files.length, sourceCommit, bytes: archive.length, sha256: hash(archive) }));
