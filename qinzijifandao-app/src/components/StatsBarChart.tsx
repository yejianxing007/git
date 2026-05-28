import {memo, useMemo} from 'react'
import {ScrollView, View, Text} from '@tarojs/components'
import Taro from '@tarojs/taro'

export type StatsBarSeries = {
  id: string
  name: string
  color: string
  points: {date: string; value: number}[]
}

type StatsBarChartProps = {
  series: StatsBarSeries[]
  dates: string[]
  /** 图例下方说明，如「本周积分统计」 */
  caption?: string
}

const GRID_COLOR = '#EBEBEB'
const AXIS_COLOR = '#999999'
const BAR_AREA_H = 120
const LABEL_H = 20
const CHART_H = BAR_AREA_H + LABEL_H

/** 横轴日期：月/日（如 5/18），本周与近30天统一 */
export function formatChartDateLabel(date: string): string {
  const d = new Date(date + 'T00:00:00')
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function pickColor(color: string): string {
  if (!color) return '#FF8C42'
  if (color.startsWith('#') || color.startsWith('rgb')) return color
  return '#FF8C42'
}

function GridLines() {
  return (
    <>
      {[0.5, 1].map((ratio) => (
        <View
          key={ratio}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: `${Math.round(ratio * BAR_AREA_H)}px`,
            height: '1px',
            backgroundColor: GRID_COLOR,
          }}
        />
      ))}
    </>
  )
}

/**
 * 统计页分组柱状图（参照参考稿：细柱、顶圆角、柱内白字、浅灰网格、底部图例）
 */
