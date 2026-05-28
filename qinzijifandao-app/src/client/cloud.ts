import Taro from '@tarojs/taro'

// 微信云开发 API（@tarojs/taro 类型未包含 cloud，需单独声明）
type WeappCloud = {
  init: (opts: {env: string; traceUser?: boolean}) => void
  database: () => unknown
  callFunction: (opts: {
    name: string
    data?: unknown
    config?: {timeout?: number}
  }) => Promise<{result: unknown}>
}

function getWeappCloud(): WeappCloud | null {
  if (Taro.getEnv() !== 'WEAPP') return null
  return (Taro as typeof Taro & {cloud?: WeappCloud}).cloud ?? null
}

// 微信云开发环境 ID（在微信开发者工具「云开发」控制台获取）
const CLOUD_ENV = process.env.TARO_APP_CLOUD_ENV || 'YOUR_CLOUD_ENV_ID'

let cloudInited = false
let wxLoginPromise: Promise<void> | null = null

/** 云函数需要用户 OPENID，必须先 wx.login 建立会话 */
async function ensureWxLogin(): Promise<void> {
  if (Taro.getEnv() !== 'WEAPP') return
  if (!wxLoginPromise) {
    wxLoginPromise = new Promise<void>((resolve, reject) => {
      Taro.login({
        success: () => resolve(undefined),
        fail: (err) => reject(new Error(err?.errMsg || '微信登录失败')),
      })
    })
  }
  try {
    await wxLoginPromise
  } catch (err) {
    wxLoginPromise = null
    throw err
  }
}

/** 检查云环境 ID 是否已配置（不再是占位符） */
export function isCloudConfigured(): boolean {
  return CLOUD_ENV !== 'YOUR_CLOUD_ENV_ID' && CLOUD_ENV.length > 0
}

export function initCloud(): void {
  if (cloudInited) return
  if (Taro.getEnv() !== 'WEAPP') return
  if (!isCloudConfigured()) {
    console.warn('[Cloud] 云环境 ID 未配置，请在 .env 中设置 TARO_APP_CLOUD_ENV')
    return
  }

  const cloud = getWeappCloud()
  if (!cloud) {
    console.error('[Cloud] 当前环境无 Taro.cloud，请用微信开发者工具打开小程序')
    return
  }

  try {
    cloud.init({
      env: CLOUD_ENV,
      traceUser: true,
    })
    cloudInited = true
    console.info('[Cloud] 已初始化，env =', CLOUD_ENV)
  } catch (e) {
    console.error('Cloud init error:', e)
  }
}

function formatCloudCallError(name: string, raw: string): string {
  const lower = raw.toLowerCase()
  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('esockettimedout')) {
    return (
      `云函数「${name}」调用超时。请依次检查：\n` +
      '1. 微信开发者工具顶部已选择云环境（与 .env 中 TARO_APP_CLOUD_ENV 一致）\n' +
      '2. 已右键 cloudfunctions/tasks、login → 上传并部署（云端安装依赖）\n' +
      '3. 修改 .env 后已重新执行 pnpm build:weapp 并刷新模拟器'
    )
  }
  if (lower.includes('functionname') || lower.includes('not found') || lower.includes('-501000')) {
    return `云函数「${name}」未找到，请在开发者工具中部署 cloudfunctions/${name}`
  }
  return raw
}

export function getCloudEnv(): string {
  return CLOUD_ENV
}

/** 解析云函数返回值（部分环境 result 为 JSON 字符串） */
export function normalizeCloudFunctionResult(
  raw: unknown,
): {ok?: boolean; message?: string; [key: string]: unknown} {
  if (raw == null) {
    return {ok: false, message: '云函数未返回结果，请确认已部署云函数'}
  }
  if (typeof raw === 'string') {
    try {
      return normalizeCloudFunctionResult(JSON.parse(raw))
    } catch {
      return {ok: false, message: raw}
    }
  }
  if (typeof raw === 'object') {
    return raw as {ok?: boolean; message?: string; [key: string]: unknown}
  }
  return {ok: false, message: String(raw)}
}

export const db = () => {
  if (!cloudInited && Taro.getEnv() === 'WEAPP') {
    console.warn('[Cloud] 云环境未初始化，数据库不可用')
  }
  const cloud = getWeappCloud()
  if (!cloud) throw new Error('云开发不可用')
  return cloud.database()
}

export type CallFunctionOptions = {
  /** 本地等待上限（毫秒），默认 15s */
  timeoutMs?: number
}

export async function callFunction(
  name: string,
  data?: Record<string, unknown>,
  options?: CallFunctionOptions,
): Promise<{ok?: boolean; message?: string; [key: string]: unknown}> {
  initCloud()
  if (!isCloudConfigured()) {
    return {ok: false, message: '云环境未配置，请在 .env 设置 TARO_APP_CLOUD_ENV 后重新编译'}
  }
  if (!cloudInited) {
    return {ok: false, message: '云开发初始化失败，请确认已在开发者工具开通云开发'}
  }

  try {
    await ensureWxLogin()
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error('[Cloud] wx.login failed:', e)
    return {ok: false, message: `微信登录失败，无法调用云函数：${msg}`}
  }

  const timeoutMs = options?.timeoutMs ?? 20000

  try {
    const cloud = getWeappCloud()
    if (!cloud) {
      return {ok: false, message: '云开发不可用，请用微信开发者工具运行'}
    }
    const res = await Promise.race([
      cloud.callFunction({
        name,
        data,
        config: {timeout: Math.min(Math.max(timeoutMs, 3000), 60000)},
      }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('timeout')), timeoutMs)
      }),
    ])
    return normalizeCloudFunctionResult(res.result)
  } catch (e: unknown) {
    const err = e as {errMsg?: string; message?: string}
    const raw = err?.errMsg || err?.message || String(e)
    const msg = formatCloudCallError(name, raw)
    console.error(`[Cloud] callFunction ${name} failed:`, e)
    return {ok: false, message: msg}
  }
}

// 获取当前用户的 OPENID（需先 wx.login + 云函数）
export async function getOpenId(): Promise<string> {
  const result = await callFunction('login', {action: 'getOpenId'})
  return typeof result.openid === 'string' ? result.openid : ''
}
