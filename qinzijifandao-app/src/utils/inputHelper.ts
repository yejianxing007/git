/** Taro input 事件统一取值（兼容 detail.value 和 target.value 两种路径） */
export function getInputValue(e: unknown): string {
  const ev = e as {detail?: {value?: string}; target?: {value?: string}}
  return ev.detail?.value ?? ev.target?.value ?? ''
}
