import {supabase} from '@/client/supabase'
import {localDateStr} from '@/utils/date'
import type {
  Profile,
  UserRole,
  Child,
  Task,
  DailyRecord,
  TaskRecord,
  TaskRawValue,
  Achievement,
  ChildAchievement,
  Reward,
  RewardExchange,
  ScoringRule,
  GameTimeExchange,
  ReportConfig,
  Report,
  ReportSummary,
  CategoryScore,
  DailyScore,
  ReportHighlights,
} from './types'

export async function updateChildTotalPoints(id: string, points: number): Promise<boolean> {
  const {error} = await supabase.from('children').update({total_points: points}).eq('id', id)
  if (error) {
    console.error('updateChildTotalPoints error:', error)
    return false
  }
  return true
}

export async function getUserTaskSettings(userId: string, childId: string) {
  // 获取用户针对预设任务的覆盖配置 (user_id=userId, child_id=childId)
  const {data, error} = await supabase
    .from('tasks')
    .select('*')
    .eq('user_id', userId)
    .eq('child_id', childId)
  if (error) {
    console.error('getUserTaskSettings error:', error)
    return []
  }
  return Array.isArray(data) ? data : []
}

export async function createCustomTask(
  userId: string,
  childId: string,
  name: string,
  type: string,
  category: string,
  isNegative: boolean,
  scoringRule: ScoringRule,
): Promise<Task | null> {
  // 特殊加分属于用户级维度，child_id 设为 null，跨所有孩子共享
  const effectiveChildId = category === '特殊加分' ? null : childId
  const {data, error} = await supabase
    .from('tasks')
    .insert({
      user_id: userId,
      child_id: effectiveChildId,
      name,
      type,
      category,
      is_negative: isNegative,
      scoring_rule: scoringRule,
      enabled: true,
      is_preset: false,
    })
    .select()
    .maybeSingle()
  if (error) {
    console.error('createCustomTask error:', error)
    return null
  }
  return data
}

export async function updateTaskScoringRule(
  taskId: string,
  scoringRule: ScoringRule,
): Promise<boolean> {
  const {error} = await supabase.from('tasks').update({scoring_rule: scoringRule}).eq('id', taskId)
  if (error) {
    console.error('updateTaskScoringRule error:', error)
    return false
  }
  return true
}

export async function updateTask(
  taskId: string,
  fields: {name?: string; category?: string; scoring_rule?: ScoringRule; description?: string | null},
): Promise<boolean> {
  const {error} = await supabase.from('tasks').update(fields).eq('id', taskId)
  if (error) {
    console.error('updateTask error:', error)
    return false
  }
  return true
}


export async function clonePresetTaskForChild(
  userId: string,
  childId: string,
  presetTask: Task,
  enabled: boolean,
): Promise<Task | null> {
  const {data, error} = await supabase
    .from('tasks')
    .insert({
      user_id: userId,
      child_id: childId,
      name: presetTask.name,
      type: presetTask.type,
      category: presetTask.category,
      is_negative: presetTask.is_negative,
      scoring_rule: presetTask.scoring_rule,
      enabled,
      sort_order: presetTask.sort_order,
      is_preset: false,
    })
    .select()
    .maybeSingle()
  if (error) {
    console.error('clonePresetTaskForChild error:', error)
    return null
  }
  return data
}

export async function getRecentDailyRecords(
  childId: string,
  days: number,
): Promise<DailyRecord[]> {
  const startDate = new Date()
  startDate.setDate(startDate.getDate() - days + 1)
  const startStr = localDateStr(startDate)
  const {data, error} = await supabase
    .from('daily_records')
    .select('*')
    .eq('child_id', childId)
    .gte('record_date', startStr)
    .order('record_date', {ascending: true})
  if (error) {
    console.error('getRecentDailyRecords error:', error)
    return []
  }
  return Array.isArray(data) ? data : []
}

export async function unlockAchievement(
  childId: string,
  achievementId: string,
): Promise<boolean> {
  const {error} = await supabase
    .from('child_achievements')
    .insert({child_id: childId, achievement_id: achievementId})
  if (error) {
    if (error.code === '23505') return true // 已存在
    console.error('unlockAchievement error:', error)
    return false
  }
  return true
}

// 检查并解锁成就

