import Taro, {useShareAppMessage, useShareTimeline} from '@tarojs/taro'
import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import {generateReport, getReports} from '@/db/api'
import {useChild} from '@/contexts/ChildContext'
import type {Report, DailyScore, CategoryScore} from '@/db/types'
import {localDateStr} from '@/utils/date'
import {APP_NAME} from '@/constants/brand'
import {drawReportPromoBanner, measureReportPromoLayout} from '@/utils/reportPosterArt'
import {posterFontBold, posterFontRegular, REPORT_POSTER} from '@/utils/reportPosterTheme'

const PRIMARY = '#FF8C42'
const PRIMARY_LIGHT = 'rgba(255,140,66,0.15)'
const RADAR_CATEGORIES = ['早起', '运动', '学习', '家务', '情绪']
const RADAR_CATEGORY_MAP: Record<string, string> = {
 早起: '早起', 运动: '运动', 学习: '学习', 家务: '家务', 情绪: '情绪',
 morning: '早起', exercise: '运动', sport: '运动',
 study: '学习', read: '学习', homework: '学习',
 chore: '家务', housework: '家务',
 mood: '情绪', emotion: '情绪', behavior: '情绪',
}

type PeriodKey = '7d' | 'month'

function getLast7Days(): {start: string; end: string} {
  const now = new Date()
  const end = localDateStr(now)
  const s = new Date(now); s.setDate(now.getDate() - 6)
  return {start: localDateStr(s), end}
}

function getThisMonth(): {start: string; end: string} {
  const now = new Date()
  const start = new Date(now.getFullYear(), now.getMonth(), 1)
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  return {start: localDateStr(start), end: localDateStr(end)}
}

