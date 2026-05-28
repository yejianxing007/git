import {useState, useCallback, useEffect, useMemo, useRef, memo} from 'react'
import Taro, {useDidShow, useLoad, useShareAppMessage, useShareTimeline} from '@tarojs/taro'
import {ScrollView, Picker} from '@tarojs/components'
import {useAuth} from '@/contexts/AuthContext'
import {useChild} from '@/contexts/ChildContext'
import {withRouteGuard} from '@/components/RouteGuard'
import {localDateStr} from '@/utils/date'
import {
  getTasksForUser,
  getAllUserTasksForUser,
  isTaskEnabledForCheckin,
  updateTaskEnabled,
  deleteTask,
  getDailyRecordWithDetailsForCheckin,
  upsertDailyRecord,
  upsertTaskRecord,
  getWeekTotalScore,
  deleteDailyRecord,
  deleteTaskRecord,
  calculateScore,
  checkAndUnlockAchievements,
  getStreakDays,
  syncChildRealPoints,
  getChildren,
  getTodayGameMinutes,
  getTaskMaxScore,
  ensureCloudUserSession,
} from '@/db/cloudApi'
import type {Task, TaskRecord, TaskRawValue, ScoringRule} from '@/db/types'
import {groupTasks, getTaskIcon, getScoreDescription} from '@/utils/taskUtils'
import {PageStickyFooter} from '@/components/ui/PageStickyFooter'
import {SectionPill} from '@/components/ui/SectionPill'
import {TaskDimensionManagePanel, TASK_MANAGE_THEME} from '@/components/TaskDimensionManagePanel'
import {TaskEditSheet} from '@/components/TaskEditSheet'
import {PresetPickerSheet} from '@/components/PresetPickerSheet'
import {FullTemplateApplySheet} from '@/components/FullTemplateApplySheet'
import {openDimensionAddMenu} from '@/utils/openDimensionAddMenu'
import {promptRenameCategory, promptDeleteCategory} from '@/utils/categoryManage'
import {shareTitle as brandShareTitle} from '@/constants/brand'
import {useMeasuredScrollHeight} from '@/hooks/useMeasuredScrollHeight'
import {
  isInVillageCheckinFlow,
  finishNewbieVillageAndGoHome,
  NEWBIE_VILLAGE_TITLE,
  readVillageParamFromRoute,
  saveVillageSuccessView,
  setVillageCheckinPending,
} from '@/utils/newbieVillage'
import {
  VillageFirstSuccessOverlay,
  type VillageSuccessPayload,
} from '@/components/VillageFirstSuccessOverlay'

function getTodayStr() {
  return localDateStr()
}
function formatDateCN(dateStr: string) {
  const d = new Date(dateStr)
  const weekdays = ['日', '一', '二', '三', '四', '五', '六']
  return `${d.getMonth() + 1}月${d.getDate()}日 周${weekdays[d.getDay()]}`
}

function decodeRouteParam(v?: string): string {
  if (!v) return ''
  try {
    return decodeURIComponent(v)
  } catch {
    return v || ''
  }
}

/** mode=checkin 为打卡；默认或其它为维度管理（本页修改，不跳转） */
function isCheckinPageMode(mode?: string): boolean {
  return decodeRouteParam(mode) === 'checkin'
}

// 计次任务控件
// hex 转 rgba，用于动态主色的半透明背景
function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

const CountableControl = memo(function CountableControl({
  task,
  count,
  onChange,
  accentColor,
}: {
  task: Task
  count: number
  onChange: (n: number) => void
  accentColor: string
}) {
  const rule = task.scoring_rule as Extract<ScoringRule, {type: 'countable'}>
  const isNeg = rule.score_per_count < 0

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className={`w-9 h-9 rounded-xl flex items-center justify-center leading-none text-2xl ${isNeg ? 'bg-destructive/10' : 'bg-muted'} text-foreground`}
        onClick={() => onChange(Math.max(0, count - 1))}
      >
        <div className="i-mdi-minus text-xl text-foreground" />
      </button>
      <span
        className="text-2xl font-bold w-8 text-center"
        style={{color: isNeg ? undefined : accentColor}}
      >
        {count}
      </span>
      <button
        type="button"
        className={`w-9 h-9 rounded-xl flex items-center justify-center leading-none ${isNeg ? 'bg-destructive text-white' : 'text-white'}`}
        style={isNeg ? undefined : {background: accentColor}}
        onClick={() => onChange(count + 1)}
      >
        <div className="i-mdi-plus text-xl" />
      </button>
    </div>
  )
})

// 数值控件
const NumericControl = memo(function NumericControl({
  task,
  count,
  onChange,
  accentColor,
}: {
  task: Task
  count: number
  onChange: (n: number) => void
  accentColor: string
}) {
  const rule = task.scoring_rule as Extract<ScoringRule, {type: 'numeric'}>
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="w-9 h-9 rounded-xl bg-muted flex items-center justify-center leading-none"
        onClick={() => onChange(Math.max(0, count - rule.per_unit))}
      >
        <div className="i-mdi-minus text-xl text-foreground" />
      </button>
      <div className="flex flex-col items-center">
        <span className="text-2xl font-bold" style={{color: accentColor}}>{count}</span>
        <span className="text-base text-muted-foreground">{rule.unit}</span>
      </div>
      <button
        type="button"
        className="w-9 h-9 rounded-xl flex items-center justify-center leading-none text-white"
        style={{background: accentColor}}
        onClick={() => onChange(count + rule.per_unit)}
      >
        <div className="i-mdi-plus text-xl text-white" />
      </button>
    </div>
  )
})

