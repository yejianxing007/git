import {useState} from 'react'
import Taro from '@tarojs/taro'
import {useAuth} from '@/contexts/AuthContext'
import {ONBOARDING_GUIDE_TITLE, restartOnboardingPreview} from '@/utils/onboarding'
import {navigateToAppPage} from '@/utils/navigation'

type Props = {
  /** card：设置页大按钮；banner：首页顶部条 */
  variant?: 'card' | 'banner'
}

export function OnboardingPreviewEntry({variant = 'card'}: Props) {
  const {user, refreshUserProfile} = useAuth()
  const [busy, setBusy] = useState(false)

  if (!user) return null

  const startPreview = () => {
    Taro.showActionSheet({
      itemList: ['保留孩子，重走新手村', '从零开始（清空孩子与维度）'],
      success: async (res) => {
        setBusy(true)
        try {
          const fromScratch = res.tapIndex === 1
          const result = await restartOnboardingPreview(user.id, {
            clearTasks: true,
            keepChildren: !fromScratch,
          })
          if (!result.ok || !result.url) {
            Taro.showToast({title: result.message || '无法启动引导', icon: 'none'})
            return
          }
          await refreshUserProfile()
          navigateToAppPage(result.url, {mode: 'redirect'})
        } finally {
          setBusy(false)
        }
      },
    })
  }

  if (variant === 'banner') {
    return (
      <button
        type="button"
        disabled={busy}
        className={`mt-4 w-full py-3 px-4 rounded-2xl flex items-center gap-3 text-left border-2 border-dashed ${
          busy ? 'border-primary/30 bg-white/60' : 'border-primary bg-white shadow-card'
        }`}
        onClick={startPreview}
      >
        <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center flex-shrink-0">
          <div className="i-mdi-rocket-launch text-2xl text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-lg font-bold text-foreground">{ONBOARDING_GUIDE_TITLE}</p>
          {busy && <p className="text-sm text-muted-foreground truncate">准备中...</p>}
        </div>
        <div className="i-mdi-chevron-right text-2xl text-primary flex-shrink-0" />
      </button>
    )
  }

  return (
    <div className="bg-card rounded-2xl shadow-card mb-4 overflow-hidden border-2 border-primary/50">
      <div className="bg-primary/10 px-5 py-3 flex items-center gap-2">
        <div className="i-mdi-rocket-launch text-2xl text-primary" />
        <p className="text-xl font-bold text-foreground">{ONBOARDING_GUIDE_TITLE}</p>
      </div>
      <p className="text-base text-muted-foreground px-5 pt-3 pb-3">
        已注册账号可点此重新体验新手村（3 步引导 + 首次打卡演示）
      </p>
      <button
        type="button"
        disabled={busy}
        className={`mx-5 mb-5 w-[calc(100%-2.5rem)] py-3.5 rounded-2xl text-lg font-bold text-white flex items-center justify-center gap-2 ${
          busy ? 'bg-primary/50' : 'bg-gradient-primary shadow-elegant'
        }`}
        onClick={startPreview}
      >
        <div className="i-mdi-play-circle-outline text-2xl" />
        {busy ? '准备中...' : '开始体验'}
      </button>
    </div>
  )
}
