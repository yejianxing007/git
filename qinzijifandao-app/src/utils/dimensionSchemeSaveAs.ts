import Taro from '@tarojs/taro'
import {getTasksForUser, isTaskEnabledForCheckin} from '@/db/api'
import type {Child, Task} from '@/db/types'

/** 微信 showActionSheet 最多 6 项；超过则用自定义弹层 */
export const SAVE_AS_ACTION_SHEET_MAX = 6

function schemeTasksFingerprint(tasks: Task[]): string {
  return tasks
    .map(
      (t) =>
        `${t.name}\0${t.category}\0${t.type}\0${t.is_negative ? 1 : 0}\0${JSON.stringify(t.scoring_rule)}`,
    )
    .sort()
    .join('\n')
}

export type SaveAsChildPickOption = {
  childId: string
  name: string
  taskCount: number
  avatarColor: string
}

export type SaveAsChildSelectionResult =
  | {type: 'ready'; childId: string | null; childName: string; taskCount: number}
  | {type: 'pick'; options: SaveAsChildPickOption[]; useCustomPicker: boolean}
  | {type: 'abort'}

async function loadChildProfiles(userId: string, children: Child[]) {
  return Promise.all(
    children.map(async (child) => {
      const tasks = (await getTasksForUser(userId, child.id)).filter(isTaskEnabledForCheckin)
      return {
        child,
        tasks,
        fp: schemeTasksFingerprint(tasks),
      }
    }),
  )
}

/**
 * 进入「当前方案另存为」前：确定要保存哪个孩子的维度。
 * 多个孩子时一律先让用户选择（不再等到点「保存」且维度不一致才选）。
 */
export async function prepareSaveAsChildSelection(opts: {
  userId: string
  children: Child[]
  fixedChildId?: string
}): Promise<SaveAsChildSelectionResult> {
  const {userId, children, fixedChildId} = opts

  if (fixedChildId) {
    const child = children.find((c) => c.id === fixedChildId)
    const tasks = (await getTasksForUser(userId, fixedChildId)).filter(isTaskEnabledForCheckin)
    if (!tasks.length) {
      Taro.showToast({title: '该孩子暂无打卡维度可保存', icon: 'none'})
      return {type: 'abort'}
    }
    return {
      type: 'ready',
      childId: fixedChildId,
      childName: child?.name || '当前孩子',
      taskCount: tasks.length,
    }
  }

  if (children.length === 0) {
    const tasks = (await getTasksForUser(userId, '')).filter(isTaskEnabledForCheckin)
    if (!tasks.length) {
      Taro.showToast({title: '暂无打卡维度可保存', icon: 'none'})
      return {type: 'abort'}
    }
    return {type: 'ready', childId: null, childName: '全局共用', taskCount: tasks.length}
  }

  if (children.length === 1) {
    const child = children[0]
    const tasks = (await getTasksForUser(userId, child.id)).filter(isTaskEnabledForCheckin)
    if (!tasks.length) {
      Taro.showToast({title: '暂无打卡维度可保存', icon: 'none'})
      return {type: 'abort'}
    }
    return {type: 'ready', childId: child.id, childName: child.name, taskCount: tasks.length}
  }

  const profiles = await loadChildProfiles(userId, children)
  const options: SaveAsChildPickOption[] = profiles.map((p) => ({
    childId: p.child.id,
    name: p.child.name,
    taskCount: p.tasks.length,
    avatarColor: p.child.avatar_color || '#FF8C42',
  }))

  if (options.every((o) => o.taskCount <= 0)) {
    Taro.showToast({title: '暂无打卡维度可保存', icon: 'none'})
    return {type: 'abort'}
  }

  return {
    type: 'pick',
    options,
    useCustomPicker: options.length > SAVE_AS_ACTION_SHEET_MAX,
  }
}

/** ActionSheet 选择（≤6 个孩子） */
export function pickSaveAsChildViaActionSheet(
  options: SaveAsChildPickOption[],
): Promise<SaveAsChildPickOption | undefined> {
  return new Promise((resolve) => {
    Taro.showActionSheet({
      itemList: options.map((o) => `${o.name}（${o.taskCount} 项）`),
      success: (res) => {
        const picked = options[res.tapIndex]
        if (!picked?.taskCount) {
          Taro.showToast({title: '该孩子暂无打卡维度', icon: 'none'})
          resolve(undefined)
          return
        }
        resolve(picked)
      },
      fail: () => resolve(undefined),
    })
  })
}
