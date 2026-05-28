import Taro from '@tarojs/taro'
import type {Report, DailyScore, CategoryScore} from '@/db/types'
import {APP_NAME} from '@/constants/brand'
import {buildReportInsights} from '@/utils/reportInsights'
import {pickEncouragement} from '@/utils/reportEncouragement'
import {
  type PosterChildInfo,
  drawAvatarBadge,
  drawHeaderDecor,
  drawEncouragementBubble,
  drawFooterScene,
  drawReportPromoBanner,
  measureReportPromoLayout,
} from '@/utils/reportPosterArt'
import {buildPosterTheme, type PosterTheme, hexToRgba} from '@/utils/childTheme'
import {posterFontBold, posterFontMedium, posterFontRegular, REPORT_POSTER} from '@/utils/reportPosterTheme'

/** 海报设计稿宽度（逻辑 px，与页面 375 一致） */
export const POSTER_LOGIC_W = 375

function setupPosterCanvas(
  canvas: WechatMiniprogram.Canvas,
  logicHCap: number,
): {
  ctx: CanvasRenderingContext2D
  dpr: number
  logicW: number
  logicHCap: number
  s: number
} {
  const dpr = Taro.getWindowInfo().pixelRatio ?? 2
  canvas.width = POSTER_LOGIC_W * dpr
  canvas.height = logicHCap * dpr
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.scale(dpr, dpr)
  return {ctx, dpr, logicW: POSTER_LOGIC_W, logicHCap, s: 1}
}

/** 竖版海报导出高度：页脚文案底 + 间距 + 推广条 */
function computePosterExportHeight(
  footerY: number,
  promoLayout: {totalHeight: number},
  s: number,
): number {
  const footerTextBottom = footerY + 64 * s
  const gapBeforePromo = 14 * s
  return Math.ceil(footerTextBottom + gapBeforePromo + promoLayout.totalHeight)
}

function exportPosterImage(
  canvas: WechatMiniprogram.Canvas,
  logicW: number,
  exportLogicH: number,
  dpr: number,
  page?: Taro.PageInstance | null,
): Promise<string> {
  const pixelW = Math.floor(logicW * dpr)
  const pixelH = Math.floor(exportLogicH * dpr)
  const exportPage = page ?? Taro.getCurrentInstance()?.page
  return new Promise<string>((resolve, reject) => {
    setTimeout(() => {
      Taro.canvasToTempFilePath(
        {
          canvas,
          x: 0,
          y: 0,
          width: pixelW,
          height: pixelH,
          /** 与画布像素 1:1 导出，避免缩小导致模糊、变形 */
          destWidth: pixelW,
          destHeight: pixelH,
          fileType: 'png',
          success: (res) => resolve(res.tempFilePath),
          fail: (err) => reject(err),
        },
        exportPage,
      )
    }, 1000)
  })
}

