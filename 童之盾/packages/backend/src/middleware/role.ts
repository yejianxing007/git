import { Response, NextFunction } from 'express';
import { IApiResponse, UserRole } from '@tongzhidun/shared';
import { AuthRequest } from './auth';

export function requireRole(...roles: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.role || !roles.includes(req.role as UserRole)) {
      return res.status(403).json({
        code: 403,
        message: '无权访问此接口',
        timestamp: Date.now(),
      } as IApiResponse);
    }
    next();
  };
}
