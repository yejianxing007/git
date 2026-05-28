import { Router, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { requireRole } from '../middleware/role';
import { Binding, ChildDevice, AppUsageRecord } from '../models';
import { IApiResponse, Platform, UserRole } from '@tongzhidun/shared';
import { signToken } from '../utils/token';
import { wsManager } from '../websocket';

export const childDevicesRouter = Router();
childDevicesRouter.use(authMiddleware);

const installedAppSchema = z.object({
  packageName: z.string().min(1),
  appName: z.string().min(1),
  category: z.string().optional(),
});

const registerSchema = z.object({
  deviceName: z.string().min(1).max(64),
  platform: z.nativeEnum(Platform),
  installedApps: z.array(installedAppSchema).optional(),
});

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

async function getTodayUsageMinutes(childId: string): Promise<number> {
  const records = await AppUsageRecord.find({
    childId,
    startTime: { $gte: startOfToday() },
    duration: { $exists: true, $gt: 0 },
  });
  const totalSeconds = records.reduce((sum, r) => sum + (r.duration ?? 0), 0);
  return Math.round(totalSeconds / 60);
}

function formatDevice(
  device: InstanceType<typeof ChildDevice>,
  bindingNickname?: string,
  isOnline?: boolean,
  todayUsageMinutes?: number,
) {
  const childId = device.childId.toString();
  return {
    _id: device._id.toString(),
    childId,
    parentId: device.parentId.toString(),
    deviceName: device.deviceName || bindingNickname || '孩子设备',
    platform: device.platform,
    pushToken: device.pushToken,
    lastOnlineAt: device.lastOnlineAt,
    batteryLevel: device.batteryLevel,
    isBackgroundServiceRunning: device.isBackgroundServiceRunning,
    installedApps: device.installedApps ?? [],
    isOnline: isOnline ?? wsManager.isChildOnline(childId),
    todayUsageMinutes: todayUsageMinutes ?? 0,
    createdAt: device.createdAt,
  };
}

// POST /api/child-devices/register — 孩子端注册/更新本机设备
childDevicesRouter.post(
  '/register',
  requireRole(UserRole.CHILD),
  async (req: AuthRequest, res: Response) => {
    try {
      const body = registerSchema.parse(req.body);
      const binding = await Binding.findOne({
        childId: req.userId,
        isActive: true,
      });

      if (!binding) {
        return res.status(400).json({
          code: 400,
          message: '请先在家长端绑定您的手机号，再注册设备',
          timestamp: Date.now(),
        } as IApiResponse);
      }

      let device = await ChildDevice.findOne({
        childId: req.userId,
        parentId: binding.parentId,
      });

      if (device) {
        device.deviceName = body.deviceName;
        device.platform = body.platform;
        if (body.installedApps?.length) {
          device.installedApps = body.installedApps;
        }
        device.lastOnlineAt = new Date();
        await device.save();
      } else {
        device = await ChildDevice.create({
          childId: req.userId,
          parentId: binding.parentId,
          deviceName: body.deviceName,
          platform: body.platform,
          installedApps: body.installedApps ?? [],
          lastOnlineAt: new Date(),
        });
      }

      const token = signToken({
        userId: req.userId!,
        role: UserRole.CHILD,
        deviceId: device._id.toString(),
      });

      return res.json({
        code: 0,
        message: '设备已注册',
        data: {
          device: formatDevice(device, binding.childNickname),
          token,
        },
        timestamp: Date.now(),
      } as IApiResponse);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({
          code: 400,
          message: '参数校验失败',
          data: err.errors,
          timestamp: Date.now(),
        } as IApiResponse);
      }
      return res.status(500).json({
        code: 500,
        message: '服务器错误',
        timestamp: Date.now(),
      } as IApiResponse);
    }
  },
);

