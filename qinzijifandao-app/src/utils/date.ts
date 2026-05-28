/**
 * 返回本地时区的日期字符串 YYYY-MM-DD
 * 不使用 toISOString()，避免 UTC 偏移导致凌晨0~8点（UTC+8）返回前一天日期
 */
export function localDateStr(d: Date = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** 统一为 YYYY-MM-DD，避免云库日期格式不一致导致图表对不上 */
export function normalizeDateKey(value: unknown): string {
  if (value == null || value === '') return ''
  if (typeof value === 'string') {
    const m = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
    if (m) {
      return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
    }
    const d = new Date(value)
    if (!Number.isNaN(d.getTime())) return localDateStr(d)
    return value.slice(0, 10)
  }
  if (value instanceof Date) return localDateStr(value)
  return String(value).slice(0, 10)
}
