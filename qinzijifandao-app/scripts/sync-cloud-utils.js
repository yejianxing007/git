/**
 * 微信云函数按目录单独上传，无法 require 上级目录。
 * 修改 cloudfunctions/common/utils.js 后运行：node scripts/sync-cloud-utils.js
 */
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..', 'cloudfunctions')
const src = path.join(root, 'common', 'utils.js')
const targets = ['login', 'tasks', 'dbInit', 'points'].map((name) => path.join(root, name, 'utils.js'))

if (!fs.existsSync(src)) {
  console.error('Missing source:', src)
  process.exit(1)
}

const content = fs.readFileSync(src, 'utf8').replace(
  /require\('\.\.\/common\/utils'\)/g,
  "require('./utils')",
)

for (const dest of targets) {
  const header =
    '/** 由 scripts/sync-cloud-utils.js 从 cloudfunctions/common/utils.js 同步，请勿直接改此文件 */\n'
  fs.writeFileSync(dest, header + content.replace(/^\/\*\*[\s\S]*?\*\/\n\n?/, ''), 'utf8')
  console.log('synced ->', dest)
}

console.log('Done. 请重新上传并部署 login、tasks、dbInit、points 云函数。')
