import {useState} from 'react'
import Taro from '@tarojs/taro'
import {useAuth} from '@/contexts/AuthContext'
import {OnboardingPreviewEntry} from '@/components/OnboardingPreviewEntry'
import {APP_NAME} from '@/constants/brand'
import {goHome} from '@/utils/navigation'
import {useChild} from '@/contexts/ChildContext'

type Tab = 'login' | 'register'

export default function LoginPage() {
  const {user, signInWithUsername, signUpWithUsername, signInWithWechat} = useAuth()
  const {refreshChildren} = useChild()
  const [tab, setTab] = useState<Tab>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [agreed, setAgreed] = useState(false)
  const [loading, setLoading] = useState(false)

  /** 登录后先进首页，未完成维度引导时由 RouteGuard 跳转 task-setup */
  const goAfterAuth = () => goHome()

  const handleWechatLogin = async () => {
    if (!agreed) {
      Taro.showToast({title: '请先同意用户协议和隐私政策', icon: 'none'})
      return
    }
    setLoading(true)
    const ok = await signInWithWechat()
    setLoading(false)
    if (ok) {
      goAfterAuth()
    } else {
      Taro.showToast({title: '微信登录失败，请重试', icon: 'none'})
    }
  }

  const handleLogin = async () => {
    if (!agreed) {
      Taro.showToast({title: '请先同意用户协议和隐私政策', icon: 'none'})
      return
    }
    if (!username.trim() || !password.trim()) {
      Taro.showToast({title: '用户名和密码不能为空', icon: 'none'})
      return
    }
    setLoading(true)
    const ok = await signInWithUsername(username.trim(), password)
    setLoading(false)
    if (ok) {
      goAfterAuth()
    } else {
      Taro.showToast({title: '用户名或密码错误', icon: 'none'})
    }
  }

  const handleRegister = async () => {
    if (!agreed) {
      Taro.showToast({title: '请先同意用户协议和隐私政策', icon: 'none'})
      return
    }
    if (!username.trim() || !password.trim()) {
      Taro.showToast({title: '用户名和密码不能为空', icon: 'none'})
      return
    }
    if (!/^[a-zA-Z0-9_]+$/.test(username.trim())) {
      Taro.showToast({title: '用户名只能包含字母、数字和下划线', icon: 'none'})
      return
    }
    if (password !== confirmPassword) {
      Taro.showToast({title: '两次密码输入不一致', icon: 'none'})
      return
    }
    if (password.length < 6) {
      Taro.showToast({title: '密码至少6位', icon: 'none'})
      return
    }
    setLoading(true)
    const inv = inviteCode.trim().toUpperCase()
    if (inv && inv.length !== 6) {
      Taro.showToast({title: '邀请码为 6 位字母或数字', icon: 'none'})
      return
    }
    const result = await signUpWithUsername(username.trim(), password, inv || undefined)
    setLoading(false)
    if (result.ok) {
      if (result.joinOk) await refreshChildren()
      Taro.showToast({
        title: result.joinOk ? '注册成功，已同步对方孩子' : '注册成功',
        icon: 'success',
      })
      setTimeout(goAfterAuth, 800)
    } else {
      Taro.showToast({title: result.message || '注册失败，请重试', icon: 'none'})
    }
  }

  const isWeapp = Taro.getEnv() === 'WEAPP'

  return (
    <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center px-6">
      {/* Logo 区域 */}
      <div className="flex flex-col items-center mb-8">
        <div className="w-20 h-20 rounded-3xl bg-primary flex items-center justify-center shadow-elegant mb-4">
          <div className="i-mdi-star-four-points text-5xl text-white" />
        </div>
        <p className="text-3xl font-bold text-foreground">{APP_NAME}</p>
        <p className="text-xl text-muted-foreground mt-1">记录成长，积累未来</p>
      </div>

      {/* 卡片 */}
      <div className="w-full bg-card rounded-3xl shadow-card overflow-hidden">
        {/* Tab 切换 */}
        <div className="flex border-b border-border">
          <button
            type="button"
            className={`flex-1 py-4 text-2xl font-bold flex items-center justify-center leading-none transition ${tab === 'login' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground'}`}
            onClick={() => setTab('login')}
          >
            登录
          </button>
          <button
            type="button"
            className={`flex-1 py-4 text-2xl font-bold flex items-center justify-center leading-none transition ${tab === 'register' ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground'}`}
            onClick={() => setTab('register')}
          >
            注册
          </button>
        </div>

        <div className="px-6 py-6">
          {/* 输入表单 */}
          <div className="flex flex-col gap-4 mb-4">
            <div className="border-2 border-input rounded-2xl px-4 py-3 bg-background overflow-hidden">
              <input
                className="w-full text-xl text-foreground bg-transparent outline-none"
                placeholder="用户名"
                value={username}
                onInput={(e) => { const ev = e as any; setUsername(ev.detail?.value ?? ev.target?.value ?? '') }}
              />
            </div>
            <div className="border-2 border-input rounded-2xl px-4 py-3 bg-background overflow-hidden">
              <input
                className="w-full text-xl text-foreground bg-transparent outline-none"
                type="password"
                placeholder="密码"
                value={password}
                onInput={(e) => { const ev = e as any; setPassword(ev.detail?.value ?? ev.target?.value ?? '') }}
              />
            </div>
            {tab === 'register' && (
              <>
                <div className="border-2 border-input rounded-2xl px-4 py-3 bg-background overflow-hidden">
                  <input
                    className="w-full text-xl text-foreground bg-transparent outline-none"
                    type="password"
                    placeholder="确认密码"
                    value={confirmPassword}
                    onInput={(e) => { const ev = e as any; setConfirmPassword(ev.detail?.value ?? ev.target?.value ?? '') }}
                  />
                </div>
                <div className="border-2 border-input rounded-2xl px-4 py-3 bg-background overflow-hidden">
                  <input
                    className="w-full text-xl text-foreground bg-transparent outline-none tracking-widest uppercase"
                    placeholder="邀请码（选填，6位）"
                    maxLength={6}
                    value={inviteCode}
                    onInput={(e) => {
                      const ev = e as any
                      setInviteCode((ev.detail?.value ?? ev.target?.value ?? '').toUpperCase())
                    }}
                  />
                </div>
              </>
            )}
          </div>

          {/* 用户协议 */}
          <div className="flex items-center gap-2 mb-6" onClick={() => setAgreed(!agreed)}>
            <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 transition ${agreed ? 'bg-primary border-primary' : 'border-border bg-background'}`}>
              {agreed && <div className="i-mdi-check text-white text-base" />}
            </div>
            <div className="flex flex-wrap items-center gap-0 text-base text-muted-foreground">
              <span>我已阅读并同意</span>
              <span className="text-primary">《用户协议》</span>
              <span>和</span>
              <span className="text-primary">《隐私政策》</span>
            </div>
          </div>

          {/* 主操作按钮 */}
          {tab === 'login' ? (
            <button
              type="button"
              disabled={loading}
              className={`w-full py-4 rounded-2xl text-2xl font-bold text-white flex items-center justify-center leading-none transition ${loading ? 'bg-primary/50' : 'bg-primary'}`}
              onClick={handleLogin}
            >
              {loading ? '登录中...' : '登录'}
            </button>
          ) : (
            <button
              type="button"
              disabled={loading}
              className={`w-full py-4 rounded-2xl text-2xl font-bold text-white flex items-center justify-center leading-none transition ${loading ? 'bg-primary/50' : 'bg-primary'}`}
              onClick={handleRegister}
            >
              {loading ? '注册中...' : '注册'}
            </button>
          )}

          {/* 微信登录 */}
          {tab === 'login' && (
            <>
              <div className="flex items-center gap-3 my-5">
                <div className="flex-1 h-px bg-border" />
                <span className="text-base text-muted-foreground">或</span>
                <div className="flex-1 h-px bg-border" />
              </div>
              <button
                type="button"
                disabled={loading}
                className={`w-full py-4 rounded-2xl text-xl font-bold text-white flex items-center justify-center leading-none gap-2 transition ${loading ? 'bg-[#07C160]/50' : 'bg-[#07C160]'}`}
                onClick={isWeapp ? handleWechatLogin : () => Taro.showToast({title: '微信登录仅在小程序中可用', icon: 'none'})}
              >
                <div className="i-mdi-wechat text-2xl" />
                微信一键登录
              </button>
            </>
          )}
        </div>
      </div>

      {user && (
        <div className="mt-6 px-2">
          <OnboardingPreviewEntry />
        </div>
      )}

      <p className="text-base text-muted-foreground mt-4 text-center px-6">
        要测「注册」表单：请先用新用户名注册，或退出后换账号。同一微信号不能重复注册。
      </p>
      <p className="text-base text-muted-foreground mt-2 text-center">
        登录即代表你同意我们的服务条款
      </p>
    </div>
  )
}
