/**
 * 孩子间积分互送（事务 + 流水）
 */
const cloud = require('wx-server-sdk')

cloud.init({env: cloud.DYNAMIC_CURRENT_ENV})

const db = cloud.database()

const {
  ensureProfile,
  assertCanManageChild,
  computeChildBalance,
} = require('./utils')

const TRANSFER_MAX_ATTEMPTS = 3

function isCollectionNotExistError(err) {
  const code = err?.errCode
  const msg = String(err?.errMsg || err?.message || '')
  return code === -502005 || /not exist|collection not exists/i.test(msg)
}

function isTransactionBusyError(err) {
  const code = err?.errCode
  const msg = String(err?.errMsg || err?.message || '')
  return code === -501001 || /TransactionBusy|transaction is busy/i.test(msg)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const MANUAL_CREATE_MSG =
  '云数据库缺少集合 point_transfers。请打开：微信开发者工具 → 云开发 → 数据库 → 添加集合，名称填 point_transfers，然后重新部署 points 云函数后再试。'

/** 云函数内 add 可自动建表；事务 add 前必须已存在该集合 */
async function ensurePointTransfersCollection() {
  try {
    await db.collection('point_transfers').limit(1).get()
    return {ok: true, created: false}
  } catch (err) {
    if (!isCollectionNotExistError(err)) throw err
  }
  try {
    const now = new Date().toISOString()
    await db.collection('point_transfers').add({
      data: {
        _init: true,
        user_id: '__collection_init__',
        from_child_id: '__init__',
        to_child_id: '__init__',
        amount: 0,
        from_balance_before: 0,
        from_balance_after: 0,
        to_balance_before: 0,
        to_balance_after: 0,
        operator_user_id: '__init__',
        created_at: now,
      },
    })
    return {ok: true, created: true, message: '已创建 point_transfers 集合'}
  } catch (addErr) {
    console.error('ensurePointTransfers add failed:', addErr)
    if (isCollectionNotExistError(addErr)) {
      return {ok: false, message: MANUAL_CREATE_MSG, need_manual_create: true}
    }
    throw addErr
  }
}

/**
 * 非事务转账：事务内全表扫描 daily_records 易触发 TransactionBusy（-501001）
 */
async function transferBetweenChildren(userId, event, attempt = 0) {
  const fromId = event.from_child_id || event.fromChildId
  const toId = event.to_child_id || event.toChildId
  const amt = Math.floor(Number(event.amount))

  if (!fromId || !toId) return {ok: false, message: '请选择转出和转入孩子'}
  if (fromId === toId) return {ok: false, message: '不能转给自己'}
  if (!Number.isFinite(amt) || amt <= 0) return {ok: false, message: '请输入正整数积分'}
  if (amt > 99999) return {ok: false, message: '单次转出不能超过 99999 分'}

  const fromAccess = await assertCanManageChild(db, userId, fromId)
  if (!fromAccess.ok) return fromAccess
  const toAccess = await assertCanManageChild(db, userId, toId)
  if (!toAccess.ok) return toAccess

  const ensured = await ensurePointTransfersCollection()
  if (!ensured.ok) return ensured

  try {
    const [fromBal, toBal] = await Promise.all([
      computeChildBalance(db, fromId),
      computeChildBalance(db, toId),
    ])
    if (fromBal < amt) {
      return {ok: false, message: `转出方积分不足，当前可用 ${fromBal} 分`}
    }

    const fromAfter = fromBal - amt
    const toAfter = toBal + amt
    const now = new Date().toISOString()

    const addRes = await db.collection('point_transfers').add({
      data: {
        user_id: userId,
        from_child_id: fromId,
        to_child_id: toId,
        amount: amt,
        from_balance_before: fromBal,
        from_balance_after: fromAfter,
        to_balance_before: toBal,
        to_balance_after: toAfter,
        operator_user_id: userId,
        created_at: now,
      },
    })

    await Promise.all([
      db.collection('children').doc(fromId).update({
        data: {total_points: fromAfter, updated_at: now},
      }),
      db.collection('children').doc(toId).update({
        data: {total_points: toAfter, updated_at: now},
      }),
    ])

    return {
      ok: true,
      message: '转账成功',
      amount: amt,
      from_child_id: fromId,
      to_child_id: toId,
      transfer_id: addRes._id,
      from_balance: fromAfter,
      to_balance: toAfter,
      from_balance_before: fromBal,
      to_balance_before: toBal,
    }
  } catch (err) {
    if (isCollectionNotExistError(err) && attempt < TRANSFER_MAX_ATTEMPTS - 1) {
      const again = await ensurePointTransfersCollection()
      if (again.ok) {
        await sleep(200)
        return transferBetweenChildren(userId, event, attempt + 1)
      }
      return {ok: false, message: MANUAL_CREATE_MSG, need_manual_create: true}
    }
    if (isTransactionBusyError(err) && attempt < TRANSFER_MAX_ATTEMPTS - 1) {
      await sleep(200 * (attempt + 1))
      return transferBetweenChildren(userId, event, attempt + 1)
    }
    if (isCollectionNotExistError(err)) {
      return {ok: false, message: MANUAL_CREATE_MSG, need_manual_create: true}
    }
    if (isTransactionBusyError(err)) {
      return {ok: false, message: '数据库繁忙，请 2 秒后重试'}
    }
    const msg = err?.message || err?.errMsg || '转账失败，请稍后重试'
    return {ok: false, message: msg}
  }
}

async function listPointTransfers(userId, event) {
  const limit = Math.min(Math.max(Number(event.limit) || 30, 1), 50)
  try {
    const res = await db
      .collection('point_transfers')
      .where({user_id: userId})
      .orderBy('created_at', 'desc')
      .limit(limit)
      .get()
    const rows = (res.data || [])
      .filter((r) => r.from_child_id !== '__init__' && r.user_id !== '__collection_init__')
      .map((r) => ({
      id: r._id,
      user_id: r.user_id,
      from_child_id: r.from_child_id,
      to_child_id: r.to_child_id,
      amount: r.amount,
      from_balance_before: r.from_balance_before,
      from_balance_after: r.from_balance_after,
      to_balance_before: r.to_balance_before,
      to_balance_after: r.to_balance_after,
      operator_user_id: r.operator_user_id,
      created_at: r.created_at,
    }))
    return {ok: true, transfers: rows}
  } catch (err) {
    console.error('listPointTransfers error:', err)
    return {ok: false, message: '加载流水失败', transfers: []}
  }
}

/** 查询单个孩子当前可用积分（与转账校验一致） */
async function getChildBalance(userId, event) {
  const childId = event.child_id || event.childId
  if (!childId) return {ok: false, message: '缺少孩子 ID'}
  const access = await assertCanManageChild(db, userId, childId)
  if (!access.ok) return access
  const balance = await computeChildBalance(db, childId)
  return {ok: true, child_id: childId, balance}
}

/** 批量查询多个孩子可用积分（积分互送页展示用） */
async function getChildrenBalances(userId, event) {
  const raw = event.child_ids || event.childIds || []
  const childIds = Array.isArray(raw) ? raw.filter(Boolean) : []
  if (childIds.length === 0) return {ok: false, message: '缺少孩子 ID 列表'}

  const balances = {}
  for (const childId of childIds) {
    const access = await assertCanManageChild(db, userId, childId)
    if (!access.ok) return access
    balances[childId] = await computeChildBalance(db, childId)
  }
  return {ok: true, balances}
}

exports.main = async (event) => {
  try {
    const wxContext = cloud.getWXContext()
    const openid = wxContext.OPENID || event.test_openid || ''
    if (!openid) {
      return {
        ok: false,
        message: '无法获取用户身份，请在小程序内操作',
      }
    }

    const profile = await ensureProfile(db, openid)
    const userId = profile._id
    const action = event.action || 'transferBetweenChildren'

    const needsTransfers =
      action === 'transferBetweenChildren' ||
      action === 'listPointTransfers' ||
      action === 'getChildBalance' ||
      action === 'getChildrenBalances' ||
      action === 'ensurePointTransfers' ||
      action === 'ping'

    let collectionEnsure = {ok: true, created: false}
    if (needsTransfers) {
      collectionEnsure = await ensurePointTransfersCollection()
      if (!collectionEnsure.ok) {
        return {ok: false, message: collectionEnsure.message || '无法初始化 point_transfers 集合'}
      }
    }

    switch (action) {
      case 'ensurePointTransfers':
        return collectionEnsure
      case 'transferBetweenChildren':
        return await transferBetweenChildren(userId, event)
      case 'listPointTransfers':
        return await listPointTransfers(userId, event)
      case 'getChildBalance':
        return await getChildBalance(userId, event)
      case 'getChildrenBalances':
        return await getChildrenBalances(userId, event)
      case 'ping':
        return {
          ok: true,
          version: '2026-05-21-points-v4-notx',
          point_transfers: collectionEnsure,
          actions: [
            'transferBetweenChildren',
            'listPointTransfers',
            'getChildBalance',
            'getChildrenBalances',
            'ensurePointTransfers',
            'ping',
          ],
        }
      default:
        return {ok: false, message: `未知操作「${action}」`}
    }
  } catch (err) {
    console.error('points cloud function error:', err)
    return {ok: false, message: err?.message || '服务器错误'}
  }
}
