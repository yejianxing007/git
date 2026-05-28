import {useState, useMemo, useCallback, useEffect} from 'react'
import Taro from '@tarojs/taro'
import {ScrollView} from '@tarojs/components'
import {initCloud, isCloudConfigured, getCloudEnv} from '@/client/cloud'
import {useAuth} from '@/contexts/AuthContext'
import {getAllUserTasksForUser, createCustomTaskResult, updateTask, ensureCloudUserSession} from '@/db/api'
import type {Task, ScoringRule} from '@/db/types'
import {PRESET_CATEGORY_HINTS, buildAllCategoryOptions, isPresetCategory} from '@/utils/categories'
import {DUPLICATE_TASK_NAME_MESSAGE, isDuplicateTaskName} from '@/utils/taskNames'

const TASK_TYPES = [
  {value: 'boolean', label: '完成型（是/否）'},
  {value: 'numeric', label: '数值型（分钟/杯等）'},
  {value: 'countable', label: '计次型（+/-每次）'},
] as const

function readInputValue(e: unknown): string {
  const ev = e as {detail?: {value?: string}; target?: {value?: string}}
  return ev.detail?.value ?? ev.target?.value ?? ''
}

/** 计分规则数字/文字输入：白底描边，空白区域更明显 */
function ScoreInputBox({
  value,
  onInput,
  placeholder,
  type,
  className = '',
}: {
  value: string
  onInput: (e: unknown) => void
  placeholder?: string
  type?: string
  className?: string
}) {
  return (
    <div
      className={`border-2 border-input rounded-xl px-4 py-3 bg-white min-h-[52px] flex items-center box-border shadow-sm ${className}`}
    >
      <input
        className="w-full text-xl text-foreground bg-transparent outline-none placeholder:text-muted-foreground"
        style={{minHeight: '28px'}}
        value={value}
        placeholder={placeholder}
        type={type}
        onInput={onInput}
      />
    </div>
  )
}

export type TaskEditSheetProps = {
  open: boolean
  taskId?: string
  initialCategory?: string
  newCategory?: boolean
  childId: string
  accentColor?: string
  onClose: () => void
  onSaved: () => void
}

