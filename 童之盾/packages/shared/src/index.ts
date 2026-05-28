// ==================== 枚举 & 常量 ====================

/** 用户角色 */
export enum UserRole {
  PARENT = 'parent',
  CHILD = 'child',
}

/** 设备平台 */
export enum Platform {
  IOS = 'ios',
  ANDROID = 'android',
}

/** 应用限制类型 */
export enum RestrictionType {
  BLACKLIST = 'blacklist',   // 黑名单模式 — 禁止列表中的应用
  WHITELIST = 'whitelist',   // 白名单模式 — 只能使用列表中的应用
  TIME_RESTRICT = 'time_restrict', // 时间段限制
}

/** 告警类型 */
export enum AlertType {
  NEW_APP_INSTALLED = 'new_app_installed',
  RESTRICTED_APP_OPENED = 'restricted_app_opened',
  GEO_FENCE_VIOLATION = 'geo_fence_violation',
  DEVICE_OFFLINE = 'device_offline',
  UNINSTALL_ATTEMPT = 'uninstall_attempt',
  BATTERY_LOW = 'battery_low',
}

// ==================== 用户 & 设备 ====================

export interface IUser {
  _id: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  nickname: string;
  avatar?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IChildDevice {
  _id: string;
  childId: string;
  parentId: string;
  deviceName: string;
  platform: Platform;
  pushToken?: string;
  fcmToken?: string;
  lastOnlineAt: Date;
  batteryLevel?: number;
  location?: ILocation;
  isBackgroundServiceRunning: boolean;
  createdAt: Date;
}

// ==================== 应用监控 ====================

/** 孩子端实时上报的应用使用事件 */
export interface IAppUsageEvent {
  deviceId: string;
  packageName: string;       // Android: com.tencent.mm / iOS: com.tencent.xin
  appName: string;           // 微信
  eventType: 'opened' | 'closed' | 'foreground' | 'background';
  timestamp: Date;
  duration?: number;         // 使用时长(秒) — closed 时上报
  isRestricted: boolean;
}

/** 家长设置的应用规则 */
export interface IAppRule {
  _id: string;
  parentId: string;
  childId: string;
  packageName: string;
  restrictionType: RestrictionType;
  // 时间段限制
  allowedStartHour?: number;  // 0-23
  allowedEndHour?: number;
  allowedWeekdays?: number[];  // 0=周日
  // 每日时长限制(分钟)
  dailyLimitMinutes?: number;
  isEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// ==================== 地理位置 ====================

export interface ILocation {
  latitude: number;
  longitude: number;
  accuracy?: number;
  address?: string;
  timestamp: Date;
}

export interface IGeoFence {
  _id: string;
  parentId: string;
  childId: string;
  name: string;
  center: ILocation;
  radius: number; // 米
  isEnabled: boolean;
  createdAt: Date;
}

// ==================== 实时通信 ====================

/** WebSocket 消息类型 */
export enum WSMessageType {
  // 孩子端 → 服务器
  APP_USAGE_EVENT = 'app_usage_event',
  LOCATION_UPDATE = 'location_update',
  DEVICE_HEARTBEAT = 'device_heartbeat',
  CHILD_ACK = 'child_ack',

  // 服务器 → 孩子端
  APPLY_RULE = 'apply_rule',
  REMOVE_RULE = 'remove_rule',
  REQUEST_LOCATION = 'request_location',
  REMOTE_LOCK = 'remote_lock',
  REMOTE_UNLOCK = 'remote_unlock',

  // 服务器 → 家长端
  PUSH_APP_USAGE = 'push_app_usage',
  PUSH_LOCATION = 'push_location',
  PUSH_ALERT = 'push_alert',
  CHILD_ONLINE_STATUS = 'child_online_status',

  // 通用
  AUTH = 'auth',
  ERROR = 'error',
}

export interface IWSMessage<T = unknown> {
  type: WSMessageType;
  payload: T;
  deviceId?: string;
  timestamp: number;
  seq: number; // 消息序列号，用于去重和确认
}

// ==================== API 通用响应 ====================

export interface IApiResponse<T = unknown> {
  code: number;
  message: string;
  data?: T;
  timestamp: number;
}

export interface IPaginatedData<T> {
  list: T[];
  total: number;
  page: number;
  pageSize: number;
}
