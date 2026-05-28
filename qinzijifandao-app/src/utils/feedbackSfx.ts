import Taro from '@tarojs/taro'

type SfxType = 'step' | 'tick' | 'success' | 'whoosh'

const SFX_PATH: Record<SfxType, string> = {
  step: '/assets/sfx/step.wav',
  tick: '/assets/sfx/tick.wav',
  success: '/assets/sfx/success.wav',
  whoosh: '/assets/sfx/whoosh.wav',
}

const pool: Partial<Record<SfxType, Taro.InnerAudioContext>> = {}
let muted = false

function getCtx(type: SfxType): Taro.InnerAudioContext | null {
  if (Taro.getEnv() !== 'WEAPP') return null
  try {
    if (!pool[type]) {
      const ctx = Taro.createInnerAudioContext()
      ctx.src = SFX_PATH[type]
      ctx.volume = type === 'success' ? 0.85 : 0.55
      pool[type] = ctx
    }
    return pool[type] ?? null
  } catch {
    return null
  }
}

function vibrate(type: 'light' | 'medium' | 'heavy') {
  if (Taro.getEnv() !== 'WEAPP') return
  try {
    Taro.vibrateShort({type})
  } catch {
    /* ignore */
  }
}

function play(type: SfxType, vibe?: 'light' | 'medium' | 'heavy') {
  if (muted) return
  if (vibe) vibrate(vibe)

  const ctx = getCtx(type)
  if (!ctx) return
  try {
    ctx.stop()
    ctx.seek(0)
    ctx.play()
  } catch {
    /* ignore */
  }
}

/** 步骤切换：上扬提示音 */
export function playStepSfx() {
  play('step', 'medium')
}

/** 勾选/取消指标 */
export function playTickSfx(checked: boolean) {
  play(checked ? 'tick' : 'whoosh', 'light')
}

/** 完成引导 */
export function playSuccessSfx() {
  play('success', 'heavy')
  setTimeout(() => {
    try {
      const ctx = getCtx('tick')
      ctx?.stop()
      ctx?.seek(0)
      ctx?.play()
    } catch {
      /* ignore */
    }
  }, 140)
}

export function setSfxMuted(value: boolean) {
  muted = value
}

export function destroySfxPool() {
  stopGameTimeEndAlarm()
  for (const ctx of Object.values(pool)) {
    try {
      ctx?.destroy()
    } catch {
      /* ignore */
    }
  }
  for (const k of Object.keys(pool)) {
    delete pool[k as SfxType]
  }
}

/** 单次短促「滴」声（游戏时间到提醒） */
export function playAlarmBeep() {
  play('tick', 'heavy')
}

let gameTimeAlarmCycle: ReturnType<typeof setInterval> | null = null
let gameTimeAlarmTimeouts: ReturnType<typeof setTimeout>[] = []

/** 游戏时间结束：循环「滴、滴、滴」直至人工关闭 */
export function startGameTimeEndAlarm() {
  stopGameTimeEndAlarm()
  const triple = () => {
    playAlarmBeep()
    gameTimeAlarmTimeouts.push(setTimeout(() => playAlarmBeep(), 320))
    gameTimeAlarmTimeouts.push(setTimeout(() => playAlarmBeep(), 640))
  }
  triple()
  gameTimeAlarmCycle = setInterval(triple, 2000)
}

export function stopGameTimeEndAlarm() {
  if (gameTimeAlarmCycle) {
    clearInterval(gameTimeAlarmCycle)
    gameTimeAlarmCycle = null
  }
  for (const t of gameTimeAlarmTimeouts) clearTimeout(t)
  gameTimeAlarmTimeouts = []
  try {
    const ctx = getCtx('tick')
    ctx?.stop()
  } catch {
    /* ignore */
  }
}

export function isGameTimeEndAlarmPlaying(): boolean {
  return gameTimeAlarmCycle != null
}
