/**
 * 微信云开发数据库 API
 * 替换原有的 Supabase 数据库操作
 */
import {db, callFunction} from '@/client/cloud'
import {normalizeStoredAvatarUrl, sanitizeAvatarForStorage} from '@/utils/cloudImage'
import {localDateStr, normalizeDateKey} from '@/utils/date'
import {normalizeTaskName, DUPLICATE_TASK_NAME_MESSAGE, userTaskNameKey} from '@/utils/taskNames'
import {
  normalizeGameTimeExchangeSettings,
  DEFAULT_GAME_TIME_EXCHANGE_SETTINGS,
} from '@/utils/gameTimeExchangeSettings'
import type {
  Profile,
  GameTimeExchangeSettings,
  UserRole,
  Child,
  Task,
  TaskType,
  DailyRecord,
  TaskRecord,
  TaskRawValue,
  Achievement,
  ChildAchievement,
  Reward,
  RewardExchange,
  GameTimeExchange,
  ScoringRule,
  ReportConfig,
  Report,
  ReportSummary,
  CategoryScore,
  DailyScore,
  ReportHighlights,
  PointTransfer,
  DimensionScheme,
  DimensionSchemeItem,
} from './types'

/** CloudBase 返回 _id 字段，统一映射为 id */
function toId<T extends {id?: string}>(doc: any): T {
  if (!doc) return doc
  return {...doc, id: doc._id || doc.id} as T
}

function toIds<T extends {id?: string}>(docs: any[]): T[] {
  return docs.map((d) => toId<T>(d))
}

/** 小程序端云数据库单次 get 上限为 20 条（设 limit(100) 也只会返回 20） */
const CLIENT_DB_PAGE_SIZE = 20
const CLIENT_DB_MAX_PAGES = 100

/** 分页拉取集合数据（须 orderBy + 按 20 条翻页，否则会卡在仅显示 20 项） */
async function fetchAllCollectionWhere<T extends {id?: string}>(
  collection: string,
  where: Record<string, unknown>,
): Promise<T[]> {
  const out: T[] = []
  let skip = 0
  for (let page = 0; page < CLIENT_DB_MAX_PAGES; page++) {
    const res = await db()
      .collection(collection)
      .where(where)
      .orderBy('_id', 'asc')
      .skip(skip)
      .limit(CLIENT_DB_PAGE_SIZE)
      .get()
    const batch = toIds<T>(res.data || [])
    out.push(...batch)
    if (batch.length < CLIENT_DB_PAGE_SIZE) break
    skip += CLIENT_DB_PAGE_SIZE
  }
  return out
}

async function fetchAllDailyRecordsInRange(
  childId: string,
  startDate: string,
  endDate: string,
): Promise<DailyRecord[]> {
  const _ = db().command
  const list = await fetchAllCollectionWhere<DailyRecord>('daily_records', {
    child_id: childId,
    record_date: _.gte(startDate).and(_.lte(endDate)),
  })
  return list.map((r) => ({...r, record_date: normalizeDateKey(r.record_date)}))
}

async function fetchAllGameExchangesInRange(
  childId: string,
  startDate: string,
  endDate: string,
): Promise<GameTimeExchange[]> {
  const _ = db().command
  const list = await fetchAllCollectionWhere<GameTimeExchange>('game_time_exchanges', {
    child_id: childId,
    exchange_date: _.gte(startDate).and(_.lte(endDate)),
  })
  return list.map((r) => ({...r, exchange_date: normalizeDateKey(r.exchange_date)}))
}

/** 按任务打卡明细校正每日总分（total_score 未同步时仍以实际打卡为准） */
async function enrichDailyRecordsWithActualScores(records: DailyRecord[]): Promise<DailyRecord[]> {
  if (records.length === 0) return records
  const ids = records.map((r) => r.id).filter(Boolean)
  const taskRecords = await fetchTaskRecordsByDailyIds(ids)
  const sumByDailyId = new Map<string, number>()
  for (const tr of taskRecords) {
    sumByDailyId.set(
      tr.daily_record_id,
      (sumByDailyId.get(tr.daily_record_id) ?? 0) + (tr.score ?? 0),
    )
  }
  return records.map((rec) => {
    const taskSum = sumByDailyId.get(rec.id) ?? 0
    const total = taskSum > 0 ? taskSum : (rec.total_score ?? 0)
    return total !== rec.total_score ? {...rec, total_score: total} : rec
  })
}

async function fetchTaskRecordsByDailyIds(dailyIds: string[]): Promise<TaskRecord[]> {
  if (dailyIds.length === 0) return []
  const _ = db().command
  const out: TaskRecord[] = []
  for (let i = 0; i < dailyIds.length; i += 20) {
    const chunk = dailyIds.slice(i, i + 20)
    const batch = await fetchAllCollectionWhere<TaskRecord>('task_records', {
      daily_record_id: _.in(chunk),
    })
    out.push(...batch)
  }
  return out
}

/** 合并同日多条 daily_records + task_records，得到权威总分与按 task 去重后的明细 */
function mergeDayDailyAndRecords(
  dailies: DailyRecord[],
  allRecords: TaskRecord[],
): {daily: DailyRecord | null; records: TaskRecord[]} {
  if (dailies.length === 0) return {daily: null, records: []}

  const dailyIds = new Set(dailies.map((d) => d.id))
  const dayRecords = allRecords.filter((r) => dailyIds.has(r.daily_record_id))

  const recordsByDaily = new Map<string, number>()
  for (const r of dayRecords) {
    recordsByDaily.set(r.daily_record_id, (recordsByDaily.get(r.daily_record_id) ?? 0) + 1)
  }

  const primary =
    dailies.find((d) => (recordsByDaily.get(d.id) ?? 0) > 0) ??
    dailies.reduce((a, b) => ((b.updated_at || '') > (a.updated_at || '') ? b : a))

  const mergedByTask = new Map<string, TaskRecord>()
  for (const r of dayRecords) {
    const prev = mergedByTask.get(r.task_id)
    if (!prev || Math.abs(r.score ?? 0) >= Math.abs(prev.score ?? 0)) {
      mergedByTask.set(r.task_id, r)
    }
  }
  const records = Array.from(mergedByTask.values())
  const taskSum = sumTaskRecordScores(records)
  // 有明细时以任务分之和为准，避免 daily_records.total_score 陈旧（如显示 23 而实际 21）
  const total = records.length > 0 ? taskSum : (primary.total_score ?? 0)

  return {
    daily: {...primary, total_score: total},
    records,
  }
}

export function sumTaskRecordScores(records: TaskRecord[]): number {
  return records.reduce((s, r) => s + (r.score ?? 0), 0)
}

/** 仅保留当前打卡页已开启维度的记录（排除已关闭/已删维度残留 +2 分等情况） */
export function scopeDayDetailsToCheckinTasks(
  merged: {daily: DailyRecord | null; records: TaskRecord[]},
  enabledTaskIds: string[],
): {daily: DailyRecord | null; records: TaskRecord[]} {
  if (enabledTaskIds.length === 0) {
    return {daily: merged.daily ? {...merged.daily, total_score: 0} : null, records: []}
  }
  const allowed = new Set(enabledTaskIds)
  const records = merged.records.filter((r) => allowed.has(r.task_id))
  const total = sumTaskRecordScores(records)
  if (!merged.daily) return {daily: null, records}
  return {daily: {...merged.daily, total_score: total}, records}
}

/** 选定某日主 daily_record（有 task_records 的优先，否则取最近更新） */
async function resolvePrimaryDailyRecord(
  childId: string,
  date: string,
): Promise<{primary: DailyRecord | null; all: DailyRecord[]}> {
  const dateKey = normalizeDateKey(date)
  const all = await fetchAllCollectionWhere<DailyRecord>('daily_records', {
    child_id: childId,
    record_date: dateKey,
  })
  if (all.length === 0) return {primary: null, all: []}

  const ids = all.map((d) => d.id)
  const taskRecords = await fetchTaskRecordsByDailyIds(ids)
  const {daily} = mergeDayDailyAndRecords(
    all.map((d) => ({...d, record_date: dateKey})),
    taskRecords,
  )
  return {primary: daily, all: all.map((d) => ({...d, record_date: dateKey}))}
}

function aggregateGameMinutesByDate(rows: {exchange_date: string; minutes?: number}[]): {date: string; minutes: number}[] {
  const map = new Map<string, number>()
  for (const r of rows) {
    const date = normalizeDateKey(r.exchange_date)
    if (!date) continue
    map.set(date, (map.get(date) ?? 0) + (r.minutes ?? 0))
  }
  return Array.from(map.entries())
    .map(([date, minutes]) => ({date, minutes}))
    .sort((a, b) => a.date.localeCompare(b.date))
}

function getThisWeekDateRange(): {start: string; end: string} {
  const now = new Date()
  const dayOfWeek = now.getDay() === 0 ? 6 : now.getDay() - 1
  const weekStart = new Date(now)
  weekStart.setDate(now.getDate() - dayOfWeek)
  const weekEnd = new Date(weekStart)
  weekEnd.setDate(weekStart.getDate() + 6)
  return {start: localDateStrForDate(weekStart), end: localDateStrForDate(weekEnd)}
}

// ==================== Profile ====================

export async function getProfile(userId: string): Promise<Profile | null> {
  const res = await db().collection('profiles').doc(userId).get()
  return toId<Profile>(res.data)
}

export async function getGameTimeExchangeSettings(
  userId: string,
): Promise<GameTimeExchangeSettings> {
  try {
    const res = await db().collection('profiles').doc(userId).get()
    const raw = res.data?.game_time_exchange_settings
    return normalizeGameTimeExchangeSettings(raw ?? DEFAULT_GAME_TIME_EXCHANGE_SETTINGS)
  } catch {
    return DEFAULT_GAME_TIME_EXCHANGE_SETTINGS
  }
}

export async function saveGameTimeExchangeSettings(
  userId: string,
  settings: GameTimeExchangeSettings,
): Promise<{ok: boolean; message?: string}> {
  const normalized = normalizeGameTimeExchangeSettings(settings)
  try {
    await db().collection('profiles').doc(userId).update({
      data: {
        game_time_exchange_settings: normalized,
        updated_at: new Date().toISOString(),
      },
    })
    return {ok: true}
  } catch (err) {
    console.error('saveGameTimeExchangeSettings error:', err)
    return {ok: false, message: '保存失败，请稍后重试'}
  }
}

// ==================== 孩子管理 ====================

export async function getChildren(userId: string): Promise<Child[]> {
  try {
    const _ = db().command
    const [ownedRes, guardianRes] = await Promise.all([
      db().collection('children').where({user_id: userId}).orderBy('created_at', 'asc').get(),
      db().collection('children').where({guardian_user_ids: userId}).orderBy('created_at', 'asc').get(),
    ])
    const map = new Map<string, Child>()
    for (const doc of [...(ownedRes.data || []), ...(guardianRes.data || [])]) {
      const c = toId<Child>(doc)
      if (!c.id) continue
      const avatar_url = normalizeStoredAvatarUrl(c.avatar_url)
      map.set(c.id, avatar_url !== c.avatar_url ? {...c, avatar_url} : c)
    }
    return Array.from(map.values())
  } catch {
    return []
  }
}

export async function createChild(
  userId: string,
  name: string,
  avatarColor: string,
  avatarUrl?: string | null,
): Promise<Child | null> {
  try {
    const now = new Date().toISOString()
    const shareCode = Math.random().toString(36).slice(2, 8).toUpperCase()
    const res = await db().collection('children').add({
      data: {
        user_id: userId,
        name,
        avatar_color: avatarColor,
        avatar_url: sanitizeAvatarForStorage(avatarUrl ?? null),
        total_points: 0,
        guardian_user_ids: [],
        share_code: shareCode,
        created_at: now,
      },
    })
    const storedAvatar = sanitizeAvatarForStorage(avatarUrl ?? null)
    return {
      id: res._id,
      user_id: userId,
      name,
      avatar_color: avatarColor,
      avatar_url: storedAvatar,
      total_points: 0,
      guardian_user_ids: [],
      share_code: shareCode,
      created_at: now,
    } as Child
  } catch (err) {
    console.error('createChild error:', err)
    return null
  }
}

