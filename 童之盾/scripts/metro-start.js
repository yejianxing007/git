/**
 * Start Metro from ASCII junction path on Windows (avoids header / path issues with Chinese dirs).
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const app = process.argv[2];
if (!app || !['parent', 'child'].includes(app)) {
  console.error('Usage: node scripts/metro-start.js <parent|child>');
  process.exit(1);
}

const port = app === 'child' ? 8082 : 8081;
const workspace = path.resolve(__dirname, '..', 'packages', `${app}-app`);

function resolveMetroCwd() {
  let dir = workspace;
  while (dir && dir !== path.dirname(dir)) {
    if (
      fs.existsSync(path.join(dir, 'package.json')) &&
      fs.existsSync(path.join(dir, 'packages'))
    ) {
      const link = path.join(path.dirname(dir), 'tongzhidun');
      if (fs.existsSync(link)) {
        const rel = path.relative(dir, workspace);
        return rel ? path.join(link, rel) : link;
      }
      break;
    }
    dir = path.dirname(dir);
  }
  return workspace;
}

const cwd = resolveMetroCwd();
if (cwd !== workspace) {
  console.log(`[metro-start] Using ASCII path: ${cwd}`);
}

function setupAdbReverse() {
  const propsPath = path.join(cwd, 'android', 'gradle.properties');
  let sdkDir = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdkDir && fs.existsSync(propsPath)) {
    const m = fs.readFileSync(propsPath, 'utf8').match(/^sdk\.dir=(.+)$/m);
    if (m) sdkDir = m[1].trim().replace(/\\/g, '/').replace(/\\:/g, ':');
  }
  if (!sdkDir) return;
  const adb = path.join(sdkDir.replace(/\//g, path.sep), 'platform-tools', 'adb.exe');
  if (!fs.existsSync(adb)) return;
  const serial = process.env.ANDROID_SERIAL;
  const prefix = serial ? ['-s', serial] : [];
  const r = spawnSync(adb, [...prefix, 'reverse', `tcp:${port}`, `tcp:${port}`], { stdio: 'pipe' });
  if (r.status === 0) {
    console.log(`[metro-start] adb reverse tcp:${port} tcp:${port}`);
  }
}

if (process.platform === 'win32') {
  setupAdbReverse();
}

// Bind 127.0.0.1 (not only [::1]) so Android emulator 10.0.2.2 can reach Metro on Windows.
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const child = spawn(npx, ['react-native', 'start', '--port', String(port), '--host', '127.0.0.1'], {
  cwd,
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, REACT_NATIVE_PROJECT_ROOT: cwd },
});

child.on('exit', (code) => process.exit(code ?? 0));
