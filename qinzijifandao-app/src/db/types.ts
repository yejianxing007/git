// 数据库类型定义

export type UserRole = 'user' | 'admin'

/** 游戏时间兑换规则展示文案（纯文本，不参与兑换逻辑） */
export interface GameTimeExchangeSettings {
  rule_text: string
}

export interface Profile {
  id: string
  username: string | null
  role: UserRole
  openid: string | null
  tasks_initialized: boolean
  /** 注册用户专属 6 位邀请码，供其他家长加入查看孩子打卡 */
  user_invite_code?: string | null
  invited_by_user_id?: string | null
  game_time_exchange_settings?: GameTimeExchangeSettings | null
  created_at: string
  updated_at: string
}

export interface Child {
  id: string
  user_id: string
  name: string
  avatar_color: string
  avatar_url: string | null
  total_points: number
  created_at: string
  guardian_user_ids: string[]
  share_code: string
}

/** 孩子间积分互送流水 */
export interface PointTransfer {
  id: string
  user_id: string
  from_child_id: string
  to_child_id: string
  amount: number
  from_balance_before: number
  from_balance_after: number
  to_balance_before: number
  to_balance_after: number
  operator_user_id: string
  created_at: string
}

// 任务类型
export type TaskType = 'boolean' | 'numeric' | 'time' | 'countable'

// 计分规则
export interface BooleanScoringRule {
  type: 'boolean'
  true_score: number
}

export interface NumericScoringRule {
  type: 'numeric'
  unit: string
  per_unit: number
  score_per_unit: number
  max_score: number
}

export interface TimeTier {
  before?: string // HH:MM 格式
  default?: number
  score: number
}

export interface TimeScoringRule {
  type: 'time'
  tiers: TimeTier[]
}

export interface CountableScoringRule {
  type: 'countable'
  score_per_count: number
  max_score?: number | null
}

export type ScoringRule = BooleanScoringRule | NumericScoringRule | TimeScoringRule | CountableScoringRule

export interface Task {
  id: string
  user_id: string | null
  child_id: string | null
  name: string
  type: TaskType
  category: string
  is_negative: boolean
  scoring_rule: ScoringRule
  default_scoring_rule: ScoringRule | null
  enabled: boolean
  sort_order: number
  is_preset: boolean
  description?: string | null
  created_at: string
}

/** 维度方案中的单条指标快照 */
export interface DimensionSchemeItem {
  name: string
  type: TaskType
  category: string
  is_negative: boolean
  scoring_rule: ScoringRule
  default_scoring_rule?: ScoringRule
  description?: string | null
  enabled: boolean
  sort_order: number
}

/** 用户保存的打卡维度整体方案（可分享、可被他人套用） */
export interface DimensionScheme {
  id: string
  owner_user_id: string
  owner_username: string | null
  title: string
  description: string | null
  share_code: string
  task_count: number
  category_count: number
  apply_count: number
  created_at: string
  is_mine?: boolean
  /** 从他人分享复制而来时，记录对方方案码 */
  source_share_code?: string | null
  source_owner_user_id?: string | null
  items?: DimensionSchemeItem[]
}

export interface DailyRecord {
  id: string
  child_id: string
  record_date: string
  total_score: number
  created_at: string
  updated_at: string
}

// 任务打卡原始值
export interface TaskRawValue {
  time?: string        // 时间型: HH:MM
  count?: number       // 数值型或计次型
  checked?: boolean    // 布尔型
}

export interface TaskRecord {
  id: string
  daily_record_id: string
  task_id: string
  raw_value: TaskRawValue
  score: number
  scoring_rule_snapshot: ScoringRule | null
  /** 打卡当日指标名称（改维度后仍可还原显示） */
  task_name_snapshot?: string | null
  task_category_snapshot?: string | null
  created_at: string
  updated_at: string
}

export type AchievementConditionType = 'streak_days' | 'weekly_score' | 'total_points'

export interface Achievement {
  id: string
  name: string
  description: string
  icon: string
  condition_type: AchievementConditionType
  condition_value: number
  color: string
}

export interface ChildAchievement {
  id: string
  child_id: string
  achievement_id: string
  unlocked_at: string
  achievement?: Achievement
}

export interface Reward {
  id: string
  user_id: string
  child_id: string | null
  name: string
  description: string | null
  points_cost: number
  enabled: boolean
  created_at: string
}

export interface RewardExchange {
  id: string
  child_id: string
  reward_id: string
  points_spent: number
  exchanged_at: string
  reward?: Reward
}

// 游戏时间兑换记录
export interface GameTimeExchange {
  id: string
  child_id: string
  minutes: number
  points_spent: number
  points_after: number
  exchange_date: string
  created_at: string
  timer_started_at: string | null  // 计时开始时间
  timer_ended_at: string | null    // 计时结束时间（null = 仍在计时 / 未开始）
}

// 行为报告配置
export interface ReportConfig {
  id: string
  user_id: string | null
  child_ids: string[]
  period: 'weekly' | 'monthly'
  enabled: boolean
  last_generated_at: string | null
  created_at: string
  updated_at: string
}

// 报告汇总统计
export interface ReportSummary {
  total_score: number
  checkin_days: number
  game_minutes: number
}

// 各维度得分
export interface CategoryScore {
  category: string
  total_score: number
  task_count: number
}

// 每日得分
export interface DailyScore {
  date: string
  score: number
}

// 亮点与待改进
export interface ReportHighlights {
  best_task: string | null
  best_score: number
  worst_task: string | null
  worst_score: number
  special_records: {task_name: string; date: string; score: number}[]
}

// 行为报告
export interface Report {
  id: string
  user_id: string | null
  child_id: string
  period_start: string
  period_end: string
  generated_at: string
  report_type: 'manual' | 'weekly' | 'monthly'
  summary: ReportSummary
  category_scores: CategoryScore[]
  daily_scores: DailyScore[]
  highlights: ReportHighlights
  created_at: string
}

// 前端使用的组合类型
export interface DailyRecordWithDetails extends DailyRecord {
  task_records: TaskRecord[]
}

export interface TaskWithRecord extends Task {
  record?: TaskRecord
  current_score: number
}
