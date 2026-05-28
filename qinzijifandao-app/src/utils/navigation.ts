import Taro from '@tarojs/taro'
import {buildPageQuery} from '@/utils/pageQuery'

/** tabBar 页面路径（须 switchTab，不支持 query） */
const TAB_PAGE_PATHS = new Set([
  '/pages/index/index',
  '/pages/history/index',
  '/pages/manage/index',
  '/pages/config/index',
])

export function normalizeRoutePath(path: string): string {
  const raw = (path || '').trim()
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`
  return withSlash.split('?')[0]
}

export function isTabPage(path: string): boolean {
  return TAB_PAGE_PATHS.has(normalizeRoutePath(path))
}

export function isMainTabPage(path?: string): boolean {
  return isTabPage(path ?? normalizeRoutePath(Taro.getCurrentInstance()?.router?.path ?? ''))
}

type NavApi = 'switchTab' | 'redirectTo' | 'navigateTo' | 'reLaunch'

type NavOptions = {
  /** 仅登录/退出等必须清栈时用，默认不用 reLaunch */
  clearStack?: boolean
  mode?: 'auto' | 'switchTab' | 'redirect' | 'navigate' | 'reLaunch'
}

function pickNavApi(url: string, opts?: NavOptions): NavApi {
  const pathOnly = normalizeRoutePath(url)
  if (opts?.mode === 'reLaunch' || opts?.clearStack) return 'reLaunch'
  if (opts?.mode === 'switchTab' || isTabPage(pathOnly)) return 'switchTab'
  if (opts?.mode === 'navigate') return 'navigateTo'
  if (opts?.mode === 'redirect') return 'redirectTo'
  const current = normalizeRoutePath(Taro.getCurrentInstance()?.router?.path ?? '')
  if (isTabPage(pathOnly)) return 'switchTab'
  if (isTabPage(current)) return 'navigateTo'
  return 'redirectTo'
}

/** 执行跳转（无全局锁，避免「skipped locked」导致卡死） */
function runNav(api: NavApi, url: string, pathOnly: string): void {
  const finish = () => {
    /* noop */
  }
  const fail = (err: unknown) => {
    console.error(`[nav] ${api} failed:`, pathOnly, err)
  }

  if (api === 'switchTab') {
    Taro.switchTab({url: pathOnly, success: finish, fail})
    return
  }
  if (api === 'redirectTo') {
    Taro.redirectTo({url, success: finish, fail})
    return
  }
  if (api === 'navigateTo') {
    Taro.navigateTo({url, success: finish, fail})
    return
  }
  Taro.reLaunch({url, success: finish, fail})
}

export function navigateToAppPage(url: string, opts?: NavOptions): void {
  const pathOnly = normalizeRoutePath(url)
  const current = normalizeRoutePath(Taro.getCurrentInstance()?.router?.path ?? '')
  if (current === pathOnly && !url.includes('?')) return

  const api = pickNavApi(url, opts)
  const navUrl = api === 'switchTab' ? pathOnly : url.startsWith('/') ? url : `/${url}`
  runNav(api, navUrl, pathOnly)
}

export function goHome(): void {
  navigateToAppPage('/pages/index/index', {mode: 'switchTab'})
}

export function goToCheckin(childId?: string, pageMode: 'checkin' | 'manage' = 'checkin'): void {
  const query = buildPageQuery({childId, mode: pageMode})
  const url = query ? `/pages/checkin/index?${query}` : `/pages/checkin/index?mode=${pageMode}`
  navigateToAppPage(url, {mode: 'redirect'})
}

export function goLogin(): void {
  const current = normalizeRoutePath(Taro.getCurrentInstance()?.router?.path ?? '')
  if (current.startsWith('/pages/login')) return
  if (isTabPage(current)) {
    navigateToAppPage('/pages/login2/index', {mode: 'navigate'})
  } else {
    navigateToAppPage('/pages/login2/index', {mode: 'redirect'})
  }
}

/** 欢迎页离开：避免 reLaunch + switchTab 竞态导致 timeout */
export function leaveWelcomePage(hasUser: boolean): void {
  const delay = 80
  setTimeout(() => {
    if (hasUser) {
      Taro.switchTab({
        url: '/pages/index/index',
        fail: (err) => console.error('[nav] welcome->index', err),
      })
    } else {
      Taro.redirectTo({
        url: '/pages/login2/index',
        fail: (err) => console.error('[nav] welcome->login', err),
      })
    }
  }, delay)
}
