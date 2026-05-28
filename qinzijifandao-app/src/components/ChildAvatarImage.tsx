import {useState, useEffect, useRef} from 'react'
import {Image} from '@tarojs/components'
import type {ImageProps} from '@tarojs/components'
import {normalizeToCloudFileId, resolveCloudImageSrc} from '@/utils/cloudImage'

export type ChildAvatarImageProps = Omit<ImageProps, 'src'> & {
  src: string | null | undefined
  /** cloud:// 直连失败时显示（通常为姓名首字） */
  fallback?: React.ReactNode
}

/**
 * 云存储头像：避免把已过期的 https 临时链直接给 <Image>（易触发 ERR_HTTP2_PROTOCOL_ERROR）
 */
export function ChildAvatarImage({src, fallback, onError, ...rest}: ChildAvatarImageProps) {
  const [displaySrc, setDisplaySrc] = useState<string | null>(null)
  const [useFileIdFallback, setUseFileIdFallback] = useState(false)
  const fileIdRef = useRef<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setUseFileIdFallback(false)
    fileIdRef.current = src ? normalizeToCloudFileId(src) || (src.startsWith('cloud://') ? src.split('?')[0] : null) : null

    if (!src?.trim()) {
      setDisplaySrc(null)
      return
    }
    if (src.startsWith('wxfile://') || src.startsWith('blob:')) {
      setDisplaySrc(src)
      return
    }

    void resolveCloudImageSrc(src).then((url) => {
      if (!cancelled) setDisplaySrc(url)
    })
    return () => {
      cancelled = true
    }
  }, [src])

  if (!displaySrc) {
    return <>{fallback ?? null}</>
  }

  const effectiveSrc =
    useFileIdFallback && fileIdRef.current ? fileIdRef.current : displaySrc

  return (
    <Image
      {...rest}
      src={effectiveSrc}
      onError={(e) => {
        if (!useFileIdFallback && fileIdRef.current?.startsWith('cloud://')) {
          setUseFileIdFallback(true)
          return
        }
        setDisplaySrc(null)
        onError?.(e)
      }}
    />
  )
}
