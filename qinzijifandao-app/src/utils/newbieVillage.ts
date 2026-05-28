import Taro from '@tarojs/taro'
import type {Task} from '@/db/types'

export const NEWBIE_VILLAGE_TITLE = '新手村'

const DONE_KEY_PREFIX = 'newbie_village_done_'
const CHECKIN_PENDING_PREFIX = 'newbie_village_checkin_'

/** 运行时读取路由上的 village 参数（勿在 useMemo 首屏缓存） */
export function readVillageParamFromRoute(): boolean {
  const p = Taro.getCurrentInstance().router?.params
  const v = p?.village
  return v === '1' || v === 'true'
}

export function setVillageCheckinPending(userId: string, childId: string): void {
  Taro.setStorageSync(`${CHECKIN_PENDING_PREFIX}${userId}`, childId)
}

export function clearVillageCheckinPending(userId: string): void {
  Taro.removeStorageSync(`${CHECKIN_PENDING_PREFIX}${userId}`)
}

export function getVillageCheckinPendingChildId(userId: string): string {
  return String(Taro.getStorageSync(`${CHECKIN_PENDING_PREFIX}${userId}`) || '').trim()
}

/** 是否处于新手村第 3 步打卡（路由参数或本地 pending 标记） */
export function isInVillageCheckinFlow(userId?: string): boolean {
  if (readVillageParamFromRoute()) return true
  if (userId && getVillageCheckinPendingChildId(userId)) return true
  return false
}

/** 新手村默认习惯包（名称与云端预设一致） */
export const STARTER_PACKS = [
  {
    id: 'study',
    title: '学习习惯入门',
    desc: '适合小学生：起床、日记、阅读',
    icon: 'i-mdi-book-education',
    taskNames: ['早上自行起床', '坚持写日记', '读课外书'],
  },
  {
    id: 'daily',
    title: '好习惯组合',
    desc: '作息 + 家务 + 品德，轻松上手',
    icon: 'i-mdi-heart',
    taskNames: ['早上自行起床', '收拾个人物品', '相亲相爱'],
  },
] as const

export function isNewbieVillageDone(userId: string): boolean {
  return !!Taro.getStorageSync(`${DONE_KEY_PREFIX}${userId}`)
}

export function markNewbieVillageDone(userId: string): void {
  Taro.setStorageSync(`${DONE_KEY_PREFIX}${userId}`, '1')
  clearVillageCheckinPending(userId)
  clearVillageSuccessView(userId)
}

/** 新手村毕业：写完成标记并 reLaunch 到首页（清掉打卡页栈） */
export function finishNewbieVillageAndGoHome(userId: string): void {
  markNewbieVillageDone(userId)
  Taro.reLaunch({
    url: '/pages/index/index',
    fail: (err) => {
      console.warn('[newbieVillage] reLaunch index failed', err)
      Taro.switchTab({url: '/pages/index/index'})
    },
  })
}

export function clearNewbieVillageDone(userId: string): void {
  Taro.removeStorageSync(`${DONE_KEY_PREFIX}${userId}`)
}

/** 习惯包对应的预设任务（用于新手村第 2 步展示勾选列表） */
export function getStarterPackTasks(catalog: Task[], packId: string): Task[] {
  const pack = STARTER_PACKS.find((p) => p.id === packId) ?? STARTER_PACKS[0]
  const nameSet = new Set(pack.taskNames.map((n) => n.trim()))
  const matched = catalog.filter((t) => t.is_preset && nameSet.has(t.name.trim()))
  if (matched.length > 0) return matched
  return catalog.filter((t) => t.is_preset && !t.is_negative).slice(0, 5)
}

export function resolveStarterPresetIds(catalog: Task[], packId: string): string[] {
  const pack = STARTER_PACKS.find((p) => p.id === packId) ?? STARTER_PACKS[0]
  const nameSet = new Set(pack.taskNames.map((n) => n.trim()))
  const ids: string[] = []
  for (const t of catalog) {
    if (t.is_preset && nameSet.has(t.name.trim())) ids.push(t.id)
  }
  if (ids.length > 0) return ids
  return getStarterPackTasks(catalog, packId).map((t) => t.id)
}

export function getOnboardingVillageUrl(): string {
  return '/pages/onboarding-village/index'
}

export function getVillageCheckinUrl(childId: string): string {
  return `/pages/checkin/index?mode=checkin&childId=${encodeURIComponent(childId)}&village=1`
}

const SUCCESS_VIEW_PREFIX = 'newbie_village_success_view_'

export function saveVillageSuccessView(userId: string, payload: {score: number; childName: string}): void {
  Taro.setStorageSync(`${SUCCESS_VIEW_PREFIX}${userId}`, JSON.stringify(payload))
}

export function readVillageSuccessView(userId: string): {score: number; childName: string} | null {
  try {
    const raw = Taro.getStorageSync(`${SUCCESS_VIEW_PREFIX}${userId}`)
    if (!raw) return null
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!parsed || typeof parsed !== 'object') return null
    return {
      score: Math.max(0, Number(parsed.score) || 0),
      childName: String(parsed.childName || '宝贝'),
    }
  } catch {
    return null
  }
}

export function clearVillageSuccessView(userId: string): void {
  Taro.removeStorageSync(`${SUCCESS_VIEW_PREFIX}${userId}`)
}

export function goToVillageFirstSuccess(score: number, childId: string, childName: string, userId?: string): void {
  if (userId) saveVillageSuccessView(userId, {score, childName})
  const url = getFirstSuccessUrl(score, childId, childName)
  Taro.redirectTo({
    url,
    fail: (err) => {
      console.warn('[newbieVillage] redirectTo first-success failed', err)
      Taro.navigateTo({url, fail: (e2) => console.warn('[newbieVillage] navigateTo failed', e2)})
    },
  })
}

export function getFirstSuccessUrl(score: number, childId: string, childName: string): string {
  const q = [
    `score=${score}`,
    `childId=${encodeURIComponent(childId)}`,
    `childName=${encodeURIComponent(childName)}`,
  ].join('&')
  return `/pages/onboarding-first-success/index?${q}`
}

/** @deprecated 请用 isInVillageCheckinFlow(userId) 或 readVillageParamFromRoute */
export function isVillageCheckinMode(): boolean {
  return readVillageParamFromRoute()
}