// GET /api/child-devices — 家长端设备列表
childDevicesRouter.get(
  '/',
  requireRole(UserRole.PARENT),
  async (req: AuthRequest, res: Response) => {
    const bindings = await Binding.find({
      parentId: req.userId,
      isActive: true,
    });

    const devices = await ChildDevice.find({ parentId: req.userId });
    const bindingByChild = new Map(
      bindings.map((b) => [b.childId.toString(), b]),
    );

    const result = await Promise.all(
      bindings.map(async (binding) => {
        const childId = binding.childId.toString();
        const device = devices.find((d) => d.childId.toString() === childId);
        const todayUsageMinutes = await getTodayUsageMinutes(childId);

        if (device) {
          return formatDevice(
            device,
            binding.childNickname,
            wsManager.isChildOnline(childId),
            todayUsageMinutes,
          );
        }

        return {
          _id: childId,
          childId,
          parentId: req.userId!,
          deviceName: binding.childNickname,
          platform: Platform.ANDROID,
          lastOnlineAt: new Date(0),
          isBackgroundServiceRunning: false,
          installedApps: [],
          isOnline: wsManager.isChildOnline(childId),
          todayUsageMinutes,
          createdAt: binding.createdAt,
        };
      }),
    );

    return res.json({
      code: 0,
      message: 'ok',
      data: result,
      timestamp: Date.now(),
    } as IApiResponse);
  },
);

// GET /api/child-devices/:childId/apps — 家长端获取孩子应用列表
childDevicesRouter.get(
  '/:childId/apps',
  requireRole(UserRole.PARENT),
  async (req: AuthRequest, res: Response) => {
    const { childId } = req.params;
    const binding = await Binding.findOne({
      parentId: req.userId,
      childId,
      isActive: true,
    });
    if (!binding) {
      return res.status(404).json({
        code: 404,
        message: '未绑定该孩子',
        timestamp: Date.now(),
      } as IApiResponse);
    }

    const device = await ChildDevice.findOne({
      parentId: req.userId,
      childId,
    });

    if (device?.installedApps?.length) {
      return res.json({
        code: 0,
        message: 'ok',
        data: device.installedApps,
        timestamp: Date.now(),
      } as IApiResponse);
    }

    const fromUsage = await AppUsageRecord.aggregate([
      { $match: { childId: new mongoose.Types.ObjectId(childId) } },
      {
        $group: {
          _id: '$packageName',
          appName: { $last: '$appName' },
        },
      },
      { $limit: 100 },
    ]);

    const apps = fromUsage.map((r) => ({
      packageName: r._id as string,
      appName: (r.appName as string) || r._id,
    }));

    return res.json({
      code: 0,
      message: 'ok',
      data: apps,
      timestamp: Date.now(),
    } as IApiResponse);
  },
);

// GET /api/child-devices/:deviceId — 家长端设备详情
childDevicesRouter.get(
  '/:deviceId',
  requireRole(UserRole.PARENT),
  async (req: AuthRequest, res: Response) => {
    const { deviceId } = req.params;
    if (deviceId === 'register') {
      return res.status(404).json({
        code: 404,
        message: '未找到设备',
        timestamp: Date.now(),
      } as IApiResponse);
    }

    let device = await ChildDevice.findOne({
      _id: deviceId,
      parentId: req.userId,
    });

    if (!device && mongoose.Types.ObjectId.isValid(deviceId)) {
      device = await ChildDevice.findOne({
        childId: deviceId,
        parentId: req.userId,
      });
    }

    if (!device) {
      const binding = await Binding.findOne({
        parentId: req.userId,
        childId: deviceId,
        isActive: true,
      });
      if (!binding) {
        return res.status(404).json({
          code: 404,
          message: '未找到设备',
          timestamp: Date.now(),
        } as IApiResponse);
      }
      const childId = binding.childId.toString();
      const todayUsageMinutes = await getTodayUsageMinutes(childId);
      return res.json({
        code: 0,
        message: 'ok',
        data: {
          _id: childId,
          childId,
          parentId: req.userId!,
          deviceName: binding.childNickname,
          platform: Platform.ANDROID,
          lastOnlineAt: new Date(0),
          isBackgroundServiceRunning: false,
          installedApps: [],
          isOnline: wsManager.isChildOnline(childId),
          todayUsageMinutes,
          createdAt: binding.createdAt,
        },
        timestamp: Date.now(),
      } as IApiResponse);
    }

    const childId = device.childId.toString();
    const binding = await Binding.findOne({ childId: device.childId, isActive: true });
    const todayUsageMinutes = await getTodayUsageMinutes(childId);

    return res.json({
      code: 0,
      message: 'ok',
      data: formatDevice(
        device,
        binding?.childNickname,
        wsManager.isChildOnline(childId),
        todayUsageMinutes,
      ),
      timestamp: Date.now(),
    } as IApiResponse);
  },
);
