import Taro from '@tarojs/taro'

export const DEFAULT_CHILD_ACCENT = '#FF8C42'

/** 规范化为 #RRGGBB，无效时回退默认橙 */
export function normalizeChildAccent(color?: string | null): string {
  if (!color || typeof color !== 'string') return DEFAULT_CHILD_ACCENT
  const c = color.trim()
  if (/^#[0-9A-Fa-f]{6}$/.test(c)) return c
  if (/^#[0-9A-Fa-f]{3}$/.test(c)) {
    const r = c[1]
    const g = c[2]
    const b = c[3]
    return `#${r}${r}${g}${g}${b}${b}`
  }
  return DEFAULT_CHILD_ACCENT
}

export function hexToRgba(hex: string, alpha: number): string {
  const n = normalizeChildAccent(hex)
  const r = parseInt(n.slice(1, 3), 16)
  const g = parseInt(n.slice(3, 5), 16)
  const b = parseInt(n.slice(5, 7), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

function relativeLuminance(hex: string): number {
  const n = normalizeChildAccent(hex)
  const srgb = [1, 3, 5].map((i) => {
    const c = parseInt(n.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  })
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2]
}

/** 微信导航栏前景色仅支持 #ffffff / #000000 */
export function getNavFrontColor(bgHex: string): '#ffffff' | '#000000' {
  return relativeLuminance(bgHex) > 0.62 ? '#000000' : '#ffffff'
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)))
}

function toHexByte(n: number): string {
  return clampByte(n).toString(16).padStart(2, '0')
}

/** 与白色混合变浅，whiteMix 0~1 越大越浅 */
export function lightenHex(hex: string, whiteMix: number): string {
  const n = normalizeChildAccent(hex)
  const mix = Math.min(1, Math.max(0, whiteMix))
  const blend = (c: number) => clampByte(c + (255 - c) * mix)
  const r = blend(parseInt(n.slice(1, 3), 16))
  const g = blend(parseInt(n.slice(3, 5), 16))
  const b = blend(parseInt(n.slice(5, 7), 16))
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`
}

export interface PosterTheme {
  primary: string
  primaryLight: string
  pageBg: string
}

export function buildPosterTheme(accent?: string | null): PosterTheme {
  const primary = normalizeChildAccent(accent)
  return {
    primary,
    primaryLight: lightenHex(primary, 0.34),
    pageBg: lightenHex(primary, 0.9),
  }
}

export function applyChildNavBar(accent?: string | null, title?: string): void {
  const bg = normalizeChildAccent(accent)
  Taro.setNavigationBarColor({
    frontColor: getNavFrontColor(bg),
    backgroundColor: bg,
    animation: {duration: 200, timingFunc: 'easeIn'},
  })
  if (title) Taro.setNavigationBarTitle({title})
}
