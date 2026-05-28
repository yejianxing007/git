/**
 * 登录云函数
 * 支持：微信登录（获取 OPENID）、用户名密码注册/登录、指标 CRUD
 */
const cloud = require('wx-server-sdk')
const crypto = require('crypto')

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

// ==================== 密码哈希 ====================

const PBKDF2_ITERATIONS = 10000
const PBKDF2_KEYLEN = 64
const PBKDF2_DIGEST = 'sha512'
const PBKDF2_PREFIX = 'pbkdf2:'

function generateSalt() {
  return crypto.randomBytes(16).toString('hex')
}

/** 旧版 SHA-256（保留用于验证存量密码） */
function hashPasswordLegacy(password, salt) {
  return crypto.createHash('sha256').update(password + salt).digest('hex')
}

/** 新版 PBKDF2 */
function hashPasswordPbkdf2(password, salt) {
  const hash = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEYLEN, PBKDF2_DIGEST)
  return PBKDF2_PREFIX + hash.toString('hex')
}

/** 验证密码（兼容新旧算法） */
function verifyPassword(password, salt, storedHash) {
  if (storedHash.startsWith(PBKDF2_PREFIX)) {
    return hashPasswordPbkdf2(password, salt) === storedHash
  }
  return hashPasswordLegacy(password, salt) === storedHash
}

// ==================== 预设种子 ====================

