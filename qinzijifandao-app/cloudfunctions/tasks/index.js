/**
 * 打卡指标云函数（创建自定义指标、编辑、启停、删除）
 */
const cloud = require('wx-server-sdk')
cloud.init({env: cloud.DYNAMIC_CURRENT_ENV})
const db = cloud.database()

const {
  normalizeTaskName,
  DUPLICATE_TASK_NAME_MESSAGE,
  sanitizeScoringRule,
  validateInputLengths,
  hasDuplicateTask,
  ensureProfile,
  getOwnedTask,
} = require('./utils')

async function createUserTask(openid, payload) {
  let profile
  try {
    profile = await ensureProfile(db, openid)
  } catch (err) {
    return {ok: false, message: err.message || '创建用户档案失败'}
  }

  const userId = profile._id
  const name = (payload.name || '').trim()
  const category = (payload.category || '').trim()
  const description = payload.description ? String(payload.description) : null

  if (!name) return {ok: false, message: '请输入指标名称'}
  if (!category) return {ok: false, message: '请选择或新建维度大类'}

  const lenErr = validateInputLengths(name, category, description || undefined)
  if (lenErr) return {ok: false, message: lenErr}

  const scoringRule = sanitizeScoringRule(payload.scoring_rule)
  if (!scoringRule || !scoringRule.type) {
    return {ok: false, message: '计分规则无效'}
  }

  if (await hasDuplicateTask(db, userId, name)) {
    return {ok: false, message: DUPLICATE_TASK_NAME_MESSAGE}
  }

  const now = new Date().toISOString()
  let res
  try {
    res = await db.collection('tasks').add({
      data: {
        _openid: openid,
        name,
        type: payload.type || 'boolean',
        category,
        is_negative: !!payload.is_negative,
        scoring_rule: scoringRule,
        default_scoring_rule: scoringRule,
        description,
        sort_order: 999,
        user_id: userId,
        child_id: payload.child_id || null,
        enabled: true,
        is_preset: false,
        created_at: now,
      },
    })
  } catch (err) {
    console.error('tasks createUserTask add failed:', err)
    return {ok: false, message: err.message || err.errMsg || '写入指标失败'}
  }

  if (!res._id) {
    return {ok: false, message: '写入 tasks 失败，未返回记录 ID'}
  }

  if (!profile.tasks_initialized) {
    try {
      await db.collection('profiles').doc(userId).update({
        data: {tasks_initialized: true, updated_at: now},
      })
    } catch (e) {
      console.warn('update tasks_initialized failed:', e)
    }
  }

  return {
    ok: true,
    task: {
      _id: res._id,
      user_id: userId,
      child_id: payload.child_id || null,
      name,
      type: payload.type || 'boolean',
      category,
      is_negative: !!payload.is_negative,
      scoring_rule: scoringRule,
      default_scoring_rule: scoringRule,
      description,
      enabled: true,
      is_preset: false,
      sort_order: 999,
      created_at: now,
    },
  }
}

async function setTaskEnabled(openid, payload) {
  let profile
  try {
    profile = await ensureProfile(db, openid)
  } catch (err) {
    return {ok: false, message: err.message || '未登录'}
  }
  const taskId = (payload.task_id || '').trim()
  const owned = await getOwnedTask(db, openid, profile._id, taskId)
  if (!owned.ok) return owned
  const enabled = payload.enabled !== false
  await db.collection('tasks').doc(taskId).update({data: {enabled}})
  return {ok: true, enabled}
}

async function deleteUserTask(openid, payload) {
  let profile
  try {
    profile = await ensureProfile(db, openid)
  } catch (err) {
    return {ok: false, message: err.message || '未登录'}
  }
  const taskId = (payload.task_id || '').trim()
  const owned = await getOwnedTask(db, openid, profile._id, taskId)
  if (!owned.ok) return owned
  await db.collection('tasks').doc(taskId).remove()
  return {ok: true}
}

async function updateUserTask(openid, payload) {
  let profile
  try {
    profile = await ensureProfile(db, openid)
  } catch (err) {
    return {ok: false, message: err.message || '未登录'}
  }

  const userId = profile._id
  const taskId = (payload.task_id || '').trim()
  const owned = await getOwnedTask(db, openid, userId, taskId)
  if (!owned.ok) return owned
  const task = owned.task

  const name = (payload.name || '').trim()
  const category = (payload.category || '').trim()
  const description = payload.description ? String(payload.description) : null

  if (!name) return {ok: false, message: '请输入指标名称'}
  if (!category) return {ok: false, message: '请选择或新建维度大类'}

  const lenErr = validateInputLengths(name, category, description || undefined)
  if (lenErr) return {ok: false, message: lenErr}

  const scoringRule = sanitizeScoringRule(payload.scoring_rule)
  if (!scoringRule || !scoringRule.type) {
    return {ok: false, message: '计分规则无效'}
  }

  if (normalizeTaskName(name) !== normalizeTaskName(task.name)) {
    if (await hasDuplicateTask(db, userId, name, taskId)) {
      return {ok: false, message: DUPLICATE_TASK_NAME_MESSAGE}
    }
  }

  const now = new Date().toISOString()
  const updateData = {
    name,
    category,
    scoring_rule: scoringRule,
    default_scoring_rule: scoringRule,
    description,
  }

  await db.collection('tasks').doc(taskId).update({data: updateData})

  return {ok: true, task: {_id: taskId, ...task, ...updateData}}
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID || event.test_openid || event._test_openid
  if (!openid) {
    if (event?.action === 'ping') {
      return {
        ok: true,
        version: '2026-05-20-v2',
        name: 'tasks',
        warning: '控制台测试无 OPENID，请从小程序内调用或传入 test_openid',
      }
    }
    return {ok: false, message: '无法获取用户身份，请从小程序内调用'}
  }

  try {
    const action = event?.action || 'createUserTask'
    if (action === 'createUserTask') {
      return await createUserTask(openid, event)
    }
    if (action === 'updateUserTask') {
      return await updateUserTask(openid, event)
    }
    if (action === 'setTaskEnabled') {
      return await setTaskEnabled(openid, event)
    }
    if (action === 'deleteUserTask') {
      return await deleteUserTask(openid, event)
    }
    if (action === 'ping') {
      return {ok: true, version: '2026-05-20-v2', name: 'tasks'}
    }
    return {ok: false, message: `未知操作: ${action}`}
  } catch (err) {
    console.error('tasks cloud function error:', err)
    return {ok: false, message: err.message || err.errMsg || '服务器错误'}
  }
}
