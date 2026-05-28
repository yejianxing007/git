import Taro from '@tarojs/taro'
import {lightenHex, normalizeChildAccent} from '@/utils/childTheme'
import {resolveCloudImageSrc} from '@/utils/cloudImage'
import {posterFontBold, posterFontRegular, REPORT_POSTER} from '@/utils/reportPosterTheme'

export interface PosterChildInfo {
  name: string
  avatarUrl: string | null
  avatarColor: string
}

/** 报告海报 / 长图右下角推广：微信搜一搜小程序码条 */
export const REPORT_PROMO_SRC = '/assets/images/report-promo.png'

const REPORT_PROMO_CANDIDATES = [
  REPORT_PROMO_SRC,
  'assets/images/report-promo.png',
  '../../assets/images/report-promo.png',
]

let cachedPromoLocalPath: string | null = null
let cachedPromoDataUrl: string | null = null
let cachedPromoDimensions: {width: number; height: number} | null = null

function normalizePackagePath(src: string): string {
  return src.startsWith('/') ? src : `/${src}`
}

/** 从代码包读取图片为 data URL（Canvas 2d 最稳） */
async function readPackageImageAsDataUrl(candidates: string[]): Promise<string | null> {
  if (cachedPromoDataUrl) return cachedPromoDataUrl
  const fs = Taro.getFileSystemManager()
  for (const src of candidates) {
    const filePath = normalizePackagePath(src)
    try {
      const res = await new Promise<{data: string}>((resolve, reject) => {
        fs.readFile({
          filePath,
          encoding: 'base64',
          success: (r) => resolve(r as {data: string}),
          fail: reject,
        })
      })
      if (typeof res.data === 'string' && res.data.length > 64) {
        const ext = filePath.split('.').pop()?.toLowerCase()
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'jpeg' : 'png'
        cachedPromoDataUrl = `data:image/${mime};base64,${res.data}`
        return cachedPromoDataUrl
      }
    } catch (err) {
      console.warn('[report-promo] readFile failed:', filePath, err)
    }
  }
  return null
}

async function canvasImageFromSrc(
  canvas: WechatMiniprogram.Canvas,
  src: string,
  widthHint: number,
  heightHint: number,
): Promise<LocalImageLoaded | null> {
  const img = canvas.createImage()
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('image load timeout')), 10000)
      img.onload = () => {
        clearTimeout(timer)
        resolve()
      }
      img.onerror = () => {
        clearTimeout(timer)
        reject(new Error('image onerror'))
      }
      img.src = src
    })
    const el = img as unknown as {width?: number; height?: number}
    const w = (el.width && el.width > 0 ? el.width : widthHint) || 1
    const h = (el.height && el.height > 0 ? el.height : heightHint) || 1
    return {img: img as unknown as CanvasImageSource, width: w, height: h}
  } catch (err) {
    console.warn('[canvasImageFromSrc] failed:', err)
    return null
  }
}

/** 解析打包后本地静态图路径（勿走云图解析） */
export async function resolveReportPromoLocalPath(): Promise<string | null> {
  if (cachedPromoLocalPath) return cachedPromoLocalPath
  for (const src of REPORT_PROMO_CANDIDATES) {
    try {
      const info = await Taro.getImageInfo({src})
      if (info.path) {
        cachedPromoLocalPath = info.path
        return info.path
      }
    } catch (err) {
      console.warn('[report-promo] getImageInfo failed:', src, err)
    }
  }
  return null
}

async function resolveReportPromoDimensions(): Promise<{width: number; height: number}> {
  if (cachedPromoDimensions) return cachedPromoDimensions
  for (const src of REPORT_PROMO_CANDIDATES) {
    try {
      const info = await Taro.getImageInfo({src})
      if (info.width > 0 && info.height > 0) {
        cachedPromoDimensions = {width: info.width, height: info.height}
        return cachedPromoDimensions
      }
    } catch {
      /* try next */
    }
  }
  return {width: 900, height: 290}
}

