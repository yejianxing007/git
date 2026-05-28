/**
 * 云函数共享工具（源文件）
 * 微信按目录上传，各云函数内使用 require('./utils')。
 * 修改本文件后请运行：node scripts/sync-cloud-utils.js
 * 然后重新部署 login、tasks、dbInit。
 */

const MAX_NAME_LENGTH = 20
const MAX_CATEGORY_LENGTH = 10
const MAX_DESCRIPTION_LENGTH = 40

function normalizeTaskName(name) {
  return (name || '').trim().toLowerCase()
}

const DUPLICATE_TASK_NAME_MESSAGE = '已有同名指标，请换一个名称'

function sanitizeScoringRule(rule) {
  if (!rule || typeof rule !== 'object') return rule
  if (rule.type === 'countable' && rule.max_score === null) {
    const next = {...rule}
    delete next.max_score
    return next
  }
  return rule
}

function validateInputLengths(name, category, description) {
  if (name && name.length > MAX_NAME_LENGTH) return '指标名称不能超过20个字符'
  if (category && category.length > MAX_CATEGORY_LENGTH) return '维度大类名称不能超过10个字符'
  if (description && description.length > MAX_DESCRIPTION_LENGTH) return '得分说明不能超过40个字符'
  return null
}

async function hasDuplicateTask(db, userId, name, excludeTaskId) {
  const res = await db
    .collection('tasks')
    .where({user_id: userId, is_preset: false})
    .field({name: true})
    .limit(200)
    .get()
  const key = normalizeTaskName(name)
  return (res.data || []).some((t) => {
    const id = t._id
    return id !== excludeTaskId && normalizeTaskName(t.name) === key
  })
}

/** 确保当前微信用户有 profiles 记录（含 openid 回退兼容旧数据） */
async function ensureProfile(db, openid) {
  let res = await db.collection('profiles').where({_openid: openid}).limit(1).get()
  if (res.data[0]) return res.data[0]

  // 回退按 openid 字段查找（兼容旧版本遗留数据）
  res = await db.collection('profiles').where({openid}).limit(1).get()
  if (res.data[0]) {
    const p = res.data[0]
    try {
      await db.collection('profiles').doc(p._id).update({
        data: {_openid: openid, openid, updated_at: new Date().toISOString()},
      })
    } catch (e) {
      console.warn('backfill profile _openid failed:', e)
    }
    return {...p, _openid: openid, openid}
  }

  const now = new Date().toISOString()
  const newProfile = {
    _openid: openid,
    openid,
    username: null,
    role: 'user',
    tasks_initialized: false,
    created_at: now,
    updated_at: now,
  }
  const addRes = await db.collection('profiles').add({data: newProfile})
  if (!addRes._id) throw new Error('创建用户档案失败')
  return {...newProfile, _id: addRes._id}
}

/** 校验指标归属权；兼容旧数据（缺 _openid、user_id 与当前 profile 不一致） */
async function getOwnedTask(db, openid, userId, taskId) {
  if (!taskId) return {ok: false, message: '缺少指标 ID'}
  if (!openid) {
    return {ok: false, message: '无法获取用户身份，请关闭小程序后重新打开'}
  }

  let task
  try {
    const taskRes = await db.collection('tasks').doc(taskId).get()
    task = taskRes.data
  } catch (e) {
    return {ok: false, message: '未找到该指标'}
  }
  if (!task) return {ok: false, message: '未找到该指标'}
  if (task.is_preset === true) return {ok: false, message: '不能修改系统预设指标'}

  const taskOpenid = task._openid || task.openid || ''
  const now = new Date().toISOString()

  const repairOwnership = async () => {
    await db.collection('tasks').doc(taskId).update({
      data: {user_id: userId, _openid: openid, updated_at: now},
    })
    task.user_id = userId
    task._openid = openid
  }

  if (task.user_id === userId) {
    if (taskOpenid !== openid) {
      try {
        await repairOwnership()
      } catch (e) {
        console.warn('backfill task _openid failed:', taskId, e)
      }
    }
    return {ok: true, task}
  }

  if (taskOpenid === openid) {
    try {
      await repairOwnership()
    } catch (e) {
      console.warn('repair task user_id failed:', taskId, e)
      return {ok: false, message: '修复指标归属失败，请稍后重试'}
    }
    return {ok: true, task}
  }

  // 客户端直连写入的旧记录：仅有 user_id、无 _openid
  if (!taskOpenid && task.user_id) {
    try {
      const profRes = await db.collection('profiles').doc(task.user_id).get()
      const prof = profRes.data
      if (prof && (prof._openid === openid || prof.openid === openid)) {
        try {
          await repairOwnership()
        } catch (e) {
          console.warn('repair legacy task failed:', taskId, e)
          return {ok: false, message: '修复指标归属失败，请稍后重试'}
        }
        return {ok: true, task}
      }
    } catch (e) {
      console.warn('load task owner profile failed:', task.user_id, e)
    }
  }

  return {
    ok: false,
    message:
      '无权修改该指标。若刚换过微信或重装过小程序，请在设置页点「测试云函数」确认 getOpenId 正常后重试',
  }
}

