import {useState, useCallback, useEffect, useRef, useMemo, memo} from 'react'
import Taro, {useDidShow, useShareAppMessage, useShareTimeline} from '@tarojs/taro'
import {ChildAvatarImage} from '@/components/ChildAvatarImage'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {localDateStr} from '@/utils/date'
import {withRouteGuard} from '@/components/RouteGuard'
import {OnboardingPreviewEntry} from '@/components/OnboardingPreviewEntry'
import {ONBOARDING_GUIDE_TITLE} from '@/utils/onboarding'
import {HomeStatsGrid, type HomeChildStats} from '@/components/ui/HomeStatsGrid'
import {
  getWeekTotalScore,
  getDailyRecordWithDetails,
  getWeekTotalGameMinutes,
  syncChildrenRealPoints,
  getStreakDays,
  getChildAchievements,
  getTasksForUser,
  isTaskEnabledForCheckin,
} from '@/db/cloudApi'
import type {Child} from '@/db/types'

interface ChildWithWeekScore extends Child {
  weekScore: number
  todayScore: number
  weekGameMinutes: number
}

function formatDateCN() {
  const d = new Date()
  const weekdays = ['日', '一', '二', '三', '四', '五', '六']
  return `${d.getMonth() + 1}月${d.getDate()}日 周${weekdays[d.getDay()]}`
}

