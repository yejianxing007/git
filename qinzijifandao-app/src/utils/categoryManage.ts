import Taro from '@tarojs/taro'
import {updateTask, deleteTask} from '@/db/api'
import type {Task} from '@/db/types'
const MAX_CATEGORY_LENGTH = 10

/** 修改大类名称：将该分类下所有指标的 category 批量更新 */
export async function renameTaskCategory(
  tasks: Task[],
  oldCategory: string,
  newCategory: string,
): Promise<{ok: boolean; message?: string; count?: number}> {
  const trimmed = newCategory.trim()
  if (!trimmed) return {ok: false, message: '大类名称不能为空'}
  if (trimmed.length > MAX_CATEGORY_LENGTH) {
    return {ok: false, message: `大类名称不能超过 ${MAX_CATEGORY_LENGTH} 个字`}
  }
  if (trimmed === oldCategory) return {ok: true, count: 0}

  const inCategory = tasks.filter((t) => t.category === oldCategory)
  if (!inCategory.length) return {ok: false, message: '该分类下没有指标'}

  let okCount = 0
  for (const task of inCategory) {
    const res = await updateTask(task.id, {category: trimmed})
    if (res.ok) okCount++
    else return {ok: false, message: res.message || '修改失败'}
  }
  return {ok: true, count: okCount}
}

/** 删除大类：删除该分类下全部指标 */
export async function deleteTaskCategory(
  tasks: Task[],
  category: string,
): Promise<{ok: boolean; message?: string; deleted?: number}> {
  const inCategory = tasks.filter((t) => t.category === category)
  if (!inCategory.length) return {ok: false, message: '该分类下没有指标'}

  for (const task of inCategory) {
    const res = await deleteTask(task.id)
    if (!res.ok) return {ok: false, message: res.message || '删除失败'}
  }
  return {ok: true, deleted: inCategory.length}
}

export function promptRenameCategory(
  category: string,
  allTasks: Task[],
  onSuccess: () => void,
  onError?: (message: string) => void,
): void {
  Taro.showModal({
    title: '修改大类名称',
    content: `当前：${category}`,
    editable: true,
    placeholderText: category,
    confirmText: '保存',
    success: async (res) => {
      if (!res.confirm) return
      const next = (res.content ?? '').trim()
      const result = await renameTaskCategory(allTasks, category, next)
      if (!result.ok) {
        onError?.(result.message || '修改失败')
        return
      }
      Taro.showToast({
        title: result.count ? '大类已更新' : '未变更',
        icon: 'success',
      })
      onSuccess()
    },
  })
}

export function promptDeleteCategory(
  category: string,
  tasks: Task[],
  onSuccess: () => void,
  onError?: (message: string) => void,
): void {
  const count = tasks.filter((t) => t.category === category).length
  Taro.showModal({
    title: '删除整个大类',
    content: `将删除「${category}」下的全部 ${count} 个指标，且不可恢复。确定继续？`,
    confirmText: '删除',
    confirmColor: '#FF3B30',
    success: async (res) => {
      if (!res.confirm) return
      const result = await deleteTaskCategory(tasks, category)
      if (!result.ok) {
        onError?.(result.message || '删除失败')
        return
      }
      Taro.showToast({title: `已删除 ${result.deleted} 项`, icon: 'success'})
      onSuccess()
    },
  })
}