const PRESET_TASKS_SEED = [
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

// ==================== 预设管理 ====================

const OLD_HOUSEHOLD_CATEGORY = '家务习惯'
const NEW_HOUSEHOLD_CATEGORY = '收拾养成'

/** 将已入库的旧预设/用户指标名称与大类同步为新文案（可重复执行） */
async function patchHouseholdPresetLabels() {
  const now = new Date().toISOString()
  const renames = [
    {
      oldName: '整理房间',
      newName: '收拾个人物品',
      description: '整理书包、床铺、玩具、书桌等物品归置',
    },
    {oldName: '帮忙做饭', newName: '帮忙做家务'},
  ]

  for (const {oldName, newName, description} of renames) {
    let skip = 0
    for (let page = 0; page < 20; page++) {
      const res = await db.collection('tasks').where({name: oldName}).skip(skip).limit(100).get()
      const batch = res.data || []
      if (batch.length === 0) break
      for (const t of batch) {
        const data = {name: newName, category: NEW_HOUSEHOLD_CATEGORY, updated_at: now}
        if (description) data.description = description
        await db.collection('tasks').doc(t._id).update({data})
      }
      if (batch.length < 100) break
      skip += 100
    }
  }

  let catSkip = 0
  for (let page = 0; page < 20; page++) {
    const res = await db
      .collection('tasks')
      .where({category: OLD_HOUSEHOLD_CATEGORY})
      .skip(catSkip)
      .limit(100)
      .get()
    const batch = res.data || []
    if (batch.length === 0) break
    for (const t of batch) {
      await db.collection('tasks').doc(t._id).update({
        data: {category: NEW_HOUSEHOLD_CATEGORY, updated_at: now},
      })
    }
    if (batch.length < 100) break
    catSkip += 100
  }
}

const LEARNING_STUDY_PRESETS = [
  {name: '坚持写日记', type: 'boolean', category: '学习习惯', is_negative: false, scoring_rule: {type: 'boolean', true_score: 5}, sort_order: 13},
  {name: '坚持朗诵背诵', type: 'boolean', category: '学习习惯', is_negative: false, scoring_rule: {type: 'boolean', true_score: 5}, sort_order: 14},
]

/** 学习习惯新增预设；并将旧名称「每天要写日记」「完成朗诵背诵」统一为新名称 */
async function ensureLearningStudyPresets() {
  const now = new Date().toISOString()
  const renames = [
    {oldName: '每天要写日记', newName: '坚持写日记'},
    {oldName: '完成朗诵背诵', newName: '坚持朗诵背诵'},
  ]

  for (const {oldName, newName} of renames) {
    const newPreset = await db.collection('tasks').where({name: newName, is_preset: true}).limit(1).get()
    if (newPreset.data && newPreset.data.length > 0) continue
    const oldRows = await db.collection('tasks').where({name: oldName}).limit(100).get()
    for (const t of oldRows.data || []) {
      await db.collection('tasks').doc(t._id).update({
        data: {name: newName, category: '学习习惯', updated_at: now},
      })
    }
  }

  for (const task of LEARNING_STUDY_PRESETS) {
    const exist = await db.collection('tasks').where({name: task.name, is_preset: true}).limit(1).get()
    if (exist.data && exist.data.length > 0) continue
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
}

const HEALTH_HABIT_PRESETS = [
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
]

/** 健康习惯新增预设；兼容旧名称「运动时长」 */
async function ensureHealthHabitPresets() {
  const now = new Date().toISOString()
  const oldSport = await db.collection('tasks').where({name: '运动时长'}).limit(100).get()
  for (const t of oldSport.data || []) {
    await db.collection('tasks').doc(t._id).update({
      data: {name: '运动锻炼', category: '健康习惯', updated_at: now},
    })
  }

  for (const task of HEALTH_HABIT_PRESETS) {
    const exist = await db.collection('tasks').where({name: task.name, is_preset: true}).limit(1).get()
    if (exist.data && exist.data.length > 0) continue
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

  const sportPreset = await db.collection('tasks').where({name: '运动锻炼', is_preset: true}).limit(1).get()
  if (sportPreset.data && sportPreset.data[0]) {
    await db.collection('tasks').doc(sportPreset.data[0]._id).update({
      data: {sort_order: 34, category: '健康习惯', updated_at: now},
    })
  }
}

const MORAL_BEHAVIOR_PRESETS = [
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
]

/** 品德行为新增预设（可重复执行，已存在则跳过） */
async function ensureMoralBehaviorPresets() {
  const now = new Date().toISOString()
  for (const task of MORAL_BEHAVIOR_PRESETS) {
    const exist = await db.collection('tasks').where({name: task.name, is_preset: true}).limit(1).get()
    if (exist.data && exist.data.length > 0) continue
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
  const sortUpdates = [
    {name: '帮助他人', sort_order: 43},
    {name: '诚实守信', sort_order: 44},
  ]
  for (const {name, sort_order} of sortUpdates) {
    const res = await db.collection('tasks').where({name, is_preset: true}).limit(1).get()
    if (res.data && res.data[0]) {
      await db.collection('tasks').doc(res.data[0]._id).update({
        data: {sort_order, category: '品德行为', updated_at: now},
      })
    }
  }
}

const NEGATIVE_BEHAVIOR_PRESETS = [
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
]

const RETIRED_NEGATIVE_PRESET_NAMES = ['拖延/磨蹭', '不礼貌']

/** 下架已废弃的负面行为预设 */
async function removeRetiredNegativePresets() {
  for (const name of RETIRED_NEGATIVE_PRESET_NAMES) {
    let skip = 0
    for (let page = 0; page < 20; page++) {
      const res = await db.collection('tasks').where({name, is_preset: true}).skip(skip).limit(100).get()
      const batch = res.data || []
      for (const t of batch) {
        await db.collection('tasks').doc(t._id).remove()
      }
      if (batch.length < 100) break
      skip += 100
    }
  }
}

/** 负面行为新增预设（可重复执行，已存在则跳过） */
async function ensureNegativeBehaviorPresets() {
  const now = new Date().toISOString()
  await removeRetiredNegativePresets()
  for (const task of NEGATIVE_BEHAVIOR_PRESETS) {
    const exist = await db.collection('tasks').where({name: task.name, is_preset: true}).limit(1).get()
    if (exist.data && exist.data.length > 0) continue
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
}

async function seedPresetsIfEmpty() {
  const presetCount = await db.collection('tasks').where({is_preset: true}).count()
  const now = new Date().toISOString()
  if (presetCount.total === 0) {
    for (const task of PRESET_TASKS_SEED) {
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
  }
  await patchHouseholdPresetLabels()
  await ensureLearningStudyPresets()
  await ensureHealthHabitPresets()
  await ensureMoralBehaviorPresets()
  await ensureNegativeBehaviorPresets()

  const presetsRes = await db.collection('tasks').where({is_preset: true}).limit(100).get()
  const presets = presetsRes.data || []
  presets.sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999))
  return presets
}

// ==================== 批量添加预设 ====================

async function batchAddUserTasks(openid, payload) {
  const profile = await ensureProfile(db, openid)
  const userId = profile._id
  const presetIds = payload.preset_ids || payload.presetIds || []
  const markInitialized = payload.mark_initialized !== false

  if (!presetIds.length) {
    return {ok: false, message: '请至少选择一个指标'}
  }

  await seedPresetsIfEmpty()

  const existingRes = await db.collection('tasks').where({user_id: userId}).limit(100).get()
  const existingKeys = new Set(
    (existingRes.data || [])
      .filter((t) => t.is_preset !== true)
      .map((t) => normalizeTaskName(t.name)),
  )

  const _ = db.command
  const now = new Date().toISOString()
  let added = 0
  for (let i = 0; i < presetIds.length; i += 20) {
    const chunk = presetIds.slice(i, i + 20)
    const presetsRes = await db.collection('tasks').where({_id: _.in(chunk)}).get()
    for (const preset of presetsRes.data || []) {
      const key = normalizeTaskName(preset.name)
      if (existingKeys.has(key)) continue
      const rule = sanitizeScoringRule(preset.scoring_rule)
      const addRes = await db.collection('tasks').add({
        data: {
          _openid: openid,
          name: preset.name,
          type: preset.type,
          category: preset.category,
          is_negative: !!preset.is_negative,
          scoring_rule: rule,
          default_scoring_rule: sanitizeScoringRule(preset.default_scoring_rule) ?? rule,
          description: preset.description ?? null,
          sort_order: preset.sort_order ?? 999,
          user_id: userId,
          child_id: null,
          enabled: true,
          is_preset: false,
          created_at: now,
        },
      })
      if (addRes._id) {
        existingKeys.add(key)
        added++
      }
    }
  }

  if (added === 0) {
    return {ok: false, message: '所选指标名称均已存在或未找到预设'}
  }

  if (markInitialized && !profile.tasks_initialized) {
    await db.collection('profiles').doc(userId).update({
      data: {tasks_initialized: true, updated_at: now},
    })
  }

  return {ok: true, added, count: added}
}

async function getPresetCatalogAction() {
  const presets = await seedPresetsIfEmpty()
  return {
    ok: true,
    tasks: presets.map((t) => ({
      ...t,
      id: t._id,
    })),
  }
}

// ==================== 创建 / 编辑 / 启停 / 删除指标 ====================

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
    console.error('createUserTask add failed:', err)
    return {ok: false, message: err.message || err.errMsg || '写入指标失败'}
  }

  if (!res._id) {
    return {ok: false, message: '写入 tasks 失败，未返回记录 ID'}
  }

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
  const userId = profile._id
  const taskId = (payload.task_id || '').trim()
  const owned = await getOwnedTask(db, openid, userId, taskId)
  if (!owned.ok) return owned

  const enabled = payload.enabled !== false
  try {
    await db.collection('tasks').doc(taskId).update({data: {enabled}})
  } catch (err) {
    return {ok: false, message: err.message || err.errMsg || '更新失败'}
  }
  return {ok: true, enabled}
}

async function deleteUserTask(openid, payload) {
  const profile = await ensureProfile(db, openid)
  const userId = profile._id
  const taskId = (payload.task_id || '').trim()
  const owned = await getOwnedTask(db, openid, userId, taskId)
  if (!owned.ok) return owned

  try {
    await db.collection('tasks').doc(taskId).remove()
  } catch (err) {
    return {ok: false, message: err.message || err.errMsg || '删除失败'}
  }
  return {ok: true}
}

// ==================== 前端映射 / 列表 ====================

function mapTaskForClient(t) {
  return {
    _id: t._id,
    id: t._id,
    user_id: t.user_id,
    child_id: t.child_id ?? null,
    name: t.name,
    type: t.type,
    category: t.category,
    is_negative: !!t.is_negative,
    scoring_rule: t.scoring_rule,
    default_scoring_rule: t.default_scoring_rule ?? t.scoring_rule,
    description: t.description ?? null,
    enabled: t.enabled !== false,
    sort_order: t.sort_order ?? 999,
    is_preset: false,
    created_at: t.created_at,
  }
}

async function fetchAllTasksForUser(userId) {
  const PAGE = 100
  const MAX = 2000
  const all = []
  for (let skip = 0; skip < MAX; skip += PAGE) {
    const res = await db
      .collection('tasks')
      .where({user_id: userId})
      .orderBy('_id', 'asc')
      .skip(skip)
      .limit(PAGE)
      .get()
    const batch = res.data || []
    all.push(...batch)
    if (batch.length < PAGE) break
  }
  return all
}

/** 仅拉取用户自有指标名称（套用方案时去重，避免全量 tasks 分页超时） */
async function fetchUserOwnedTaskNameKeys(userId) {
  const keys = new Set()
  const PAGE = 100
  const MAX = 500
  for (let skip = 0; skip < MAX; skip += PAGE) {
    const res = await db
      .collection('tasks')
      .where({user_id: userId})
      .field({name: true, is_preset: true})
      .skip(skip)
      .limit(PAGE)
      .get()
    const batch = res.data || []
    for (const t of batch) {
      if (t.is_preset === true) continue
      keys.add(normalizeTaskName(t.name))
    }
    if (batch.length < PAGE) break
  }
  return keys
}

async function fetchAllTasksByOpenid(openid) {
  const PAGE = 100
  const MAX = 2000
  const all = []
  for (let skip = 0; skip < MAX; skip += PAGE) {
    const res = await db
      .collection('tasks')
      .where({_openid: openid})
      .orderBy('_id', 'asc')
      .skip(skip)
      .limit(PAGE)
      .get()
    const batch = res.data || []
    all.push(...batch)
    if (batch.length < PAGE) break
  }
  return all
}

async function listMyTasks(openid) {
  const profile = await ensureProfile(db, openid)
  const userId = profile._id
  const _ = db.command
  const byIdMap = new Map()

  const mergeBatch = (rows) => {
    for (const t of rows || []) {
      if (t.is_preset === true) continue
      byIdMap.set(t._id, t)
    }
  }

  mergeBatch(await fetchAllTasksForUser(userId))

  // 同一微信下挂在其它 profile._id 上的指标一并收回
  try {
    const profRes = await db.collection('profiles').where(_.or([{_openid: openid}, {openid}])).limit(20).get()
    const profileIds = [...new Set((profRes.data || []).map((p) => p._id).filter(Boolean))]
    for (const pid of profileIds) {
      if (pid === userId) continue
      mergeBatch(await fetchAllTasksForUser(pid))
    }
    mergeBatch(await fetchAllTasksByOpenid(openid))
  } catch (e) {
    console.warn('listMyTasks merge by openid failed:', e)
  }

  const all = Array.from(byIdMap.values())
  let repaired = 0
  const now = new Date().toISOString()
  for (const t of all) {
    if (t.is_preset === true) continue
    const patch = {}
    if (t.user_id !== userId) patch.user_id = userId
    if (t._openid !== openid) patch._openid = openid
    if (Object.keys(patch).length > 0) {
      try {
        await db.collection('tasks').doc(t._id).update({data: {...patch, updated_at: now}})
        Object.assign(t, patch)
        repaired++
      } catch (e) {
        console.warn('repair task ownership failed:', t._id, e)
      }
    }
  }
  const userTasks = all.filter((t) => t.is_preset !== true)
  return {
    ok: true,
    userId,
    repaired,
    total: userTasks.length,
    enabledCount: userTasks.filter((t) => t.enabled !== false).length,
    tasks: userTasks.map(mapTaskForClient),
  }
}

// ==================== 维度方案（保存与跨用户套用） ====================

const SCHEME_TITLE_MAX = 24
const SCHEME_DESC_MAX = 80

function generateSchemeShareCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase()
}

async function generateUniqueSchemeShareCode() {
  let code = generateSchemeShareCode()
  for (let i = 0; i < 12; i++) {
    const dup = await db.collection('dimension_schemes').where({share_code: code}).limit(1).get()
    if (!dup.data || dup.data.length === 0) return code
    code = generateSchemeShareCode()
  }
  return code
}

function mapTaskToSchemeItem(t) {
  const rule = sanitizeScoringRule(t.scoring_rule)
  return {
    name: t.name,
    type: t.type,
    category: t.category || '其他',
    is_negative: !!t.is_negative,
    scoring_rule: rule,
    default_scoring_rule: sanitizeScoringRule(t.default_scoring_rule) ?? rule,
    description: t.description ?? null,
    enabled: t.enabled !== false,
    sort_order: t.sort_order ?? 999,
  }
}

function mapSchemeForClient(s, viewerUserId) {
  const items = s.items || []
  const categories = new Set(items.map((i) => i.category || '其他'))
  return {
    _id: s._id,
    id: s._id,
    owner_user_id: s.owner_user_id,
    owner_username: s.owner_username ?? null,
    title: s.title,
    description: s.description ?? null,
    share_code: s.share_code,
    task_count: s.task_count ?? items.length,
    category_count: s.category_count ?? categories.size,
    apply_count: s.apply_count ?? 0,
    created_at: s.created_at,
    source_share_code: s.source_share_code ?? null,
    source_owner_user_id: s.source_owner_user_id ?? null,
    is_mine: viewerUserId ? s.owner_user_id === viewerUserId : false,
  }
}

async function saveDimensionScheme(openid, payload) {
  const profile = await ensureProfile(db, openid)
  const userId = profile._id
  const title = String(payload.title || '').trim()
  const description = String(payload.description || '').trim() || null
  if (!title) return {ok: false, message: '请输入方案名称'}
  if (title.length > SCHEME_TITLE_MAX) {
    return {ok: false, message: `方案名称不能超过${SCHEME_TITLE_MAX}个字符`}
  }
  if (description && description.length > SCHEME_DESC_MAX) {
    return {ok: false, message: `方案说明不能超过${SCHEME_DESC_MAX}个字符`}
  }

  const saveChildId = String(payload.child_id || payload.childId || '').trim() || null

  const allTasks = await fetchAllTasksForUser(userId)
  let userTasks = allTasks.filter((t) => t.is_preset !== true)
  if (saveChildId) {
    userTasks = userTasks.filter(
      (t) => t.child_id == null || t.child_id === '' || String(t.child_id) === saveChildId,
    )
  } else {
    userTasks = userTasks.filter((t) => t.child_id == null || t.child_id === '')
  }
  if (!userTasks.length) {
    return saveChildId
      ? {ok: false, message: '该孩子暂无打卡维度，请先添加或选择其他孩子'}
      : {ok: false, message: '请先添加打卡维度再保存方案'}
  }

  const items = userTasks
    .map(mapTaskToSchemeItem)
    .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999))
  const categories = new Set(items.map((i) => i.category))
  const share_code = await generateUniqueSchemeShareCode()
  const now = new Date().toISOString()

  const addRes = await db.collection('dimension_schemes').add({
    data: {
      _openid: openid,
      owner_user_id: String(userId),
      owner_username: profile.username || null,
      title,
      description,
      share_code,
      task_count: items.length,
      category_count: categories.size,
      items,
      apply_count: 0,
      is_public: false,
      created_at: now,
      updated_at: now,
    },
  })

  const scheme = {
    _id: addRes._id,
    owner_user_id: userId,
    owner_username: profile.username || null,
    title,
    description,
    share_code,
    task_count: items.length,
    category_count: categories.size,
    apply_count: 0,
    created_at: now,
  }
  return {ok: true, scheme: mapSchemeForClient(scheme, userId)}
}

