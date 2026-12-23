import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version || '1.0.0-beta.1';
const RELEASE_DIR = path.join(ROOT, 'release');

fs.rmSync(RELEASE_DIR, { recursive: true, force: true });
fs.mkdirSync(RELEASE_DIR, { recursive: true });

// Stage CEP package with installer scripts
const cepStage = path.join(RELEASE_DIR, '_stage_cep');
fs.mkdirSync(cepStage, { recursive: true });
fs.cpSync(path.join(ROOT, 'dist', 'cep'), path.join(cepStage, 'LAPSEIT'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'scripts', 'install-cep.ps1'), path.join(cepStage, 'install-cep.ps1'));
fs.copyFileSync(path.join(ROOT, 'scripts', 'install-cep.sh'), path.join(cepStage, 'install-cep.sh'));
fs.copyFileSync(path.join(ROOT, 'README.md'), path.join(cepStage, 'README.md'));

function zipDir(srcDir, outZip) {
  if (fs.existsSync(outZip)) fs.rmSync(outZip, { force: true });
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Compress-Archive -Path '${srcDir}\\*' -DestinationPath '${outZip}' -CompressionLevel Optimal -Force`
    ],
    { stdio: 'inherit' }
  );
}

const uxpZip = path.join(RELEASE_DIR, `LAPSEIT-v${VERSION}-UXP.zip`);
const cepZip = path.join(RELEASE_DIR, `LAPSEIT-v${VERSION}-CEP.zip`);
const previewZip = path.join(RELEASE_DIR, `LAPSEIT-v${VERSION}-Preview.zip`);

zipDir(path.join(ROOT, 'dist', 'uxp'), uxpZip);
zipDir(cepStage, cepZip);
zipDir(path.join(ROOT, 'dist', 'preview'), previewZip);

fs.rmSync(cepStage, { recursive: true, force: true });

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex').slice(0, 16);
}

console.log(`\nLAPSE!T v${VERSION} beta packages ready in release/:`);
for (const file of [uxpZip, cepZip, previewZip]) {
  const stat = fs.statSync(file);
  const kb = (stat.size / 1024).toFixed(1);
  console.log(`  - ${path.basename(file)}  (${kb} KB)  sha256:${sha256(file)}...`);
}
