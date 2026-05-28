/** 游戏时间兑换规则文案（仅存展示，与兑换计算、周末校验无关联） */

import type {GameTimeExchangeSettings} from '@/db/types'

export type {GameTimeExchangeSettings}

const DEFAULT_LINES = [
  '1 积分 = 1 分钟游戏时间',
  '周一至周日：积分足够即可兑换，无打卡满分限制',
]

export const DEFAULT_GAME_TIME_EXCHANGE_SETTINGS: GameTimeExchangeSettings = {
  rule_text: DEFAULT_LINES.join('\n'),
}

function legacyToText(raw: Record<string, unknown>): string | null {
  if (typeof raw.rule_text === 'string' && raw.rule_text.trim()) {
    return raw.rule_text.trim()
  }
  if (Array.isArray(raw.rule_lines)) {
    const lines = raw.rule_lines
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((x) => x.trim())
    if (lines.length) return lines.join('\n')
  }
  const hasLegacy =
    'points_per_minute' in raw ||
    'weekday_rule_text' in raw ||
    'weekend_rule_text' in raw
  if (!hasLegacy) return null
  const ppm = Number(raw.points_per_minute)
  const rateLine =
    Number.isFinite(ppm) && ppm > 0 && ppm !== 1
      ? `1 积分 = ${ppm} 分钟游戏时间`
      : DEFAULT_LINES[0]
  const weekday =
    typeof raw.weekday_rule_text === 'string' && raw.weekday_rule_text.trim()
      ? raw.weekday_rule_text.trim()
      : DEFAULT_LINES[1]
  const lines = [rateLine, weekday]
  if (typeof raw.weekend_rule_text === 'string' && raw.weekend_rule_text.trim()) {
    lines.push(raw.weekend_rule_text.trim())
  }
  return lines.join('\n')
}

export function normalizeGameTimeExchangeSettings(
  raw: unknown,
): GameTimeExchangeSettings {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const text = legacyToText(d)
  if (!text) {
    return DEFAULT_GAME_TIME_EXCHANGE_SETTINGS
  }
  return {rule_text: text}
}

/** 奖励页按行展示；无换行时整段作为一条 */
export function getGameTimeRuleDisplayLines(settings: GameTimeExchangeSettings): string[] {
  const t = settings.rule_text.trim()
  if (!t) return []
  const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  return lines.length > 0 ? lines : [t]
}
