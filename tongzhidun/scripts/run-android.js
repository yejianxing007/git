/**
 * Windows：含中文路径时用 junction + gradlew 安装；其它平台走 react-native run-android。
 */
const { spawnSync } = require('child_process');
const path = require('path');

const app = process.argv[2];
if (!app || !['parent', 'child'].includes(app)) {
  console.error('Usage: node scripts/run-android.js <parent|child>');
  process.exit(1);
}

const root = path.join(__dirname, '..');
const workspace = `packages/${app}-app`;

if (process.platform === 'win32') {
  const winScript = path.join(__dirname, 'android-install-win.js');
  const r = spawnSync(process.execPath, [winScript, app], {
    cwd: root,
    stdio: 'inherit',
  });
  process.exit(r.status === null ? 1 : r.status);
}

const r = spawnSync('npm', ['run', 'android', '-w', workspace], {
  cwd: root,
  stdio: 'inherit',
  shell: true,
});
process.exit(r.status === null ? 1 : r.status);
