import {ChildAvatarImage} from '@/components/ChildAvatarImage'
import type {ReactNode} from 'react'
import type {Report, DailyScore, CategoryScore, Child} from '@/db/types'
import type {ReportInsights, ReportActionStep} from '@/utils/reportInsights'

const PRIMARY = '#FF8C42'
const PRIMARY_MUTED = 'rgba(255, 122, 0, 0.15)'

const PERF_STYLES = {
  excellent: {bg: 'bg-amber-400/25', text: 'text-amber-100', ring: 'ring-amber-200/40'},
  good: {bg: 'bg-emerald-400/25', text: 'text-emerald-50', ring: 'ring-emerald-200/40'},
  growing: {bg: 'bg-sky-400/25', text: 'text-sky-50', ring: 'ring-sky-200/40'},
  start: {bg: 'bg-white/20', text: 'text-white/95', ring: 'ring-white/30'},
} as const

const TONE_STYLES = {
  primary: 'border-l-primary bg-primary/5',
  success: 'border-l-emerald-500 bg-emerald-50',
  warning: 'border-l-amber-500 bg-amber-50',
  info: 'border-l-sky-500 bg-sky-50',
} as const

const TONE_ICON = {
  primary: 'text-primary',
  success: 'text-emerald-600',
  warning: 'text-amber-600',
  info: 'text-sky-600',
} as const

