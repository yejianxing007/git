import {useLoad} from '@tarojs/taro'
import {useState, useCallback, useMemo} from 'react'

function decodeParam(v?: string): string {
  if (!v) return ''
  try {
    return decodeURIComponent(v)
  } catch {
    return v
  }
}

/**
 * 页面路由参数（useLoad，小程序页面 onLoad 参数最可靠）
 * 勿用 getCurrentInstance / 子组件内 useRouter，易为空。
 */
export function usePageRouteParams() {
  const [params, setParams] = useState<Record<string, string | undefined>>({})

  useLoad((options) => {
    setParams(options || {})
  })

  const get = useCallback((key: string) => decodeParam(params[key]), [params])
  const flag = useCallback(
    (key: string) => params[key] === '1' || params[key] === 'true',
    [params],
  )

  return useMemo(() => ({raw: params, get, flag}), [params, get, flag])
}