const PAGE_SIZE = 20
const MAX_PAGES = 100

/** 分页拉取（云库单次最多 20 条） */
async function fetchAllWhere(db, collection, where) {
  const out = []
  let skip = 0
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await db
      .collection(collection)
      .where(where)
      .orderBy('_id', 'asc')
      .skip(skip)
      .limit(PAGE_SIZE)
      .get()
    const batch = res.data || []
    out.push(...batch)
    if (batch.length < PAGE_SIZE) break
    skip += PAGE_SIZE
  }
  return out
}

async function fetchAllWhereTx(transaction, collection, where) {
  const out = []
  let skip = 0
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await transaction
      .collection(collection)
      .where(where)
      .orderBy('_id', 'asc')
      .skip(skip)
      .limit(PAGE_SIZE)
      .get()
    const batch = res.data || []
    out.push(...batch)
    if (batch.length < PAGE_SIZE) break
    skip += PAGE_SIZE
  }
  return out
}

/**
 * 孩子可用积分 = 打卡总分 - 游戏/奖励兑换 + 互送转入 - 互送转出
 */
async function computeChildBalance(db, childId) {
  const [daily, games, rewards, outRows, inRows] = await Promise.all([
    fetchAllWhere(db, 'daily_records', {child_id: childId}),
    fetchAllWhere(db, 'game_time_exchanges', {child_id: childId}),
    fetchAllWhere(db, 'reward_exchanges', {child_id: childId}),
    fetchAllWhere(db, 'point_transfers', {from_child_id: childId}),
    fetchAllWhere(db, 'point_transfers', {to_child_id: childId}),
  ])
  const totalScore = daily.reduce((s, r) => s + (r.total_score || 0), 0)
  const gameSpent = games.reduce((s, r) => s + (r.points_spent || 0), 0)
  const rewardSpent = rewards.reduce((s, r) => s + (r.points_spent || 0), 0)
  const outAmt = outRows.reduce((s, r) => s + (r.amount || 0), 0)
  const inAmt = inRows.reduce((s, r) => s + (r.amount || 0), 0)
  return Math.max(0, totalScore - gameSpent - rewardSpent + inAmt - outAmt)
}

async function computeChildBalanceTx(transaction, childId) {
  const [daily, games, rewards, outRows, inRows] = await Promise.all([
    fetchAllWhereTx(transaction, 'daily_records', {child_id: childId}),
    fetchAllWhereTx(transaction, 'game_time_exchanges', {child_id: childId}),
    fetchAllWhereTx(transaction, 'reward_exchanges', {child_id: childId}),
    fetchAllWhereTx(transaction, 'point_transfers', {from_child_id: childId}),
    fetchAllWhereTx(transaction, 'point_transfers', {to_child_id: childId}),
  ])
  const totalScore = daily.reduce((s, r) => s + (r.total_score || 0), 0)
  const gameSpent = games.reduce((s, r) => s + (r.points_spent || 0), 0)
  const rewardSpent = rewards.reduce((s, r) => s + (r.points_spent || 0), 0)
  const outAmt = outRows.reduce((s, r) => s + (r.amount || 0), 0)
  const inAmt = inRows.reduce((s, r) => s + (r.amount || 0), 0)
  return Math.max(0, totalScore - gameSpent - rewardSpent + inAmt - outAmt)
}

/** 家长是否可管理该孩子（主账号或协管家长） */
async function assertCanManageChild(db, profileUserId, childId) {
  let child
  try {
    const res = await db.collection('children').doc(childId).get()
    child = res.data
  } catch {
    child = null
  }
  if (!child) return {ok: false, message: '孩子不存在'}
  const guardians = child.guardian_user_ids || []
  if (child.user_id === profileUserId || guardians.includes(profileUserId)) {
    return {ok: true, child}
  }
  return {ok: false, message: '无权操作该孩子'}
}

module.exports = {
  normalizeTaskName,
  DUPLICATE_TASK_NAME_MESSAGE,
  sanitizeScoringRule,
  validateInputLengths,
  hasDuplicateTask,
  ensureProfile,
  getOwnedTask,
  fetchAllWhere,
  computeChildBalance,
  computeChildBalanceTx,
  assertCanManageChild,
}
