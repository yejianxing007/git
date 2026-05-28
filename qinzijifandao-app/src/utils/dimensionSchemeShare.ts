import Taro from '@tarojs/taro'
import {normalizeRoutePath} from '@/utils/navigation'

const PENDING_SCHEME_CODE_KEY = 'pending_scheme_share_code'
const ACTIVE_SCHEME_SHARE_KEY = 'active_scheme_share_target_v1'
const SCHEME_RECEIVE_HANDLED_KEY = 'scheme_receive_handled_v1'
const OPEN_SCHEME_SHEET_KEY = 'open_scheme_sheet_v1'
const OPEN_SCHEME_SHEET_TAB_KEY = 'open_scheme_sheet_tab_v1'

/** 设置页打开「我的维度方案」弹层（switchTab 成功后触发） */
export const OPEN_MY_DIMENSION_SCHEME_SHEET_EVENT = 'openMyDimensionSchemeSheet'

/** 微信转发卡片用的维度方案分享（比手动复制方案码更简单） */

export type SchemeShareTarget = {
  title: string
  share_code: string
  task_count: number
}

let pendingShare: SchemeShareTarget | null = null

function persistActiveSchemeShare(scheme: SchemeShareTarget | null): void {
  try {
    if (scheme?.share_code) {
      Taro.setStorageSync(ACTIVE_SCHEME_SHARE_KEY, scheme)
    } else {
      Taro.removeStorageSync(ACTIVE_SCHEME_SHARE_KEY)
    }
  } catch {
    /* ignore */
  }
}

function readActiveSchemeShare(): SchemeShareTarget | null {
  try {
    const raw = Taro.getStorageSync(ACTIVE_SCHEME_SHARE_KEY) as SchemeShareTarget | undefined
    if (
      raw &&
      typeof raw.share_code === 'string' &&
      /^[A-Z0-9]{6}$/i.test(raw.share_code)
    ) {
      return {
        title: String(raw.title || '维度方案'),
        share_code: raw.share_code.toUpperCase(),
        task_count: Number(raw.task_count) || 0,
      }
    }
  } catch {
    /* ignore */
  }
  return null
}

/** 在用户点击「发给微信好友」前设置，供页面 useShareAppMessage 读取 */
export function setSchemeShareTarget(scheme: SchemeShareTarget | null): void {
  pendingShare = scheme
  persistActiveSchemeShare(scheme)
}

export function peekSchemeShareTarget(): SchemeShareTarget | null {
  return pendingShare
}

export function buildSchemeSharePath(shareCode: string): string {
  const code = shareCode.trim().toUpperCase()
  return `/pages/scheme-apply/index?scheme=${encodeURIComponent(code)}`
}

function schemeToSharePayload(scheme: SchemeShareTarget): {title: string; path: string} {
  const {title, share_code, task_count} = scheme
  return {
    title: `送你一套打卡维度「${title}」（${task_count} 项），点开即可套用`,
    path: buildSchemeSharePath(share_code),
  }
}

export function getSchemeShareAppMessagePayload(): {title: string; path: string} | null {
  if (pendingShare) return schemeToSharePayload(pendingShare)
  const stored = readActiveSchemeShare()
  if (stored) return schemeToSharePayload(stored)
  return null
}

/** 仅从启动/分享参数解析方案码（不读本地缓存，避免处理完成后又被拉回接收页） */
export function extractSchemeFromLaunchOptions(
  options?: Record<string, unknown>,
): string | null {
  if (!options) return null

  const query = options.query as Record<string, string | undefined> | undefined
  if (query) {
    const fromQuery = parseSchemeCodeFromRoute(query)
    if (fromQuery) return fromQuery
  }

  const path = String(options.path || '')
  const pathMatch = path.match(/[?&]scheme=([A-Z0-9]{6})/i)
  if (pathMatch) return pathMatch[1].toUpperCase()

  const scene = options.scene
  if (typeof scene === 'string' && /^[A-Z0-9]{6}$/i.test(scene)) {
    return scene.toUpperCase()
  }

  return null
}

export function markSchemeReceiveHandled(): void {
  try {
    Taro.setStorageSync(SCHEME_RECEIVE_HANDLED_KEY, '1')
  } catch {
    /* ignore */
  }
}

export function clearSchemeReceiveHandled(): void {
  try {
    Taro.removeStorageSync(SCHEME_RECEIVE_HANDLED_KEY)
  } catch {
    /* ignore */
  }
}

export function isSchemeReceiveHandled(): boolean {
  try {
    return Taro.getStorageSync(SCHEME_RECEIVE_HANDLED_KEY) === '1'
  } catch {
    return false
  }
}

