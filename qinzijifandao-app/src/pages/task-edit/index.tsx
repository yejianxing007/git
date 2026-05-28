import {useState, useMemo, useCallback, useEffect} from 'react'
import Taro, {useLoad, useDidShow} from '@tarojs/taro'
import {initCloud, isCloudConfigured, getCloudEnv} from '@/client/cloud'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {RouteGuard} from '@/components/RouteGuard'
import {getAllUserTasksForUser, createCustomTaskResult, updateTask} from '@/db/api'
import type {Task, ScoringRule} from '@/db/types'
import {PRESET_CATEGORY_HINTS, buildAllCategoryOptions, isPresetCategory} from '@/utils/categories'
import {DUPLICATE_TASK_NAME_MESSAGE, isDuplicateTaskName} from '@/utils/taskNames'

function decodeRouteParam(v?: string): string {
  if (!v) return ''
  try {
    return decodeURIComponent(v)
  } catch {
    return v
  }
}
const TASK_TYPES = [
  {value: 'boolean', label: '完成型（是/否）'},
  {value: 'numeric', label: '数值型（分钟/杯等）'},
  {value: 'countable', label: '计次型（+/-每次）'},
]

type TaskEditPageProps = {
  pageParams: Record<string, string | undefined>
}

function TaskEditPage({pageParams}: TaskEditPageProps) {
  const {user, markTasksInitialized, refreshUserProfile} = useAuth()
  const {currentChild, children, setCurrentChild} = useChild()

  const params = useMemo(
    () => ({
      taskId: decodeRouteParam(pageParams.taskId),
      childId: decodeRouteParam(pageParams.childId),
      category: decodeRouteParam(pageParams.category),
      newCategory: pageParams.newCategory === '1' || pageParams.newCategory === 'true',
    }),
    [pageParams],
  )

  const activeChildId = currentChild?.id || params.childId || children[0]?.id
  const accentColor = currentChild?.avatar_color || children[0]?.avatar_color || '#6366f1'

  useEffect(() => {
    if (!params.childId || currentChild?.id === params.childId) return
    const found = children.find((c) => c.id === params.childId)
    if (found) setCurrentChild(found)
  }, [params.childId, currentChild?.id, children, setCurrentChild])

  const isEdit = !!params.taskId
  const [userTasks, setUserTasks] = useState<Task[]>([])
  const [existingTask, setExistingTask] = useState<Task | null>(null)

  const [name, setName] = useState('')
  const [taskType, setTaskType] = useState<'boolean' | 'numeric' | 'countable'>('boolean')
  const [category, setCategory] = useState('其他')
  const [isNegative, setIsNegative] = useState(false)
  const [description, setDescription] = useState('')
  const [boolScore, setBoolScore] = useState('2')
  const [numUnit, setNumUnit] = useState('分钟')
  const [numPerUnit, setNumPerUnit] = useState('10')
  const [numScorePerUnit, setNumScorePerUnit] = useState('1')
  const [numMaxScore, setNumMaxScore] = useState('5')
  const [countScorePerCount, setCountScorePerCount] = useState('1')
  const [saving, setSaving] = useState(false)
  // 自定义分类
  const [customCategories, setCustomCategories] = useState<string[]>([])
  const [showCustomInput, setShowCustomInput] = useState(false)
  const [customInput, setCustomInput] = useState('')
  const customInputRef = undefined // weapp 无 DOM focus，仅占位

  const allCategories = useMemo(
    () => buildAllCategoryOptions(userTasks, customCategories),
    [userTasks, customCategories],
  )

  const handleAddCustomCategory = () => {
    const trimmed = customInput.trim()
    if (!trimmed) {
      setShowCustomInput(false)
      return
    }
    if (!customCategories.includes(trimmed) && !isPresetCategory(trimmed)) {
      setCustomCategories((prev) => [...prev, trimmed])
    }
    setCategory(trimmed)
    setCustomInput('')
    setShowCustomInput(false)
  }

  // 将某条 ScoringRule 应用到表单状态
  const applyRule = (rule: ScoringRule) => {
    if (rule.type === 'boolean') {
      setTaskType('boolean')
      setBoolScore(String(rule.true_score))
    } else if (rule.type === 'numeric') {
      setTaskType('numeric')
      setNumUnit(rule.unit)
      setNumPerUnit(String(rule.per_unit))
      setNumScorePerUnit(String(rule.score_per_unit))
      setNumMaxScore(String(rule.max_score))
    } else if (rule.type === 'countable') {
      setTaskType('countable')
      setCountScorePerCount(String(Math.abs(rule.score_per_count)))
    }
  }

  const loadContext = useCallback(async () => {
    if (!user) return
    const tasks = await getAllUserTasksForUser(user.id)
    setUserTasks(tasks)
    const customFromTasks = [...new Set(tasks.map((t) => t.category))].filter((c) => !isPresetCategory(c))
    setCustomCategories((prev) => [...new Set([...prev, ...customFromTasks])])

    if (isEdit) {
      const task = tasks.find((t) => t.id === params.taskId)
      if (task) {
        setExistingTask(task)
        setName(task.name)
        setCategory(task.category)
        setIsNegative(task.is_negative)
        setDescription(task.description || '')
        applyRule(task.scoring_rule)
      }
      return
    }

    if (params.category && buildAllCategoryOptions(tasks).includes(params.category)) {
      setCategory(params.category)
      if (params.category === '负面行为') setIsNegative(true)
    }
    if (params.newCategory) {
      setShowCustomInput(true)
    }
  }, [isEdit, user, params.taskId, params.category, params.newCategory])

  useEffect(() => {
    loadContext()
  }, [loadContext])

  // 重置分值到默认
  const handleResetToDefault = () => {
    if (!existingTask?.default_scoring_rule) return
    Taro.showModal({
      title: '重置分值',
      content: '将计分规则恢复为系统默认值，确认继续？',
      confirmText: '重置',
      success: (res) => {
        if (res.confirm && existingTask.default_scoring_rule) {
          applyRule(existingTask.default_scoring_rule)
          Taro.showToast({title: '已恢复默认分值', icon: 'none'})
        }
      },
    })
  }

  const buildRule = (): ScoringRule | null => {
    if (taskType === 'boolean') {
      const s = parseInt(boolScore)
      if (isNaN(s) || s < 0) return null
      return {type: 'boolean', true_score: s}
    }
    if (taskType === 'numeric') {
      const pu = parseInt(numPerUnit)
      const spu = parseInt(numScorePerUnit)
      const ms = parseInt(numMaxScore)
      if (isNaN(pu) || isNaN(spu) || isNaN(ms) || pu < 1 || spu < 1 || ms < 1) return null
      return {type: 'numeric', unit: numUnit || '次', per_unit: pu, score_per_unit: spu, max_score: ms}
    }
    if (taskType === 'countable') {
      const spc = parseInt(countScorePerCount)
      if (isNaN(spc) || spc === 0) return null
      return {type: 'countable', score_per_count: isNegative ? -Math.abs(spc) : Math.abs(spc), max_score: null}
    }
    return null
  }

  const resolveCategoryForSave = (): string | null => {
    if (showCustomInput && customInput.trim()) {
      const trimmed = customInput.trim()
      if (!customCategories.includes(trimmed) && !isPresetCategory(trimmed)) {
        setCustomCategories((prev) => [...prev, trimmed])
      }
      setCategory(trimmed)
      setShowCustomInput(false)
      setCustomInput('')
      return trimmed
    }
    if (!category.trim()) return null
    return category.trim()
  }

  const handleSave = async () => {
    if (!name.trim()) {
      Taro.showToast({title: '请输入任务名称', icon: 'none'})
      return
    }
    const finalCategory = resolveCategoryForSave()
    if (!finalCategory) {
      Taro.showToast({title: '请选择或输入维度大类', icon: 'none'})
      return
    }
    const rule = buildRule()
    if (!rule) {
      Taro.showToast({title: '请检查计分规则设置', icon: 'none'})
      return
    }

    if (isDuplicateTaskName(userTasks, name.trim(), isEdit ? existingTask?.id : undefined)) {
      Taro.showToast({title: DUPLICATE_TASK_NAME_MESSAGE, icon: 'none'})
      return
    }

    if (!user?.id) {
      Taro.showModal({
        title: '无法保存',
        content: '未获取到登录信息，请完全关闭小程序后重新打开',
        showCancel: false,
      })
      return
    }

    initCloud()
    if (!isCloudConfigured()) {
      Taro.showModal({
        title: '无法保存',
        content: '云环境未配置，请检查 .env 中 TARO_APP_CLOUD_ENV 后重新编译',
        showCancel: false,
      })
      return
    }

    setSaving(true)
    try {
      if (isEdit && existingTask) {
        const result = await updateTask(existingTask.id, {
          name: name.trim(),
          category: finalCategory,
          scoring_rule: rule,
          description: description.trim() || null,
        })
        if (!result.ok) {
          const msg = result.message || '保存失败'
          const envHint = `当前云环境：${getCloudEnv()}`
          Taro.showModal({
            title: '无法保存指标',
            content: `${msg}\n\n${envHint}`,
            showCancel: false,
          })
          return
        }
        markTasksInitialized()
        void refreshUserProfile()
        Taro.showToast({title: '保存成功', icon: 'success'})
      } else {
        const result = await createCustomTaskResult(
          user.id,
          activeChildId || '',
          name.trim(),
          taskType,
          finalCategory,
          isNegative,
          rule,
          description.trim() || null,
        )
        if (!result.ok) {
          const msg = result.message || '创建失败'
          const envHint = `当前云环境：${getCloudEnv()}`
          Taro.showModal({
            title: '无法保存指标',
            content: `${msg}\n\n${envHint}`,
            showCancel: false,
          })
          return
        }
        markTasksInitialized()
        void refreshUserProfile()
        Taro.showToast({title: '任务已创建', icon: 'success'})
      }
      setTimeout(() => Taro.navigateBack(), 500)
    } catch (err) {
      console.error('[task-edit] handleSave error:', err)
      const msg = err instanceof Error ? err.message : String(err)
      Taro.showModal({title: '保存异常', content: msg || '未知错误', showCancel: false})
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-subtle">
      <div className="bg-gradient-hero px-5 py-5">
        <p className="text-2xl font-bold text-foreground">{isEdit ? '编辑指标' : '自定义维度'}</p>
        <p className="text-base text-foreground/60 mt-1">
          {isEdit
            ? '可修改名称、所属大类、计分规则与说明'
            : '选择已有大类或新建大类，并添加该大类下的打卡指标'}
        </p>
      </div>

      <div className="px-4 mt-4">
        {/* 任务名称 */}
        <div className="bg-card rounded-2xl px-5 py-5 shadow-card mb-4">
          <p className="text-xl font-bold text-foreground mb-3">指标名称</p>
          <div className="border-2 border-input rounded-xl px-4 py-3 bg-background">
            <input
              className="w-full text-xl text-foreground bg-transparent outline-none"
              placeholder="输入任务名称"
              value={name}
              onInput={(e) => {
                const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}
                setName(ev.detail?.value ?? ev.target?.value ?? '')
              }}
              maxLength={20}
            />
          </div>
        </div>

        {/* 维度大类（预设 + 用户自建） */}
        <div className="bg-card rounded-2xl px-5 py-5 shadow-card mb-4">
          <p className="text-xl font-bold text-foreground mb-1">维度大类</p>
          <p className="text-base text-muted-foreground mb-3">
            可从程序预设大类中选择，或点击「新建大类」自定义
          </p>
          <div className="flex flex-wrap gap-2">
            {allCategories.map((cat) => {
              const isSpecial = cat === '特殊加分'
              const isSelected = category === cat
              return (
                <button
                  key={cat}
                  type="button"
                  className={`px-4 py-2 rounded-xl text-xl flex items-center gap-1 justify-center leading-none ${
                    isSelected
                      ? isSpecial ? 'bg-amber-400 text-white' : 'bg-primary text-white'
                      : isSpecial ? 'bg-amber-50 text-amber-600' : 'bg-muted text-muted-foreground'
                  }`}
                  onClick={() => {
                    setCategory(cat)
                    if (cat === '负面行为') setIsNegative(true)
                    else setIsNegative(false)
                  }}
                >
                  {isSpecial && <div className="i-mdi-star text-xl" />}
                  {cat}
                </button>
              )
            })}
            {/* 自定义分类按钮 */}
            {!showCustomInput && (
              <button
                type="button"
                className="px-4 py-2 rounded-xl text-xl flex items-center gap-1 justify-center leading-none border-2 border-dashed border-primary/40 text-primary/70"
                onClick={() => setShowCustomInput(true)}
              >
                <div className="i-mdi-plus text-xl" />
                <span>新建大类</span>
              </button>
            )}
          </div>
          {/* 自定义分类输入框 */}
          {showCustomInput && (
            <div className="mt-3 flex items-center gap-2">
              <div className="flex-1 border-2 border-primary rounded-xl px-4 py-2 bg-background">
                <input
                  className="w-full text-xl text-foreground bg-transparent outline-none"
                  placeholder="输入自定义大类名称"
                  value={customInput}
                  maxLength={10}
                  onInput={(e) => {
                    const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}
                    setCustomInput(ev.detail?.value ?? ev.target?.value ?? '')
                  }}
                />
              </div>
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-primary text-white text-xl flex items-center justify-center leading-none"
                onClick={handleAddCustomCategory}
              >
                确认
              </button>
              <button
                type="button"
                className="px-4 py-2 rounded-xl bg-muted text-muted-foreground text-xl flex items-center justify-center leading-none"
                onClick={() => { setShowCustomInput(false); setCustomInput('') }}
              >
                取消
              </button>
            </div>
          )}
          {PRESET_CATEGORY_HINTS[category] && category !== '特殊加分' && (
            <div className="mt-3 flex items-start gap-2 bg-muted/80 rounded-xl px-4 py-3">
              <div className="i-mdi-information-outline text-xl text-primary flex-shrink-0 mt-0.5" />
              <p className="text-base text-muted-foreground">{PRESET_CATEGORY_HINTS[category]}</p>
            </div>
          )}
          {/* 特殊加分说明 */}
          {category === '特殊加分' && (
            <div className="mt-3 flex items-start gap-2 bg-amber-50 rounded-xl px-4 py-3">
              <div className="i-mdi-information-outline text-xl text-amber-500 flex-shrink-0 mt-0.5" />
              <p className="text-base text-amber-700">特殊加分维度适用于临时奖励行为，在打卡页面独立展示，便于记录偶发性的优秀表现。</p>
            </div>
          )}
        </div>

        {/* 任务类型（新增和编辑均可选择） */}
        <div className="bg-card rounded-2xl px-5 py-5 shadow-card mb-4">
          <p className="text-xl font-bold text-foreground mb-3">任务类型</p>
          <div className="flex flex-col gap-2">
            {TASK_TYPES.map((tt) => {
              const isSelected = taskType === tt.value
              return (
                <button
                  key={tt.value}
                  type="button"
                  className={`px-4 py-3.5 rounded-xl text-lg text-left flex items-center gap-3 border-2 leading-none ${
                    isSelected ? 'font-bold shadow-md' : 'font-medium'
                  }`}
                  style={
                    isSelected
                      ? {background: accentColor, borderColor: accentColor, color: '#FFFFFF'}
                      : {background: '#F3F4F6', borderColor: '#D1D5DB', color: '#4B5563'}
                  }
                  onClick={() => setTaskType(tt.value as typeof taskType)}
                >
                  <div
                    className="w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0"
                    style={{
                      borderColor: isSelected ? '#FFFFFF' : '#9CA3AF',
                      background: isSelected ? 'rgba(255,255,255,0.2)' : '#FFFFFF',
                    }}
                  >
                    {isSelected ? <div className="w-2.5 h-2.5 rounded-full bg-white" /> : null}
                  </div>
                  <span>{tt.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* 计分规则 */}
        <div className="bg-card rounded-2xl px-5 py-5 shadow-card mb-4">
          <div className="flex items-center justify-between mb-4">
            <p className="text-xl font-bold text-foreground">计分规则</p>
            {isEdit && existingTask?.default_scoring_rule && (
              <button
                type="button"
                className="flex items-center gap-1 px-3 py-2 rounded-xl bg-muted text-xl text-muted-foreground leading-none"
                onClick={handleResetToDefault}
              >
                <div className="i-mdi-restore text-xl" />
                <span>重置默认</span>
              </button>
            )}
          </div>

          {taskType === 'boolean' && (
            <div className="flex items-center gap-3">
              <span className="text-xl text-muted-foreground">{isNegative ? '每次扣' : '完成得'}</span>
              <div className="border-2 border-input rounded-xl px-4 py-3 bg-white min-h-[52px] flex items-center shadow-sm w-28">
                <input
                  className="w-full text-xl text-foreground bg-transparent outline-none placeholder:text-muted-foreground"
                  placeholder="分数"
                  value={boolScore}
                  type="number"
                  onInput={(e) => {
                    const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}
                    setBoolScore(ev.detail?.value ?? ev.target?.value ?? '')
                  }}
                />
              </div>
              <span className="text-xl text-muted-foreground">分</span>
            </div>
          )}

          {taskType === 'numeric' && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-xl text-muted-foreground">单位</span>
                <div className="border-2 border-input rounded-xl px-4 py-3 bg-white min-h-[52px] flex items-center shadow-sm w-28">
                  <input className="w-full text-xl text-foreground bg-transparent outline-none placeholder:text-muted-foreground" placeholder="如：分钟" value={numUnit}
                    onInput={(e) => { const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}; setNumUnit(ev.detail?.value ?? ev.target?.value ?? '') }} maxLength={6} />
                </div>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-xl text-muted-foreground">每</span>
                <div className="border-2 border-input rounded-xl px-4 py-3 bg-white min-h-[52px] flex items-center shadow-sm w-24">
                  <input className="w-full text-xl text-foreground bg-transparent outline-none placeholder:text-muted-foreground" placeholder="数量" value={numPerUnit} type="number"
                    onInput={(e) => { const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}; setNumPerUnit(ev.detail?.value ?? ev.target?.value ?? '') }} />
                </div>
                <span className="text-xl text-muted-foreground">{numUnit}得</span>
                <div className="border-2 border-input rounded-xl px-4 py-3 bg-white min-h-[52px] flex items-center shadow-sm w-24">
                  <input className="w-full text-xl text-foreground bg-transparent outline-none placeholder:text-muted-foreground" placeholder="分数" value={numScorePerUnit} type="number"
                    onInput={(e) => { const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}; setNumScorePerUnit(ev.detail?.value ?? ev.target?.value ?? '') }} />
                </div>
                <span className="text-xl text-muted-foreground">分</span>
              </div>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-xl text-muted-foreground">上限</span>
                <div className="border-2 border-input rounded-xl px-4 py-3 bg-white min-h-[52px] flex items-center shadow-sm w-24">
                  <input className="w-full text-xl text-foreground bg-transparent outline-none placeholder:text-muted-foreground" placeholder="最高分" value={numMaxScore} type="number"
                    onInput={(e) => { const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}; setNumMaxScore(ev.detail?.value ?? ev.target?.value ?? '') }} />
                </div>
                <span className="text-xl text-muted-foreground">分</span>
              </div>
            </div>
          )}

          {taskType === 'countable' && (
            <div className="flex items-center gap-3">
              <span className="text-xl text-muted-foreground">{isNegative ? '每次扣' : '每次得'}</span>
              <div className="border-2 border-input rounded-xl px-4 py-3 bg-white min-h-[52px] flex items-center shadow-sm w-28">
                <input
                  className="w-full text-xl text-foreground bg-transparent outline-none"
                  value={countScorePerCount}
                  type="number"
                  onInput={(e) => {
                    const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}
                    setCountScorePerCount(ev.detail?.value ?? ev.target?.value ?? '')
                  }}
                />
              </div>
              <span className="text-xl text-muted-foreground">分</span>
            </div>
          )}
        </div>

        {/* 得分说明 */}
        <div className="bg-card rounded-2xl px-5 py-5 shadow-card mb-6">
          <p className="text-xl font-bold text-foreground mb-3">得分说明</p>
          <p className="text-base text-muted-foreground mb-3">显示在打卡列表每项任务下方，帮助理解规则</p>
          <div className="border-2 border-input rounded-xl px-4 py-3 bg-background">
            <input
              className="w-full text-xl text-foreground bg-transparent outline-none"
              placeholder="例：完成当日日记 +2分"
              value={description}
              onInput={(e) => {
                const ev = e as unknown as {detail?: {value?: string}; target?: {value?: string}}
                setDescription(ev.detail?.value ?? ev.target?.value ?? '')
              }}
              maxLength={40}
            />
          </div>
        </div>

        {/* 保存 */}
        <div className="mb-8">
          <button
            type="button"
            disabled={saving}
            className={`w-full py-4 rounded-2xl text-2xl font-bold text-primary-foreground flex items-center justify-center leading-none ${saving ? 'bg-primary/50' : 'bg-gradient-primary shadow-elegant'}`}
            onClick={handleSave}
          >
            {saving ? '保存中...' : isEdit ? '保存修改' : '创建任务'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** 页面入口：useLoad 必须写在页面根组件（不能放在 withRouteGuard 子组件内） */
export default function TaskEditPageEntry() {
  const [pageParams, setPageParams] = useState<Record<string, string | undefined>>({})

  useLoad((options) => {
    setPageParams(options || {})
  })

  useDidShow(() => {
    const p = Taro.getCurrentInstance()?.router?.params
    if (p && Object.keys(p).length > 0) {
      setPageParams((prev) => ({...prev, ...p}))
    }
  })

  return (
    <RouteGuard>
      <TaskEditPage pageParams={pageParams} />
    </RouteGuard>
  )
}