function fmtShort(str: string) {
  const d = new Date(str + 'T00:00:00')
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function ChildAvatar({child, size = 56}: {child: Child | null; size?: number}) {
  const px = `${size}px`
  if (!child) {
    return (
      <div
        className="rounded-2xl flex items-center justify-center flex-shrink-0 bg-white/25"
        style={{width: px, height: px}}
      >
        <div className="i-mdi-account-child text-3xl text-white" />
      </div>
    )
  }
  return (
    <div
      className="rounded-2xl flex-shrink-0 overflow-hidden ring-2 ring-white/40"
      style={{width: px, height: px, background: child.avatar_color}}
    >
      {child.avatar_url ? (
        <ChildAvatarImage
          src={child.avatar_url}
          mode="aspectFill"
          className="w-full h-full"
          fallback={
            <div className="w-full h-full flex items-center justify-center">
              <span className="font-bold text-white" style={{fontSize: size * 0.38}}>
                {child.name[0]}
              </span>
            </div>
          }
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          <span className="font-bold text-white" style={{fontSize: size * 0.38}}>
            {child.name[0]}
          </span>
        </div>
      )}
    </div>
  )
}

export function CheckinRing({rate}: {rate: number}) {
  const r = 36
  const c = 2 * Math.PI * r
  const offset = c * (1 - rate / 100)
  return (
    <div className="relative w-[88px] h-[88px] flex-shrink-0">
      <svg width={88} height={88} viewBox="0 0 88 88" className="-rotate-90">
        <circle cx={44} cy={44} r={r} fill="none" stroke={PRIMARY_MUTED} strokeWidth={8} />
        <circle
          cx={44}
          cy={44}
          r={r}
          fill="none"
          stroke={PRIMARY}
          strokeWidth={8}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-bold text-primary leading-none">{rate}%</span>
        <span className="text-xs text-muted-foreground mt-0.5">打卡率</span>
      </div>
    </div>
  )
}

export function DailyTrendChart({data, avgScore}: {data: DailyScore[]; avgScore: number}) {
  const rows = data.filter((d) => d.score > 0)
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl bg-muted/40 px-4 py-10 text-center">
        <div className="i-mdi-chart-bar-stacked text-4xl text-muted-foreground/60 mb-2" />
        <p className="text-lg text-muted-foreground">本周期暂无得分记录</p>
        <p className="text-sm text-muted-foreground mt-1">完成首次打卡后，趋势会自动出现</p>
      </div>
    )
  }

  const maxScore = Math.max(...rows.map((d) => d.score), avgScore, 1)
  const barAreaH = 108
  const labelH = 24
  const groupW = Math.max(40, Math.min(52, 300 / rows.length))
  const barW = Math.min(32, groupW * 0.7)
  const totalW = rows.length * groupW
  const avgY = barAreaH - (avgScore / maxScore) * barAreaH

  return (
    <div>
      <div className="flex items-center justify-between mb-3 px-0.5">
        <span className="text-sm text-muted-foreground">橙色柱 = 当日得分</span>
        {avgScore > 0 && (
          <span className="text-sm text-primary font-medium">日均约 {avgScore} 分</span>
        )}
      </div>
      <div className="overflow-x-auto -mx-1 px-1 pb-1">
        <svg width={totalW} height={barAreaH + labelH} viewBox={`0 0 ${totalW} ${barAreaH + labelH}`}>
          {avgScore > 0 && (
            <>
              <line
                x1={0}
                y1={avgY}
                x2={totalW}
                y2={avgY}
                stroke={PRIMARY}
                strokeWidth={1}
                strokeDasharray="4 3"
                opacity={0.45}
              />
            </>
          )}
          {[0.5, 1].map((ratio) => (
            <line
              key={ratio}
              x1={0}
              y1={barAreaH * (1 - ratio)}
              x2={totalW}
              y2={barAreaH * (1 - ratio)}
              stroke={PRIMARY_MUTED}
              strokeWidth={1}
            />
          ))}
          {rows.map((d, i) => {
            const cx = i * groupW + groupW / 2
            const bh = Math.max((d.score / maxScore) * barAreaH, 12)
            const y = barAreaH - bh
            const showInside = bh >= 24
            return (
              <g key={d.date}>
                <defs>
                  <linearGradient id={`bar-${i}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FFB366" />
                    <stop offset="100%" stopColor={PRIMARY} />
                  </linearGradient>
                </defs>
                <rect
                  x={cx - barW / 2}
                  y={y}
                  width={barW}
                  height={bh}
                  rx={6}
                  fill={`url(#bar-${i})`}
                />
                <text
                  x={cx}
                  y={showInside ? y + bh / 2 + 5 : y - 6}
                  textAnchor="middle"
                  fontSize={showInside ? 11 : 10}
                  fill={showInside ? '#ffffff' : PRIMARY}
                  fontWeight="bold"
                >
                  {d.score}
                </text>
                <text x={cx} y={barAreaH + 18} textAnchor="middle" fontSize={10} fill="#999">
                  {fmtShort(d.date)}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}

export function CategoryRankRow({
  item,
  rank,
  max,
}: {
  item: CategoryScore
  rank: number
  max: number
}) {
  const pct = max > 0 ? Math.round((Math.max(item.total_score, 0) / max) * 100) : 0
  const isNegative = item.total_score < 0
  const medal =
    rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `${rank}`

  return (
    <div className="mb-4 last:mb-0">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-lg w-7 text-center flex-shrink-0">{medal}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-lg font-medium text-foreground truncate">{item.category}</span>
            <span
              className={`text-lg font-bold flex-shrink-0 ${isNegative ? 'text-destructive' : 'text-primary'}`}
            >
              {item.total_score} 分
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">打卡 {item.task_count} 次</p>
        </div>
      </div>
      <div className="ml-9 h-2.5 bg-muted rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${isNegative ? 'bg-destructive/60' : 'bg-gradient-to-r from-[#FFB366] to-[#FF8C42]'}`}
          style={{width: `${Math.min(100, Math.abs(pct))}%`}}
        />
      </div>
    </div>
  )
}

function ActionCard({step, index}: {step: ReportActionStep; index: number}) {
  return (
    <div
      className={`rounded-2xl border-l-4 px-4 py-4 mb-3 last:mb-0 ${TONE_STYLES[step.tone]}`}
    >
      <div className="flex gap-3">
        <div
          className={`w-8 h-8 rounded-full bg-white flex items-center justify-center flex-shrink-0 text-sm font-bold text-foreground shadow-sm`}
        >
          {index + 1}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <div className={`text-xl ${TONE_ICON[step.tone]}`}>
              <div className={step.icon} />
            </div>
            <p className="text-lg font-bold text-foreground leading-snug">{step.title}</p>
          </div>
          <p className="text-base text-muted-foreground leading-relaxed">{step.desc}</p>
        </div>
      </div>
    </div>
  )
}

export function SectionCard({
  icon,
  iconClass,
  title,
  subtitle,
  children,
}: {
  icon: string
  iconClass?: string
  title: string
  subtitle?: string
  children: ReactNode
}) {
  return (
    <div className="mx-4 mb-4 bg-card rounded-3xl px-5 py-5 shadow-card border border-border/60">
      <div className="flex items-start gap-2 mb-4">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-primary/10 ${iconClass ?? 'text-primary'}`}
        >
          <div className={`text-2xl ${icon}`} />
        </div>
        <div>
          <p className="text-xl font-bold text-foreground leading-tight">{title}</p>
          {subtitle ? (
            <p className="text-sm text-muted-foreground mt-0.5">{subtitle}</p>
          ) : null}
        </div>
      </div>
      {children}
    </div>
  )
}

export function ReportHero({
  child,
  childName,
  typeLabel,
  periodText,
  insights,
}: {
  child: Child | null
  childName: string
  typeLabel: string
  periodText: string
  insights: ReportInsights
}) {
  const perf = PERF_STYLES[insights.performanceLevel]
  return (
    <div className="bg-gradient-primary px-5 pt-5 pb-14 relative overflow-hidden">
      <div
        className="absolute -right-8 -top-8 w-40 h-40 rounded-full opacity-20"
        style={{background: 'radial-gradient(circle, #fff 0%, transparent 70%)'}}
      />
      <div className="flex items-start gap-3 relative z-10">
        <ChildAvatar child={child} size={60} />
        <div className="flex-1 min-w-0">
          <p className="text-2xl font-bold text-white leading-tight truncate">
            {childName}的行为报告
          </p>
          <p className="text-base text-white/80 mt-0.5">{typeLabel}</p>
          <p className="text-lg text-white/95 mt-2">{periodText}</p>
        </div>
        <div
          className={`flex flex-col items-center px-3 py-2 rounded-2xl ring-1 flex-shrink-0 ${perf.bg} ${perf.ring}`}
        >
          <span className="text-2xl leading-none">{insights.performanceEmoji}</span>
          <span className={`text-xs font-bold mt-1 ${perf.text}`}>{insights.performanceLabel}</span>
        </div>
      </div>
    </div>
  )
}

export function OverviewCard({text}: {text: string}) {
  return (
    <div className="mx-4 -mt-8 mb-4 relative z-20">
      <div className="bg-card rounded-3xl px-5 py-5 shadow-card border border-primary/15">
        <div className="flex items-center gap-2 mb-3">
          <div className="i-mdi-text-box-search-outline text-xl text-primary" />
          <p className="text-lg font-bold text-foreground">本期概览</p>
        </div>
        <p className="text-base text-foreground/90 leading-relaxed">{text}</p>
      </div>
    </div>
  )
}

export function SummaryStats({
  report,
  insights,
}: {
  report: Report
  insights: ReportInsights
}) {
  const stats = [
    {
      value: report.summary?.total_score ?? 0,
      label: '总积分',
      sub: insights.avgDailyScore > 0 ? `日均 ${insights.avgDailyScore} 分` : '',
      color: 'text-emerald-600',
      icon: 'i-mdi-star-circle',
    },
    {
      value: report.summary?.checkin_days ?? 0,
      label: '打卡天数',
      sub: `共 ${insights.periodDays} 天`,
      color: 'text-primary',
      icon: 'i-mdi-calendar-check',
    },
    {
      value: report.summary?.game_minutes ?? 0,
      label: '游戏分钟',
      sub: '奖励兑换',
      color: 'text-sky-600',
      icon: 'i-mdi-gamepad-variant',
    },
  ]

  return (
    <div className="mx-4 mb-4 bg-card rounded-3xl shadow-card border border-border/60 overflow-hidden">
      <div className="flex items-stretch px-2 py-4">
        <div className="flex flex-col items-center justify-center px-3 border-r border-border">
          <CheckinRing rate={insights.checkinRate} />
        </div>
        <div className="flex-1 flex flex-col justify-center gap-4 pl-2 pr-3">
          {stats.map((s) => (
            <div key={s.label} className="flex items-center gap-3">
              <div className={`text-2xl ${s.color}`}>
                <div className={s.icon} />
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-2xl font-bold leading-none ${s.color}`}>{s.value}</p>
                <p className="text-sm text-muted-foreground">{s.label}</p>
              </div>
              {s.sub ? (
                <span className="text-xs text-muted-foreground flex-shrink-0">{s.sub}</span>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function NextStepsSection({steps}: {steps: ReportActionStep[]}) {
  return (
    <SectionCard
      icon="i-mdi-compass-outline"
      title="下次努力方向"
      subtitle="根据本周期数据整理，供家庭一起参考"
    >
      {steps.map((step, i) => (
        <ActionCard key={step.title} step={step} index={i} />
      ))}
    </SectionCard>
  )
}

export function HighlightsSection({report}: {report: Report}) {
  const h = report.highlights
  const hasBest = !!h?.best_task
  const hasWorst = !!h?.worst_task && h.worst_task !== h.best_task

  return (
    <SectionCard icon="i-mdi-star-shooting-outline" title="亮点与待改进">
      <div className="flex flex-col gap-3 sm:flex-row">
        {hasBest ? (
          <div className="flex-1 rounded-2xl p-4 bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200/60">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xl">🏆</span>
              <p className="text-sm font-medium text-amber-800">做得最好</p>
            </div>
            <p className="text-xl font-bold text-foreground">{h!.best_task}</p>
            <p className="text-lg font-bold text-primary mt-2">+{h!.best_score} 分</p>
          </div>
        ) : (
          <div className="flex-1 rounded-2xl p-4 bg-muted/40 flex items-center justify-center min-h-[100px]">
            <p className="text-muted-foreground text-center text-sm">坚持打卡后，最佳习惯会显示在这里</p>
          </div>
        )}
        {hasWorst ? (
          <div className="flex-1 rounded-2xl p-4 bg-gradient-to-br from-slate-50 to-orange-50/50 border border-border">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xl">📈</span>
              <p className="text-sm font-medium text-muted-foreground">优先提升</p>
            </div>
            <p className="text-xl font-bold text-foreground">{h!.worst_task}</p>
            <p className="text-lg font-bold text-foreground/70 mt-2">{h!.worst_score} 分</p>
          </div>
        ) : (
          <div className="flex-1 rounded-2xl p-4 bg-muted/40 flex items-center justify-center min-h-[100px]">
            <p className="text-muted-foreground text-center text-sm">暂无待改进项，继续保持</p>
          </div>
        )}
      </div>
    </SectionCard>
  )
}

export function SpecialRecordsSection({
  records,
  fmtDate,
}: {
  records: {task_name: string; date: string; score: number}[]
  fmtDate: (s: string) => string
}) {
  if (records.length === 0) return null
  return (
    <SectionCard icon="i-mdi-lightning-bolt" iconClass="text-amber-500" title="特殊加分记录">
      {records.map((r, i) => (
        <div
          key={`${r.date}-${r.task_name}-${i}`}
          className="flex items-center justify-between py-3 border-b border-border last:border-0"
        >
          <div>
            <p className="text-lg font-medium text-foreground">{r.task_name}</p>
            <p className="text-sm text-muted-foreground mt-0.5">{fmtDate(r.date)}</p>
          </div>
          <span className="text-xl font-bold text-primary bg-primary/10 px-3 py-1 rounded-full">
            +{r.score}
          </span>
        </div>
      ))}
    </SectionCard>
  )
}
