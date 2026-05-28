import {ScrollView} from '@tarojs/components'
import type {SaveAsChildPickOption} from '@/utils/dimensionSchemeSaveAs'

export type SaveAsChildPickerSheetProps = {
  open: boolean
  options: SaveAsChildPickOption[]
  accentColor?: string
  title?: string
  subtitle?: string
  onClose: () => void
  onSelect: (childId: string) => void
}

export function SaveAsChildPickerSheet({
  open,
  options,
  accentColor = '#FF8C42',
  title = '选择要另存为的孩子',
  subtitle = '不同孩子可有不同打卡维度，请选择要保存哪一套方案（含全局共用 + 该孩子专属指标）',
  onClose,
  onSelect,
}: SaveAsChildPickerSheetProps) {
  if (!open) return null

  return (
    <div
      className="fixed inset-0 flex flex-col justify-end"
      style={{zIndex: 1100}}
      onClick={onClose}
    >
      <div
        className="absolute inset-0"
        style={{background: 'rgba(0,0,0,0.5)'}}
      />
      <div
        className="relative flex flex-col rounded-t-3xl bg-card overflow-hidden shadow-elegant"
        style={{maxHeight: '75vh'}}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-5 pb-3 border-b border-border flex-shrink-0">
          <p className="text-2xl font-bold text-foreground">{title}</p>
          <p className="text-base text-muted-foreground mt-1 leading-relaxed">{subtitle}</p>
        </div>

        <ScrollView scrollY style={{maxHeight: 'calc(75vh - 160px)'}}>
          <div className="px-4 py-3 pb-2">
            {options.map((opt) => {
              const disabled = opt.taskCount <= 0
              return (
                <button
                  key={opt.childId}
                  type="button"
                  disabled={disabled}
                  className={`w-full flex items-center gap-4 px-4 py-4 mb-2 rounded-2xl border text-left ${
                    disabled
                      ? 'border-border bg-muted/40 opacity-60'
                      : 'border-border bg-background active:bg-muted/30'
                  }`}
                  onClick={() => {
                    if (disabled) return
                    onSelect(opt.childId)
                  }}
                >
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0"
                    style={{background: opt.avatarColor}}
                  >
                    <span className="text-2xl font-bold text-white">{opt.name[0] || '?'}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xl font-bold text-foreground truncate">{opt.name}</p>
                    <p className="text-base text-muted-foreground mt-0.5">
                      {disabled ? '暂无打卡维度' : `${opt.taskCount} 项指标（含全局共用）`}
                    </p>
                  </div>
                  {!disabled && (
                    <div className="i-mdi-chevron-right text-2xl text-muted-foreground flex-shrink-0" />
                  )}
                </button>
              )
            })}
          </div>
        </ScrollView>

        <div className="px-4 py-4 border-t border-border flex-shrink-0 safe-area-bottom">
          <button
            type="button"
            className="w-full py-3.5 rounded-2xl text-xl font-bold text-foreground bg-muted"
            onClick={onClose}
          >
            取消
          </button>
        </div>
      </div>
    </div>
  )
}
