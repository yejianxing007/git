import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import mongoose from 'mongoose';
import http from 'http';
import { config } from './config';
import { wsManager } from './websocket';
import { authRouter } from './routes/auth';
import { bindingRouter } from './routes/binding';
import { appRuleRouter } from './routes/appRule';
import { locationRouter } from './routes/location';
import { deviceRouter } from './routes/device';
import { childDevicesRouter } from './routes/childDevices';
import { geoFencesRouter } from './routes/geoFences';

const app = express();
const server = http.createServer(app);

// ==================== 中间件 ====================
app.use(helmet());
app.use(cors());
app.use(morgan('short'));
app.use(express.json({ limit: '1mb' }));

// ==================== 路由 ====================
app.use('/api/auth', authRouter);
app.use('/api/bindings', bindingRouter);
app.use('/api/rules', appRuleRouter);
app.use('/api/app-rules', appRuleRouter);
app.use('/api/location', locationRouter);
app.use('/api/geo-fences', geoFencesRouter);
app.use('/api/device', deviceRouter);
app.use('/api/child-devices', childDevicesRouter);

// 健康检查
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    mongo: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    onlineChildren: wsManager.getOnlineChildren(),
  });
});

// ==================== 启动 ====================
async function bootstrap() {
  try {
    await mongoose.connect(config.mongoUri);
    console.log('[MongoDB] Connected:', config.mongoUri);

    wsManager.init(server);

    server.listen(config.port, '0.0.0.0', () => {
      console.log(`[Server] 童之盾后端已启动 → http://0.0.0.0:${config.port}`);
      console.log(`[Server] 本机访问 http://localhost:${config.port}/api/health`);
      console.log(`[Server] WebSocket → ws://0.0.0.0:${config.port}/ws`);
    });
  } catch (err) {
    console.error('[Server] Failed to start:', err);
    process.exit(1);
  }
}

bootstrap();