function isCollectionMissingError(e) {
  const msg = String(e?.errMsg || e?.message || e || '')
  return (
    msg.includes('collection not exists') ||
    msg.includes('Db or Table not exist') ||
    msg.includes('-502005') ||
    msg.includes('RESOURCE_NOT_FOUND')
  )
}

const SCHEME_COLLECTION_HINT =
  '请先在云开发控制台创建数据库集合 dimension_schemes，并重新部署 login 云函数'

async function listDimensionSchemes(openid) {
  const profile = await ensureProfile(db, openid)
  const userId = String(profile._id)
  let rows = []
  try {
    const res = await db.collection('dimension_schemes').where({owner_user_id: userId}).limit(50).get()
    rows = res.data || []
  } catch (e) {
    if (isCollectionMissingError(e)) {
      return {ok: true, schemes: [], warning: SCHEME_COLLECTION_HINT}
    }
    console.warn('listDimensionSchemes by owner_user_id failed, try _openid:', e)
    try {
      const res = await db.collection('dimension_schemes').where({_openid: openid}).limit(50).get()
      rows = (res.data || []).filter((s) => String(s.owner_user_id) === userId)
    } catch (e2) {
      if (isCollectionMissingError(e2)) {
        return {ok: true, schemes: [], warning: SCHEME_COLLECTION_HINT}
      }
      return {ok: false, message: '读取方案库失败，请检查 dimension_schemes 集合权限'}
    }
  }
  rows.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
  const schemes = rows.map((s) => ({...mapSchemeForClient(s, userId), is_mine: true}))
  return {ok: true, schemes}
}