function fmtShort(str: string) {
  const d = new Date(str + 'T00:00:00')
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function fmtDate(str: string) {
  const d = new Date(str + 'T00:00:00')
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

// ---- 勋章判定 ----
function getMedal(totalScore: number): {icon: string; label: string; color: string} {
  if (totalScore >= 200) return {icon: 'i-mdi-diamond-stone', label: '钻石勋章', color: '#7C3AED'}
  if (totalScore >= 150) return {icon: 'i-mdi-shield-crown', label: '皇冠勋章', color: '#F59E0B'}
  if (totalScore >= 100) return {icon: 'i-mdi-medal', label: '金牌勋章', color: '#EF4444'}
  if (totalScore >= 60) return {icon: 'i-mdi-star-circle', label: '银牌勋章', color: '#6B7280'}
  if (totalScore >= 30) return {icon: 'i-mdi-star-outline', label: '铜牌勋章', color: '#B45309'}
  return {icon: 'i-mdi-heart-outline', label: '加油勋章', color: '#9CA3AF'}
}

// ---- 折线图 (SVG) ----
function ScoreLineChart({data}: {data: DailyScore[]}) {
  if (data.length === 0) {
    return <p className="text-lg text-muted-foreground text-center py-8">本周期暂无打卡得分</p>
  }

  const maxScore = Math.max(...data.map((d) => d.score), 1)
  const chartW = Math.max(300, data.length * 50)
  const chartH = 160
  const padTop = 24
  const padBottom = 28
  const padLeft = 32
  const padRight = 16
  const plotW = chartW - padLeft - padRight
  const plotH = chartH - padTop - padBottom

  const points = data.map((d, i) => ({
    x: padLeft + (i / Math.max(data.length - 1, 1)) * plotW,
    y: padTop + plotH - (d.score / maxScore) * plotH,
    ...d,
  }))

  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`)
    .join(' ')

  const areaD = `${pathD} L${points[points.length - 1].x},${padTop + plotH} L${points[0].x},${padTop + plotH} Z`

  return (
    <div className="overflow-x-auto -mx-1 px-1">
      <svg width={chartW} height={chartH} viewBox={`0 0 ${chartW} ${chartH}`}>
        {/* 网格线 */}
        {[0, 0.5, 1].map((r) => (
          <line
            key={r}
            x1={padLeft}
            y1={padTop + plotH * (1 - r)}
            x2={chartW - padRight}
            y2={padTop + plotH * (1 - r)}
            stroke="#EBEBEB"
            strokeWidth={1}
          />
        ))}
        {/* Y轴标签 */}
        {[0, Math.round(maxScore / 2), maxScore].map((v, i) => (
          <text
            key={i}
            x={padLeft - 4}
            y={padTop + plotH - (v / maxScore) * plotH + 4}
            textAnchor="end"
            fontSize={10}
            fill="#999"
          >
            {v}
          </text>
        ))}
        {/* 渐变填充 */}
        <defs>
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={PRIMARY} stopOpacity="0.3" />
            <stop offset="100%" stopColor={PRIMARY} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={areaD} fill="url(#areaGrad)" />
        {/* 折线 */}
        <path d={pathD} fill="none" stroke={PRIMARY} strokeWidth={2.5} strokeLinejoin="round" />
        {/* 数据点 */}
        {points.map((p, i) => (
          <g key={data[i].date}>
            <circle cx={p.x} cy={p.y} r={4} fill="#fff" stroke={PRIMARY} strokeWidth={2} />
            <text
              x={p.x}
              y={p.y - 8}
              textAnchor="middle"
              fontSize={10}
              fontWeight="bold"
              fill={PRIMARY}
            >
              {data[i].score}
            </text>
            <text
              x={p.x}
              y={chartH - 6}
              textAnchor="middle"
              fontSize={10}
              fill="#999"
            >
              {fmtShort(data[i].date)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

// ---- 雷达图 (SVG) ----
function RadarChart({categoryScores}: {categoryScores: CategoryScore[]}) {
  const size = 240
  const cx = size / 2
  const cy = size / 2
  const R = 90
  const n = RADAR_CATEGORIES.length
  const angleStep = (2 * Math.PI) / n
  const startAngle = -Math.PI / 2

  const valueMap: Record<string, number> = {}
  let maxVal = 1
  for (const cs of categoryScores) {
    const cat = RADAR_CATEGORY_MAP[cs.category] ?? cs.category
    valueMap[cat] = (valueMap[cat] ?? 0) + Math.max(cs.total_score, 0)
    if (valueMap[cat] > maxVal) maxVal = valueMap[cat]
  }
  maxVal = Math.max(maxVal, 1)

  const getPoint = (i: number, r: number) => ({
    x: cx + r * Math.cos(startAngle + i * angleStep),
    y: cy + r * Math.sin(startAngle + i * angleStep),
  })

  const axisPoints = Array.from({length: n}, (_, i) => getPoint(i, R))
  const dataPoints = Array.from({length: n}, (_, i) => {
    const val = valueMap[RADAR_CATEGORIES[i]] ?? 0
    return getPoint(i, (val / maxVal) * R)
  })

  const dataPathD = dataPoints.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ') + ' Z'

  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {/* 背景环 */}
        {[0.25, 0.5, 0.75, 1].map((ratio) => (
          <polygon
            key={ratio}
            points={Array.from({length: n}, (_, i) => {
              const p = getPoint(i, R * ratio)
              return `${p.x},${p.y}`
            }).join(' ')}
            fill="none"
            stroke="#EBEBEB"
            strokeWidth={1}
          />
        ))}
        {/* 轴线 */}
        {axisPoints.map((p, i) => (
          <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="#EBEBEB" strokeWidth={1} />
        ))}
        {/* 数据区域 */}
        <polygon points={dataPoints.map((p) => `${p.x},${p.y}`).join(' ')} fill={PRIMARY_LIGHT} stroke={PRIMARY} strokeWidth={2} />
        {/* 数据点 */}
        {dataPoints.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={4} fill="#fff" stroke={PRIMARY} strokeWidth={2} />
        ))}
        {/* 标签 */}
        {RADAR_CATEGORIES.map((cat, i) => {
          const labelR = R + 22
          const p = getPoint(i, labelR)
          return (
            <text
              key={cat}
              x={p.x}
              y={p.y + 4}
              textAnchor="middle"
              fontSize={12}
              fontWeight="bold"
              fill="#333"
            >
              {cat}
            </text>
          )
        })}
      </svg>
      {/* 图例数值 */}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-1">
        {RADAR_CATEGORIES.map((cat) => (
          <span key={cat} className="text-base text-muted-foreground">
            {cat} <span className="font-bold text-foreground">{valueMap[cat] ?? 0}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

// ---- 亮点时刻 ----
function HighlightsSection({report}: {report: Report}) {
  const items: string[] = []

  if (report.highlights?.best_task && report.highlights.best_score > 0) {
    items.push(`${report.highlights.best_task}表现最棒，共获得 ${report.highlights.best_score} 分`)
  }

  for (const r of report.highlights?.special_records ?? []) {
    items.push(`${fmtDate(r.date)}的${r.task_name}，单次获得 ${r.score} 分`)
    if (items.length >= 3) break
  }

  if (items.length === 0) {
    const maxDaily = [...(report.daily_scores ?? [])].sort((a, b) => b.score - a.score)[0]
    if (maxDaily && maxDaily.score > 0) {
      items.push(`${fmtShort(maxDaily.date)}取得每日最高 ${maxDaily.score} 分`)
    }
  }

  if (items.length === 0) {
    return <p className="text-lg text-muted-foreground">继续努力，亮点即将出现！</p>
  }

  return (
    <div className="space-y-2.5">
      {items.map((text, i) => (
        <div key={i} className="flex items-start gap-2">
          <div className="i-mdi-star text-xl text-amber-500 flex-shrink-0 mt-0.5" />
          <p className="text-lg text-foreground leading-relaxed">{text}</p>
        </div>
      ))}
    </div>
  )
}

// ---- 待改进建议 ----
function ImprovementSection({categoryScores}: {categoryScores: CategoryScore[]}) {
  const valueMap: Record<string, number> = {}
  for (const cs of categoryScores) {
    const cat = RADAR_CATEGORY_MAP[cs.category] ?? cs.category
    valueMap[cat] = (valueMap[cat] ?? 0) + Math.max(cs.total_score, 0)
  }

  const suggestions: {category: string; suggestion: string}[] = []

  const suggestionsMap: Record<string, string> = {
    早起: '试试每天睡前把闹钟调早5分钟，坚持一周就能形成习惯',
    运动: '可以尝试每天固定10分钟的运动时间，从小目标开始',
    学习: '建议把学习时间拆成15分钟的小段，每完成一段打个卡',
    家务: '从简单的小家务开始，比如整理书桌，完成后给自己加分',
    情绪: '情绪管理需要练习，试试每天记录一件让自己开心的事',
  }

  const sorted = [...RADAR_CATEGORIES].sort((a, b) => (valueMap[a] ?? 0) - (valueMap[b] ?? 0))
  for (const cat of sorted) {
    const val = valueMap[cat] ?? 0
    if (val === 0 || val < (valueMap[sorted[sorted.length - 1]] ?? 0) * 0.4) {
      if (suggestionsMap[cat]) {
        suggestions.push({category: cat, suggestion: suggestionsMap[cat]})
      }
    }
    if (suggestions.length >= 3) break
  }

  if (suggestions.length === 0) {
    return <p className="text-lg text-muted-foreground">各方面表现均衡，继续保持！</p>
  }

  return (
    <div className="space-y-2.5">
      {suggestions.map((s) => (
        <div key={s.category} className="flex items-start gap-2">
          <div className="i-mdi-lightbulb-outline text-xl text-primary flex-shrink-0 mt-0.5" />
          <p className="text-lg text-foreground leading-relaxed">
            <span className="font-bold">{s.category}</span>：{s.suggestion}
          </p>
        </div>
      ))}
    </div>
  )
}

// ---- 夸夸模板 ----
function PraiseSection({report, childName}: {report: Report; childName: string}) {
  const praise = useMemo(() => {
    const score = report.summary?.total_score ?? 0
    const best = report.highlights?.best_task ?? '各方面'
    const days = report.summary?.checkin_days ?? 0

    if (score >= 200) {
      return `${childName}太棒了！这段时间坚持打卡${days}天，尤其在${best}方面特别突出，总分达到${score}分！爸爸妈妈为你骄傲，继续保持这个势头！`
    }
    if (score >= 100) {
      return `${childName}真了不起！${days}天打卡拿到了${score}分，${best}表现得非常好！每天进步一点点，你就是最棒的！`
    }
    if (score >= 30) {
      return `${childName}做得不错哦！坚持了${days}天打卡，${best}方面很有进步！继续加油，每一份努力都值得肯定！`
    }
    return `${childName}加油！你已经迈出了第一步，坚持打卡${days}天！每一天的尝试都很珍贵，爸爸妈妈相信你会越来越好！`
  }, [report, childName])

  const handleCopy = () => {
    Taro.setClipboardData({data: praise})
  }

  return (
    <div>
      <p className="text-lg text-foreground leading-relaxed">{praise}</p>
      <div
        className="mt-3 flex items-center gap-1.5 text-base text-primary"
        onClick={handleCopy}
      >
        <div className="i-mdi-content-copy text-lg" />
        <span>复制发给{childName}</span>
      </div>
    </div>
  )
}

// ---- 通用卡片 ----
function SectionCard({
  icon,
  iconClass,
  title,
  children,
}: {
  icon: string
  iconClass?: string
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="mx-4 mb-4 bg-card rounded-2xl px-5 py-5 shadow-card">
      <div className="flex items-center gap-2 mb-4">
        <div className={`text-2xl ${iconClass ?? 'text-primary'}`}>
          <div className={icon} />
        </div>
        <p className="text-xl font-bold text-foreground">{title}</p>
      </div>
      {children}
    </div>
  )
}

// ---- Canvas 长图生成 ----
async function generateLongImage(report: Report, childName: string): Promise<string> {
  const query = Taro.createSelectorQuery()
  const page = Taro.getCurrentInstance()?.page
  const q = page ? query.in(page) : query
  const nodeRes: any = await new Promise((resolve) => {
    q.select('#report-canvas').fields({node: true, size: true}).exec(resolve)
  })

  const canvas = nodeRes?.[0]?.node
  if (!canvas) throw new Error('Canvas not found')

  const dpr = Taro.getWindowInfo().pixelRatio ?? 2
  const logicW = 375
  const logicHCap = 1800
  canvas.width = logicW * dpr
  canvas.height = logicHCap * dpr
  const ctx = canvas.getContext('2d')
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.scale(dpr, dpr)
  const s = 1
  const canvasW = logicW

  // 背景
  ctx.fillStyle = REPORT_POSTER.pageBg
  ctx.fillRect(0, 0, canvasW, logicHCap)

  // 顶部渐变
  const grad = ctx.createLinearGradient(0, 0, 0, 280 * s)
  grad.addColorStop(0, '#FF8C42')
  grad.addColorStop(1, '#FFB366')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, canvasW, 280 * s)

  // 标题
  ctx.fillStyle = '#FFFFFF'
  ctx.font = posterFontBold(24, s)
  ctx.fillText(`${childName}的行为报告`, 30 * s, 80 * s)
  ctx.font = posterFontRegular(16, s)
  ctx.fillText(`${fmtDate(report.period_start)} — ${fmtDate(report.period_end)}`, 30 * s, 120 * s)

  // 总分 + 勋章
  const medal = getMedal(report.summary?.total_score ?? 0)
  ctx.font = `bold ${48 * s}px sans-serif`
  ctx.fillText(`${report.summary?.total_score ?? 0}`, 30 * s, 200 * s)
  ctx.font = `${20 * s}px sans-serif`
  ctx.fillStyle = '#FFFFFFCC'
  ctx.fillText('总积分', 30 * s, 230 * s)

  ctx.fillStyle = medal.color
  ctx.font = `bold ${22 * s}px sans-serif`
  ctx.fillText(medal.label, 200 * s, 200 * s)

  // 勋章信息
  let y = 310 * s
  const leftPad = 30 * s

  // 每日得分（文字摘要）
  ctx.fillStyle = '#333333'
  ctx.font = `bold ${20 * s}px sans-serif`
  ctx.fillText('每日得分趋势', leftPad, y)
  y += 30 * s
  ctx.font = `${16 * s}px sans-serif`
  ctx.fillStyle = '#666666'
  for (const ds of report.daily_scores ?? []) {
    ctx.fillText(`${fmtShort(ds.date)}: ${ds.score}分`, leftPad, y)
    y += 24 * s
    if (y > 800 * s) break
  }

  // 五维得分
  y = 860 * s
  ctx.fillStyle = '#333333'
  ctx.font = `bold ${20 * s}px sans-serif`
  ctx.fillText('五维能力', leftPad, y)
  y += 30 * s

  const valueMap: Record<string, number> = {}
  for (const cs of report.category_scores ?? []) {
    const cat = RADAR_CATEGORY_MAP[cs.category] ?? cs.category
    valueMap[cat] = (valueMap[cat] ?? 0) + Math.max(cs.total_score, 0)
  }
  for (const cat of RADAR_CATEGORIES) {
    ctx.font = `${16 * s}px sans-serif`
    ctx.fillStyle = '#666666'
    ctx.fillText(`${cat}: ${valueMap[cat] ?? 0}分`, leftPad, y)
    y += 26 * s
  }

  // 亮点
  y += 20 * s
  ctx.fillStyle = '#333333'
  ctx.font = `bold ${20 * s}px sans-serif`
  ctx.fillText('亮点时刻', leftPad, y)
  y += 30 * s
  ctx.fillStyle = '#666666'
  ctx.font = `${15 * s}px sans-serif`
  if (report.highlights?.best_task) {
    ctx.fillText(`${report.highlights.best_task}表现出色 +${report.highlights.best_score}分`, leftPad, y)
    y += 26 * s
  }

  // 底部品牌文案
  const brandY = Math.max(y + 40 * s, logicHCap - 120 * s)
  ctx.fillStyle = REPORT_POSTER.muted
  ctx.font = posterFontRegular(14, s)
  ctx.fillText('亲子积分岛 — 让成长看得见', leftPad, brandY)

  const promoLayout = await measureReportPromoLayout(s)
  const exportLogicH = Math.min(
    logicHCap,
    Math.ceil(brandY + 28 * s + promoLayout.totalHeight),
  )
  await drawReportPromoBanner(ctx, canvas, canvasW, exportLogicH, s, promoLayout)

  const pixelH = Math.floor(exportLogicH * dpr)
  const tempFilePath = await new Promise<string>((resolve, reject) => {
    setTimeout(() => {
      Taro.canvasToTempFilePath(
        {
          canvas,
          x: 0,
          y: 0,
          width: Math.floor(logicW * dpr),
          height: pixelH,
          destWidth: Math.floor(logicW * dpr),
          destHeight: pixelH,
          fileType: 'png',
          success: (res) => resolve(res.tempFilePath),
          fail: reject,
        },
        page,
      )
    }, 1000)
  })

  return tempFilePath
}

// ========== 主页面 ==========
export default function ReportPage() {
  const {currentChild, children} = useChild()
  const [period, setPeriod] = useState<PeriodKey>('7d')
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [generatingImg, setGeneratingImg] = useState(false)

  const childId = currentChild?.id ?? ''
  const childName = useMemo(
    () => currentChild?.name ?? children[0]?.name ?? '宝贝',
    [currentChild, children],
  )

  const dateRange = useMemo(() => {
    if (period === '7d') return getLast7Days()
    return getThisMonth()
  }, [period])

  const loadData = useCallback(async () => {
    if (!childId) { setLoading(false); return }
    setLoading(true)
    try {
      // 尝试获取已有报告
      const allReports = await getReports()
      const existing = (Array.isArray(allReports) ? allReports : []).find(
        (r: Report) =>
          r.child_id === childId &&
          r.period_start === dateRange.start &&
          r.period_end === dateRange.end,
      )

      if (existing) {
        setReport(existing)
      } else {
        // 自动生成
        const rpt = await generateReport(childId, dateRange.start, dateRange.end, 'manual')
        setReport(rpt)
      }
    } catch (err) {
      console.error('Failed to load report:', err)
      Taro.showToast({title: '加载失败，请重试', icon: 'none'})
    } finally {
      setLoading(false)
    }
  }, [childId, dateRange])

  useEffect(() => { loadData() }, [loadData])

  const medal = useMemo(
    () => getMedal(report?.summary?.total_score ?? 0),
    [report],
  )

  const categoryScores = useMemo(
    () => [...(report?.category_scores ?? [])].sort((a, b) => b.total_score - a.total_score),
    [report],
  )

  // 分享
  useShareAppMessage(() => ({
    title: report ? `${childName}的成长报告` : `${APP_NAME} - 成长报告`,
    path: '/pages/report-list/index',
  }))

  useShareTimeline(() => ({
    title: `${childName}的成长报告`,
  }))

  // 保存长图
  const handleSaveImage = async () => {
    if (!report) return
    setGeneratingImg(true)
    try {
      const filePath = await generateLongImage(report, childName)
      await Taro.saveImageToPhotosAlbum({filePath})
      Taro.showToast({title: '已保存到相册', icon: 'success'})
    } catch (err: any) {
      if (err?.errMsg?.includes('auth deny')) {
        Taro.showModal({
          title: '需要相册权限',
          content: '请允许访问相册以保存图片',
          success: (res) => {
            if (res.confirm) Taro.openSetting()
          },
        })
      } else {
        console.error('Save image failed:', err)
        Taro.showToast({title: '保存失败，请重试', icon: 'none'})
      }
    } finally {
      setGeneratingImg(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex items-center justify-center">
        <div className="i-mdi-loading text-5xl text-primary animate-spin" />
      </div>
    )
  }

  if (!report) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center gap-4">
        <div className="i-mdi-file-chart-outline text-5xl text-muted-foreground" />
        <p className="text-xl text-muted-foreground">暂无报告数据</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-subtle pb-80">
      {/* 顶部渐变区 */}
      <div className="bg-gradient-primary px-5 pt-6 pb-10">
        <div className="flex items-center gap-3 mb-4">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0"
            style={{backgroundColor: 'rgba(255,255,255,0.22)'}}
          >
            <div className="i-mdi-chart-line text-3xl text-white" />
          </div>
          <div>
            <p className="text-2xl font-bold text-white leading-tight">
              {childName}的成长报告
            </p>
            <p className="text-lg text-white/85 mt-0.5">
              {fmtDate(report.period_start)} — {fmtDate(report.period_end)}
            </p>
          </div>
        </div>

        {/* 时间段切换 */}
        <div className="flex bg-white/20 rounded-xl p-1">
          {(['7d', 'month'] as const).map((key) => (
            <div
              key={key}
              className={`flex-1 py-2.5 rounded-lg text-center text-xl font-bold transition ${
                period === key ? 'bg-white text-primary' : 'text-white/90'
              }`}
              onClick={() => setPeriod(key)}
            >
              {key === '7d' ? '近7天' : '本月'}
            </div>
          ))}
        </div>
      </div>

      {/* 总分 + 勋章卡片 */}
      <div className="mx-4 -mt-5 bg-card rounded-2xl px-5 py-6 shadow-card mb-4">
        <div className="flex items-center gap-5">
          <div className="flex flex-col items-center">
            <p className="text-5xl font-bold text-secondary leading-none">
              {report.summary?.total_score ?? 0}
            </p>
            <p className="text-lg text-muted-foreground mt-2">总积分</p>
          </div>
          <div className="w-px h-14 bg-border" />
          <div className="flex flex-col items-center gap-2">
            <div className={`${medal.icon} text-4xl`} style={{color: medal.color}} />
            <p className="text-lg font-bold" style={{color: medal.color}}>
              {medal.label}
            </p>
          </div>
          <div className="w-px h-14 bg-border" />
          <div className="flex flex-col items-center">
            <p className="text-4xl font-bold text-foreground leading-none">
              {report.summary?.checkin_days ?? 0}
            </p>
            <p className="text-lg text-muted-foreground mt-2">打卡天数</p>
          </div>
        </div>
      </div>

      {/* 每日总分折线图 */}
      <SectionCard icon="i-mdi-chart-line" title="每日得分趋势">
        <ScoreLineChart data={report.daily_scores ?? []} />
      </SectionCard>

      {/* 五维雷达图 */}
      <SectionCard icon="i-mdi-hexagon-multiple" title="五维能力">
        <RadarChart categoryScores={categoryScores} />
      </SectionCard>

      {/* 亮点时刻 */}
      <SectionCard icon="i-mdi-star-circle-outline" title="亮点时刻" iconClass="text-amber-500">
        <HighlightsSection report={report} />
      </SectionCard>

      {/* 待改进建议 */}
      <SectionCard icon="i-mdi-lightbulb-outline" title="待改进建议">
        <ImprovementSection categoryScores={categoryScores} />
      </SectionCard>

      {/* 家长夸夸模板 */}
      <SectionCard icon="i-mdi-heart" title="家长夸夸" iconClass="text-pink-500">
        <PraiseSection report={report} childName={childName} />
      </SectionCard>

      {/* 裂变引流卡片 + 分享 */}
      <div className="mx-4 mb-4 bg-card rounded-2xl px-5 py-6 shadow-card flex flex-col items-center gap-4">
        {/* 推广图片 */}
        <div className="w-full rounded-xl overflow-hidden bg-gradient-to-br from-orange-50 to-amber-50">
          <img
            src="/assets/images/report-promo.png"
            alt="微信搜一搜 亲子积分岛"
            className="w-full h-auto object-cover"
            mode="widthFix"
          />
        </div>

        {/* 双CTA按钮 */}
        <div className="flex gap-3 w-full">
          <button
            type="button"
            className="flex-1 bg-primary rounded-xl flex items-center justify-center gap-2 py-3 shadow-md active:shadow-sm transition-all"
            onClick={handleSaveImage}
          >
            <div className="i-mdi-download text-xl text-white" />
            <span className="text-lg font-bold text-white">
              {generatingImg ? '生成中...' : '保存报告'}
            </span>
          </button>
          <button
            type="button"
            className="flex-1 bg-white border-2 border-primary rounded-xl flex items-center justify-center gap-2 py-3 active:bg-orange-50 transition-all"
            onClick={() => {
              Taro.showToast({title: '请点击右上角 ··· 选择转发', icon: 'none', duration: 2500})
            }}
          >
            <div className="i-mdi-share-variant text-xl text-primary" />
            <span className="text-lg font-bold text-primary">分享给好友</span>
          </button>
        </div>

        {/* 提示文案 */}
        <p className="text-sm text-muted-foreground text-center">
          保存报告图片 → 分享到朋友圈 → 邀请好友扫码加入
        </p>
      </div>

      {/* 隐藏的画布，用于生成长图 */}
      <canvas
        type="2d"
        id="report-canvas"
        style={{position: 'fixed', left: '-9999px', top: '-9999px', width: '375px', height: '1800px'}}
      />
    </div>
  )
}
