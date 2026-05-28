import {useState, useCallback, useEffect, useMemo, useRef} from 'react'
import Taro from '@tarojs/taro'
import {Input, ScrollView} from '@tarojs/components'
import {
  setSchemeShareTarget,
  stashPendingSchemeCode,
  buildSchemeSharePath,
} from '@/utils/dimensionSchemeShare'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {
  saveDimensionScheme,
  listDimensionSchemes,
  deleteDimensionScheme,
  applyDimensionScheme,
  ensureCloudSessionMinimal,
} from '@/db/api'
import {SaveAsChildPickerSheet} from '@/components/SaveAsChildPickerSheet'
import {
  prepareSaveAsChildSelection,
  pickSaveAsChildViaActionSheet,
  type SaveAsChildPickOption,
} from '@/utils/dimensionSchemeSaveAs'
import type {DimensionScheme} from '@/db/types'

export type SchemeApplyScope = 'global' | 'child'

export type DimensionSchemeSheetProps = {
  open: boolean
  onClose: () => void
  onSaved: () => void
  accentColor?: string
  initialTab?: 'mine' | 'received' | 'saveAs' | 'save' | 'browse'
  /** 设置页：全局替换所有孩子共用维度；孩子打卡页：仅当前孩子 */
  applyScope?: SchemeApplyScope
  childId?: string
  childName?: string
}

type SchemeSheetTab = 'mine' | 'received' | 'saveAs'

function normalizeInitialTab(
  initialTab: DimensionSchemeSheetProps['initialTab'],
): SchemeSheetTab {
  if (initialTab === 'save' || initialTab === 'saveAs') return 'saveAs'
  if (initialTab === 'received') return 'received'
  return 'mine'
}

function isReceivedScheme(s: DimensionScheme): boolean {
  return Boolean(s.source_share_code && String(s.source_share_code).trim())
}

