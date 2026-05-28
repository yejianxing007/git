import type {ReactNode} from 'react'

type Props = {
  children: ReactNode
  className?: string
  id?: string
}

/** 贴底主操作区（打卡保存等），配合列表 padding-bottom 使用 */
export function PageStickyFooter({children, className = '', id}: Props) {
  return (
    <div id={id} className={`ds-sticky-footer box-border ${className}`}>
      {children}
    </div>
  )
}
