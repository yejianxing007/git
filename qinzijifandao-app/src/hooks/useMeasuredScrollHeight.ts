import {useState, useCallback, useEffect} from 'react'
import Taro from '@tarojs/taro'

type Options = {
  /**
   * 推荐：顶栏 + 底栏选择器，列表高度 = 窗口高度 − 顶栏 − 底栏。
   * 避免 flex 子项被内容撑高导致 ScrollView 无法滚动（维度管理页典型问题）。
   */
  headerSelector?: string
  footerSelector?: string
  /** 仅测量占位容器（勿把 ScrollView 放在该容器内测量，否则会量到整页内容高度） */
  slotSelector?: string
  extraPaddingBottom?: number
  /** 顶栏/底栏用 position:fixed 时，列表内只需少量底留白（勿再加底栏高度） */
  fixedChrome?: boolean
  deps?: unknown[]
  enabled?: boolean
}

function getWindowMetrics() {
  const win = Taro.getWindowInfo?.() ?? Taro.getSystemInfoSync()
  const windowHeight = win.windowHeight || win.screenHeight || 667
  const safeBottom =
    win.safeArea && win.screenHeight
      ? Math.max(0, win.screenHeight - win.safeArea.bottom)
      : 0
  return {windowHeight, safeBottom}
}

/**
 * 为小程序 ScrollView 计算可滚动区域的像素高度。
 * 微信端必须用固定 px 高度，且外层不能被内容撑破 overflow:hidden。
 */
export function useMeasuredScrollHeight({
  headerSelector,
  footerSelector,
  slotSelector,
  extraPaddingBottom = 32,
  fixedChrome = false,
  deps = [],
  enabled = true,
}: Options) {
  const [pageHeight, setPageHeight] = useState(0)
  const [scrollHeight, setScrollHeight] = useState(0)
  const [headerHeight, setHeaderHeight] = useState(0)
  const [footerHeight, setFooterHeight] = useState(0)
  const [paddingBottom, setPaddingBottom] = useState(extraPaddingBottom)

  const measure = useCallback(() => {
    if (!enabled) return

    const {windowHeight, safeBottom} = getWindowMetrics()
    setPageHeight(windowHeight)
    setPaddingBottom(extraPaddingBottom + safeBottom)

    const page = Taro.getCurrentInstance()?.page
    const query = page ? Taro.createSelectorQuery().in(page) : Taro.createSelectorQuery()

    const applyScroll = (headerH: number, footerH: number) => {
      const h = Math.max(200, Math.floor(windowHeight - headerH - footerH))
      setHeaderHeight(Math.ceil(headerH))
      setFooterHeight(Math.ceil(footerH))
      setScrollHeight(h)
      setPaddingBottom(
        fixedChrome
          ? extraPaddingBottom + safeBottom
          : Math.max(footerH + extraPaddingBottom + safeBottom, extraPaddingBottom + safeBottom),
      )
    }

    if (headerSelector && footerSelector) {
      query.select(headerSelector).boundingClientRect()
      query.select(footerSelector).boundingClientRect()
      query.exec((res) => {
        const headerH = (res?.[0] as {height?: number} | undefined)?.height ?? 0
        const footerH = (res?.[1] as {height?: number} | undefined)?.height ?? 0
        if (headerH > 0 || footerH > 0) {
          applyScroll(headerH, footerH)
          return
        }
        applyScroll(120, 88)
      })
      return
    }

    if (slotSelector) {
      query.select(slotSelector).boundingClientRect()
      query.exec((res) => {
        const rect = res?.[0] as {height?: number} | undefined
        if (rect?.height && rect.height > 80 && rect.height < windowHeight * 0.95) {
          setScrollHeight(Math.floor(rect.height))
          return
        }
        applyScroll(120, 88)
      })
      return
    }

    applyScroll(120, 88)
  }, [enabled, headerSelector, footerSelector, slotSelector, extraPaddingBottom, fixedChrome])

  useEffect(() => {
    if (!enabled) return
    Taro.nextTick(() => {
      measure()
      setTimeout(measure, 80)
      setTimeout(measure, 280)
      setTimeout(measure, 520)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, measure, ...deps])

  return {pageHeight, scrollHeight, headerHeight, footerHeight, paddingBottom, remeasure: measure}
}
