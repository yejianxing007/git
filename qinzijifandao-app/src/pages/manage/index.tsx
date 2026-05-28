import {useState, useCallback, useEffect, useMemo, useRef} from 'react'
import Taro, {useDidHide, useDidShow, useShareAppMessage, useShareTimeline} from '@tarojs/taro'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {withRouteGuard} from '@/components/RouteGuard'
import {localDateStr} from '@/utils/date'
import {
  getAllAchievements,
  getChildAchievements,
  getRewards,
  getRewardExchanges,
  exchangeReward,
  getGameTimeExchanges,
  exchangeGameTime,
  getChildren,
  syncChildRealPoints,
  getWeekTotalGameMinutes,
  deleteGameTimeExchange,
  deleteRewardExchange,
  startExchangeTimer,
  stopExchangeTimer,
  getActiveTimers,
  getGameTimeExchangeSettings,
} from '@/db/api'
import type {Achievement, ChildAchievement, Reward, RewardExchange, GameTimeExchange, Child, GameTimeExchangeSettings} from '@/db/types'
import {
  getGameTimeRuleDisplayLines,
  DEFAULT_GAME_TIME_EXCHANGE_SETTINGS,
} from '@/utils/gameTimeExchangeSettings'
import {startGameTimeEndAlarm, stopGameTimeEndAlarm} from '@/utils/feedbackSfx'
import {GameTimeAlarmOverlay, type GameTimeAlarmItem} from '@/components/GameTimeAlarmOverlay'
import {shareTitle} from '@/constants/brand'

type TabType = 'achievements' | 'rewards' | 'game-time' | 'history'

