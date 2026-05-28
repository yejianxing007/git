import {useEffect, useMemo, useState} from 'react'
import {ConfettiBurst} from '@/components/ConfettiBurst'
import {playSuccessSfx} from '@/utils/feedbackSfx'
import {NEWBIE_VILLAGE_TITLE} from '@/utils/newbieVillage'

export type VillageSuccessPayload = {
  score: number
  childName: string
}

type Props = {
  open: boolean
  payload: VillageSuccessPayload | null
  onFinish: () => void
}

export function VillageFirstSuccessOverlay({open, payload, onFinish}: Props) {
  const [burst, setBurst] = useState(1)

  const score = Math.max(0, payload?.score ?? 0)
  const childName = payload?.childName?.trim() || '宝贝'
  const gameMinutes = Math.max(score, score > 0 ? score : 1)

  useEffect(() => {
    if (!open || !payload) return
    playSuccessSfx()
    setBurst((n) => n + 1)
    const t2 = setTimeout(() => setBurst((n) => n + 1), 400)
    return () => clearTimeout(t2)
  }, [open, payload?.score, payload?.childName])

  const demoLines = useMemo(
    () => [
      {label: '今日打卡得分', value: score > 0 ? `+${score} 分` : '已记录（演示按 1 分）', highlight: true},
      {label: '兑换规则（演示）', value: '1 积分 = 1 分钟游戏时间'},
      {label: '可兑换游戏时间', value: `${gameMinutes} 分钟`, highlight: true},
    ],
    [score, gameMinutes],
  )

  if (!open || !payload) return null

  return (
    <div
      className="absolute inset-0 z-[10000] flex flex-col bg-gradient-hero"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height: '100%',
      }}
    >
      <ConfettiBurst burstId={burst} intensity="success" />
      <div className="flex-1 px-5 pt-10 pb-4 overflow-y-auto">
        <p className="text-sm font-bold text-white/90 bg-white/20 inline-block px-3 py-1 rounded-full mb-3">
          {NEWBIE_VILLAGE_TITLE} · 毕业啦
        </p>
        <h1 className="text-3xl font-bold text-white mb-1">首次打卡成功！</h1>
        <p className="text-lg text-white/85">{childName} 的好习惯，今天已经记下了</p>

        <div className="mt-8 bg-white rounded-3xl shadow-elegant p-6 border border-white/40">
          <div className="flex items-center justify-center mb-4">
            <div className="w-16 h-16 rounded-full bg-primary/15 flex items-center justify-center">
              <div className="i-mdi-trophy text-4xl text-primary" />
            </div>
          </div>
          <p className="text-center text-xl font-bold text-foreground mb-4">闭环演示</p>
          <div className="space-y-3">
            {demoLines.map((row) => (
              <div
                key={row.label}
                className={`flex justify-between items-center gap-3 py-3 px-4 rounded-2xl ${
                  row.highlight ? 'bg-primary/10 border border-primary/20' : 'bg-muted/40'
                }`}
              >
                <span className="text-base text-muted-foreground flex-shrink-0">{row.label}</span>
                <span
                  className={`text-lg font-bold text-right ${row.highlight ? 'text-primary' : 'text-foreground'}`}
                >
                  {row.value}
                </span>
              </div>
            ))}
          </div>
          <p className="text-sm text-muted-foreground text-center mt-4 leading-relaxed">
            真实兑换在「奖励」页进行；这里用今日得分演示「打卡 → 积分 → 游戏时间」的价值。
          </p>
        </div>

        <div className="mt-6 bg-white/15 rounded-2xl px-4 py-3 border border-white/25">
          <p className="text-base text-white/95 text-center">
            明天继续打卡，积分会累积，周末还能冲榜哦
          </p>
        </div>
      </div>

      <div className="px-5 pb-10 flex-shrink-0" style={{paddingBottom: 'calc(24px + env(safe-area-inset-bottom))'}}>
        <button
          type="button"
          className="w-full py-4 rounded-2xl text-xl font-bold text-primary bg-white shadow-elegant"
          onClick={onFinish}
        >
          进入首页，开始正式使用
        </button>
      </div>
    </div>
  )
}
