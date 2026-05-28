import api from './index';
import type { AmapRegeoResult } from './location.types';

/** 通过后端代理高德逆地理编码，客户端不持有 Web 服务 Key */
export async function fetchRegeoAddress(lng: number, lat: number): Promise<AmapRegeoResult> {
  const res = (await api.get('/location/regeo', {
    params: { lng, lat },
  })) as { code: number; data: AmapRegeoResult; message?: string };

  if (res.code !== 0 || !res.data) {
    throw new Error(res.message ?? '逆地理编码失败');
  }
  return res.data;
}
