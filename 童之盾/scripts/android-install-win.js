/**
 * Windows: install Debug APK via junction (ASCII path) to avoid CMake/Kotlin issues.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const app = process.argv[2] || 'parent';
if (!['parent', 'child'].includes(app)) {
  console.error('Usage: node scripts/android-install-win.js <parent|child>');
  process.exit(1);
}

const APP_PACKAGES = {
  parent: 'com.tongzhidun.parent',
  child: 'com.tongzhidun.child',
};

function resolveAdb(androidDir) {
  const propsPath = path.join(androidDir, 'gradle.properties');
  let sdkDir = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdkDir && fs.existsSync(propsPath)) {
    const m = fs.readFileSync(propsPath, 'utf8').match(/^sdk\.dir=(.+)$/m);
    if (m) sdkDir = m[1].trim().replace(/\\/g, '/').replace(/\\:/g, ':');
  }
  if (!sdkDir) return 'adb';
  const adb = path.join(sdkDir.replace(/\//g, path.sep), 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
  return fs.existsSync(adb) ? adb : 'adb';
}

function runAdb(adb, args) {
  const r = spawnSync(adb, args, { stdio: 'inherit', shell: false });
  return r.status ?? 1;
}

/** 确保 ANDROID_SERIAL 对应设备已连接，避免 installDebug 报 device not found */
function ensureInstallTarget(adb) {
  const list = spawnSync(adb, ['devices'], { encoding: 'utf8' });
  const devices = (list.stdout || '')
    .split('\n')
    .slice(1)
    .map((line) => line.trim())
    .filter((line) => line.endsWith('\tdevice'))
    .map((line) => line.split('\t')[0]);

  const want = process.env.ANDROID_SERIAL;
  if (want) {
    if (!devices.includes(want)) {
      console.error(`[android-install-win] 找不到设备: ${want}`);
      console.error(`[android-install-win] 当前已连接: ${devices.join(', ') || '（无）'}`);
      console.error('[android-install-win] 请插好 USB、允许调试，或清除错误序列号:');
      console.error('  Remove-Item Env:ANDROID_SERIAL -ErrorAction SilentlyContinue');
      process.exit(1);
    }
    return;
  }

  const physical = devices.filter((d) => !d.startsWith('emulator-'));
  if (physical.length === 1) {
    process.env.ANDROID_SERIAL = physical[0];
    console.log(`[android-install-win] 自动选用真机: ${physical[0]}`);
  } else if (physical.length > 1) {
    console.error('[android-install-win] 连接了多台真机，请指定:');
    console.error('  $env:ANDROID_SERIAL="设备序列号"');
    process.exit(1);
  } else if (devices.length === 1) {
    console.log(`[android-install-win] 将安装到: ${devices[0]}`);
  } else if (devices.length === 0) {
    console.error('[android-install-win] 无可用设备，请连接真机或启动模拟器');
    process.exit(1);
  }
}

const projectRoot = path.resolve(__dirname, '..');
const parentDir = path.dirname(projectRoot);
const linkPath = path.join(parentDir, 'tongzhidun');

if (!fs.existsSync(linkPath)) {
  console.log(`[android-install-win] Creating junction: ${linkPath} -> ${projectRoot}`);
  const r = spawnSync('cmd', ['/c', 'mklink', '/J', linkPath, projectRoot], {
    stdio: 'inherit',
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const androidDir = path.join(linkPath, 'packages', `${app}-app`, 'android');
const gradlew = path.join(androidDir, 'gradlew.bat');
if (!fs.existsSync(gradlew)) {
  console.error(`Android project not found: ${androidDir}`);
  process.exit(1);
}

const port = app === 'child' ? '8082' : '8081';
const adb = resolveAdb(androidDir);
ensureInstallTarget(adb);

console.log(`[android-install-win] Installing ${app}-app (Metro ${port}) via ${linkPath}`);

// Stale CMake caches may still reference the Chinese project path; purge before build.
const nodeModules = path.join(linkPath, 'node_modules');
if (fs.existsSync(nodeModules)) {
  const purgeCxx = (dir) => {
    for (const name of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, name.name);
      if (name.isDirectory()) {
        if (name.name === '.cxx') {
          fs.rmSync(full, { recursive: true, force: true });
          console.log(`[android-install-win] Removed ${full}`);
        } else {
          purgeCxx(full);
        }
      }
    }
  };
  purgeCxx(nodeModules);
}

const r = spawnSync(
  gradlew,
  ['app:installDebug', `-PreactNativeDevServerPort=${port}`],
  { cwd: androidDir, stdio: 'inherit', shell: true },
);
if (r.status !== 0) process.exit(r.status ?? 1);

const pkg = APP_PACKAGES[app];
const serial = process.env.ANDROID_SERIAL;
const adbPrefix = serial ? ['-s', serial] : [];
console.log(`[android-install-win] adb reverse Metro ${port} + API 3000`);
runAdb(adb, [...adbPrefix, 'reverse', `tcp:${port}`, `tcp:${port}`]);
runAdb(adb, [...adbPrefix, 'reverse', 'tcp:3000', 'tcp:3000']);
const launch = runAdb(adb, [
  ...adbPrefix,
  'shell',
  'am',
  'start',
  '-n',
  `${pkg}/.MainActivity`,
]);
if (launch !== 0) {
  console.warn('[android-install-win] Launch failed. Open the app manually on the emulator.');
}

console.log(`[android-install-win] Done. Keep Metro running: npm run ${app}:start`);
