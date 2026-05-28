import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { IApiResponse } from '@tongzhidun/shared';

export interface AuthRequest extends Request {
  userId?: string;
  role?: string;
  deviceId?: string;
}

export function authMiddleware(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({
      code: 401,
      message: '未提供认证令牌',
      timestamp: Date.now(),
    } as IApiResponse);
  }

  const token = header.slice(7);
  try {
    const payload = jwt.verify(token, config.jwtSecret) as {
      userId: string;
      role: string;
      deviceId?: string;
    };
    req.userId = payload.userId;
    req.role = payload.role;
    req.deviceId = payload.deviceId;
    next();
  } catch {
    return res.status(401).json({
      code: 401,
      message: '令牌无效或已过期',
      timestamp: Date.now(),
    } as IApiResponse);
  }
}
