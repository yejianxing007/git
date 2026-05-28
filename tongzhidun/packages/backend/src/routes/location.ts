import { Router, Response } from 'express';
import { z } from 'zod';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { GeoFence } from '../models';
import { regeo } from '../services/amapGeocode';
import { IApiResponse } from '@tongzhidun/shared';

export const locationRouter = Router();
locationRouter.use(authMiddleware);

const regeoQuerySchema = z.object({
  lng: z.coerce.number().min(-180).max(180),
  lat: z.coerce.number().min(-90).max(90),
});

// GET /api/location/regeo?lng=116.39&lat=39.9 — 逆地理编码（服务端代理高德 Web API）
locationRouter.get('/regeo', async (req: AuthRequest, res: Response) => {
  const parsed = regeoQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      code: 400,
      message: '参数无效: 需要 lng、lat',
      timestamp: Date.now(),
    } as IApiResponse);
  }

  try {
    const address = await regeo(parsed.data.lng, parsed.data.lat);
    return res.json({
      code: 0,
      message: 'ok',
      data: address,
      timestamp: Date.now(),
    } as IApiResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : '逆地理编码失败';
    return res.status(502).json({
      code: 502,
      message,
      timestamp: Date.now(),
    } as IApiResponse);
  }
});

// GET /api/location/geofence?childId=xxx
locationRouter.get('/geofence', async (req: AuthRequest, res: Response) => {
  const fences = await GeoFence.find({
    parentId: req.userId,
    childId: req.query.childId,
    isEnabled: true,
  });
  return res.json({ code: 0, message: 'ok', data: fences, timestamp: Date.now() } as IApiResponse);
});

// POST /api/location/geofence — 创建地理围栏
locationRouter.post('/geofence', async (req: AuthRequest, res: Response) => {
  const { childId, name, center, radius } = req.body;
  const fence = await GeoFence.create({
    parentId: req.userId,
    childId,
    name,
    center,
    radius,
  });
  return res.json({ code: 0, message: '围栏已创建', data: fence, timestamp: Date.now() } as IApiResponse);
});

// DELETE /api/location/geofence/:fenceId
locationRouter.delete('/geofence/:fenceId', async (req: AuthRequest, res: Response) => {
  await GeoFence.updateOne(
    { _id: req.params.fenceId, parentId: req.userId },
    { isEnabled: false }
  );
  return res.json({ code: 0, message: '围栏已删除', timestamp: Date.now() } as IApiResponse);
});