export async function getRewards(userId: string, childId: string): Promise<Reward[]> {
  const {data, error} = await supabase
    .from('rewards')
    .select('*')
    .eq('user_id', userId)
    .or(`child_id.eq.${childId},child_id.is.null`)
    .eq('enabled', true)
    .order('points_cost', {ascending: true})
  if (error) {
    console.error('getRewards error:', error)
    return []
  }
  return Array.isArray(data) ? data : []
}

export async function getAllRewards(userId: string): Promise<Reward[]> {
  const {data, error} = await supabase
    .from('rewards')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', {ascending: false})
  if (error) {
    console.error('getAllRewards error:', error)
    return []
  }
  return Array.isArray(data) ? data : []
}

export async function createReward(
  userId: string,
  childId: string | null,
  name: string,
  description: string | null,
  pointsCost: number,
): Promise<Reward | null> {
  const {data, error} = await supabase
    .from('rewards')
    .insert({user_id: userId, child_id: childId || null, name, description: description || null, points_cost: pointsCost})
    .select()
    .maybeSingle()
  if (error) {
    console.error('createReward error:', error)
    return null
  }
  return data
}

export async function updateReward(
  id: string,
  updates: {name?: string; description?: string | null; points_cost?: number; enabled?: boolean},
): Promise<boolean> {
  const {error} = await supabase.from('rewards').update(updates).eq('id', id)
  if (error) {
    console.error('updateReward error:', error)
    return false
  }
  return true
}

export async function deleteReward(id: string): Promise<boolean> {
  const {error} = await supabase.from('rewards').delete().eq('id', id)
  if (error) {
    console.error('deleteReward error:', error)
    return false
  }
  return true
}

export async function exchangeReward(
  childId: string,
  rewardId: string,
  pointsCost: number,
  currentPoints: number,
): Promise<{success: boolean; message: string}> {
  if (currentPoints < pointsCost) {
    return {success: false, message: '积分不足，无法兑换'}
  }
  const {error} = await supabase.from('reward_exchanges').insert({
    child_id: childId,
    reward_id: rewardId,
    points_spent: pointsCost,
  })
  if (error) {
    console.error('exchangeReward error:', error)
    return {success: false, message: '兑换失败，请稍后再试'}
  }
  // 扣减积分
  await updateChildTotalPoints(childId, currentPoints - pointsCost)
  return {success: true, message: '兑换成功！'}
}

export async function getRewardExchanges(childId: string): Promise<RewardExchange[]> {
  const {data, error} = await supabase
    .from('reward_exchanges')
    .select('*, reward:rewards(*)')
    .eq('child_id', childId)
    .order('exchanged_at', {ascending: false})
    .limit(50)
  if (error) {
    console.error('getRewardExchanges error:', error)
    return []
  }
  return Array.isArray(data) ? data : []
}
export async function getRecentGameMinutes(
  childId: string,
  days: number,
): Promise<{date: string; minutes: number}[]> {
  const startDate = new Date()
  startDate.setDate(startDate.getDate() - days + 1)
  const startStr = localDateStr(startDate)
  const {data, error} = await supabase
    .from('game_time_exchanges')
    .select('exchange_date, minutes')
    .eq('child_id', childId)
    .gte('exchange_date', startStr)
    .order('exchange_date', {ascending: true})
  if (error) {
    console.error('getRecentGameMinutes error:', error)
    return []
  }
  // 按日期聚合
  const map = new Map<string, number>()
  ;(data || []).forEach((r: {exchange_date: string; minutes: number}) => {
    map.set(r.exchange_date, (map.get(r.exchange_date) ?? 0) + r.minutes)
  })
  return Array.from(map.entries()).map(([date, minutes]) => ({date, minutes}))
}