async function getDimensionSchemeByShareCode(openid, payload) {
  const profile = await ensureProfile(db, openid)
  const shareCode = String(payload.share_code || payload.shareCode || '')
    .trim()
    .toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(shareCode)) {
    return {ok: false, message: '请输入 6 位方案码'}
  }
  let res
  try {
    res = await db.collection('dimension_schemes').where({share_code: shareCode}).limit(1).get()
  } catch (e) {
    if (isCollectionMissingError(e)) {
      return {ok: false, message: SCHEME_COLLECTION_HINT}
    }
    throw e
  }
  const s = res.data[0]
  if (!s) return {ok: false, message: '未找到该维度方案'}
  return {ok: true, scheme: mapSchemeForClient(s, profile._id)}
}

/** 列出用户当前全部自定义打卡维度（与 listMyTasks 范围一致，用于方案全量替换） */
async function fetchUserCustomTasksForReplace(openid, userId) {
  const _ = db.command
  const byIdMap = new Map()
  const mergeBatch = (rows) => {
    for (const t of rows || []) {
      if (t.is_preset === true) continue
      byIdMap.set(t._id, t)
    }
  }
  mergeBatch(await fetchAllTasksForUser(userId))
  try {
    const profRes = await db.collection('profiles').where(_.or([{_openid: openid}, {openid}])).limit(20).get()
    const profileIds = [...new Set((profRes.data || []).map((p) => p._id).filter(Boolean))]
    for (const pid of profileIds) {
      if (pid === userId) continue
      mergeBatch(await fetchAllTasksForUser(pid))
    }
    mergeBatch(await fetchAllTasksByOpenid(openid))
  } catch (e) {
    console.warn('fetchUserCustomTasksForReplace merge failed:', e)
  }
  return Array.from(byIdMap.values())
}