function fmtDate(str: string) {
  const d = new Date(str + 'T00:00:00')
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

function fmtShort(str: string) {
  const d = new Date(str + 'T00:00:00')
  return `${d.getMonth() + 1}/${d.getDate()}`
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

function drawSummaryCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  report: Report,
  theme: PosterTheme,
  s: number,
) {
  const h = 100 * s
  drawRoundRect(ctx, x, y, w, h, 16 * s)
  ctx.fillStyle = REPORT_POSTER.cardBg
  ctx.fill()

  const cols = [
    {value: String(report.summary?.total_score ?? 0), label: '总积分', color: theme.primary},
    {value: String(report.summary?.checkin_days ?? 0), label: '打卡天数', color: REPORT_POSTER.foreground},
    {value: String(report.summary?.game_minutes ?? 0), label: '游戏分钟', color: REPORT_POSTER.foreground},
  ]
  const colW = w / 3
  cols.forEach((col, i) => {
    const cx = x + colW * i + colW / 2
    ctx.fillStyle = col.color
    ctx.font = posterFontBold(24, s)
    ctx.textAlign = 'center'
    ctx.fillText(col.value, cx, y + 48 * s)
    ctx.fillStyle = REPORT_POSTER.muted
    ctx.font = posterFontRegular(14, s)
    ctx.fillText(col.label, cx, y + 78 * s)
  })
  ctx.textAlign = 'left'
}

function drawDailyBars(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  data: DailyScore[],
  theme: PosterTheme,
  s: number,
) {
  const rows = data.filter((d) => d.score > 0)
  const titleH = 36 * s
  const chartH = 120 * s
  const labelH = 22 * s

  ctx.fillStyle = REPORT_POSTER.foreground
  ctx.font = posterFontBold(20, s)
  ctx.fillText('每日得分趋势', x, y + 22 * s)

  if (rows.length === 0) {
    ctx.fillStyle = REPORT_POSTER.mutedLight
    ctx.font = posterFontRegular(16, s)
    ctx.fillText('本周期暂无打卡得分', x, y + titleH + 40 * s)
    return titleH + chartH + labelH
  }

  const maxScore = Math.max(...rows.map((d) => d.score), 1)
  const barAreaY = y + titleH
  const groupW = Math.min(48 * s, (w - 20 * s) / rows.length)
  const barW = groupW * 0.65
  const startX = x + (w - rows.length * groupW) / 2

  rows.forEach((d, i) => {
    const cx = startX + i * groupW + groupW / 2
    const bh = Math.max((d.score / maxScore) * chartH, 8 * s)
    const by = barAreaY + chartH - bh
    drawRoundRect(ctx, cx - barW / 2, by, barW, bh, 4 * s)
    const barGrad = ctx.createLinearGradient(cx, by, cx, by + bh)
    barGrad.addColorStop(0, REPORT_POSTER.primaryLight)
    barGrad.addColorStop(1, theme.primary)
    ctx.fillStyle = barGrad
    ctx.fill()
    ctx.fillStyle = bh >= 20 * s ? '#FFFFFF' : theme.primary
    ctx.font = posterFontBold(11, s)
    ctx.textAlign = 'center'
    ctx.fillText(String(d.score), cx, bh >= 20 * s ? by + bh / 2 + 4 * s : by - 6 * s)
    ctx.fillStyle = REPORT_POSTER.mutedLight
    ctx.font = posterFontRegular(12, s)
    ctx.fillText(fmtShort(d.date), cx, barAreaY + chartH + 16 * s)
  })
  ctx.textAlign = 'left'
  return titleH + chartH + labelH
}

function drawCategoryList(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  items: CategoryScore[],
  theme: PosterTheme,
  s: number,
) {
  if (items.length === 0) return 0
  ctx.fillStyle = REPORT_POSTER.foreground
  ctx.font = posterFontBold(20, s)
  ctx.fillText('各维度得分', x, y + 22 * s)

  let cy = y + 40 * s
  const max = Math.max(...items.map((c) => Math.abs(c.total_score)), 1)
  const sorted = [...items].sort((a, b) => b.total_score - a.total_score).slice(0, 5)

  for (const item of sorted) {
    ctx.fillStyle = REPORT_POSTER.foreground
    ctx.font = posterFontMedium(18, s)
    ctx.fillText(item.category, x, cy)
    ctx.textAlign = 'right'
    ctx.fillStyle = item.total_score < 0 ? REPORT_POSTER.destructive : theme.primary
    ctx.font = posterFontBold(18, s)
    ctx.fillText(`${item.total_score} 分`, x + w, cy)
    ctx.textAlign = 'left'
    cy += 22 * s

    const barW = w * Math.min(1, Math.abs(item.total_score) / max)
    drawRoundRect(ctx, x, cy, w, 8 * s, 4 * s)
    ctx.fillStyle = '#EEEEEE'
    ctx.fill()
    if (barW > 0) {
      drawRoundRect(ctx, x, cy, barW, 8 * s, 4 * s)
      ctx.fillStyle = item.total_score < 0 ? '#EF4444' : theme.primary
      ctx.fill()
    }
    cy += 18 * s
  }
  return cy - y + 8 * s
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, font: string): string[] {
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

function drawOverviewBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  overview: string,
  checkinRate: number,
  theme: PosterTheme,
  s: number,
) {
  const padX = 16 * s
  const titleH = 36 * s
  const lineH = 22 * s
  const lines = wrapLines(ctx, overview, w - padX * 2, posterFontRegular(16, s))
  const blockH = titleH + lines.length * lineH + 16 * s
  drawRoundRect(ctx, x, y, w, blockH, 14 * s)
  ctx.fillStyle = REPORT_POSTER.cardBg
  ctx.fill()
  ctx.strokeStyle = hexToRgba(theme.primary, 0.2)
  ctx.lineWidth = 1.5 * s
  ctx.stroke()

  ctx.textBaseline = 'top'
  ctx.fillStyle = REPORT_POSTER.foreground
  ctx.font = posterFontBold(18, s)
  ctx.fillText('本期概览', x + padX, y + 14 * s)
  ctx.fillStyle = theme.primary
  ctx.font = posterFontBold(14, s)
  ctx.textAlign = 'right'
  ctx.fillText(`打卡率 ${checkinRate}%`, x + w - padX, y + 16 * s)
  ctx.textAlign = 'left'

  ctx.fillStyle = REPORT_POSTER.foreground
  ctx.font = posterFontRegular(16, s)
  let bodyY = y + titleH
  for (const ln of lines) {
    ctx.fillText(ln, x + padX, bodyY)
    bodyY += lineH
  }
  ctx.textBaseline = 'alphabetic'
  return blockH + 12 * s
}

function drawNextStepsBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  steps: {title: string; desc: string}[],
  theme: PosterTheme,
  s: number,
) {
  const sectionTitleH = 32 * s
  const stepTitleLineH = 24 * s
  const descLineH = 22 * s
  const stepGap = 14 * s

  ctx.textBaseline = 'top'
  ctx.fillStyle = REPORT_POSTER.foreground
  ctx.font = posterFontBold(20, s)
  ctx.fillText('下次努力方向', x, y)

  let cy = y + sectionTitleH
  const shown = steps.slice(0, 2)
  for (let i = 0; i < shown.length; i++) {
    const step = shown[i]
    ctx.font = posterFontBold(14, s)
    ctx.fillStyle = theme.primary
    ctx.fillText(String(i + 1), x, cy)
    ctx.font = posterFontBold(18, s)
    ctx.fillStyle = REPORT_POSTER.foreground
    ctx.fillText(step.title, x + 22 * s, cy)
    cy += stepTitleLineH

    const descLines = wrapLines(ctx, step.desc, w, posterFontRegular(16, s))
    ctx.font = posterFontRegular(16, s)
    ctx.fillStyle = REPORT_POSTER.muted
    for (const ln of descLines) {
      ctx.fillText(ln, x, cy)
      cy += descLineH
    }
    cy += stepGap
  }
  ctx.textBaseline = 'alphabetic'
  return cy - y + 8 * s
}

