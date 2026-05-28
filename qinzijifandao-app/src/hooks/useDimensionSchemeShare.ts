import {useShareAppMessage} from '@tarojs/taro'
import {getSchemeShareAppMessagePayload} from '@/utils/dimensionSchemeShare'
import {getInviteShareAppMessagePayload} from '@/utils/inviteShare'

/** 页面挂载：维度方案分享优先于邀请码分享，且须在页面根组件注册（勿在子组件再注册 useShareAppMessage） */
export function useDimensionSchemeShare(defaultShare: () => {title: string; path?: string}) {
  useShareAppMessage(() => {
    const scheme = getSchemeShareAppMessagePayload()
    if (scheme) return scheme
    const invite = getInviteShareAppMessagePayload()
    if (invite) return invite
    return defaultShare()
  })
}
