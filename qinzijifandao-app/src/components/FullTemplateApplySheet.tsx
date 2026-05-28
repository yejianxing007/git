import {useState, useCallback, useEffect, useMemo} from 'react'
import Taro from '@tarojs/taro'
import {ScrollView} from '@tarojs/components'
import {useAuth} from '@/contexts/AuthContext'
import {getPresetCatalog, getUserOwnedTaskKeys, addPresetsToUser} from '@/db/api'
import {
  FULL_PRESET_TEMPLATE_TITLE,
  FULL_PRESET_TEMPLATE_DESC,
  buildFullTemplatePlan,
  formatTemplateApplyMessage,
} from '@/utils/presetTemplate'
import {getScoreDescription, getTaskIcon} from '@/utils/taskUtils'

export type FullTemplateApplySheetProps = {
  open: boolean
  onClose: () => void
  onSaved: () => void
  accentColor?: string
}

const CATEGORY_ICONS: Record<string, string> = {
  '早晨习惯': 'i-mdi-weather-sunset-up',
  '学习习惯': 'i-mdi-book-education',
  '收拾养成': 'i-mdi-broom',
  '健康习惯': 'i-mdi-run-fast',
  '品德行为': 'i-mdi-heart',
  '负面行为': 'i-mdi-alert-circle-outline',
  '特殊加分': 'i-mdi-star-four-points',
  '其他': 'i-mdi-shape-plus',
}

export function FullTemplateApplySheet({
  open,
  onClose,
  onSaved,
  accentColor = '#FF8C42',
}: FullTemplateApplySheetProps) {
  const {user, markTasksInitialized, refreshUserProfile} = useAuth()
  const [loading, setLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [plan, setPlan] = useState<ReturnType<typeof buildFullTemplatePlan> | null>(null)

  const loadPlan = useCallback(async () => {
    if (!user || !open) return
    setLoading(true)
    try {
      const catalog = await getPresetCatalog()
      const keys = await getUserOwnedTaskKeys(user.id)
      setPlan(buildFullTemplatePlan(catalog, keys))
    } catch (err) {
      console.error('FullTemplateApplySheet load error:', err)
      Taro.showToast({title: '加载模板失败', icon: 'none'})
    } finally {
      setLoading(false)
    }
  }, [user, open])

  useEffect(() => {
    if (open) void loadPlan()
  }, [open, loadPlan])

  const summary = useMemo(() => {
    if (!plan) return ''
    return `${plan.categoryCount} 个大类 · 共 ${plan.totalPresetCount} 项指标`
  }, [plan])

  const handleApply = () => {
    if (!user || !plan) return
    if (plan.missingCount === 0) {
      Taro.showModal({
        title: '无需添加',
        content: formatTemplateApplyMessage(plan),
        showCancel: false,
      })
      return
    }
    Taro.showModal({
      title: '确认套用完整模板？',
      content: formatTemplateApplyMessage(plan),
      confirmText: '一键添加',
      confirmColor: accentColor,
      success: async (res) => {
        if (!res.confirm) return
        setApplying(true)
        try {
          const result = await addPresetsToUser(user.id, plan.missingIds)
          if (!result.ok) {
            Taro.showToast({title: result.message || '添加失败', icon: 'none'})
            return
          }
          markTasksInitialized()
          void refreshUserProfile()
          Taro.showToast({
            title: `已添加 ${result.added ?? plan.missingCount} 项`,
            icon: 'success',
          })
          onSaved()
          onClose()
        } finally {
          setApplying(false)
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
            <p className="text-2xl font-bold text-foreground">{FULL_PRESET_TEMPLATE_TITLE}</p>
            <p className="text-sm text-muted-foreground leading-snug">{FULL_PRESET_TEMPLATE_DESC}</p>
          </div>
        </div>

        {!loading && plan ? (
          <div
            className="mx-4 mt-3 mb-2 px-4 py-3 rounded-2xl flex items-center gap-3 border border-primary/25"
            style={{background: `${accentColor}12`}}
          >
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0"
              style={{background: `${accentColor}22`}}
            >
              <div className="i-mdi-package-variant text-3xl" style={{color: accentColor}} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-lg font-bold text-foreground">{summary}</p>
              <p className="text-sm text-muted-foreground mt-0.5">
                {plan.missingCount > 0
                  ? `还可添加 ${plan.missingCount} 项（已有同名指标会自动跳过）`
                  : '您已拥有模板中的全部指标'}
              </p>
            </div>
          </div>
        ) : null}

        <ScrollView scrollY style={{maxHeight: 'calc(92vh - 200px)'}}>
          <div className="px-4 py-2 pb-4">
            {loading ? (
              <div className="flex justify-center py-16">
                <div className="i-mdi-loading text-4xl animate-spin" style={{color: accentColor}} />
              </div>
            ) : !plan ? (
              <p className="text-center py-12 text-muted-foreground">暂无模板数据</p>
            ) : (
              plan.groups.map((g) => (
                <div key={g.category} className="mb-4">
                  <div className="flex items-center justify-between mb-2 px-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`${CATEGORY_ICONS[g.category] ?? 'i-mdi-folder-outline'} text-2xl`}
                        style={{color: accentColor}}
                      />
                      <div className="min-w-0">
                        <p className="text-lg font-bold text-foreground">{g.category}</p>
                        <p className="text-xs text-muted-foreground truncate">{g.hint}</p>
                      </div>
                    </div>
                    <span
                      className="text-sm font-medium px-2.5 py-1 rounded-full flex-shrink-0 ml-2"
                      style={{
                        color: g.missingCount > 0 ? accentColor : '#888',
                        background: g.missingCount > 0 ? `${accentColor}18` : '#eee',
                      }}
                    >
                      {g.missingCount > 0 ? `+${g.missingCount}` : '已有'}
                    </span>
                  </div>
                  <div className="bg-card rounded-2xl px-3 py-2 border border-border/50">
                    {g.tasks.map((task) => {
                      const willAdd = plan.missingIds.includes(task.id)
                      return (
                        <div
                          key={task.id}
                          className={`flex items-center gap-2 py-2 border-b border-border/40 last:border-0 ${willAdd ? '' : 'opacity-55'}`}
                        >
                          <div className={`${getTaskIcon(task.name)} text-xl`} style={{color: accentColor}} />
                          <div className="flex-1 min-w-0">
                            <p className="text-base text-foreground">{task.name}</p>
                            <p className="text-xs text-muted-foreground truncate">
                              {getScoreDescription(task)}
                            </p>
                          </div>
                          {willAdd ? (
                            <span className="text-xs font-medium" style={{color: accentColor}}>
                              将添加
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">已有</span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </ScrollView>

        <div className="px-4 py-3 border-t border-border flex-shrink-0 safe-area-bottom">
          <button
            type="button"
            disabled={applying || loading || !plan}
            className="w-full py-4 rounded-2xl text-xl font-bold text-white shadow-elegant"
            style={{background: applying || loading ? `${accentColor}88` : accentColor}}
            onClick={handleApply}
          >
            {applying
              ? '正在添加...'
              : plan?.missingCount
                ? `一键套用（添加 ${plan.missingCount} 项）`
                : '一键套用（已全部拥有）'}
          </button>
        </div>
      </div>
    </div>
  )
}
