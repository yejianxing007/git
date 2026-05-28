import {useCallback, useEffect, useState} from 'react'
import Taro from '@tarojs/taro'
import {Textarea} from '@tarojs/components'
import {
  getGameTimeExchangeSettings,
  saveGameTimeExchangeSettings,
} from '@/db/api'
import type {GameTimeExchangeSettings} from '@/db/types'
import {DEFAULT_GAME_TIME_EXCHANGE_SETTINGS} from '@/utils/gameTimeExchangeSettings'

type Props = {
  userId: string
}

const RULE_PLACEHOLDER = `例如：
1 积分 = 1 分钟游戏时间
周一至周日：积分足够即可兑换，无打卡满分限制`

export function GameTimeExchangeRulesEditor({userId}: Props) {
  const [ruleText, setRuleText] = useState(DEFAULT_GAME_TIME_EXCHANGE_SETTINGS.rule_text)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const s = await getGameTimeExchangeSettings(userId)
      setRuleText(s.rule_text)
      setDirty(false)
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    load()
  }, [load])

  const handleSave = async () => {
    const settings: GameTimeExchangeSettings = {rule_text: ruleText.trim()}
    setSaving(true)
    try {
      const res = await saveGameTimeExchangeSettings(userId, settings)
      if (res.ok) {
        setDirty(false)
        Taro.showToast({title: '兑换规则已保存', icon: 'success'})
        await load()
      } else {
        Taro.showToast({title: res.message ?? '保存失败', icon: 'none'})
      }
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="bg-card rounded-2xl p-5 shadow-card mb-4">
        <p className="text-xl text-muted-foreground">加载兑换规则…</p>
      </div>
    )
  }

  return (
    <div className="bg-card rounded-2xl p-5 shadow-card mb-4">
      <div className="flex items-center gap-2 mb-2">
        <div className="i-mdi-gamepad-variant text-2xl text-primary" />
        <p className="text-xl font-bold text-foreground">游戏时间兑换规则</p>
      </div>
      <p className="text-base text-muted-foreground mb-4">
        填写兑换说明，将显示在「成就与奖励」游戏时间页（换行会分成多条展示），与兑换计算无关
      </p>

      <div className="border-2 border-input rounded-xl bg-background px-4 py-3 mb-4">
        <Textarea
          className="w-full text-xl text-foreground bg-transparent"
          style={{minHeight: '140px', width: '100%'}}
          placeholder={RULE_PLACEHOLDER}
          value={ruleText}
          maxlength={500}
          autoHeight
          onInput={(e) => {
            setRuleText(e.detail.value)
            setDirty(true)
          }}
        />
      </div>

      <button
        type="button"
        disabled={saving || !dirty}
        className={`w-full py-4 rounded-2xl text-xl font-bold flex items-center justify-center leading-none ${dirty && !saving ? 'bg-primary text-white' : 'bg-muted text-muted-foreground'}`}
        onClick={handleSave}
      >
        {saving ? '保存中…' : dirty ? '保存兑换规则' : '已保存'}
      </button>
    </div>
  )
}
