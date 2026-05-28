import type {GameTimeExchange} from '@/db/types'

export type GameTimeAlarmItem = {
  childId: string
  childName: string
  exchange: GameTimeExchange
}

type Props = {
  items: GameTimeAlarmItem[]
  onDismiss: () => void
}

export function GameTimeAlarmOverlay({items, onDismiss}: Props) {
  if (!items.length) return null

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center px-6"
      style={{background: 'rgba(0,0,0,0.55)'}}
    >
      <div className="bg-card rounded-3xl shadow-elegant w-full max-w-md p-6 animate-pulse">
        <div className="flex flex-col items-center text-center mb-5">
          <div className="w-16 h-16 rounded-full bg-destructive/15 flex items-center justify-center mb-4">
            <div className="i-mdi-bell-ring text-4xl text-destructive" />
          </div>
          <p className="text-3xl font-bold text-destructive mb-2">游戏时间到！</p>
          <p className="text-lg text-muted-foreground">正在响铃提醒，请让孩子结束游戏</p>
        </div>
        <div className="flex flex-col gap-2 mb-6">
          {items.map((item) => (
            <div
              key={item.exchange.id}
              className="flex items-center justify-center gap-2 py-2 rounded-xl bg-muted/60"
            >
              <span className="text-xl font-bold text-foreground">{item.childName}</span>
              <span className="text-lg text-muted-foreground">本次 {item.exchange.minutes} 分钟</span>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="w-full py-4 rounded-2xl text-2xl font-bold bg-destructive text-white flex items-center justify-center leading-none shadow-elegant"
          onClick={onDismiss}
        >
          <div className="i-mdi-bell-off text-2xl mr-2" />
          关闭提醒
        </button>
      </div>
    </div>
  )
}
