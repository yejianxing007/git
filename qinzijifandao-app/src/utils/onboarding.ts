import {deleteChild, getChildren, resetOnboardingForTest} from '@/db/cloudApi'
import {
  clearNewbieVillageDone,
  clearVillageCheckinPending,
  getOnboardingVillageUrl,
  getVillageCheckinPendingChildId,
  getVillageCheckinUrl,
  isNewbieVillageDone,
} from '@/utils/newbieVillage'

/** 首页/设置「体验引导」入口与引导流程导航栏标题 */
export const ONBOARDING_GUIDE_TITLE = '新手村'

/** 新用户引导：新手村（添加孩子 → 选习惯包 → 首次打卡） */
export async function getOnboardingRedirectUrl(userId: string): Promise<string> {
  if (!isNewbieVillageDone(userId)) {
    return getNewbieVillageRedirectUrl(userId, false)
  }
  const children = await getChildren(userId)
  if (children.length === 0) {
    return getOnboardingVillageUrl()
  }
  return '/pages/index/index'
}

/** 未完成新手村时的跳转（含第 3 步打卡） */
export async function getNewbieVillageRedirectUrl(
  userId: string,
  tasksInitialized: boolean,
): Promise<string> {
  if (!tasksInitialized) return getOnboardingVillageUrl()
  const pendingChildId = getVillageCheckinPendingChildId(userId)
  if (pendingChildId) return getVillageCheckinUrl(pendingChildId)
  const children = await getChildren(userId)
  const childId = children[0]?.id
  if (!childId) return getOnboardingVillageUrl()
  return getVillageCheckinUrl(childId)
}

/** 重置引导并返回应跳转的页面（开发/测试用，效果等同注册后） */
export async function restartOnboardingPreview(
  userId: string,
  options?: {clearTasks?: boolean; keepChildren?: boolean},
): Promise<{ok: boolean; url?: string; message?: string}> {
  const clearTasks = options?.clearTasks !== false
  clearNewbieVillageDone(userId)
  clearVillageCheckinPending(userId)
  const reset = await resetOnboardingForTest(userId, clearTasks)
  if (!reset.ok) {
    return {ok: false, message: reset.message || '重置失败'}
  }

  if (options?.keepChildren === false) {
    const children = await getChildren(userId)
    for (const c of children) {
      await deleteChild(c.id)
    }
    return {ok: true, url: getOnboardingVillageUrl()}
  }

  const url = getOnboardingVillageUrl()
  return {ok: true, url}
}
