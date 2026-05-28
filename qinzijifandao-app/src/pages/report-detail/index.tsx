import Taro, {useShareAppMessage, useShareTimeline} from '@tarojs/taro'
import {Canvas} from '@tarojs/components'
import {useCallback, useEffect, useMemo, useState} from 'react'
import {getReport} from '@/db/api'
import {useChild} from '@/contexts/ChildContext'
import type {Report} from '@/db/types'
import {APP_NAME} from '@/constants/brand'
import {publishReportPoster} from '@/utils/reportPoster'
import {normalizeChildAccent} from '@/utils/childTheme'
import {buildReportInsights, getTopCategories} from '@/utils/reportInsights'
import {
  ReportHero,
  OverviewCard,
  SummaryStats,
  SectionCard,
  DailyTrendChart,
  CategoryRankRow,
  NextStepsSection,
  HighlightsSection,
  SpecialRecordsSection,
} from '@/components/ReportDetailSections'

function fmtDate(str: string) {
  const d = new Date(str + 'T00:00:00')
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

export default function ReportDetailPage() {
  const {children} = useChild()
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [publishing, setPublishing] = useState(false)

  const id = useMemo(() => Taro.getCurrentInstance().router?.params?.id ?? '', [])

  const loadData = useCallback(async () => {
    if (!id) return
    setLoading(true)
    const rpt = await getReport(id)
    setReport(rpt)
    setLoading(false)
  }, [id])

  useEffect(() => {
    loadData()
  }, [loadData])

  const child = useMemo(
    () => (report ? children.find((c) => c.id === report.child_id) ?? null : null),
    [report, children],
  )

  const childName = child?.name ?? '宝贝'

  const insights = useMemo(
    () => (report ? buildReportInsights(report, childName) : null),
    [report, childName],
  )

  const shareTitle = useMemo(() => {
    if (!report) return `${APP_NAME} - 行为报告`
    return `${childName}的行为报告 ${fmtDate(report.period_start)}—${fmtDate(report.period_end)}`
  }, [report, childName])

  useShareAppMessage(() => ({
    title: shareTitle,
    path: id ? `/pages/report-detail/index?id=${id}` : '/pages/report-list/index',
  }))

  useShareTimeline(() => ({
    title: shareTitle,
  }))

  const handlePublish = async () => {
    if (!report || publishing) return
    setPublishing(true)
    try {
      await publishReportPoster(report, {
        name: childName,
        avatarUrl: child?.avatar_url ?? null,
        avatarColor: normalizeChildAccent(child?.avatar_color),
      })
    } finally {
      setPublishing(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center gap-3">
        <div className="i-mdi-loading text-5xl text-primary animate-spin" />
        <p className="text-muted-foreground">正在整理报告...</p>
      </div>
    )
  }

  if (!report || !insights) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex items-center justify-center">
        <p className="text-xl text-muted-foreground">报告不存在</p>
      </div>
    )
  }

  const typeLabel =
    ({manual: '手动生成', weekly: '每周自动', monthly: '每月自动'} as Record<string, string>)[
      report.report_type
    ] ?? report.report_type

  const periodText = `${fmtDate(report.period_start)} — ${fmtDate(report.period_end)}`
  const {top: topCategories, rest: restCategories} = getTopCategories(
    report.category_scores ?? [],
    5,
  )
  const maxCatScore = Math.max(
    ...[...(report.category_scores ?? [])].map((c) => Math.abs(c.total_score)),
    1,
  )

  return (
    <div className="min-h-screen bg-gradient-subtle pb-40">
      <ReportHero
        child={child}
        childName={childName}
        typeLabel={typeLabel}
        periodText={periodText}
        insights={insights}
      />

      <OverviewCard text={insights.overview} />
      <SummaryStats report={report} insights={insights} />

      <NextStepsSection steps={insights.nextSteps} />

      <SectionCard
        icon="i-mdi-chart-bar"
        title="每日得分趋势"
        subtitle="看孩子哪些日子坚持得好"
      >
        <DailyTrendChart data={report.daily_scores ?? []} avgScore={insights.avgDailyScore} />
      </SectionCard>

      {topCategories.length > 0 && (
        <SectionCard
          icon="i-mdi-format-list-numbered"
          title="习惯维度排行"
          subtitle="了解孩子在哪些领域投入最多"
        >
          {topCategories.map((item, i) => (
            <CategoryRankRow key={item.category} item={item} rank={i + 1} max={maxCatScore} />
          ))}
          {restCategories.length > 0 && (
            <p className="text-sm text-muted-foreground text-center mt-2">
              另有 {restCategories.length} 个维度未列入前三
            </p>
          )}
        </SectionCard>
      )}

      <HighlightsSection report={report} />

      <SpecialRecordsSection
        records={report.highlights?.special_records ?? []}
        fmtDate={fmtDate}
      />

      <div className="mx-4 mb-6 text-center">
        <p className="text-xs text-muted-foreground">
          报告生成于 {fmtDate(report.period_end)} · {APP_NAME}
        </p>
      </div>

      <div
        className="fixed left-0 right-0 bottom-0 z-50 px-5 pb-8 pt-4"
        style={{background: 'linear-gradient(to top, #FFF8F0 75%, transparent)'}}
      >
        <button
          type="button"
          disabled={publishing}
          className="w-full rounded-3xl py-4 px-5 flex items-center gap-4 active:scale-[0.98] transition disabled:opacity-60 shadow-elegant"
          style={{background: 'linear-gradient(135deg, #FF8C42 0%, #FFB366 100%)'}}
          onClick={() => void handlePublish()}
        >
          <div className="w-12 h-12 rounded-2xl bg-white/25 flex items-center justify-center flex-shrink-0">
            {publishing ? (
              <div className="i-mdi-loading text-2xl text-white animate-spin" />
            ) : (
              <div className="i-mdi-share-variant text-2xl text-white" />
            )}
          </div>
          <div className="flex-1 text-left">
            <p className="text-xl font-bold text-white leading-tight">
              {publishing ? '正在生成海报...' : '生成海报并分享'}
            </p>
            <p className="text-sm text-white/85 mt-0.5">含数据概览与改进建议，一键转发家人</p>
          </div>
          <div className="i-mdi-chevron-right text-2xl text-white/90" />
        </button>
      </div>

      <Canvas
        type="2d"
        id="report-poster-canvas"
        style={{position: 'fixed', left: '-9999px', top: 0, width: '375px', height: '2000px'}}
      />
    </div>
  )
}
