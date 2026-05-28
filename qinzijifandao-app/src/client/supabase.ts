// @ts-nocheck

import {createClient} from '@supabase/supabase-js'
import Taro, {showToast} from '@tarojs/taro'

const supabaseUrl: string = process.env.TARO_APP_SUPABASE_URL!
const supabaseAnonKey: string = process.env.TARO_APP_SUPABASE_ANON_KEY || 'TOKEN'
const appId: string = process.env.TARO_APP_APP_ID!

let noticed = false
export const customFetch: typeof fetch = async (url: string, options: RequestInit) => {
  let headers: HeadersInit = options.headers || {}
  const {method = 'GET', body} = options

  if (options.headers && typeof (options.headers as Record<string, unknown>).entries === 'function') {
    headers = Object.fromEntries(options.headers as Iterable<[string, string]>)
  }

  const res = await Taro.request({
    url,
    method: method as keyof Taro.request.Method,
    header: headers,
    data: body,
    responseType: 'text'
  })

  // 全局启停提示
  if (res.statusCode > 300 && res.data?.code === 'SupabaseNotReady' && !noticed) {
    const tip = res.data.message || res.data.msg || '服务端报错'
    noticed = true
    showToast({
      title: tip,
      icon: 'error',
      duration: 5000
    })
  }

  return {
    ok: res.statusCode >= 200 && res.statusCode < 300,
    status: res.statusCode,
    json: async () => res.data,
    text: async () => JSON.stringify(res.data),
    data: res.data, // 兼容小程序的返回格式
    headers: {
      // HTTP 响应头大小写不敏感（RFC 7230），但 Taro.request 返回的 res.header
      // key 保留服务器原始大小写（如 'Content-Range'），而 Supabase SDK 查询时
      // 使用小写（如 'content-range'），必须遍历做不敏感匹配。
      get: (key: string) => {
        if (!res.header || !key) return null
        const lowerKey = key.toLowerCase()
        for (const [k, v] of Object.entries(res.header)) {
          if (k.toLowerCase() === lowerKey) return v as string
        }
        return null
      }
    }
  } as unknown as Response
}

// 延迟初始化 supabase client，避免云模式下 supabaseUrl 为空导致模块加载崩溃
let _supabase: any = null

function getSupabase() {
  if (_supabase) return _supabase
  if (!supabaseUrl) {
    throw new Error('Supabase not configured')
  }
  _supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {fetch: customFetch},
    auth: {storageKey: `${appId}-auth-token`}
  })
  return _supabase
}

function mockAsync() {
  return Promise.resolve({data: null, error: {message: 'Supabase not available'}})
}

function mockBuilder() {
  const builder: any = {
    // Filter methods return builder for chaining
    eq() { return builder },
    neq() { return builder },
    gt() { return builder },
    gte() { return builder },
    lt() { return builder },
    lte() { return builder },
    like() { return builder },
    ilike() { return builder },
    is() { return builder },
    in() { return builder },
    not() { return builder },
    order() { return builder },
    limit() { return builder },
    range() { return builder },
    or() { return builder },
    select() { return builder },
    update() { return builder },
    insert() { return builder },
    delete() { return builder },
    upsert() { return builder },
    // Terminal methods return Promise
    single() { return mockAsync() },
    maybeSingle() { return mockAsync() },
    // Also make the builder thenable so it can be awaited directly
    then(resolve: any) { return mockAsync().then(resolve) },
  }
  return builder
}

// Top-level supabase operations also return builders
function mockQuery() {
  return {
    insert() { return mockBuilder() },
    update() { return mockBuilder() },
    delete() { return mockBuilder() },
    rpc() { return mockAsync() },
  }
}

const supabaseHandler: ProxyHandler<any> = {
  get(_, prop) {
    if (prop === 'then') return undefined
    try {
      const client = getSupabase()
      const val = client[prop]
      return typeof val === 'function' ? val.bind(client) : val
    } catch {
      // supabaseUrl 为空时，返回 mock 避免调用崩溃
      const mockTop: any = {
        from() { return mockBuilder() },
        rpc() { return mockAsync() },
        then(resolve: any) { return mockAsync().then(resolve) },
      }
      // Also support supabase.from(), supabase.rpc()
      if (prop === 'from') return mockTop.from
      if (prop === 'rpc') return mockTop.rpc
      if (prop === 'then') return undefined
      if (typeof prop === 'string' && prop.startsWith('from')) return mockTop.from
      return mockTop
    }
  }
}

export const supabase = new Proxy({} as any, supabaseHandler)
