import type {Task} from '@/db/types'
import {CATEGORY_DISPLAY_ORDER} from '@/utils/categories'

/** @deprecated 使用 CATEGORY_DISPLAY_ORDER */
export const CATEGORY_ORDER = [...CATEGORY_DISPLAY_ORDER]

// 按维度大类分组指标
export function groupTasks(tasks: Task[]) {
  const groups: Record<string, Task[]> = {}
  for (const task of tasks) {
    if (!groups[task.category]) groups[task.category] = []
    groups[task.category].push(task)
  }
  const allCategories = [
    ...CATEGORY_DISPLAY_ORDER.filter((c) => groups[c]),
    ...Object.keys(groups).filter((c) => !(CATEGORY_DISPLAY_ORDER as readonly string[]).includes(c)),
  ]
  return allCategories.map((c) => ({category: c, tasks: groups[c]}))
}

// 任务图标映射
const TASK_ICON_MAP: Record<string, string> = {
  '几点起床出门': 'i-mdi-door-open',
  '早上自行起床': 'i-mdi-alarm-check',
  '收拾书包': 'i-mdi-bag-personal',
  '饮食健康，没有吃零食': 'i-mdi-food-apple-outline',
  '准时洗澡': 'i-mdi-shower',
  '运动锻炼': 'i-mdi-run',
  '运动时长': 'i-mdi-run',
  '喝水情况': 'i-mdi-cup-water',
  '坚持朗诵背诵': 'i-mdi-book-open-variant',
  '完成朗诵背诵': 'i-mdi-book-open-variant',
  '读课外书': 'i-mdi-book-open-page-variant',
  '坚持写日记': 'i-mdi-pencil-box-outline',
  '每天要写日记': 'i-mdi-pencil-box-outline',
  '帮忙做家务': 'i-mdi-broom',
  '协助大人做家务': 'i-mdi-broom',
  '收拾个人物品': 'i-mdi-home-outline',
  '整理房间': 'i-mdi-home-outline',
  '整理习惯：家务和书桌': 'i-mdi-table-chair',
  '相亲相爱': 'i-mdi-heart',
  '不吵闹': 'i-mdi-emoticon-happy-outline',
  '不浪费食物': 'i-mdi-food-apple-outline',
  '做事丢三落四': 'i-mdi-briefcase-remove-outline',
  '乱发脾气': 'i-mdi-emoticon-angry-outline',
  '顶嘴不尊重长辈': 'i-mdi-account-alert',
  '拖延写作业': 'i-mdi-clock-alert-outline',
  '玩游戏超时': 'i-mdi-gamepad-variant-outline',
  '不讲卫生': 'i-mdi-hand-wash-outline',
  '按时睡觉': 'i-mdi-sleep',
}

export function getTaskIcon(name: string): string {
  return TASK_ICON_MAP[name] || 'i-mdi-checkbox-marked-circle-outline'
}

// 计分规则描述
export function getScoreDescription(task: Task): string {
  if (task.description) return task.description
  const rule = task.scoring_rule
  if (rule.type === 'boolean') return `完成得 +${rule.true_score} 分`
  if (rule.type === 'numeric') {
    return `每${rule.per_unit}${rule.unit}得${rule.score_per_unit}分，上限${rule.max_score}分`
  }
  if (rule.type === 'time') return '越早完成，得分越高'
  if (rule.type === 'countable') {
    const isNeg = rule.score_per_count < 0
    return isNeg ? `每次 ${rule.score_per_count} 分` : `每次 +${rule.score_per_count} 分`
  }
  return ''
}

/** 卡片副标题后的分值展示，如「+2分」 */
export function getTaskPointsLabel(task: Task): string {
  const rule = task.scoring_rule
  if (rule.type === 'boolean') {
    const s = rule.true_score
    return task.is_negative ? `${s}分` : `+${s}分`
  }
  if (rule.type === 'numeric') {
    return `最多+${rule.max_score}分`
  }
  if (rule.type === 'countable') {
    const n = rule.score_per_count
    return n < 0 ? `${n}分/次` : `+${n}分/次`
  }
  if (rule.type === 'time') {
    const max = Math.max(...rule.tiers.map((t) => t.score))
    return `最多+${max}分`
  }
  return ''
}