export async function updateChild(childId: string, updates: Partial<Pick<Child, 'name' | 'avatar_color' | 'avatar_url'>>): Promise<boolean> {
  try {
    const data: any = {updated_at: new Date().toISOString()}
    if (updates.name !== undefined) data.name = updates.name
    if (updates.avatar_color !== undefined) data.avatar_color = updates.avatar_color
    if (updates.avatar_url !== undefined) {
      data.avatar_url = sanitizeAvatarForStorage(updates.avatar_url)
    }
    await db().collection('children').doc(childId).update({data})
    return true
  } catch {
    return false
  }
}

export async function deleteChild(childId: string): Promise<boolean> {
  try {
    await db().collection('children').doc(childId).remove()
    return true
  } catch {
    return false
  }
}

function generateShareCode(): string {
  return Math.random().toString(36).slice(2, 8).toUpperCase()
}

export async function getChildShareCode(childId: string): Promise<string | null> {
  try {
    const res = await db().collection('children').doc(childId).get()
    const code = toId<Child>(res.data)?.share_code
    return code ? String(code).trim().toUpperCase() : null
  } catch {
    return null
  }
}

/** 主账号获取或补全孩子的 6 位邀请码（旧数据可能无 share_code） */
export async function ensureChildShareCode(
  childId: string,
  ownerUserId: string,
): Promise<string | null> {
  try {
    const res = await db().collection('children').doc(childId).get()
    const child = toId<Child>(res.data)
    if (!child || child.user_id !== ownerUserId) return null

    const existing = child.share_code ? String(child.share_code).trim().toUpperCase() : ''
    if (/^[A-Z0-9]{6}$/.test(existing)) return existing

    let code = generateShareCode()
    for (let i = 0; i < 8; i++) {
      const dup = await db().collection('children').where({share_code: code}).limit(1).get()
      if (!dup.data?.length) break
      code = generateShareCode()
    }

    await db()
      .collection('children')
      .doc(childId)
      .update({
        data: {
          share_code: code,
          updated_at: new Date().toISOString(),
        },
      })
    return code
  } catch (err) {
    console.error('ensureChildShareCode error:', err)
    return null
  }
}

export async function removeGuardian(childId: string, guardianId: string): Promise<boolean> {
  try {
    const _ = db().command
    await db().collection('children').doc(childId).update({
      data: {guardian_user_ids: _.pull(guardianId)}
    })
    return true
  } catch {
    return false
  }
}

// ==================== 任务管理 ====================

/** 是否启用（缺省 enabled 视为开启，避免云库旧数据在打卡页被隐藏） */
export function isTaskEnabledForCheckin(task: Pick<Task, 'enabled'>): boolean {
  return task.enabled !== false
}

function mapCloudTaskRow(row: Record<string, unknown>): Task {
  const task = toId<Task>({
    ...row,
    _id: row._id ?? row.id,
    is_preset: row.is_preset === true,
  })
  return {...task, enabled: isTaskEnabledForCheckin(task)}
}

export type CloudUserSession = {
  ok: boolean
  userId: string
  openid?: string
  message?: string
  /** 本地 profile.id 与云端 canonicalId 不一致，需 refreshUserProfile */
  needsProfileRefresh?: boolean
}

/**
 * 维度增删改前确认：wx 会话有效、login 云函数可用、拿到云端 profile._id。
 * 云函数写库只认 OPENID，不依赖本地 user.id，但本地 id 不一致会导致列表/重名校验错乱。
 */
export async function ensureCloudUserSession(localUserId: string): Promise<CloudUserSession> {
  const openRes = await callFunction('login', {action: 'getOpenId'}, {timeoutMs: 12000})
  if (!openRes.ok) {
    return {
      ok: false,
      userId: localUserId,
      message:
        (openRes.message as string) ||
        '无法调用 login 云函数。请在开发者工具部署 cloudfunctions/login（云端安装依赖）',
    }
  }

  const profile = openRes.profile as {_id?: string} | undefined
  const cloudProfileId = profile?._id || ''
  if (!cloudProfileId) {
    return {
      ok: false,
      userId: localUserId,
      message: '云函数未返回用户档案，请重新部署 cloudfunctions/login',
    }
  }

  let canonicalId = cloudProfileId
  const listRes = await callFunction('login', {action: 'listMyTasks'}, {timeoutMs: 15000})
  if (listRes.ok && typeof listRes.userId === 'string' && listRes.userId) {
    canonicalId = listRes.userId
  }

  return {
    ok: true,
    userId: canonicalId,
    openid: typeof openRes.openid === 'string' ? openRes.openid : undefined,
    needsProfileRefresh: !localUserId || canonicalId !== localUserId,
  }
}

/** 轻量云会话校验（仅 getOpenId，避免套用方案时再拉 listMyTasks 导致串联超时） */
export async function ensureCloudSessionMinimal(): Promise<{ok: boolean; message?: string}> {
  const openRes = await callFunction('login', {action: 'getOpenId'}, {timeoutMs: 25000})
  if (!openRes.ok) {
    return {ok: false, message: (openRes.message as string) || '云函数 login 不可用'}
  }
  if (!(openRes.profile as {_id?: string} | undefined)?._id) {
    return {ok: false, message: '云函数未返回用户档案'}
  }
  return {ok: true}
}

/** 经云函数读取指标（绕过客户端 tasks 集合「仅创建者可读」导致读不到云函数写入的记录） */
async function fetchUserTasksViaCloud(): Promise<{
  userId: string
  tasks: Task[]
  repaired?: number
} | null> {
  const cloud = await callFunction('login', {action: 'listMyTasks'}, {timeoutMs: 15000})
  if (!cloud.ok || !Array.isArray(cloud.tasks)) {
    return null
  }
  const userId = String(cloud.userId || '')
  const tasks = (cloud.tasks as Record<string, unknown>[])
    .filter((t) => t.is_preset !== true)
    .map(mapCloudTaskRow)
    .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999))
  return {userId, tasks, repaired: cloud.repaired as number | undefined}
}

/** 客户端分页拉取用户全部自有指标 */
async function fetchAllUserTasksFromClient(userId: string): Promise<Task[]> {
  const list = await fetchAllCollectionWhere<Task & {is_preset?: boolean}>('tasks', {
    user_id: userId,
  })
  return list
    .filter((t) => t.is_preset !== true)
    .map((t) => ({...t, enabled: isTaskEnabledForCheckin(t)}))
    .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999))
}

/** 合并云函数与客户端结果，避免只读到前 100 条或权限导致漏项 */
function mergeUserTasksById(cloudTasks: Task[], clientTasks: Task[]): Task[] {
  const map = new Map<string, Task>()
  for (const t of cloudTasks) map.set(t.id, t)
  for (const t of clientTasks) {
    if (!map.has(t.id)) map.set(t.id, t)
  }
  return Array.from(map.values()).sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999))
}

/** 用户全部自有指标（不按孩子过滤，用于维度管理 / 打卡列表） */
export async function getAllUserTasksForUser(userId: string): Promise<Task[]> {
  if (!userId) return []

  let clientTasks: Task[] = []
  try {
    clientTasks = await fetchAllUserTasksFromClient(userId)
  } catch (err) {
    console.warn('[getAllUserTasksForUser] client fetch failed:', err)
  }

  const fromCloud = await fetchUserTasksViaCloud()
  if (fromCloud) {
    if (fromCloud.userId && fromCloud.userId !== userId) {
      console.warn('[getAllUserTasksForUser] profile._id 与本地 user.id 不一致', {
        localUserId: userId,
        cloudUserId: fromCloud.userId,
      })
    }
    const merged = mergeUserTasksById(fromCloud.tasks, clientTasks)
    if (clientTasks.length > fromCloud.tasks.length) {
      console.info('[getAllUserTasksForUser] 合并客户端补全', {
        cloud: fromCloud.tasks.length,
        client: clientTasks.length,
        merged: merged.length,
      })
    }
    return merged
  }

  return clientTasks
}

export type UserTasksDiagnostic = {
  userId: string
  clientTasks: Array<{id: string; name: string; category: string; enabled: boolean; child_id: string | null}>
  clientCount: number
  clientEnabledCount: number
  cloudOk: boolean
  cloudMessage?: string
  cloudUserId?: string
  cloudCount?: number
  repaired?: number
  cloudTasks?: Array<{id: string; name: string; category: string; enabled: unknown; child_id: unknown}>
}

/** 仅客户端直连数据库（用于诊断对比） */
async function fetchUserTasksClientOnly(userId: string): Promise<Task[]> {
  try {
    const list = await fetchAllCollectionWhere<Task & {is_preset?: boolean}>('tasks', {user_id: userId})
    return list
      .filter((t) => t.is_preset !== true)
      .map((t) => ({...t, enabled: isTaskEnabledForCheckin(t)}))
  } catch {
    return []
  }
}

export type CloudFunctionTestResult = {
  env: string
  loginPing: {ok: boolean; message: string; detail?: string}
  tasksPing: {ok: boolean; message: string; detail?: string}
  pointsPing: {ok: boolean; message: string; detail?: string}
  getOpenId: {ok: boolean; message: string; hasProfile: boolean}
  getPresetCatalog: {ok: boolean; message: string; presetCount: number}
  listMyTasks: {ok: boolean; message: string; taskCount: number}
  batchAddDryRun: {ok: boolean; message: string}
  summary: string
}