export function DimensionSchemeSheet({
  open,
  onClose,
  onSaved,
  accentColor = '#FF8C42',
  initialTab = 'mine',
  applyScope = 'global',
  childId = '',
  childName = '',
}: DimensionSchemeSheetProps) {
  const isChildScope = applyScope === 'child' && Boolean(childId)
  const {user, signInWithWechat, markTasksInitialized, refreshUserProfile} = useAuth()
  const {children} = useChild()
  const [tab, setTab] = useState<SchemeSheetTab>(() => normalizeInitialTab(initialTab))
  const [loading, setLoading] = useState(false)
  const [schemes, setSchemes] = useState<DimensionScheme[]>([])
  const [listError, setListError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveAsTitle, setSaveAsTitle] = useState('')
  /** undefined = 尚未选择孩子；null = 无孩子时的全局 */
  const [saveAsChildId, setSaveAsChildId] = useState<string | null | undefined>(undefined)
  const [saveAsChildLabel, setSaveAsChildLabel] = useState('')
  const [saveAsEntering, setSaveAsEntering] = useState(false)
  const [saveAsPickerOptions, setSaveAsPickerOptions] = useState<SaveAsChildPickOption[] | null>(
    null,
  )
  const [applyingId, setApplyingId] = useState<string | null>(null)

  const loadList = useCallback(async () => {
    if (!open) return
    setLoading(true)
    setListError(null)
    try {
      if (!user?.id) {
        const ok = await signInWithWechat()
        if (!ok) {
          setListError('请先完成登录')
          setSchemes([])
          return
        }
      }
      const session = await ensureCloudSessionMinimal()
      if (!session.ok) {
        setListError(session.message || '云开发未就绪')
        setSchemes([])
        return
      }
      const result = await listDimensionSchemes()
      setSchemes(result.schemes)
      if (!result.ok) {
        setListError(result.message || '加载失败')
      } else if (result.message) {
        setListError(result.message)
      }
    } catch (err) {
      console.error('DimensionSchemeSheet load error:', err)
      setListError('加载方案失败')
      setSchemes([])
    } finally {
      setLoading(false)
    }
  }, [open, user?.id, signInWithWechat])

  /** 我的方案库：自己另存为 + 接收后保存进库的全部条目 */
  const mySchemes = schemes
  const receivedSchemes = useMemo(
    () => schemes.filter((s) => isReceivedScheme(s)),
    [schemes],
  )

  const listForTab =
    tab === 'mine' ? mySchemes : tab === 'received' ? receivedSchemes : []

  const resetSaveAsSelection = useCallback(() => {
    setSaveAsChildId(undefined)
    setSaveAsChildLabel('')
    setSaveAsPickerOptions(null)
  }, [])

  const applySaveAsChild = useCallback(
    (childId: string | null, name: string, taskCount: number) => {
      setSaveAsChildId(childId)
      setSaveAsChildLabel(taskCount > 0 ? `${name}（${taskCount} 项）` : name)
      setTab('saveAs')
    },
    [],
  )

  const enterSaveAsTab = useCallback(async () => {
    if (!user) {
      const ok = await signInWithWechat()
      if (!ok) {
        Taro.showToast({title: '请先完成登录', icon: 'none'})
        return
      }
    }
    let userId = user?.id
    if (!userId) {
      Taro.showToast({title: '请先完成登录', icon: 'none'})
      return
    }
    setSaveAsEntering(true)
    try {
      const session = await ensureCloudSessionMinimal()
      if (!session.ok) {
        Taro.showToast({title: session.message || '云开发未就绪', icon: 'none'})
        return
      }
      const result = await prepareSaveAsChildSelection({
        userId,
        children,
        fixedChildId: isChildScope ? childId : undefined,
      })
      if (result.type === 'abort') return
      if (result.type === 'ready') {
        applySaveAsChild(result.childId, result.childName, result.taskCount)
        return
      }
      if (result.useCustomPicker) {
        setSaveAsPickerOptions(result.options)
        return
      }
      const picked = await pickSaveAsChildViaActionSheet(result.options)
      if (!picked) return
      applySaveAsChild(picked.childId, picked.name, picked.taskCount)
    } finally {
      setSaveAsEntering(false)
    }
  }, [
    user,
    user?.id,
    children,
    isChildScope,
    childId,
    signInWithWechat,
    applySaveAsChild,
  ])

  const initialSaveAsTriggered = useRef(false)

  useEffect(() => {
    if (!open) {
      resetSaveAsSelection()
      initialSaveAsTriggered.current = false
      return
    }
    const nextTab = normalizeInitialTab(initialTab)
    setTab(nextTab)
    resetSaveAsSelection()
    void loadList()
  }, [open, initialTab, loadList, resetSaveAsSelection])

  useEffect(() => {
    if (!open || initialSaveAsTriggered.current) return
    const nextTab = normalizeInitialTab(initialTab)
    if (nextTab !== 'saveAs') return
    initialSaveAsTriggered.current = true
    void enterSaveAsTab()
  }, [open, initialTab, enterSaveAsTab])

  const performSaveAs = useCallback(
    async (title: string, saveChildId: string | null) => {
      const result = await saveDimensionScheme(title, undefined, saveChildId)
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
      setSaveAsTitle('')
      resetSaveAsSelection()
      Taro.showToast({
        title: `已保存 ${s.task_count} 项`,
        icon: 'success',
      })
      void loadList()
      setTab('mine')
      onSaved()
    },
    [loadList, onSaved, resetSaveAsSelection],
  )

  const submitSaveAs = async () => {
    if (!user) return
    const title = saveAsTitle.trim()
    if (!title) {
      Taro.showToast({title: '请输入方案名称', icon: 'none'})
      return
    }
    if (saveAsChildId === undefined) {
      Taro.showToast({title: '请先选择要另存为的孩子', icon: 'none'})
      void enterSaveAsTab()
      return
    }
    setSaving(true)
    try {
      const session = await ensureCloudSessionMinimal()
      if (!session.ok) {
        Taro.showToast({title: session.message || '云开发未就绪', icon: 'none'})
        return
      }
      await performSaveAs(title, saveAsChildId)
    } finally {
      setSaving(false)
    }
  }

  const handleSaveAsChildPicked = (pickedChildId: string) => {
    const picked = saveAsPickerOptions?.find((o) => o.childId === pickedChildId)
    setSaveAsPickerOptions(null)
    if (!picked) return
    applySaveAsChild(picked.childId, picked.name, picked.taskCount)
  }

  const handleDelete = (scheme: DimensionScheme) => {
    Taro.showModal({
      title: '删除方案',
      content: `确认删除「${scheme.title}」？已发出的分享卡片将失效`,
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: async (res) => {
        if (!res.confirm) return
        const result = await deleteDimensionScheme(scheme.id)
        if (!result.ok) {
          Taro.showToast({title: result.message || '删除失败', icon: 'none'})
          return
        }
        Taro.showToast({title: '已删除', icon: 'success'})
        void loadList()
      },
    })
  }

  const prepareSchemeShare = (s: DimensionScheme) => {
    setSchemeShareTarget({
      title: s.title,
      share_code: s.share_code,
      task_count: s.task_count,
    })
    stashPendingSchemeCode(s.share_code)
  }

  const openSchemeSharePage = (s: DimensionScheme) => {
    prepareSchemeShare(s)
    Taro.navigateTo({url: buildSchemeSharePath(s.share_code)})
  }

  const handleApply = (s: DimensionScheme) => {
    const applyConfirmContent = isChildScope
      ? `将用「${s.title}」的 ${s.task_count} 项指标替换「${childName || '当前孩子'}」的打卡维度，不影响其他孩子，是否继续？`
      : `将用「${s.title}」的 ${s.task_count} 项指标替换您账号下全部孩子的打卡维度（所有孩子全局共用），旧维度将被清除，是否继续？`
    Taro.showModal({
      title: isChildScope ? '应用方案（仅当前孩子）' : '应用方案（全局）',
      content: applyConfirmContent,
      confirmText: '替换应用',
      confirmColor: accentColor,
      cancelText: '取消',
      success: async (res) => {
        if (!res.confirm) return
        setApplyingId(s.id)
        try {
          if (!user?.id) {
            const ok = await signInWithWechat()
            if (!ok) {
              Taro.showToast({title: '请先完成登录', icon: 'none'})
              return
            }
          }
          const session = await ensureCloudSessionMinimal()
          if (!session.ok) {
            Taro.showToast({title: session.message || '云开发未就绪', icon: 'none'})
            return
          }
          const result = await applyDimensionScheme({schemeId: s.id})
          if (!result.ok) {
            Taro.showToast({title: result.message || '应用失败', icon: 'none'})
            return
          }
          markTasksInitialized()
          void refreshUserProfile()
          onSaved()
          const doneContent = isChildScope
            ? `已为「${childName || '当前孩子'}」清除 ${result.removed ?? 0} 项旧维度，并写入 ${result.added ?? 0} 项新指标。`
            : `已全局清除 ${result.removed ?? 0} 项旧维度，并写入 ${result.added ?? 0} 项新指标（所有孩子共用）。`
          Taro.showModal({
            title: '已替换打卡维度',
            content: doneContent,
            confirmText: '知道了',
            showCancel: false,
          })
        } finally {
          setApplyingId(null)
        }
      },
    })
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 flex flex-col" style={{zIndex: 1000, background: 'rgba(0,0,0,0.45)'}}>
      <div className="mt-auto flex flex-col rounded-t-3xl bg-gradient-subtle overflow-hidden" style={{maxHeight: '92vh'}}>
        <div className="flex items-center gap-3 px-5 py-4 border-b border-border flex-shrink-0">
          <button
            type="button"
            className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center"
            onClick={onClose}
          >
            <div className="i-mdi-close text-2xl text-foreground" />
          </button>
          <div className="flex-1 min-w-0">
            <p className="text-2xl font-bold text-foreground">我的维度方案</p>
            <p className="text-sm text-muted-foreground leading-snug">
              {isChildScope
                ? `仅自己可见；「应用」只作用于「${childName || '当前孩子'}」，不影响其他孩子`
                : '仅自己可见；「应用」将全局替换所有孩子共用的打卡维度'}
            </p>
          </div>
        </div>

        <div className="flex px-3 pt-3 gap-1.5 flex-shrink-0">
          {(
            [
              {id: 'mine' as const, label: `我的方案${mySchemes.length > 0 ? ` (${mySchemes.length})` : ''}`},
              {
                id: 'received' as const,
                label: `接收到的方案${receivedSchemes.length > 0 ? ` (${receivedSchemes.length})` : ''}`,
              },
              {id: 'saveAs' as const, label: '当前方案另存为'},
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              className="flex-1 py-2.5 rounded-xl text-sm font-bold leading-tight px-1"
              style={{
                background: tab === item.id ? accentColor : '#eee',
                color: tab === item.id ? '#fff' : '#666',
              }}
              onClick={() => {
                if (item.id === 'saveAs') {
                  setTab('saveAs')
                  void enterSaveAsTab()
                  return
                }
                resetSaveAsSelection()
                setTab(item.id)
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'saveAs' ? (
          <div className="px-5 py-5 flex-1">
            {saveAsEntering || saveAsChildId === undefined ? (
              <div className="flex flex-col items-center justify-center py-16">
                <div
                  className="i-mdi-loading text-4xl animate-spin mb-4"
                  style={{color: accentColor}}
                />
                <p className="text-base text-muted-foreground">请选择要另存为的孩子…</p>
              </div>
            ) : (
              <>
            <div
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-2xl mb-4 border border-border bg-card"
            >
              <div className="flex-1 min-w-0">
                <p className="text-sm text-muted-foreground">另存为对象</p>
                <p className="text-lg font-bold text-foreground truncate">{saveAsChildLabel}</p>
              </div>
              {!isChildScope && children.length > 1 ? (
                <button
                  type="button"
                  className="text-base font-bold flex-shrink-0 px-3 py-2 rounded-xl"
                  style={{color: accentColor, background: `${accentColor}18`}}
                  onClick={() => void enterSaveAsTab()}
                >
                  更换
                </button>
              ) : null}
            </div>
            <p className="text-base text-muted-foreground leading-relaxed mb-4">
              {isChildScope
                ? `将保存「${childName || '当前孩子'}」当前打卡维度（含全局共用指标）。`
                : '保存所选孩子当前生效的打卡维度。保存后出现在「我的方案」，可应用或分享。'}
            </p>
            <p className="text-base font-bold text-foreground mb-2">方案名称</p>
            <Input
              className="w-full bg-card rounded-2xl px-4 py-3 text-lg text-foreground border border-border mb-4"
              placeholder="例如：一年级习惯养成"
              placeholderClass="text-muted-foreground"
              value={saveAsTitle}
              maxlength={40}
              onInput={(e) => {
                const ev = e as {detail?: {value?: string}}
                setSaveAsTitle(ev.detail?.value ?? '')
              }}
            />
            <button
              type="button"
              disabled={saving}
              className="w-full py-4 rounded-2xl text-xl font-bold text-white shadow-elegant"
              style={{background: saving ? `${accentColor}88` : accentColor}}
              onClick={() => void submitSaveAs()}
            >
              {saving ? '正在保存…' : '保存'}
            </button>
              </>
            )}
          </div>
        ) : (
          <>
            {listError ? (
              <div className="mx-4 mt-3 px-4 py-3 rounded-2xl bg-amber-50 border border-amber-200">
                <p className="text-sm text-amber-900 leading-relaxed">{listError}</p>
              </div>
            ) : null}
            <ScrollView scrollY style={{maxHeight: 'calc(92vh - 220px)'}}>
              <div className="px-4 py-2 pb-4">
                {loading ? (
                  <div className="flex justify-center py-12">
                    <div className="i-mdi-loading text-4xl animate-spin" style={{color: accentColor}} />
                  </div>
                ) : listForTab.length === 0 ? (
                  <div className="text-center py-10 px-2">
                    <p className="text-muted-foreground leading-relaxed mb-4 whitespace-pre-wrap">
                      {tab === 'received'
                        ? '还没有接收到的方案\n好友分享后点「保存到我的方案库」会显示在这里'
                        : '还没有保存的方案\n可点「当前方案另存为」保存当前打卡维度，或接收好友分享后保存'}
                    </p>
                    <button
                      type="button"
                      className="px-6 py-3 rounded-xl text-lg font-bold text-white"
                      style={{background: accentColor}}
                      onClick={() => void loadList()}
                    >
                      刷新列表
                    </button>
                  </div>
                ) : (
                  <SchemeSection
                    schemes={listForTab}
                    accentColor={accentColor}
                    showReceivedHint={tab === 'received'}
                    applyingId={applyingId}
                    onApply={handleApply}
                    onShare={openSchemeSharePage}
                    onDelete={handleDelete}
                  />
                )}
              </div>
            </ScrollView>
          </>
        )}
      </div>
      <SaveAsChildPickerSheet
        open={saveAsPickerOptions !== null}
        options={saveAsPickerOptions ?? []}
        accentColor={accentColor}
        onClose={() => setSaveAsPickerOptions(null)}
        onSelect={handleSaveAsChildPicked}
      />
    </div>
  )
}

function SchemeSection({
  schemes,
  accentColor,
  applyingId,
  showReceivedHint,
  onApply,
  onShare,
  onDelete,
}: {
  schemes: DimensionScheme[]
  accentColor: string
  applyingId: string | null
  showReceivedHint?: boolean
  onApply: (scheme: DimensionScheme) => void
  onShare: (scheme: DimensionScheme) => void
  onDelete: (scheme: DimensionScheme) => void
}) {
  return (
    <div className="mb-2">
      {schemes.map((s) => (
        <div key={s.id} className="bg-card rounded-2xl px-4 py-3 mb-2 border border-border/60">
          <div className="flex items-center gap-3 mb-3">
            <div className="flex-1 min-w-0">
              <p className="text-lg font-bold text-foreground truncate">{s.title}</p>
              <p className="text-sm text-muted-foreground">
                {showReceivedHint || isReceivedScheme(s) ? '来自好友分享 · ' : '我保存的 · '}
                {s.category_count} 大类 · {s.task_count} 项
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={applyingId === s.id}
              className="flex-1 py-2.5 rounded-xl text-base font-bold text-white border-0"
              style={{background: applyingId === s.id ? '#94A3B8' : '#10B981'}}
              onClick={() => onApply(s)}
            >
              {applyingId === s.id ? '应用中…' : '应用'}
            </button>
            <button
              type="button"
              disabled={!!applyingId}
              className="flex-1 py-2.5 rounded-xl text-base font-bold text-white border-0"
              style={{background: accentColor}}
              onClick={() => onShare(s)}
            >
              分享
            </button>
            <button
              type="button"
              disabled={!!applyingId}
              className="px-3 py-2.5 rounded-xl text-base text-destructive border border-destructive/30 flex-shrink-0"
              onClick={() => onDelete(s)}
            >
              删除
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
