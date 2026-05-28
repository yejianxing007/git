import {memo} from 'react'
import {ScrollView, View, Text} from '@tarojs/components'

/** 单个孩子在首页四宫格中的指标 */
export type HomeChildStats = {
  id: string
  name: string
  avatarColor: string
  totalPoints: number
  streakDays: number
  badgeCount: number
  weekTotalScore: number
}

const METRICS: {key: keyof Omit<HomeChildStats, 'id' | 'name' | 'avatarColor'>; label: string; color: string}[] = [
  {key: 'totalPoints', label: '累计积分', color: '#FF7A00'},
  {key: 'streakDays', label: '连续打卡', color: '#2EC4B6'},
  {key: 'badgeCount', label: '获得徽章', color: '#D4A017'},
  {key: 'weekTotalScore', label: '本周累计', color: '#8B7FD4'},
]

function formatMetric(key: (typeof METRICS)[number]['key'], value: number): string {
  if (key === 'streakDays' || key === 'badgeCount') return String(value)
  return value.toLocaleString('zh-CN')
}

function MetricGridLayout({children}: {children: HomeChildStats[]}) {
  const child = children[0]
  return (
    <div className="grid grid-cols-2 gap-3 mt-4">
      {METRICS.map(({key, label, color}) => (
        <div
          key={key}
          className="bg-card rounded-2xl border border-border/80 px-3 py-4 flex flex-col shadow-card min-h-[88px]"
        >
          <span className="text-sm text-muted-foreground text-center mb-2 leading-snug">{label}</span>
          <div className="flex-1 flex flex-col items-center justify-center text-center">
            <span className="text-3xl font-bold leading-none" style={{color}}>
              {formatMetric(key, child[key])}
            </span>
            <span className="text-xs text-muted-foreground mt-2 truncate max-w-full">{child.name}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

function ChildStatCard({child, wide}: {child: HomeChildStats; wide?: boolean}) {
  const accent = child.avatarColor || '#FF7A00'
  return (
    <View
      className="bg-card rounded-2xl border border-border/80 shadow-card"
      style={{
        flex: wide ? 1 : undefined,
        width: wide ? undefined : '148px',
        minWidth: wide ? 0 : undefined,
        flexShrink: wide ? undefined : 0,
        padding: wide ? '14px' : '12px',
      }}
    >
      <View className="flex items-center gap-2 mb-3 min-w-0">
        <View
          className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{background: accent}}
        >
          <Text className="text-base font-bold text-white">{child.name[0]}</Text>
        </View>
        <Text className={`font-bold text-foreground truncate flex-1 ${wide ? 'text-lg' : 'text-base'}`}>
          {child.name}
        </Text>
      </View>
      {METRICS.map(({key, label, color}) => (
        <View key={key} className="flex items-center justify-between gap-2 mb-2 last:mb-0">
          <Text className={`text-muted-foreground flex-shrink-0 ${wide ? 'text-sm' : 'text-xs'}`}>{label}</Text>
          <Text className={`font-bold tabular-nums ${wide ? 'text-base' : 'text-sm'}`} style={{color}}>
            {formatMetric(key, child[key])}
            {key === 'streakDays' ? '天' : ''}
          </Text>
        </View>
      ))}
    </View>
  )
}

/** 两个孩子：左右平分宽度，占满一行 */
function TwinCardsLayout({list}: {list: HomeChildStats[]}) {
  return (
    <View className="mt-4 flex flex-row gap-3" style={{width: '100%', alignItems: 'stretch'}}>
      {list.map((c) => (
        <ChildStatCard key={c.id} child={c} wide />
      ))}
    </View>
  )
}

/** 三人及以上：横向滑动 */
function ScrollCardsLayout({list}: {list: HomeChildStats[]}) {
  return (
    <View className="mt-4">
      <View className="flex items-center justify-between mb-2 px-0.5">
        <Text className="text-sm text-muted-foreground">共 {list.length} 位孩子 · 左滑查看更多</Text>
      </View>
      <ScrollView scrollX showScrollbar={false} style={{width: '100%'}}>
        <View className="flex flex-row gap-3" style={{paddingBottom: '4px', paddingRight: '16px'}}>
          {list.map((c) => (
            <ChildStatCard key={c.id} child={c} />
          ))}
        </View>
      </ScrollView>
    </View>
  )
}

export const HomeStatsGrid = memo(function HomeStatsGrid({children: stats}: {children: HomeChildStats[]}) {
  if (stats.length === 0) return null
  if (stats.length === 1) return <MetricGridLayout children={stats} />
  if (stats.length === 2) return <TwinCardsLayout list={stats} />
  return <ScrollCardsLayout list={stats} />
})
