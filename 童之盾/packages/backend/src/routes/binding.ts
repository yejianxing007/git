import { Router, Response } from 'express';
import { z } from 'zod';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { Binding, User } from '../models';
import { IApiResponse, UserRole } from '@tongzhidun/shared';

export const bindingRouter = Router();
bindingRouter.use(authMiddleware);

// GET /api/bindings — 获取家长绑定的所有孩子
bindingRouter.get('/', async (req: AuthRequest, res: Response) => {
  const bindings = await Binding.find({
    parentId: req.userId,
    isActive: true,
  }).populate('childId', 'phone nickname avatar');

  return res.json({
    code: 0,
    message: 'ok',
    data: bindings,
    timestamp: Date.now(),
  } as IApiResponse);
});

// POST /api/bindings — 绑定孩子（通过手机号）
const bindSchema = z.object({
  childPhone: z.string().min(11).max(11),
  childNickname: z.string().min(1).max(20),
});

bindingRouter.post('/', async (req: AuthRequest, res: Response) => {
  const body = bindSchema.parse(req.body);
  const child = await User.findOne({ phone: body.childPhone, role: UserRole.CHILD });
  if (!child) {
    return res.status(404).json({
      code: 404,
      message: '未找到该手机号对应的孩子账号',
      timestamp: Date.now(),
    } as IApiResponse);
  }

  const exists = await Binding.findOne({
    parentId: req.userId,
    childId: child._id,
    isActive: true,
  });
  if (exists) {
    return res.status(409).json({
      code: 409,
      message: '已绑定该孩子',
      timestamp: Date.now(),
    } as IApiResponse);
  }

  const binding = await Binding.create({
    parentId: req.userId,
    childId: child._id,
    childNickname: body.childNickname,
  });

  return res.json({
    code: 0,
    message: '绑定成功',
    data: binding,
    timestamp: Date.now(),
  } as IApiResponse);
});

// DELETE /api/bindings/:childId — 解除绑定
bindingRouter.delete('/:childId', async (req: AuthRequest, res: Response) => {
  await Binding.updateOne(
    { parentId: req.userId, childId: req.params.childId },
    { isActive: false }
  );
  return res.json({ code: 0, message: '已解除绑定', timestamp: Date.now() } as IApiResponse);
});
