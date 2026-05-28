import {useState, useMemo, memo, useEffect} from 'react'
import {ScrollView} from '@tarojs/components'
import Taro, {useDidShow} from '@tarojs/taro'
import type {Task} from '@/db/types'
import {getTaskIcon, getScoreDescription, getTaskPointsLabel} from '@/utils/taskUtils'
import {useMeasuredScrollHeight} from '@/hooks/useMeasuredScrollHeight'
import {hexToRgba, getNavFrontColor} from '@/utils/childTheme'

/** 设计稿配色 */
export const TASK_MANAGE_THEME = {
  headerBg: '#FFE566',
  pageBg: '#FAF4E8',
  accent: '#F5A623',
  cardBg: '#FFFFFF',
  editBtnBg: '#EFEFEF',
  deleteBtnBg: '#FFE8E8',
  iconBg: '#FFF5E6',
} as const

export type TaskGroup = {category: string; tasks: Task[]}

const ManageTaskRow = memo(function ManageTaskRow({
  task,
  accentColor,
  onEdit,
  onRemove,
  onToggle,
}: {
  task: Task
  accentColor: string
  onEdit: () => void
  onRemove: () => void
  onToggle: () => void
}) {
  const desc = getScoreDescription(task)
  const points = getTaskPointsLabel(task)
  const subtitle = [desc, points].filter(Boolean).join(' ')

  return (
    <div
      className={`rounded-2xl px-4 py-3.5 mb-3 shadow-sm ${!task.enabled ? 'opacity-55' : ''}`}
      style={{background: TASK_MANAGE_THEME.cardBg}}
    >
      <div className="flex items-center gap-3">
        <div
          className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{background: hexToRgba(accentColor, 0.12)}}
        >
          <div
            className={`${getTaskIcon(task.name)} text-2xl`}
            style={{color: accentColor}}
          />
        </div>
        <div className="flex-1 min-w-0 pr-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-lg font-bold text-foreground leading-tight">{task.name}</p>
            {!task.child_id ? (
              <span
                className="text-xs font-bold px-2 py-0.5 rounded-lg flex-shrink-0"
                style={{background: hexToRgba(accentColor, 0.15), color: accentColor}}
              >
                全局共用
              </span>
            ) : null}
          </div>
          {subtitle ? (
            <p className="text-sm text-muted-foreground mt-1 leading-snug line-clamp-2">{subtitle}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            className="w-10 h-10 rounded-full flex items-center justify-center"
            style={{background: TASK_MANAGE_THEME.editBtnBg}}
            onClick={onEdit}
          >
            <div className="i-mdi-pencil text-xl text-foreground/80" />
          </button>
          <button
            type="button"
            className="w-10 h-10 rounded-full flex items-center justify-center"
            style={{background: TASK_MANAGE_THEME.deleteBtnBg}}
            onClick={onRemove}
          >
            <div className="i-mdi-delete-outline text-xl text-destructive" />
          </button>
          <div
            className="w-12 h-7 rounded-full flex items-center px-0.5 transition flex-shrink-0"
            style={{background: task.enabled ? accentColor : '#D1D5DB'}}
            onClick={onToggle}
          >
            <div
              className={`w-6 h-6 rounded-full bg-white shadow transition-transform ${task.enabled ? 'translate-x-5' : ''}`}
            />
          </div>
        </div>
      </div>
    </div>
  )
})

export type TaskDimensionManagePanelProps = {
  childName: string
  /** 孩子头像主题色，用于底部保存按钮等 */
  accentColor?: string
  groupedTasks: TaskGroup[]
  loading?: boolean
  emptyHint?: string
  onBack: () => void
  onAdd: () => void
  onEdit: (task: Task) => void
  onRemove: (task: Task) => void
  onToggle: (task: Task) => void
  onPublish: () => void
  /** 修改大类名称（该分类下全部指标） */
  onEditCategory?: (category: string, tasks: Task[]) => void
  /** 删除整个大类（该分类下全部指标） */
  onRemoveCategory?: (category: string, tasks: Task[]) => void
}

export function TaskDimensionManagePanel({
  childName,
  accentColor = TASK_MANAGE_THEME.accent,
  groupedTasks,
  loading = false,
  emptyHint = '点击右上角「修改」添加或调整打卡指标',
  onBack,
  onAdd,
  onEdit,
  onRemove,
  onToggle,
  onPublish,
  onEditCategory,
  onRemoveCategory,
}: TaskDimensionManagePanelProps) {
  const [hiddenCategories, setHiddenCategories] = useState<Set<string>>(() => new Set())

  const visibleGroups = useMemo(
    () => groupedTasks.filter((g) => !hiddenCategories.has(g.category)),
    [groupedTasks, hiddenCategories],
  )

  const totalTasks = useMemo(
    () => groupedTasks.reduce((n, g) => n + g.tasks.length, 0),
    [groupedTasks],
  )

  const hiddenTaskCount = useMemo(
    () =>
      groupedTasks
        .filter((g) => hiddenCategories.has(g.category))
        .reduce((n, g) => n + g.tasks.length, 0),
    [groupedTasks, hiddenCategories],
  )

  const enabledCount = useMemo(
    () => groupedTasks.reduce((n, g) => n + g.tasks.filter((t) => t.enabled !== false).length, 0),
    [groupedTasks],
  )

  const toggleCategoryHidden = (category: string) => {
    setHiddenCategories((prev) => {
      const next = new Set(prev)
      if (next.has(category)) next.delete(category)
      else next.add(category)
      return next
    })
  }

  const {scrollHeight, headerHeight, paddingBottom: listPaddingBottom, remeasure} =
    useMeasuredScrollHeight({
      headerSelector: '#task-dim-manage-header',
      footerSelector: '#task-dim-manage-footer',
      extraPaddingBottom: 48,
      fixedChrome: true,
      deps: [groupedTasks.length, loading, totalTasks, hiddenCategories.size, childName],
    })

  useEffect(() => {
    if (loading) return
    Taro.nextTick(() => {
      remeasure()
      setTimeout(remeasure, 120)
      setTimeout(remeasure, 400)
    })
  }, [loading, totalTasks, groupedTasks.length, remeasure])

  useDidShow(() => {
    Taro.nextTick(() => remeasure())
  })

  const headerTop = headerHeight > 0 ? headerHeight : 132
  const listH = scrollHeight > 0 ? scrollHeight : 400
  const headerTextColor = getNavFrontColor(accentColor)
  const headerMuted = headerTextColor === '#ffffff' ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.55)'

  return (
    <div className="w-full relative" style={{background: TASK_MANAGE_THEME.pageBg, minHeight: '100vh'}}>
      <div
        id="task-dim-manage-header"
        className="px-4 pt-3 pb-4 box-border"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 100,
          background: accentColor,
        }}
      >
        <div className="flex items-start gap-3">
          <button
            type="button"
            className="w-10 h-10 rounded-full flex items-center justify-center mt-0.5"
            style={{background: hexToRgba(headerTextColor, 0.15)}}
            onClick={onBack}
          >
            <div className="i-mdi-arrow-left text-2xl" style={{color: headerTextColor}} />
          </button>
          <div className="flex-1 min-w-0 pt-0.5">
            <p className="text-2xl font-bold leading-tight" style={{color: headerTextColor}}>
              打卡维度管理
            </p>
            <p className="text-base mt-1 leading-snug" style={{color: headerMuted}}>
              {childName} 的打卡维度
              {!loading && totalTasks > 0 ? (
                <span style={{opacity: 0.85}}>
                  {' '}
                  · 共 {totalTasks} 项{enabledCount < totalTasks ? `（${enabledCount} 项已开启）` : ''}
                </span>
              ) : null}
            </p>
            {!loading && hiddenTaskCount > 0 ? (
              <p className="text-sm mt-1" style={{color: headerMuted}}>
                {hiddenTaskCount} 项在已隐藏分类中，点「显示分类」展开
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-2 flex-shrink-0">
            <button
              type="button"
              className="flex items-center gap-1 px-4 py-2 rounded-full text-base font-bold border-2"
              style={{
                color: headerTextColor,
                borderColor: hexToRgba(headerTextColor, 0.35),
                background: hexToRgba(headerTextColor, 0.12),
              }}
              onClick={onAdd}
            >
              <div className="i-mdi-pencil text-xl" />
              <span>修改</span>
            </button>
          </div>
        </div>
      </div>

      {/* 指标列表：顶栏与底栏之间的独立滚动区 */}
      <ScrollView
        scrollY
        showScrollbar
        enableBackToTop
        className="box-border"
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          top: `${headerTop}px`,
          height: `${listH}px`,
          width: '100%',
          zIndex: 1,
          background: TASK_MANAGE_THEME.pageBg,
        }}
      >
        <div className="px-4 pt-2" style={{paddingBottom: listPaddingBottom}}>
          {loading ? (
            <div className="flex justify-center py-16">
              <div
                className="i-mdi-loading text-4xl animate-spin"
                style={{color: TASK_MANAGE_THEME.accent}}
              />
            </div>
          ) : totalTasks === 0 ? (
            <div className="flex flex-col items-center py-16 px-4">
              <div className="i-mdi-clipboard-list-outline text-6xl text-muted-foreground mb-4" />
              <p className="text-xl text-muted-foreground text-center">还没有打卡维度</p>
              <p className="text-base text-muted-foreground mt-2 text-center">{emptyHint}</p>
            </div>
          ) : (
            <>
              {groupedTasks.map(({category, tasks: catTasks}) => {
                const isHidden = hiddenCategories.has(category)
                return (
                  <div key={category} className="mb-2">
                    <div className="flex items-center justify-between py-3 gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <div
                          className="w-1 h-5 rounded-full flex-shrink-0"
                          style={{background: TASK_MANAGE_THEME.accent}}
                        />
                        <span className="text-xl font-bold text-foreground truncate">{category}</span>
                        <span className="text-base text-muted-foreground flex-shrink-0">
                          ({catTasks.length})
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {onEditCategory ? (
                          <button
                            type="button"
                            className="w-9 h-9 rounded-full flex items-center justify-center"
                            style={{background: TASK_MANAGE_THEME.editBtnBg}}
                            onClick={(e) => {
                              e.stopPropagation?.()
                              onEditCategory(category, catTasks)
                            }}
                          >
                            <div className="i-mdi-pencil text-lg text-foreground/80" />
                          </button>
                        ) : null}
                        {onRemoveCategory ? (
                          <button
                            type="button"
                            className="w-9 h-9 rounded-full flex items-center justify-center"
                            style={{background: TASK_MANAGE_THEME.deleteBtnBg}}
                            onClick={(e) => {
                              e.stopPropagation?.()
                              onRemoveCategory(category, catTasks)
                            }}
                          >
                            <div className="i-mdi-delete-outline text-lg text-destructive" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="flex items-center gap-0.5 text-sm text-muted-foreground px-2 py-1"
                          onClick={() => toggleCategoryHidden(category)}
                        >
                          <div
                            className={
                              isHidden ? 'i-mdi-eye-off-outline text-lg' : 'i-mdi-eye-outline text-lg'
                            }
                          />
                          <span>{isHidden ? '显示' : '隐藏'}</span>
                        </button>
                      </div>
                    </div>
                    {!isHidden &&
                      catTasks.map((task) => (
                        <ManageTaskRow
                          key={task.id}
                          task={task}
                          accentColor={accentColor}
                          onEdit={() => onEdit(task)}
                          onRemove={() => onRemove(task)}
                          onToggle={() => onToggle(task)}
                        />
                      ))}
                  </div>
                )
              })}
              {visibleGroups.length === 0 && hiddenCategories.size > 0 && (
                <p className="text-center text-muted-foreground py-8">所有分类已隐藏，点击「显示分类」展开</p>
              )}
            </>
          )}
        </div>
      </ScrollView>

      {/* 底部保存：颜色与孩子头像主题色一致 */}
      <div
        id="task-dim-manage-footer"
        className="px-6 py-4 flex justify-center box-border"
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 100,
          background: TASK_MANAGE_THEME.pageBg,
          paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
        }}
      >
        <button
          type="button"
          className="w-full max-w-sm flex items-center justify-center gap-2 px-8 py-3.5 rounded-full text-lg font-bold text-white shadow-elegant active:opacity-90"
          style={{background: accentColor}}
          onClick={onPublish}
        >
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
            style={{background: 'rgba(255,255,255,0.28)'}}
          >
            <div className="i-mdi-content-save text-xl text-white" />
          </div>
          <span>保存打卡维度</span>
        </button>
      </div>
    </div>
  )
}