/** 获取本周（周一~周日）每日游戏时间（分钟） */
export async function getThisWeekGameMinutes(childId: string): Promise<{date: string; minutes: number}[]> {
  const now = new Date()
  const dayOfWeek = now.getDay() === 0 ? 6 : now.getDay() - 1
  const weekStart = new Date(now)
  weekStart.setDate(now.getDate() - dayOfWeek)
  const weekEnd = new Date(weekStart)
  weekEnd.setDate(weekStart.getDate() + 6)
  const {data, error} = await supabase
    .from('game_time_exchanges')
    .select('exchange_date, minutes')
    .eq('child_id', childId)
    .gte('exchange_date', localDateStr(weekStart))
    .lte('exchange_date', localDateStr(weekEnd))
    .order('exchange_date', {ascending: true})
  if (error) {
    console.error('getThisWeekGameMinutes error:', error)
    return []
  }
  const map = new Map<string, number>()
  ;(data || []).forEach((r: {exchange_date: string; minutes: number}) => {
    map.set(r.exchange_date, (map.get(r.exchange_date) ?? 0) + r.minutes)
  })
  return Array.from(map.entries()).map(([date, minutes]) => ({date, minutes}))
}
export async function exchangeGameTime(
  childId: string,
  minutes: number,
  currentPoints: number,
): Promise<{success: boolean; message: string; pointsAfter?: number}> {
  if (minutes <= 0) return {success: false, message: '请输入有效的分钟数'}
  if (currentPoints < minutes) return {success: false, message: `积分不足，还差 ${minutes - currentPoints} 分`}

  const pointsAfter = currentPoints - minutes
  const today = localDateStr()

  const {error} = await supabase.from('game_time_exchanges').insert({
    child_id: childId,
    minutes,
    points_spent: minutes,
    points_after: pointsAfter,
    exchange_date: today,
  })
  if (error) {
    console.error('exchangeGameTime insert error:', error)
    return {success: false, message: '兑换失败，请稍后再试'}
  }

  const ok = await updateChildTotalPoints(childId, pointsAfter)
  if (!ok) return {success: false, message: '积分更新失败，请稍后再试'}

  return {success: true, message: `成功兑换 ${minutes} 分钟游戏时间！`, pointsAfter}
}

// ==================== 游戏计时器 ====================

/** 启动某条兑换记录的倒计时（delayMin > 0 时延迟开始） */
export async function startExchangeTimer(id: string, delayMin = 0): Promise<boolean> {
  const startAt = new Date(Date.now() + delayMin * 60_000).toISOString()
  const {error} = await supabase
    .from('game_time_exchanges')
    .update({timer_started_at: startAt, timer_ended_at: null})
    .eq('id', id)
  if (error) {
    console.error('startExchangeTimer error:', error)
    return false
  }
  return true
}

/** 手动结束某条兑换记录的倒计时 */
export async function stopExchangeTimer(id: string): Promise<boolean> {
  const {error} = await supabase
    .from('game_time_exchanges')
    .update({timer_ended_at: new Date().toISOString()})
    .eq('id', id)
  if (error) {
    console.error('stopExchangeTimer error:', error)
    return false
  }
  return true
}

/**
 * 获取孩子当前正在计时的兑换记录（timer_started_at 非空 且 timer_ended_at 为空）
 * 只返回还未到期的记录
 */
export async function getActiveTimers(childId: string): Promise<GameTimeExchange[]> {
  const {data, error} = await supabase
    .from('game_time_exchanges')
    .select('*')
    .eq('child_id', childId)
    .not('timer_started_at', 'is', null)
    .is('timer_ended_at', null)
    .order('timer_started_at', {ascending: false})
  if (error) {
    console.error('getActiveTimers error:', error)
    return []
  }
  const now = Date.now()
  return (Array.isArray(data) ? data : []).filter((ex: GameTimeExchange) => {
    const started = new Date(ex.timer_started_at!).getTime()
    return now < started + ex.minutes * 60 * 1000
  })
}

/** 撤销游戏时间兑换记录，积分通过 syncChildRealPoints 重算 */
export async function deleteGameTimeExchange(id: string): Promise<boolean> {
  const {error} = await supabase.from('game_time_exchanges').delete().eq('id', id)
  if (error) {
    console.error('deleteGameTimeExchange error:', error)
    return false
  }
  return true
}

/** 撤销奖励兑换记录，积分通过 syncChildRealPoints 重算 */
export async function deleteRewardExchange(id: string): Promise<boolean> {
  const {error} = await supabase.from('reward_exchanges').delete().eq('id', id)
  if (error) {
    console.error('deleteRewardExchange error:', error)
    return false
  }
  return true
}

