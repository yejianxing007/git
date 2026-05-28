/**
 * Taro 4 + Vite 将样式打进 app-origin.wxss，但微信开发者工具仍会为各页面查找 page.wxss。
 * 本脚本为 dist/app.json 中缺失的页面补空 wxss，避免 ENOENT 编译错误。
 */
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {syncDistAppJson} from './sync-app-pages.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const distDir = path.join(root, 'dist')
const appJsonPath = path.join(distDir, 'app.json')

const STUB =
  '/* 页面样式由 app.wxss -> app-origin.wxss 统一提供；本文件仅供微信开发者工具编译 */\n'

const APP_NAV_TITLE = '宝贝打卡'
const LEGACY_NAV_TITLE = '游骋打卡'

function patchNavTitles(distDir) {
  const appJsonPath = path.join(distDir, 'app.json')
  if (fs.existsSync(appJsonPath)) {
    const app = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'))
    const t = app.window?.navigationBarTitleText
    if (t === LEGACY_NAV_TITLE || t === '游骋行为积分打卡') {
      app.window.navigationBarTitleText = APP_NAV_TITLE
      fs.writeFileSync(appJsonPath, JSON.stringify(app, null, 2), 'utf8')
      console.log('[ensure-page-wxss] patched app.json navigationBarTitleText')
    }
  }
  const indexJsonPath = path.join(distDir, 'pages/index/index.json')
  if (fs.existsSync(indexJsonPath)) {
    const pageJson = JSON.parse(fs.readFileSync(indexJsonPath, 'utf8'))
    if (pageJson.navigationBarTitleText === LEGACY_NAV_TITLE) {
      pageJson.navigationBarTitleText = APP_NAV_TITLE
      fs.writeFileSync(indexJsonPath, JSON.stringify(pageJson, null, 2), 'utf8')
      console.log('[ensure-page-wxss] patched pages/index/index.json')
    }
  }
}

function main() {
  if (!fs.existsSync(appJsonPath)) {
    console.warn('[ensure-page-wxss] dist/app.json 不存在，请先执行 pnpm dev:weapp 或 pnpm build:weapp')
    process.exit(1)
  }
  try {
    const sync = syncDistAppJson()
    if (sync.changed) {
      console.log('[ensure-page-wxss] 已从 src/app.config.ts 同步 pages 到 dist/app.json')
    }
  } catch (e) {
    console.warn('[ensure-page-wxss] sync pages skipped:', e.message)
  }
  const app = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'))
  const pages = app.pages || []
  let created = 0
  for (const page of pages) {
    const wxssPath = path.join(distDir, `${page}.wxss`)
    if (fs.existsSync(wxssPath)) continue
    fs.mkdirSync(path.dirname(wxssPath), {recursive: true})
    fs.writeFileSync(wxssPath, STUB, 'utf8')
    created++
    console.log('[ensure-page-wxss] created', path.relative(distDir, wxssPath))
  }
  patchNavTitles(distDir)
  console.log(`[ensure-page-wxss] done, ${created} file(s) created, ${pages.length} page(s) checked`)
}

main()
