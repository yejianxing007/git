import {useState, useCallback, useEffect, useMemo, useRef} from 'react'
import Taro, {useDidShow, useShareAppMessage, useShareTimeline} from '@tarojs/taro'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {withRouteGuard} from '@/components/RouteGuard'
import {localDateStr, normalizeDateKey} from '@/utils/date'
import {StatsBarChart} from '@/components/StatsBarChart'
import {getMonthDailyRecords, getRecentDailyRecords, getRecentGameMinutes, getThisWeekDailyRecords, getThisWeekGameMinutes} from '@/db/api'
import type {Child, DailyRecord} from '@/db/types'
import {shareTitle} from '@/constants/brand'

const WEEK_DAYS = ['一', '二', '三', '四', '五', '六', '日']
// 日历每天最多展示几个孩子得分（超出按分数降序只取前 N 名）
const MAX_CHILDREN_PER_DAY = 3

function getMonthCalendar(year: number, month: number) {
  const firstDay = new Date(year, month - 1, 1)
  const lastDay = new Date(year, month, 0)
  const firstWeekday = (firstDay.getDay() + 6) % 7 // 周一为0
  const totalDays = lastDay.getDate()
  const cells: (number | null)[] = []
  for (let i = 0; i < firstWeekday; i++) cells.push(null)
  for (let d = 1; d <= totalDays; d++) cells.push(d)
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

type ChildSeries = {child: Child; records: DailyRecord[]}
type GameSeries = {child: Child; data: {date: string; minutes: number}[]}
type DayEntry = {child: Child; score: number; childId: string}

/** 按 child.id 合并，避免 children 重复或多次拉取导致图表 series 重复 key */
function dedupeChildSeries<T extends {child: Child; records?: DailyRecord[]; data?: {date: string; minutes: number}[]}>(
  rows: T[],
): T[] {
  const map = new Map<string, T>()
  for (const row of rows) {
    const id = row.child.id
    const prev = map.get(id)
    if (!prev) {
      map.set(id, row)
      continue
    }
    if ('records' in row && row.records && 'records' in prev && prev.records) {
      map.set(id, {...row, records: [...prev.records, ...row.records]} as T)
    } else if ('data' in row && row.data && 'data' in prev && prev.data) {
      map.set(id, {...row, data: [...prev.data, ...row.data]} as T)
    }
  }
  return Array.from(map.values())
}

/** 返回本周周一~周日共7个日期字符串（YYYY-MM-DD） */
function getThisWeekDates(): string[] {
  const now = new Date()
  const dayOfWeek = now.getDay() === 0 ? 6 : now.getDay() - 1 // 周一=0
  const monday = new Date(now)
  monday.setDate(now.getDate() - dayOfWeek)
  return Array.from({length: 7}, (_, i) => {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    return localDateStr(d)
  })
}

function HistoryPage() {
  useShareAppMessage(() => ({title: shareTitle('查看历史记录')}))
  useShareTimeline(() => ({title: shareTitle('查看历史记录')}))

  const {user} = useAuth()
  const {children} = useChild()

  const today = new Date()
  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth, setViewMonth] = useState(today.getMonth() + 1)
  // null = 全部孩子；非 null = 仅看该 childId
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null)

  // 所有孩子当月记录：Map<childId, DailyRecord[]>
  const [allMonthData, setAllMonthData] = useState<ChildSeries[]>([])
  // 多孩子趋势数据
  const [seriesWeek, setSeriesWeek] = useState<ChildSeries[]>([])
  const [series30, setSeries30] = useState<ChildSeries[]>([])
  // 游戏时间柱状图数据
  const [gameSeriesWeek, setGameSeriesWeek] = useState<GameSeries[]>([])
  const [gameSeries30, setGameSeries30] = useState<GameSeries[]>([])
  const [chartRange, setChartRange] = useState<'week' | 30>('week')
  const [loading, setLoading] = useState(false)
  // 用 ref 存储 children，避免数组引用变化导致 loadData 频繁重建
  const childrenRef = useRef<Child[]>(children)
  childrenRef.current = children
  // 用稳定的 id 字符串作为依赖，只在孩子列表真正变化时重建 loadData
  const childrenIds = children.map((c) => c.id).join(',')

  const loadData = useCallback(async () => {
    const curChildren = childrenRef.current
    // children 尚未加载完成（ChildContext 初始化中），直接等待，不清空已有数据
    if (!user || curChildren.length === 0) return
    setLoading(true)
    try {
      const [monthData, allWeek, all30, gameWeek, game30] = await Promise.all([
        Promise.all(curChildren.map((c) => getMonthDailyRecords(c.id, viewYear, viewMonth).then((r) => ({child: c, records: r})))),
        Promise.all(curChildren.map((c) => getThisWeekDailyRecords(c.id).then((r) => ({child: c, records: r})))),
        Promise.all(curChildren.map((c) => getRecentDailyRecords(c.id, 30).then((r) => ({child: c, records: r})))),
        Promise.all(curChildren.map((c) => getThisWeekGameMinutes(c.id).then((data) => ({child: c, data})))),
        Promise.all(curChildren.map((c) => getRecentGameMinutes(c.id, 30).then((data) => ({child: c, data})))),
      ])
      setAllMonthData(dedupeChildSeries(monthData))
      setSeriesWeek(dedupeChildSeries(allWeek))
      setSeries30(dedupeChildSeries(all30))
      setGameSeriesWeek(dedupeChildSeries(gameWeek))
      setGameSeries30(dedupeChildSeries(game30))
    } catch (err) {
      console.error('Failed to load history data:', err)
      Taro.showToast({title: '加载失败，请重试', icon: 'none'})
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, childrenIds, viewYear, viewMonth])

  useEffect(() => {
    loadData()
  }, [loadData])

  const didShowMounted = useRef(false)
  useDidShow(() => {
    if (didShowMounted.current) {
      loadData()
    } else {
      didShowMounted.current = true
    }
  })

  const calendarCells = useMemo(() => getMonthCalendar(viewYear, viewMonth), [viewYear, viewMonth])

  const currentSeries = chartRange === 'week' ? seriesWeek : series30
  const currentGameSeries = chartRange === 'week' ? gameSeriesWeek : gameSeries30

  // 按选中孩子过滤
  const filteredSeries = useMemo(
    () => (selectedChildId ? currentSeries.filter((s) => s.child.id === selectedChildId) : currentSeries),
    [currentSeries, selectedChildId],
  )
  const filteredGameSeries = useMemo(
    () => (selectedChildId ? currentGameSeries.filter((s) => s.child.id === selectedChildId) : currentGameSeries),
    [currentGameSeries, selectedChildId],
  )
  const filteredMonthData = useMemo(
    () => (selectedChildId ? allMonthData.filter((s) => s.child.id === selectedChildId) : allMonthData),
    [allMonthData, selectedChildId],
  )
  const selectedChild = useMemo(
    () => (selectedChildId ? children.find((c) => c.id === selectedChildId) ?? null : null),
    [selectedChildId, children],
  )

  const thisWeekDates = useMemo(() => getThisWeekDates(), [])

  const chartDates = useMemo(() => {
    if (chartRange === 'week') return thisWeekDates
    return Array.from({length: 30}, (_, i) => {
      const d = new Date()
      d.setDate(d.getDate() - (29 - i))
      return localDateStr(d)
    })
  }, [chartRange, thisWeekDates])

  const uniqueChildren = useMemo(() => {
    const seen = new Set<string>()
    return children.filter((c) => {
      if (seen.has(c.id)) return false
      seen.add(c.id)
      return true
    })
  }, [children])

  const scoreChartSeries = useMemo(
    () =>
      dedupeChildSeries(filteredSeries).map((s) => {
        const scoreByDate = new Map<string, number>()
        for (const r of s.records) {
          const key = normalizeDateKey(r.record_date)
          if (!key) continue
          scoreByDate.set(key, Math.max(scoreByDate.get(key) ?? 0, r.total_score ?? 0))
        }
        return {
          id: s.child.id,
          name: s.child.name,
          color: s.child.avatar_color,
          points: chartDates.map((date) => ({
            date,
            value: scoreByDate.get(date) ?? 0,
          })),
        }
      }),
    [filteredSeries, chartDates],
  )

  const gameChartSeries = useMemo(
    () =>
      dedupeChildSeries(filteredGameSeries).map((s) => {
        const minutesByDate = new Map<string, number>()
        for (const d of s.data) {
          const key = normalizeDateKey(d.date)
          if (!key) continue
          minutesByDate.set(key, (minutesByDate.get(key) ?? 0) + (d.minutes ?? 0))
        }
        return {
          id: s.child.id,
          name: s.child.name,
          color: s.child.avatar_color,
          points: chartDates.map((date) => ({
            date,
            value: minutesByDate.get(date) ?? 0,
          })),
        }
      }),
    [filteredGameSeries, chartDates],
  )

  // 月统计（按过滤范围汇总）

  // 每天每个孩子至多一条（同日多条 daily_record 取最高分，避免重复 key）
  const calendarDayMap = useMemo(() => {
    const map = new Map<number, Map<string, DayEntry>>()
    filteredMonthData.forEach(({child, records}) => {
      records.forEach((r) => {
        const day =
          Number(normalizeDateKey(r.record_date).slice(8, 10)) || new Date(r.record_date).getDate()
        let byChild = map.get(day)
        if (!byChild) {
          byChild = new Map()
          map.set(day, byChild)
        }
        const score = r.total_score ?? 0
        const prev = byChild.get(child.id)
        if (!prev || score > prev.score) {
          byChild.set(child.id, {child, score, childId: child.id})
        }
      })
    })
    const result = new Map<number, DayEntry[]>()
    map.forEach((byChild, day) => {
      result.set(day, Array.from(byChild.values()).slice(0, MAX_CHILDREN_PER_DAY))
    })
    return result
  }, [filteredMonthData])

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1)
      setViewMonth(12)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const nextMonth = () => {
    const now = new Date()
    if (viewYear > now.getFullYear() || (viewYear === now.getFullYear() && viewMonth >= now.getMonth() + 1)) return
    if (viewMonth === 12) {
      setViewYear((y) => y + 1)
      setViewMonth(1)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  // 点击某天：有记录→选孩子查看/编辑；空白→选孩子补打卡
  const handleDayClick = (day: number) => {
    const dateStr = `${viewYear}-${pad(viewMonth)}-${pad(day)}`
    const todayStr = localDateStr()
    const dayEntries = calendarDayMap.get(day) || []

    // 未来日期不可操作
    if (dateStr > todayStr) return

    // 单孩子模式：直接进入该孩子的打卡详情（不弹选孩子弹窗）
    const directChildId = selectedChildId || (children.length === 1 ? children[0].id : null)

    if (dayEntries.length === 0) {
      // 空白日期：补打卡
      if (children.length === 0) return
      if (directChildId) {
        Taro.navigateTo({url: `/pages/day-detail/index?date=${encodeURIComponent(dateStr)}&childId=${encodeURIComponent(directChildId)}&mode=edit`})
        return
      }
      Taro.showActionSheet({
        itemList: children.map((c) => `${c.name}（补打卡）`),
        success: (res) => {
          const chosen = children[res.tapIndex]
          Taro.navigateTo({url: `/pages/day-detail/index?date=${encodeURIComponent(dateStr)}&childId=${encodeURIComponent(chosen.id)}&mode=edit`})
        },
      })
      return
    }

    // 有记录：默认查看模式（用户可在详情页内点「修改记录」进编辑）
    if (directChildId) {
      // 若当前过滤孩子在该天有记录就用它，否则用第一条
      const target = dayEntries.find((e) => e.childId === directChildId) || dayEntries[0]
      Taro.navigateTo({url: `/pages/day-detail/index?date=${encodeURIComponent(dateStr)}&childId=${encodeURIComponent(target.childId)}&mode=view`})
      return
    }
    if (dayEntries.length === 1) {
      Taro.navigateTo({url: `/pages/day-detail/index?date=${encodeURIComponent(dateStr)}&childId=${encodeURIComponent(dayEntries[0].childId)}&mode=view`})
      return
    }
    Taro.showActionSheet({
      itemList: dayEntries.map((e) => `${e.child.name}（${e.score}分）`),
      success: (res) => {
        const chosen = dayEntries[res.tapIndex]
        Taro.navigateTo({url: `/pages/day-detail/index?date=${encodeURIComponent(dateStr)}&childId=${encodeURIComponent(chosen.childId)}&mode=view`})
      },
    })
  }

  // 月统计（按过滤范围汇总）
  const allMonthRecords = useMemo(() => filteredMonthData.flatMap((s) => s.records), [filteredMonthData])
  const activeDays = useMemo(() => {
    const set = new Set<string>()
    allMonthData.forEach(({records}) => records.forEach((r) => set.add(r.record_date)))
    return set.size
  }, [allMonthData])
  const monthTotal = useMemo(() => allMonthRecords.reduce((s, r) => s + r.total_score, 0), [allMonthRecords])
  const avgScore = useMemo(() => (activeDays > 0 ? Math.round(monthTotal / activeDays) : 0), [monthTotal, activeDays])
  const maxDayScore = useMemo(
    () => (allMonthRecords.length > 0 ? Math.max(...allMonthRecords.map((r) => r.total_score)) : 0),
    [allMonthRecords],
  )

  if (children.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-xl text-muted-foreground">请先添加孩子</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-subtle">
      {/* 顶部：孩子筛选切换 */}
      <div className="bg-gradient-hero px-5 py-4">
        <div className="flex items-center gap-3 flex-wrap">
          {/* 全部按钮 */}
          {children.length > 1 && (
            <div
              className={`flex items-center gap-1 px-3 py-1.5 rounded-2xl transition ${selectedChildId === null ? 'bg-white' : 'bg-black/10'}`}
              onClick={() => setSelectedChildId(null)}
            >
              <div className={`i-mdi-account-group text-2xl ${selectedChildId === null ? 'text-primary' : 'text-foreground'}`} />
              <span className={`text-xl font-medium ${selectedChildId === null ? 'text-primary' : 'text-foreground'}`}>全部</span>
            </div>
          )}
          {/* 各孩子头像 */}
          {uniqueChildren.map((c) => {
            const isSelected = selectedChildId === c.id
            return (
              <div
                key={c.id}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl transition ${isSelected ? 'bg-white' : 'bg-black/10'}`}
                onClick={() => setSelectedChildId(isSelected ? null : c.id)}
              >
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{background: c.avatar_color}}
                >
                  <span className="text-base font-bold text-white">{c.name[0]}</span>
                </div>
                <span className={`text-xl font-medium ${isSelected ? 'text-primary' : 'text-foreground'}`}>{c.name}</span>
              </div>
            )
          })}
          <span className="text-2xl font-bold text-foreground ml-1">
            {selectedChild ? `${selectedChild.name}的记录` : '全部成长记录'}
          </span>
        </div>
      </div>

      {/* 趋势图 */}
      <div className="bg-card mx-4 mt-4 rounded-2xl p-5 shadow-card">
        <div className="flex items-center justify-between mb-4">
          <p className="text-xl font-bold text-foreground">得分统计</p>
          <div className="flex bg-muted rounded-xl overflow-hidden">
            <button
              type="button"
              className={`px-3 py-2 text-xl flex items-center justify-center leading-none ${chartRange === 'week' ? 'bg-primary text-white' : 'text-muted-foreground'}`}
              onClick={() => setChartRange('week')}
            >
              本周
            </button>
            <button
              type="button"
              className={`px-3 py-2 text-xl flex items-center justify-center leading-none ${chartRange === 30 ? 'bg-primary text-white' : 'text-muted-foreground'}`}
              onClick={() => setChartRange(30)}
            >
              近30天
            </button>
          </div>
        </div>
        <StatsBarChart
          series={scoreChartSeries}
          dates={chartDates}
          caption={chartRange === 'week' ? '本周积分统计' : '近30天积分统计'}
        />
      </div>

      {/* 游戏时间柱状图（与上方得分统计共用「本周 / 近30天」切换） */}
      <div className="bg-card mx-4 mt-4 rounded-2xl p-5 shadow-card">
        <div className="flex items-center gap-2 mb-4">
          <div className="i-mdi-gamepad-variant-outline text-2xl text-primary" />
          <p className="text-xl font-bold text-foreground">游戏时间</p>
        </div>
        <StatsBarChart
          series={gameChartSeries}
          dates={chartDates}
          caption={chartRange === 'week' ? '本周游戏时间（分钟）' : '近30天游戏时间（分钟）'}
        />
      </div>

      {/* 日历 */}
      <div className="bg-card mx-4 mt-4 rounded-2xl p-5 shadow-card">
        <div className="flex items-center justify-between mb-4">
          <button type="button" className="w-11 h-11 flex items-center justify-center rounded-xl bg-muted leading-none" onClick={prevMonth}>
            <div className="i-mdi-chevron-left text-2xl text-foreground" />
          </button>
          <span className="text-2xl font-bold text-foreground">
            {viewYear}年{viewMonth}月
          </span>
          <button type="button" className="w-11 h-11 flex items-center justify-center rounded-xl bg-muted leading-none" onClick={nextMonth}>
            <div className="i-mdi-chevron-right text-2xl text-foreground" />
          </button>
        </div>

        {/* 星期标题 */}
        <div className="flex mb-2">
          {WEEK_DAYS.map((d) => (
            <div key={d} className="flex-1 text-center text-base text-muted-foreground py-1">
              {d}
            </div>
          ))}
        </div>

        {/* 图例（多孩子全览时显示） */}
        {children.length > 1 && !selectedChildId && (
          <div className="flex gap-3 mb-3 flex-wrap">
            {uniqueChildren.map((c) => (
              <div key={c.id} className="flex items-center gap-1">
                <div className="w-3 h-3 rounded-sm" style={{background: c.avatar_color}} />
                <span className="text-base text-foreground">{c.name}</span>
              </div>
            ))}
          </div>
        )}

        {/* 日历格子 */}
        <div className="flex flex-wrap">
          {calendarCells.map((day, idx) => {
            if (day === null) {
              return <div key={`empty-${idx}`} style={{width: '14.28%', padding: '2px'}} />
            }
            const isToday =
              viewYear === today.getFullYear() &&
              viewMonth === today.getMonth() + 1 &&
              day === today.getDate()
            const dayEntries = calendarDayMap.get(day) || []
            const hasRecord = dayEntries.length > 0

            return (
              <div
                key={day}
                style={{width: '14.28%', padding: '2px'}}
                onClick={() => handleDayClick(day)}
              >
                <div
                  className={`flex flex-col rounded-xl overflow-hidden ${isToday && !hasRecord ? 'border-2 border-primary' : ''} ${!hasRecord ? 'active:bg-muted' : ''}`}
                  style={{minHeight: hasRecord ? `${24 + dayEntries.length * 24}px` : '44px'}}
                >
                  {/* 日期头部 */}
                  <div className={`text-center py-0.5 ${hasRecord ? 'bg-black/10' : isToday ? 'bg-primary/5' : 'bg-transparent'}`}>
                    <span className={`text-base font-medium ${hasRecord ? 'text-white' : isToday ? 'text-primary' : 'text-foreground'}`}
                      style={hasRecord ? {textShadow: '0 1px 2px rgba(0,0,0,0.4)'} : undefined}
                    >
                      {day}
                    </span>
                  </div>
                  {/* 各孩子得分段 */}
                  {dayEntries.map((entry, entryIdx) => (
                    <div
                      key={`${day}-${entry.childId}-${entryIdx}`}
                      className="flex items-center justify-center"
                      style={{background: entry.child.avatar_color, flex: 1, minHeight: '20px'}}
                    >
                      <span className="text-base font-bold text-white leading-tight">{entry.score}</span>
                    </div>
                  ))}
                  {/* 无记录：今日标记 或 补打卡提示 */}
                  {!hasRecord && isToday && (
                    <div className="flex-1 flex items-center justify-center">
                      <span className="text-base text-primary">今</span>
                    </div>
                  )}
                  {!hasRecord && !isToday && (
                    <div className="flex-1 flex items-center justify-center">
                      <div className="i-mdi-plus text-base text-muted-foreground/40" />
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <p className="text-base text-muted-foreground text-center mt-3">
          彩色格子点击查看·空白格点击补打卡
        </p>
      </div>

      {/* 月统计（所有孩子汇总） */}
      <div className="bg-card mx-4 mt-4 mb-6 rounded-2xl p-5 shadow-card">
        <p className="text-xl font-bold text-foreground mb-4">
          {viewMonth}月统计（{selectedChild ? selectedChild.name : '全部孩子'}）
        </p>
        <div className="flex gap-3">
          <div className="flex-1 bg-primary/10 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold text-primary">{activeDays}</p>
            <p className="text-base text-muted-foreground mt-1">打卡天数</p>
          </div>
          <div className="flex-1 bg-secondary/10 rounded-2xl p-4 text-center">
            <p className="text-3xl font-bold text-secondary">{monthTotal}</p>
            <p className="text-base text-muted-foreground mt-1">月总积分</p>
          </div>
          <div className="flex-1 bg-card rounded-2xl p-4 text-center border border-border">
            <p className="text-3xl font-bold text-foreground">{avgScore}</p>
            <p className="text-base text-muted-foreground mt-1">日均分</p>
          </div>
        </div>
        {maxDayScore > 0 && (
          <div className="mt-3 bg-gradient-subtle rounded-2xl px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="i-mdi-trophy-outline text-2xl text-primary" />
              <span className="text-xl text-foreground">本月最高单日</span>
            </div>
            <span className="text-2xl font-bold text-primary">{maxDayScore} 分</span>
          </div>
        )}
      </div>
    </div>
  )
}

export default withRouteGuard(HistoryPage)
