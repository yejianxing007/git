/**
 * USB 真机：把 Metro 端口转发到手机 localhost（解决 Could not connect to development server）
 * Usage: node scripts/adb-reverse.js [parent|child] [deviceSerial?]
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const app = process.argv[2] || 'parent';
const serial = process.argv[3] || process.env.ANDROID_SERIAL;
const port = app === 'child' ? '8082' : '8081';

const propsPath = path.join(__dirname, '../packages/parent-app/android/gradle.properties');
let sdkDir = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
if (!sdkDir && fs.existsSync(propsPath)) {
  const m = fs.readFileSync(propsPath, 'utf8').match(/^sdk\.dir=(.+)$/m);
  if (m) sdkDir = m[1].trim().replace(/\\/g, '/').replace(/\\:/g, ':');
}
if (!sdkDir) {
  console.error('找不到 Android SDK，请设置 ANDROID_HOME');
  process.exit(1);
}
const adb = path.join(sdkDir.replace(/\//g, path.sep), 'platform-tools', 'adb.exe');
if (!fs.existsSync(adb)) {
  console.error('找不到 adb:', adb);
  process.exit(1);
}

function run(args, opts = {}) {
  const r = spawnSync(adb, args, { encoding: opts.capture ? 'utf8' : undefined, stdio: opts.capture ? 'pipe' : 'inherit' });
  if (opts.capture) return { status: r.status ?? 1, stdout: r.stdout || '', stderr: r.stderr || '' };
  return r.status ?? 1;
}

function listDevices() {
  const r = run(['devices'], { capture: true });
  if (r.status !== 0) return [];
  return r.stdout
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line.endsWith('\tdevice'))
    .map((line) => line.split('\t')[0]);
}

let targetSerial = serial;
if (!targetSerial) {
  const devices = listDevices();
  if (devices.length === 0) {
    console.error('[adb-reverse] 无可用设备，请连接真机或启动模拟器');
    process.exit(1);
  }
  if (devices.length > 1) {
    console.error('[adb-reverse] 检测到多台设备，adb 无法自动选择：');
    devices.forEach((d) => console.error(`  - ${d}`));
    console.error('');
    console.error('请指定其一后重试，例如模拟器：');
    console.error('  $env:ANDROID_SERIAL="emulator-5554"; npm run parent:reverse');
    console.error('或：');
    console.error('  npm run parent:reverse -- emulator-5554');
    process.exit(1);
  }
  targetSerial = devices[0];
  console.log(`[adb-reverse] 仅一台设备，自动使用: ${targetSerial}`);
}

const prefix = ['-s', targetSerial];
console.log(`[adb-reverse] ${app}-app Metro port ${port} device ${targetSerial}`);

if (run([...prefix, 'devices']) !== 0) process.exit(1);
if (run([...prefix, 'reverse', `tcp:${port}`, `tcp:${port}`]) !== 0) process.exit(1);
// 后端 API（真机 USB 调试时可配合 .env 中 DEV_API_HOST=127.0.0.1）
if (run([...prefix, 'reverse', 'tcp:3000', 'tcp:3000']) !== 0) process.exit(1);

console.log('[adb-reverse] OK (Metro +' + port + ', API 3000). Reload app.');
console.log('[adb-reverse] USB 模式请在 .env 设置: DEV_API_HOST=127.0.0.1 后重新 npm run parent:android');