async function applyDimensionScheme(openid, payload) {
  const profile = await ensureProfile(db, openid)
  const userId = profile._id
  const schemeId = payload.scheme_id || payload.schemeId
  const shareCode = String(payload.share_code || payload.shareCode || '')
    .trim()
    .toUpperCase()
  const childId = String(payload.child_id || payload.childId || '').trim() || null

  let scheme = null
  try {
    if (schemeId) {
      const res = await db.collection('dimension_schemes').doc(schemeId).get()
      scheme = res.data
    } else if (shareCode) {
      const res = await db.collection('dimension_schemes').where({share_code: shareCode}).limit(1).get()
      scheme = res.data[0]
    } else {
      return {ok: false, message: '请指定要套用的方案'}
    }
  } catch (e) {
    if (isCollectionMissingError(e)) {
      return {ok: false, message: SCHEME_COLLECTION_HINT}
    }
    throw e
  }

  if (!scheme) return {ok: false, message: '未找到该维度方案'}

  const items = (scheme.items || []).slice().sort(
    (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999),
  )
  if (!items.length) return {ok: false, message: '方案内容为空'}

  const now = new Date().toISOString()
  const BATCH = 10

  const customTasks = await fetchUserCustomTasksForReplace(openid, userId)
  const tasksToRemove = childId
    ? customTasks.filter((t) => String(t.child_id || '') === childId)
    : customTasks
  let removed = 0
  for (let i = 0; i < tasksToRemove.length; i += BATCH) {
    const chunk = tasksToRemove.slice(i, i + BATCH)
    const counts = await Promise.all(
      chunk.map(async (t) => {
        try {
          await db.collection('tasks').doc(t._id).remove()
          return 1
        } catch (e) {
          console.warn('applyDimensionScheme remove task failed:', t._id, e)
          return 0
        }
      }),
    )
    removed += counts.reduce((a, b) => a + b, 0)
  }

  let added = 0
  for (let i = 0; i < items.length; i += BATCH) {
    const chunk = items.slice(i, i + BATCH)
    const counts = await Promise.all(
      chunk.map(async (item) => {
        const rule = sanitizeScoringRule(item.scoring_rule)
        const addRes = await db.collection('tasks').add({
          data: {
            _openid: openid,
            name: item.name,
            type: item.type,
            category: item.category || '其他',
            is_negative: !!item.is_negative,
            scoring_rule: rule,
            default_scoring_rule: sanitizeScoringRule(item.default_scoring_rule) ?? rule,
            description: item.description ?? null,
            sort_order: item.sort_order ?? 999,
            user_id: userId,
            child_id: childId,
            enabled: item.enabled !== false,
            is_preset: false,
            created_at: now,
          },
        })
        return addRes._id ? 1 : 0
      }),
    )
    added += counts.reduce((a, b) => a + b, 0)
  }

  if (added === 0) {
    return {ok: false, message: '方案写入失败，请稍后重试'}
  }

  const _ = db.command
  try {
    await db.collection('dimension_schemes').doc(scheme._id).update({
      data: {apply_count: _.inc(1), updated_at: now},
    })
  } catch (e) {
    console.warn('increment scheme apply_count failed:', e)
  }

  if (!profile.tasks_initialized) {
    await db.collection('profiles').doc(userId).update({
      data: {tasks_initialized: true, updated_at: now},
    })
  }

  return {
    ok: true,
    added,
    removed,
    replaced: true,
    scope: childId ? 'child' : 'global',
    child_id: childId,
    scheme_title: scheme.title,
  }
}

