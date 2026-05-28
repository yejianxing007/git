/**
 * 数据库初始化云函数
 * - seedPresets：写入全局预设任务与成就
 * - createUserTask / updateUserTask / setTaskEnabled / deleteUserTask：服务端指标 CRUD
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

const PRESET_TASKS = [
  {name: '按时起床', type: 'boolean', category: '早晨习惯', is_negative: false, scoring_rule: {type: 'boolean', true_score: 5}, sort_order: 1},
  {name: '整理床铺', type: 'boolean', category: '早晨习惯', is_negative: false, scoring_rule: {type: 'boolean', true_score: 3}, sort_order: 2},
  {name: '刷牙洗脸', type: 'boolean', category: '早晨习惯', is_negative: false, scoring_rule: {type: 'boolean', true_score: 3}, sort_order: 3},
  {name: '完成作业', type: 'boolean', category: '学习习惯', is_negative: false, scoring_rule: {type: 'boolean', true_score: 8}, sort_order: 10},
  {name: '阅读课外书', type: 'time', category: '学习习惯', is_negative: false, scoring_rule: {type: 'time', tiers: [{before: '00:30', score: 5}, {before: '01:00', score: 8}, {default: 10, score: 10}]}, sort_order: 11},
  {name: '练字/练琴', type: 'time', category: '学习习惯', is_negative: false, scoring_rule: {type: 'time', tiers: [{before: '00:20', score: 5}, {before: '00:40', score: 8}, {default: 10, score: 10}]}, sort_order: 12},
  {name: '坚持写日记', type: 'boolean', category: '学习习惯', is_negative: false, scoring_rule: {type: 'boolean', true_score: 5}, sort_order: 13},
  {name: '坚持朗诵背诵', type: 'boolean', category: '学习习惯', is_negative: false, scoring_rule: {type: 'boolean', true_score: 5}, sort_order: 14},
  {
    name: '收拾个人物品',
    type: 'boolean',
    category: '收拾养成',
    is_negative: false,
    description: '整理书包、床铺、玩具、书桌等物品归置',
    scoring_rule: {type: 'boolean', true_score: 5},
    sort_order: 20,
  },
  {
    name: '帮忙做家务',
    type: 'boolean',
    category: '收拾养成',
    is_negative: false,
    scoring_rule: {type: 'boolean', true_score: 5},
    sort_order: 21,
  },
  {
    name: '饮食健康，没有吃零食',
    type: 'boolean',
    category: '健康习惯',
    is_negative: false,
    description: '三餐规律，当天没有乱吃零食',
    scoring_rule: {type: 'boolean', true_score: 5},
    sort_order: 30,
  },
  {
    name: '准时洗澡',
    type: 'boolean',
    category: '健康习惯',
    is_negative: false,
    description: '在规定时间内完成洗澡',
    scoring_rule: {type: 'boolean', true_score: 5},
    sort_order: 31,
  },
  {
    name: '喝水情况',
    type: 'numeric',
    category: '健康习惯',
    is_negative: false,
    description: '每喝1杯水+1分，最多+5分',
    scoring_rule: {type: 'numeric', unit: '杯', per_unit: 1, score_per_unit: 1, max_score: 5},
    sort_order: 32,
  },
  {
    name: '按时睡觉',
    type: 'boolean',
    category: '健康习惯',
    is_negative: false,
    description: '按约定时间上床睡觉',
    scoring_rule: {type: 'boolean', true_score: 5},
    sort_order: 33,
  },
  {
    name: '运动锻炼',
    type: 'time',
    category: '健康习惯',
    is_negative: false,
    scoring_rule: {type: 'time', tiers: [{before: '00:20', score: 5}, {before: '00:40', score: 8}, {default: 10, score: 10}]},
    sort_order: 34,
  },
  {
    name: '相亲相爱',
    type: 'countable',
    category: '品德行为',
    is_negative: false,
    description: '对家人友善，每次+1分，最多+5分',
    scoring_rule: {type: 'countable', score_per_count: 1, max_score: 5},
    sort_order: 40,
  },
  {
    name: '不吵闹',
    type: 'boolean',
    category: '品德行为',
    is_negative: false,
    description: '全天保持安静不吵闹',
    scoring_rule: {type: 'boolean', true_score: 5},
    sort_order: 41,
  },
  {
    name: '不浪费食物',
    type: 'boolean',
    category: '品德行为',
    is_negative: false,
    description: '光盘行动，珍惜粮食不浪费',
    scoring_rule: {type: 'boolean', true_score: 5},
    sort_order: 42,
  },
  {name: '帮助他人', type: 'countable', category: '品德行为', is_negative: false, scoring_rule: {type: 'countable', score_per_count: 5, max_score: 20}, sort_order: 43},
  {name: '诚实守信', type: 'boolean', category: '品德行为', is_negative: false, scoring_rule: {type: 'boolean', true_score: 5}, sort_order: 44},
  {
    name: '做事丢三落四',
    type: 'countable',
    category: '负面行为',
    is_negative: true,
    description: '忘带物品、遗漏任务等，每次扣2分',
    scoring_rule: {type: 'countable', score_per_count: -2, max_score: null},
    sort_order: 50,
  },
  {
    name: '乱发脾气',
    type: 'countable',
    category: '负面行为',
    is_negative: true,
    description: '每发一次脾气扣2分，控制情绪',
    scoring_rule: {type: 'countable', score_per_count: -2, max_score: null},
    sort_order: 51,
  },
  {
    name: '顶嘴不尊重长辈',
    type: 'countable',
    category: '负面行为',
    is_negative: true,
    description: '对长辈不礼貌，每次扣3分',
    scoring_rule: {type: 'countable', score_per_count: -3, max_score: null},
    sort_order: 52,
  },
  {
    name: '拖延写作业',
    type: 'countable',
    category: '负面行为',
    is_negative: true,
    description: '拖延不按时写作业，每次扣1分',
    scoring_rule: {type: 'countable', score_per_count: -1, max_score: null},
    sort_order: 53,
  },
  {
    name: '玩游戏超时',
    type: 'countable',
    category: '负面行为',
    is_negative: true,
    description: '每超时一次扣2分，注意控制游戏时间',
    scoring_rule: {type: 'countable', score_per_count: -2, max_score: null},
    sort_order: 54,
  },
  {
    name: '不讲卫生',
    type: 'countable',
    category: '负面行为',
    is_negative: true,
    description: '不洗手、邋遢、随地乱扔等，每次扣2分',
    scoring_rule: {type: 'countable', score_per_count: -2, max_score: null},
    sort_order: 55,
  },
  {name: '获得表扬', type: 'countable', category: '特殊加分', is_negative: false, scoring_rule: {type: 'countable', score_per_count: 10, max_score: 50}, sort_order: 60},
  {name: '特殊成就', type: 'boolean', category: '特殊加分', is_negative: false, scoring_rule: {type: 'boolean', true_score: 20}, sort_order: 61},
]

const ACHIEVEMENTS = [
  {name: '坚持一周', description: '连续7天打卡', icon: 'star', condition_type: 'streak_days', condition_value: 7, color: '#FF9500'},
  {name: '月度之星', description: '连续30天打卡', icon: 'crown', condition_type: 'streak_days', condition_value: 30, color: '#FFD60A'},
  {name: '积分达人', description: '单周得分超过100分', icon: 'trophy', condition_type: 'weekly_score', condition_value: 100, color: '#FF6B6B'},
  {name: '千分王者', description: '累计总分超过1000分', icon: 'medal', condition_type: 'total_points', condition_value: 1000, color: '#5E5CE6'},
]

const CATEGORY_HINTS = {
  '早晨习惯': '记录起床、洗漱等晨间习惯',
  '学习习惯': '作业、阅读、写日记、朗诵背诵等',
  '收拾养成': '收拾个人物品、帮忙做家务等',
  '健康习惯': '饮食、睡眠、洗澡、喝水、运动等',
  '品德行为': '友爱、守纪、节约、助人、诚实等',
  '负面行为': '丢三落四、发脾气、顶嘴、拖延、游戏超时、不讲卫生等扣分项',
  '特殊加分': '表扬、特殊成就等额外加分',
}

async function seedGlobalPresets() {
  const presetCount = await db.collection('tasks').where({is_preset: true}).count()
  const now = new Date().toISOString()
  if (presetCount.total === 0) {
    for (const task of PRESET_TASKS) {
      const rule = sanitizeScoringRule(task.scoring_rule)
      await db.collection('tasks').add({
        data: {
          ...task,
          scoring_rule: rule,
          user_id: null,
          child_id: null,
          enabled: true,
          is_preset: true,
          default_scoring_rule: rule,
          created_at: now,
        },
      })
    }
    const achCount = await db.collection('achievements').count()
    if (achCount.total === 0) {
      for (const ach of ACHIEVEMENTS) {
        await db.collection('achievements').add({data: {...ach, created_at: now}})
      }
    }
  }
  const presets = await db.collection('tasks').where({is_preset: true}).orderBy('sort_order', 'asc').get()
  return presets.data
}

async function createUserTask(openid, payload) {
  const profile = await ensureProfile(db, openid)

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
  const res = await db.collection('tasks').add({
    data: {
      _openid: openid,
      user_id: userId,
      name,
      type: payload.type || 'boolean',
      category,
      is_negative: !!payload.is_negative,
      scoring_rule: scoringRule,
      default_scoring_rule: scoringRule,
      description,
      child_id: payload.child_id || null,
      enabled: true,
      is_preset: false,
      sort_order: 999,
      created_at: now,
    },
  })

  if (!profile.tasks_initialized) {
    await db.collection('profiles').doc(userId).update({
      data: {tasks_initialized: true, updated_at: now},
    })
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

async function updateUserTask(openid, payload) {
  const profile = await ensureProfile(db, openid)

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

async function setTaskEnabled(openid, payload) {
  const profile = await ensureProfile(db, openid)
  const taskId = (payload.task_id || '').trim()
  const owned = await getOwnedTask(db, openid, profile._id, taskId)
  if (!owned.ok) return owned
  const enabled = payload.enabled !== false
  await db.collection('tasks').doc(taskId).update({data: {enabled}})
  return {ok: true, enabled}
}

async function deleteUserTask(openid, payload) {
  const profile = await ensureProfile(db, openid)
  const taskId = (payload.task_id || '').trim()
  const owned = await getOwnedTask(db, openid, profile._id, taskId)
  if (!owned.ok) return owned
  await db.collection('tasks').doc(taskId).remove()
  return {ok: true}
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID || event.test_openid || event._test_openid
  if (!openid) {
    if (event?.action === 'ping') {
      return {
        ok: true,
        version: '2026-05-20-v2',
        name: 'dbInit',
        warning: '控制台测试无 OPENID，请从小程序内调用或传入 test_openid',
      }
    }
    return {ok: false, message: '无法获取用户身份'}
  }

  try {
    const action = event?.action || 'seedPresets'
    if (action === 'seedPresets') {
      const presets = await seedGlobalPresets()
      return {ok: true, presetCount: presets.length, categoryHints: CATEGORY_HINTS}
    }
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
      return {ok: true, version: '2026-05-20-v2', name: 'dbInit'}
    }
    return {ok: false, message: `未知操作: ${action}`}
  } catch (err) {
    console.error('dbInit error:', err)
    return {ok: false, message: err.message || err.errMsg || '操作失败'}
  }
}
