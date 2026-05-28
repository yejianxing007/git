/**
 * Docker Compose wrapper: fixed project name (Chinese path breaks compose project name).
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: node scripts/db-compose.js <docker compose args...>');
  process.exit(1);
}

let cwd = root;
if (process.platform === 'win32') {
  const link = path.join(path.dirname(root), 'tongzhidun');
  if (fs.existsSync(link)) cwd = link;
}

const env = { ...process.env, COMPOSE_PROJECT_NAME: 'tongzhidun' };
const r = spawnSync('docker', ['compose', ...args], { cwd, env, stdio: 'inherit', shell: true });
process.exit(r.status === null ? 1 : r.status);
