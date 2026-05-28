import {useCallback, useEffect, useRef, useState} from 'react'
import Taro, {useDidShow} from '@tarojs/taro'
import {useAuth} from '@/contexts/AuthContext'
import {getNewbieVillageRedirectUrl} from '@/utils/onboarding'
import {isNewbieVillageDone} from '@/utils/newbieVillage'
import {goLogin, isMainTabPage, navigateToAppPage, normalizeRoutePath} from '@/utils/navigation'

const PUBLIC_PAGE_PATHS = ['/pages/login/index', '/pages/login2/index', '/pages/welcome/index']

/** 微信分享卡片落地页：未登录也先展示，避免看不到方案 */
const SHARE_LANDING_PATHS = ['/pages/scheme-apply/index']

const ONBOARDING_EXEMPT_PATHS = [
  ...PUBLIC_PAGE_PATHS,
  '/pages/task-setup/index',
  '/pages/child-setup/index',
  '/pages/onboarding-village/index',
  '/pages/onboarding-first-success/index',
  '/pages/checkin/index',
  '/pages/task-manage/index',
  '/pages/scheme-apply/index',
  '/pages/task-add/index',
  '/pages/task-edit/index',
  '/pages/point-transfer/index',
  '/pages/report-list/index',
  '/pages/report-detail/index',
]

function currentRoutePath(): string {
  return normalizeRoutePath(Taro.getCurrentInstance()?.router?.path ?? '')
}

function isOnboardingExempt(): boolean {
  const normalized = currentRoutePath()
  return ONBOARDING_EXEMPT_PATHS.some((p) => normalized === p || normalized.startsWith(`${p}/`))
}

function isPublicPage(): boolean {
  const normalized = currentRoutePath()
  return PUBLIC_PAGE_PATHS.some((p) => normalized === p || normalized.startsWith(`${p}/`))
}

function isShareLandingPage(): boolean {
  const normalized = currentRoutePath()
  return SHARE_LANDING_PATHS.some((p) => normalized === p || normalized.startsWith(`${p}/`))
}

export function RouteGuard({children}: {children: React.ReactNode}) {
  const {user, loading} = useAuth()
  const [shouldRender, setShouldRender] = useState(false)
  const checkingRef = useRef(false)

  const checkAuth = useCallback(async () => {
    if (checkingRef.current) return
    checkingRef.current = true
    try {
      if (loading) {
        setShouldRender(false)
        return
      }

      const onTab = isMainTabPage()
      const onPublic = isPublicPage()

      if (!user && !onPublic) {
        if (isShareLandingPage()) {
          setShouldRender(true)
          return
        }
        const router = Taro.getCurrentInstance()?.router
        const path = currentRoutePath()
        const scheme = router?.params?.scheme
        const redirect =
          scheme && /^[A-Za-z0-9]{6}$/.test(String(scheme))
            ? `${path}?scheme=${encodeURIComponent(String(scheme))}`
            : path
        Taro.setStorageSync('loginRedirectPath', redirect)
        setShouldRender(onTab)
        goLogin()
        return
      }

      if (user && !isOnboardingExempt()) {
        let redirectUrl: string | null = null
        // 仅未完成新手村时拦截；完成后不再因 tasks_initialized 跳转（避免毕业回不了首页）
        if (!isNewbieVillageDone(user.id)) {
          redirectUrl = await getNewbieVillageRedirectUrl(user.id, !!user.tasks_initialized)
        }
        if (redirectUrl) {
          const targetPath = normalizeRoutePath(redirectUrl)
          const current = currentRoutePath()
          if (current !== targetPath && !current.startsWith(`${targetPath}?`)) {
            navigateToAppPage(redirectUrl)
            setShouldRender(false)
            return
          }
        }
      }

      setShouldRender(true)
    } finally {
      checkingRef.current = false
    }
  }, [user, loading])

  useDidShow(() => {
    void checkAuth()
  })
  useEffect(() => {
    void checkAuth()
  }, [checkAuth])

  if (!shouldRender) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{minHeight: '100vh', backgroundColor: '#FFF5E6'}}
      >
        <div
          className="w-12 h-12 rounded-full border-4 border-primary border-t-transparent animate-spin"
          style={{borderColor: '#FF8C42', borderTopColor: 'transparent'}}
        />
      </div>
    )
  }
  return <>{children}</>
}

function AdminRouteGuard({children}: {children: React.ReactNode}) {
  const {user, role, loading} = useAuth()
  const [shouldRender, setShouldRender] = useState(false)
  const checkingRef = useRef(false)

  const checkAuth = useCallback(() => {
    if (checkingRef.current) return
    checkingRef.current = true
    try {
      if (loading) {
        setShouldRender(false)
        return
      }
      if (!user) {
        goLogin()
        return
      }
      if (role !== 'admin') {
        Taro.showToast({title: '权限不足', icon: 'none'})
        Taro.navigateBack()
        return
      }
      setShouldRender(true)
    } finally {
      checkingRef.current = false
    }
  }, [user, role, loading])

  useDidShow(() => {
    checkAuth()
  })
  useEffect(() => {
    checkAuth()
  }, [checkAuth])

  if (!shouldRender) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{minHeight: '100vh', backgroundColor: '#FFF5E6'}}>
        <div
          className="w-12 h-12 rounded-full border-4 animate-spin"
          style={{borderColor: '#FF8C42', borderTopColor: 'transparent'}}
        />
      </div>
    )
  }
  return <>{children}</>
}

export function withRouteGuard<P extends object>(Component: React.ComponentType<P>) {
  return function GuardedComponent(props: P) {
    return (
      <RouteGuard>
        <Component {...props} />
      </RouteGuard>
    )
  }
}

export function withAdminGuard<P extends object>(Component: React.ComponentType<P>) {
  return function AdminGuardedComponent(props: P) {
    return (
      <AdminRouteGuard>
        <Component {...props} />
      </AdminRouteGuard>
    )
  }
}