/** 将他人分享的方案复制到当前用户的「我的方案库」（可再次转发） */
async function cloneDimensionSchemeToLibrary(openid, payload) {
  const profile = await ensureProfile(db, openid)
  const userId = profile._id
  const shareCode = String(payload.share_code || payload.shareCode || '')
    .trim()
    .toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(shareCode)) {
    return {ok: false, message: '无效的方案码'}
  }

  let source = null
  try {
    const res = await db.collection('dimension_schemes').where({share_code: shareCode}).limit(1).get()
    source = res.data[0]
  } catch (e) {
    if (isCollectionMissingError(e)) {
      return {ok: false, message: SCHEME_COLLECTION_HINT}
    }
    throw e
  }
  if (!source) return {ok: false, message: '未找到该维度方案'}

  const items = (source.items || []).map((it) => ({
    ...it,
    scoring_rule: sanitizeScoringRule(it.scoring_rule),
    default_scoring_rule:
      sanitizeScoringRule(it.default_scoring_rule) ?? sanitizeScoringRule(it.scoring_rule),
  }))
  if (!items.length) return {ok: false, message: '方案内容为空'}

  let existingMine = []
  try {
    const mineRes = await db.collection('dimension_schemes').where({owner_user_id: String(userId)}).limit(50).get()
    existingMine = mineRes.data || []
  } catch (e) {
    if (isCollectionMissingError(e)) {
      return {ok: false, message: SCHEME_COLLECTION_HINT}
    }
    throw e
  }
  const dup = existingMine.find((s) => String(s.source_share_code || '').toUpperCase() === shareCode)
  if (dup) {
    return {
      ok: true,
      already_saved: true,
      message: '该方案已在您的方案库中',
      scheme: mapSchemeForClient(dup, userId),
    }
  }

  const customTitle = String(payload.title || '').trim()
  const fromName = source.owner_username || '好友'
  let title = customTitle || `${source.title}（来自${fromName}）`
  if (title.length > SCHEME_TITLE_MAX) {
    title = title.slice(0, SCHEME_TITLE_MAX)
  }

  const categories = new Set(items.map((i) => i.category || '其他'))
  const newShareCode = await generateUniqueSchemeShareCode()
  const now = new Date().toISOString()
  const addRes = await db.collection('dimension_schemes').add({
    data: {
      _openid: openid,
      owner_user_id: String(userId),
      owner_username: profile.username || null,
      title,
      description: source.description ?? null,
      share_code: newShareCode,
      task_count: items.length,
      category_count: categories.size,
      items,
      apply_count: 0,
      is_public: false,
      source_share_code: shareCode,
      source_owner_user_id: source.owner_user_id,
      created_at: now,
      updated_at: now,
    },
  })

  const saved = {
    _id: addRes._id,
    owner_user_id: userId,
    owner_username: profile.username || null,
    title,
    description: source.description ?? null,
    share_code: newShareCode,
    task_count: items.length,
    category_count: categories.size,
    apply_count: 0,
    source_share_code: shareCode,
    source_owner_user_id: source.owner_user_id ?? null,
    created_at: now,
  }
  return {ok: true, scheme: mapSchemeForClient(saved, userId)}
}

async function deleteDimensionScheme(openid, payload) {
  const profile = await ensureProfile(db, openid)
  const schemeId = payload.scheme_id || payload.schemeId
  if (!schemeId) return {ok: false, message: '缺少方案 ID'}
  let scheme = null
  try {
    const res = await db.collection('dimension_schemes').doc(schemeId).get()
    scheme = res.data
  } catch (e) {
    console.warn('get scheme for delete failed:', e)
  }
  if (!scheme) return {ok: false, message: '方案不存在'}
  if (scheme.owner_user_id !== profile._id) {
    return {ok: false, message: '只能删除自己发布的方案'}
  }
  await db.collection('dimension_schemes').doc(schemeId).remove()
  return {ok: true}
}

// ==================== 用户邀请码（家庭共享） ====================

function generateUserInviteCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase()
}

async function ensureProfileUserInviteCode(db, profileId) {
  const res = await db.collection('profiles').doc(profileId).get()
  const p = res.data
  if (!p) return null
  const existing = p.user_invite_code ? String(p.user_invite_code).trim().toUpperCase() : ''
  if (/^[A-Z0-9]{6}$/.test(existing)) return existing
  let code = generateUserInviteCode()
  for (let i = 0; i < 10; i++) {
    const dup = await db.collection('profiles').where({user_invite_code: code}).limit(1).get()
    if (!dup.data || dup.data.length === 0) break
    code = generateUserInviteCode()
  }
  const now = new Date().toISOString()
  await db.collection('profiles').doc(profileId).update({
    data: {user_invite_code: code, updated_at: now},
  })
  return code
}

