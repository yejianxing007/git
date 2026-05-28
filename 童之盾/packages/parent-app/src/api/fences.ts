import api from './index';
import type { IGeoFence } from '@tongzhidun/shared';

export async function fetchGeoFences(childId?: string): Promise<IGeoFence[]> {
  const params = childId ? `?childId=${childId}` : '';
  const res = (await api.get(`/geo-fences${params}`)) as {
    code: number; data: IGeoFence[]; message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '获取围栏列表失败');
  return res.data;
}

export async function createGeoFence(
  fence: Pick<IGeoFence, 'childId' | 'name' | 'center' | 'radius'>,
): Promise<IGeoFence> {
  const res = (await api.post('/geo-fences', fence)) as {
    code: number; data: IGeoFence; message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '创建围栏失败');
  return res.data;
}

export async function updateGeoFence(
  id: string,
  updates: Partial<IGeoFence>,
): Promise<IGeoFence> {
  const res = (await api.put(`/geo-fences/${id}`, updates)) as {
    code: number; data: IGeoFence; message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '更新围栏失败');
  return res.data;
}

export async function deleteGeoFence(id: string): Promise<void> {
  const res = (await api.delete(`/geo-fences/${id}`)) as { code: number; message?: string };
  if (res.code !== 0) throw new Error(res.message ?? '删除围栏失败');
}
