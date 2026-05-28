import {useState, useEffect} from 'react'
import Taro from '@tarojs/taro'
import {Input} from '@tarojs/components'
import {saveDimensionScheme, ensureCloudSessionMinimal} from '@/db/api'
import {setSchemeShareTarget} from '@/utils/dimensionSchemeShare'

export type SaveDimensionSchemePromptProps = {
  open: boolean
  childId: string
  childName: string
  accentColor?: string
  onClose: () => void
  /** 保存成功（已写入方案库） */
  onSaved: () => void
}

export function defaultSchemeTitleForChild(childName: string): string {
  const name = childName.trim() || '孩子'
  return `${name}的打卡维度`
}

export function SaveDimensionSchemePrompt({
  open,
  childId,
  childName,
  accentColor = '#FF8C42',
  onClose,
  onSaved,
}: SaveDimensionSchemePromptProps) {
  const defaultTitle = defaultSchemeTitleForChild(childName)
  const [title, setTitle] = useState(defaultTitle)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) setTitle(defaultSchemeTitleForChild(childName))
  }, [open, childName])

  if (!open) return null

  const handleConfirm = async () => {
    const trimmed = title.trim()
    if (!trimmed) {
      Taro.showToast({title: '请输入方案名称', icon: 'none'})
      return
    }
    if (!childId) {
      Taro.showToast({title: '未选择孩子', icon: 'none'})
      return
    }
    setSaving(true)
    try {
      const session = await ensureCloudSessionMinimal()
      if (!session.ok) {
        Taro.showToast({title: session.message || '云开发未就绪', icon: 'none'})
        return
      }
      const result = await saveDimensionScheme(trimmed, undefined, childId)
      if (!result.ok || !result.scheme) {
        Taro.showToast({title: result.message || '保存失败', icon: 'none'})
        return
      }
      const s = result.scheme
      setSchemeShareTarget({
        title: s.title,
        share_code: s.share_code,
        task_count: s.task_count,
      })
      Taro.showToast({
        title: `已另存为「${trimmed}」`,
        icon: 'success',
      })
      onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 flex items-center justify-center px-6"
      style={{zIndex: 1200, background: 'rgba(0,0,0,0.5)'}}
      onClick={() => {
        if (!saving) onClose()
      }}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-card p-5 shadow-elegant"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-2xl font-bold text-foreground mb-2">另存为维度方案</p>
        <p className="text-base text-muted-foreground leading-relaxed mb-4">
          将「{childName}」当前打卡维度（含全局共用指标）另存为方案，便于以后一键应用或分享给好友。
        </p>
        <p className="text-base font-bold text-foreground mb-2">方案名称</p>
        <Input
          className="w-full bg-background rounded-2xl px-4 py-3 text-lg text-foreground border border-border mb-5"
          placeholder="例如：一年级习惯养成"
          placeholderClass="text-muted-foreground"
          value={title}
          maxlength={40}
          focus={open}
          onInput={(e) => {
            const ev = e as {detail?: {value?: string}}
            setTitle(ev.detail?.value ?? '')
          }}
        />
        <div className="flex gap-3">
          <button
            type="button"
            disabled={saving}
            className="flex-1 py-3.5 rounded-2xl text-lg font-bold bg-muted text-foreground"
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            className="flex-1 py-3.5 rounded-2xl text-lg font-bold text-white"
            style={{background: saving ? `${accentColor}88` : accentColor}}
            onClick={() => void handleConfirm()}
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  )
}
