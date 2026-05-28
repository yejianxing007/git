import type {Task} from '@/db/types'

/** 程序预设维度大类（推荐库 / 引导按板块展示） */
export const PRESET_CATEGORIES = [
  '早晨习惯',
  '学习习惯',
  '收拾养成',
  '健康习惯',
  '品德行为',
  '负面行为',
  '特殊加分',
  '其他',
] as const

export const PRESET_CATEGORY_HINTS: Record<string, string> = {
  '早晨习惯': '记录起床、洗漱等晨间习惯',
  '学习习惯': '作业、阅读、写日记、朗诵背诵等',
  '收拾养成': '收拾个人物品、帮忙做家务等',
  '健康习惯': '饮食、睡眠、洗澡、喝水、运动等',
  '品德行为': '友爱、守纪、节约、助人、诚实等',
  '负面行为': '丢三落四、发脾气、顶嘴、拖延、游戏超时、不讲卫生等扣分项',
  '特殊加分': '表扬、特殊成就等额外加分',
  '其他': '未归入以上板块的习惯',
}

/** 列表展示顺序：预设优先，其余按用户已有大类追加 */
export const CATEGORY_DISPLAY_ORDER = [...PRESET_CATEGORIES]

export function getUserCategoryNames(tasks: Task[]): string[] {
  const fromTasks = [...new Set(tasks.map((t) => t.category).filter(Boolean))]
  const ordered = CATEGORY_DISPLAY_ORDER.filter((c) => fromTasks.includes(c))
  const custom = fromTasks.filter((c) => !(CATEGORY_DISPLAY_ORDER as readonly string[]).includes(c))
  return [...ordered, ...custom.sort()]
}

export function buildAllCategoryOptions(tasks: Task[], extraCustom: string[] = []): string[] {
  const set = new Set<string>([...PRESET_CATEGORIES, ...getUserCategoryNames(tasks), ...extraCustom])
  const ordered = CATEGORY_DISPLAY_ORDER.filter((c) => set.has(c))
  const rest = [...set].filter((c) => !(CATEGORY_DISPLAY_ORDER as readonly string[]).includes(c)).sort()
  return [...ordered, ...rest]
}

export function isPresetCategory(category: string): boolean {
  return (PRESET_CATEGORIES as readonly string[]).includes(category)
}
