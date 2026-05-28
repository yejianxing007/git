import {useState, useCallback, useEffect, useRef} from 'react'
import Taro, {useLoad, useDidShow} from '@tarojs/taro'
import {Button} from '@tarojs/components'
import {useDimensionSchemeShare} from '@/hooks/useDimensionSchemeShare'
import {useAuth} from '@/contexts/AuthContext'
import {RouteGuard} from '@/components/RouteGuard'
import {
  getDimensionSchemeByShareCode,
  applyDimensionScheme,
  cloneSharedSchemeToLibrary,
  ensureCloudSessionMinimal,
} from '@/db/api'
import type {DimensionScheme} from '@/db/types'
import {
  parseSchemeCodeFromRoute,
  setSchemeShareTarget,
  stashPendingSchemeCode,
  peekPendingSchemeCode,
  goToMyDimensionSchemes,
  buildSchemeSharePath,
} from '@/utils/dimensionSchemeShare'
import {shareTitle} from '@/constants/brand'

type SchemeApplyPageProps = {
  initialShareCode: string | null
}

function SchemeApplyPage({initialShareCode}: SchemeApplyPageProps) {
  const {user, signInWithWechat, markTasksInitialized, refreshUserProfile} = useAuth()
  const [shareCode, setShareCode] = useState<string | null>(initialShareCode)
  const [scheme, setScheme] = useState<DimensionScheme | null>(null)
  const [loading, setLoading] = useState(!!initialShareCode)
  const [applying, setApplying] = useState(false)
  const [savingLib, setSavingLib] = useState(false)
  const [savedToLibrary, setSavedToLibrary] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const autoPromptedRef = useRef(false)
  const loginTriedRef = useRef(false)

  const loadScheme = useCallback(async (code: string) => {
    setLoading(true)
    setError(null)
    try {
      if (!loginTriedRef.current) {
        loginTriedRef.current = true
        await signInWithWechat()
      }
      const session = await ensureCloudSessionMinimal()
      if (!session.ok) {
        setScheme(null)
        setError(session.message || '云开发未就绪，请部署 login 云函数')
        return
      }

      const result = await getDimensionSchemeByShareCode(code)
      if (!result.ok || !result.scheme) {
        setScheme(null)
        setError(result.message || '未找到该维度方案')
        return
      }
      setScheme(result.scheme)
      setSchemeShareTarget({
        title: result.scheme.title,
        share_code: result.scheme.share_code,
        task_count: result.scheme.task_count,
      })
    } catch (err) {
      console.error('scheme-apply load error:', err)
      setError('加载失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }, [signInWithWechat])

  useEffect(() => {
    if (!shareCode) {
      const pending = peekPendingSchemeCode()
      if (pending) setShareCode(pending)
      else {
        setLoading(false)
        setError('分享链接无效，请让对方重新发送')
      }
      return
    }
    stashPendingSchemeCode(shareCode)
    void loadScheme(shareCode)
  }, [shareCode, loadScheme])


  const ensureReady = useCallback(async (): Promise<boolean> => {
    if (!user?.id) {
      const ok = await signInWithWechat()
      if (!ok) {
        Taro.showModal({
          title: '需要登录',
          content: '请完成微信登录后再操作',
          showCancel: false,
        })
        return false
      }
    }
    const session = await ensureCloudSessionMinimal()
    if (!session.ok) {
      Taro.showModal({
        title: '云开发未就绪',
        content: session.message || '请部署 login 云函数后重试',
        showCancel: false,
      })
      return false
    }
    return true
  }, [user?.id, signInWithWechat])

  const runApply = useCallback(async () => {
    if (!shareCode) return
    if (!(await ensureReady())) return
    setApplying(true)
    try {
      const result = await applyDimensionScheme({shareCode})
      if (!result.ok) {
        Taro.showToast({title: result.message || '套用失败', icon: 'none'})
        return
      }
      markTasksInitialized()
      void refreshUserProfile()
      goToMyDimensionSchemes()
      Taro.showToast({
        title: `已全局替换为 ${result.added ?? 0} 项`,
        icon: 'success',
      })
    } finally {
      setApplying(false)
    }
  }, [shareCode, ensureReady, markTasksInitialized, refreshUserProfile])

  const runSaveToLibrary = useCallback(async () => {
    if (!shareCode || !scheme) return
    if (!(await ensureReady())) return
    setSavingLib(true)
    try {
      const result = await cloneSharedSchemeToLibrary(shareCode)
      if (!result.ok) {
        Taro.showToast({title: result.message || '保存失败', icon: 'none'})
        return
      }
      setSavedToLibrary(true)
      if (result.scheme) {
        setScheme(result.scheme)
        setSchemeShareTarget({
          title: result.scheme.title,
          share_code: result.scheme.share_code,
          task_count: result.scheme.task_count,
        })
      }
      Taro.showToast({
        title: result.alreadySaved ? '已在方案库' : '已保存',
        icon: 'success',
      })
      goToMyDimensionSchemes({tab: 'received'})
    } finally {
      setSavingLib(false)
    }
  }, [shareCode, scheme, ensureReady])

  const goToSchemeLibrary = useCallback(() => {
    goToMyDimensionSchemes()
  }, [])

  const handleApply = useCallback(() => {
    if (!scheme || applying) return
    Taro.showModal({
      title: '替换打卡维度（全局）',
      content: `将用「${scheme.title}」的 ${scheme.task_count} 项指标替换您账号下全部孩子的打卡维度（所有孩子全局共用），旧维度将被清除，是否继续？`,
      confirmText: '替换应用',
      cancelText: '取消',
      success: (res) => {
        if (res.confirm) void runApply()
      },
    })
  }, [scheme, applying, runApply])

  const promptApplyConfirm = useCallback(
    (target: DimensionScheme) => {
      Taro.showModal({
        title: '收到好友的维度方案',
        content: `「${target.title}」共 ${target.task_count} 项。\n建议先点绿色按钮「保存到我的方案库」；应用时会替换掉您当前的全部打卡维度。`,
        confirmText: '我知道了',
        showCancel: false,
        success: () => {},
      })
    },
    [],
  )

  useEffect(() => {
    if (loading || error || !scheme || !shareCode || autoPromptedRef.current) return
    autoPromptedRef.current = true
    const timer = setTimeout(() => promptApplyConfirm(scheme), 500)
    return () => clearTimeout(timer)
  }, [loading, error, scheme, shareCode, promptApplyConfirm])

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center px-6">
        <div className="i-mdi-loading text-5xl text-primary animate-spin mb-4" />
        <p className="text-xl text-muted-foreground">正在加载好友分享的方案…</p>
      </div>
    )
  }

  if (error || !scheme) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center px-6">
        <div className="i-mdi-alert-circle-outline text-6xl text-muted-foreground mb-4" />
        <p className="text-xl text-foreground text-center mb-6 leading-relaxed whitespace-pre-wrap">
          {error || '方案不存在'}
        </p>
        {shareCode ? (
          <button
            type="button"
            className="px-8 py-4 rounded-2xl text-xl font-bold text-white bg-primary mb-3"
            onClick={() => {
              autoPromptedRef.current = false
              loginTriedRef.current = false
              void loadScheme(shareCode)
            }}
          >
            重试加载
          </button>
        ) : null}
        <button
          type="button"
          className="px-8 py-4 rounded-2xl text-xl font-medium text-primary border-2 border-primary/30"
          onClick={() => Taro.switchTab({url: '/pages/index/index'})}
        >
          返回首页
        </button>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-subtle px-5 py-8">
      <div className="bg-card rounded-3xl p-6 shadow-card mb-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-14 h-14 rounded-2xl bg-primary/15 flex items-center justify-center">
            <div className="i-mdi-gift-outline text-4xl text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm text-muted-foreground">微信好友分享给您的方案</p>
            <p className="text-2xl font-bold text-foreground truncate">{scheme.title}</p>
          </div>
        </div>
        <p className="text-lg text-muted-foreground mb-2">
          {scheme.category_count} 个大类 · 共 {scheme.task_count} 项指标
        </p>
        {scheme.owner_username ? (
          <p className="text-base text-muted-foreground">来自 {scheme.owner_username}</p>
        ) : null}
      </div>

      <div className="rounded-2xl px-4 py-3 mb-4 border-2 border-emerald-400/60 bg-emerald-50">
        <p className="text-base font-bold text-emerald-800">请先保存到您的方案库</p>
        <p className="text-sm text-emerald-700 mt-1 leading-relaxed">
          点下方绿色按钮即可保存；保存后在「设置 → 我的维度方案」中查看，并可再发给其他家长。
        </p>
      </div>

      <button
        type="button"
        disabled={savingLib}
        className="w-full py-4 rounded-2xl text-xl font-bold text-white shadow-elegant mb-3"
        style={{background: '#10B981'}}
        onClick={() => {
          if (savedToLibrary) {
            goToSchemeLibrary()
            return
          }
          void runSaveToLibrary()
        }}
      >
        {savingLib
          ? '正在保存…'
          : savedToLibrary
            ? '去设置查看方案库'
            : '保存到我的方案库'}
      </button>

      <button
        type="button"
        disabled={applying}
        className="w-full py-4 rounded-2xl text-xl font-bold text-white bg-primary shadow-elegant mb-3"
        onClick={handleApply}
      >
        {applying ? '正在替换…' : '一键替换打卡维度'}
      </button>

      <Button
        openType="share"
        className="w-full py-3.5 rounded-2xl text-lg font-bold text-white m-0 border-0 mb-4"
        style={{background: '#5B8DEF'}}
        onTouchStart={() => {
          if (scheme) {
            setSchemeShareTarget({
              title: scheme.title,
              share_code: scheme.share_code,
              task_count: scheme.task_count,
            })
            stashPendingSchemeCode(scheme.share_code)
          }
        }}
        onClick={() => {
          if (scheme) {
            setSchemeShareTarget({
              title: scheme.title,
              share_code: scheme.share_code,
              task_count: scheme.task_count,
            })
            stashPendingSchemeCode(scheme.share_code)
          }
        }}
      >
        转发给其他家长
      </Button>

      <p className="text-center text-base text-muted-foreground px-2 leading-relaxed">
        保存到方案库后，可在 设置 → 我的维度方案 中查看并再次发给微信好友。
      </p>

      <button
        type="button"
        className="w-full mt-2 py-3 rounded-2xl text-lg font-medium text-muted-foreground border border-border"
        onClick={() => Taro.switchTab({url: '/pages/index/index'})}
      >
        返回首页
      </button>
    </div>
  )
}

/** 页面入口：useLoad / useShareAppMessage 须在 export default 根组件 */
export default function SchemeApplyPageEntry() {
  const [shareCode, setShareCode] = useState<string | null>(peekPendingSchemeCode())

  useDimensionSchemeShare(() => {
    const code = peekPendingSchemeCode()
    if (code) {
      return {
        title: shareTitle('好友分享的打卡维度方案'),
        path: buildSchemeSharePath(code),
      }
    }
    return {title: shareTitle('维度方案'), path: '/pages/scheme-apply/index'}
  })

  useLoad((options) => {
    const code = parseSchemeCodeFromRoute(options as Record<string, string | undefined>)
    if (code) {
      stashPendingSchemeCode(code)
      setShareCode(code)
    }
  })

  useDidShow(() => {
    const p = Taro.getCurrentInstance()?.router?.params
    const code = parseSchemeCodeFromRoute(p as Record<string, string | undefined>)
    if (code) {
      stashPendingSchemeCode(code)
      setShareCode(code)
    }
  })

  return (
    <RouteGuard>
      <SchemeApplyPage initialShareCode={shareCode} />
    </RouteGuard>
  )
}
