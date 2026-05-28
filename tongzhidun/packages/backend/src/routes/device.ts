import { Router, Response } from 'express';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { ChildDevice, AppUsageRecord } from '../models';
import { IApiResponse } from '@tongzhidun/shared';

export const deviceRouter = Router();
deviceRouter.use(authMiddleware);

// GET /api/device/:childId/status — 获取孩子设备状态
deviceRouter.get('/:childId/status', async (req: AuthRequest, res: Response) => {
  const device = await ChildDevice.findOne({
    childId: req.params.childId,
    parentId: req.userId,
  }).sort({ createdAt: -1 });

  return res.json({
    code: 0,
    message: 'ok',
    data: device,
    timestamp: Date.now(),
  } as IApiResponse);
});

// GET /api/device/:childId/usage — 获取应用使用记录
deviceRouter.get('/:childId/usage', async (req: AuthRequest, res: Response) => {
  const { startDate, endDate } = req.query;
  const query: any = { childId: req.params.childId };

  if (startDate || endDate) {
    query.startTime = {};
    if (startDate) query.startTime.$gte = new Date(startDate as string);
    if (endDate) query.startTime.$lte = new Date(endDate as string);
  }

  const records = await AppUsageRecord.find(query)
    .sort({ startTime: -1 })
    .limit(200);

  return res.json({
    code: 0,
    message: 'ok',
    data: records,
    timestamp: Date.now(),
  } as IApiResponse);
});
