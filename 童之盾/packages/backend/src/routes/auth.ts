import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models';
import { IApiResponse, UserRole } from '@tongzhidun/shared';
import { signToken } from '../utils/token';

export const authRouter = Router();

const registerSchema = z.object({
  phone: z.string().min(11).max(11),
  password: z.string().min(6).max(32),
  role: z.nativeEnum(UserRole),
  nickname: z.string().min(1).max(20),
});

const loginSchema = z.object({
  phone: z.string().min(11).max(11),
  password: z.string().min(6).max(32),
  role: z.nativeEnum(UserRole),
});

// POST /api/auth/register
authRouter.post('/register', async (req: Request, res: Response) => {
  try {
    const body = registerSchema.parse(req.body);
    const existing = await User.findOne({ phone: body.phone, role: body.role });
    if (existing) {
      return res.status(409).json({
        code: 409,
        message: '该手机号已注册',
        timestamp: Date.now(),
      } as IApiResponse);
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await User.create({
      phone: body.phone,
      passwordHash,
      role: body.role,
      nickname: body.nickname,
    });

    const token = signToken({
      userId: user._id.toString(),
      role: user.role as UserRole,
    });

    return res.json({
      code: 0,
      message: '注册成功',
      data: {
        token,
        user: {
          id: user._id,
          phone: user.phone,
          role: user.role,
          nickname: user.nickname,
        },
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
    return res.status(500).json({ code: 500, message: '服务器错误', timestamp: Date.now() });
  }
});

// POST /api/auth/login
authRouter.post('/login', async (req: Request, res: Response) => {
  try {
    const body = loginSchema.parse(req.body);
    const user = await User.findOne({ phone: body.phone, role: body.role });
    if (!user) {
      return res.status(401).json({
        code: 401,
        message: '手机号未注册或角色不匹配',
        timestamp: Date.now(),
      } as IApiResponse);
    }

    const valid = await bcrypt.compare(body.password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({
        code: 401,
        message: '密码错误',
        timestamp: Date.now(),
      } as IApiResponse);
    }

    const token = signToken({
      userId: user._id.toString(),
      role: user.role as UserRole,
    });

    return res.json({
      code: 0,
      message: '登录成功',
      data: {
        token,
        user: {
          id: user._id,
          phone: user.phone,
          role: user.role,
          nickname: user.nickname,
          avatar: user.avatar,
        },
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
    return res.status(500).json({ code: 500, message: '服务器错误', timestamp: Date.now() });
  }
});