async function joinByUserInviteCode(db, code, joinerUserId) {
  const normalized = String(code || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(normalized)) {
    return {ok: false, result: 'not_found'}
  }
  const invRes = await db.collection('profiles').where({user_invite_code: normalized}).limit(1).get()
  const inviter = invRes.data && invRes.data[0]
  if (!inviter) return {ok: false, result: 'not_found'}
  if (inviter._id === joinerUserId) return {ok: true, result: 'already'}

  const kidsRes = await db.collection('children').where({user_id: inviter._id}).get()
  const kids = kidsRes.data || []
  if (!kids.length) {
    return {ok: false, result: 'no_children', message: '对方尚未添加孩子'}
  }

  const now = new Date().toISOString()
  let added = 0
  for (const doc of kids) {
    const guardians = doc.guardian_user_ids || []
    if (guardians.includes(joinerUserId)) continue
    await db.collection('children').doc(doc._id).update({
      data: {guardian_user_ids: [...guardians, joinerUserId], updated_at: now},
    })
    added++
  }
  if (added === 0) return {ok: true, result: 'already'}

  try {
    await db.collection('profiles').doc(joinerUserId).update({
      data: {invited_by_user_id: inviter._id, updated_at: now},
    })
  } catch (e) {
    console.warn('save invited_by_user_id failed:', e)
  }
  return {ok: true, result: 'success', childCount: kids.length}
}

async function joinByChildShareCode(db, code, joinerUserId) {
  const normalized = String(code || '').trim().toUpperCase()
  const res = await db.collection('children').where({share_code: normalized}).limit(1).get()
  const child = res.data && res.data[0]
  if (!child) return {ok: false, result: 'not_found'}
  if (child.user_id === joinerUserId) return {ok: true, result: 'already'}
  const guardians = child.guardian_user_ids || []
  if (guardians.includes(joinerUserId)) return {ok: true, result: 'already'}
  await db.collection('children').doc(child._id).update({
    data: {
      guardian_user_ids: [...guardians, joinerUserId],
      updated_at: new Date().toISOString(),
    },
  })
  return {ok: true, result: 'success', childCount: 1}
}

async function joinByInviteCode(db, code, joinerUserId) {
  const userJoin = await joinByUserInviteCode(db, code, joinerUserId)
  if (userJoin.result === 'success' || userJoin.result === 'already') return userJoin
  if (userJoin.result === 'no_children') return userJoin
  if (userJoin.result !== 'not_found') return userJoin
  return joinByChildShareCode(db, code, joinerUserId)
}

// ==================== 主入口 ====================

exports.main = async (event, context) => {
  try {
    return await handleLogin(event)
  } catch (err) {
    console.error('login cloud function error:', err)
    const msg = err?.errMsg || err?.message || '服务器错误'
    return {ok: false, message: msg}
  }
}

function resolveOpenId(wxContext, event) {
  return wxContext.OPENID || event.test_openid || event._test_openid || ''
}

