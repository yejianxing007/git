import { Router, Response } from 'express';
import { z } from 'zod';
import { authMiddleware, AuthRequest } from '../middleware/auth';
import { AppRule } from '../models';
import { IApiResponse, WSMessageType } from '@tongzhidun/shared';
import { wsManager } from '../websocket';

export const appRuleRouter = Router();
appRuleRouter.use(authMiddleware);

const ruleSchema = z.object({
  childId: z.string(),
  packageName: z.string(),
  appName: z.string(),
  restrictionType: z.string(),
  allowedStartHour: z.number().min(0).max(23).optional(),
  allowedEndHour: z.number().min(0).max(23).optional(),
  allowedWeekdays: z.array(z.number().min(0).max(6)).optional(),
  dailyLimitMinutes: z.number().min(0).optional(),
});

// GET /api/rules?childId=xxx
appRuleRouter.get('/', async (req: AuthRequest, res: Response) => {
  const childId = req.query.childId as string;
  const rules = await AppRule.find({
    parentId: req.userId,
    ...(childId ? { childId } : {}),
    isEnabled: true,
  });
  return res.json({ code: 0, message: 'ok', data: rules, timestamp: Date.now() } as IApiResponse);
});

// POST /api/rules — 创建应用规则
appRuleRouter.post('/', async (req: AuthRequest, res: Response) => {
  const body = ruleSchema.parse(req.body);
  const rule = await AppRule.create({ ...body, parentId: req.userId });

  // 通过 WebSocket 实时推送给孩子端
  wsManager.sendToChild(body.childId, WSMessageType.APPLY_RULE, rule.toJSON());

  return res.json({ code: 0, message: '规则已生效', data: rule, timestamp: Date.now() } as IApiResponse);
});

// PUT /api/app-rules/:ruleId
appRuleRouter.put('/:ruleId', async (req: AuthRequest, res: Response) => {
  try {
    const partial = ruleSchema.partial().parse(req.body);
    const rule = await AppRule.findOneAndUpdate(
      { _id: req.params.ruleId, parentId: req.userId, isEnabled: true },
      partial,
      { new: true },
    );
    if (!rule) {
      return res.status(404).json({
        code: 404,
        message: '规则不存在',
        timestamp: Date.now(),
      } as IApiResponse);
    }

    wsManager.sendToChild(rule.childId.toString(), WSMessageType.APPLY_RULE, rule.toJSON());

    return res.json({
      code: 0,
      message: '规则已更新',
      data: rule,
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
    return res.status(500).json({ code: 500, message: '服务器错误', timestamp: Date.now() });
  }
});

// DELETE /api/rules/:ruleId
appRuleRouter.delete('/:ruleId', async (req: AuthRequest, res: Response) => {
  const rule = await AppRule.findOneAndUpdate(
    { _id: req.params.ruleId, parentId: req.userId },
    { isEnabled: false },
    { new: true }
  );
  if (!rule) {
    return res.status(404).json({ code: 404, message: '规则不存在', timestamp: Date.now() } as IApiResponse);
  }

  wsManager.sendToChild(rule.childId.toString(), WSMessageType.REMOVE_RULE, {
    ruleId: rule._id.toString(),
    packageName: rule.packageName,
  });

  return res.json({ code: 0, message: '规则已删除', timestamp: Date.now() } as IApiResponse);
});
