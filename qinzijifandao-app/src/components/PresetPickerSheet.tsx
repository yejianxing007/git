import {useState, useCallback, useEffect, useMemo} from 'react'
import Taro from '@tarojs/taro'
import {ScrollView} from '@tarojs/components'
import {useAuth} from '@/contexts/AuthContext'
import {getPresetCatalog, getUserOwnedTaskKeys, addPresetsToUser} from '@/db/api'
import type {Task} from '@/db/types'
import {groupTasks, getTaskIcon, getScoreDescription} from '@/utils/taskUtils'
import {userTaskNameKey} from '@/utils/taskNames'

export type PresetPickerSheetProps = {
  open: boolean
  onClose: () => void
  onSaved: () => void
  accentColor?: string
}

export function PresetPickerSheet({open, onClose, onSaved, accentColor = '#6366f1'}: PresetPickerSheetProps) {
  const {user, markTasksInitialized, refreshUserProfile} = useAuth()
  const [presets, setPresets] = useState<Task[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const grouped = useMemo(() => groupTasks(presets), [presets])

  const loadCatalog = useCallback(async () => {
    if (!user || !open) return
    setLoading(true)
    try {
      const catalog = await getPresetCatalog()
      const keys = await getUserOwnedTaskKeys(user.id)
      const available = catalog.filter((p) => !keys.has(userTaskNameKey(p.name)))
      setPresets(available)
      setSelected(new Set(available.map((p) => p.id)))
    } catch (err) {
      console.error('PresetPickerSheet load error:', err)
      Taro.showToast({title: '加载推荐库失败', icon: 'none'})
    } finally {
      setLoading(false)
    }
  }, [user, open])

  useEffect(() => {
    if (open) void loadCatalog()
  }, [open, loadCatalog])

  const toggleTask = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleCategoryAll = (tasks: Task[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const t of tasks) {
        if (on) next.add(t.id)
        else next.delete(t.id)
      }
      return next
    })
  }

  const handleConfirm = async () => {
    if (!user) return
    const ids = Array.from(selected)
    if (!ids.length) {
      Taro.showToast({title: '请至少选择一个指标', icon: 'none'})
      return
    }
    setSaving(true)
    try {
      const result = await addPresetsToUser(user.id, ids)
      if (!result.ok) {
        Taro.showToast({title: result.message || '添加失败', icon: 'none'})
        return
      }
      markTasksInitialized()
      void refreshUserProfile()
      Taro.showToast({title: `已添加 ${result.added ?? ids.length} 项`, icon: 'success'})
      onSaved()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 flex flex-col" style={{zIndex: 1000, background: 'rgba(0,0,0,0.45)'}}>
      <div className="mt-auto flex flex-col rounded-t-3xl bg-gradient-subtle overflow-hidden" style={{maxHeight: '92vh'}}>
        <div className="flex items-center gap-3 px-5 py-4 border-b border-border flex-shrink-0">
          <button type="button" className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center" onClick={onClose}>
            <div className="i-mdi-close text-2xl text-foreground" />
          </button>
          <div className="flex-1">
            <p className="text-2xl font-bold text-foreground">从推荐库添加</p>
            <p className="text-base text-muted-foreground">勾选要加入的常用指标</p>
          </div>
        </div>

        <ScrollView scrollY style={{maxHeight: 'calc(92vh - 140px)'}}>
          <div className="px-4 py-3">
            {loading ? (
              <div className="flex justify-center py-12">
                <div className="i-mdi-loading text-4xl animate-spin" style={{color: accentColor}} />
              </div>
            ) : presets.length === 0 ? (
              <div className="text-center py-12 text-xl text-muted-foreground">推荐库指标已全部添加</div>
            ) : (
              grouped.map(({category, tasks: catTasks}) => {
                const allOn = catTasks.every((t) => selected.has(t.id))
                return (
                  <div key={category} className="mb-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xl font-bold text-foreground">{category}</span>
                      <button
                        type="button"
                        className="text-base px-3 py-1 rounded-lg"
                        style={{color: accentColor, background: `${accentColor}18`}}
                        onClick={() => toggleCategoryAll(catTasks, !allOn)}
                      >
                        {allOn ? '全不选' : '全选'}
                      </button>
                    </div>
                    {catTasks.map((task) => {
                      const checked = selected.has(task.id)
                      return (
                        <div
                          key={task.id}
                          className={`bg-card rounded-2xl px-4 py-3 mb-2 border-2 flex items-center gap-3 ${checked ? '' : 'opacity-70'}`}
                          style={{borderColor: checked ? accentColor : 'transparent'}}
                          onClick={() => toggleTask(task.id)}
                        >
                          <div className={`w-6 h-6 rounded-md border-2 flex items-center justify-center ${checked ? 'text-white' : 'border-muted-foreground'}`} style={checked ? {background: accentColor, borderColor: accentColor} : undefined}>
                            {checked && <div className="i-mdi-check text-base" />}
                          </div>
                          <div className={`${getTaskIcon(task.name)} text-2xl`} style={{color: accentColor}} />
                          <div className="flex-1 min-w-0">
                            <p className="text-lg font-medium text-foreground">{task.name}</p>
                            <p className="text-sm text-muted-foreground truncate">{getScoreDescription(task)}</p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              })
            )}
          </div>
        </ScrollView>

        <div className="px-4 py-3 border-t border-border flex-shrink-0">
          <button
            type="button"
            disabled={saving || loading}
            className="w-full py-4 rounded-2xl text-xl font-bold text-white"
            style={{background: saving ? `${accentColor}88` : accentColor}}
            onClick={handleConfirm}
          >
            {saving ? '添加中...' : `确认添加（${selected.size} 项）`}
          </button>
        </div>
      </div>
    </div>
  )
}