/** 历史兑换记录（倒序，最多 50 条） */
export async function getGameTimeExchanges(childId: string): Promise<GameTimeExchange[]> {
  const {data, error} = await supabase
    .from('game_time_exchanges')
    .select('*')
    .eq('child_id', childId)
    .order('created_at', {ascending: false})
    .limit(50)
  if (error) {
    console.error('getGameTimeExchanges error:', error)
    return []
  }
  return Array.isArray(data) ? data : []
}
export async function joinFamilyByCode(code: string, currentUserId: string): Promise<'success' | 'not_found' | 'already' | 'error'> {
  // 查找孩子
  const {data: child, error: findErr} = await supabase
    .from('children')
    .select('id, user_id, guardian_user_ids')
    .eq('share_code', code.toUpperCase().trim())
    .maybeSingle()
  if (findErr) {
    console.error('joinFamilyByCode find error:', findErr)
    return 'error'
  }
  if (!child) return 'not_found'
  // 已是主账号
  if (child.user_id === currentUserId) return 'already'
  // 已是守护人
  const guardians: string[] = child.guardian_user_ids ?? []
  if (guardians.includes(currentUserId)) return 'already'
  // 写入
  const newGuardians = [...guardians, currentUserId]
  const {error: updateErr} = await supabase
    .from('children')
    .update({guardian_user_ids: newGuardians})
    .eq('id', child.id)
  if (updateErr) {
    console.error('joinFamilyByCode update error:', updateErr)
    return 'error'
  }
  return 'success'
}
export async function getReportConfig(): Promise<ReportConfig | null> {
  const {data, error} = await supabase
    .from('report_configs')
    .select('*')
    .order('created_at', {ascending: true})
    .limit(1)
    .maybeSingle()
  if (error) {
    console.error('getReportConfig error:', error)
    return null
  }
  return data
}

/** 保存报告配置（无则插入，有则更新） */
export async function saveReportConfig(config: {
  id?: string
  child_ids: string[]
  period: 'weekly' | 'monthly'
  enabled: boolean
}): Promise<ReportConfig | null> {
  if (config.id) {
    const {data, error} = await supabase
      .from('report_configs')
      .update({child_ids: config.child_ids, period: config.period, enabled: config.enabled, updated_at: new Date().toISOString()})
      .eq('id', config.id)
      .select()
      .maybeSingle()
    if (error) { console.error('saveReportConfig error:', error); return null }
    return data
  }
  const {data, error} = await supabase
    .from('report_configs')
    .insert({child_ids: config.child_ids, period: config.period, enabled: config.enabled})
    .select()
    .maybeSingle()
  if (error) { console.error('saveReportConfig error:', error); return null }
  return data
}

/** 更新 last_generated_at */
export async function updateReportConfigLastGenerated(id: string): Promise<void> {
  await supabase.from('report_configs').update({last_generated_at: new Date().toISOString(), updated_at: new Date().toISOString()}).eq('id', id)
}

