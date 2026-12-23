import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version || '1.0.0-beta.1';
const CEP_DIST = path.join(ROOT, 'dist', 'cep');
const RELEASE_DIR = path.join(ROOT, 'release');
const CERT_DIR = path.join(ROOT, 'certs');
const CERT_PATH = process.env.ZXP_CERT_PATH || path.join(CERT_DIR, 'lapseit-selfsigned.p12');
const CERT_PASS = process.env.ZXP_CERT_PASS || 'lapseit-beta';
const OUT_ZXP = path.join(RELEASE_DIR, `LAPSEIT-v${VERSION}.zxp`);

function findZXPSignCmd() {
  const candidates = [
    process.env.ZXPSIGNCMD_PATH,
    path.join(ROOT, 'scripts', 'bin', process.platform === 'win32' ? 'ZXPSignCmd.exe' : 'ZXPSignCmd'),
    path.join(ROOT, 'tools', process.platform === 'win32' ? 'ZXPSignCmd.exe' : 'ZXPSignCmd'),
    process.platform === 'win32' ? 'ZXPSignCmd.exe' : 'ZXPSignCmd'
  ].filter(Boolean);

  for (const bin of candidates) {
    try {
      execFileSync(bin, ['-version'], { stdio: 'ignore' });
      return bin;
    } catch (_e) {
      // keep checking
    }
  }
  return null;
}

if (!fs.existsSync(CEP_DIST)) {
  console.error('dist/cep not found. Run "npm run build" first.');
  process.exit(1);
}

const zxpCmd = findZXPSignCmd();
if (!zxpCmd) {
  console.error('\nZXPSignCmd not found on this machine.');
  console.error('A valid .zxp that Photoshop / ZXP Installer accepts must be signed with Adobe ZXPSignCmd.\n');
  console.error('To finish building LAPSEIT-v' + VERSION + '.zxp:');
  console.error('  1. Download ZXPSignCmd from Adobe CEP-Resources:');
  console.error('     https://github.com/Adobe-CEP/CEP-Resources/tree/master/ZXPSignCMD');
  console.error('  2. Place ZXPSignCmd.exe at:  scripts/bin/ZXPSignCmd.exe  (or add it to PATH)');
  console.error('  3. Run:  npm run zxp\n');
  process.exit(2);
}

fs.mkdirSync(RELEASE_DIR, { recursive: true });
fs.mkdirSync(CERT_DIR, { recursive: true });

if (!fs.existsSync(CERT_PATH)) {
  console.log('Generating self-signed certificate:', CERT_PATH);
  execFileSync(
    zxpCmd,
    ['-selfSignedCert', 'IN', 'IN', 'Dheeman Shrivastav', 'LAPSE!T', CERT_PASS, CERT_PATH],
    { stdio: 'inherit' }
  );
}

if (fs.existsSync(OUT_ZXP)) {
  fs.rmSync(OUT_ZXP, { force: true });
}

console.log('Signing dist/cep ->', OUT_ZXP);
execFileSync(
  zxpCmd,
  ['-sign', CEP_DIST, OUT_ZXP, CERT_PATH, CERT_PASS],
  { stdio: 'inherit' }
);

console.log('Verifying signature...');
execFileSync(zxpCmd, ['-verify', OUT_ZXP], { stdio: 'inherit' });

const stat = fs.statSync(OUT_ZXP);
console.log(`\n[PASS] Signed ZXP ready: ${OUT_ZXP} (${(stat.size / 1024).toFixed(1)} KB)`);