/** 专用于报告推广条：优先 readFile→base64，再 getImageInfo 路径 */
export async function loadReportPromoImage(
  canvas: WechatMiniprogram.Canvas,
): Promise<LocalImageLoaded | null> {
  const dims = await resolveReportPromoDimensions()
  const dataUrl = await readPackageImageAsDataUrl(REPORT_PROMO_CANDIDATES)
  if (dataUrl) {
    const fromData = await canvasImageFromSrc(canvas, dataUrl, dims.width, dims.height)
    if (fromData) return fromData
  }
  return loadLocalAssetImage(canvas, REPORT_PROMO_CANDIDATES)
}

export type LocalImageLoaded = {
  img: CanvasImageSource
  width: number
  height: number
}

/** 加载打包内本地图片（头像等，推广条请用 loadReportPromoImage） */
export async function loadLocalAssetImage(
  canvas: WechatMiniprogram.Canvas,
  candidates: string[],
): Promise<LocalImageLoaded | null> {
  for (const src of candidates) {
    try {
      const info = await Taro.getImageInfo({src})
      const loaded = await canvasImageFromSrc(
        canvas,
        info.path,
        info.width || 1,
        info.height || 1,
      )
      if (loaded) return loaded
    } catch (err) {
      console.warn('[loadLocalAssetImage] failed:', src, err)
    }
  }
  return null
}

/** 加载图片供 Canvas 2d 绘制（云头像等） */
export async function loadCanvasImage(
  canvas: WechatMiniprogram.Canvas,
  src: string,
): Promise<CanvasImageSource | null> {
  if (src.startsWith('/assets/') || src.startsWith('assets/')) {
    const local = await loadLocalAssetImage(canvas, [
      src,
      src.replace(/^\//, ''),
      src.startsWith('/') ? src : `/${src}`,
    ])
    return local?.img ?? null
  }
  try {
    const resolved = (await resolveCloudImageSrc(src)) || src
    const info = await Taro.getImageInfo({src: resolved})
    const img = canvas.createImage()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('image load failed'))
      img.src = info.path
    })
    return img as unknown as CanvasImageSource
  } catch {
    return null
  }
}

function clipCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
) {
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.closePath()
  ctx.clip()
}

/** 头像区：白圈 + 真实头像或姓名首字 + 右下角小徽章 */
export async function drawAvatarBadge(
  ctx: CanvasRenderingContext2D,
  canvas: WechatMiniprogram.Canvas,
  child: PosterChildInfo,
  cx: number,
  cy: number,
  radius: number,
  s: number,
  badgeEmoji: string,
) {
  const r = radius
  const ring = 4 * s

  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r + ring, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  ctx.fill()
  ctx.restore()

  ctx.save()
  clipCircle(ctx, cx, cy, r)
  const img =
    child.avatarUrl ? await loadCanvasImage(canvas, child.avatarUrl) : null
  if (img) {
    ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2)
  } else {
    ctx.fillStyle = normalizeChildAccent(child.avatarColor)
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
    ctx.fillStyle = '#FFFFFF'
    ctx.font = `bold ${r * 1.1}px sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText((child.name[0] || '宝'), cx, cy + 2 * s)
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
  }
  ctx.restore()

  const badgeR = 14 * s
  const bx = cx + r * 0.65
  const by = cy + r * 0.65
  ctx.beginPath()
  ctx.arc(bx, by, badgeR, 0, Math.PI * 2)
  ctx.fillStyle = '#FFFFFF'
  ctx.fill()
  ctx.strokeStyle = lightenHex(child.avatarColor, 0.35)
  ctx.lineWidth = 2 * s
  ctx.stroke()
  ctx.font = `${18 * s}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(badgeEmoji, bx, by + 1 * s)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
}