function drawHighlights(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  report: Report,
  s: number,
) {
  const titleH = 32 * s
  const lineH = 24 * s

  ctx.textBaseline = 'top'
  ctx.fillStyle = REPORT_POSTER.foreground
  ctx.font = posterFontBold(20, s)
  ctx.fillText('亮点与待改进', x, y)

  let cy = y + titleH
  ctx.font = posterFontRegular(16, s)
  ctx.fillStyle = REPORT_POSTER.mutedMid

  const h = report.highlights
  if (h?.best_task) {
    ctx.fillText(`最佳：${h.best_task}  +${h.best_score} 分`, x, cy)
    cy += lineH
  }
  if (h?.worst_task && h.worst_task !== h.best_task) {
    ctx.fillText(`待提升：${h.worst_task}  ${h.worst_score} 分`, x, cy)
    cy += lineH
  }
  if (!h?.best_task && !h?.worst_task) {
    ctx.fillText('继续保持打卡，亮点会自动浮现', x, cy)
    cy += lineH
  }
  ctx.textBaseline = 'alphabetic'
  return cy - y + 8 * s
}

/**
 * 在页面内隐藏的 type=2d canvas 上绘制报告海报并导出临时图片路径
 */
export async function generateReportPoster(
  report: Report,
  child: PosterChildInfo,
  canvasSelector = '#report-poster-canvas',
): Promise<string> {
  const childName = child.name || '宝贝'
  const theme = buildPosterTheme(child.avatarColor)
  const query = Taro.createSelectorQuery()
  const page = Taro.getCurrentInstance()?.page
  const q = page ? query.in(page) : query

  const nodeRes = await new Promise<any[]>((resolve) => {
    q.select(canvasSelector).fields({node: true, size: true}).exec((res) => resolve(res as any[]))
  })

  const canvas = nodeRes?.[0]?.node as WechatMiniprogram.Canvas | undefined
  if (!canvas) throw new Error('Canvas 未就绪，请稍后重试')

  const logicHCap = 2000
  const {ctx, dpr, logicW, s} = setupPosterCanvas(canvas, logicHCap)
  const canvasW = logicW
  const pad = 24 * s
  const contentW = canvasW - pad * 2

  ctx.fillStyle = REPORT_POSTER.pageBg
  ctx.fillRect(0, 0, canvasW, logicHCap)

  const headerH = 268 * s
  const grad = ctx.createLinearGradient(0, 0, 0, headerH)
  grad.addColorStop(0, theme.primary)
  grad.addColorStop(1, theme.primaryLight)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, canvasW, headerH)

  drawHeaderDecor(ctx, canvasW, headerH, s)

  const insights = buildReportInsights(report, childName)
  const {main: encourageMain, sub: encourageSub} = pickEncouragement(childName, insights)

  const avatarCx = pad + 40 * s
  const avatarCy = 88 * s
  const avatarR = 36 * s
  await drawAvatarBadge(
    ctx,
    canvas,
    child,
    avatarCx,
    avatarCy,
    avatarR,
    s,
    insights.performanceEmoji,
  )

  const textLeft = pad + 92 * s
  ctx.fillStyle = '#FFFFFF'
  ctx.font = posterFontBold(24, s)
  ctx.fillText(`${childName}的行为报告`, textLeft, 72 * s)
  ctx.font = posterFontRegular(16, s)
  ctx.fillStyle = 'rgba(255,255,255,0.92)'
  const typeLabel =
    ({manual: '手动生成', weekly: '每周自动', monthly: '每月自动'} as Record<string, string>)[
      report.report_type
    ] ?? report.report_type
  ctx.fillText(typeLabel, textLeft, 96 * s)
  ctx.font = posterFontMedium(18, s)
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  ctx.fillText(`${fmtDate(report.period_start)} — ${fmtDate(report.period_end)}`, textLeft, 118 * s)

  ctx.font = posterFontBold(12, s)
  ctx.fillStyle = 'rgba(255,255,255,0.95)'
  const perfLabel = `${insights.performanceEmoji} ${insights.performanceLabel}`
  const perfW = ctx.measureText(perfLabel).width + 20 * s
  drawRoundRect(ctx, textLeft, 126 * s, perfW, 24 * s, 12 * s)
  ctx.fillStyle = 'rgba(255,255,255,0.25)'
  ctx.fill()
  ctx.fillStyle = '#FFFFFF'
  ctx.fillText(perfLabel, textLeft + 10 * s, 143 * s)

  const bubbleH = drawEncouragementBubble(
    ctx,
    pad,
    158 * s,
    contentW,
    encourageMain,
    encourageSub,
    theme.primary,
    s,
  )

  let y = 158 * s + bubbleH + 20 * s
  drawSummaryCard(ctx, pad, y, contentW, report, theme, s)
  y += 120 * s

  y += drawOverviewBlock(ctx, pad, y, contentW, insights.overview, insights.checkinRate, theme, s)
  y += drawNextStepsBlock(
    ctx,
    pad,
    y,
    contentW,
    insights.nextSteps.map((st) => ({title: st.title, desc: st.desc})),
    theme,
    s,
  ) + 12 * s

  y += drawDailyBars(ctx, pad, y, contentW, report.daily_scores ?? [], theme, s) + 16 * s
  y += drawCategoryList(ctx, pad, y, contentW, report.category_scores ?? [], theme, s) + 16 * s
  y += drawHighlights(ctx, pad, y, contentW, report, s) + 16 * s

  const footerY = y + 24 * s
  drawFooterScene(ctx, canvasW, footerY, theme.primary, s)

  ctx.fillStyle = REPORT_POSTER.muted
  ctx.font = posterFontRegular(14, s)
  ctx.textAlign = 'center'
  ctx.fillText(`${APP_NAME} · 让成长看得见`, canvasW / 2, footerY + 56 * s)
  ctx.textAlign = 'left'

  const promoLayout = await measureReportPromoLayout(s)
  const exportLogicH = Math.min(logicHCap, computePosterExportHeight(footerY, promoLayout, s))
  await drawReportPromoBanner(ctx, canvas, canvasW, exportLogicH, s, promoLayout)

  return exportPosterImage(canvas, logicW, exportLogicH, dpr, page)
}

