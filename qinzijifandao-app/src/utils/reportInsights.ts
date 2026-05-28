import type {Report, CategoryScore} from '@/db/types'

export type PerformanceLevel = 'excellent' | 'good' | 'growing' | 'start'

export interface ReportActionStep {
  icon: string
  title: string
  desc: string
  tone: 'primary' | 'success' | 'warning' | 'info'
}

export interface ReportInsights {
  performanceLevel: PerformanceLevel
  performanceLabel: string
  performanceEmoji: string
  overview: string
  periodDays: number
  checkinRate: number
  avgDailyScore: number
  activeDays: number
  nextSteps: ReportActionStep[]
}

function daysBetween(start: string, end: string): number {
  const a = new Date(start + 'T00:00:00').getTime()
  const b = new Date(end + 'T00:00:00').getTime()
  return Math.max(1, Math.round((b - a) / 86400000) + 1)
}

function getPerformance(
  checkinRate: number,
  totalScore: number,
): Pick<ReportInsights, 'performanceLevel' | 'performanceLabel' | 'performanceEmoji'> {
  if (checkinRate >= 70 && totalScore >= 30) {
    return {performanceLevel: 'excellent', performanceLabel: '表现亮眼', performanceEmoji: '🌟'}
  }
  if (checkinRate >= 45 || totalScore >= 15) {
    return {performanceLevel: 'good', performanceLabel: '稳步成长', performanceEmoji: '🌱'}
  }
  if (checkinRate >= 20 || totalScore > 0) {
    return {performanceLevel: 'growing', performanceLabel: '正在起步', performanceEmoji: '🚀'}
  }
  return {performanceLevel: 'start', performanceLabel: '等待启航', performanceEmoji: '⛵'}
}

function buildOverview(
  childName: string,
  report: Report,
  checkinRate: number,
  periodDays: number,
): string {
  const name = childName || '宝贝'
  const total = report.summary?.total_score ?? 0
  const days = report.summary?.checkin_days ?? 0
  const game = report.summary?.game_minutes ?? 0
  const best = report.highlights?.best_task
  const worst = report.highlights?.worst_task

  if (days === 0) {
    return `${name}在本周期还没有打卡记录，可以从每天 1 个小习惯开始，积少成多。`
  }

  const parts: string[] = []
  parts.push(
    `${name}在 ${periodDays} 天里打卡 ${days} 天（约 ${Math.round(checkinRate)}%），共获得 ${total} 积分。`,
  )

  if (best) {
    parts.push(`表现最好的是「${best}」。`)
  }
  if (worst && worst !== best) {
    parts.push(`建议重点关注「${worst}」。`)
  }
  if (game > 60) {
    parts.push(`游戏时长 ${game} 分钟，注意劳逸结合。`)
  } else if (game > 0) {
    parts.push(`游戏奖励 ${game} 分钟，节奏不错。`)
  }

  return parts.join('')
}

function buildNextSteps(report: Report, checkinRate: number, periodDays: number): ReportActionStep[] {
  const steps: ReportActionStep[] = []
  const days = report.summary?.checkin_days ?? 0
  const worst = report.highlights?.worst_task
  const best = report.highlights?.best_task
  const game = report.summary?.game_minutes ?? 0
  const categories = report.category_scores ?? []
  const negativeCats = categories.filter((c) => c.total_score < 0)

  if (days === 0) {
    steps.push({
      icon: 'i-mdi-calendar-check',
      title: '建立每日打卡节奏',
      desc: '先选 2～3 个最容易坚持的习惯，连续打卡 3 天就能看见趋势变化。',
      tone: 'primary',
    })
    return steps
  }

  if (checkinRate < 50) {
    steps.push({
      icon: 'i-mdi-bell-ring-outline',
      title: '提高打卡频率',
      desc: `本周期应打卡约 ${periodDays} 天，目前 ${days} 天。可设置固定提醒，例如晚饭后 10 分钟一起打卡。`,
      tone: 'warning',
    })
  }

  if (worst && worst !== best) {
    steps.push({
      icon: 'i-mdi-target',
      title: `重点突破：${worst}`,
      desc: '把该习惯拆成更小目标（如「整理书桌 5 分钟」），完成即加分，降低挫败感。',
      tone: 'primary',
    })
  }

  if (negativeCats.length > 0) {
    const top = negativeCats.sort((a, b) => a.total_score - b.total_score)[0]
    steps.push({
      icon: 'i-mdi-alert-circle-outline',
      title: `减少「${top.category}」扣分`,
      desc: '和孩子一起复盘触发场景，用正向习惯替代惩罚式扣分。',
      tone: 'warning',
    })
  }

  if (best) {
    steps.push({
      icon: 'i-mdi-trophy-outline',
      title: `保持优势：${best}`,
      desc: '继续沿用当前做法，每周可小幅加码（+1 分或增加频次）巩固好习惯。',
      tone: 'success',
    })
  }

  const lowScoreDays = (report.daily_scores ?? []).filter((d) => d.score === 0).length
  if (lowScoreDays > periodDays * 0.4 && days > 0) {
    steps.push({
      icon: 'i-mdi-chart-timeline-variant',
      title: '填平得分空档日',
      desc: '找出连续未得分的日子，通常是周末或外出日，提前准备简化版打卡清单。',
      tone: 'info',
    })
  }

  if (game > 90) {
    steps.push({
      icon: 'i-mdi-gamepad-variant-outline',
      title: '平衡游戏与习惯',
      desc: '游戏分钟较多时，可约定「先完成 2 项习惯再兑换游戏时间」，让积分更有仪式感。',
      tone: 'info',
    })
  }

  if (steps.length === 0) {
    steps.push({
      icon: 'i-mdi-share-variant',
      title: '分享本周期成果',
      desc: '孩子表现稳定，生成海报发给家人，用正向反馈强化坚持动力。',
      tone: 'success',
    })
  }

  return steps.slice(0, 4)
}

export function buildReportInsights(report: Report, childName: string): ReportInsights {
  const periodDays = daysBetween(report.period_start, report.period_end)
  const checkinDays = report.summary?.checkin_days ?? 0
  const totalScore = report.summary?.total_score ?? 0
  const checkinRate = Math.min(100, Math.round((checkinDays / periodDays) * 100))
  const activeDays = (report.daily_scores ?? []).filter((d) => d.score > 0).length
  const avgDailyScore =
    checkinDays > 0 ? Math.round(totalScore / checkinDays) : 0

  const perf = getPerformance(checkinRate, totalScore)

  return {
    ...perf,
    overview: buildOverview(childName, report, checkinRate, periodDays),
    periodDays,
    checkinRate,
    avgDailyScore,
    activeDays,
    nextSteps: buildNextSteps(report, checkinRate, periodDays),
  }
}

export function getTopCategories(
  scores: CategoryScore[],
  n = 3,
): {top: CategoryScore[]; rest: CategoryScore[]} {
  const sorted = [...scores].sort((a, b) => b.total_score - a.total_score)
  return {top: sorted.slice(0, n), rest: sorted.slice(n)}
}
