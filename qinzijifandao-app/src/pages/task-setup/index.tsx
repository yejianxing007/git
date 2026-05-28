import {useCallback, useEffect, useMemo, useRef, useState} from 'react'
import Taro from '@tarojs/taro'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {withRouteGuard} from '@/components/RouteGuard'
import {ConfettiBurst} from '@/components/ConfettiBurst'
import {destroySfxPool, playStepSfx, playSuccessSfx, playTickSfx} from '@/utils/feedbackSfx'
import {
  getPresetCatalog,
  completeTaskOnboarding,
  addPresetsToUser,
  getUserOwnedTaskKeys,
  getChildren,
} from '@/db/api'
import type {Task} from '@/db/types'
import {getScoreDescription, getTaskIcon, groupTasks} from '@/utils/taskUtils'
import {goToCheckin, navigateToAppPage} from '@/utils/navigation'
import {ONBOARDING_GUIDE_TITLE} from '@/utils/onboarding'

import {PRESET_CATEGORY_HINTS} from '@/utils/categories'
import {buildPageQuery} from '@/utils/pageQuery'

const CATEGORY_HINTS = PRESET_CATEGORY_HINTS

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

const DEFAULT_CHECKED_CATEGORIES = new Set([
  '早晨习惯',
  '学习习惯',
  '收拾养成',
  '健康习惯',
  '品德行为',
  '特殊加分',
])

function FloatingOrbs() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute -top-16 -right-10 w-40 h-40 rounded-full bg-primary/20 blur-2xl animate-setup-float"
      />
      <div
        className="absolute top-1/3 -left-12 w-32 h-32 rounded-full bg-secondary/25 blur-2xl animate-setup-float-delay"
      />
      <div
        className="absolute bottom-24 right-6 w-24 h-24 rounded-full bg-primary/15 blur-xl animate-setup-float"
        style={{animationDelay: '0.8s'}}
      />
    </div>
  )
}