export function TaskEditSheet({
  open,
  taskId,
  initialCategory,
  newCategory,
  childId,
  accentColor = '#6366f1',
  onClose,
  onSaved,
}: TaskEditSheetProps) {
  const {user, markTasksInitialized, refreshUserProfile} = useAuth()
  const isEdit = !!taskId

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
  const [customCategories, setCustomCategories] = useState<string[]>([])
  const [showCustomInput, setShowCustomInput] = useState(false)
  const [customInput, setCustomInput] = useState('')

  const allCategories = useMemo(
    () => buildAllCategoryOptions(userTasks, customCategories),
    [userTasks, customCategories],
  )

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

  const resetForm = () => {
    setName('')
    setTaskType('boolean')
    setCategory(initialCategory || '其他')
    setIsNegative(initialCategory === '负面行为')
    setDescription('')
    setBoolScore('2')
    setNumUnit('分钟')
    setNumPerUnit('10')
    setNumScorePerUnit('1')
    setNumMaxScore('5')
    setCountScorePerCount('1')
    setExistingTask(null)
    setShowCustomInput(!!newCategory)
    setCustomInput('')
  }

  const loadContext = useCallback(async () => {
    if (!user || !open) return
    const tasks = await getAllUserTasksForUser(user.id)
    setUserTasks(tasks)
    const customFromTasks = [...new Set(tasks.map((t) => t.category))].filter((c) => !isPresetCategory(c))
    setCustomCategories((prev) => [...new Set([...prev, ...customFromTasks])])

    if (isEdit && taskId) {
      const task = tasks.find((t) => t.id === taskId)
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

    resetForm()
    if (initialCategory && buildAllCategoryOptions(tasks).includes(initialCategory)) {
      setCategory(initialCategory)
      if (initialCategory === '负面行为') setIsNegative(true)
    }
  }, [user, open, isEdit, taskId, initialCategory, newCategory])

  useEffect(() => {
    if (open) void loadContext()
  }, [open, loadContext])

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

  const buildRule = (): ScoringRule | null => {
    if (taskType === 'boolean') {
      const s = parseInt(boolScore, 10)
      if (Number.isNaN(s) || s < 0) return null
      return {type: 'boolean', true_score: s}
    }
    if (taskType === 'numeric') {
      const pu = parseInt(numPerUnit, 10)
      const spu = parseInt(numScorePerUnit, 10)
      const ms = parseInt(numMaxScore, 10)
      if (Number.isNaN(pu) || Number.isNaN(spu) || Number.isNaN(ms) || pu < 1 || spu < 1 || ms < 1) return null
      return {type: 'numeric', unit: numUnit || '次', per_unit: pu, score_per_unit: spu, max_score: ms}
    }
    if (taskType === 'countable') {
      const spc = parseInt(countScorePerCount, 10)
      if (Number.isNaN(spc) || spc === 0) return null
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
      Taro.showModal({title: '无法保存', content: '未获取到登录信息', showCancel: false})
      return
    }
    const session = await ensureCloudUserSession(user.id)
    if (!session.ok) {
      Taro.showModal({
        title: '无法保存',
        content: session.message || '云函数不可用',
        showCancel: false,
      })
      return
    }
    if (session.needsProfileRefresh) {
      await refreshUserProfile()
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
          Taro.showModal({
            title: '无法保存指标',
            content: `${result.message || '保存失败'}\n\n当前云环境：${getCloudEnv()}`,
            showCancel: false,
          })
          return
        }
        Taro.showToast({title: '保存成功', icon: 'success'})
      } else {
        const result = await createCustomTaskResult(
          user.id,
          childId,
          name.trim(),
          taskType,
          finalCategory,
          isNegative,
          rule,
          description.trim() || null,
        )
        if (!result.ok) {
          Taro.showModal({
            title: '无法保存指标',
            content: `${result.message || '创建失败'}\n\n当前云环境：${getCloudEnv()}`,
            showCancel: false,
          })
          return
        }
        markTasksInitialized()
        void refreshUserProfile()
        Taro.showToast({title: '任务已创建', icon: 'success'})
      }
      onSaved()
      onClose()
    } catch (err) {
      console.error('[TaskEditSheet] save error:', err)
      Taro.showModal({
        title: '保存异常',
        content: err instanceof Error ? err.message : String(err),
        showCancel: false,
      })
    } finally {
      setSaving(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 flex flex-col" style={{zIndex: 1000, background: 'rgba(0,0,0,0.45)'}}>
      <div
        className="mt-auto flex flex-col rounded-t-3xl bg-gradient-subtle overflow-hidden"
        style={{maxHeight: '92vh'}}
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-border flex-shrink-0">
          <button
            type="button"
            className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center"
            onClick={onClose}
          >
            <div className="i-mdi-close text-2xl text-foreground" />
          </button>
          <p className="text-2xl font-bold text-foreground flex-1">
            {isEdit ? '编辑指标' : '新增指标'}
          </p>
        </div>

        <ScrollView scrollY style={{maxHeight: 'calc(92vh - 140px)'}}>
          <div className="px-4 py-4 pb-6">
            <div className="bg-card rounded-2xl px-5 py-5 shadow-card mb-4">
              <p className="text-xl font-bold text-foreground mb-3">指标名称</p>
              <div className="border-2 border-input rounded-xl px-4 py-3 bg-background">
                <input
                  className="w-full text-xl text-foreground bg-transparent outline-none"
                  placeholder="输入任务名称"
                  value={name}
                  onInput={(e) => setName(readInputValue(e))}
                  maxLength={20}
                />
              </div>
            </div>

            <div className="bg-card rounded-2xl px-5 py-5 shadow-card mb-4">
              <p className="text-xl font-bold text-foreground mb-3">维度大类</p>
              <div className="flex flex-wrap gap-2">
                {allCategories.map((cat) => {
                  const isSpecial = cat === '特殊加分'
                  const isSelected = category === cat
                  return (
                    <button
                      key={cat}
                      type="button"
                      className={`px-4 py-2 rounded-xl text-lg ${
                        isSelected
                          ? isSpecial
                            ? 'bg-amber-400 text-white'
                            : 'text-white'
                          : isSpecial
                            ? 'bg-amber-50 text-amber-600'
                            : 'bg-muted text-muted-foreground'
                      }`}
                      style={isSelected && !isSpecial ? {background: accentColor} : undefined}
                      onClick={() => {
                        setCategory(cat)
                        setIsNegative(cat === '负面行为')
                      }}
                    >
                      {cat}
                    </button>
                  )
                })}
                {!showCustomInput && (
                  <button
                    type="button"
                    className="px-4 py-2 rounded-xl text-lg border-2 border-dashed border-primary/40 text-primary/70"
                    onClick={() => setShowCustomInput(true)}
                  >
                    + 新建大类
                  </button>
                )}
              </div>
              {showCustomInput && (
                <div className="mt-3 flex items-center gap-2">
                  <div className="flex-1 border-2 border-primary rounded-xl px-4 py-2 bg-background">
                    <input
                      className="w-full text-xl text-foreground bg-transparent outline-none"
                      placeholder="自定义大类名称"
                      value={customInput}
                      maxLength={10}
                      onInput={(e) => setCustomInput(readInputValue(e))}
                    />
                  </div>
                  <button type="button" className="px-3 py-2 rounded-xl text-white text-lg" style={{background: accentColor}} onClick={handleAddCustomCategory}>
                    确认
                  </button>
                  <button type="button" className="px-3 py-2 rounded-xl bg-muted text-lg" onClick={() => { setShowCustomInput(false); setCustomInput('') }}>
                    取消
                  </button>
                </div>
              )}
              {PRESET_CATEGORY_HINTS[category] && (
                <p className="text-base text-muted-foreground mt-2">{PRESET_CATEGORY_HINTS[category]}</p>
              )}
            </div>

            <div className="bg-card rounded-2xl px-5 py-5 shadow-card mb-4">
              <p className="text-xl font-bold text-foreground mb-3">任务类型</p>
              <div className="flex flex-col gap-2">
                {TASK_TYPES.map((tt) => {
                  const isSelected = taskType === tt.value
                  return (
                    <button
                      key={tt.value}
                      type="button"
                      className={`px-4 py-3.5 rounded-xl text-lg text-left flex items-center gap-3 border-2 ${
                        isSelected ? 'font-bold shadow-md' : 'font-medium'
                      }`}
                      style={
                        isSelected
                          ? {background: accentColor, borderColor: accentColor, color: '#FFFFFF'}
                          : {background: '#F3F4F6', borderColor: '#D1D5DB', color: '#4B5563'}
                      }
                      onClick={() => setTaskType(tt.value)}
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

            <div className="bg-card rounded-2xl px-5 py-5 shadow-card mb-4">
              <p className="text-xl font-bold text-foreground mb-3">计分规则</p>
              {taskType === 'boolean' && (
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-lg text-foreground shrink-0">{isNegative ? '每次扣' : '完成得'}</span>
                  <ScoreInputBox
                    className="w-28 flex-1 max-w-[120px]"
                    value={boolScore}
                    type="number"
                    placeholder="分数"
                    onInput={(e) => setBoolScore(readInputValue(e))}
                  />
                  <span className="text-lg text-foreground shrink-0">分</span>
                </div>
              )}
              {taskType === 'numeric' && (
                <div className="flex flex-col gap-4 text-lg">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="text-foreground shrink-0 w-12">单位</span>
                    <ScoreInputBox
                      className="flex-1 min-w-[120px]"
                      value={numUnit}
                      placeholder="如：分钟"
                      onInput={(e) => setNumUnit(readInputValue(e))}
                    />
                  </div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="text-foreground shrink-0">每</span>
                    <ScoreInputBox
                      className="w-24"
                      value={numPerUnit}
                      type="number"
                      placeholder="数量"
                      onInput={(e) => setNumPerUnit(readInputValue(e))}
                    />
                    <span className="text-foreground shrink-0">{numUnit || '单位'}得</span>
                    <ScoreInputBox
                      className="w-24"
                      value={numScorePerUnit}
                      type="number"
                      placeholder="分数"
                      onInput={(e) => setNumScorePerUnit(readInputValue(e))}
                    />
                    <span className="text-foreground shrink-0">分</span>
                  </div>
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="text-foreground shrink-0">上限</span>
                    <ScoreInputBox
                      className="w-28"
                      value={numMaxScore}
                      type="number"
                      placeholder="最高分"
                      onInput={(e) => setNumMaxScore(readInputValue(e))}
                    />
                    <span className="text-foreground shrink-0">分</span>
                  </div>
                </div>
              )}
              {taskType === 'countable' && (
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-lg text-foreground shrink-0">{isNegative ? '每次扣' : '每次得'}</span>
                  <ScoreInputBox
                    className="w-28 flex-1 max-w-[120px]"
                    value={countScorePerCount}
                    type="number"
                    placeholder="分数"
                    onInput={(e) => setCountScorePerCount(readInputValue(e))}
                  />
                  <span className="text-lg text-foreground shrink-0">分</span>
                </div>
              )}
            </div>

            <div className="bg-card rounded-2xl px-5 py-5 shadow-card mb-4">
              <p className="text-xl font-bold text-foreground mb-2">得分说明</p>
              <div className="border-2 border-input rounded-xl px-4 py-3 bg-white min-h-[52px] flex items-center shadow-sm">
              <input
                className="w-full text-lg text-foreground bg-transparent outline-none placeholder:text-muted-foreground"
                placeholder="例：完成当日日记 +2分"
                value={description}
                onInput={(e) => setDescription(readInputValue(e))}
                maxLength={40}
              />
              </div>
            </div>
          </div>
        </ScrollView>

        <div className="px-4 py-3 border-t border-border flex-shrink-0">
          <button
            type="button"
            disabled={saving}
            className="w-full py-4 rounded-2xl text-xl font-bold text-white"
            style={{background: saving ? `${accentColor}88` : accentColor}}
            onClick={handleSave}
          >
            {saving ? '保存中...' : isEdit ? '保存修改' : '创建指标'}
          </button>
        </div>
      </div>
    </div>
  )
}
