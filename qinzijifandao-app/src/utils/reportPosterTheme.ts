/** 与 ReportDetailSections / 预制模板一致的报告海报排版 token（逻辑像素；Canvas 已 ctx.scale(dpr)） */
export const REPORT_POSTER = {
  pageBg: '#FFF8F0',
  foreground: '#1F2937',
  muted: '#888888',
  mutedMid: '#666666',
  mutedLight: '#999999',
  primary: '#FF8C42',
  primaryLight: '#FFB366',
  cardBg: '#FFFFFF',
  destructive: '#EF4444',
  encourageMain: '#5C3D2E',
  encourageSub: '#9A6B4F',
  border: 'rgba(255, 140, 66, 0.15)',
} as const

const FONT_FAMILY = 'PingFang SC, Helvetica Neue, Microsoft YaHei, sans-serif'

/** 对应 Tailwind font-bold / font-semibold */
export function posterFontBold(px: number, s: number): string {
  return `600 ${px * s}px ${FONT_FAMILY}`
}

/** 对应常规正文 */
export function posterFontRegular(px: number, s: number): string {
  return `${px * s}px ${FONT_FAMILY}`
}

/** 对应 font-medium */
export function posterFontMedium(px: number, s: number): string {
  return `500 ${px * s}px ${FONT_FAMILY}`
}