/** 生成海报并弹出分享/保存选项 */
export async function publishReportPoster(
  report: Report,
  child: PosterChildInfo,
): Promise<void> {
  Taro.showLoading({title: '正在生成海报...', mask: true})
  try {
    const path = await generateReportPoster(report, child)
    Taro.hideLoading()

    await new Promise<void>((resolve) => {
      Taro.showActionSheet({
        itemList: ['转发给微信好友', '保存到相册', '预览海报'],
        success: async (res) => {
          try {
            if (res.tapIndex === 0) {
              const wx = (Taro as unknown as {showShareImageMenu?: (o: {path: string}) => void})
                .showShareImageMenu
              if (wx) {
                wx({path})
              } else {
                Taro.previewImage({urls: [path], current: path})
                Taro.showToast({title: '请长按图片转发', icon: 'none', duration: 2500})
              }
            } else if (res.tapIndex === 1) {
              await Taro.saveImageToPhotosAlbum({filePath: path})
              Taro.showToast({title: '已保存到相册', icon: 'success'})
            } else if (res.tapIndex === 2) {
              Taro.previewImage({urls: [path], current: path})
            }
          } catch (err: unknown) {
            const msg = (err as {errMsg?: string})?.errMsg ?? ''
            if (msg.includes('auth deny') || msg.includes('authorize')) {
              Taro.showModal({
                title: '需要相册权限',
                content: '请允许访问相册以保存海报',
                showCancel: false,
              })
            } else {
              Taro.showToast({title: '操作失败', icon: 'none'})
            }
          }
          resolve()
        },
        fail: () => resolve(),
      })
    })
  } catch (err) {
    console.error('publishReportPoster:', err)
    Taro.hideLoading()
    Taro.showToast({title: '海报生成失败，请重试', icon: 'none'})
  }
}