export const StatsBarChart = memo(function StatsBarChart({
  series,
  dates,
  caption,
}: StatsBarChartProps) {
  const layout = useMemo(() => {
    const win = Taro.getWindowInfo?.() ?? Taro.getSystemInfoSync()
    const screenW = win.windowWidth || 375
    const plotPad = 40
    const scrollW = screenW - plotPad
    const n = Math.max(dates.length, 1)
    const multi = series.length > 1
    const groupW = multi ? 38 : 28
    const barW = multi ? 11 : 16
    const gap = multi ? 3 : 0
    const plotInnerW = n * groupW + 8
    const plotW = Math.max(plotInnerW, scrollW)
    const needScroll = plotInnerW > scrollW
    const maxVal = Math.max(
      1,
      ...series.flatMap((s) => s.points.map((p) => p.value)),
      ...dates.map((date) =>
        Math.max(0, ...series.map((s) => s.points.find((p) => p.date === date)?.value ?? 0)),
      ),
    )
    return {scrollW, plotW, groupW, barW, gap, maxVal, needScroll}
  }, [series, dates])

  if (series.length === 0 || dates.length === 0) {
    return (
      <View className="flex items-center justify-center rounded-xl bg-muted/30" style={{height: '140px'}}>
        <Text className="text-lg text-muted-foreground">暂无数据</Text>
      </View>
    )
  }

  const {scrollW, plotW, groupW, barW, gap, maxVal, needScroll} = layout

  const renderBar = (s: StatsBarSeries, date: string, seriesIndex: number) => {
    const barKey = `${date}-${s.id}-${seriesIndex}`
    const val = s.points.find((p) => p.date === date)?.value ?? 0
    const fill = pickColor(s.color)
    if (val <= 0) {
      return (
        <View
          key={barKey}
          style={{
            width: `${barW}px`,
            height: `${BAR_AREA_H}px`,
            marginLeft: gap ? `${gap}px` : 0,
            marginRight: gap ? `${gap}px` : 0,
          }}
        />
      )
    }
    const barPx = Math.max(Math.round((val / maxVal) * BAR_AREA_H), 10)
    const showInnerLabel = barPx >= 14
    return (
      <View
        key={barKey}
        style={{
          width: `${barW}px`,
          height: `${BAR_AREA_H}px`,
          marginLeft: gap ? `${gap}px` : 0,
          marginRight: gap ? `${gap}px` : 0,
          position: 'relative',
        }}
      >
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: `${barPx}px`,
            backgroundColor: fill,
            borderTopLeftRadius: '3px',
            borderTopRightRadius: '3px',
            opacity: 0.88,
          }}
        >
          {showInnerLabel && (
            <Text
              style={{
                fontSize: '9px',
                color: '#FFFFFF',
                fontWeight: 'bold',
                textAlign: 'center',
                lineHeight: '14px',
                display: 'block',
                paddingTop: '2px',
              }}
            >
              {val}
            </Text>
          )}
        </View>
        {!showInnerLabel && (
          <Text
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: `${barPx + 2}px`,
              fontSize: '9px',
              color: fill,
              fontWeight: 'bold',
              textAlign: 'center',
              lineHeight: '12px',
            }}
          >
            {val}
          </Text>
        )}
      </View>
    )
  }

  const renderColumn = (date: string, _i: number, mode: 'scroll' | 'flex') => {
    const wrapClass = mode === 'flex' ? 'flex-1 flex flex-col items-center' : ''
    const wrapStyle =
      mode === 'scroll'
        ? {
            display: 'inline-block' as const,
            width: `${groupW}px`,
            height: `${CHART_H}px`,
            verticalAlign: 'top' as const,
          }
        : {height: `${CHART_H}px`, minWidth: 0}

    return (
      <View key={date} className={wrapClass} style={wrapStyle}>
        <View
          className="flex flex-row items-end justify-center"
          style={{height: `${BAR_AREA_H}px`, width: '100%', position: 'relative', zIndex: 1}}
        >
          {series.map((s, si) => renderBar(s, date, si))}
        </View>
        <Text
          style={{
            fontSize: '10px',
            color: AXIS_COLOR,
            textAlign: 'center',
            lineHeight: `${LABEL_H}px`,
            display: 'block',
            width: '100%',
          }}
        >
          {formatChartDateLabel(date)}
        </Text>
      </View>
    )
  }

  const plotInner = (
    <View
      style={{
        width: needScroll ? `${plotW}px` : '100%',
        height: `${CHART_H}px`,
        position: 'relative',
        whiteSpace: needScroll ? 'nowrap' : 'normal',
      }}
    >
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: `${BAR_AREA_H}px`,
          zIndex: 0,
        }}
      >
        <GridLines />
      </View>
      {needScroll ? (
        <View style={{whiteSpace: 'nowrap', height: `${CHART_H}px`}}>
          {dates.map((date, i) => renderColumn(date, i, 'scroll'))}
        </View>
      ) : (
        <View className="flex flex-row w-full" style={{height: `${CHART_H}px`, position: 'relative', zIndex: 1}}>
          {dates.map((date, i) => renderColumn(date, i, 'flex'))}
        </View>
      )}
    </View>
  )

  return (
    <View style={{width: '100%'}}>
      {needScroll ? (
        <ScrollView scrollX style={{width: `${scrollW}px`, height: `${CHART_H}px`}}>
          {plotInner}
        </ScrollView>
      ) : (
        <View style={{width: '100%', height: `${CHART_H}px`}}>{plotInner}</View>
      )}

      {series.length > 1 && (
        <View className="flex flex-row flex-wrap justify-center mt-3" style={{gap: '16px'}}>
          {series.map((s, si) => (
            <View key={`legend-${s.id}-${si}`} className="flex flex-row items-center" style={{gap: '6px'}}>
              <View
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '2px',
                  backgroundColor: pickColor(s.color),
                  opacity: 0.88,
                }}
              />
              <Text className="text-base text-foreground">{s.name}</Text>
            </View>
          ))}
        </View>
      )}

      {caption ? (
        <Text
          className="text-base text-muted-foreground text-center mt-2"
          style={{display: 'block', lineHeight: '22px'}}
        >
          {caption}
        </Text>
      ) : null}
    </View>
  )
})
