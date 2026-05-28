import {useState, useCallback, useEffect, useMemo, useRef, memo} from 'react'
import Taro, {useShareAppMessage, useShareTimeline} from '@tarojs/taro'
import {Picker} from '@tarojs/components'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {withRouteGuard} from '@/components/RouteGuard'
import {shareTitle} from '@/constants/brand'
import {
  getDailyRecordWithDetails,
  getTasksByIds,
  getTasksForChildManage,
  calculateScore,
  getTasksForUser,
  upsertDailyRecord,
  upsertTaskRecord,
  deleteDailyRecord,
  updateChildTotalPoints,
  getChildren,
} from '@/db/api'
import type {Task, TaskRecord, TaskRawValue, ScoringRule} from '@/db/types'
import {groupTasks, getTaskIcon} from '@/utils/taskUtils'

const EditableTaskCard = memo(function EditableTaskCard({
  task,
  record,
  onUpdate,
}: {
  task: Task
  record: TaskRecord | undefined
  onUpdate: (taskId: string, rawValue: TaskRawValue, score: number) => void
}) {
  const rule = task.scoring_rule
  const raw = record?.raw_value || {}
  const score = record?.score ?? 0
  const isNeg = task.is_negative
  const scoreColor = score > 0 ? 'text-secondary' : score < 0 ? 'text-destructive' : 'text-muted-foreground'
  const scoreText = score > 0 ? `+${score}` : `${score}`

  // 优先用首次打卡时保存的规则快照，规则变更后历史记录不受影响
  const effectiveRule = (record?.scoring_rule_snapshot ?? task.scoring_rule) as typeof task.scoring_rule
  const taskForCalc = {...task, scoring_rule: effectiveRule}

  const handleBooleanToggle = () => {
    const newChecked = !raw.checked
    const newRaw: TaskRawValue = {checked: newChecked}
    onUpdate(task.id, newRaw, calculateScore(taskForCalc, newRaw))
  }

  const handleCount = (delta: number) => {
    const r = effectiveRule as Extract<ScoringRule, {type: 'numeric' | 'countable'}>
    const step = r.type === 'numeric' ? (r as Extract<ScoringRule, {type: 'numeric'}>).per_unit : 1
    const newCount = Math.max(0, (raw.count ?? 0) + delta * step)
    const newRaw: TaskRawValue = {count: newCount}
    onUpdate(task.id, newRaw, calculateScore(taskForCalc, newRaw))
  }

  const handleTimeChange = (e: {detail: {value: string}}) => {
    const newRaw: TaskRawValue = {time: e.detail.value}
    onUpdate(task.id, newRaw, calculateScore(taskForCalc, newRaw))
  }

  return (
    <div className={`bg-card rounded-2xl px-4 py-4 mb-3 shadow-card border border-border ${isNeg ? 'border-l-4 border-l-destructive' : ''}`}>
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${isNeg ? 'bg-destructive/10' : 'bg-primary/10'}`}>
          <div className={`${getTaskIcon(task.name)} text-2xl ${isNeg ? 'text-destructive' : 'text-primary'}`} />
        </div>
        <div className="flex-1">
          <p className="text-xl font-medium text-foreground">{task.name}</p>
        </div>
        <div className={`text-2xl font-bold ${scoreColor} w-12 text-right`}>{record ? scoreText : '-'}</div>
        <div className="flex-shrink-0">
          {rule.type === 'boolean' && (
            <div
              className={`w-14 h-8 rounded-full flex items-center px-1 ${raw.checked ? 'bg-gradient-primary' : 'bg-muted'}`}
              onClick={handleBooleanToggle}
            >
              <div className={`w-6 h-6 rounded-full bg-white shadow transition-transform ${raw.checked ? 'translate-x-6' : ''}`} />
            </div>
          )}
          {(rule.type === 'numeric' || rule.type === 'countable') && (
            <div className="flex items-center gap-2">
              <button type="button" className="w-9 h-9 rounded-xl bg-muted flex items-center justify-center leading-none" onClick={() => handleCount(-1)}>
                <div className="i-mdi-minus text-xl text-foreground" />
              </button>
              <span className="text-2xl font-bold text-primary w-8 text-center">{raw.count ?? 0}</span>
              <button type="button" className={`w-9 h-9 rounded-xl flex items-center justify-center leading-none ${isNeg ? 'bg-destructive text-white' : 'bg-primary text-white'}`} onClick={() => handleCount(1)}>
                <div className="i-mdi-plus text-xl" />
              </button>
            </div>
          )}
          {rule.type === 'time' && (
            <Picker mode="time" value={raw.time || '07:00'} onChange={handleTimeChange}>
              <div className="flex items-center gap-2 bg-primary/10 rounded-xl px-3 py-2">
                <div className="i-mdi-clock-outline text-xl text-primary" />
                <span className="text-xl text-primary font-medium">{raw.time || '选择'}</span>
              </div>
            </Picker>
          )}
        </div>
      </div>
    </div>
  )
})

function scoringTypeToTaskType(rule: ScoringRule): Task['type'] {
  if (rule.type === 'time') return 'time'
  if (rule.type === 'countable') return 'countable'
  if (rule.type === 'numeric') return 'numeric'
  return 'boolean'
}

function taskFromSnapshotMeta(
  record: TaskRecord,
  childId: string,
  name: string,
  category: string,
): Task {
  const rule =
    record.scoring_rule_snapshot ??
    ({type: 'boolean', true_score: record.score} as ScoringRule)
  return {
    id: record.task_id,
    user_id: null,
    child_id: childId,
    name,
    type: scoringTypeToTaskType(rule),
    category,
    is_negative: record.score < 0,
    scoring_rule: rule,
    default_scoring_rule: null,
    enabled: false,
    sort_order: 9999,
    is_preset: false,
    created_at: record.created_at,
  }
}

function scoreMatchCandidates(rec: TaskRecord, candidates: Task[], excludeIds: Set<string>): Task[] {
  const hits: Task[] = []
  for (const t of candidates) {
    if (excludeIds.has(t.id)) continue
    const rule = (rec.scoring_rule_snapshot ?? t.scoring_rule) as ScoringRule
    const computed = calculateScore({...t, scoring_rule: rule}, rec.raw_value ?? {})
    if (computed === rec.score) hits.push(t)
  }
  if (hits.length <= 1) return hits
  const signed = hits.filter(
    (t) => (t.is_negative && rec.score < 0) || (!t.is_negative && rec.score >= 0),
  )
  return signed.length > 0 ? signed : hits
}

function findByName(
  name: string,
  category: string,
  allChildTasks: Task[],
  excludeIds: Set<string>,
): Task | undefined {
  const trimmed = name.trim()
  if (!trimmed) return undefined
  const sameCat = allChildTasks.filter(
    (t) => !excludeIds.has(t.id) && t.name === trimmed && (!category || t.category === category),
  )
  if (sameCat.length === 1) return sameCat[0]
  const anyCat = allChildTasks.filter((t) => !excludeIds.has(t.id) && t.name === trimmed)
  return anyCat.length === 1 ? anyCat[0] : undefined
}

function pickScoreMatch(
  rec: TaskRecord,
  candidates: Task[],
  excludeIds: Set<string>,
  preferName?: string,
): Task | undefined {
  let hits = scoreMatchCandidates(rec, candidates, excludeIds)
  if (preferName?.trim()) {
    const byName = hits.filter((t) => t.name === preferName.trim())
    if (byName.length === 1) return byName[0]
    if (byName.length > 1) hits = byName
  }
  return hits[0]
}

function toDisplayTask(base: Task, rec: TaskRecord): Task {
  return {...base, id: rec.task_id, name: base.name, category: base.category}
}

/** 解析历史明细：id → 名称快照/历史名 → 同名当前指标 → 得分匹配（同日去重） */
function resolveHistoricalTask(
  rec: TaskRecord,
  historyTasks: Task[],
  allChildTasks: Task[],
  childId: string,
  usedTaskIds: Set<string>,
): Task {
  const histMap = new Map(historyTasks.map((t) => [t.id, t]))
  const childById = new Map(allChildTasks.map((t) => [t.id, t]))
  const snapName = rec.task_name_snapshot?.trim() || ''
  const snapCat = rec.task_category_snapshot?.trim() || ''

  const hist = histMap.get(rec.task_id)
  const byId = childById.get(rec.task_id)
  let base = byId ?? hist

  if (base) {
    const preferName = snapName || base.name
    const sameName = findByName(preferName, snapCat || base.category, allChildTasks, usedTaskIds)
    if (sameName) {
      usedTaskIds.add(sameName.id)
      return toDisplayTask(sameName, rec)
    }
    if (!usedTaskIds.has(base.id)) usedTaskIds.add(base.id)
    return toDisplayTask(base, rec)
  }

  if (snapName) {
    const sameName = findByName(snapName, snapCat, allChildTasks, usedTaskIds)
    if (sameName) {
      usedTaskIds.add(sameName.id)
      return toDisplayTask(sameName, rec)
    }
    return taskFromSnapshotMeta(rec, childId, snapName, snapCat || '其他')
  }

  if (hist) {
    const sameName = findByName(hist.name, hist.category, allChildTasks, usedTaskIds)
    if (sameName) {
      usedTaskIds.add(sameName.id)
      return toDisplayTask(sameName, rec)
    }
    if (!usedTaskIds.has(hist.id)) {
      usedTaskIds.add(hist.id)
      return toDisplayTask(hist, rec)
    }
  }

  const byScore = pickScoreMatch(rec, allChildTasks, usedTaskIds, hist?.name)
  if (byScore) {
    usedTaskIds.add(byScore.id)
    return toDisplayTask(byScore, rec)
  }

  return taskFromSnapshotMeta(rec, childId, '未命名维度', snapCat || '历史打卡')
}

/** 查看模式：按当日 task_records 展示，不随当前维度启停/删改而隐藏 */
function buildHistoricalViewTasks(
  records: TaskRecord[],
  historyTasks: Task[],
  allChildTasks: Task[],
  childId: string,
): Task[] {
  const tasks: Task[] = []
  const seen = new Set<string>()
  const usedTaskIds = new Set<string>()
  for (const rec of records) {
    if (seen.has(rec.task_id)) continue
    seen.add(rec.task_id)
    tasks.push(resolveHistoricalTask(rec, historyTasks, allChildTasks, childId, usedTaskIds))
  }
  return tasks
}

/** 为当前启用指标匹配当日打卡明细（编辑模式预填 raw_value / score） */
function findRecordForEnabledTask(
  task: Task,
  records: TaskRecord[],
  historyTasks: Task[],
  usedRecordIds: Set<string>,
): TaskRecord | undefined {
  const histMap = new Map(historyTasks.map((t) => [t.id, t]))
  const available = records.filter((r) => !usedRecordIds.has(r.task_id))

  const direct = available.find((r) => r.task_id === task.id)
  if (direct) return direct

  const bySnap = available.find((r) => {
    const n = r.task_name_snapshot?.trim()
    const c = r.task_category_snapshot?.trim() || ''
    return n === task.name && (!c || c === task.category)
  })
  if (bySnap) return bySnap

  const byHistName = available.find((r) => {
    const ht = histMap.get(r.task_id)
    return ht && ht.name === task.name && ht.category === task.category
  })
  if (byHistName) return byHistName

  const hits = available.filter((r) => {
    const rule = (r.scoring_rule_snapshot ?? task.scoring_rule) as ScoringRule
    return calculateScore({...task, scoring_rule: rule}, r.raw_value ?? {}) === r.score
  })
  if (hits.length === 1) return hits[0]
  if (hits.length > 1) {
    const prefer = hits.filter(
      (r) =>
        r.task_name_snapshot?.trim() === task.name || histMap.get(r.task_id)?.name === task.name,
    )
    if (prefer.length === 1) return prefer[0]
    return hits[0]
  }
  return undefined
}

function buildEditTaskRecordMap(
  records: TaskRecord[],
  historyTasks: Task[],
  enabledTasks: Task[],
  dailyRecordId: string,
): Map<string, TaskRecord> {
  const map = new Map<string, TaskRecord>()
  const usedRecordIds = new Set<string>()
  for (const task of enabledTasks) {
    const rec = findRecordForEnabledTask(task, records, historyTasks, usedRecordIds)
    if (rec) {
      usedRecordIds.add(rec.task_id)
      map.set(task.id, {
        ...rec,
        task_id: task.id,
        daily_record_id: dailyRecordId || rec.daily_record_id,
      })
    }
  }
  return map
}

function DayDetailPage() {
  useShareAppMessage(() => ({title: shareTitle('打卡记录详情')}))
  useShareTimeline(() => ({title: shareTitle('打卡记录详情')}))

  const {user} = useAuth()
  const {currentChild} = useChild()

  const params = useMemo(() => {
    const p = Taro.getCurrentInstance().router?.params || {}
    return {
      date: decodeURIComponent(p.date || ''),
      childId: decodeURIComponent(p.childId || ''),
      mode: p.mode || 'view',
    }
  }, [])

  const isEdit = params.mode === 'edit'
  const [editMode, setEditMode] = useState(isEdit)

  // allTasks：当前启用的任务（编辑模式用）
  // historyTasks：历史打卡记录对应的任务（查看模式用，按 task_records 反查，不受当前启停影响）
  const [allTasks, setAllTasks] = useState<Task[]>([])
  /** 含已关闭项，用于历史明细按名称/得分匹配 */
  const [allChildTasks, setAllChildTasks] = useState<Task[]>([])
  const [historyTasks, setHistoryTasks] = useState<Task[]>([])
  /** 当日原始 task_records（查看模式列表数据源） */
  const [dayRecords, setDayRecords] = useState<TaskRecord[]>([])
  const [taskRecords, setTaskRecords] = useState<Map<string, TaskRecord>>(new Map())
  const [dailyRecordId, setDailyRecordId] = useState<string | null>(null)
  const [totalScore, setTotalScore] = useState(0)
  // 明细缺失标记：daily_record 存在但 task_records 全部为空（早期数据保存不完整）
  const [detailMissing, setDetailMissing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const pendingUpdates = useRef<Map<string, {rawValue: TaskRawValue; score: number}>>(new Map())

  const loadData = useCallback(async () => {
    if (!user || !params.date) return
    const childId = params.childId || currentChild?.id
    if (!childId) return

    setLoading(true)
    try {
      const [taskList, bundle, manageTasks] = await Promise.all([
        getTasksForUser(user.id, childId),
        getDailyRecordWithDetails(childId, params.date),
        getTasksForChildManage(user.id, childId),
      ])
      const enabledTasks = taskList.filter((t) => t.enabled)
      setAllTasks(enabledTasks)
      setAllChildTasks(manageTasks)

      const dailyRec = bundle.daily
      const records = bundle.records

      if (dailyRec) {
        setDailyRecordId(dailyRec.id)
        setTotalScore(dailyRec.total_score)

        // 反查历史任务（用于查看模式：即使任务已删除/禁用也能显示）
        const recordTaskIds = records.map((r) => r.task_id)
        const histTasks = await getTasksByIds(recordTaskIds)
        setHistoryTasks(histTasks)

        setDayRecords(records)
        setTaskRecords(
          buildEditTaskRecordMap(records, histTasks, enabledTasks, dailyRec.id),
        )
        // 明细缺失：daily_record 存在但没有任何 task_records（早期数据保存不完整）
        setDetailMissing(records.length === 0)
      } else {
        setDailyRecordId(null)
        setTotalScore(0)
        setDayRecords([])
        setTaskRecords(new Map())
        setHistoryTasks([])
        setDetailMissing(false)
      }
    } finally {
      setLoading(false)
    }
  }, [user, params.date, params.childId, currentChild])

  useEffect(() => {
    loadData()
  }, [loadData])

  const childId = params.childId || currentChild?.id || ''

  // 查看：仅展示当日有打卡明细的指标；编辑：当前启用维度 + 名称兜底匹配
  const tasks = useMemo(() => {
    if (editMode) return allTasks
    if (dayRecords.length > 0) {
      return buildHistoricalViewTasks(dayRecords, historyTasks, allChildTasks, childId)
    }
    return []
  }, [editMode, allTasks, dayRecords, historyTasks, allChildTasks, childId])

  const displayRecordMap = useMemo(() => {
    if (editMode) return taskRecords
    const m = new Map<string, TaskRecord>()
    dayRecords.forEach((r) => m.set(r.task_id, r))
    return m
  }, [editMode, taskRecords, dayRecords])

  const hasUnresolvedLegacy = useMemo(
    () => !editMode && tasks.some((t) => t.name === '未命名维度'),
    [editMode, tasks],
  )

  const enterEditMode = useCallback(() => {
    if (!dailyRecordId || dayRecords.length === 0) {
      setEditMode(true)
      return
    }
    const map = buildEditTaskRecordMap(dayRecords, historyTasks, allTasks, dailyRecordId)
    setTaskRecords(map)
    const sum = Array.from(map.values()).reduce((s, r) => s + r.score, 0)
    if (sum > 0) setTotalScore(sum)
    pendingUpdates.current.clear()
    setEditMode(true)
  }, [dailyRecordId, dayRecords, historyTasks, allTasks])

  const handleTaskUpdate = (taskId: string, rawValue: TaskRawValue, score: number) => {
    setTaskRecords((prev) => {
      const newMap = new Map(prev)
      newMap.set(taskId, {
        ...(newMap.get(taskId) || {
          id: '',
          daily_record_id: dailyRecordId || '',
          task_id: taskId,
          scoring_rule_snapshot: null,
          created_at: '',
          updated_at: '',
        }),
        raw_value: rawValue,
        score,
      })
      const total = Array.from(newMap.values()).reduce((s, r) => s + r.score, 0)
      setTotalScore(total)
      pendingUpdates.current.set(taskId, {rawValue, score})
      return newMap
    })
  }

  const handleSave = async () => {
    if (!user || !params.date) return
    const childId = params.childId || currentChild?.id
    if (!childId) return
    setSaving(true)
    try {
      let recordId = dailyRecordId
      if (!recordId) {
        const rec = await upsertDailyRecord(childId, params.date, 0)
        if (rec) {
          recordId = rec.id
          setDailyRecordId(rec.id)
        }
      }
      if (!recordId) return

      for (const [taskId, {rawValue, score}] of pendingUpdates.current) {
        const task = tasks.find((t) => t.id === taskId)
        // 已有记录时 RPC 会保留原快照，此处传当前规则仅用于补打卡（首次插入）
        await upsertTaskRecord(
          recordId,
          taskId,
          rawValue,
          score,
          task?.scoring_rule,
          task ? {name: task.name, category: task.category} : null,
        )
      }
      pendingUpdates.current.clear()

      const newTotal = Array.from(taskRecords.values()).reduce((s, r) => s + r.score, 0)
      await upsertDailyRecord(childId, params.date, newTotal)
      setTotalScore(newTotal)
      setEditMode(false)
      Taro.showToast({title: '保存成功', icon: 'success'})
    } finally {
      setSaving(false)
    }
  }

  // 重置该天全部分数
  const handleResetDay = () => {
    if (!dailyRecordId) {
      Taro.showToast({title: '该天暂无打卡记录', icon: 'none'})
      return
    }
    Taro.showModal({
      title: '重置该天分数',
      content: `确认清空 ${formatDate(params.date)} 的所有打卡记录？该操作不可恢复。`,
      confirmText: '重置',
      confirmColor: '#FF3B30',
      success: async (res) => {
        if (!res.confirm) return
        const childId = params.childId || currentChild?.id
        if (!childId || !user) return
        // 删除 daily_record（task_records cascade 自动删除）
        const ok = await deleteDailyRecord(childId, params.date)
        if (!ok) {
          Taro.showToast({title: '重置失败', icon: 'none'})
          return
        }
        // 同步扣减 children.total_points
        const children = await getChildren(user.id)
        const child = children.find((c) => c.id === childId)
        if (child) {
          await updateChildTotalPoints(childId, Math.max(0, child.total_points - totalScore))
        }
        Taro.showToast({title: '已重置', icon: 'success'})
        setTimeout(() => Taro.navigateBack(), 500)
      },
    })
  }

  const groupedTasks = useMemo(() => groupTasks(tasks), [tasks])

  const formatDate = (dateStr: string) => {
    if (!dateStr) return ''
    const d = new Date(dateStr)
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
  }

  return (
    <div className={`min-h-screen bg-gradient-subtle ${editMode ? 'pb-32' : ''}`}>
      {/* 顶部信息 */}
      <div className="bg-gradient-hero px-5 py-5">
        <p className="text-xl text-foreground/60 mb-1">{formatDate(params.date)}</p>
        <div className="flex items-end gap-2">
          <span className="text-5xl font-bold text-foreground">{totalScore}</span>
          <span className="text-2xl text-foreground/60 mb-1">分</span>
          {editMode && <span className="text-xl text-foreground/60 mb-1 ml-2">（编辑模式）</span>}
        </div>
        {/* 操作按钮行 */}
        {!loading && (
          <div className="flex gap-2 mt-4">
            {!editMode && dailyRecordId && (
              <button
                type="button"
                className="flex items-center gap-1 px-4 py-2 rounded-xl bg-black/10 text-foreground text-xl leading-none"
                onClick={enterEditMode}
              >
                <div className="i-mdi-pencil text-xl" />
                <span>修改记录</span>
              </button>
            )}
            {dailyRecordId && (
              <button
                type="button"
                className="flex items-center gap-1 px-4 py-2 rounded-xl bg-black/10 text-foreground text-xl leading-none"
                onClick={handleResetDay}
              >
                <div className="i-mdi-restore text-xl" />
                <span>重置该天</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 任务列表 */}
      <div className="px-4 mt-4">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="i-mdi-loading text-4xl text-primary animate-spin" />
          </div>
        ) : (
          <>
            {/* 明细缺失提示：daily_record 存在但 task_records 全部为空 */}
            {hasUnresolvedLegacy && !editMode && !detailMissing && (
              <div className="bg-card border border-amber-400/40 rounded-2xl px-4 py-4 mb-4 flex gap-3 items-start">
                <div className="i-mdi-information-outline text-2xl text-amber-500 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-xl font-medium text-foreground">部分维度无法还原名称</p>
                  <p className="text-xl text-muted-foreground mt-1">
                    该日部分打卡在改维度前未保存指标名称，仅显示得分。之后新打卡会保留完整名称。
                  </p>
                </div>
              </div>
            )}
            {!hasUnresolvedLegacy && !editMode && dayRecords.length > 0 && !detailMissing && (
              <div className="bg-card border border-primary/20 rounded-2xl px-4 py-3 mb-4">
                <p className="text-base text-muted-foreground">
                  以下为该日实际打卡记录；若你曾调整维度但名称未改，将按名称或规则匹配显示。
                </p>
              </div>
            )}
            {detailMissing && !editMode && (
              <div className="bg-card border border-amber-400/40 rounded-2xl px-4 py-4 mb-4 flex gap-3 items-start">
                <div className="i-mdi-information-outline text-2xl text-amber-500 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-xl font-medium text-foreground">维度明细数据缺失</p>
                  <p className="text-xl text-muted-foreground mt-1">此前打卡时仅保存了总分（{totalScore} 分），各维度的详细记录未能保存。可点击「补录明细」重新录入。</p>
                  <button
                    type="button"
                    className="mt-3 flex items-center gap-1 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xl leading-none"
                    onClick={enterEditMode}
                  >
                    <div className="i-mdi-pencil text-xl" />
                    <span>补录明细</span>
                  </button>
                </div>
              </div>
            )}
            {groupedTasks.map(({category, tasks: catTasks}) => (
              <div key={category} className="mb-4">
                <div className="flex items-center gap-2 mb-3">
                  <div className={`w-1 h-5 rounded-full ${category === '负面行为' ? 'bg-destructive' : 'bg-primary'}`} />
                  <span className="text-xl font-bold text-foreground">{category}</span>
                </div>
                {catTasks.map((task) => (
                  editMode ? (
                    <EditableTaskCard
                      key={task.id}
                      task={task}
                      record={displayRecordMap.get(task.id)}
                      onUpdate={handleTaskUpdate}
                    />
                  ) : (
                    <div key={task.id} className={`bg-card rounded-2xl px-4 py-4 mb-3 shadow-card border border-border ${task.is_negative ? 'border-l-4 border-l-destructive' : ''}`}>
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${task.is_negative ? 'bg-destructive/10' : 'bg-primary/10'}`}>
                          <div className={`${getTaskIcon(task.name)} text-2xl ${task.is_negative ? 'text-destructive' : 'text-primary'}`} />
                        </div>
                        <p className="text-xl font-medium text-foreground flex-1">{task.name}</p>
                        {displayRecordMap.has(task.id) ? (
                          <span className={`text-2xl font-bold ${(displayRecordMap.get(task.id)?.score ?? 0) >= 0 ? 'text-secondary' : 'text-destructive'}`}>
                            {(displayRecordMap.get(task.id)?.score ?? 0) >= 0 ? '+' : ''}{displayRecordMap.get(task.id)?.score}
                          </span>
                        ) : (
                          <span className="text-xl text-muted-foreground">未打卡</span>
                        )}
                      </div>
                    </div>
                  )
                ))}
              </div>
            ))}

            {tasks.length === 0 && !detailMissing && !dailyRecordId && (
              <div className="flex flex-col items-center py-12">
                <p className="text-xl text-muted-foreground">该日暂无打卡记录</p>
              </div>
            )}
          </>
        )}
      </div>

      {/* 编辑模式：底部固定保存栏 */}
      {editMode && !loading && (
        <div
          className="fixed left-0 right-0 bottom-0 z-40 px-4 pt-3 bg-background/95 border-t border-border box-border backdrop-blur-sm"
          style={{paddingBottom: 'calc(12px + env(safe-area-inset-bottom))'}}
        >
          <button
            type="button"
            className={`w-full py-4 rounded-2xl text-2xl font-bold text-primary-foreground flex items-center justify-center leading-none ${saving ? 'bg-primary/50' : 'bg-gradient-primary shadow-elegant'}`}
            onClick={handleSave}
          >
            {saving ? '保存中...' : '保存记录'}
          </button>
        </div>
      )}
    </div>
  )
}

export default withRouteGuard(DayDetailPage)
