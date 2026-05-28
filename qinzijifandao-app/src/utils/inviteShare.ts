/** 家庭成员邀请码分享（须在页面根 useShareAppMessage 中读取，勿在子组件单独注册钩子） */

let pendingInviteCode: string | null = null

export function setInviteShareCode(code: string | null): void {
  pendingInviteCode = code ? code.trim().toUpperCase() : null
}

export function getInviteShareAppMessagePayload(): {title: string; path: string} | null {
  if (!pendingInviteCode || !/^[A-Z0-9]{6}$/.test(pendingInviteCode)) return null
  return {
    title: `邀请你查看我家孩子的打卡，邀请码：${pendingInviteCode}`,
    path: '/pages/config/index',
  }
}
