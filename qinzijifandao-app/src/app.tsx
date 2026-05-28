/**
 * @file Taro应用入口文件
 */

import './utils/polyfills'
import type React from 'react'
import type {PropsWithChildren} from 'react'
import {useEffect} from 'react'
import Taro, {useLaunch} from '@tarojs/taro'
import {initCloud} from '@/client/cloud'
import {
  extractSchemeFromLaunch,
  extractSchemeFromLaunchOptions,
  isSchemeReceiveHandled,
  redirectToSchemeApplyIfNeeded,
  stashPendingSchemeCode,
} from '@/utils/dimensionSchemeShare'
import {normalizeRoutePath} from '@/utils/navigation'
import {useTabBarPageClass} from '@/hooks/useTabBarPageClass'
import {AuthProvider} from '@/contexts/AuthContext'
import {ChildProvider} from '@/contexts/ChildContext'

import './app.scss'

// 尽早初始化云开发，避免首屏 callFunction 时 cloud 未 init 导致超时
if (Taro.getEnv() === 'WEAPP') {
  initCloud()
}

const WELCOME_SEEN_KEY = 'welcome_seen_v1'

const App: React.FC = ({children}: PropsWithChildren<unknown>) => {
  useTabBarPageClass()

  useLaunch((options) => {
    if (Taro.getEnv() !== 'WEAPP') return
    const schemeCode =
      extractSchemeFromLaunchOptions(options as Record<string, unknown>) ||
      null
    if (schemeCode) {
      stashPendingSchemeCode(schemeCode)
      Taro.redirectTo({
        url: `/pages/scheme-apply/index?scheme=${encodeURIComponent(schemeCode)}`,
      })
      return
    }
    if (!Taro.getStorageSync(WELCOME_SEEN_KEY)) {
      Taro.redirectTo({url: '/pages/welcome/index'})
    }
  })

  useEffect(() => {
    if (Taro.getEnv() !== 'WEAPP') return
    const onAppShow = (res: {path?: string; query?: Record<string, string>}) => {
      if (isSchemeReceiveHandled()) return
      const normalized = normalizeRoutePath(res.path || '')
      if (normalized === '/pages/config/index') return
      if (normalized === '/pages/scheme-apply/index') return
      const code = extractSchemeFromLaunchOptions({
        query: res.query,
        path: res.path,
      } as Record<string, unknown>)
      if (!code) return
      stashPendingSchemeCode(code)
      Taro.redirectTo({
        url: `/pages/scheme-apply/index?scheme=${encodeURIComponent(code)}`,
      })
    }
    Taro.onAppShow(onAppShow)
    redirectToSchemeApplyIfNeeded()
    return () => {
      Taro.offAppShow(onAppShow)
    }
  }, [])

  return (
    <AuthProvider>
      <ChildProvider>{children}</ChildProvider>
    </AuthProvider>
  )
}

export default App
