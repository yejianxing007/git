import Taro from '@tarojs/taro'
import {getCloudEnv, initCloud, isCloudConfigured} from '@/client/cloud'

/** 将云存储 HTTPS 临时链还原为 cloud:// fileID（应持久化存库，勿存带 sign 的 https） */
export function normalizeToCloudFileId(
  stored: string,
  envId: string = getCloudEnv(),
): string | null {
  const raw = stored.split('?')[0].trim()
  if (!raw) return null
  if (raw.startsWith('cloud://')) return raw
  if (!raw.includes('tcb.qcloud.la') && !raw.includes('cloudbase')) return null
  try {
    const u = new URL(raw.startsWith('http') ? raw : `https://${raw}`)
    const path = decodeURIComponent(u.pathname.replace(/^\//, ''))
    const hostPrefix = u.hostname.split('.tcb.qcloud.la')[0]
    if (!hostPrefix || !path || envId === 'YOUR_CLOUD_ENV_ID') return null
    return `cloud://${envId}.${hostPrefix}/${path}`
  } catch {
    return null
  }
}

/** 写入数据库前：优先 cloud:// fileID，拒绝临时路径与带签名的 https */
export function sanitizeAvatarForStorage(value: string | null | undefined): string | null {
  if (!value?.trim()) return null
  const v = value.trim()
  if (v.startsWith('wxfile://') || (v.startsWith('http') && v.includes('tmp'))) return null
  const fileId = normalizeToCloudFileId(v)
  if (fileId) return fileId
  if (v.startsWith('cloud://')) return v.split('?')[0]
  if (v.startsWith('http')) return null
  return v
}

/** 规范化从数据库读出的头像字段（https 临时链 → cloud://） */
export function normalizeStoredAvatarUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null
  const fileId = normalizeToCloudFileId(url.trim())
  return fileId || (url.trim().startsWith('cloud://') ? url.trim().split('?')[0] : url.trim())
}

/**
 * 解析为 <Image> 可用的地址：优先 cloud://；https 临时链则重新 getTempFileURL
 */
export async function resolveCloudImageSrc(
  stored: string | null | undefined,
): Promise<string | null> {
  if (!stored?.trim()) return null
  const trimmed = stored.trim()
  if (trimmed.startsWith('wxfile://') || trimmed.startsWith('blob:')) return trimmed
  if (trimmed.startsWith('http') && !trimmed.includes('tcb.qcloud.la') && !trimmed.includes('cloudbase')) {
    return trimmed
  }

  const fileId = normalizeToCloudFileId(trimmed) || (trimmed.startsWith('cloud://') ? trimmed.split('?')[0] : null)

  if (Taro.getEnv() !== 'WEAPP' || !isCloudConfigured()) {
    return fileId || trimmed
  }

  initCloud()

  if (fileId?.startsWith('cloud://') && Taro.cloud?.getTempFileURL) {
    try {
      const res = await Taro.cloud.getTempFileURL({
        fileList: [{fileID: fileId, maxAge: 7 * 24 * 3600}],
      })
      const row = res.fileList?.[0]
      if (row?.status === 0 && row.tempFileURL) return row.tempFileURL
    } catch (e) {
      console.warn('[cloudImage] getTempFileURL failed:', e)
    }
    return fileId
  }

  return trimmed
}