function ManagePage() {
  useShareAppMessage(() => ({title: shareTitle('成就与奖励')}))
  useShareTimeline(() => ({title: shareTitle('成就与奖励')}))

  const {user} = useAuth()
  const {currentChild, setCurrentChild, children} = useChild()

  // 查看视角：null = 跟随 currentChild；有值 = 单独查看该孩子（不改全局状态）
  const [viewChildId, setViewChildId] = useState<string | null>(null)
  // 用于实时同步积分的本地孩子快照（loadData 从 DB 刷新）
  const [viewChildSnapshot, setViewChildSnapshot] = useState<Child | null>(null)

  const viewChild = useMemo(
    () => viewChildSnapshot ?? currentChild,
    [viewChildSnapshot, currentChild],
  )

  const [activeTab, setActiveTab] = useState<TabType>('game-time')
  const [allAchievements, setAllAchievements] = useState<Achievement[]>([])
  const [childAchievements, setChildAchievements] = useState<ChildAchievement[]>([])
  const [rewards, setRewards] = useState<Reward[]>([])
  const [exchanges, setExchanges] = useState<RewardExchange[]>([])
  const [loading, setLoading] = useState(false)
  const [exchanging, setExchanging] = useState<string | null>(null)

  // 游戏时间相关状态
  const [weekMinutes, setWeekMinutes] = useState(0)
  const [gameExchanges, setGameExchanges] = useState<GameTimeExchange[]>([])
  const [minuteInput, setMinuteInput] = useState('')
  const [gameExchanging, setGameExchanging] = useState(false)
  // 撤销中的记录 id（防止重复点击）
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const minuteInputRef = useRef('')
  // 兑换成功动画
  const [showExchangeAnim, setShowExchangeAnim] = useState(false)

  // 计时器相关：key = childId，value = 正在计时的兑换记录
  const [activeTimers, setActiveTimers] = useState<Record<string, GameTimeExchange>>({})
  // 各计时器当前剩余秒数：key = exchangeId
  const [timerSeconds, setTimerSeconds] = useState<Record<string, number>>({})
  const [gameTimeAlarm, setGameTimeAlarm] = useState<GameTimeAlarmItem[] | null>(null)
  const activeTimersRef = useRef(activeTimers)
  const finishedHandledRef = useRef<Set<string>>(new Set())
  // 兑换后弹窗：待启动计时的兑换记录
  const [pendingTimerExchange, setPendingTimerExchange] = useState<GameTimeExchange | null>(null)
  // 弹窗中延迟开始（分钟）
  const [timerDelayMin, setTimerDelayMin] = useState('0')
  const timerDelayRef = useRef('0')

  const [gameTimeSettings, setGameTimeSettings] = useState<GameTimeExchangeSettings>(
    DEFAULT_GAME_TIME_EXCHANGE_SETTINGS,
  )

  // 跳转到指定日期的打卡详情页
  const goToDayDetail = (date: string) => {
    if (!viewChild) return
    Taro.navigateTo({
      url: `/pages/day-detail/index?date=${encodeURIComponent(date)}&childId=${encodeURIComponent(viewChild.id)}&mode=edit`,
    })
  }

  const loadData = useCallback(async () => {
    if (!user || !currentChild) return
    // 决定当前查看的孩子 id
    const targetId = viewChildId ?? currentChild.id
    setLoading(true)
    try {
      // 精确重算积分并写回 DB，然后拉最新快照
      await syncChildRealPoints(targetId)
      const [freshChildren, allA, childA, rewardList, exchangeList, weekMin, gameExList, exchangeSettings] = await Promise.all([
        getChildren(user.id),
        getAllAchievements(),
        getChildAchievements(targetId),
        getRewards(user.id, targetId),
        getRewardExchanges(targetId),
        getWeekTotalGameMinutes(targetId),
        getGameTimeExchanges(targetId),
        getGameTimeExchangeSettings(user.id),
      ])
      setGameTimeSettings(exchangeSettings)
      // 更新本地积分快照（实时同步）
      const fresh = freshChildren.find((c) => c.id === targetId)
      if (fresh) setViewChildSnapshot(fresh)
      setAllAchievements(allA)
      setChildAchievements(childA)
      setRewards(rewardList)
      setExchanges(exchangeList)
      setWeekMinutes(weekMin)
      setGameExchanges(gameExList)
    } catch (err) {
      console.error('Failed to load manage data:', err)
      Taro.showToast({title: '加载失败，请重试', icon: 'none'})
    } finally {
      setLoading(false)
    }
  }, [user, currentChild, viewChildId])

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

  // ── 加载所有孩子的活跃计时器 ──
  const loadActiveTimers = useCallback(async () => {
    if (!children.length) return
    const results = await Promise.all(children.map((c) => getActiveTimers(c.id)))
    const map: Record<string, GameTimeExchange> = {}
    const secsMap: Record<string, number> = {}
    results.forEach((timers) => {
      if (timers.length > 0) {
        const ex = timers[0]
        map[ex.child_id] = ex
        const started = new Date(ex.timer_started_at!).getTime()
        const remaining = Math.max(0, Math.round((started + ex.minutes * 60_000 - Date.now()) / 1000))
        secsMap[ex.id] = remaining
      }
    })
    setActiveTimers(map)
    setTimerSeconds(secsMap)
  }, [children])

  useEffect(() => {
    loadActiveTimers()
  }, [loadActiveTimers])

  activeTimersRef.current = activeTimers

  const handleTimersFinished = useCallback(
    (finished: Array<{childId: string; ex: GameTimeExchange}>) => {
      if (!finished.length) return
      const alarmItems: GameTimeAlarmItem[] = finished.map(({childId, ex}) => ({
        childId,
        ex,
        childName: children.find((c) => c.id === childId)?.name ?? '孩子',
      }))
      for (const {ex} of finished) {
        void stopExchangeTimer(ex.id)
      }
      setActiveTimers((prev) => {
        const updated = {...prev}
        for (const {childId} of finished) delete updated[childId]
        return updated
      })
      setTimerSeconds((prev) => {
        const next = {...prev}
        for (const {ex} of finished) delete next[ex.id]
        return next
      })
      setGameTimeAlarm((prev) => {
        const map = new Map<string, GameTimeAlarmItem>()
        for (const item of prev ?? []) map.set(item.exchange.id, item)
        for (const item of alarmItems) map.set(item.exchange.id, item)
        return Array.from(map.values())
      })
      startGameTimeEndAlarm()
    },
    [children],
  )

  const dismissGameTimeAlarm = useCallback(() => {
    stopGameTimeEndAlarm()
    setGameTimeAlarm(null)
  }, [])

  useDidHide(() => {
    stopGameTimeEndAlarm()
  })

  useEffect(() => () => stopGameTimeEndAlarm(), [])

  // ── 每秒倒计时 tick（只依赖活跃计时器数量，避免每秒重建 interval）
  const activeTimerCount = Object.keys(activeTimers).length
  useEffect(() => {
    if (activeTimerCount === 0) return
    const interval = setInterval(() => {
      const timers = activeTimersRef.current
      const finished: Array<{childId: string; ex: GameTimeExchange}> = []
      setTimerSeconds((prev) => {
        const next = {...prev}
        for (const [childId, ex] of Object.entries(timers)) {
          const id = ex.id
          const left = next[id]
          if (left == null || left <= 0) continue
          next[id] = left - 1
          if (next[id] === 0 && !finishedHandledRef.current.has(id)) {
            finishedHandledRef.current.add(id)
            finished.push({childId, ex})
          }
        }
        if (finished.length > 0) {
          setTimeout(() => handleTimersFinished(finished), 0)
        }
        return next
      })
    }, 1000)
    return () => clearInterval(interval)
  }, [activeTimerCount, handleTimersFinished])

  const unlockedIds = new Set(childAchievements.map((a) => a.achievement_id))

  const handleExchange = async (reward: Reward) => {
    if (!viewChild) return
    if (viewChild.total_points < reward.points_cost) {
      Taro.showToast({title: `积分不足，还差${reward.points_cost - viewChild.total_points}分`, icon: 'none'})
      return
    }
    Taro.showModal({
      title: '确认兑换',
      content: `兑换"${reward.name}"，消耗 ${reward.points_cost} 积分？`,
      confirmText: '确认',
      success: async (res) => {
        if (res.confirm) {
          setExchanging(reward.id)
          const result = await exchangeReward(
            viewChild.id,
            reward.id,
            reward.points_cost,
            viewChild.total_points,
          )
          setExchanging(null)
          if (result.success) {
            Taro.showToast({title: result.message, icon: 'success'})
            // 用 DB 精确重算积分后同步到 Context
            const realPoints = await syncChildRealPoints(viewChild.id)
            if (!viewChildId || viewChildId === currentChild?.id) {
              const child = children.find((c) => c.id === viewChild.id)
              if (child) setCurrentChild({...child, total_points: realPoints})
            }
            await loadData()
          } else {
            Taro.showToast({title: result.message, icon: 'none'})
          }
        }
      },
    })
  }

  const handleGameExchange = async () => {
    if (!viewChild) return
    const mins = parseInt(minuteInputRef.current, 10)
    if (!mins || mins <= 0) {
      Taro.showToast({title: '请输入有效的分钟数', icon: 'none'})
      return
    }
    if (viewChild.total_points < mins) {
      Taro.showToast({title: `积分不足，还差 ${mins - viewChild.total_points} 分`, icon: 'none'})
      return
    }
    setGameExchanging(true)
    const result = await exchangeGameTime(viewChild.id, mins, viewChild.total_points)
    setGameExchanging(false)
    if (result.success) {
      Taro.showToast({title: result.message, icon: 'success'})
      setMinuteInput('')
      minuteInputRef.current = ''
      // 触发兑换成功动画
      setShowExchangeAnim(true)
      setTimeout(() => setShowExchangeAnim(false), 1300)
      // 用 DB 精确重算积分后同步到 Context
      const realPoints = await syncChildRealPoints(viewChild.id)
      if (!viewChildId || viewChildId === currentChild?.id) {
        const child = children.find((c) => c.id === viewChild.id)
        if (child) setCurrentChild({...child, total_points: realPoints})
      }
      await loadData()
      // 弹出"立即开始计时"弹窗：取刚插入的最新一条
      const freshExchanges = await getGameTimeExchanges(viewChild.id)
      if (freshExchanges.length > 0) {
        const latest = freshExchanges[0]
        setTimerDelayMin('0')
        timerDelayRef.current = '0'
        setPendingTimerExchange(latest)
      }
    } else {
      Taro.showToast({title: result.message, icon: 'none'})
    }
  }

  // 启动计时器（支持延迟 N 分钟后开始）
  const handleStartTimer = async (ex: GameTimeExchange, delayMin: number) => {
    setPendingTimerExchange(null)
    const ok = await startExchangeTimer(ex.id, delayMin)
    if (!ok) {
      Taro.showToast({title: '设置计时失败，请重试', icon: 'none'})
      return
    }
    const startAt = new Date(Date.now() + delayMin * 60_000).toISOString()
    const updatedEx: GameTimeExchange = {...ex, timer_started_at: startAt, timer_ended_at: null}
    setActiveTimers((prev) => ({...prev, [ex.child_id]: updatedEx}))
    const remaining = ex.minutes * 60 + delayMin * 60
    finishedHandledRef.current.delete(ex.id)
    setTimerSeconds((prev) => ({...prev, [ex.id]: remaining}))
    const msg = delayMin > 0 ? `${delayMin}分钟后开始计时` : `已开始 ${ex.minutes} 分钟计时`
    Taro.showToast({title: msg, icon: 'success'})
  }

  // 手动结束计时器
  const handleStopTimer = (childId: string, ex: GameTimeExchange) => {
    Taro.showModal({
      title: '结束计时',
      content: '确定提前结束本次游戏计时吗？',
      confirmText: '结束',
      cancelText: '取消',
      confirmColor: '#EF4444',
      success: async (res) => {
        if (!res.confirm) return
        await stopExchangeTimer(ex.id)
        finishedHandledRef.current.delete(ex.id)
        setActiveTimers((prev) => {const n = {...prev}; delete n[childId]; return n})
        setTimerSeconds((prev) => {const n = {...prev}; delete n[ex.id]; return n})
        setGameTimeAlarm((prev) => {
          const next = (prev ?? []).filter((a) => a.exchange.id !== ex.id)
          if (next.length === 0) stopGameTimeEndAlarm()
          return next.length > 0 ? next : null
        })
        Taro.showToast({title: '计时已结束', icon: 'success'})
      },
    })
  }

  // 撤销游戏时间兑换
  const handleRevokeGameExchange = async (ex: {id: string; minutes: number; points_spent: number}) => {
    const child = viewChild
    if (!child) return
    Taro.showModal({
      title: '撤销兑换',
      content: `确定撤销本次兑换？将退还 ${ex.points_spent} 积分，并取消 +${ex.minutes} 分钟游戏时间。`,
      confirmText: '撤销',
      cancelText: '取消',
      confirmColor: '#EF4444',
      success: async (res) => {
        if (!res.confirm) return
        setRevokingId(ex.id)
        const ok = await deleteGameTimeExchange(ex.id)
        if (ok) {
          const realPoints = await syncChildRealPoints(child.id)
          if (!viewChildId || viewChildId === currentChild?.id) {
            const ctx = children.find((c) => c.id === child.id)
            if (ctx) setCurrentChild({...ctx, total_points: realPoints})
          }
          await loadData()
          Taro.showToast({title: '已撤销兑换', icon: 'success'})
        } else {
          Taro.showToast({title: '撤销失败，请重试', icon: 'none'})
        }
        setRevokingId(null)
      },
    })
  }

  // 撤销奖励兑换
  const handleRevokeRewardExchange = async (ex: {id: string; points_spent: number; reward?: {name?: string} | null}) => {
    const child = viewChild
    if (!child) return
    const name = ex.reward?.name || '奖励'
    Taro.showModal({
      title: '撤销兑换',
      content: `确定撤销本次兑换？将退还 ${ex.points_spent} 积分，取消"${name}"奖励。`,
      confirmText: '撤销',
      cancelText: '取消',
      confirmColor: '#EF4444',
      success: async (res) => {
        if (!res.confirm) return
        setRevokingId(ex.id)
        const ok = await deleteRewardExchange(ex.id)
        if (ok) {
          const realPoints = await syncChildRealPoints(child.id)
          if (!viewChildId || viewChildId === currentChild?.id) {
            const ctx = children.find((c) => c.id === child.id)
            if (ctx) setCurrentChild({...ctx, total_points: realPoints})
          }
          await loadData()
          Taro.showToast({title: '已撤销兑换', icon: 'success'})
        } else {
          Taro.showToast({title: '撤销失败，请重试', icon: 'none'})
        }
        setRevokingId(null)
      },
    })
  }

  // 格式化剩余秒数为 mm:ss
  const fmtSecs = (s: number) => {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  }

  if (!currentChild) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-xl text-muted-foreground">请先添加孩子</p>
      </div>
    )
  }

  // 当前实际查看的孩子（viewChild 为实时快照 or currentChild 兜底）
  const activeChild = viewChild ?? currentChild

  return (
    <div className="min-h-screen bg-gradient-subtle">
      {gameTimeAlarm && gameTimeAlarm.length > 0 && (
        <GameTimeAlarmOverlay items={gameTimeAlarm} onDismiss={dismissGameTimeAlarm} />
      )}

      {/* ── 兑换后"开始计时"弹窗 ── */}
      {pendingTimerExchange && (() => {
        const ex = pendingTimerExchange
        const child = children.find((c) => c.id === ex.child_id)
        return (
          <div className="fixed inset-0 flex items-end justify-center z-50" style={{background: 'rgba(0,0,0,0.45)'}}>
            <div className="w-full bg-card rounded-t-3xl px-6 pt-6 pb-10">
              {/* 标题行 */}
              <div className="flex items-center gap-3 mb-5">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{background: child?.avatar_color ?? 'hsl(var(--primary))'}}>
                  <span className="text-xl font-bold text-white">{child?.name?.[0] ?? '?'}</span>
                </div>
                <div className="flex-1">
                  <p className="text-2xl font-bold text-foreground">{child?.name} · 开始计时</p>
                  <p className="text-base text-muted-foreground">已兑换 {ex.minutes} 分钟游戏时间</p>
                </div>
              </div>

              {/* 延迟设置 */}
              <div className="bg-muted rounded-2xl px-5 py-4 mb-5">
                <p className="text-xl font-medium text-foreground mb-3">延迟开始（分钟）</p>
                <div className="flex items-center gap-3">
                  {[0, 5, 10, 15, 30].map((d) => (
                    <div
                      key={d}
                      className={`flex-1 py-3 rounded-xl text-center text-xl font-bold transition ${timerDelayMin === String(d) ? 'bg-primary text-white' : 'bg-card text-foreground'}`}
                      onClick={() => { setTimerDelayMin(String(d)); timerDelayRef.current = String(d) }}
                    >
                      {d === 0 ? '立即' : `${d}分`}
                    </div>
                  ))}
                </div>
              </div>

              {/* 按钮 */}
              <div className="flex gap-3">
                <button
                  type="button"
                  className="flex-1 py-4 rounded-2xl text-xl font-bold bg-muted text-muted-foreground flex items-center justify-center leading-none"
                  onClick={() => setPendingTimerExchange(null)}
                >
                  稍后再说
                </button>
                <button
                  type="button"
                  disabled={exchanging === ex.id}
                  className="flex-1 py-4 rounded-2xl text-xl font-bold bg-gradient-primary text-white flex items-center justify-center leading-none shadow-elegant"
                  onClick={() => handleStartTimer(ex, parseInt(timerDelayRef.current, 10) || 0)}
                >
                  <div className="i-mdi-timer-outline text-2xl mr-2" />
                  {timerDelayMin === '0' ? `立即开始` : `${timerDelayMin}分后开始`}
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ── 活跃倒计时卡片（悬浮在顶部） ── */}
      {Object.keys(activeTimers).length > 0 && (
        <div className="px-4 pt-4 flex flex-col gap-3">
          {Object.entries(activeTimers).map(([childId, ex]) => {
            const child = children.find((c) => c.id === childId)
            const secs = timerSeconds[ex.id] ?? 0
            const totalSecs = ex.minutes * 60
            const pct = totalSecs > 0 ? Math.max(0, secs / totalSecs) : 0
            const isDelayed = ex.timer_started_at ? new Date(ex.timer_started_at).getTime() > Date.now() : false
            return (
              <div key={childId} className="bg-card rounded-2xl px-5 py-4 shadow-card">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{background: child?.avatar_color ?? 'hsl(var(--primary))'}}
                  >
                    <span className="text-xl font-bold text-white">{child?.name?.[0] ?? '?'}</span>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xl font-bold text-foreground">{child?.name}</span>
                      {isDelayed
                        ? <span className="text-base text-muted-foreground">准备中…</span>
                        : <span className="text-base text-primary font-bold">计时中</span>}
                    </div>
                    {/* 进度条 */}
                    <div className="h-2 bg-muted rounded-full overflow-hidden mb-1">
                      <div
                        className="h-full bg-gradient-primary rounded-full transition-all"
                        style={{width: `${pct * 100}%`}}
                      />
                    </div>
                  </div>
                  {/* 倒计时数字 */}
                  <div className="text-right flex-shrink-0">
                    <p className="text-3xl font-bold text-primary tabular-nums">{fmtSecs(secs)}</p>
                    <p className="text-base text-muted-foreground">剩余</p>
                  </div>
                  {/* 结束按钮 */}
                  <div
                    className="w-11 h-11 rounded-xl bg-destructive/10 flex items-center justify-center flex-shrink-0"
                    onClick={() => handleStopTimer(childId, ex)}
                  >
                    <div className="i-mdi-stop-circle text-2xl text-destructive" />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* 顶部：孩子筛选 + 积分 + 今日游戏时间 */}
      <div className="bg-gradient-hero px-5 py-5">
        {/* 孩子切换栏（多孩子时显示） */}
        {children.length > 1 && (
          <div className="flex items-center gap-2 mb-4 flex-wrap">
            {children.map((c) => {
              const isSelected = (viewChildId ?? currentChild.id) === c.id
              return (
                <div
                  key={c.id}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-2xl transition ${isSelected ? 'bg-white' : 'bg-black/10'}`}
                  onClick={() => {
                    setViewChildId(c.id)
                    setViewChildSnapshot(null)
                  }}
                >
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{background: c.avatar_color}}
                  >
                    <span className="text-base font-bold text-white">{c.name[0]}</span>
                  </div>
                  <span className={`text-xl font-medium ${isSelected ? 'text-primary' : 'text-foreground'}`}>{c.name}</span>
                </div>
              )
            })}
          </div>
        )}

        {/* 孩子名（单孩子时显示头像+姓名） */}
        {children.length <= 1 && (
          <div className="flex items-center gap-2 mb-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{background: activeChild.avatar_color}}
            >
              <span className="text-xl font-bold text-white">{activeChild.name[0]}</span>
            </div>
            <span className="text-2xl font-bold text-foreground">{activeChild.name}</span>
          </div>
        )}

        {/* 积分 + 游戏时间双卡 */}
        <div className="flex gap-3">
          <div className="flex-1 bg-black/10 rounded-2xl px-4 py-3">
            <div className="flex items-center gap-1 mb-1">
              <div className="i-mdi-star text-2xl text-yellow-500" />
              <span className="text-base text-foreground/60">可兑换游戏时间</span>
            </div>
            <div className="flex items-end gap-1">
              <span className="text-4xl font-bold text-foreground">{activeChild.total_points}</span>
              <span className="text-xl text-foreground/60 mb-0.5">分钟</span>
            </div>
            <p className="text-base text-foreground/50 mt-0.5">剩余 {activeChild.total_points} 积分</p>
          </div>
          <div className="flex-1 bg-black/10 rounded-2xl px-4 py-3">
            <div className="flex items-center gap-1 mb-1">
              <div className="i-mdi-gamepad-variant text-2xl text-foreground/60" />
              <span className="text-base text-foreground/60">本周游戏时间</span>
            </div>
            <div className="flex items-end gap-1">
              <span className="text-4xl font-bold text-foreground">{weekMinutes}</span>
              <span className="text-xl text-foreground/60 mb-0.5">分钟</span>
            </div>
          </div>
        </div>

        <div className="mt-3">
          <button
            type="button"
            className="bg-black/10 text-foreground text-xl px-4 py-2 rounded-xl flex items-center justify-center leading-none"
            onClick={() => Taro.navigateTo({url: '/pages/reward-manage/index'})}
          >
            <div className="i-mdi-gift text-xl mr-2" />
            管理奖励池
          </button>
        </div>
      </div>

      {/* 标签切换 */}
      <div className="flex bg-card border-b border-border sticky top-0 z-10">
        {(['game-time', 'achievements', 'rewards', 'history'] as const).map((tab) => {
          const labels: Record<TabType, string> = {
            'game-time': '游戏时间',
            achievements: '成就',
            rewards: '商城',
            history: '记录',
          }
          return (
            <button
              key={tab}
              type="button"
              className={`flex-1 py-4 text-xl font-medium flex items-center justify-center leading-none border-b-2 transition ${activeTab === tab ? 'text-primary border-primary' : 'text-muted-foreground border-transparent'}`}
              onClick={() => setActiveTab(tab)}
            >
              {labels[tab]}
            </button>
          )
        })}
      </div>

      <div className="px-4 py-4">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="i-mdi-loading text-5xl text-primary animate-spin" />
          </div>
        ) : (
          <>

        {/* ===== 游戏时间兑换 ===== */}
        {activeTab === 'game-time' && (
          <div>
            {/* 规则说明卡 */}
            <div className="bg-card rounded-2xl p-5 mb-4 shadow-card">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <div className="i-mdi-information-outline text-2xl text-primary" />
                  <span className="text-xl font-bold text-foreground">兑换规则</span>
                </div>
                <span
                  className="text-base text-primary font-medium"
                  onClick={() => Taro.switchTab({url: '/pages/config/index'})}
                >
                  修改规则
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {getGameTimeRuleDisplayLines(gameTimeSettings).map((line) => (
                  <div key={line} className="flex items-start gap-2">
                    <div className="i-mdi-circle-small text-2xl text-muted-foreground mt-0.5 flex-shrink-0" />
                    <span className="text-xl text-foreground">{line}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* 兑换操作卡 */}
            <div className="bg-card rounded-2xl p-5 mb-4 shadow-card">
              <div className="flex items-center justify-between mb-4">
                <p className="text-xl font-bold text-foreground">立即兑换</p>
                <div className="flex items-center gap-1 bg-primary/10 rounded-xl px-3 py-1.5">
                  <div className="i-mdi-star text-xl text-primary" />
                  <span className="text-xl font-bold text-primary">{activeChild.total_points}</span>
                  <span className="text-base text-muted-foreground ml-0.5">可用</span>
                </div>
              </div>

              {/* 输入分钟数 */}
              <div className="flex items-center gap-3 mb-3">
                <div className="flex-1 border-2 border-input rounded-xl overflow-hidden bg-background">
                  <input
                    className="w-full text-2xl text-foreground bg-transparent outline-none px-4 py-3"
                    type="number"
                    placeholder="输入分钟数"
                    value={minuteInput}
                    onInput={(e) => {
                      const ev = e as any
                      const val = ev.detail?.value ?? ev.target?.value ?? ''
                      setMinuteInput(val)
                      minuteInputRef.current = val
                    }}
                  />
                </div>
                <span className="text-xl text-muted-foreground flex-shrink-0">分钟</span>
              </div>

              {/* 所需积分预览 */}
              {minuteInput && parseInt(minuteInput, 10) > 0 && (
                <div className="flex items-center gap-2 mb-4 px-1 flex-wrap">
                  <div className="i-mdi-arrow-right text-xl text-muted-foreground" />
                  <span className="text-xl text-muted-foreground">消耗</span>
                  <span className="text-2xl font-bold text-primary">{parseInt(minuteInput, 10)}</span>
                  <span className="text-xl text-muted-foreground">积分，剩余</span>
                  <span className={`text-2xl font-bold ${activeChild.total_points - parseInt(minuteInput, 10) >= 0 ? 'text-secondary' : 'text-destructive'}`}>
                    {activeChild.total_points - parseInt(minuteInput, 10)}
                  </span>
                  <span className="text-xl text-muted-foreground">分</span>
                </div>
              )}

              {/* 兑换按钮 */}
              {(() => {
                const mins = parseInt(minuteInput, 10) || 0
                const canExchange = mins > 0 && activeChild.total_points >= mins
                return (
                  <div className="relative">
                    {/* 成功动画层 */}
                    {showExchangeAnim && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none" style={{zIndex: 10}}>
                        {/* 扩散圆环 */}
                        <div
                          className="absolute w-full h-full rounded-2xl border-4 border-secondary animate-exchange-ring"
                          style={{borderColor: 'hsl(var(--secondary))'}}
                        />
                        {/* 中心勾选图标 */}
                        <div className="animate-exchange-check">
                          <div className="w-12 h-12 rounded-full flex items-center justify-center" style={{background: 'hsl(var(--secondary))'}}>
                            <div className="i-mdi-check text-3xl text-white" />
                          </div>
                        </div>
                        {/* 粒子：5颗星从按钮中心向上散开 */}
                        {[-48, -24, 0, 24, 48].map((x, i) => (
                          <div
                            key={i}
                            className="absolute animate-exchange-particle"
                            style={{
                              bottom: '50%',
                              left: `calc(50% + ${x}px)`,
                              animationDelay: `${i * 0.06}s`,
                              fontSize: '20px',
                            }}
                          >
                            <div className="i-mdi-star text-yellow-400" style={{fontSize: 20}} />
                          </div>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={gameExchanging || !canExchange}
                      className={`w-full py-4 rounded-2xl text-2xl font-bold flex items-center justify-center leading-none transition active:scale-95 ${showExchangeAnim ? 'animate-exchange-pop' : ''} ${canExchange ? 'bg-gradient-primary text-white shadow-elegant' : 'bg-muted text-muted-foreground'}`}
                      onClick={handleGameExchange}
                    >
                      {gameExchanging ? (
                        <>
                          <div className="i-mdi-loading text-2xl mr-2 animate-spin" />
                          兑换中
                        </>
                      ) : (
                        <>
                          <div className="i-mdi-gamepad-variant text-2xl mr-2" />
                          确认兑换
                        </>
                      )}
                    </button>
                  </div>
                )
              })()}

              {/* 不可兑换原因提示 */}
              {minuteInput && parseInt(minuteInput, 10) > activeChild.total_points && (
                <p className="text-base text-destructive text-center mt-3">
                  积分不足，还差 {parseInt(minuteInput, 10) - activeChild.total_points} 分
                </p>
              )}
            </div>

            {/* 今日兑换记录（仅今日） */}
            {gameExchanges.filter((e) => e.exchange_date === localDateStr()).length > 0 && (
              <div className="bg-card rounded-2xl p-5 mb-4 shadow-card">
                <p className="text-xl font-bold text-foreground mb-3">今日兑换</p>
                {gameExchanges
                  .filter((e) => e.exchange_date === localDateStr())
                  .map((ex) => (
                    <div
                      key={ex.id}
                      className="flex items-center justify-between py-3 border-b border-border last:border-0"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-secondary/10 flex items-center justify-center flex-shrink-0">
                          <div className="i-mdi-gamepad-variant text-xl text-secondary" />
                        </div>
                        <div>
                          <span className="text-xl text-foreground font-medium">+{ex.minutes} 分钟</span>
                          <p className="text-base text-muted-foreground">
                            {new Date(ex.created_at).toLocaleTimeString('zh-CN', {hour: '2-digit', minute: '2-digit'})}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xl font-bold text-destructive">-{ex.points_spent} 分</span>
                        <button
                          type="button"
                          className="flex items-center justify-center leading-none px-3 py-2 rounded-xl text-base bg-destructive/10 text-destructive"
                          onClick={() => handleRevokeGameExchange(ex)}
                          disabled={revokingId === ex.id}
                        >
                          {revokingId === ex.id
                            ? <div className="i-mdi-loading text-base animate-spin" />
                            : '撤销'}
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}

          </div>
        )}

        {/* ===== 成就徽章 ===== */}
        {activeTab === 'achievements' && (
          <div>
            <p className="text-xl text-muted-foreground mb-4">
              已解锁 {childAchievements.length}/{allAchievements.length} 个成就
            </p>
            <div className="flex flex-wrap gap-3">
              {allAchievements.map((a) => {
                const unlocked = unlockedIds.has(a.id)
                const unlockedInfo = childAchievements.find((ca) => ca.achievement_id === a.id)
                return (
                  <div
                    key={a.id}
                    className={`flex-1 min-w-40 rounded-2xl p-4 shadow-card border ${unlocked ? 'border-transparent' : 'border-border bg-muted/50'}`}
                    style={unlocked ? {background: `${a.color}15`, borderColor: `${a.color}30`} : {}}
                  >
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 ${unlocked ? '' : 'bg-muted'}`}
                      style={unlocked ? {background: a.color} : {}}
                    >
                      <div className={`i-mdi-${a.icon} text-3xl ${unlocked ? 'text-white' : 'text-muted-foreground'}`} />
                    </div>
                    <p className={`text-xl font-bold mb-1 ${unlocked ? 'text-foreground' : 'text-muted-foreground'}`}>
                      {unlocked ? a.name : '???'}
                    </p>
                    <p className="text-base text-muted-foreground">
                      {unlocked ? a.description : '继续努力，达成条件可解锁'}
                    </p>
                    {unlocked && unlockedInfo && (
                      <div className="flex items-center gap-1 mt-2">
                        <div className="i-mdi-check-circle text-xl" style={{color: a.color}} />
                        <span className="text-base" style={{color: a.color}}>
                          {new Date(unlockedInfo.unlocked_at).toLocaleDateString('zh-CN')}解锁
                        </span>
                      </div>
                    )}
                    {!unlocked && (
                      <p className="text-base text-muted-foreground mt-2">
                        {a.condition_type === 'streak_days' && `连续打卡${a.condition_value}天`}
                        {a.condition_type === 'weekly_score' && `单周积分达${a.condition_value}分`}
                        {a.condition_type === 'total_points' && `累计积分达${a.condition_value}分`}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ===== 积分商城 ===== */}
        {activeTab === 'rewards' && (
          <div>
            {rewards.length === 0 ? (
              <div className="flex flex-col items-center py-12">
                <div className="i-mdi-gift-outline text-6xl text-muted-foreground mb-4" />
                <p className="text-xl text-muted-foreground mb-3">还没有设置奖励</p>
                <button
                  type="button"
                  className="bg-gradient-primary px-6 py-3 rounded-xl text-xl font-medium text-white flex items-center justify-center leading-none"
                  onClick={() => Taro.navigateTo({url: '/pages/reward-manage/index'})}
                >
                  去设置奖励
                </button>
              </div>
            ) : (
              <div>
                {rewards.map((reward) => {
                  const canExchange = activeChild.total_points >= reward.points_cost
                  const isExchanging = exchanging === reward.id
                  return (
                    <div key={reward.id} className="bg-card rounded-2xl p-4 mb-3 shadow-card">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-primary flex items-center justify-center flex-shrink-0">
                          <div className="i-mdi-gift text-2xl text-white" />
                        </div>
                        <div className="flex-1">
                          <p className="text-xl font-bold text-foreground">{reward.name}</p>
                          {reward.description && (
                            <p className="text-base text-muted-foreground">{reward.description}</p>
                          )}
                          <div className="flex items-center gap-1 mt-1">
                            <div className="i-mdi-star text-xl text-primary" />
                            <span className="text-xl font-bold text-primary">{reward.points_cost} 积分</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          className={`px-4 py-2 rounded-xl text-xl font-medium flex items-center justify-center leading-none ${canExchange ? 'bg-gradient-primary text-white' : 'bg-muted text-muted-foreground'}`}
                          onClick={() => canExchange && !isExchanging && handleExchange(reward)}
                        >
                          {isExchanging ? '兑换中' : '兑换'}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ===== 兑换历史（奖励商城历史） ===== */}
        {activeTab === 'history' && (
          <div>
            {exchanges.length === 0 && gameExchanges.length === 0 ? (
              <div className="flex flex-col items-center py-12">
                <div className="i-mdi-history text-6xl text-muted-foreground mb-4" />
                <p className="text-xl text-muted-foreground">暂无兑换记录</p>
              </div>
            ) : (
              <div>
                {/* 游戏时间兑换历史 */}
                {gameExchanges.length > 0 && (
                  <div className="mb-4">
                    <p className="text-xl font-bold text-foreground mb-3">游戏时间记录</p>
                    {gameExchanges.map((ex) => (
                      <div
                        key={ex.id}
                        className="bg-card rounded-2xl px-4 py-4 mb-3 shadow-card"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-secondary/10 flex items-center justify-center flex-shrink-0">
                            <div className="i-mdi-gamepad-variant text-2xl text-secondary" />
                          </div>
                          <div className="flex-1">
                            <p className="text-xl font-medium text-foreground">+{ex.minutes} 分钟游戏时间</p>
                            <p className="text-base text-muted-foreground">
                              {new Date(ex.created_at).toLocaleString('zh-CN')}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <p className="text-xl font-bold text-destructive">-{ex.points_spent} 分</p>
                              <p className="text-base text-muted-foreground">余 {ex.points_after}</p>
                            </div>
                            <button
                              type="button"
                              className="flex items-center justify-center leading-none px-3 py-2 rounded-xl text-base bg-destructive/10 text-destructive flex-shrink-0"
                              onClick={() => handleRevokeGameExchange(ex)}
                              disabled={revokingId === ex.id}
                            >
                              {revokingId === ex.id
                                ? <div className="i-mdi-loading text-base animate-spin" />
                                : '撤销'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* 奖励商城兑换历史 */}
                {exchanges.length > 0 && (
                  <div>
                    <p className="text-xl font-bold text-foreground mb-3">奖励兑换记录</p>
                    {exchanges.map((ex) => (
                      <div
                        key={ex.id}
                        className="bg-card rounded-2xl px-4 py-4 mb-3 shadow-card"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <div className="i-mdi-gift text-2xl text-primary" />
                          </div>
                          <div className="flex-1">
                            <p className="text-xl font-medium text-foreground">{ex.reward?.name || '奖励'}</p>
                            <p className="text-base text-muted-foreground">
                              {new Date(ex.exchanged_at).toLocaleString('zh-CN')}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-xl font-bold text-destructive">-{ex.points_spent} 分</span>
                            <button
                              type="button"
                              className="flex items-center justify-center leading-none px-3 py-2 rounded-xl text-base bg-destructive/10 text-destructive flex-shrink-0"
                              onClick={() => handleRevokeRewardExchange(ex)}
                              disabled={revokingId === ex.id}
                            >
                              {revokingId === ex.id
                                ? <div className="i-mdi-loading text-base animate-spin" />
                                : '撤销'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  )
}

export default withRouteGuard(ManagePage)