/** 逐项测试云函数是否部署且 action 是否可用（开发调试用，暂无页面入口） */
export async function testCloudFunctions(): Promise<CloudFunctionTestResult> {
  const env = process.env.TARO_APP_CLOUD_ENV || '(未配置)'

  const loginPing = await callFunction('login', {action: 'ping'}, {timeoutMs: 10000})
  const loginPingOk = !!loginPing.ok
  const loginPingMsg = loginPingOk
    ? `正常 v${(loginPing.version as string) || '?'}，支持 ${((loginPing.actions as string[]) || []).length} 个 action`
    : (loginPing.message as string) || '调用失败'

  const tasksPing = await callFunction('tasks', {action: 'ping'}, {timeoutMs: 10000})
  const tasksPingOk = !!tasksPing.ok
  const tasksPingMsg = tasksPingOk
    ? `正常 v${(tasksPing.version as string) || '?'}`
    : (tasksPing.message as string) || '调用失败或未部署'

  const pointsPing = await callFunction('points', {action: 'ping'}, {timeoutMs: 10000})
  const pointsPingOk = !!pointsPing.ok
  const pointsPingMsg = pointsPingOk
    ? `正常 v${(pointsPing.version as string) || '?'}，支持 ${((pointsPing.actions as string[]) || []).join(', ')}`
    : (pointsPing.message as string) || '调用失败或未部署（请上传 cloudfunctions/points）'

  const openIdRes = await callFunction('login', {action: 'getOpenId'}, {timeoutMs: 10000})
  const getOpenIdOk = !!openIdRes.ok && !!openIdRes.profile
  const getOpenIdMsg = getOpenIdOk
    ? `profile._id=${((openIdRes.profile as {_id?: string})?._id || '').slice(0, 8)}…`
    : (openIdRes.message as string) || '无 profile（需部署最新 login）'

  const catalogRes = await callFunction('login', {action: 'getPresetCatalog'}, {timeoutMs: 15000})
  const catalogOk = !!catalogRes.ok && Array.isArray(catalogRes.tasks)
  const presetCount = catalogOk ? (catalogRes.tasks as unknown[]).length : 0
  const catalogMsg = catalogOk
    ? `返回 ${presetCount} 个预设`
    : (catalogRes.message as string) || '失败（可能未部署 getPresetCatalog 或数据库无预设）'

  const listRes = await callFunction('login', {action: 'listMyTasks'}, {timeoutMs: 15000})
  const listOk = !!listRes.ok
  const taskCount = listOk
    ? Number(listRes.total) ||
      (Array.isArray(listRes.tasks) ? listRes.tasks.length : 0) ||
      0
    : 0
  const listMsg = listOk
    ? `共 ${taskCount} 个自有指标${listRes.repaired ? `，修复 ${listRes.repaired} 条` : ''}`
    : (listRes.message as string) || '失败'

  const batchProbe = await callFunction(
    'login',
    {action: 'batchAddUserTasks', preset_ids: []},
    {timeoutMs: 10000},
  )
  const batchActionExists =
    batchProbe.ok === false &&
    ((batchProbe.message as string) || '').includes('请至少选择')
  const batchUnknown = ((batchProbe.message as string) || '').includes('未知操作')
  const batchMsg = batchActionExists
    ? 'batchAddUserTasks 已部署（空列表校验正常）'
    : batchUnknown
      ? '未部署最新 login（缺少 batchAddUserTasks）'
      : (batchProbe.message as string) || '状态未知'

  const allCoreOk =
    loginPingOk && getOpenIdOk && catalogOk && listOk && batchActionExists && pointsPingOk
  const summary = allCoreOk
    ? '云函数链路正常（含积分互送 points）'
    : !loginPingOk
      ? 'login 云函数不可用：请部署 cloudfunctions/login'
      : !pointsPingOk
        ? 'points 云函数不可用：请部署 cloudfunctions/points（积分互送依赖）'
        : batchUnknown
          ? 'login 版本过旧：请重新上传部署 login'
          : !catalogOk
            ? 'getPresetCatalog 失败：检查 login 部署与 tasks 集合权限'
            : '部分云函数异常，见上方明细'

  return {
    env,
    loginPing: {ok: loginPingOk, message: loginPingMsg},
    tasksPing: {ok: tasksPingOk, message: tasksPingMsg},
    pointsPing: {ok: pointsPingOk, message: pointsPingMsg},
    getOpenId: {ok: getOpenIdOk, message: getOpenIdMsg, hasProfile: getOpenIdOk},
    getPresetCatalog: {ok: catalogOk, message: catalogMsg, presetCount},
    listMyTasks: {ok: listOk, message: listMsg, taskCount},
    batchAddDryRun: {ok: batchActionExists, message: batchMsg},
    summary,
  }
}

/** 对比客户端与云函数拉取的指标，用于确认新增是否写入云库 */
export async function diagnoseUserTasks(userId: string): Promise<UserTasksDiagnostic> {
  const clientOnly = await fetchUserTasksClientOnly(userId)
  const fromCloud = await fetchUserTasksViaCloud()

  if (!fromCloud) {
    return {
      userId,
      clientTasks: clientOnly.map((t) => ({
        id: t.id,
        name: t.name,
        category: t.category,
        enabled: isTaskEnabledForCheckin(t),
        child_id: t.child_id,
      })),
      clientCount: clientOnly.length,
      clientEnabledCount: clientOnly.filter((t) => isTaskEnabledForCheckin(t)).length,
      cloudOk: false,
      cloudMessage: '云函数 listMyTasks 不可用，请部署 cloudfunctions/login',
    }
  }

  const cloudTasks = fromCloud.tasks.map((t) => ({
    id: t.id,
    name: t.name,
    category: t.category,
    enabled: isTaskEnabledForCheckin(t),
    child_id: t.child_id,
  }))

  return {
    userId,
    clientTasks: clientOnly.map((t) => ({
      id: t.id,
      name: t.name,
      category: t.category,
      enabled: isTaskEnabledForCheckin(t),
      child_id: t.child_id,
    })),
    clientCount: clientOnly.length,
    clientEnabledCount: clientOnly.filter((t) => isTaskEnabledForCheckin(t)).length,
    cloudOk: true,
    cloudUserId: fromCloud.userId,
    cloudCount: fromCloud.tasks.length,
    cloudTasks,
    repaired: fromCloud.repaired,
    cloudMessage:
      clientOnly.length === fromCloud.tasks.length
        ? '云库与客户端直连记录数一致'
        : `云库 ${fromCloud.tasks.length} 条，客户端直连仅 ${clientOnly.length} 条（打卡页已改走云函数读取）`,
  }
}

/** 打卡页指标：全局维度（child_id 为空）+ 当前孩子专属维度 */
export async function getTasksForUser(userId: string, childId: string): Promise<Task[]> {
  const all = await getAllUserTasksForUser(userId)
  if (!childId) return all
  return all.filter(
    (t) => t.is_preset || t.child_id == null || t.child_id === childId,
  )
}

/** 孩子维度管理页：该孩子打卡生效的自定义指标（全局共用 + 该孩子专属，与打卡页一致） */
export async function getTasksForChildManage(userId: string, childId: string): Promise<Task[]> {
  const all = await getAllUserTasksForUser(userId)
  if (!childId) return []
  return all.filter(
    (t) =>
      !t.is_preset &&
      (t.child_id == null || t.child_id === '' || t.child_id === childId),
  )
}

/** 确保云库中存在全局预设任务库（不写入用户账号） */
export async function ensureGlobalPresets(): Promise<void> {
  try {
    const count = await db().collection('tasks').where({is_preset: true}).count()
    if (count.total === 0) {
      await callFunction('dbInit', {action: 'seedPresets'})
    }
  } catch (err) {
    console.error('ensureGlobalPresets error:', err)
  }
}

/** 获取系统预设指标目录（供引导页勾选） */
export async function getPresetCatalog(): Promise<Task[]> {
  const cloud = await callFunction('login', {action: 'getPresetCatalog'}, {timeoutMs: 15000})
  if (cloud.ok && Array.isArray(cloud.tasks)) {
    return (cloud.tasks as Record<string, unknown>[])
      .map((row) => mapCloudTaskRow({...row, is_preset: true}))
      .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999))
  }
  await ensureGlobalPresets()
  try {
    const res = await db()
      .collection('tasks')
      .where({is_preset: true})
      .get()
    return toIds<Task>(res.data || []).sort(
      (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999),
    )
  } catch (err) {
    console.error('getPresetCatalog error:', err)
    return []
  }
}

async function batchAddPresetsViaCloud(
  presetIds: string[],
  markInitialized: boolean,
): Promise<{ok: boolean; message?: string; added?: number; count?: number}> {
  const result = await callFunction(
    'login',
    {
      action: 'batchAddUserTasks',
      preset_ids: presetIds,
      mark_initialized: markInitialized,
    },
    {timeoutMs: 20000},
  )
  if (result.ok) {
    return {
      ok: true,
      added: (result.added as number) ?? (result.count as number) ?? 0,
      count: (result.count as number) ?? (result.added as number) ?? 0,
    }
  }
  return {ok: false, message: (result.message as string) || '云函数添加失败'}
}

function presetTaskKey(task: {name: string}): string {
  return userTaskNameKey(task.name)
}

async function userHasDuplicateTaskName(
  userId: string,
  name: string,
  excludeTaskId?: string,
): Promise<boolean> {
  const tasks = await getAllUserTasksForUser(userId)
  const key = normalizeTaskName(name)
  return tasks.some((t) => t.id !== excludeTaskId && normalizeTaskName(t.name) === key)
}

/** 用户已拥有的指标名称键，用于去重 */
export async function getUserOwnedTaskKeys(userId: string): Promise<Set<string>> {
  try {
    const tasks = await fetchAllCollectionWhere<{name: string; is_preset?: boolean}>('tasks', {
      user_id: userId,
    }).then((list) => list.filter((t) => t.is_preset !== true))
    return new Set(tasks.map((t) => presetTaskKey(t)))
  } catch {
    return new Set()
  }
}

/** 将勾选的预设克隆为用户自有任务，并标记引导完成 */
export async function completeTaskOnboarding(
  userId: string,
  selectedPresetIds: string[],
): Promise<{ok: boolean; message?: string; count?: number}> {
  if (!selectedPresetIds.length) {
    return {ok: false, message: '请至少选择一个打卡指标'}
  }
  try {
    const profile = await getProfile(userId)
    if (profile?.tasks_initialized) {
      return {ok: true, count: 0, message: '已完成设置'}
    }

    const cloud = await batchAddPresetsViaCloud(selectedPresetIds, true)
    if (cloud.ok) {
      return {ok: true, count: cloud.count ?? cloud.added ?? 0}
    }
    return {ok: false, message: cloud.message || '保存失败，请重试'}
  } catch (err) {
    console.error('completeTaskOnboarding error:', err)
    return {ok: false, message: '保存失败，请重试'}
  }
}

/**
 * 重置新用户引导状态（测试用）
 * @param clearTasks 是否清空已选打卡维度，以便完整重走选维度流程
 */
export async function resetOnboardingForTest(
  userId: string,
  clearTasks = true,
): Promise<{ok: boolean; message?: string}> {
  try {
    if (clearTasks) {
      const res = await db()
        .collection('tasks')
        .where({user_id: userId, is_preset: false})
        .get()
      for (const doc of res.data || []) {
        await db().collection('tasks').doc(doc._id).remove()
      }
    }
    await db().collection('profiles').doc(userId).update({
      data: {tasks_initialized: false, updated_at: new Date().toISOString()},
    })
    return {ok: true}
  } catch (err) {
    console.error('resetOnboardingForTest error:', err)
    return {ok: false, message: '重置失败'}
  }
}

/** 从推荐库追加指标（已初始化用户） */
export async function addPresetsToUser(
  userId: string,
  selectedPresetIds: string[],
): Promise<{ok: boolean; message?: string; added?: number}> {
  if (!selectedPresetIds.length) {
    return {ok: false, message: '请至少选择一个指标'}
  }
  if (!userId) {
    return {ok: false, message: '请先登录'}
  }
  try {
    const cloud = await batchAddPresetsViaCloud(selectedPresetIds, false)
    if (cloud.ok) {
      return {ok: true, added: cloud.added ?? cloud.count ?? 0}
    }
    return {ok: false, message: cloud.message || '添加失败，请重试'}
  } catch (err) {
    console.error('addPresetsToUser error:', err)
    return {ok: false, message: '添加失败，请重试'}
  }
}

export async function updateChildTotalPoints(id: string, points: number): Promise<boolean> {
  try {
    await db().collection('children').doc(id).update({data: {total_points: points}})
    return true
  } catch (err) {
    console.error('updateChildTotalPoints error:', err)
    return false
  }
}

export async function getUserTaskSettings(userId: string, childId: string): Promise<Task[]> {
  try {
    const res = await db()
      .collection('tasks')
      .where({user_id: userId, child_id: childId})
      .get()
    return toIds<Task>(res.data || [])
  } catch (err) {
    console.error('getUserTaskSettings error:', err)
    return []
  }
}

function formatDbError(err: unknown): string {
  const e = err as {errMsg?: string; message?: string; errCode?: number}
  const code = e.errCode != null ? `（错误码 ${e.errCode}）` : ''
  const raw = e?.errMsg || e?.message || ''
  if (raw.includes('permission') || raw.includes('权限')) {
    return `云数据库无写入权限${code}，将尝试云函数保存`
  }
  return (raw || '写入失败') + code
}