/** 任意页面进入时：仅当 URL/启动参数带 scheme 时才跳转接收页 */
export function redirectToSchemeApplyIfNeeded(fromPath?: string): boolean {
  if (isSchemeReceiveHandled()) return false
  const normalized = normalizeRoutePath(fromPath || Taro.getCurrentInstance()?.router?.path || '')
  if (normalized === '/pages/config/index') return false

  const enter = Taro.getEnterOptionsSync?.() as Record<string, unknown> | undefined
  const code =
    extractSchemeFromLaunchOptions(enter) ||
    parseSchemeCodeFromRoute(
      Taro.getCurrentInstance()?.router?.params as Record<string, string | undefined>,
    )
  if (!code) return false
  stashPendingSchemeCode(code)
  if (normalized === '/pages/scheme-apply/index') return false
  Taro.redirectTo({
    url: `/pages/scheme-apply/index?scheme=${encodeURIComponent(code)}`,
  })
  return true
}

/** 接收方完成保存/套用后：进入设置页并打开「我的维度方案」弹层 */
export function goToMyDimensionSchemes(opts?: {tab?: 'mine' | 'received'}): void {
  clearPendingSchemeCode()
  markSchemeReceiveHandled()
  markOpenSchemeSheetOnConfig(opts?.tab)
  const emitOpenSheet = () => {
    Taro.eventCenter.trigger(OPEN_MY_DIMENSION_SCHEME_SHEET_EVENT)
  }
  Taro.switchTab({
    url: '/pages/config/index',
    success: () => setTimeout(emitOpenSheet, 80),
    fail: emitOpenSheet,
  })
}

export function parseSchemeCodeFromRoute(
  options?: Record<string, string | undefined>,
): string | null {
  const raw = options?.scheme ?? options?.code ?? ''
  const code = decodeURIComponent(String(raw)).trim().toUpperCase()
  return /^[A-Z0-9]{6}$/.test(code) ? code : null
}

/** 分享落地页：尽早写入，避免登录跳转丢失 query */
export function stashPendingSchemeCode(code: string): void {
  const normalized = code.trim().toUpperCase()
  if (/^[A-Z0-9]{6}$/.test(normalized)) {
    clearSchemeReceiveHandled()
    Taro.setStorageSync(PENDING_SCHEME_CODE_KEY, normalized)
  }
}

export function peekPendingSchemeCode(): string | null {
  const v = Taro.getStorageSync(PENDING_SCHEME_CODE_KEY)
  return typeof v === 'string' && /^[A-Z0-9]{6}$/.test(v) ? v : null
}

export function clearPendingSchemeCode(): void {
  try {
    Taro.removeStorageSync(PENDING_SCHEME_CODE_KEY)
  } catch {
    /* ignore */
  }
}

export function peekOpenSchemeSheetOnConfig(): boolean {
  try {
    return Taro.getStorageSync(OPEN_SCHEME_SHEET_KEY) === '1'
  } catch {
    return false
  }
}

export function markOpenSchemeSheetOnConfig(tab?: 'mine' | 'received'): void {
  Taro.setStorageSync(OPEN_SCHEME_SHEET_KEY, '1')
  try {
    if (tab) {
      Taro.setStorageSync(OPEN_SCHEME_SHEET_TAB_KEY, tab)
    } else {
      Taro.removeStorageSync(OPEN_SCHEME_SHEET_TAB_KEY)
    }
  } catch {
    /* ignore */
  }
}

export function consumeOpenSchemeSheetOnConfig(): boolean {
  try {
    if (Taro.getStorageSync(OPEN_SCHEME_SHEET_KEY) === '1') {
      Taro.removeStorageSync(OPEN_SCHEME_SHEET_KEY)
      return true
    }
  } catch {
    /* ignore */
  }
  return false
}

export function consumeOpenSchemeSheetTab(): 'mine' | 'received' | undefined {
  try {
    const tab = Taro.getStorageSync(OPEN_SCHEME_SHEET_TAB_KEY) as string
    Taro.removeStorageSync(OPEN_SCHEME_SHEET_TAB_KEY)
    if (tab === 'mine' || tab === 'received') return tab
  } catch {
    /* ignore */
  }
  return undefined
}

/** 从冷启动 / 分享卡片参数解析方案码（接收页内可读本地缓存） */
export function extractSchemeFromLaunch(options?: Record<string, unknown>): string | null {
  return extractSchemeFromLaunchOptions(options) ?? peekPendingSchemeCode()
}
