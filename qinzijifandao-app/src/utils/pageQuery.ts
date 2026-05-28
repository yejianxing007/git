/** 小程序环境兼容的页面 query 拼接（避免 URLSearchParams 不可用） */
export function buildPageQuery(params: Record<string, string | undefined | boolean>): string {
  return Object.entries(params)
    .filter(([, v]) => v != null && v !== '' && v !== false)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&')
}