// 任务卡片
const TaskCard = memo(function TaskCard({
  task,
  record,
  onUpdate,
  accentColor,
}: {
  task: Task
  record: TaskRecord | undefined
  onUpdate: (taskId: string, rawValue: TaskRawValue, score: number) => void
  accentColor: string
}) {
  const rule = task.scoring_rule
  const raw = record?.raw_value || {}
  const score = record?.score ?? 0

  const handleBooleanToggle = () => {
    const newChecked = !raw.checked
    const newRaw: TaskRawValue = {checked: newChecked}
    const newScore = calculateScore(task, newRaw)
    onUpdate(task.id, newRaw, newScore)
  }

  const handleNumericChange = (count: number) => {
    const newRaw: TaskRawValue = {count}
    const newScore = calculateScore(task, newRaw)
    onUpdate(task.id, newRaw, newScore)
  }

  const handleCountableChange = (count: number) => {
    const newRaw: TaskRawValue = {count}
    const newScore = calculateScore(task, newRaw)
    onUpdate(task.id, newRaw, newScore)
  }

  const handleTimeChange = (e: {detail: {value: string}}) => {
    const time = e.detail.value
    const newRaw: TaskRawValue = {time}
    const newScore = calculateScore(task, newRaw)
    onUpdate(task.id, newRaw, newScore)
  }

  const isNeg = task.is_negative
  const isSpecial = task.category === '特殊加分'
  const SPECIAL_COLOR = '#F59E0B'  // amber-400
  const effectiveAccent = isSpecial ? SPECIAL_COLOR : accentColor
  const isDone =
    !!record && (score !== 0 || (rule.type === 'boolean' && !!raw.checked))
  const scoreColor = score > 0 ? 'text-secondary' : score < 0 ? 'text-destructive' : 'text-muted-foreground'
  const scoreText = score > 0 ? `+${score}` : `${score}`

  return (
    <div
      className={`ds-card px-4 py-4 mb-3 ${isNeg ? 'border-l-4 border-l-destructive' : isSpecial ? 'border-l-4 border-l-amber-400' : ''}`}
      style={
        isDone && !isNeg
          ? {backgroundColor: hexToRgba(effectiveAccent, 0.06)}
          : isDone && isNeg
            ? {backgroundColor: 'hsl(var(--destructive) / 0.05)'}
            : undefined
      }
    >
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
          style={isNeg ? undefined : {backgroundColor: hexToRgba(effectiveAccent, 0.12)}}
        >
          <div
            className={`${getTaskIcon(task.name)} text-2xl ${isNeg ? 'text-destructive' : ''}`}
            style={isNeg ? undefined : {color: effectiveAccent}}
          />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-lg font-medium text-foreground">{task.name}</p>
          <p className="text-sm text-muted-foreground truncate">{getScoreDescription(task)}</p>
        </div>
        {/* 得分展示 */}
        <div className={`text-2xl font-bold ${scoreColor} w-12 text-right`}>
          {record ? scoreText : rule.type === 'boolean' ? '0' : '-'}
        </div>
        {/* 控件 */}
        <div className="flex-shrink-0">
          {rule.type === 'boolean' && (
            <div
              className="w-14 h-8 rounded-full flex items-center transition px-1"
              style={{background: raw.checked ? effectiveAccent : '#d1d5db'}}
              onClick={handleBooleanToggle}
            >
              <div
                className={`w-6 h-6 rounded-full bg-white shadow transition-transform ${raw.checked ? 'translate-x-6' : ''}`}
              />
            </div>
          )}
          {rule.type === 'numeric' && (
            <NumericControl task={task} count={raw.count ?? 0} onChange={handleNumericChange} accentColor={effectiveAccent} />
          )}
          {rule.type === 'countable' && (
            <CountableControl task={task} count={raw.count ?? 0} onChange={handleCountableChange} accentColor={effectiveAccent} />
          )}
          {rule.type === 'time' && (
            <Picker mode="time" value={raw.time || '07:00'} onChange={handleTimeChange}>
              <div
                className="flex items-center gap-2 rounded-xl px-3 py-2"
                style={{backgroundColor: hexToRgba(effectiveAccent, 0.1)}}
              >
                <div className="i-mdi-clock-outline text-xl" style={{color: effectiveAccent}} />
                <span className="text-xl font-medium" style={{color: effectiveAccent}}>{raw.time || '选择'}</span>
              </div>
            </Picker>
          )}
        </div>
      </div>
    </div>
  )
})

