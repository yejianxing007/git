import {useDidShow} from '@tarojs/taro'
import {redirectToSchemeApplyIfNeeded} from '@/utils/dimensionSchemeShare'

/** Tab 页 / 设置页：从分享卡片误入时，根据 scheme 参数或缓存跳转到方案接收页 */
export function useSchemeIncomingRedirect(): void {
  useDidShow(() => {
    redirectToSchemeApplyIfNeeded()
  })
}