/** 生成报告数据并保存 */
export async function generateReport(
  childId: string,
  periodStart: string,
  periodEnd: string,
  reportType: 'manual' | 'weekly' | 'monthly',
): Promise<Report | null> {
  // 1. 读取 daily_records
  const {data: dailyRows} = await supabase
    .from('daily_records')
    .select('*')
    .eq('child_id', childId)
    .gte('record_date', periodStart)
    .lte('record_date', periodEnd)
    .order('record_date', {ascending: true})

  const dailyRecords: DailyRecord[] = Array.isArray(dailyRows) ? dailyRows : []

  // 2. 读取 task_records（同期）
  const recordIds = dailyRecords.map((r) => r.id)
  let taskRecords: TaskRecord[] = []
  if (recordIds.length > 0) {
    const {data: trRows} = await supabase
      .from('task_records')
      .select('*')
      .in('daily_record_id', recordIds)
    taskRecords = Array.isArray(trRows) ? trRows : []
  }

  // 3. 读取 game_time_exchanges
  const {data: gameRows} = await supabase
    .from('game_time_exchanges')
    .select('minutes')
    .eq('child_id', childId)
    .gte('exchange_date', periodStart)
    .lte('exchange_date', periodEnd)
  const gameMins = (Array.isArray(gameRows) ? gameRows : []).reduce((sum, r) => sum + (r.minutes ?? 0), 0)

  // 4. 读取 tasks（获取分类信息）
  const taskIds = [...new Set(taskRecords.map((r) => r.task_id))]
  let tasks: Task[] = []
  if (taskIds.length > 0) {
    const {data: tRows} = await supabase.from('tasks').select('id,name,category,is_negative,user_id,child_id,type,scoring_rule,default_scoring_rule,is_preset,sort_order,enabled,description').in('id', taskIds)
    tasks = Array.isArray(tRows) ? (tRows as Task[]) : []
  }

  // 5. 汇总统计
  const totalScore = dailyRecords.reduce((s, r) => s + (r.total_score ?? 0), 0)
  const summary: ReportSummary = {
    total_score: totalScore,
    checkin_days: dailyRecords.length,
    game_minutes: gameMins,
  }

  // 6. 每日得分趋势
  const daily_scores: DailyScore[] = dailyRecords.map((r) => ({date: r.record_date, score: r.total_score ?? 0}))

  // 7. 各维度得分
  const categoryMap = new Map<string, {total: number; count: number}>()
  for (const tr of taskRecords) {
    const task = tasks.find((t) => t.id === tr.task_id)
    if (!task) continue
    const cat = task.category || '其他'
    const entry = categoryMap.get(cat) ?? {total: 0, count: 0}
    entry.total += tr.score ?? 0
    entry.count += 1
    categoryMap.set(cat, entry)
  }
  const category_scores: CategoryScore[] = Array.from(categoryMap.entries()).map(([category, v]) => ({
    category,
    total_score: v.total,
    task_count: v.count,
  })).sort((a, b) => b.total_score - a.total_score)

  // 8. 亮点与待改进
  const taskScoreMap = new Map<string, {name: string; total: number; count: number}>()
  for (const tr of taskRecords) {
    const task = tasks.find((t) => t.id === tr.task_id)
    if (!task || task.is_negative) continue
    const entry = taskScoreMap.get(tr.task_id) ?? {name: task.name, total: 0, count: 0}
    entry.total += tr.score ?? 0
    entry.count += 1
    taskScoreMap.set(tr.task_id, entry)
  }
  const taskArr = Array.from(taskScoreMap.values())
  const best = taskArr.sort((a, b) => b.total - a.total)[0]
  const worst = taskArr.sort((a, b) => a.total - b.total)[0]

  // 特殊加分记录
  const specialIds = tasks.filter((t) => t.category === '特殊加分').map((t) => t.id)
  const specialRecords = taskRecords
    .filter((r) => specialIds.includes(r.task_id) && (r.score ?? 0) > 0)
    .map((r) => {
      const dr = dailyRecords.find((d) => d.id === r.daily_record_id)
      const task = tasks.find((t) => t.id === r.task_id)
      return {task_name: task?.name ?? '特殊加分', date: dr?.record_date ?? '', score: r.score ?? 0}
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)

  const highlights: ReportHighlights = {
    best_task: best?.name ?? null,
    best_score: best?.total ?? 0,
    worst_task: worst?.name ?? null,
    worst_score: worst?.total ?? 0,
    special_records: specialRecords,
  }

  // 9. 保存报告
  const {data, error} = await supabase
    .from('reports')
    .insert({
      child_id: childId,
      period_start: periodStart,
      period_end: periodEnd,
      report_type: reportType,
      summary,
      category_scores,
      daily_scores,
      highlights,
    })
    .select()
    .maybeSingle()

  if (error) { console.error('generateReport error:', error); return null }
  return data as Report
}

/** 获取报告列表（按孩子） */
export async function getReports(childId?: string): Promise<Report[]> {
  let query = supabase.from('reports').select('*').order('generated_at', {ascending: false}).limit(50)
  if (childId) query = query.eq('child_id', childId)
  const {data, error} = await query
  if (error) { console.error('getReports error:', error); return [] }
  return Array.isArray(data) ? (data as Report[]) : []
}

/** 获取单条报告详情 */
export async function getReport(id: string): Promise<Report | null> {
  const {data, error} = await supabase.from('reports').select('*').eq('id', id).maybeSingle()
  if (error) { console.error('getReport error:', error); return null }
  return data as Report | null
}

/** 删除报告 */
export async function deleteReport(id: string): Promise<boolean> {
  const {error} = await supabase.from('reports').delete().eq('id', id)
  if (error) { console.error('deleteReport error:', error); return false }
  return true
}

// ==================== 用户管理（仅管理员） ====================

/** 获取所有用户列表（通过 public_profiles 视图） */
export async function getAllProfiles(): Promise<Profile[]> {
  const {data, error} = await supabase
    .from('public_profiles')
    .select('*')
    .order('username', {ascending: true})
    .limit(200)
  if (error) {
    console.error('getAllProfiles error:', error)
    return []
  }
  return Array.isArray(data) ? (data as Profile[]) : []
}

/** 更新用户角色（仅管理员） */
export async function updateUserRole(userId: string, role: UserRole): Promise<boolean> {
  const {error} = await supabase
    .from('profiles')
    .update({role})
    .eq('id', userId)
  if (error) {
    console.error('updateUserRole error:', error)
    return false
  }
  return true
}