async function handleLogin(event) {
  const {action, username, password, code, inviteCode} = event
  const wxContext = cloud.getWXContext()
  const openid = resolveOpenId(wxContext, event)

  if (!openid) {
    if (action === 'ping') {
      return {
        ok: true,
        version: '2026-05-20-v2',
        warning:
          '控制台「云端测试」没有微信用户上下文，OPENID 为空属正常。请用小程序内「设置→测试云函数」验证，或传入 test_openid',
        consoleTest: true,
        actions: [
          'getOpenId', 'getPresetCatalog', 'batchAddUserTasks',
          'createUserTask', 'updateUserTask', 'setTaskEnabled',
          'deleteUserTask', 'listMyTasks', 'ping',
        ],
      }
    }
    return {
      ok: false,
      message:
        '无法获取用户身份：请先在小程序内使用（会自动 wx.login），勿仅在云开发控制台空测业务接口',
    }
  }

  // 获取或创建用户的 profile
  const profileRes = await db.collection('profiles').where({_openid: openid}).get()
  let profile = profileRes.data[0]

  switch (action) {
    case 'getOpenId': {
      profile = await ensureProfile(db, openid)
      await ensureProfileUserInviteCode(db, profile._id)
      const fresh = await db.collection('profiles').doc(profile._id).get()
      return {ok: true, openid, profile: fresh.data || profile}
    }

    case 'ensureUserInviteCode': {
      profile = await ensureProfile(db, openid)
      const userInviteCode = await ensureProfileUserInviteCode(db, profile._id)
      const fresh = await db.collection('profiles').doc(profile._id).get()
      return {ok: true, user_invite_code: userInviteCode, profile: fresh.data || profile}
    }

    case 'joinByInviteCode': {
      profile = await ensureProfile(db, openid)
      if (!code) return {ok: false, message: '请输入邀请码'}
      return joinByInviteCode(db, code, profile._id)
    }

    case 'getPresetCatalog': {
      return await getPresetCatalogAction()
    }

    case 'batchAddUserTasks': {
      return await batchAddUserTasks(openid, event)
    }

    case 'saveDimensionScheme': {
      return await saveDimensionScheme(openid, event)
    }

    case 'listDimensionSchemes': {
      return await listDimensionSchemes(openid)
    }

    case 'getDimensionSchemeByShareCode': {
      return await getDimensionSchemeByShareCode(openid, event)
    }

    case 'applyDimensionScheme': {
      return await applyDimensionScheme(openid, event)
    }

    case 'deleteDimensionScheme': {
      return await deleteDimensionScheme(openid, event)
    }

    case 'cloneDimensionSchemeToLibrary': {
      return await cloneDimensionSchemeToLibrary(openid, event)
    }

    case 'login': {
      if (!username || !password) {
        return {ok: false, message: '用户名和密码不能为空'}
      }
      const userRes = await db.collection('profiles').where({username}).get()
      if (userRes.data.length === 0) {
        return {ok: false, message: '用户名或密码错误'}
      }
      const user = userRes.data[0]
      if (!verifyPassword(password, user.password_salt, user.password_hash)) {
        return {ok: false, message: '用户名或密码错误'}
      }
      // 旧版 SHA-256 密码自动升级为 PBKDF2
      if (!user.password_hash.startsWith(PBKDF2_PREFIX)) {
        const newHash = hashPasswordPbkdf2(password, user.password_salt)
        try {
          await db.collection('profiles').doc(user._id).update({
            data: {password_hash: newHash, updated_at: new Date().toISOString()},
          })
        } catch (e) {
          console.warn('upgrade password hash failed:', e)
        }
      }
      // 如果已有的 profile 属于其他 openid，则绑定当前 openid
      if (user._openid !== openid) {
        if (profile && profile._id !== user._id) {
          return {ok: false, message: '当前微信已绑定其他账号'}
        }
        await db.collection('profiles').doc(user._id).update({
          data: {_openid: openid, openid, updated_at: new Date().toISOString()},
        })
      }
      return {ok: true, profile: user}
    }

    case 'register': {
      if (!username || !password) {
        return {ok: false, message: '用户名和密码不能为空'}
      }
      if (!/^[a-zA-Z0-9_]+$/.test(username)) {
        return {ok: false, message: '用户名只能包含字母、数字和下划线'}
      }
      if (password.length < 6) {
        return {ok: false, message: '密码至少6位'}
      }

      if (profile) {
        return {ok: false, message: '当前微信已注册账号'}
      }

      const existing = await db.collection('profiles').where({username}).get()
      if (existing.data.length > 0) {
        return {ok: false, message: '用户名已被注册'}
      }

      const salt = generateSalt()
      const hashed = hashPasswordPbkdf2(password, salt)
      const now = new Date().toISOString()

      let userInviteCode = generateUserInviteCode()
      for (let i = 0; i < 10; i++) {
        const dup = await db.collection('profiles').where({user_invite_code: userInviteCode}).limit(1).get()
        if (!dup.data || dup.data.length === 0) break
        userInviteCode = generateUserInviteCode()
      }

      const newProfile = {
        _openid: openid,
        openid,
        username,
        password_hash: hashed,
        password_salt: salt,
        role: 'user',
        tasks_initialized: false,
        user_invite_code: userInviteCode,
        created_at: now,
        updated_at: now,
      }

      const addRes = await db.collection('profiles').add({data: newProfile})
      const userId = addRes._id
      let joinResult = null
      const inv = inviteCode || code
      if (inv) {
        joinResult = await joinByInviteCode(db, inv, userId)
      }
      const fresh = await db.collection('profiles').doc(userId).get()
      return {
        ok: true,
        profile: fresh.data || {...newProfile, _id: userId},
        joinResult,
      }
    }

    case 'createUserTask': {
      return await createUserTask(openid, event)
    }

    case 'updateUserTask': {
      return await updateUserTask(openid, event)
    }

    case 'setTaskEnabled': {
      return await setTaskEnabled(openid, event)
    }

    case 'deleteUserTask': {
      return await deleteUserTask(openid, event)
    }

    case 'listMyTasks': {
      return await listMyTasks(openid)
    }

    case 'bindWechat': {
      if (!profile) {
        return {ok: false, message: '未找到账号'}
      }
      if (!username || !password) {
        return {ok: false, message: '用户名和密码不能为空'}
      }
      const userRes = await db.collection('profiles').where({username}).get()
      if (userRes.data.length === 0) {
        return {ok: false, message: '用户名或密码错误'}
      }
      const user = userRes.data[0]
      if (!verifyPassword(password, user.password_salt, user.password_hash)) {
        return {ok: false, message: '用户名或密码错误'}
      }
      // 旧版 SHA-256 密码自动升级
      if (!user.password_hash.startsWith(PBKDF2_PREFIX)) {
        const newHash = hashPasswordPbkdf2(password, user.password_salt)
        try {
          await db.collection('profiles').doc(user._id).update({
            data: {password_hash: newHash, updated_at: new Date().toISOString()},
          })
        } catch (e) {
          console.warn('upgrade password hash failed:', e)
        }
      }
      await db.collection('profiles').doc(user._id).update({
        data: {_openid: openid, openid, updated_at: new Date().toISOString()},
      })
      return {ok: true, profile: user}
    }

    case 'ping': {
      return {
        ok: true,
        version: '2026-05-21-schemes',
        env: cloud.DYNAMIC_CURRENT_ENV,
        openid: openid ? `${openid.slice(0, 6)}…` : null,
        actions: [
          'getOpenId', 'getPresetCatalog', 'batchAddUserTasks',
          'createUserTask', 'updateUserTask', 'setTaskEnabled',
          'deleteUserTask', 'listMyTasks', 'ping',
          'saveDimensionScheme', 'listDimensionSchemes',
          'getDimensionSchemeByShareCode', 'applyDimensionScheme',
          'deleteDimensionScheme',
        ],
      }
    }

    default:
      return {
        ok: false,
        message: `未知操作「${action || ''}」，请重新部署 cloudfunctions/login`,
      }
  }
}
