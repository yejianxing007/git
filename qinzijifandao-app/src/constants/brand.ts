/** 小程序对外展示名称（导航栏、分享标题等统一使用） */
export const APP_NAME = '宝贝打卡'

export function shareTitle(suffix: string): string {
  return suffix ? `${APP_NAME} - ${suffix}` : APP_NAME
}
