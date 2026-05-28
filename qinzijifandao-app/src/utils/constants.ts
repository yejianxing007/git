// 主题颜色
export const PRIMARY_COLOR = '#FF8C42'
export const DESTRUCTIVE_COLOR = '#FF3B30'
export const SECONDARY_COLOR = '#34C759'
export const WECHAT_GREEN = '#07C160'
export const SPECIAL_COLOR = '#F59E0B' // 特殊加分 amber

// 孩子头像颜色选项
export const AVATAR_COLORS = [
  '#FF7A00', '#FF3B30', '#FF9500', '#FFCC00',
  '#34C759', '#00C7BE', '#007AFF', '#5856D6',
  '#AF52DE', '#FF2D55', '#A2845E', '#636366',
]

// 存储 bucket 名称
export const AVATAR_BUCKET = 'app-bhb28fhqaght_avatars_images'

// 本地存储 key
export const STORAGE_KEYS = {
  DEVICE_ID: 'app_device_id',
  WECHAT_USER_ID: 'app_wechat_user_id',
  CURRENT_CHILD_ID: 'currentChildId',
} as const

// 每页日历最多展示的孩子数量
export const MAX_CHILDREN_PER_DAY = 3
