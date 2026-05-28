import type {Task} from '@/db/types'

/** 指标名称去重提示（全局、不区分大小写） */
export const DUPLICATE_TASK_NAME_MESSAGE = '已有同名指标，请换一个名称'

/** 规范化指标名称，用于去重比较 */
export function normalizeTaskName(name: string): string {
  return name.trim().toLowerCase()
}

/** 用户自有指标的去重键（仅名称，不区分大小写） */
export function userTaskNameKey(name: string): string {
  return normalizeTaskName(name)
}

/** 是否与其它指标名称重复（跨大类、不区分大小写） */
export function isDuplicateTaskName(
  tasks: Pick<Task, 'id' | 'name'>[],
  name: string,
  excludeTaskId?: string,
): boolean {
  const key = userTaskNameKey(name)
  return tasks.some((t) => t.id !== excludeTaskId && userTaskNameKey(t.name) === key)
}