/** 与推荐库克隆任务完全一致的写入字段 */
function buildUserTaskAddData(
  userId: string,
  trimmedName: string,
  type: string,
  trimmedCategory: string,
  isNegative: boolean,
  scoringRule: ScoringRule,
  description?: string | null,
  childId?: string | null,
) {
  const rule = sanitizeScoringRuleForDb(scoringRule)
  const now = new Date().toISOString()
  const effectiveChildId =
    trimmedCategory === '特殊加分' ? null : childId?.trim() ? childId.trim() : null
  return {
    name: trimmedName,
    type: type as TaskType,
    category: trimmedCategory,
    is_negative: isNegative,
    scoring_rule: rule,
    default_scoring_rule: rule,
    description: description?.trim() ? description.trim() : null,
    sort_order: 999,
    user_id: userId,
    child_id: effectiveChildId,
    enabled: true,
    is_preset: false,
    created_at: now,
  }
}

function sanitizeScoringRuleForDb(rule: ScoringRule): ScoringRule {
  if (rule.type === 'countable' && rule.max_score === null) {
    const {max_score: _, ...rest} = rule
    return rest as ScoringRule
  }
  return rule
}

function isDbPermissionError(msg: string): boolean {
  const m = msg.toLowerCase()
  return m.includes('permission') || m.includes('权限') || m.includes('-502003')
}

function isTimeoutError(msg: string): boolean {
  const m = msg.toLowerCase()
  return m.includes('timeout') || m.includes('timed out') || m === 'timeout'
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error(`${label}超时（${ms / 1000}s）`)), ms)
    }),
  ])
}

/** 仅调用 tasks 云函数一次，避免多函数串联导致长时间 timeout */
async function createCustomTaskViaCloud(
  name: string,
  type: string,
  category: string,
  isNegative: boolean,
  scoringRule: ScoringRule,
  description?: string | null,
  childId?: string | null,
): Promise<{ok: boolean; task?: Task; message?: string}> {
  const rule = sanitizeScoringRuleForDb(scoringRule)
  const effectiveChildId =
    category === '特殊加分' ? '' : childId?.trim() ? childId.trim() : ''
  const payload = {
    action: 'createUserTask',
    name,
    type,
    category,
    is_negative: isNegative,
    scoring_rule: rule,
    description: description ?? '',
    child_id: effectiveChildId,
  }
  const errors: string[] = []
  for (const fnName of ['login', 'tasks', 'dbInit'] as const) {
    const result = await callFunction(fnName, payload, {timeoutMs: 15000})
    if (result.ok && result.task) {
      return {ok: true, task: toId<Task>(result.task as Record<string, unknown>)}
    }
    const msg = (result.message as string) || ''
    errors.push(`${fnName}: ${msg || '无返回'}`)
  }
  return {
    ok: false,
    message: `所有云函数均失败：\n${errors.join('\n')}\n\n请确认已部署 cloudfunctions/login、tasks、dbInit（上传并部署：云端安装依赖）`,
  }
}

async function ensureTasksInitializedFlag(userId: string): Promise<void> {
  try {
    const profile = await getProfile(userId)
    if (profile && !profile.tasks_initialized) {
      await db().collection('profiles').doc(userId).update({
        data: {tasks_initialized: true, updated_at: new Date().toISOString()},
      })
    }
  } catch (err) {
    console.warn('ensureTasksInitializedFlag:', err)
  }
}

async function createCustomTaskOnClient(
  userId: string,
  trimmedName: string,
  type: string,
  trimmedCategory: string,
  isNegative: boolean,
  scoringRule: ScoringRule,
  description?: string | null,
  childId?: string | null,
): Promise<Task> {
  const data = buildUserTaskAddData(
    userId,
    trimmedName,
    type,
    trimmedCategory,
    isNegative,
    scoringRule,
    description,
    childId,
  )
  const res = await withTimeout(
    db().collection('tasks').add({data}),
    8000,
    '写入数据库',
  )
  if (!res._id) {
    throw new Error('数据库未返回记录 ID')
  }
  void ensureTasksInitializedFlag(userId)
  return toId<Task>({_id: res._id, ...data})
}

export async function createCustomTask(
  userId: string,
  childId: string,
  name: string,
  type: string,
  category: string,
  isNegative: boolean,
  scoringRule: ScoringRule,
  description?: string | null,
): Promise<Task | null> {
  const result = await createCustomTaskResult(
    userId,
    childId,
    name,
    type,
    category,
    isNegative,
    scoringRule,
    description,
  )
  return result.ok ? result.task ?? null : null
}

/** 创建自定义指标（带明确成败信息） */
export async function createCustomTaskResult(
  userId: string,
  childId: string,
  name: string,
  type: string,
  category: string,
  isNegative: boolean,
  scoringRule: ScoringRule,
  description?: string | null,
): Promise<{ok: boolean; task?: Task; message?: string}> {
  if (!userId) {
    return {ok: false, message: '请先登录'}
  }

  const session = await ensureCloudUserSession(userId)
  if (!session.ok) {
    return {ok: false, message: session.message || '云开发未就绪'}
  }
  const effectiveUserId = session.userId
  const trimmedName = name.trim()
  const trimmedCategory = category.trim()
  if (!trimmedName) return {ok: false, message: '请输入指标名称'}
  if (!trimmedCategory) return {ok: false, message: '请选择或确认维度大类'}
  const owned = await getAllUserTasksForUser(effectiveUserId)
  const scopeTasks =
    childId?.trim() && trimmedCategory !== '特殊加分'
      ? owned.filter((t) => t.child_id === childId)
      : owned.filter((t) => t.child_id == null)
  const dupKey = normalizeTaskName(trimmedName)
  if (scopeTasks.some((t) => normalizeTaskName(t.name) === dupKey)) {
    return {ok: false, message: DUPLICATE_TASK_NAME_MESSAGE}
  }

  const cloud = await createCustomTaskViaCloud(
    trimmedName,
    type,
    trimmedCategory,
    isNegative,
    scoringRule,
    description,
    childId,
  )
  if (cloud.ok && cloud.task) {
    void ensureTasksInitializedFlag(effectiveUserId)
    return {ok: true, task: mapCloudTaskRow(cloud.task as Record<string, unknown>)}
  }

  let clientErr = cloud.message || ''
  try {
    const task = await createCustomTaskOnClient(
      effectiveUserId,
      trimmedName,
      type,
      trimmedCategory,
      isNegative,
      scoringRule,
      description,
      childId,
    )
    return {ok: true, task}
  } catch (err) {
    const errMsg = formatDbError(err)
    clientErr = clientErr ? `${clientErr}; ${errMsg}` : errMsg
    console.error('[createCustomTask] client failed:', errMsg, err)
  }

  const cloudMsg = cloud.message || ''
  const parts: string[] = []
  if (clientErr) parts.push(`直连数据库：${clientErr}`)
  if (cloudMsg) parts.push(`云函数：${cloudMsg}`)
  if (isTimeoutError(clientErr) || isTimeoutError(cloudMsg)) {
    parts.push('请确认开发者工具已选择正确云环境，并部署 cloudfunctions/login 与 tasks')
  }
  if (cloudMsg.includes('未找到') || cloudMsg.includes('未知操作')) {
    parts.push('请右键 cloudfunctions/login、tasks → 上传并部署：云端安装依赖')
  }

  return {
    ok: false,
    message: parts.join('\n') || '保存失败',
  }
}

export async function updateTaskScoringRule(taskId: string, scoringRule: ScoringRule): Promise<boolean> {
  try {
    await db().collection('tasks').doc(taskId).update({data: {scoring_rule: scoringRule}})
    return true
  } catch (err) {
    console.error('updateTaskScoringRule error:', err)
    return false
  }
}

/** 指标增删改统一走云函数（客户端直连 tasks 集合常因权限失败） */
async function taskActionViaCloud(
  payload: Record<string, unknown>,
): Promise<{ok: boolean; message?: string}> {
  const errors: string[] = []
  for (const fnName of ['login', 'tasks', 'dbInit'] as const) {
    const result = await callFunction(fnName, payload, {timeoutMs: 15000})
    if (result.ok) {
      return {ok: true}
    }
    const msg = (result.message as string) || ''
    errors.push(`${fnName}: ${msg || '无返回'}`)
  }
  return {
    ok: false,
    message: `所有云函数均失败：\n${errors.join('\n')}\n\n请确认已部署 cloudfunctions/login、tasks、dbInit（上传并部署：云端安装依赖）`,
  }
}

async function updateTaskViaCloud(
  taskId: string,
  fields: {name?: string; category?: string; scoring_rule?: ScoringRule; description?: string | null},
): Promise<{ok: boolean; message?: string}> {
  const rule = fields.scoring_rule ? sanitizeScoringRuleForDb(fields.scoring_rule) : undefined
  const payload: Record<string, unknown> = {
    action: 'updateUserTask',
    task_id: taskId,
  }
  if (fields.name !== undefined) payload.name = fields.name
  if (fields.category !== undefined) payload.category = fields.category
  if (rule) payload.scoring_rule = rule
  if (fields.description !== undefined) payload.description = fields.description ?? ''

  return taskActionViaCloud(payload)
}

export async function updateTask(
  taskId: string,
  fields: {name?: string; category?: string; scoring_rule?: ScoringRule; description?: string | null},
): Promise<{ok: boolean; message?: string}> {
  const sessionProbe = await callFunction('login', {action: 'getOpenId'}, {timeoutMs: 8000})
  if (!sessionProbe.ok) {
    return {ok: false, message: (sessionProbe.message as string) || '云函数不可用，请部署 login'}
  }

  if (fields.name !== undefined) {
    try {
      const taskRes = await db().collection('tasks').doc(taskId).get()
      const ownerId = (taskRes.data as {user_id?: string} | undefined)?.user_id
      if (ownerId && (await userHasDuplicateTaskName(ownerId, fields.name, taskId))) {
        return {ok: false, message: DUPLICATE_TASK_NAME_MESSAGE}
      }
    } catch (err) {
      console.warn('[updateTask] duplicate precheck failed:', err)
    }
  }

  const cloud = await updateTaskViaCloud(taskId, fields)
  if (cloud.ok) return cloud

  try {
    const data: Record<string, unknown> = {}
    if (fields.name !== undefined) data.name = fields.name
    if (fields.category !== undefined) data.category = fields.category
    if (fields.scoring_rule !== undefined) data.scoring_rule = sanitizeScoringRuleForDb(fields.scoring_rule)
    if (fields.description !== undefined) data.description = fields.description
    await withTimeout(
      db().collection('tasks').doc(taskId).update({data}),
      8000,
      '更新数据库',
    )
    return {ok: true}
  } catch (err) {
    const clientErr = formatDbError(err)
    console.error('[updateTask] client failed:', clientErr, err)
    const msg = cloud.message || clientErr || '保存失败'
    return {ok: false, message: msg}
  }
}

export async function clonePresetTaskForChild(
  userId: string,
  childId: string,
  presetTask: Task,
  enabled: boolean,
): Promise<Task | null> {
  try {
    const now = new Date().toISOString()
    const rule = sanitizeScoringRuleForDb(presetTask.scoring_rule)
    const defaultRule = presetTask.default_scoring_rule
      ? sanitizeScoringRuleForDb(presetTask.default_scoring_rule)
      : rule
    const res = await db().collection('tasks').add({
      data: {
        user_id: userId,
        child_id: childId,
        name: presetTask.name,
        type: presetTask.type,
        category: presetTask.category,
        is_negative: presetTask.is_negative,
        scoring_rule: rule,
        default_scoring_rule: defaultRule,
        description: presetTask.description ?? null,
        enabled,
        sort_order: presetTask.sort_order,
        is_preset: false,
        created_at: now,
      },
    })
    return toId<Task>({
      _id: res._id,
      user_id: userId,
      child_id: childId,
      name: presetTask.name,
      type: presetTask.type,
      category: presetTask.category,
      is_negative: presetTask.is_negative,
      scoring_rule: rule,
      default_scoring_rule: defaultRule,
      description: presetTask.description ?? null,
      enabled,
      sort_order: presetTask.sort_order,
      is_preset: false,
      created_at: now,
    })
  } catch (err) {
    console.error('clonePresetTaskForChild error:', err)
    return null
  }
}

