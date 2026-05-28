/**
 * 互送积分：余额公式与校验逻辑（本地 Node 运行，无需微信环境）
 * 与 cloudfunctions/points/utils.js computeChildBalance 保持一致
 */
import assert from 'node:assert/strict'

function computeChildBalance({dailyScores, gameSpent, rewardSpent, transfersOut, transfersIn}) {
  const totalScore = dailyScores.reduce((s, v) => s + v, 0)
  const outAmt = transfersOut.reduce((s, v) => s + v, 0)
  const inAmt = transfersIn.reduce((s, v) => s + v, 0)
  return Math.max(0, totalScore - gameSpent - rewardSpent + inAmt - outAmt)
}

function validateTransfer({fromId, toId, amount, fromBalance}) {
  if (!fromId || !toId) return {ok: false, message: '请选择转出和转入孩子'}
  if (fromId === toId) return {ok: false, message: '不能转给自己'}
  const amt = Math.floor(Number(amount))
  if (!Number.isFinite(amt) || amt <= 0) return {ok: false, message: '请输入正整数积分'}
  if (amt > 99999) return {ok: false, message: '单次转出不能超过 99999 分'}
  if (amt > fromBalance) return {ok: false, message: `转出方积分不足，当前可用 ${fromBalance} 分`}
  return {ok: true, amt}
}

function simulateTransfer(state, fromId, toId, amount) {
  const fromBal = balanceOf(state[fromId])
  const check = validateTransfer({fromId, toId, amount, fromBalance: fromBal})
  if (!check.ok) return {ok: false, message: check.message}

  const toBal = balanceOf(state[toId])
  const amt = check.amt
  state[fromId].transfersOut.push(amt)
  state[toId].transfersIn.push(amt)
  const fromAfter = fromBal - amt
  const toAfter = toBal + amt
  return {
    ok: true,
    fromAfter,
    toAfter,
    fromBal,
    toBal,
  }
}

function makeChild(dailyScores = [], gameSpent = 0, rewardSpent = 0) {
  return {dailyScores, gameSpent, rewardSpent, transfersOut: [], transfersIn: []}
}

function balanceOf(state) {
  const c = state
  return computeChildBalance({
    dailyScores: c.dailyScores,
    gameSpent: c.gameSpent,
    rewardSpent: c.rewardSpent,
    transfersOut: c.transfersOut,
    transfersIn: c.transfersIn,
  })
}

// --- tests ---
let passed = 0
function test(name, fn) {
  try {
    fn()
    console.log(`  ✓ ${name}`)
    passed++
  } catch (e) {
    console.error(`  ✗ ${name}`)
    console.error(`    ${e.message}`)
    process.exitCode = 1
  }
}

console.log('互送积分逻辑测试\n')

test('基础余额 = 打卡分 - 兑换', () => {
  const bal = computeChildBalance({
    dailyScores: [10, 20, 5],
    gameSpent: 8,
    rewardSpent: 2,
    transfersOut: [],
    transfersIn: [],
  })
  assert.equal(bal, 25)
})

test('互送后双方余额守恒', () => {
  const state = {
    a: makeChild([100]),
    b: makeChild([50]),
  }
  const r = simulateTransfer(state, 'a', 'b', 30)
  assert.equal(r.ok, true)
  assert.equal(r.fromAfter, 70)
  assert.equal(r.toAfter, 80)
  assert.equal(balanceOf(state.a), 70)
  assert.equal(balanceOf(state.b), 80)
  assert.equal(balanceOf(state.a) + balanceOf(state.b), 150)
})

test('往返互送后总积分不变', () => {
  const state = {
    a: makeChild([80], 10, 5),
    b: makeChild([40]),
  }
  const sum0 = balanceOf(state.a) + balanceOf(state.b)
  simulateTransfer(state, 'a', 'b', 20)
  simulateTransfer(state, 'b', 'a', 15)
  const sum1 = balanceOf(state.a) + balanceOf(state.b)
  assert.equal(sum0, sum1)
})

test('积分不足时拒绝转出', () => {
  const state = {a: makeChild([10]), b: makeChild([0])}
  const r = simulateTransfer(state, 'a', 'b', 11)
  assert.equal(r.ok, false)
  assert.match(r.message, /积分不足/)
})

test('不能转给自己', () => {
  const r = validateTransfer({fromId: 'x', toId: 'x', amount: 5, fromBalance: 100})
  assert.equal(r.ok, false)
  assert.equal(r.message, '不能转给自己')
})

test('非法数量拒绝', () => {
  assert.equal(validateTransfer({fromId: 'a', toId: 'b', amount: 0, fromBalance: 10}).ok, false)
  assert.equal(validateTransfer({fromId: 'a', toId: 'b', amount: -3, fromBalance: 10}).ok, false)
  assert.equal(validateTransfer({fromId: 'a', toId: 'b', amount: 1.9, fromBalance: 10}).ok, true)
  assert.equal(validateTransfer({fromId: 'a', toId: 'b', amount: 1.9, fromBalance: 10}).amt, 1)
})

test('余额不为负', () => {
  const state = {a: makeChild([5], 20, 0), b: makeChild([0])}
  assert.equal(balanceOf(state.a), 0)
})

console.log(`\n${passed} 项通过`)
if (process.exitCode) process.exit(process.exitCode)
