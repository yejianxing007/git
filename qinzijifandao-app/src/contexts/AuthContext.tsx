import {createContext, useContext, useEffect, useState, type ReactNode} from 'react'
import Taro from '@tarojs/taro'
import {initCloud, isCloudConfigured, callFunction} from '@/client/cloud'
import {goLogin} from '@/utils/navigation'
import type {Profile, UserRole} from '@/db/types'

interface CloudProfile extends Profile {
  _openid?: string
  password_hash?: string
  password_salt?: string
}

function normalizeProfile(raw: any): CloudProfile | null {
  if (!raw) return null
  return {
    ...raw,
    id: raw._id || raw.id,
    username: raw.username ?? null,
    role: raw.role ?? 'user',
    openid: raw.openid ?? raw._openid ?? null,
    tasks_initialized: raw.tasks_initialized ?? false,
    user_invite_code: raw.user_invite_code
      ? String(raw.user_invite_code).trim().toUpperCase()
      : null,
    invited_by_user_id: raw.invited_by_user_id ?? null,
    created_at: raw.created_at ?? new Date().toISOString(),
    updated_at: raw.updated_at ?? new Date().toISOString(),
  }
}

interface AuthContextType {
  user: CloudProfile | null
  profile: CloudProfile | null
  role: UserRole | null
  loading: boolean
  signOut: () => void
  /** 微信登录 */
  signInWithWechat: () => Promise<boolean>
  /** 用户名密码登录 */
  signInWithUsername: (username: string, password: string) => Promise<boolean>
  /** 用户名密码注册 */
  signUpWithUsername: (
    username: string,
    password: string,
    inviteCode?: string,
  ) => Promise<{ok: boolean; message?: string; joinOk?: boolean}>
  /** 微信绑定已有账号 */
  bindWechat: (username: string, password: string) => Promise<boolean>
  /** 从云端重新拉取当前用户 profile（重置引导后刷新状态） */
  refreshUserProfile: () => Promise<void>
  /** 引导完成：立即更新本地 tasks_initialized，避免 RouteGuard 循环跳转 */
  markTasksInitialized: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({children}: {children: ReactNode}) {
  const [user, setUser] = useState<CloudProfile | null>(null)
  const [loading, setLoading] = useState(true)

  // 初始化云开发环境
  useEffect(() => {
    initCloud()
  }, [])

  useEffect(() => {
    if (Taro.getEnv() !== 'WEAPP') {
      setLoading(false)
      return
    }
    if (!isCloudConfigured()) {
      setLoading(false)
      return
    }

    // 安全超时：5 秒后无论云函数是否返回都结束 loading
    let done = false
    const safetyTimer = setTimeout(() => {
      if (!done) {
        done = true
        setLoading(false)
      }
    }, 8000)

    // 自动通过微信登录获取 profile
    ;(async () => {
      try {
        const result = await callFunction('login', {action: 'getOpenId'})
        if (!done && result.ok) {
          if (result.profile) {
            setUser(normalizeProfile(result.profile))
          } else {
            console.warn('[Auth] getOpenId 未返回 profile，请部署最新 login 云函数')
          }
        }
      } catch (e) {
        if (!done) console.error('Auto login error:', e)
      } finally {
        if (!done) {
          done = true
          clearTimeout(safetyTimer)
          setLoading(false)
        }
      }
    })()

    return () => {
      clearTimeout(safetyTimer)
    }
  }, [])

  const signOut = () => {
    setUser(null)
    goLogin()
  }

  const signInWithWechat = async (): Promise<boolean> => {
    if (!isCloudConfigured()) {
      Taro.showToast({title: '云环境未配置', icon: 'none'})
      return false
    }
    try {
      const result = await callFunction('login', {action: 'getOpenId'})
      if (result.ok && result.profile) {
        setUser(normalizeProfile(result.profile))
        return true
      }
      return false
    } catch (e) {
      console.error('Wechat login error:', e)
      return false
    }
  }

  const signInWithUsername = async (username: string, password: string): Promise<boolean> => {
    if (!isCloudConfigured()) {
      Taro.showToast({title: '云环境未配置', icon: 'none'})
      return false
    }
    const result = await callFunction('login', {action: 'login', username, password})
    if (result.ok && result.profile) {
      setUser(normalizeProfile(result.profile))
      return true
    }
    return false
  }

  const signUpWithUsername = async (
    username: string,
    password: string,
    inviteCode?: string,
  ): Promise<{ok: boolean; message?: string; joinOk?: boolean}> => {
    if (!isCloudConfigured()) return {ok: false, message: '云环境未配置'}
    const inv = inviteCode?.trim().toUpperCase()
    const result = await callFunction('login', {
      action: 'register',
      username,
      password,
      inviteCode: inv || undefined,
    })
    if (result.ok && result.profile) {
      setUser(normalizeProfile(result.profile))
      const jr = result.joinResult as {result?: string} | undefined
      const joinOk = jr?.result === 'success'
      return {ok: true, joinOk}
    }
    return {ok: false, message: result.message || '注册失败'}
  }

  const refreshUserProfile = async (): Promise<void> => {
    if (!isCloudConfigured()) return
    try {
      const result = await callFunction('login', {action: 'getOpenId'})
      if (result.ok && result.profile) {
        const next = normalizeProfile(result.profile)
        setUser((prev) => {
          if (!next) return prev
          // 云端 profile 有延迟时，勿把已完成的引导状态盖回 false（否则会再次进入引导循环）
          if (prev?.tasks_initialized && !next.tasks_initialized) {
            return {...next, tasks_initialized: true}
          }
          return next
        })
      }
    } catch (e) {
      console.error('refreshUserProfile error:', e)
    }
  }

  const markTasksInitialized = (): void => {
    setUser((prev) =>
      prev ? {...prev, tasks_initialized: true, updated_at: new Date().toISOString()} : null,
    )
  }

  const bindWechat = async (username: string, password: string): Promise<boolean> => {
    if (!isCloudConfigured()) {
      Taro.showToast({title: '云环境未配置', icon: 'none'})
      return false
    }
    const result = await callFunction('login', {action: 'bindWechat', username, password})
    if (result.ok && result.profile) {
      setUser(normalizeProfile(result.profile))
      return true
    }
    return false
  }

  const profile = user
  const role: UserRole = user?.role ?? null

  return (
    <AuthContext.Provider value={{
      user, profile, role, loading,
      signOut, signInWithWechat, signInWithUsername, signUpWithUsername, bindWechat, refreshUserProfile, markTasksInitialized,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