function TaskSetupPage() {
  const {user, refreshUserProfile, markTasksInitialized} = useAuth()
  const {currentChild, children, refreshChildren} = useChild()
  const mode = useMemo(() => {
    const m = Taro.getCurrentInstance().router?.params?.mode || ''
    return decodeURIComponent(m) === 'add' ? 'add' : 'onboarding'
  }, [])

  const [presets, setPresets] = useState<Task[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [slideAnim, setSlideAnim] = useState('animate-setup-slide-in')
  const [celebrate, setCelebrate] = useState(false)
  const [confettiBurst, setConfettiBurst] = useState(0)
  const [confettiMode, setConfettiMode] = useState<'light' | 'medium' | 'success'>('medium')
  const prevStep = useRef(0)

  const grouped = useMemo(() => groupTasks(presets), [presets])
  const categorySteps = useMemo(
    () => grouped.filter((g) => g.tasks.length > 0),
    [grouped],
  )
  const totalSteps = categorySteps.length + 1
  const isIntro = step === 0
  const currentCategory = !isIntro ? categorySteps[step - 1] : null
  const childName = currentChild?.name || children[0]?.name || '孩子'

  useEffect(() => {
    if (mode === 'onboarding' && user && children.length === 0) {
      navigateToAppPage('/pages/child-setup/index?onboarding=1')
    }
  }, [mode, user, children.length])

  useEffect(() => {
    if (mode === 'onboarding') {
      Taro.setNavigationBarTitle({title: ONBOARDING_GUIDE_TITLE})
    }
  }, [mode])

  const loadCatalog = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const catalog = await getPresetCatalog()
      if (mode === 'add') {
        const keys = await getUserOwnedTaskKeys(user.id)
        const available = catalog.filter((p) => !keys.has(p.name.trim().toLowerCase()))
        setPresets(available)
        setSelected(new Set(available.map((p) => p.id)))
      } else {
        setPresets(catalog)
        const initial = new Set<string>()
        for (const g of groupTasks(catalog)) {
          if (DEFAULT_CHECKED_CATEGORIES.has(g.category)) {
            for (const t of g.tasks) initial.add(t.id)
          }
        }
        setSelected(initial)
      }
    } catch (err) {
      console.error('loadCatalog error:', err)
      Taro.showToast({title: '加载预设失败', icon: 'none'})
    } finally {
      setLoading(false)
    }
  }, [user, mode])

  useEffect(() => {
    loadCatalog()
  }, [loadCatalog])

  useEffect(() => {
    setSlideAnim('animate-setup-slide-in')
    const t = setTimeout(() => setSlideAnim(''), 480)
    return () => clearTimeout(t)
  }, [step])

  useEffect(() => {
    if (loading || step === prevStep.current) return
    prevStep.current = step
    playStepSfx()
    setConfettiMode(step === 0 ? 'light' : 'medium')
    setConfettiBurst((n) => n + 1)
  }, [step, loading])

  useEffect(() => () => destroySfxPool(), [])

  const toggleTask = (id: string) => {
    const willCheck = !selected.has(id)
    playTickSfx(willCheck)
    if (willCheck) {
      setConfettiMode('light')
      setConfettiBurst((n) => n + 1)
    }
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleCategoryAll = (tasks: Task[], on: boolean) => {
    if (on) {
      playTickSfx(true)
      setConfettiMode('light')
      setConfettiBurst((n) => n + 1)
    }
    setSelected((prev) => {
      const next = new Set(prev)
      for (const t of tasks) {
        if (on) next.add(t.id)
        else next.delete(t.id)
      }
      return next
    })
  }

  const selectedInCategory = (tasks: Task[]) => tasks.filter((t) => selected.has(t.id)).length

  const handleFinish = async () => {
    if (!user) return
    const ids = Array.from(selected)
    if (!ids.length) {
      Taro.showToast({title: '请至少选择一个指标', icon: 'none'})
      return
    }
    setSaving(true)
    try {
      const result =
        mode === 'add'
          ? await addPresetsToUser(user.id, ids)
          : await completeTaskOnboarding(user.id, ids)
      if (!result.ok) {
        Taro.showToast({title: result.message || '保存失败', icon: 'none'})
        return
      }
      const isOnboardingDone = mode === 'onboarding'
      let checkinChildId: string | undefined
      if (isOnboardingDone) {
        markTasksInitialized()
        playSuccessSfx()
        setConfettiMode('success')
        setConfettiBurst((n) => n + 1)
        setCelebrate(true)
        void refreshUserProfile().catch((e) => console.warn('refreshUserProfile:', e))
        try {
          await refreshChildren()
          const kids = user ? await getChildren(user.id) : []
          checkinChildId = currentChild?.id || kids[0]?.id || children[0]?.id
        } catch (e) {
          console.warn('refresh children:', e)
          checkinChildId = currentChild?.id || children[0]?.id
        }
      }
      Taro.showToast({
        title: mode === 'add' ? `已添加 ${result.added ?? ids.length} 项` : '维度搭建完成',
        icon: 'success',
      })
      setTimeout(() => {
        if (mode === 'add') {
          Taro.navigateBack()
        } else {
          goToCheckin(checkinChildId)
        }
      }, isOnboardingDone ? 700 : 500)
    } catch (err) {
      console.error('[task-setup] handleFinish error:', err)
      const msg = err instanceof Error ? err.message : String(err)
      Taro.showModal({title: '保存异常', content: msg || '未知错误', showCancel: false})
    } finally {
      setSaving(false)
    }
  }

  const goNext = () => {
    if (step < totalSteps - 1) {
      setStep(step + 1)
      return
    }
    handleFinish()
  }

  const goPrev = () => {
    if (step > 0) setStep(step - 1)
  }

  const handleSkipCategory = () => {
    if (currentCategory) toggleCategoryAll(currentCategory.tasks, false)
    goNext()
  }

  const handleCreateCustom = (opts?: {newCategory?: boolean}) => {
    const childId = currentChild?.id || children[0]?.id
    if (!childId) {
      Taro.showToast({title: '请先创建孩子', icon: 'none'})
      return
    }
    const q = buildPageQuery({
      childId,
      category: !opts?.newCategory ? currentCategory?.category : undefined,
      newCategory: opts?.newCategory ? '1' : undefined,
    })
    Taro.navigateTo({url: `/pages/task-edit/index?${q}`})
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-subtle relative overflow-hidden">
        <FloatingOrbs />
        <div className="relative w-20 h-20 animate-setup-orbit rounded-full border-4 border-primary/30 border-t-primary" />
        <p className="relative mt-6 text-xl text-muted-foreground animate-setup-pop">正在加载习惯库...</p>
      </div>
    )
  }

  if (presets.length === 0 && mode === 'add') {
    return (
      <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center px-8 relative overflow-hidden">
        <FloatingOrbs />
        <div className="relative i-mdi-check-circle text-6xl text-secondary mb-4 animate-setup-pop" />
        <p className="relative text-2xl font-bold text-foreground mb-2">推荐指标已全部添加</p>
        <button
          type="button"
          className="relative bg-primary text-white px-8 py-3 rounded-2xl text-xl font-bold shadow-elegant"
          onClick={() => Taro.navigateBack()}
        >
          返回
        </button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-subtle flex flex-col relative overflow-hidden">
      <ConfettiBurst burstId={confettiBurst} intensity={confettiMode} />
      <FloatingOrbs />

      {celebrate && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/25 animate-rating-backdrop">
          <ConfettiBurst burstId={confettiBurst + 999} intensity="success" />
          <div className="bg-card rounded-3xl px-10 py-8 shadow-elegant animate-rating-card-in flex flex-col items-center relative">
            <div className="i-mdi-rocket-launch text-6xl text-primary mb-3 animate-rating-star" />
            <p className="text-2xl font-bold gradient-text animate-confetti-pop">准备就绪</p>
            <p className="text-lg text-muted-foreground mt-2">开始和 {childName} 一起打卡吧</p>
          </div>
        </div>
      )}

      <div className="relative bg-gradient-hero px-5 pt-5 pb-5 safe-top">
        {mode === 'onboarding' && (
          <div className="flex items-center gap-2 mb-3 animate-setup-pop">
            <span className="text-sm font-bold text-primary bg-white/80 px-3 py-1 rounded-full">
              第 2 步
            </span>
            <span className="text-sm text-foreground/70">选择打卡维度</span>
          </div>
        )}
        <p className="text-2xl font-bold text-foreground animate-setup-pop">
          {mode === 'add' ? '从推荐库添加' : `为 ${childName} 选习惯`}
        </p>
        <p className="text-base text-foreground/70 mt-1">
          {isIntro
            ? '按板块勾选指标，打造专属打卡清单'
            : currentCategory?.category}
        </p>
        <div className="flex gap-1.5 mt-4">
          {Array.from({length: totalSteps}).map((_, i) => (
            <div
              key={i}
              className={`h-2 flex-1 rounded-full transition-all duration-500 ${
                i < step ? 'bg-primary scale-100' : i === step ? 'bg-primary animate-setup-progress-glow' : 'bg-black/10 scale-95'
              }`}
            />
          ))}
        </div>
        {mode === 'onboarding' && (
          <div className="mt-3 flex items-center gap-2">
            <div className="i-mdi-checkbox-multiple-marked-circle text-xl text-primary" />
            <span className="text-base text-foreground/80">
              已选 <span className="font-bold text-primary">{selected.size}</span> 项
            </span>
          </div>
        )}
      </div>

      <div className={`flex-1 px-4 py-4 overflow-y-auto relative ${slideAnim}`}>
        {isIntro ? (
          <div className="bg-card/95 backdrop-blur rounded-3xl p-6 shadow-elegant border border-white/60 animate-setup-pop">
            <div className="w-16 h-16 rounded-2xl bg-gradient-primary flex items-center justify-center mb-5 shadow-elegant">
              <div className="i-mdi-view-grid-plus text-4xl text-white" />
            </div>
            <p className="text-xl text-foreground leading-relaxed mb-4">
              接下来按程序预设的 <span className="font-bold gradient-text">维度大类</span> 逐步勾选指标，
              为 <span className="font-bold text-primary">{childName}</span> 搭建专属维度体系。
            </p>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {categorySteps.slice(0, 6).map((g, i) => (
                <div
                  key={g.category}
                  className="bg-muted/80 rounded-xl px-3 py-2 flex items-center gap-2 animate-setup-card-in"
                  style={{animationDelay: `${i * 0.06}s`}}
                >
                  <div className={`${CATEGORY_ICONS[g.category] || 'i-mdi-folder'} text-lg text-primary`} />
                  <span className="text-base text-foreground truncate">{g.category}</span>
                </div>
              ))}
            </div>
            <p className="text-base text-muted-foreground">
              可跳过某大类；也可随时「新建大类」或「在本类下新增」自定义指标
            </p>
          </div>
        ) : currentCategory ? (
          <div>
            <div className="flex items-center gap-3 mb-4 animate-setup-pop">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-card ${
                  currentCategory.category === '负面行为'
                    ? 'bg-destructive/15'
                    : currentCategory.category === '特殊加分'
                      ? 'bg-amber-100'
                      : 'bg-primary/15'
                }`}
              >
                <div
                  className={`${CATEGORY_ICONS[currentCategory.category] || 'i-mdi-folder'} text-3xl ${
                    currentCategory.category === '负面行为'
                      ? 'text-destructive'
                      : currentCategory.category === '特殊加分'
                        ? 'text-amber-500'
                        : 'text-primary'
                  }`}
                />
              </div>
              <div className="flex-1">
                <p className="text-xl font-bold text-foreground">{currentCategory.category}</p>
                <p className="text-base text-muted-foreground">
                  {CATEGORY_HINTS[currentCategory.category]}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between mb-3">
              <span className="text-base text-muted-foreground">
                已选 {selectedInCategory(currentCategory.tasks)} / {currentCategory.tasks.length}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="text-base text-primary px-3 py-1.5 rounded-xl bg-primary/10 active:scale-95 transition-transform"
                  onClick={() => toggleCategoryAll(currentCategory.tasks, true)}
                >
                  全选
                </button>
                <button
                  type="button"
                  className="text-base text-muted-foreground px-3 py-1.5 rounded-xl bg-muted active:scale-95 transition-transform"
                  onClick={() => toggleCategoryAll(currentCategory.tasks, false)}
                >
                  清空
                </button>
              </div>
            </div>

            {currentCategory.tasks.map((task, index) => {
              const checked = selected.has(task.id)
              return (
                <div
                  key={task.id}
                  className={`rounded-2xl px-4 py-4 mb-3 flex items-center gap-3 transition-all duration-300 animate-setup-card-in ${
                    checked
                      ? 'bg-card shadow-elegant border-2 border-primary scale-[1.02]'
                      : 'bg-card/90 shadow-card border-2 border-transparent'
                  }`}
                  style={{animationDelay: `${index * 0.05}s`}}
                  onClick={() => toggleTask(task.id)}
                >
                  <div
                    className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center flex-shrink-0 transition-all duration-300 ${
                      checked ? 'bg-primary border-primary' : 'border-border bg-background'
                    }`}
                  >
                    {checked && <div className="i-mdi-check text-white text-lg animate-setup-check-pop" />}
                  </div>
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      task.is_negative ? 'bg-destructive/10' : 'bg-primary/10'
                    }`}
                  >
                    <div
                      className={`${getTaskIcon(task.name)} text-2xl ${
                        task.is_negative ? 'text-destructive' : 'text-primary'
                      }`}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xl font-medium text-foreground">{task.name}</p>
                    <p className="text-base text-muted-foreground truncate">
                      {getScoreDescription(task)}
                    </p>
                  </div>
                  {checked && (
                    <div className="i-mdi-lightning-bolt text-2xl text-primary animate-setup-check-pop" />
                  )}
                </div>
              )
            })}
          </div>
        ) : null}
      </div>

      <div className="relative px-4 pb-8 pt-3 safe-bottom border-t border-border/50 bg-card/80 backdrop-blur">
        {mode === 'onboarding' && !isIntro && (
          <button
            type="button"
            className="w-full mb-3 py-3 rounded-2xl text-lg text-muted-foreground border border-border bg-background/80 active:scale-[0.98] transition-transform"
            onClick={handleSkipCategory}
          >
            跳过本板块
          </button>
        )}
        <div className="flex gap-2 mb-3">
          <button
            type="button"
            className="flex-1 py-3 rounded-2xl text-base text-primary border-2 border-primary/25 bg-white/90 flex items-center justify-center gap-1 active:scale-[0.98] transition-transform"
            onClick={() => handleCreateCustom({newCategory: true})}
          >
            <div className="i-mdi-folder-plus-outline text-lg" />
            新建大类
          </button>
          <button
            type="button"
            className="flex-1 py-3 rounded-2xl text-base text-primary border-2 border-primary/25 bg-white/90 flex items-center justify-center gap-1 active:scale-[0.98] transition-transform"
            onClick={() => handleCreateCustom()}
          >
            <div className="i-mdi-plus-circle-outline text-lg" />
            {currentCategory && !isIntro ? '本类新增指标' : '自定义指标'}
          </button>
        </div>
        <div className="flex gap-3">
          {step > 0 && (
            <button
              type="button"
              className="flex-1 py-4 rounded-2xl text-xl font-bold bg-muted text-foreground active:scale-[0.98] transition-transform"
              onClick={goPrev}
            >
              上一步
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            className={`flex-1 py-4 rounded-2xl text-xl font-bold text-white shadow-elegant active:scale-[0.98] transition-transform ${
              saving ? 'bg-primary/50' : step >= totalSteps - 1 ? 'animate-setup-shimmer' : 'bg-gradient-primary'
            }`}
            onClick={goNext}
          >
            {saving
              ? '保存中...'
              : step < totalSteps - 1
                ? '下一步'
                : mode === 'add'
                  ? '确认添加'
                  : '完成，开始打卡'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default withRouteGuard(TaskSetupPage)
