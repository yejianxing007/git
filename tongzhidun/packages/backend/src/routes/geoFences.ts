import { Router, Response } from 'express';
import { z } from 'zod';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { GeoFence } from '../models';
import { IApiResponse } from '@tongzhidun/shared';

export const geoFencesRouter = Router();
geoFencesRouter.use(authMiddleware);

const fenceBodySchema = z.object({
  childId: z.string(),
  name: z.string().min(1).max(40),
  center: z.object({
    latitude: z.number(),
    longitude: z.number(),
    address: z.string().optional(),
  }),
  radius: z.number().min(50).max(50_000),
});

const fenceUpdateSchema = fenceBodySchema.partial();

// GET /api/geo-fences?childId=xxx
geoFencesRouter.get('/', async (req: AuthRequest, res: Response) => {
  const fences = await GeoFence.find({
    parentId: req.userId,
    ...(req.query.childId ? { childId: req.query.childId } : {}),
    isEnabled: true,
  });
  return res.json({ code: 0, message: 'ok', data: fences, timestamp: Date.now() } as IApiResponse);
});

// POST /api/geo-fences
geoFencesRouter.post('/', async (req: AuthRequest, res: Response) => {
  try {
    const body = fenceBodySchema.parse(req.body);
    const fence = await GeoFence.create({
      parentId: req.userId,
      ...body,
    });
    return res.json({
      code: 0,
      message: '围栏已创建',
      data: fence,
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
    throw err;
  }
});

// PUT /api/geo-fences/:fenceId
geoFencesRouter.put('/:fenceId', async (req: AuthRequest, res: Response) => {
  try {
    const updates = fenceUpdateSchema.parse(req.body);
    const fence = await GeoFence.findOneAndUpdate(
      { _id: req.params.fenceId, parentId: req.userId, isEnabled: true },
      updates,
      { new: true },
    );
    if (!fence) {
      return res.status(404).json({
        code: 404,
        message: '围栏不存在',
        timestamp: Date.now(),
      } as IApiResponse);
    }
    return res.json({
      code: 0,
      message: '围栏已更新',
      data: fence,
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
    throw err;
  }
});

// DELETE /api/geo-fences/:fenceId
geoFencesRouter.delete('/:fenceId', async (req: AuthRequest, res: Response) => {
  await GeoFence.updateOne(
    { _id: req.params.fenceId, parentId: req.userId },
    { isEnabled: false },
  );
  return res.json({ code: 0, message: '围栏已删除', timestamp: Date.now() } as IApiResponse);
});
