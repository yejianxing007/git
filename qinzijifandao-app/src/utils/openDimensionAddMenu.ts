import Taro from '@tarojs/taro'

export type DimensionAddMenuHandlers = {
  onApplyFullTemplate: () => void
  onPickFromLibrary: () => void
  onCustomTask: () => void
  /** 保存 / 套用他人维度整体方案 */
  onDimensionScheme?: () => void
}

/** 维度管理「新增」统一菜单（含一键完整模板、维度方案） */
export function openDimensionAddMenu(handlers: DimensionAddMenuHandlers): void {
  const items = ['一键套用完整模板', '从推荐库勾选添加']
  if (handlers.onDimensionScheme) items.push('我的维度方案')
  items.push('自定义指标')
  Taro.showActionSheet({
    itemList: items,
    success: (res) => {
      const idx = res.tapIndex
      if (idx === 0) handlers.onApplyFullTemplate()
      else if (idx === 1) handlers.onPickFromLibrary()
      else if (handlers.onDimensionScheme) {
        if (idx === 2) handlers.onDimensionScheme()
        else if (idx === 3) handlers.onCustomTask()
      } else if (idx === 2) handlers.onCustomTask()
    },
  })
}
