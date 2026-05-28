import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/tongzhidun',
  jwtSecret: process.env.JWT_SECRET || 'tzd-dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || '',
  },
  ws: {
    heartbeatInterval: 30_000,   // 30s 心跳间隔
    heartbeatTimeout: 90_000,    // 90s 无心跳断连
  },
  /** 高德 Web 服务 Key（逆地理编码等，仅服务端） */
  amapWebServiceKey:
    process.env.AMAP_WEB_SERVICE_KEY || process.env.AMAP_KEY || '',
  amapWebServiceSecret: process.env.AMAP_WEB_SERVICE_SECRET || '',
  /** @deprecated 使用 amapWebServiceKey */
  amapKey: process.env.AMAP_WEB_SERVICE_KEY || process.env.AMAP_KEY || '',
  baiduMapAK: process.env.BAIDU_MAP_AK || '',
  // 孩子端数据上报频率(毫秒)
  childReportInterval: 500,
  // 位置上报最小间隔(毫秒)
  locationReportMinInterval: 5000,
};