/** @deprecated 请使用 completeTaskOnboarding；此处仅保证全局预设库存在 */
export async function initUserTasks(_userId: string): Promise<boolean> {
  try {
    await ensureGlobalPresets()
    return true
  } catch (err) {
    console.error('initUserTasks error:', err)
    return false
  }
}

export async function updateTaskEnabled(
  taskId: string,
  enabled: boolean,
): Promise<{ok: boolean; message?: string}> {
  const sessionProbe = await callFunction('login', {action: 'getOpenId'}, {timeoutMs: 8000})
  if (!sessionProbe.ok) {
    return {ok: false, message: (sessionProbe.message as string) || '云函数不可用，请部署 login'}
  }

  const cloud = await taskActionViaCloud({
    action: 'setTaskEnabled',
    task_id: taskId,
    enabled,
  })
  if (cloud.ok) return cloud

  try {
    await db().collection('tasks').doc(taskId).update({data: {enabled}})
    return {ok: true}
  } catch (err) {
    return {ok: false, message: cloud.message || formatDbError(err)}
  }
}

export async function deleteTask(taskId: string): Promise<{ok: boolean; message?: string}> {
  const sessionProbe = await callFunction('login', {action: 'getOpenId'}, {timeoutMs: 8000})
  if (!sessionProbe.ok) {
    return {ok: false, message: (sessionProbe.message as string) || '云函数不可用，请部署 login'}
  }

  const cloud = await taskActionViaCloud({
    action: 'deleteUserTask',
    task_id: taskId,
  })
  if (cloud.ok) return cloud

  try {
    await db().collection('tasks').doc(taskId).remove()
    return {ok: true}
  } catch (err) {
    return {ok: false, message: cloud.message || formatDbError(err)}
  }
}

// ==================== 每日打卡记录 ====================

export async function getDailyRecord(childId: string, date: string): Promise<DailyRecord | null> {
  const {daily} = await getDailyRecordWithDetails(childId, date)
  return daily
}

/**
 * 今日打卡页：合并同日记录 → 删除已关闭维度的残留 task_records → 按明细重算并回写 total_score
 */
export async function getDailyRecordWithDetailsForCheckin(
  childId: string,
  date: string,
  enabledTaskIds: string[],
): Promise<{daily: DailyRecord | null; records: TaskRecord[]}> {
  const dateKey = normalizeDateKey(date)
  const dailies = await fetchAllCollectionWhere<DailyRecord>('daily_records', {
    child_id: childId,
    record_date: dateKey,
  })
  if (dailies.length === 0) return {daily: null, records: []}

  const allRecords = await fetchTaskRecordsByDailyIds(dailies.map((d) => d.id))
  const allowed = new Set(enabledTaskIds)
  for (const r of allRecords) {
    if (!allowed.has(r.task_id)) {
      await deleteTaskRecord(r.daily_record_id, r.task_id)
    }
  }
  const kept = allRecords.filter((r) => allowed.has(r.task_id))
  const merged = mergeDayDailyAndRecords(
    dailies.map((d) => ({...d, record_date: dateKey})),
    kept,
  )
  const scoped = scopeDayDetailsToCheckinTasks(merged, enabledTaskIds)
  if (scoped.daily) {
    await upsertDailyRecord(childId, dateKey, scoped.daily.total_score)
  }
  return scoped
}

/**
 * 某日打卡汇总：合并可能存在的多条 daily_records，并拉全量 task_records（避免 limit 20 与主从记录不一致）
 */
export type DailyRecordDetailsOptions = {
  /** 传入时仅统计这些已开启打卡维度（今日首页/打卡页用） */
  enabledTaskIds?: string[]
}

export async function getDailyRecordWithDetails(
  childId: string,
  date: string,
  options?: DailyRecordDetailsOptions,
): Promise<{daily: DailyRecord | null; records: TaskRecord[]}> {
  try {
    const dateKey = normalizeDateKey(date)
    const dailies = await fetchAllCollectionWhere<DailyRecord>('daily_records', {
      child_id: childId,
      record_date: dateKey,
    })
    if (dailies.length === 0) return {daily: null, records: []}

    const allRecords = await fetchTaskRecordsByDailyIds(dailies.map((d) => d.id))
    const merged = mergeDayDailyAndRecords(
      dailies.map((d) => ({...d, record_date: dateKey})),
      allRecords,
    )
    if (options?.enabledTaskIds?.length) {
      return scopeDayDetailsToCheckinTasks(merged, options.enabledTaskIds)
    }
    return merged
  } catch (err) {
    console.error('getDailyRecordWithDetails error:', err)
    return {daily: null, records: []}
  }
}

export async function getWeekTotalScore(childId: string): Promise<number> {
  try {
    const {start, end} = getThisWeekDateRange()
    const dailies = await fetchAllDailyRecordsInRange(childId, start, end)
    if (dailies.length === 0) return 0

    const byDate = new Map<string, DailyRecord[]>()
    for (const d of dailies) {
      const key = normalizeDateKey(d.record_date)
      const arr = byDate.get(key) || []
      arr.push(d)
      byDate.set(key, arr)
    }

    const allRecords = await fetchTaskRecordsByDailyIds(dailies.map((d) => d.id))
    let sum = 0
    for (const dayDailies of byDate.values()) {
      const {daily} = mergeDayDailyAndRecords(dayDailies, allRecords)
      sum += daily?.total_score ?? 0
    }
    return sum
  } catch {
    return 0
  }
}

export async function getThisWeekDailyRecords(childId: string): Promise<DailyRecord[]> {
  try {
    const {start, end} = getThisWeekDateRange()
    const records = await fetchAllDailyRecordsInRange(childId, start, end)
    return enrichDailyRecordsWithActualScores(records)
  } catch (err) {
    console.error('getThisWeekDailyRecords error:', err)
    return []
  }
}

// ==================== 任务打卡记录 ====================

export async function getTaskRecords(dailyRecordId: string): Promise<TaskRecord[]> {
  if (!dailyRecordId) return []
  try {
    return await fetchAllCollectionWhere<TaskRecord>('task_records', {
      daily_record_id: dailyRecordId,
    })
  } catch {
    return []
  }
}

export async function upsertDailyRecord(
  childId: string,
  date: string,
  totalScore: number,
): Promise<DailyRecord | null> {
  try {
    const dateKey = normalizeDateKey(date)
    const {primary, all} = await resolvePrimaryDailyRecord(childId, dateKey)
    const now = new Date().toISOString()

    if (primary) {
      await db().collection('daily_records').doc(primary.id).update({
        data: {total_score: totalScore, updated_at: now},
      })
      // 删除同日无明细的重复 daily_records，避免首页/本周分重复累计
      const taskRecords = await fetchTaskRecordsByDailyIds(all.map((d) => d.id))
      const idsWithTasks = new Set(taskRecords.map((r) => r.daily_record_id))
      for (const d of all) {
        if (d.id === primary.id) continue
        if (!idsWithTasks.has(d.id)) {
          await db().collection('daily_records').doc(d.id).remove()
        }
      }
      return {...primary, total_score: totalScore, updated_at: now}
    }

    const res = await db().collection('daily_records').add({
      data: {
        child_id: childId,
        record_date: dateKey,
        total_score: totalScore,
        created_at: now,
        updated_at: now,
      },
    })
    return {
      id: res._id,
      child_id: childId,
      record_date: dateKey,
      total_score: totalScore,
      created_at: now,
      updated_at: now,
    } as DailyRecord
  } catch (e) {
    console.error('upsertDailyRecord error:', e)
    return null
  }
}

export type TaskRecordMeta = {
  name: string
  category: string
}

export async function upsertTaskRecord(
  dailyRecordId: string,
  taskId: string,
  rawValue: TaskRawValue,
  score: number,
  scoringRuleSnapshot?: ScoringRule | null,
  taskMeta?: TaskRecordMeta | null,
): Promise<TaskRecord | null> {
  try {
    const existing = await db()
      .collection('task_records')
      .where({daily_record_id: dailyRecordId, task_id: taskId})
      .limit(1)
      .get()
    const now = new Date().toISOString()
    const patch: Record<string, unknown> = {
      raw_value: rawValue,
      score: Math.round(score),
      scoring_rule_snapshot: scoringRuleSnapshot ?? null,
      updated_at: now,
    }
    if (taskMeta?.name) {
      patch.task_name_snapshot = taskMeta.name
      patch.task_category_snapshot = taskMeta.category
    }
    if (existing.data?.length) {
      const doc = existing.data[0]
      await db().collection('task_records').doc(doc._id).update({data: patch})
      return {
        ...doc,
        ...patch,
        id: doc._id,
        daily_record_id: dailyRecordId,
        task_id: taskId,
      } as TaskRecord
    }
    const res = await db().collection('task_records').add({
      data: {
        daily_record_id: dailyRecordId,
        task_id: taskId,
        raw_value: rawValue,
        score: Math.round(score),
        scoring_rule_snapshot: scoringRuleSnapshot ?? null,
        task_name_snapshot: taskMeta?.name ?? null,
        task_category_snapshot: taskMeta?.category ?? null,
        created_at: now,
        updated_at: now,
      },
    })
    return {
      id: res._id,
      daily_record_id: dailyRecordId,
      task_id: taskId,
      raw_value: rawValue,
      score: Math.round(score),
      scoring_rule_snapshot: scoringRuleSnapshot ?? null,
      task_name_snapshot: taskMeta?.name ?? null,
      task_category_snapshot: taskMeta?.category ?? null,
      created_at: now,
      updated_at: now,
    } as TaskRecord
  } catch (e) {
    console.error('upsertTaskRecord error:', e)
    return null
  }
}

export async function deleteDailyRecord(childId: string, date: string): Promise<boolean> {
  try {
    const res = await db()
      .collection('daily_records')
      .where({child_id: childId, record_date: date})
      .get()
    for (const doc of res.data || []) {
      await db().collection('daily_records').doc(doc._id).remove()
    }
    return true
  } catch {
    return false
  }
}

export async function deleteTaskRecord(dailyRecordId: string, taskId: string): Promise<boolean> {
  try {
    const res = await db()
      .collection('task_records')
      .where({daily_record_id: dailyRecordId, task_id: taskId})
      .get()
    for (const doc of res.data || []) {
      await db().collection('task_records').doc(doc._id).remove()
    }
    return true
  } catch {
    return false
  }
}

