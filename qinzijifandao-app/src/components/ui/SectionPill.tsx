import type {ReactNode} from 'react'

type Variant = 'default' | 'done' | 'pending' | 'destructive' | 'special'

const variantClass: Record<Variant, string> = {
  default: 'ds-pill',
  done: 'ds-pill ds-pill-done',
  pending: 'ds-pill ds-pill-pending',
  destructive: 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-bold bg-destructive/10 text-destructive',
  special: 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-bold bg-amber-100 text-amber-700',
}

type Props = {
  children: ReactNode
  variant?: Variant
  iconClass?: string
  className?: string
}

export function SectionPill({children, variant = 'default', iconClass, className = ''}: Props) {
  return (
    <span className={`${variantClass[variant]} ${className}`}>
      {iconClass ? <span className={iconClass} /> : null}
      {children}
    </span>
  )
}