function CheckinPage() {
  useShareAppMessage(() => ({title: brandShareTitle('每天进步一点点')}))
  useShareTimeline(() => ({title: brandShareTitle('每天进步一点点')}))

  const {user, signInWithWechat, refreshUserProfile, markTasksInitialized} = useAuth()
  const {currentChild, setCurrentChild, children, refreshChildren} = useChild()

  // 从路由参数读取 childId，并同步到 ChildContext
  const routeChildId = useMemo(() => {
    return decodeURIComponent(Taro.getCurrentInstance().router?.params?.childId || '')
  }, [])

  useEffect(() => {
    if (routeChildId && children.length > 0) {
      const found = children.find((c) => c.id === routeChildId)
      if (found && found.id !== currentChild?.id) {
        setCurrentChild(found)
      }
    }
  }, [routeChildId, children, currentChild, setCurrentChild])

  const [tasks, setTasks] = useState<Task[]>([])
  /** 账号下全部指标数（含已关闭），用于与打卡页已开启数量对比 */
  const [totalTaskCount, setTotalTaskCount] = useState(0)
  /** 默认打卡；设置页 / 管理维度 带 mode=manage */
  const [manageMode, setManageMode] = useState(false)
  const [manageTasks, setManageTasks] = useState<Task[]>([])
  const [manageLoading, setManageLoading] = useState(false)
  const [editSheet, setEditSheet] = useState<{
    open: boolean
    taskId?: string
    category?: string
    newCategory?: boolean
  }>({open: false})
  const [presetSheetOpen, setPresetSheetOpen] = useState(false)
  const [templateSheetOpen, setTemplateSheetOpen] = useState(false)
  const [dailyRecordId, setDailyRecordId] = useState<string | null>(null)
  const [taskRecords, setTaskRecords] = useState<Map<string, TaskRecord>>(new Map())
  const [todayScore, setTodayScore] = useState(0)
  const [weekScore, setWeekScore] = useState(0)
  const [todayGameMinutes, setTodayGameMinutes] = useState(0)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  // 保存成功后的评级动画：null=不显示；'cheer'=加油；'pass'=合格；'great'=很不错
  type RatingLevel = 'cheer' | 'pass' | 'great' | null
  const [ratingLevel, setRatingLevel] = useState<RatingLevel>(null)
  const [ratingClosing, setRatingClosing] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingUpdates = useRef<Map<string, {rawValue: TaskRawValue; score: number}>>(new Map())
  // ref 同步频繁更新的值，避免 scheduleSave 因依赖变化而重建
  const dailyRecordIdRef = useRef<string | null>(null)
  const todayScoreRef = useRef(0)
  const childrenRef = useRef(children)
  childrenRef.current = children
  // tasks 也用 ref，供 doSave 内部查找 scoring_rule 快照
  const tasksRef = useRef<Task[]>([])
  tasksRef.current = tasks
  // currentChild / user / setCurrentChild 也用 ref，确保 doSave 依赖为空，不因 context 更新重建
  const currentChildRef = useRef(currentChild)
  currentChildRef.current = currentChild
  const userRef = useRef(user)
  userRef.current = user
  const setCurrentChildRef = useRef(setCurrentChild)
  setCurrentChildRef.current = setCurrentChild
  const today = useMemo(() => getTodayStr(), [])
  const [villageMode, setVillageMode] = useState(false)
  const villageModeRef = useRef(false)
  const [villageSuccess, setVillageSuccess] = useState<VillageSuccessPayload | null>(null)
  const taskRecordsRef = useRef(taskRecords)
  taskRecordsRef.current = taskRecords

  // 记录上次成功加载的孩子 id，用于判断是否发生了孩子切换
  const loadedChildIdRef = useRef<string | null>(null)
  const manageModeRef = useRef(false)
  manageModeRef.current = manageMode

  const {
    pageHeight: checkinPageH,
    scrollHeight: checkinScrollH,
    paddingBottom: checkinListPadBottom,
    remeasure: remeasureCheckinScroll,
  } = useMeasuredScrollHeight({
    headerSelector: '#checkin-top-chrome',
    footerSelector: '#checkin-bottom-bar',
    extraPaddingBottom: 88,
    fixedChrome: true,
    enabled: !manageMode,
    deps: [tasks.length, loading, totalTaskCount, villageMode],
  })

  const loadData = useCallback(async () => {
    const curUser = userRef.current
    const curChild = currentChildRef.current
    if (!curUser || !curChild) return

    // 切换孩子时立即归零，避免旧孩子数据残留到新孩子加载完成前
    if (loadedChildIdRef.current !== null && loadedChildIdRef.current !== curChild.id) {
      setTasks([])
      setTaskRecords(new Map())
      setTodayScore(0)
      todayScoreRef.current = 0
      setWeekScore(0)
      setDailyRecordId(null)
      dailyRecordIdRef.current = null
      pendingUpdates.current.clear()
    }

    setLoading(true)
    try {
      const taskList = await getTasksForUser(curUser.id, curChild.id)
      setTotalTaskCount(taskList.length)
      const enabledList = taskList.filter((t) => isTaskEnabledForCheckin(t))
      const enabledIds = enabledList.map((t) => t.id)
      const [dayDetail, weekTotal, gameMinutes] = await Promise.all([
        getDailyRecordWithDetailsForCheckin(curChild.id, today, enabledIds),
        getWeekTotalScore(curChild.id),
        getTodayGameMinutes(curChild.id),
      ])
      const {daily: dailyRec, records: mergedRecords} = dayDetail
      setTasks(enabledList)
      setWeekScore(weekTotal)
      setTodayGameMinutes(gameMinutes)

      if (dailyRec) {
        setDailyRecordId(dailyRec.id)
        dailyRecordIdRef.current = dailyRec.id
        setTodayScore(dailyRec.total_score)
        todayScoreRef.current = dailyRec.total_score
        const map = new Map<string, TaskRecord>()
        mergedRecords.forEach((r) => map.set(r.task_id, r))
        setTaskRecords(map)
      } else {
        setDailyRecordId(null)
        dailyRecordIdRef.current = null
        setTodayScore(0)
        todayScoreRef.current = 0
        setTaskRecords(new Map())
      }
    } catch (err) {
      console.error('Failed to load checkin data:', err)
      Taro.showToast({title: '加载失败，请重试', icon: 'none'})
    } finally {
      setLoading(false)
      loadedChildIdRef.current = curChild.id
      if (!manageModeRef.current) {
        Taro.nextTick(() => remeasureCheckinScroll())
      }
    }
    // 只依赖 id 字符串：doSave 更新 total_points 不会重触 loadData，切换孩子才会重新加载
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, currentChild?.id, today])

  const applyPageMode = useCallback((mode?: string) => {
    const checkin = isCheckinPageMode(mode)
    setManageMode(!checkin)
    if (checkin) {
      Taro.setNavigationBarTitle({title: '今日打卡'})
    } else {
      Taro.setNavigationBarTitle({title: '打卡维度管理'})
      Taro.setNavigationBarColor({
        frontColor: '#000000',
        backgroundColor: TASK_MANAGE_THEME.headerBg,
      })
    }
  }, [])

  const syncVillageMode = useCallback((options?: Record<string, string | undefined>) => {
    const uid = userRef.current?.id
    const fromRoute =
      options?.village === '1' ||
      options?.village === 'true' ||
      readVillageParamFromRoute()
    const active = fromRoute || (!!uid && isInVillageCheckinFlow(uid))
    villageModeRef.current = active
    setVillageMode(active)
    if (active && uid) {
      const cid =
        decodeRouteParam(options?.childId) ||
        decodeRouteParam(Taro.getCurrentInstance().router?.params?.childId) ||
        currentChildRef.current?.id ||
        ''
      if (cid) setVillageCheckinPending(uid, cid)
    }
  }, [])

  useLoad((options) => {
    applyPageMode(options?.mode as string | undefined)
    syncVillageMode(options as Record<string, string | undefined>)
  })

  const loadManageTasks = useCallback(async () => {
    const curUser = userRef.current
    if (!curUser) return
    setManageLoading(true)
    try {
      const list = await getAllUserTasksForUser(curUser.id)
      setManageTasks(list)
    } catch (err) {
      console.error('Failed to load manage tasks:', err)
      Taro.showToast({title: '加载维度失败', icon: 'none'})
    } finally {
      setManageLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    if (manageMode && user && currentChild) {
      void loadManageTasks()
    }
  }, [manageMode, user?.id, currentChild?.id, loadManageTasks])

  useDidShow(() => {
    const params = Taro.getCurrentInstance()?.router?.params
    const mode = params?.mode as string | undefined
    if (mode !== undefined) {
      applyPageMode(mode)
    }
    syncVillageMode(params as Record<string, string | undefined>)
    if (manageModeRef.current) {
      void loadManageTasks()
      return
    }
    // 从其它页返回时刷新指标列表
    if (pendingUpdates.current.size > 0) {
      doSave(new Map(pendingUpdates.current), todayScoreRef.current).then(() => {
        loadData()
      })
    } else {
      loadData()
    }
  })

  // 触发保存评级动画
  const showRating = useCallback((score: number, enabledTaskList: Task[]) => {
    const positiveTasks = enabledTaskList.filter((t) => !t.is_negative)
    const maxScore = positiveTasks.reduce((s, t) => s + getTaskMaxScore(t), 0)
    // 没有任务或今日 0 分，不弹窗
    if (maxScore <= 0 || score <= 0) return
    const pct = score / maxScore
    let level: 'cheer' | 'pass' | 'great' | null = null
    if (pct >= 0.8) level = 'great'       // ≥80% → 很不错
    else if (pct >= 0.6) level = 'pass'   // 60%~80% → 合格
    else level = 'cheer'                   // >0 且 <60% → 加油！
    setRatingLevel(level)
    setRatingClosing(false)
    setTimeout(() => setRatingClosing(true), 2200)
    setTimeout(() => setRatingLevel(null), 2500)
  }, [])

  // 执行实际保存逻辑（供防抖和手动保存共用）
  const doSave = useCallback(
    async (updates: Map<string, {rawValue: TaskRawValue; score: number}>, newTotalScore: number) => {
      // 全部从 ref 读取，避免闭包捕获旧值，也避免依赖变化触发重建
      const curUser = userRef.current
      const curChild = currentChildRef.current
      if (!curUser || !curChild) return

      let recordId = dailyRecordIdRef.current
      if (!recordId) {
        const rec = await upsertDailyRecord(curChild.id, today, 0)
        if (rec) {
          recordId = rec.id
          setDailyRecordId(rec.id)
          dailyRecordIdRef.current = rec.id
        }
      }
      if (!recordId) return

      for (const [taskId, {rawValue, score}] of updates) {
        const taskScoringRule = tasksRef.current.find((t) => t.id === taskId)?.scoring_rule
        await upsertTaskRecord(recordId, taskId, rawValue, score, taskScoringRule)
      }
      updates.clear()

      await upsertDailyRecord(curChild.id, today, newTotalScore)

      // 从 DB 精确重算积分（打卡总分 - 所有兑换消耗），彻底杜绝 delta 漂移
      const realPoints = await syncChildRealPoints(curChild.id)
      const child = childrenRef.current.find((c) => c.id === curChild.id)
      if (child) {
        setCurrentChildRef.current({...child, total_points: realPoints})
      }
      todayScoreRef.current = newTotalScore

      const streak = await getStreakDays(curChild.id)
      const wScore = await getWeekTotalScore(curChild.id)
      const newUnlocked = await checkAndUnlockAchievements(
        curChild.id,
        realPoints,
        wScore,
        streak,
      )
      if (newUnlocked.length > 0) {
        Taro.showToast({title: `解锁成就：${newUnlocked[0].name}`, icon: 'none'})
      }

    },
    // today 是常量字符串（useMemo []），依赖数组为空确保 doSave 永不重建
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  // 防抖保存（静默后台，无 loading 状态）
  const scheduleSave = useCallback(
    (updates: Map<string, {rawValue: TaskRawValue; score: number}>, newTotalScore: number) => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        doSave(updates, newTotalScore)
      }, 800)
    },
    [doSave],
  )

  const hasVillageCheckinActivity = useCallback(() => {
    if (todayScoreRef.current > 0) return true
    if (pendingUpdates.current.size > 0) return true
    for (const r of taskRecordsRef.current.values()) {
      const raw = r.raw_value
      if (!raw) continue
      if (raw.checked) return true
      if ((raw.count ?? 0) > 0) return true
      if (raw.time) return true
    }
    return false
  }, [])

  const openVillageSuccessOverlay = useCallback(() => {
    const curChild = currentChildRef.current
    if (!curChild) {
      Taro.showToast({title: '请先选择孩子', icon: 'none'})
      return
    }
    const rawScore = todayScoreRef.current
    const displayScore = rawScore > 0 ? rawScore : 1
    const payload = {score: displayScore, childName: curChild.name}
    const uid = userRef.current?.id
    if (uid) saveVillageSuccessView(uid, payload)
    setVillageSuccess(payload)
  }, [])

  const finishVillageCheckinIfReady = useCallback(() => {
    const uid = userRef.current?.id
    const inVillage = villageModeRef.current || (!!uid && isInVillageCheckinFlow(uid))
    if (!inVillage) return false

    if (!hasVillageCheckinActivity()) {
      Taro.showModal({
        title: '还差一步',
        content: '请先给任意一项好习惯加分（点 +1 或打开开关），再点「完成首次打卡」查看闭环演示。',
        showCancel: false,
        confirmText: '知道了',
      })
      return true
    }

    openVillageSuccessOverlay()
    return true
  }, [hasVillageCheckinActivity, openVillageSuccessOverlay])

  const handleManualSave = useCallback(async () => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    const inVillage =
      villageModeRef.current ||
      (!!userRef.current?.id && isInVillageCheckinFlow(userRef.current.id))

    if (pendingUpdates.current.size === 0) {
      if (inVillage) {
        finishVillageCheckinIfReady()
        return
      }
      showRating(todayScoreRef.current, tasksRef.current.filter((t) => t.enabled))
      return
    }
    setSaving(true)
    try {
      await doSave(new Map(pendingUpdates.current), todayScoreRef.current)
      if (inVillage) {
        finishVillageCheckinIfReady()
        return
      }
      Taro.showToast({title: '保存成功', icon: 'success'})
      showRating(todayScoreRef.current, tasksRef.current.filter((t) => t.enabled))
    } finally {
      setSaving(false)
    }
  }, [doSave, showRating, finishVillageCheckinIfReady])

  const handleTaskUpdate = useCallback(
    (taskId: string, rawValue: TaskRawValue, score: number) => {
      pendingUpdates.current.set(taskId, {rawValue, score})
      setTaskRecords((prev) => {
        const newMap = new Map(prev)
        newMap.set(taskId, {
          ...(newMap.get(taskId) || {
            id: '',
            daily_record_id: dailyRecordIdRef.current || '',
            task_id: taskId,
            scoring_rule_snapshot: null,
            created_at: '',
            updated_at: '',
          }),
          raw_value: rawValue,
          score,
        })
        const allowed = new Set(tasksRef.current.map((t) => t.id))
        const total = Array.from(newMap.values())
          .filter((r) => allowed.has(r.task_id))
          .reduce((sum, r) => sum + r.score, 0)
        setTodayScore(total)
        todayScoreRef.current = total
        scheduleSave(new Map(pendingUpdates.current), total)
        return newMap
      })
    },
    [scheduleSave],
  )

  const handleReset = () => {
    Taro.showModal({
      title: '重置今日',
      content: '清空今日所有打卡记录？',
      confirmText: '重置',
      confirmColor: '#FF3B30',
      success: async (res) => {
        if (res.confirm && currentChild) {
          await deleteDailyRecord(currentChild.id, today)
          setDailyRecordId(null)
          dailyRecordIdRef.current = null
          setTaskRecords(new Map())
          setTodayScore(0)
          todayScoreRef.current = 0
          pendingUpdates.current.clear()
          Taro.showToast({title: '已重置今日记录', icon: 'success'})
        }
      },
    })
  }

  const groupedTasks = useMemo(() => groupTasks(tasks), [tasks])
  const groupedManageTasks = useMemo(() => groupTasks(manageTasks), [manageTasks])

  const ensureLoggedInForManage = useCallback(async (): Promise<boolean> => {
    let uid = user?.id || userRef.current?.id
    if (!uid) {
      const ok = await signInWithWechat()
      if (!ok) {
        Taro.showModal({
          title: '无法编辑指标',
          content:
            '未获取到微信登录。\n\n请：\n1. 完全关闭小程序后重新打开\n2. 确认已部署 cloudfunctions/login、tasks（云端安装依赖）\n3. 检查 .env 中云环境 ID 与开发者工具所选环境一致',
          showCancel: false,
        })
        return false
      }
      uid = userRef.current?.id
    }
    if (!uid) {
      Taro.showModal({title: '无法编辑指标', content: '登录成功但未拿到用户 ID，请重开小程序', showCancel: false})
      return false
    }

    const session = await ensureCloudUserSession(uid)
    if (!session.ok) {
      Taro.showModal({
        title: '云开发未就绪',
        content: session.message || '请部署云函数后重试',
        showCancel: false,
      })
      return false
    }
    if (session.needsProfileRefresh) {
      await refreshUserProfile()
    }
    return true
  }, [user?.id, signInWithWechat, refreshUserProfile])

  const enterManageMode = useCallback(async () => {
    if (!(await ensureLoggedInForManage())) return
    setManageMode(true)
    Taro.setNavigationBarTitle({title: '打卡维度管理'})
    Taro.setNavigationBarColor({
      frontColor: '#000000',
      backgroundColor: TASK_MANAGE_THEME.headerBg,
    })
    await loadManageTasks()
  }, [loadManageTasks, ensureLoggedInForManage])

  const exitManageMode = useCallback(() => {
    setManageMode(false)
    setEditSheet({open: false})
    setPresetSheetOpen(false)
    setTemplateSheetOpen(false)
    Taro.setNavigationBarTitle({title: '今日打卡'})
    void loadData()
  }, [loadData])

  const refreshAfterManageChange = useCallback(async () => {
    await loadManageTasks()
    void loadData()
  }, [loadManageTasks, loadData])

  const showTaskMutationError = (title: string, message?: string) => {
    Taro.showModal({
      title,
      content: message || '操作失败，请部署 cloudfunctions/login、tasks 后重试',
      showCancel: false,
    })
  }

  const handleManageToggle = async (task: Task) => {
    if (!(await ensureLoggedInForManage())) return
    const result = await updateTaskEnabled(task.id, !task.enabled)
    if (!result.ok) {
      showTaskMutationError('无法切换开关', result.message)
      return
    }
    await refreshAfterManageChange()
    void loadData()
  }

  const handleManageRemove = (task: Task) => {
    Taro.showModal({
      title: '删除指标',
      content: `确认删除「${task.name}」？`,
      confirmText: '删除',
      confirmColor: '#FF3B30',
      success: async (res) => {
        if (!res.confirm) return
        if (!(await ensureLoggedInForManage())) return
        const result = await deleteTask(task.id)
        if (!result.ok) {
          showTaskMutationError('无法删除', result.message)
          return
        }
        Taro.showToast({title: '已删除', icon: 'success'})
        await refreshAfterManageChange()
        void loadData()
      },
    })
  }

  const openAddDimensionMenu = async () => {
    if (!(await ensureLoggedInForManage())) return
    openDimensionAddMenu({
      onApplyFullTemplate: () => setTemplateSheetOpen(true),
      onPickFromLibrary: () => setPresetSheetOpen(true),
      onCustomTask: () => setEditSheet({open: true}),
    })
  }

  const handleEditCategory = (category: string) => {
    promptRenameCategory(category, manageTasks, () => void refreshAfterManageChange(), (msg) =>
      showTaskMutationError('无法修改大类', msg),
    )
  }

  const handleRemoveCategory = (category: string) => {
    promptDeleteCategory(category, manageTasks, () => void refreshAfterManageChange(), (msg) =>
      showTaskMutationError('无法删除大类', msg),
    )
  }

  if (!currentChild) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center px-6">
        <div className="i-mdi-account-child text-8xl text-primary mb-6" />
        <p className="text-2xl font-bold text-foreground mb-3">还没有添加孩子</p>
        <p className="text-xl text-muted-foreground mb-8 text-center">添加孩子后开始每日打卡记录</p>
        <button
          type="button"
          className="bg-gradient-primary px-8 py-4 rounded-2xl text-2xl font-bold text-white flex items-center justify-center leading-none shadow-elegant"
          onClick={() => Taro.navigateTo({url: '/pages/child-setup/index'})}
        >
          添加第一个孩子
        </button>
      </div>
    )
  }

  const accentColor = currentChild.avatar_color

  const checkinProgress = useMemo(() => {
    const positive = tasks.filter((t) => !t.is_negative)
    const maxScore = positive.reduce((s, t) => s + getTaskMaxScore(t), 0)
    let doneCount = 0
    for (const t of tasks) {
      const r = taskRecords.get(t.id)
      if (!r) continue
      const s = r.score ?? 0
      if (t.scoring_rule.type === 'boolean') {
        if (r.raw_value?.checked) doneCount++
      } else if (s !== 0) doneCount++
    }
    const pct = maxScore > 0 ? Math.min(100, Math.round((todayScore / maxScore) * 100)) : 0
    return {maxScore, doneCount, total: tasks.length, pct}
  }, [tasks, taskRecords, todayScore])

  if (manageMode) {
    return (
      <div className="w-full overflow-hidden" style={{height: checkinPageH > 0 ? `${checkinPageH}px` : '100vh'}}>
        <TaskDimensionManagePanel
          childName={currentChild.name}
          groupedTasks={groupedManageTasks}
          loading={manageLoading}
          onBack={() => exitManageMode()}
          onAdd={() => void openAddDimensionMenu()}
          onEdit={(task) => setEditSheet({open: true, taskId: task.id})}
          onRemove={handleManageRemove}
          onToggle={(task) => void handleManageToggle(task)}
          onPublish={() => {
            Taro.showToast({title: '已发布', icon: 'success'})
            exitManageMode()
          }}
          onEditCategory={(category) => {
            void (async () => {
              if (!(await ensureLoggedInForManage())) return
              handleEditCategory(category)
            })()
          }}
          onRemoveCategory={(category) => {
            void (async () => {
              if (!(await ensureLoggedInForManage())) return
              handleRemoveCategory(category)
            })()
          }}
        />
        <TaskEditSheet
          open={editSheet.open}
          taskId={editSheet.taskId}
          initialCategory={editSheet.category}
          newCategory={editSheet.newCategory}
          childId={currentChild.id}
          accentColor={TASK_MANAGE_THEME.accent}
          onClose={() => setEditSheet({open: false})}
          onSaved={() => void refreshAfterManageChange()}
        />
        <PresetPickerSheet
          open={presetSheetOpen}
          accentColor={TASK_MANAGE_THEME.accent}
          onClose={() => setPresetSheetOpen(false)}
          onSaved={() => void refreshAfterManageChange()}
        />
        <FullTemplateApplySheet
          open={templateSheetOpen}
          accentColor={TASK_MANAGE_THEME.accent}
          onClose={() => setTemplateSheetOpen(false)}
          onSaved={() => void refreshAfterManageChange()}
        />
      </div>
    )
  }

  return (
    <div
      className="relative flex flex-col overflow-hidden bg-gradient-subtle w-full"
      style={{height: checkinPageH > 0 ? `${checkinPageH}px` : '100vh'}}
    >

      {/* ── 保存评级动画弹窗 ── */}
      {ratingLevel && (() => {
        const cfg = {
          cheer: {icon: 'i-mdi-arm-flex',      color: '#FF9800', label: '加油！',    sub: '每一步都算数，继续加油！', stars: 2},
          pass:  {icon: 'i-mdi-check-circle',  color: '#4CAF50', label: '合格',      sub: '不错哦，请继续坚持！',    stars: 3},
          great: {icon: 'i-mdi-star-circle',   color: '#F44336', label: '很不错',   sub: '太厉害了，棒棒哒！',       stars: 5},
        }[ratingLevel]
        const particles = Array.from({length: cfg.stars * 2}).map((_, i) => {
          const angle = (i / (cfg.stars * 2)) * 360
          const r = 55 + Math.random() * 25
          const px = Math.round(Math.cos((angle * Math.PI) / 180) * r)
          return {px, delay: i * 0.05}
        })
        return (
          <div
            className={`fixed inset-0 flex items-center justify-center ${ratingClosing ? '' : 'animate-rating-backdrop'}`}
            style={{zIndex: 999, background: 'rgba(0,0,0,0.45)', opacity: ratingClosing ? 0 : undefined, transition: ratingClosing ? 'opacity 0.3s' : undefined}}
          >
            <div className={`relative flex flex-col items-center gap-4 px-12 py-10 rounded-3xl shadow-2xl ${ratingClosing ? 'animate-rating-card-out' : 'animate-rating-card-in'}`}
              style={{background: 'hsl(var(--card))', minWidth: '260px'}}>
              {/* 粒子 */}
              {particles.map((p, i) => (
                <div
                  key={i}
                  className="absolute animate-rating-particle"
                  style={{'--px': `${p.px}px`, animationDelay: `${p.delay}s`, top: '42%', left: '50%'} as React.CSSProperties}
                >
                  <div className="i-mdi-star" style={{fontSize: 16, color: cfg.color}} />
                </div>
              ))}
              {/* 图标 */}
              <div className="animate-rating-star">
                <div className={`${cfg.icon} text-7xl`} style={{color: cfg.color}} />
              </div>
              {/* 主文字 */}
              <div className="animate-rating-text flex flex-col items-center gap-2">
                <span className="text-4xl font-bold" style={{color: cfg.color}}>{cfg.label}</span>
                <span className="text-xl text-muted-foreground">{cfg.sub}</span>
              </div>
            </div>
          </div>
        )
      })()}

      <div id="checkin-top-chrome" className="flex-shrink-0 ds-hero">
      <div id="checkin-hero-header" className="px-5 pt-4 pb-5">
        <div className="flex items-center gap-3 mb-3">
          <div
            className="w-11 h-11 rounded-xl bg-card border border-border flex items-center justify-center active:bg-muted"
            onClick={() => Taro.navigateBack()}
          >
            <div className="i-mdi-arrow-left text-xl text-foreground" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm text-muted-foreground">{formatDateCN(today)}</p>
            <p className="text-xl font-bold text-foreground truncate">{currentChild.name} · 今日打卡</p>
          </div>
          <div
            className="w-11 h-11 rounded-xl bg-card border border-border flex items-center justify-center"
            onClick={() => Taro.navigateTo({url: `/pages/child-setup/index?id=${currentChild.id}`})}
          >
            <div className="i-mdi-account-edit-outline text-xl text-foreground" />
          </div>
        </div>

        <div
          className="ds-card px-4 py-4"
          onClick={() => Taro.switchTab({url: '/pages/history/index'})}
        >
          <div className="flex items-center gap-4">
            <div className="relative w-14 h-14 flex-shrink-0">
              <div
                className="absolute inset-0 rounded-full"
                style={{
                  background: `conic-gradient(${accentColor} ${checkinProgress.pct}%, hsl(var(--muted)) ${checkinProgress.pct}%)`,
                }}
              />
              <div className="absolute inset-1 rounded-full bg-card flex items-center justify-center">
                <span className="text-sm font-bold" style={{color: accentColor}}>
                  {checkinProgress.pct}%
                </span>
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-end gap-1">
                <span className="text-4xl font-bold" style={{color: accentColor}}>
                  {todayScore}
                </span>
                <span className="text-base text-muted-foreground mb-1">分 · 今日</span>
              </div>
              <p className="text-sm text-muted-foreground">
                已完成 {checkinProgress.doneCount}/{checkinProgress.total} 项
              </p>
              <div className="h-1.5 rounded-full bg-muted mt-2 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{width: `${checkinProgress.pct}%`, background: accentColor}}
                />
              </div>
            </div>
            <div className="text-right flex-shrink-0">
              <p className="text-sm text-muted-foreground">本周</p>
              <p className="text-xl font-bold text-foreground">{weekScore}</p>
              {todayGameMinutes > 0 && (
                <p className="text-xs text-secondary mt-0.5">今日游戏 {todayGameMinutes} 分钟</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {villageMode && (
        <div className="mx-4 -mt-2 mb-2 px-4 py-3 rounded-2xl bg-white border-2 border-primary/40 shadow-card">
          <p className="text-sm font-bold text-primary">{NEWBIE_VILLAGE_TITLE} · 第 3 步</p>
          <p className="text-sm text-muted-foreground mt-1">
            给任意好习惯打开开关或加分，再点页面底部「完成首次打卡」查看演示
          </p>
        </div>
      )}
      </div>

      <ScrollView
        scrollY
        showScrollbar
        enableBackToTop
        className="px-4 w-full box-border flex-shrink-0"
        style={{
          height: checkinScrollH > 0 ? `${checkinScrollH}px` : '55vh',
          width: '100%',
        }}
      >
          <div style={{paddingTop: 8, paddingBottom: checkinListPadBottom}}>
            <div className="flex items-center justify-between my-3 px-1">
              <SectionPill iconClass="i-mdi-clipboard-check-outline text-lg">好习惯清单</SectionPill>
              <span className="text-sm text-muted-foreground">
                已开启 {tasks.length} 项
                {totalTaskCount > tasks.length ? ` · ${totalTaskCount - tasks.length} 项已关闭` : ''}
              </span>
            </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="i-mdi-loading text-4xl text-primary animate-spin" />
          </div>
        ) : (
          <>
            {groupedTasks.map(({category, tasks: catTasks}) => (
              <div key={category} className="mb-4">
                <div className="flex items-center gap-2 mb-3 mt-1">
                  <SectionPill
                    variant={
                      category === '特殊加分'
                        ? 'special'
                        : category === '负面行为'
                          ? 'destructive'
                          : 'default'
                    }
                    iconClass={category === '特殊加分' ? 'i-mdi-star text-lg' : undefined}
                  >
                    {category}
                  </SectionPill>
                  <span className="text-sm text-muted-foreground">{catTasks.length} 项</span>
                </div>
                {catTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    record={taskRecords.get(task.id)}
                    onUpdate={handleTaskUpdate}
                    accentColor={accentColor}
                  />
                ))}
              </div>
            ))}

            {tasks.length === 0 && (
              <div className="flex flex-col items-center py-12">
                <div className="i-mdi-clipboard-list-outline text-6xl text-muted-foreground mb-4" />
                <p className="text-xl text-muted-foreground">
                  {totalTaskCount > 0 ? '暂无已开启的打卡项' : '暂无打卡维度'}
                </p>
                <p className="text-base text-muted-foreground text-center px-4 mt-2">
                  {totalTaskCount > 0
                    ? `账号共有 ${totalTaskCount} 项，请在「管理维度」中打开开关`
                    : '点击下方「管理维度」添加指标'}
                </p>
              </div>
            )}

            {tasks.length > 0 && !villageMode && (
              <div className="mb-4 mt-2">
                <button
                  type="button"
                  className="w-full py-4 rounded-2xl text-xl font-medium text-muted-foreground border-2 border-border flex items-center justify-center leading-none"
                  onClick={handleReset}
                >
                  <div className="i-mdi-refresh text-2xl mr-2" />
                  重置今日记录
                </button>
              </div>
            )}
            <div aria-hidden style={{height: villageMode ? 16 : 24}} />
          </>
        )}
          </div>
      </ScrollView>

      {/* 底部固定按钮（闭环演示全屏时隐藏，避免与「完成首次打卡」重复） */}
      {!villageSuccess && (
        <PageStickyFooter id="checkin-bottom-bar">
          <div className="flex gap-3 w-full">
            {villageMode ? (
              <button
                type="button"
                disabled={saving}
                className="flex-1 rounded-2xl text-lg font-bold text-white flex items-center justify-center leading-none py-4"
                style={{
                  background: saving ? hexToRgba(accentColor, 0.5) : accentColor,
                  boxShadow: saving ? 'none' : `0 8px 24px -8px ${hexToRgba(accentColor, 0.45)}`,
                }}
                onClick={handleManualSave}
              >
                {saving ? '保存中...' : '完成首次打卡'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="flex-1 rounded-2xl text-lg font-bold flex items-center justify-center leading-none border-2 py-4"
                  style={{color: accentColor, borderColor: accentColor}}
                  onClick={() => void enterManageMode()}
                >
                  管理维度
                </button>
                <button
                  type="button"
                  disabled={saving}
                  className="flex-1 rounded-2xl text-lg font-bold text-white flex items-center justify-center leading-none py-4"
                  style={{
                    background: saving ? hexToRgba(accentColor, 0.5) : accentColor,
                    boxShadow: saving ? 'none' : `0 8px 24px -8px ${hexToRgba(accentColor, 0.45)}`,
                  }}
                  onClick={handleManualSave}
                >
                  {saving ? '保存中...' : '保存打卡'}
                </button>
              </>
            )}
          </div>
        </PageStickyFooter>
      )}

      <VillageFirstSuccessOverlay
        open={!!villageSuccess}
        payload={villageSuccess}
        onFinish={() => {
          const uid = user?.id
          if (!uid) {
            Taro.showToast({title: '请先登录', icon: 'none'})
            return
          }
          markTasksInitialized()
          setVillageSuccess(null)
          villageModeRef.current = false
          void refreshUserProfile().catch(() => {})
          finishNewbieVillageAndGoHome(uid)
        }}
      />
    </div>
  )
}

export default withRouteGuard(CheckinPage)