export async function getMonthDailyRecords(
  childId: string,
  year: number,
  month: number,
): Promise<DailyRecord[]> {
  try {
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`
    const lastDay = new Date(year, month, 0).getDate()
    const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
    const records = await fetchAllDailyRecordsInRange(childId, startDate, endDate)
    const enriched = await enrichDailyRecordsWithActualScores(records)
    return enriched.sort((a, b) => a.record_date.localeCompare(b.record_date))
  } catch (err) {
    console.error('getMonthDailyRecords error:', err)
    return []
  }
}

/** 按 ID 列表批量查询任务（用于历史打卡页面） */
export async function getTasksByIds(taskIds: string[]): Promise<Task[]> {
  const unique = [...new Set(taskIds.filter(Boolean))]
  if (unique.length === 0) return []
  try {
    const _ = db().command
    const out: Task[] = []
    for (let i = 0; i < unique.length; i += CLIENT_DB_PAGE_SIZE) {
      const chunk = unique.slice(i, i + CLIENT_DB_PAGE_SIZE)
      const res = await db()
        .collection('tasks')
        .where({_id: _.in(chunk)})
        .get()
      out.push(...toIds<Task>(res.data || []))
    }
    return out
  } catch {
    return []
  }
}

export async function checkAndUnlockAchievements(
  childId: string,
  totalPoints: number,
  weekScore: number,
  streakDays: number,
): Promise<Achievement[]> {
  const allAchievements = await getAllAchievements()
  const unlockedAchievements = await getChildAchievements(childId)
  const unlockedIds = new Set(unlockedAchievements.map((a) => a.achievement_id))
  const newlyUnlocked: Achievement[] = []
  const toUnlockIds: string[] = []

  for (const achievement of allAchievements) {
    if (unlockedIds.has(achievement.id)) continue
    let shouldUnlock = false
    if (achievement.condition_type === 'total_points' && totalPoints >= achievement.condition_value) {
      shouldUnlock = true
    } else if (achievement.condition_type === 'weekly_score' && weekScore >= achievement.condition_value) {
      shouldUnlock = true
    } else if (achievement.condition_type === 'streak_days' && streakDays >= achievement.condition_value) {
      shouldUnlock = true
    }
    if (shouldUnlock) {
      toUnlockIds.push(achievement.id)
      newlyUnlocked.push(achievement)
    }
  }

  if (toUnlockIds.length > 0) {
    const now = new Date().toISOString()
    for (const aid of toUnlockIds) {
      await db().collection('child_achievements').add({
        data: {child_id: childId, achievement_id: aid, unlocked_at: now}
      })
    }
  }

  return newlyUnlocked
}

export async function getStreakDays(childId: string): Promise<number> {
  try {
    const res = await db()
      .collection('daily_records')
      .where({child_id: childId})
      .orderBy('record_date', 'desc')
      .limit(60)
      .get()
    const data = res.data || []
    if (!data.length) return 0

    const today = localDateStr()
    let streak = 0
    const checkDate = new Date(today)

    for (let i = 0; i < 60; i++) {
      const dateStr = localDateStrForDate(checkDate)
      const hasRecord = data.some((r: any) => r.record_date === dateStr)
      if (hasRecord) {
        streak++
        checkDate.setDate(checkDate.getDate() - 1)
      } else {
        break
      }
    }
    return streak
  } catch {
    return 0
  }
}

// ==================== 游戏时间 ====================

export async function getTodayGameMinutes(childId: string): Promise<number> {
  try {
    const today = localDateStr()
    const _ = db().command
    const res = await db()
      .collection('game_time_exchanges')
      .where({child_id: childId, exchange_date: today})
      .get()
    if (!res.data?.length) return 0
    return (res.data as GameTimeExchange[]).reduce((sum, r) => sum + (r.minutes || 0), 0)
  } catch {
    return 0
  }
}

export async function getWeekTotalGameMinutes(childId: string): Promise<number> {
  try {
    const now = new Date()
    const dayOfWeek = now.getDay()
    const monday = new Date(now)
    monday.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1))
    const mondayStr = localDateStrForDate(monday)

    const _ = db().command
    const res = await db()
      .collection('game_time_exchanges')
      .where({child_id: childId, exchange_date: _.gte(mondayStr)})
      .get()
    if (!res.data?.length) return 0
    return (res.data as GameTimeExchange[]).reduce((sum, r) => sum + (r.minutes || 0), 0)
  } catch {
    return 0
  }
}

export async function getGameTimeExchanges(childId: string): Promise<GameTimeExchange[]> {
  try {
    const res = await db()
      .collection('game_time_exchanges')
      .where({child_id: childId})
      .orderBy('created_at', 'desc')
      .limit(50)
      .get()
    return toIds<GameTimeExchange>(res.data || [])
  } catch (err) {
    console.error('getGameTimeExchanges error:', err)
    return []
  }
}

export async function exchangeGameTime(
  childId: string,
  minutes: number,
  currentPoints: number,
): Promise<{success: boolean; message: string; pointsAfter?: number}> {
  if (minutes <= 0) return {success: false, message: '请输入有效的分钟数'}
  if (currentPoints < minutes) {
    return {success: false, message: `积分不足，还差 ${minutes - currentPoints} 分`}
  }

  try {
    const now = new Date().toISOString()
    const today = localDateStr()
    const pointsAfter = currentPoints - minutes
    await db().collection('game_time_exchanges').add({
      data: {
        child_id: childId,
        minutes,
        points_spent: minutes,
        points_after: pointsAfter,
        exchange_date: today,
        timer_started_at: null,
        timer_ended_at: null,
        created_at: now,
      },
    })
    const synced = await syncChildRealPoints(childId)
    return {
      success: true,
      message: `成功兑换 ${minutes} 分钟游戏时间！`,
      pointsAfter: synced,
    }
  } catch (err) {
    console.error('exchangeGameTime error:', err)
    return {success: false, message: '兑换失败，请稍后再试'}
  }
}

export async function startExchangeTimer(id: string, delayMin = 0): Promise<boolean> {
  try {
    const startAt = new Date(Date.now() + delayMin * 60_000).toISOString()
    await db().collection('game_time_exchanges').doc(id).update({
      data: {timer_started_at: startAt, timer_ended_at: null},
    })
    return true
  } catch (err) {
    console.error('startExchangeTimer error:', err)
    return false
  }
}

export async function stopExchangeTimer(id: string): Promise<boolean> {
  try {
    await db().collection('game_time_exchanges').doc(id).update({
      data: {timer_ended_at: new Date().toISOString()},
    })
    return true
  } catch (err) {
    console.error('stopExchangeTimer error:', err)
    return false
  }
}

/** 获取孩子当前正在计时的兑换记录（未到期） */
export async function getActiveTimers(childId: string): Promise<GameTimeExchange[]> {
  try {
    const _ = db().command
    const res = await db()
      .collection('game_time_exchanges')
      .where({
        child_id: childId,
        timer_started_at: _.exists(true),
        timer_ended_at: _.eq(null),
      })
      .orderBy('timer_started_at', 'desc')
      .get()
    const now = Date.now()
    return toIds<GameTimeExchange>(res.data || []).filter((ex) => {
      if (!ex.timer_started_at) return false
      const started = new Date(ex.timer_started_at).getTime()
      return now < started + ex.minutes * 60 * 1000
    })
  } catch (err) {
    console.error('getActiveTimers error:', err)
    return []
  }
}

export async function deleteGameTimeExchange(id: string): Promise<boolean> {
  try {
    await db().collection('game_time_exchanges').doc(id).remove()
    return true
  } catch (err) {
    console.error('deleteGameTimeExchange error:', err)
    return false
  }
}

// ==================== 奖励 ====================

export async function getRewards(userId: string, childId: string): Promise<Reward[]> {
  try {
    const _ = db().command
    const res = await db()
      .collection('rewards')
      .where(
        _.or([
          {user_id: userId, child_id: childId, enabled: true},
          {user_id: userId, child_id: null, enabled: true},
        ]),
      )
      .orderBy('points_cost', 'asc')
      .get()
    return toIds<Reward>(res.data || [])
  } catch (err) {
    console.error('getRewards error:', err)
    return []
  }
}

export async function getRewardExchanges(childId: string): Promise<RewardExchange[]> {
  try {
    const res = await db()
      .collection('reward_exchanges')
      .where({child_id: childId})
      .orderBy('exchanged_at', 'desc')
      .limit(50)
      .get()
    const exchanges = toIds<RewardExchange>(res.data || [])
    const rewardIds = [...new Set(exchanges.map((e) => e.reward_id))]
    const rewardMap = new Map<string, Reward>()
    await Promise.all(
      rewardIds.map(async (rewardId) => {
        try {
          const r = await db().collection('rewards').doc(rewardId).get()
          if (r.data) rewardMap.set(rewardId, toId<Reward>(r.data))
        } catch {
          /* ignore missing reward */
        }
      }),
    )
    return exchanges.map((ex) => ({...ex, reward: rewardMap.get(ex.reward_id)}))
  } catch (err) {
    console.error('getRewardExchanges error:', err)
    return []
  }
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
  try {
    const now = new Date().toISOString()
    await db().collection('reward_exchanges').add({
      data: {
        child_id: childId,
        reward_id: rewardId,
        points_spent: pointsCost,
        exchanged_at: now,
        created_at: now,
      },
    })
    await syncChildRealPoints(childId)
    return {success: true, message: '兑换成功！'}
  } catch (err) {
    console.error('exchangeReward error:', err)
    return {success: false, message: '兑换失败，请稍后再试'}
  }
}

export async function deleteRewardExchange(id: string): Promise<boolean> {
  try {
    await db().collection('reward_exchanges').doc(id).remove()
    return true
  } catch (err) {
    console.error('deleteRewardExchange error:', err)
    return false
  }
}

export function checkIsFullScore(enabledTasks: Task[], todayTotalScore: number): boolean {
  const positiveTasks = enabledTasks.filter((t) => !t.is_negative)
  if (positiveTasks.length === 0) return false
  const maxPossible = positiveTasks.reduce((sum, t) => sum + getTaskMaxScore(t), 0)
  return maxPossible > 0 && todayTotalScore >= maxPossible
}

// ==================== 成就 ====================

export async function getAllAchievements(): Promise<Achievement[]> {
  try {
    const res = await db().collection('achievements').get()
    return toIds<Achievement>(res.data || [])
  } catch {
    return []
  }
}

export async function getChildAchievements(childId: string): Promise<ChildAchievement[]> {
  try {
    const res = await db()
      .collection('child_achievements')
      .where({child_id: childId})
      .get()
    return toIds<ChildAchievement>(res.data || [])
  } catch {
    return []
  }
}

// ==================== 打卡计算辅助 ====================

export function calculateScore(task: Task, rawValue: TaskRawValue): number {
  const rule = task.scoring_rule
  if (!rule) return 0

  switch (rule.type) {
    case 'boolean': {
      return rawValue.checked ? rule.true_score : 0
    }
    case 'numeric': {
      const count = rawValue.count ?? 0
      const score = Math.floor(count / rule.per_unit) * rule.score_per_unit
      return Math.min(score, rule.max_score)
    }
    case 'time': {
      const time = rawValue.time || '00:00'
      const [h, m] = time.split(':').map(Number)
      const totalMin = h * 60 + m
      for (const tier of rule.tiers) {
        if (tier.before) {
          const [bh, bm] = tier.before.split(':').map(Number)
          const beforeMin = bh * 60 + bm
          if (totalMin < beforeMin) return tier.score
        } else if (tier.default !== undefined) {
          return tier.score
        }
      }
      return rule.tiers[rule.tiers.length - 1]?.score ?? 0
    }
    case 'countable': {
      const count = rawValue.count ?? 0
      const score = count * rule.score_per_count
      if (rule.max_score != null) return Math.min(score, rule.max_score)
      return score
    }
    default:
      return 0
  }
}

export function getTaskMaxScore(task: Task): number {
  const rule = task.scoring_rule
  if (!rule) return 0

  switch (rule.type) {
    case 'boolean':
      return rule.true_score
    case 'numeric':
      return rule.max_score
    case 'time':
      return Math.max(...rule.tiers.map((t) => t.score))
    case 'countable':
      return rule.max_score ?? rule.score_per_count * 10 // 10次估算
    default:
      return 0
  }
}

// ==================== 历史与成就 ====================

export async function getRecentDailyRecords(childId: string, days: number): Promise<DailyRecord[]> {
  try {
    const endStr = localDateStr()
    const startDate = new Date()
    startDate.setDate(startDate.getDate() - days + 1)
    const startStr = localDateStr(startDate)
    const records = await fetchAllDailyRecordsInRange(childId, startStr, endStr)
    const enriched = await enrichDailyRecordsWithActualScores(records)
    return enriched.sort((a, b) => a.record_date.localeCompare(b.record_date))
  } catch (err) {
    console.error('getRecentDailyRecords error:', err)
    return []
  }
}

export async function unlockAchievement(childId: string, achievementId: string): Promise<boolean> {
  try {
    const existing = await db()
      .collection('child_achievements')
      .where({child_id: childId, achievement_id: achievementId})
      .limit(1)
      .get()
    if (existing.data?.length) return true
    await db().collection('child_achievements').add({
      data: {child_id: childId, achievement_id: achievementId, unlocked_at: new Date().toISOString()},
    })
    return true
  } catch (err) {
    console.error('unlockAchievement error:', err)
    return false
  }
}

export async function getRecentGameMinutes(
  childId: string,
  days: number,
): Promise<{date: string; minutes: number}[]> {
  try {
    const endStr = localDateStr()
    const startDate = new Date()
    startDate.setDate(startDate.getDate() - days + 1)
    const startStr = localDateStr(startDate)
    const rows = await fetchAllGameExchangesInRange(childId, startStr, endStr)
    return aggregateGameMinutesByDate(rows)
  } catch (err) {
    console.error('getRecentGameMinutes error:', err)
    return []
  }
}

export async function getThisWeekGameMinutes(
  childId: string,
): Promise<{date: string; minutes: number}[]> {
  try {
    const {start, end} = getThisWeekDateRange()
    const rows = await fetchAllGameExchangesInRange(childId, start, end)
    return aggregateGameMinutesByDate(rows)
  } catch (err) {
    console.error('getThisWeekGameMinutes error:', err)
    return []
  }
}

// ==================== 奖励管理 ====================

export async function getAllRewards(userId: string): Promise<Reward[]> {
  try {
    const res = await db()
      .collection('rewards')
      .where({user_id: userId})
      .orderBy('created_at', 'desc')
      .get()
    return toIds<Reward>(res.data || [])
  } catch (err) {
    console.error('getAllRewards error:', err)
    return []
  }
}

export async function createReward(
  userId: string,
  childId: string | null,
  name: string,
  description: string | null,
  pointsCost: number,
): Promise<Reward | null> {
  try {
    const now = new Date().toISOString()
    const res = await db().collection('rewards').add({
      data: {
        user_id: userId,
        child_id: childId,
        name,
        description: description || null,
        points_cost: pointsCost,
        enabled: true,
        created_at: now,
      },
    })
    return toId<Reward>({
      _id: res._id,
      user_id: userId,
      child_id: childId,
      name,
      description,
      points_cost: pointsCost,
      enabled: true,
      created_at: now,
    })
  } catch (err) {
    console.error('createReward error:', err)
    return null
  }
}

export async function updateReward(
  id: string,
  updates: {name?: string; description?: string | null; points_cost?: number; enabled?: boolean},
): Promise<boolean> {
  try {
    await db().collection('rewards').doc(id).update({data: updates})
    return true
  } catch (err) {
    console.error('updateReward error:', err)
    return false
  }
}

export async function deleteReward(id: string): Promise<boolean> {
  try {
    await db().collection('rewards').doc(id).remove()
    return true
  } catch (err) {
    console.error('deleteReward error:', err)
    return false
  }
}

// ==================== 家庭共享 ====================

export type JoinFamilyResult = 'success' | 'not_found' | 'already' | 'error' | 'no_children'

/** 获取或生成当前用户的专属邀请码（云函数，需部署 login） */
export async function ensureUserInviteCode(): Promise<string | null> {
  try {
    const result = (await callFunction('login', {action: 'ensureUserInviteCode'})) as {
      ok?: boolean
      user_invite_code?: string
      profile?: {user_invite_code?: string}
    }
    if (!result?.ok) return null
    const code = result.user_invite_code || result.profile?.user_invite_code
    return code ? String(code).trim().toUpperCase() : null
  } catch (err) {
    console.error('ensureUserInviteCode error:', err)
    return null
  }
}

// ==================== 维度方案 ====================

function mapCloudSchemeRow(row: Record<string, unknown>): DimensionScheme {
  return toId<DimensionScheme>({
    ...row,
    owner_username: (row.owner_username as string) ?? null,
    description: (row.description as string) ?? null,
    task_count: (row.task_count as number) ?? 0,
    category_count: (row.category_count as number) ?? 0,
    apply_count: (row.apply_count as number) ?? 0,
    is_mine: !!row.is_mine,
    source_share_code: (row.source_share_code as string) ?? null,
    source_owner_user_id: (row.source_owner_user_id as string) ?? null,
    items: row.items as DimensionSchemeItem[] | undefined,
  })
}

export async function saveDimensionScheme(
  title: string,
  description?: string,
  childId?: string | null,
): Promise<{ok: boolean; message?: string; scheme?: DimensionScheme}> {
  try {
    const result = await callFunction(
      'login',
      {
        action: 'saveDimensionScheme',
        title,
        description: description || '',
        child_id: childId ?? null,
      },
      {timeoutMs: 20000},
    )
    if (result.ok && result.scheme) {
      return {ok: true, scheme: mapCloudSchemeRow(result.scheme as Record<string, unknown>)}
    }
    return {ok: false, message: (result.message as string) || '保存失败'}
  } catch (err) {
    console.error('saveDimensionScheme error:', err)
    return {ok: false, message: '保存失败，请检查云函数是否已部署'}
  }
}

export async function listDimensionSchemes(): Promise<{
  schemes: DimensionScheme[]
  ok: boolean
  message?: string
}> {
  try {
    const result = await callFunction('login', {action: 'listDimensionSchemes'}, {timeoutMs: 25000})
    if (result.ok && Array.isArray(result.schemes)) {
      return {
        ok: true,
        schemes: (result.schemes as Record<string, unknown>[]).map(mapCloudSchemeRow),
        message: result.warning as string | undefined,
      }
    }
    const msg = (result.message as string) || '加载方案库失败'
    if (msg.includes('未知操作')) {
      return {ok: false, schemes: [], message: '请重新部署 login 云函数（含维度方案接口）'}
    }
    return {ok: false, schemes: [], message: msg}
  } catch (err) {
    console.error('listDimensionSchemes error:', err)
    return {ok: false, schemes: [], message: '加载方案库失败'}
  }
}

export async function getDimensionSchemeByShareCode(
  shareCode: string,
): Promise<{ok: boolean; message?: string; scheme?: DimensionScheme}> {
  try {
    const result = await callFunction(
      'login',
      {action: 'getDimensionSchemeByShareCode', share_code: shareCode.trim().toUpperCase()},
      {timeoutMs: 35000},
    )
    if (result.ok && result.scheme) {
      return {ok: true, scheme: mapCloudSchemeRow(result.scheme as Record<string, unknown>)}
    }
    const msg = (result.message as string) || '未找到方案'
    return {ok: false, message: msg}
  } catch (err) {
    console.error('getDimensionSchemeByShareCode error:', err)
    const raw = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      message: raw.includes('timeout')
        ? '加载方案超时：请部署 login 云函数并创建 dimension_schemes 集合'
        : '查询失败',
    }
  }
}

export async function applyDimensionScheme(
  opts: {schemeId?: string; shareCode?: string; childId?: string},
): Promise<{
  ok: boolean
  message?: string
  added?: number
  removed?: number
  replaced?: boolean
  scope?: 'global' | 'child'
  schemeTitle?: string
}> {
  try {
    const result = await callFunction(
      'login',
      {
        action: 'applyDimensionScheme',
        scheme_id: opts.schemeId,
        share_code: opts.shareCode?.trim().toUpperCase(),
        child_id: opts.childId?.trim() || '',
      },
      {timeoutMs: 60000},
    )
    if (result.ok) {
      return {
        ok: true,
        added: (result.added as number) ?? 0,
        removed: (result.removed as number) ?? 0,
        replaced: !!result.replaced,
        scope: result.scope === 'child' ? 'child' : 'global',
        schemeTitle: (result.scheme_title as string) || undefined,
      }
    }
    const msg = (result.message as string) || '套用失败'
    return {ok: false, message: msg}
  } catch (err) {
    console.error('applyDimensionScheme error:', err)
    const raw = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      message: raw.includes('timeout')
        ? '套用超时：请确认已部署最新 login 云函数，或稍后重试'
        : '套用失败，请检查云函数是否已部署',
    }
  }
}

export async function cloneSharedSchemeToLibrary(
  shareCode: string,
  title?: string,
): Promise<{
  ok: boolean
  message?: string
  scheme?: DimensionScheme
  alreadySaved?: boolean
}> {
  try {
    const result = await callFunction(
      'login',
      {
        action: 'cloneDimensionSchemeToLibrary',
        share_code: shareCode.trim().toUpperCase(),
        title: title || '',
      },
      {timeoutMs: 35000},
    )
    if (result.ok && result.scheme) {
      return {
        ok: true,
        scheme: mapCloudSchemeRow(result.scheme as Record<string, unknown>),
        alreadySaved: !!result.already_saved,
        message: result.already_saved ? (result.message as string) : undefined,
      }
    }
    const msg = (result.message as string) || '保存到方案库失败'
    if (msg.includes('未知操作')) {
      return {ok: false, message: '请重新部署 login 云函数（需含 cloneDimensionSchemeToLibrary）'}
    }
    return {ok: false, message: msg}
  } catch (err) {
    console.error('cloneSharedSchemeToLibrary error:', err)
    return {ok: false, message: '保存失败，请检查云函数是否已部署'}
  }
}

export async function deleteDimensionScheme(
  schemeId: string,
): Promise<{ok: boolean; message?: string}> {
  try {
    const result = await callFunction(
      'login',
      {action: 'deleteDimensionScheme', scheme_id: schemeId},
      {timeoutMs: 15000},
    )
    if (result.ok) return {ok: true}
    return {ok: false, message: (result.message as string) || '删除失败'}
  } catch (err) {
    console.error('deleteDimensionScheme error:', err)
    return {ok: false, message: '删除失败'}
  }
}

/**
 * 输入邀请码加入家庭：优先匹配用户专属码（同步该用户下所有孩子），否则匹配单孩子码
 */
export async function joinFamilyByCode(
  code: string,
  _currentUserId: string,
): Promise<JoinFamilyResult> {
  try {
    const result = (await callFunction('login', {
      action: 'joinByInviteCode',
      code: code.trim().toUpperCase(),
    })) as {ok?: boolean; result?: JoinFamilyResult; message?: string}
    if (!result?.ok) return 'error'
    return result.result || 'error'
  } catch (err) {
    console.error('joinFamilyByCode error:', err)
    return 'error'
  }
}

// ==================== 行为报告 ====================

async function queryWhereIn<T>(
  collection: string,
  field: string,
  values: string[],
): Promise<T[]> {
  if (!values.length) return []
  const _ = db().command
  const chunkSize = 20
  const out: T[] = []
  for (let i = 0; i < values.length; i += chunkSize) {
    const chunk = values.slice(i, i + chunkSize)
    const res = await db().collection(collection).where({[field]: _.in(chunk)}).get()
    out.push(...toIds<T>(res.data || []))
  }
  return out
}

export async function getReportConfig(): Promise<ReportConfig | null> {
  try {
    const res = await db().collection('report_configs').orderBy('created_at', 'asc').limit(1).get()
    return toId<ReportConfig>(res.data?.[0])
  } catch (err) {
    console.error('getReportConfig error:', err)
    return null
  }
}

export async function saveReportConfig(config: {
  id?: string
  child_ids: string[]
  period: 'weekly' | 'monthly'
  enabled: boolean
}): Promise<ReportConfig | null> {
  const now = new Date().toISOString()
  try {
    if (config.id) {
      await db().collection('report_configs').doc(config.id).update({
        data: {
          child_ids: config.child_ids,
          period: config.period,
          enabled: config.enabled,
          updated_at: now,
        },
      })
      const res = await db().collection('report_configs').doc(config.id).get()
      return toId<ReportConfig>(res.data)
    }
    const addRes = await db().collection('report_configs').add({
      data: {
        user_id: null,
        child_ids: config.child_ids,
        period: config.period,
        enabled: config.enabled,
        last_generated_at: null,
        created_at: now,
        updated_at: now,
      },
    })
    return toId<ReportConfig>({
      _id: addRes._id,
      user_id: null,
      child_ids: config.child_ids,
      period: config.period,
      enabled: config.enabled,
      last_generated_at: null,
      created_at: now,
      updated_at: now,
    })
  } catch (err) {
    console.error('saveReportConfig error:', err)
    return null
  }
}

export async function updateReportConfigLastGenerated(id: string): Promise<void> {
  try {
    const now = new Date().toISOString()
    await db().collection('report_configs').doc(id).update({
      data: {last_generated_at: now, updated_at: now},
    })
  } catch (err) {
    console.error('updateReportConfigLastGenerated error:', err)
  }
}

export async function generateReport(
  childId: string,
  periodStart: string,
  periodEnd: string,
  reportType: 'manual' | 'weekly' | 'monthly',
): Promise<Report | null> {
  try {
    const _ = db().command
    const dailyRes = await db()
      .collection('daily_records')
      .where({
        child_id: childId,
        record_date: _.gte(periodStart).and(_.lte(periodEnd)),
      })
      .orderBy('record_date', 'asc')
      .get()
    const dailyRecords = toIds<DailyRecord>(dailyRes.data || [])
    const recordIds = dailyRecords.map((r) => r.id)

    const taskRecords = recordIds.length
      ? await queryWhereIn<TaskRecord>('task_records', 'daily_record_id', recordIds)
      : []

    const gameRes = await db()
      .collection('game_time_exchanges')
      .where({
        child_id: childId,
        exchange_date: _.gte(periodStart).and(_.lte(periodEnd)),
      })
      .get()
    const gameMins = (gameRes.data || []).reduce(
      (sum: number, r: {minutes?: number}) => sum + (r.minutes ?? 0),
      0,
    )

    const taskIds = [...new Set(taskRecords.map((r) => r.task_id))]
    const tasks = taskIds.length ? await queryWhereIn<Task>('tasks', '_id', taskIds) : []

    const totalScore = dailyRecords.reduce((s, r) => s + (r.total_score ?? 0), 0)
    const summary: ReportSummary = {
      total_score: totalScore,
      checkin_days: dailyRecords.length,
      game_minutes: gameMins,
    }
    const daily_scores: DailyScore[] = dailyRecords.map((r) => ({
      date: r.record_date,
      score: r.total_score ?? 0,
    }))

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
    const category_scores: CategoryScore[] = Array.from(categoryMap.entries())
      .map(([category, v]) => ({category, total_score: v.total, task_count: v.count}))
      .sort((a, b) => b.total_score - a.total_score)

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

    const now = new Date().toISOString()
    const addRes = await db().collection('reports').add({
      data: {
        user_id: null,
        child_id: childId,
        period_start: periodStart,
        period_end: periodEnd,
        report_type: reportType,
        generated_at: now,
        summary,
        category_scores,
        daily_scores,
        highlights,
        created_at: now,
      },
    })
    return toId<Report>({
      _id: addRes._id,
      user_id: null,
      child_id: childId,
      period_start: periodStart,
      period_end: periodEnd,
      generated_at: now,
      report_type: reportType,
      summary,
      category_scores,
      daily_scores,
      highlights,
      created_at: now,
    })
  } catch (err) {
    console.error('generateReport error:', err)
    return null
  }
}

export async function getReports(childId?: string): Promise<Report[]> {
  try {
    const query = childId
      ? db().collection('reports').where({child_id: childId})
      : db().collection('reports')
    const res = await query.orderBy('generated_at', 'desc').limit(50).get()
    return toIds<Report>(res.data || [])
  } catch (err) {
    console.error('getReports error:', err)
    return []
  }
}

export async function getReport(id: string): Promise<Report | null> {
  try {
    const res = await db().collection('reports').doc(id).get()
    return toId<Report>(res.data)
  } catch (err) {
    console.error('getReport error:', err)
    return null
  }
}

export async function deleteReport(id: string): Promise<boolean> {
  try {
    await db().collection('reports').doc(id).remove()
    return true
  } catch (err) {
    console.error('deleteReport error:', err)
    return false
  }
}

// ==================== 用户管理（管理员） ====================

export async function getAllProfiles(): Promise<Profile[]> {
  try {
    const res = await db().collection('profiles').orderBy('created_at', 'desc').limit(200).get()
    return toIds<Profile>(res.data || []).map((p) => ({
      id: p.id,
      username: p.username ?? null,
      role: (p.role as UserRole) ?? 'user',
      openid: p.openid ?? null,
      tasks_initialized: p.tasks_initialized ?? false,
      created_at: p.created_at ?? new Date().toISOString(),
      updated_at: p.updated_at ?? new Date().toISOString(),
    }))
  } catch (err) {
    console.error('getAllProfiles error:', err)
    return []
  }
}

export async function updateUserRole(userId: string, role: UserRole): Promise<boolean> {
  try {
    await db().collection('profiles').doc(userId).update({
      data: {role, updated_at: new Date().toISOString()},
    })
    return true
  } catch (err) {
    console.error('updateUserRole error:', err)
    return false
  }
}

function isPointTransfersCollectionMissing(err: unknown): boolean {
  const code = (err as {errCode?: number})?.errCode
  const msg = String((err as Error)?.message || (err as {errMsg?: string})?.errMsg || '')
  return code === -502005 || /not exist|collection not exists/i.test(msg)
}

/** 互送积分净额：转入 - 转出（集合未建时返回 0，由 points 云函数负责建表） */
async function getPointTransferNet(childId: string): Promise<number> {
  try {
    const [outRows, inRows] = await Promise.all([
      fetchAllCollectionWhere<{amount?: number}>('point_transfers', {from_child_id: childId}),
      fetchAllCollectionWhere<{amount?: number}>('point_transfers', {to_child_id: childId}),
    ])
    const outAmt = outRows.reduce((s, r) => s + (r.amount ?? 0), 0)
    const inAmt = inRows.reduce((s, r) => s + (r.amount ?? 0), 0)
    return inAmt - outAmt
  } catch (err) {
    if (isPointTransfersCollectionMissing(err)) return 0
    throw err
  }
}

const POINT_TRANSFERS_MANUAL_MSG =
  '请在微信开发者工具打开「云开发 → 数据库 → 添加集合」，集合名称填：point_transfers'

/** 确保云库存在 point_transfers 集合（积分互送依赖） */
export async function ensurePointTransfersCollection(): Promise<{
  ok: boolean
  message?: string
  needManualCreate?: boolean
  created?: boolean
}> {
  const res = await callFunction('points', {action: 'ensurePointTransfers'}, {timeoutMs: 12000})
  if (res.ok) {
    return {
      ok: true,
      message: (res.message as string) || '集合已就绪',
      created: !!res.created,
    }
  }
  const msg = (res.message as string) || '初始化失败，请部署 points 云函数'
  const needManual =
    !!res.need_manual_create ||
    msg.includes('point_transfers') ||
    msg.includes('-502005')
  return {
    ok: false,
    message: needManual ? POINT_TRANSFERS_MANUAL_MSG : msg,
    needManualCreate: needManual,
  }
}

function formatPointTransferError(message: string): string {
  if (
    message.includes('point_transfers') ||
    message.includes('-502005') ||
    message.includes('not exist')
  ) {
    return POINT_TRANSFERS_MANUAL_MSG
  }
  if (message.includes('-501001') || /TransactionBusy|数据库繁忙/i.test(message)) {
    return '数据库繁忙，请稍等 2 秒后重试'
  }
  return message
}

/** 同步孩子真实积分 = 打卡总分 - 兑换消耗 + 互送净额 */
export async function syncChildRealPoints(childId: string): Promise<number> {
  try {
    const [dailyRows, gameRows, rewardRows] = await Promise.all([
      fetchAllCollectionWhere<DailyRecord>('daily_records', {child_id: childId}),
      fetchAllCollectionWhere<GameTimeExchange>('game_time_exchanges', {child_id: childId}),
      fetchAllCollectionWhere<RewardExchange>('reward_exchanges', {child_id: childId}),
    ])
    const transferNet = await getPointTransferNet(childId)
    const totalScore = dailyRows.reduce((s, r) => s + (r.total_score || 0), 0)
    const gameSpent = gameRows.reduce((s, r) => s + (r.points_spent || 0), 0)
    const rewardSpent = rewardRows.reduce((s, r) => s + (r.points_spent || 0), 0)
    const realPoints = Math.max(0, totalScore - gameSpent - rewardSpent + transferNet)

    await db().collection('children').doc(childId).update({data: {total_points: realPoints}})
    return realPoints
  } catch (err) {
    console.error('syncChildRealPoints error:', childId, err)
    return 0
  }
}

/** 经 points 云函数批量查询可用积分（与转账校验一致，不依赖客户端读 point_transfers） */
export async function getChildrenSpendableBalances(
  childIds: string[],
): Promise<Record<string, number>> {
  if (childIds.length === 0) return {}
  await ensurePointTransfersCollection()
  const res = await callFunction('points', {
    action: 'getChildrenBalances',
    child_ids: childIds,
  })
  if (res.ok && res.balances && typeof res.balances === 'object') {
    return res.balances as Record<string, number>
  }
  const map: Record<string, number> = {}
  await Promise.all(
    childIds.map(async (id) => {
      map[id] = await syncChildRealPoints(id)
    }),
  )
  return map
}

export type TransferPointsResult = {
  success: boolean
  message: string
  fromBalance?: number
  toBalance?: number
}

/** 孩子间互送积分（云函数事务） */
export async function transferPointsBetweenChildren(
  fromChildId: string,
  toChildId: string,
  amount: number,
): Promise<TransferPointsResult> {
  const ensured = await ensurePointTransfersCollection()
  if (!ensured.ok) {
    return {success: false, message: ensured.message || POINT_TRANSFERS_MANUAL_MSG}
  }
  const res = await callFunction('points', {
    action: 'transferBetweenChildren',
    from_child_id: fromChildId,
    to_child_id: toChildId,
    amount,
  })
  if (!res.ok) {
    return {
      success: false,
      message: formatPointTransferError((res.message as string) || '转账失败'),
    }
  }
  return {
    success: true,
    message: (res.message as string) || '转账成功',
    fromBalance: res.from_balance as number | undefined,
    toBalance: res.to_balance as number | undefined,
  }
}

/** 批量同步并返回每个孩子当前可用积分（打卡 - 兑换 + 互送净额） */
export async function syncChildrenRealPoints(childIds: string[]): Promise<Record<string, number>> {
  const map: Record<string, number> = {}
  if (childIds.length === 0) return map
  await ensurePointTransfersCollection()
  const pairs = await Promise.all(
    childIds.map(async (id) => [id, await syncChildRealPoints(id)] as const),
  )
  for (const [id, bal] of pairs) map[id] = bal
  return map
}

/** 查询孩子可用积分：先本地重算并写回，与首页/奖励页一致 */
export async function getChildSpendableBalance(childId: string): Promise<number> {
  return syncChildRealPoints(childId)
}

/** 互送积分流水 */
export async function getPointTransfers(limit = 30): Promise<PointTransfer[]> {
  const res = await callFunction('points', {action: 'listPointTransfers', limit})
  if (!res.ok || !Array.isArray(res.transfers)) return []
  return (res.transfers as PointTransfer[]).map((r) => ({
    ...r,
    id: (r as {id?: string}).id || (r as {_id?: string})._id || '',
  }))
}

// ==================== 辅助 ====================

function localDateStrForDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
