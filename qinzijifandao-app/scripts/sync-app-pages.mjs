/**
 * 将 src/app.config.ts 中的 pages 列表同步到 dist/app.json，避免 dev 产物缺页导致 navigateTo 失败。
 */
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const appConfigPath = path.join(root, 'src/app.config.ts')
const distAppJsonPath = path.join(root, 'dist/app.json')

const APP_NAV_TITLE = '宝贝打卡'
const LEGACY_NAV_TITLE = '游骋打卡'

export function readPagesFromAppConfig() {
  const src = fs.readFileSync(appConfigPath, 'utf8')
  const block = src.match(/const pages\s*=\s*\[([\s\S]*?)\]\s*(?:\n|export)/)
  if (!block) throw new Error('无法在 src/app.config.ts 中解析 pages 数组')
  return [...block[1].matchAll(/['"](pages\/[^'"]+)['"]/g)].map((m) => m[1])
}

export function syncDistAppJson({createIfMissing = false} = {}) {
  const pages = readPagesFromAppConfig()
  if (!pages.length) throw new Error('pages 列表为空')

  let app = {pages: [], window: {}, tabBar: {}}
  if (fs.existsSync(distAppJsonPath)) {
    app = JSON.parse(fs.readFileSync(distAppJsonPath, 'utf8'))
  } else if (!createIfMissing) {
    return {ok: false, reason: 'no-dist', pages}
  }

  const before = JSON.stringify(app.pages || [])
  app.pages = pages
  if (app.window?.navigationBarTitleText === LEGACY_NAV_TITLE) {
    app.window.navigationBarTitleText = APP_NAV_TITLE
  }
  fs.mkdirSync(path.dirname(distAppJsonPath), {recursive: true})
  fs.writeFileSync(distAppJsonPath, JSON.stringify(app, null, 2), 'utf8')
  const changed = before !== JSON.stringify(pages)
  return {ok: true, changed, pages}
}

function main() {
  if (!fs.existsSync(appConfigPath)) {
    console.error('[sync-app-pages] 缺少 src/app.config.ts')
    process.exit(1)
  }
  const result = syncDistAppJson({createIfMissing: true})
  if (!result.ok) {
    console.warn('[sync-app-pages] dist/app.json 不存在，请先执行 pnpm dev:weapp')
    process.exit(1)
  }
  console.log(
    `[sync-app-pages] ${result.changed ? '已更新' : '已校验'} dist/app.json，共 ${result.pages.length} 个页面`,
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
}
