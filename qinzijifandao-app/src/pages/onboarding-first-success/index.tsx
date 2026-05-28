import {useEffect, useState} from 'react'
import Taro, {useLoad} from '@tarojs/taro'
import {useAuth} from '@/contexts/AuthContext'
import {withRouteGuard} from '@/components/RouteGuard'
import {VillageFirstSuccessOverlay, type VillageSuccessPayload} from '@/components/VillageFirstSuccessOverlay'
import {finishNewbieVillageAndGoHome, readVillageSuccessView} from '@/utils/newbieVillage'

function decodeParam(v?: string): string {
  if (!v) return ''
  try {
    return decodeURIComponent(v)
  } catch {
    return v || ''
  }
}

function OnboardingFirstSuccessPage() {
  const {user, markTasksInitialized, refreshUserProfile} = useAuth()
  const [payload, setPayload] = useState<VillageSuccessPayload | null>(null)

  useLoad((options) => {
    const fromRoute: VillageSuccessPayload = {
      score: Math.max(0, parseInt(String(options?.score ?? '0'), 10) || 0),
      childName: decodeParam(options?.childName) || '宝贝',
    }
    if (fromRoute.score > 0 || options?.childName) {
      setPayload(fromRoute)
    }
  })

  useEffect(() => {
    if (payload || !user?.id) return
    const cached = readVillageSuccessView(user.id)
    if (cached) setPayload(cached)
  }, [user?.id, payload])

  return (
    <VillageFirstSuccessOverlay
      open={!!payload}
      payload={payload}
      onFinish={() => {
        const uid = user?.id
        if (!uid) {
          Taro.showToast({title: '请先登录', icon: 'none'})
          return
        }
        markTasksInitialized()
        void refreshUserProfile().catch(() => {})
        finishNewbieVillageAndGoHome(uid)
      }}
    />
  )
}

export default withRouteGuard(OnboardingFirstSuccessPage)