/** 头部装饰：云朵、星星 */
export function drawHeaderDecor(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  headerH: number,
  s: number,
) {
  const drawCloud = (x: number, y: number, scale: number) => {
    ctx.save()
    ctx.globalAlpha = 0.35
    ctx.fillStyle = '#FFFFFF'
    const u = scale * s
    ctx.beginPath()
    ctx.arc(x, y, 12 * u, 0, Math.PI * 2)
    ctx.arc(x + 14 * u, y - 4 * u, 14 * u, 0, Math.PI * 2)
    ctx.arc(x + 32 * u, y, 11 * u, 0, Math.PI * 2)
    ctx.arc(x + 18 * u, y + 6 * u, 10 * u, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  drawCloud(canvasW - 110 * s, 28 * s, 1)
  drawCloud(canvasW - 60 * s, 52 * s, 0.7)

  const stars = [
    {x: canvasW - 40 * s, y: 24 * s, r: 3},
    {x: canvasW - 150 * s, y: 40 * s, r: 2},
    {x: 30 * s, y: 18 * s, r: 2.5},
  ]
  for (const st of stars) {
    ctx.save()
    ctx.globalAlpha = 0.55
    ctx.fillStyle = '#FFF9E6'
    drawStar(ctx, st.x, st.y, st.r * s)
    ctx.restore()
  }

  drawCuteMascot(ctx, canvasW - 88 * s, headerH - 52 * s, s)
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath()
  for (let i = 0; i < 5; i++) {
    const a = (Math.PI * 2 * i) / 5 - Math.PI / 2
    const x = cx + Math.cos(a) * r
    const y = cy + Math.sin(a) * r
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
    const a2 = a + Math.PI / 5
    ctx.lineTo(cx + Math.cos(a2) * r * 0.45, cy + Math.sin(a2) * r * 0.45)
  }
  ctx.closePath()
  ctx.fill()
}

/** 温馨小 mascots：圆润小人 + 爱心 */
export function drawCuteMascot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
) {
  ctx.save()
  ctx.globalAlpha = 0.9

  ctx.fillStyle = '#FFE4C4'
  ctx.beginPath()
  ctx.arc(x, y, 22 * s, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#333333'
  ctx.beginPath()
  ctx.arc(x - 7 * s, y - 2 * s, 2.5 * s, 0, Math.PI * 2)
  ctx.arc(x + 7 * s, y - 2 * s, 2.5 * s, 0, Math.PI * 2)
  ctx.fill()

  ctx.strokeStyle = '#E57373'
  ctx.lineWidth = 2 * s
  ctx.beginPath()
  ctx.arc(x, y + 6 * s, 8 * s, 0.15 * Math.PI, 0.85 * Math.PI)
  ctx.stroke()

  ctx.fillStyle = '#FF8A80'
  ctx.beginPath()
  ctx.moveTo(x + 28 * s, y - 8 * s)
  ctx.bezierCurveTo(x + 34 * s, y - 18 * s, x + 46 * s, y - 2 * s, x + 38 * s, y + 6 * s)
  ctx.bezierCurveTo(x + 32 * s, y + 14 * s, x + 26 * s, y + 4 * s, x + 28 * s, y - 8 * s)
  ctx.fill()

  ctx.restore()
}

/** 鼓励语气泡卡片 */
export function drawEncouragementBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  main: string,
  sub: string,
  accentColor: string,
  s: number,
): number {
  const accent = normalizeChildAccent(accentColor)
  const padX = 16 * s
  const padY = 14 * s
  const mainLines = wrapText(
    ctx,
    main,
    w - padX * 2 - 8 * s,
    posterFontBold(16, s),
  )
  const subLines = wrapText(ctx, sub, w - padX * 2 - 8 * s, posterFontRegular(14, s))
  const h = padY * 2 + mainLines.length * 20 * s + 8 * s + subLines.length * 16 * s + 8 * s

  drawRoundRect(ctx, x, y, w, h, 14 * s)
  ctx.fillStyle = 'rgba(255,255,255,0.92)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'
  ctx.lineWidth = 1 * s
  ctx.stroke()

  ctx.fillStyle = accent
  ctx.font = `bold ${28 * s}px serif`
  ctx.fillText('“', x + padX - 4 * s, y + padY + 18 * s)

  ctx.fillStyle = REPORT_POSTER.encourageMain
  ctx.font = posterFontBold(16, s)
  mainLines.forEach((ln, i) => {
    ctx.fillText(ln, x + padX + 10 * s, y + padY + 22 * s + i * 20 * s)
  })

  const subY = y + padY + 22 * s + mainLines.length * 20 * s + 10 * s
  ctx.fillStyle = REPORT_POSTER.encourageSub
  ctx.font = posterFontRegular(14, s)
  subLines.forEach((ln, i) => {
    ctx.fillText(ln, x + padX + 10 * s, subY + i * 16 * s)
  })

  drawMiniHeart(ctx, x + w - 28 * s, y + h - 22 * s, 8 * s, accent)
  return h
}

function drawMiniHeart(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  accentColor: string,
) {
  ctx.save()
  ctx.fillStyle = lightenHex(accentColor, 0.45)
  ctx.beginPath()
  ctx.moveTo(x, y + size * 0.3)
  ctx.bezierCurveTo(x, y, x - size, y, x - size, y + size * 0.35)
  ctx.bezierCurveTo(x - size, y + size, x, y + size * 1.2, x, y + size * 1.5)
  ctx.bezierCurveTo(x, y + size * 1.2, x + size, y + size, x + size, y + size * 0.35)
  ctx.bezierCurveTo(x + size, y, x, y, x, y + size * 0.3)
  ctx.fill()
  ctx.restore()
}

/** 底部温馨插图：小草 + 太阳 + 飘带 */
export function drawFooterScene(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  y: number,
  accentColor: string,
  s: number,
) {
  const accent = normalizeChildAccent(accentColor)
  const sunX = canvasW - 56 * s
  const sunY = y + 8 * s
  ctx.save()
  ctx.globalAlpha = 0.85
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 22 * s)
  sunGrad.addColorStop(0, lightenHex(accent, 0.55))
  sunGrad.addColorStop(1, accent)
  ctx.fillStyle = sunGrad
  ctx.beginPath()
  ctx.arc(sunX, sunY, 18 * s, 0, Math.PI * 2)
  ctx.fill()
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI * 2 * i) / 8
    ctx.strokeStyle = lightenHex(accent, 0.4)
    ctx.lineWidth = 2 * s
    ctx.beginPath()
    ctx.moveTo(sunX + Math.cos(a) * 22 * s, sunY + Math.sin(a) * 22 * s)
    ctx.lineTo(sunX + Math.cos(a) * 30 * s, sunY + Math.sin(a) * 30 * s)
    ctx.stroke()
  }
  ctx.restore()

  const grass = [
    {x: 40 * s, h: 28},
    {x: 70 * s, h: 22},
    {x: 100 * s, h: 32},
    {x: 130 * s, h: 24},
  ]
  for (const g of grass) {
    ctx.strokeStyle = '#81C784'
    ctx.lineWidth = 3 * s
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(g.x, y + 40 * s)
    ctx.quadraticCurveTo(g.x - 8 * s, y + (40 - g.h) * s, g.x, y + (40 - g.h) * s)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(g.x, y + 40 * s)
    ctx.quadraticCurveTo(g.x + 8 * s, y + (40 - g.h * 0.8) * s, g.x + 6 * s, y + (40 - g.h * 0.9) * s)
    ctx.stroke()
  }

  ctx.fillStyle = lightenHex(accent, 0.75)
  ctx.globalAlpha = 0.45
  ctx.beginPath()
  ctx.ellipse(canvasW / 2, y + 20 * s, canvasW * 0.45, 12 * s, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

export type ReportPromoLayout = {
  targetW: number
  targetH: number
  totalHeight: number
}

/** 推广条在海报上的最大占位（逻辑 px，约 3:1 横条） */
const PROMO_MAX_LOGIC_W = 300  // 原来 272，加宽更醒目
const PROMO_MAX_LOGIC_H = 96   // 原来 88，略增高

/** 按原图比例缩放，避免 drawImage 拉伸变形 */
export function fitPromoDrawSize(
  imgW: number,
  imgH: number,
  s: number,
): {targetW: number; targetH: number} {
  const maxW = PROMO_MAX_LOGIC_W * s
  const maxH = PROMO_MAX_LOGIC_H * s
  if (imgW <= 0 || imgH <= 0) {
    return {targetW: maxW, targetH: Math.round(maxW * (maxH / maxW))}
  }
  const scale = Math.min(maxW / imgW, maxH / imgH)
  return {targetW: imgW * scale, targetH: imgH * scale}
}

/** 预计算推广条占位高度（逻辑像素 × s） */
export async function measureReportPromoLayout(s: number): Promise<ReportPromoLayout> {
  const marginB = 14 * s
  const pad = 8 * s
  const dims = await resolveReportPromoDimensions()
  const {targetW, targetH} = fitPromoDrawSize(dims.width, dims.height, s)
  return {targetW, targetH, totalHeight: targetH + pad * 2 + marginB + 12 * s}
}

function drawPromoFallback(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasBottom: number,
  s: number,
): number {
  const marginR = 16 * s
  const marginB = 14 * s
  const w = 280 * s
  const h = 72 * s
  const x = canvasW - w - marginR
  const y = canvasBottom - h - marginB

  drawRoundRect(ctx, x, y, w, h, 12 * s)
  ctx.fillStyle = 'rgba(255,255,255,0.96)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.08)'
  ctx.lineWidth = 1 * s
  ctx.stroke()

  ctx.fillStyle = REPORT_POSTER.foreground
  ctx.font = posterFontBold(14, s)
  ctx.fillText('微信搜一搜', x + 16 * s, y + 26 * s)
  ctx.fillStyle = REPORT_POSTER.primary
  ctx.font = posterFontBold(18, s)
  ctx.fillText('亲子积分岛', x + 16 * s, y + 52 * s)
  return h + marginB + 8 * s
}

/**
 * 在画布底部居中绘制小程序推广图（微信搜一搜 亲子积分岛）
 * @param canvasBottom 导出区域底边 y（逻辑像素）
 */
export async function drawReportPromoBanner(
  ctx: CanvasRenderingContext2D,
  canvas: WechatMiniprogram.Canvas,
  canvasW: number,
  canvasBottom: number,
  s: number,
  _layout?: ReportPromoLayout,
): Promise<number> {
  const marginB = 16 * s
  const pad = 10 * s
  const loaded = await loadReportPromoImage(canvas)
  if (!loaded) {
    console.warn('[drawReportPromoBanner] promo image missing, using text fallback')
    return drawPromoFallback(ctx, canvasW, canvasBottom, s)
  }

  const {targetW, targetH} = fitPromoDrawSize(loaded.width, loaded.height, s)

  // 居中布局（原来是右对齐）
  const x = (canvasW - targetW) / 2
  const y = canvasBottom - targetH - marginB - pad
  const cardW = targetW + pad * 2
  const cardH = targetH + pad * 2

  // 绘制白色卡片背景（圆角）
  drawRoundRect(ctx, x - pad, y - pad, cardW, cardH, 14 * s)
  ctx.fillStyle = 'rgba(255,255,255,0.98)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,140,66,0.2)'  // 使用主题色边框
  ctx.lineWidth = 1.5 * s
  ctx.stroke()

  // 绘制推广图片（带圆角）
  drawRoundRect(ctx, x, y, targetW, targetH, 10 * s)
  ctx.save()
  ctx.clip()
  ctx.drawImage(loaded.img, x, y, targetW, targetH)
  ctx.restore()

  return cardH + marginB
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string,
): string[] {
  ctx.font = font
  const lines: string[] = []
  let line = ''
  for (const ch of text) {
    const test = line + ch
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = ch
    } else {
      line = test
    }
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}
