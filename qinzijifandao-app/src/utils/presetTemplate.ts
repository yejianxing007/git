import type {Task} from '@/db/types'
import {PRESET_CATEGORIES, PRESET_CATEGORY_HINTS} from '@/utils/categories'
import {userTaskNameKey} from '@/utils/taskNames'
import {groupTasks} from '@/utils/taskUtils'

export const FULL_PRESET_TEMPLATE_TITLE = '完整习惯模板'
export const FULL_PRESET_TEMPLATE_DESC =
  '一键录入系统全部大类及对应指标（早晨、学习、收拾、健康、品德、负面行为、特殊加分等）'

export type TemplateCategoryPreview = {
  category: string
  hint: string
  tasks: Task[]
  missingCount: number
  totalCount: number
}

export type FullTemplatePlan = {
  groups: TemplateCategoryPreview[]
  missingIds: string[]
  missingCount: number
  totalPresetCount: number
  categoryCount: number
}

/** 按预设大类顺序整理完整模板目录 */
export function buildFullTemplatePlan(
  catalog: Task[],
  ownedKeys: Set<string>,
): FullTemplatePlan {
  const presets = catalog.filter((t) => t.is_preset !== false)
  const grouped = groupTasks(presets)
  const order = new Map(PRESET_CATEGORIES.map((c, i) => [c, i]))

  const sorted = [...grouped].sort((a, b) => {
    const ai = order.has(a.category) ? order.get(a.category)! : 999
    const bi = order.has(b.category) ? order.get(b.category)! : 999
    if (ai !== bi) return ai - bi
    return a.category.localeCompare(b.category, 'zh-CN')
  })

  const missingIds: string[] = []
  const groups: TemplateCategoryPreview[] = sorted.map(({category, tasks}) => {
    const missing = tasks.filter((t) => !ownedKeys.has(userTaskNameKey(t.name)))
    for (const t of missing) missingIds.push(t.id)
    return {
      category,
      hint: PRESET_CATEGORY_HINTS[category] ?? '该大类下的打卡指标',
      tasks,
      missingCount: missing.length,
      totalCount: tasks.length,
    }
  })

  return {
    groups,
    missingIds,
    missingCount: missingIds.length,
    totalPresetCount: presets.length,
    categoryCount: groups.length,
  }
}

export function formatTemplateApplyMessage(plan: FullTemplatePlan): string {
  if (plan.missingCount === 0) {
    return '完整模板中的指标您已全部拥有，无需重复添加。'
  }
  const withNew = plan.groups.filter((g) => g.missingCount > 0)
  const lines = withNew
    .slice(0, 6)
    .map((g) => `· ${g.category}（${g.missingCount} 项）`)
  const more =
    withNew.length > 6 ? `\n…等共 ${withNew.length} 个大类` : ''
  return `将为您添加 ${plan.missingCount} 个指标，涵盖：\n${lines.join('\n')}${more}`
}