const ChildCard = memo(function ChildCard({
  child,
  onPress,
}: {
  child: ChildWithWeekScore
  onPress: () => void
}) {
  const accent = child.avatar_color || '#FF7A00'
  const checkedIn = child.todayScore > 0

  return (
    <div
      className="ds-card mb-3 overflow-hidden active:opacity-95"
      style={{borderLeftWidth: 4, borderLeftColor: accent, borderLeftStyle: 'solid'}}
      onClick={onPress}
    >
      <div className="flex items-center px-4 py-4 gap-3">
        <div
          className="w-16 h-16 rounded-2xl flex-shrink-0 overflow-hidden ring-2 ring-white"
          style={{background: accent}}
        >
          {child.avatar_url ? (
            <ChildAvatarImage
              src={child.avatar_url}
              mode="aspectFill"
              className="w-full"
              style={{height: '64px'}}
              fallback={
                <div className="w-full h-full flex items-center justify-center">
                  <span className="text-2xl font-bold text-white">{child.name[0]}</span>
                </div>
              }
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <span className="text-2xl font-bold text-white">{child.name[0]}</span>
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <p className="text-xl font-bold text-foreground truncate">{child.name}</p>
            <span className={checkedIn ? 'ds-pill ds-pill-done flex-shrink-0' : 'ds-pill ds-pill-pending flex-shrink-0'}>
              {checkedIn ? (
                <>
                  <span className="i-mdi-check-circle text-base" />
                  今日已记
                </>
              ) : (
                <>
                  <span className="i-mdi-circle-outline text-base" />
                  待打卡
                </>
              )}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            今日 <span className="text-2xl font-bold" style={{color: accent}}>{child.todayScore}</span> 分
            <span className="mx-2">·</span>
            本周 {child.weekScore} 分
          </p>
          {child.weekGameMinutes > 0 && (
            <p className="text-sm text-muted-foreground mt-1 flex items-center gap-1">
              <span className="i-mdi-gamepad-variant text-base text-secondary" />
              本周游戏 {child.weekGameMinutes} 分钟
            </p>
          )}
        </div>

        <button
          type="button"
          className="flex-shrink-0 px-3 py-3 rounded-xl text-white text-sm font-bold leading-none"
          style={{background: accent}}
          onClick={(e) => {
            e.stopPropagation()
            onPress()
          }}
        >
          <span className="i-mdi-pencil-check-outline text-xl block mx-auto" />
          打卡
        </button>
      </div>
    </div>
  )
})

function HomePage() {
  useShareAppMessage(() => ({title: '宝贝打卡 - 帮孩子养成自律好习惯'}))
  useShareTimeline(() => ({title: '宝贝打卡 - 帮孩子养成自律好习惯'}))

  const {user} = useAuth()
  const {children, refreshChildren, loading: childLoading} = useChild()
  const [childrenWithScores, setChildrenWithScores] = useState<ChildWithWeekScore[]>([])
  const [childStats, setChildStats] = useState<HomeChildStats[]>([])
  const [loading, setLoading] = useState(false)

  const loadScores = useCallback(async () => {
    const today = localDateStr()
    if (!user || children.length === 0) {
      setChildrenWithScores(
        children.map((c) => ({...c, weekScore: 0, todayScore: 0, weekGameMinutes: 0})),
      )
      setChildStats([])
      return
    }
    setLoading(true)
    try {
      await syncChildrenRealPoints(children.map((c) => c.id))
      const withScores = await Promise.all(
        children.map(async (c) => {
          const taskList = await getTasksForUser(user.id, c.id)
          const enabledIds = taskList.filter((t) => isTaskEnabledForCheckin(t)).map((t) => t.id)
          const [weekScore, dayDetail, weekGameMinutes, streak, achievements] = await Promise.all([
            getWeekTotalScore(c.id),
            getDailyRecordWithDetails(c.id, today, {enabledTaskIds: enabledIds}),
            getWeekTotalGameMinutes(c.id),
            getStreakDays(c.id),
            getChildAchievements(c.id),
          ])
          return {
            ...c,
            weekScore,
            todayScore: dayDetail.daily?.total_score ?? 0,
            weekGameMinutes,
            _streak: streak,
            _badgeCount: achievements.length,
          }
        }),
      )
      setChildStats(
        withScores.map((c) => ({
          id: c.id,
          name: c.name,
          avatarColor: c.avatar_color || '#FF7A00',
          totalPoints: c.total_points || 0,
          streakDays: c._streak,
          badgeCount: c._badgeCount,
          weekTotalScore: c.weekScore,
        })),
      )
      const cleaned = withScores.map(({_streak, _badgeCount, ...c}) => c as ChildWithWeekScore)
      cleaned.sort((a, b) => {
        const aDone = a.todayScore > 0 ? 1 : 0
        const bDone = b.todayScore > 0 ? 1 : 0
        if (aDone !== bDone) return aDone - bDone
        return b.todayScore - a.todayScore
      })
      setChildrenWithScores(cleaned)
    } catch (err) {
      console.error('Failed to load scores:', err)
      Taro.showToast({title: '加载失败，请重试', icon: 'none'})
    } finally {
      setLoading(false)
    }
  }, [user, children])

  useEffect(() => {
    loadScores()
  }, [loadScores])

  const didShowMounted = useRef(false)
  useDidShow(() => {
    if (didShowMounted.current) {
      refreshChildren()
      loadScores()
    } else {
      didShowMounted.current = true
    }
  })

  const handleChildPress = useCallback((child: Child) => {
    Taro.navigateTo({
      url: `/pages/checkin/index?childId=${encodeURIComponent(child.id)}&mode=checkin`,
    })
  }, [])

  const isLoading = loading || childLoading

  const pendingCount = useMemo(
    () => childrenWithScores.filter((c) => c.todayScore <= 0).length,
    [childrenWithScores],
  )

  return (
    <div className="ds-page">
      <div className="ds-hero px-5 pt-5 pb-8">
        <p className="text-sm text-muted-foreground mb-1">{formatDateCN()}</p>
        <h1 className="text-3xl font-bold text-foreground mb-1">今日好习惯</h1>
        <p className="text-base text-muted-foreground">
          {pendingCount > 0 ? `${pendingCount} 位孩子待打卡 · 点下方卡片开始` : '点孩子卡片开始今日打卡'}
        </p>

        <HomeStatsGrid children={childStats} />

        {user && !user.tasks_initialized && (
          <div className="ds-card mt-3 px-4 py-3">
            <p className="text-base font-bold text-foreground">尚未完成维度设置</p>
            <p className="text-sm text-muted-foreground mt-1">
              可在下方「{ONBOARDING_GUIDE_TITLE}」逐步添加，或前往设置 → 打卡维度管理
            </p>
          </div>
        )}
        <OnboardingPreviewEntry variant="banner" />
      </div>

      <div className="px-4 -mt-3 pb-8">
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="i-mdi-loading text-5xl text-primary animate-spin" />
          </div>
        ) : childrenWithScores.length === 0 ? (
          <div className="ds-card px-6 py-10 flex flex-col items-center mt-2">
            <div className="w-20 h-20 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
              <div className="i-mdi-account-child text-5xl text-primary" />
            </div>
            <p className="text-2xl font-bold text-foreground mb-2">还没有添加孩子</p>
            <p className="text-base text-muted-foreground mb-6 text-center">
              先添加孩子，再开始每日行为打卡记录
            </p>
            <button
              type="button"
              className="ds-btn-primary px-8 py-4 text-xl flex items-center justify-center leading-none"
              onClick={() => Taro.navigateTo({url: '/pages/child-setup/index'})}
            >
              <span className="i-mdi-plus text-2xl mr-2" />
              添加第一个孩子
            </button>
          </div>
        ) : (
          <>
            <p className="text-base font-bold text-foreground mb-3 px-1">我的孩子</p>
            {childrenWithScores.map((child) => (
              <ChildCard key={child.id} child={child} onPress={() => handleChildPress(child)} />
            ))}
            <div
              className="rounded-2xl border-2 border-dashed border-primary/25 bg-primary/5 flex items-center justify-center gap-2 py-4 mb-4"
              onClick={() => Taro.navigateTo({url: '/pages/child-setup/index'})}
            >
              <span className="i-mdi-account-plus text-2xl text-primary" />
              <span className="text-base font-medium text-primary">添加孩子</span>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default withRouteGuard(HomePage)
