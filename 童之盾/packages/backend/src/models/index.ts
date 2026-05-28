import mongoose, { Schema, Document } from 'mongoose';
import { UserRole, Platform } from '@tongzhidun/shared';

// ==================== 用户 ====================
export interface IUserDoc extends Document {
  phone: string;
  passwordHash: string;
  role: UserRole;
  nickname: string;
  avatar?: string;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUserDoc>(
  {
    phone: { type: String, required: true, unique: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: Object.values(UserRole), required: true },
    nickname: { type: String, required: true },
    avatar: { type: String },
  },
  { timestamps: true }
);

// ==================== 绑定关系（家长-孩子） ====================
export interface IBindingDoc extends Document {
  parentId: mongoose.Types.ObjectId;
  childId: mongoose.Types.ObjectId;
  childNickname: string;
  isActive: boolean;
  createdAt: Date;
}

const BindingSchema = new Schema<IBindingDoc>(
  {
    parentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    childId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    childNickname: { type: String, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
BindingSchema.index({ parentId: 1, childId: 1 }, { unique: true });

// ==================== 孩子设备 ====================
export interface IInstalledAppEntry {
  packageName: string;
  appName: string;
  category?: string;
}

export interface IChildDeviceDoc extends Document {
  childId: mongoose.Types.ObjectId;
  parentId: mongoose.Types.ObjectId;
  deviceName: string;
  platform: Platform;
  pushToken?: string;
  lastOnlineAt: Date;
  batteryLevel?: number;
  isBackgroundServiceRunning: boolean;
  installedApps?: IInstalledAppEntry[];
  createdAt: Date;
}

const ChildDeviceSchema = new Schema<IChildDeviceDoc>(
  {
    childId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    parentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    deviceName: { type: String, required: true },
    platform: { type: String, enum: Object.values(Platform), required: true },
    pushToken: { type: String },
    lastOnlineAt: { type: Date, default: Date.now },
    batteryLevel: { type: Number },
    isBackgroundServiceRunning: { type: Boolean, default: false },
    installedApps: [
      {
        packageName: { type: String, required: true },
        appName: { type: String, required: true },
        category: { type: String },
      },
    ],
  },
  { timestamps: { createdAt: true, updatedAt: true } }
);
ChildDeviceSchema.index({ parentId: 1, childId: 1 }, { unique: true });

// ==================== 应用规则 ====================
export interface IAppRuleDoc extends Document {
  parentId: mongoose.Types.ObjectId;
  childId: mongoose.Types.ObjectId;
  packageName: string;
  appName: string;
  restrictionType: string;
  allowedStartHour?: number;
  allowedEndHour?: number;
  allowedWeekdays?: number[];
  dailyLimitMinutes?: number;
  isEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AppRuleSchema = new Schema<IAppRuleDoc>(
  {
    parentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    childId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    packageName: { type: String, required: true },
    appName: { type: String, required: true },
    restrictionType: { type: String, required: true },
    allowedStartHour: { type: Number },
    allowedEndHour: { type: Number },
    allowedWeekdays: [{ type: Number }],
    dailyLimitMinutes: { type: Number },
    isEnabled: { type: Boolean, default: true },
  },
  { timestamps: true }
);
AppRuleSchema.index({ parentId: 1, childId: 1 });

// ==================== 应用使用记录 ====================
export interface IAppUsageRecordDoc extends Document {
  deviceId: string;
  childId: mongoose.Types.ObjectId;
  packageName: string;
  appName: string;
  startTime: Date;
  endTime?: Date;
  duration?: number;
  createdAt: Date;
}

const AppUsageRecordSchema = new Schema<IAppUsageRecordDoc>(
  {
    deviceId: { type: String, required: true, index: true },
    childId: { type: Schema.Types.ObjectId, required: true, index: true },
    packageName: { type: String, required: true },
    appName: { type: String, required: true },
    startTime: { type: Date, required: true },
    endTime: { type: Date },
    duration: { type: Number },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// ==================== 地理围栏 ====================
export interface IGeoFenceDoc extends Document {
  parentId: mongoose.Types.ObjectId;
  childId: mongoose.Types.ObjectId;
  name: string;
  center: { latitude: number; longitude: number };
  radius: number;
  isEnabled: boolean;
  createdAt: Date;
}

const GeoFenceSchema = new Schema<IGeoFenceDoc>(
  {
    parentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    childId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true },
    center: {
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true },
    },
    radius: { type: Number, required: true },
    isEnabled: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// ==================== 告警记录 ====================
export interface IAlertDoc extends Document {
  parentId: mongoose.Types.ObjectId;
  childId: mongoose.Types.ObjectId;
  deviceId: string;
  alertType: string;
  title: string;
  body: string;
  isRead: boolean;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const AlertSchema = new Schema<IAlertDoc>(
  {
    parentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    childId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    deviceId: { type: String, required: true },
    alertType: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    isRead: { type: Boolean, default: false },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// ==================== 导出 ====================
export const User = mongoose.model<IUserDoc>('User', UserSchema);
export const Binding = mongoose.model<IBindingDoc>('Binding', BindingSchema);
export const ChildDevice = mongoose.model<IChildDeviceDoc>('ChildDevice', ChildDeviceSchema);
export const AppRule = mongoose.model<IAppRuleDoc>('AppRule', AppRuleSchema);
export const AppUsageRecord = mongoose.model<IAppUsageRecordDoc>('AppUsageRecord', AppUsageRecordSchema);
export const GeoFence = mongoose.model<IGeoFenceDoc>('GeoFence', GeoFenceSchema);
export const Alert = mongoose.model<IAlertDoc>('Alert', AlertSchema);
