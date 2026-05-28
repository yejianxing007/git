import api from './index';
import type { IAppRule } from '@tongzhidun/shared';

export interface IInstalledApp {
  packageName: string;
  appName: string;
  icon?: string;
  category?: string;
}

export async function fetchInstalledApps(childId: string): Promise<IInstalledApp[]> {
  const res = (await api.get(`/child-devices/${childId}/apps`)) as {
    code: number; data: IInstalledApp[]; message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '获取应用列表失败');
  return res.data;
}

export async function fetchAppRules(childId: string): Promise<IAppRule[]> {
  const res = (await api.get(`/app-rules?childId=${childId}`)) as {
    code: number; data: IAppRule[]; message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '获取规则列表失败');
  return res.data;
}

export async function createAppRule(rule: Partial<IAppRule>): Promise<IAppRule> {
  const res = (await api.post('/app-rules', rule)) as {
    code: number; data: IAppRule; message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '创建规则失败');
  return res.data;
}

export async function updateAppRule(id: string, updates: Partial<IAppRule>): Promise<IAppRule> {
  const res = (await api.put(`/app-rules/${id}`, updates)) as {
    code: number; data: IAppRule; message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '更新规则失败');
  return res.data;
}

export async function deleteAppRule(id: string): Promise<void> {
  const res = (await api.delete(`/app-rules/${id}`)) as { code: number; message?: string };
  if (res.code !== 0) throw new Error(res.message ?? '删除规则失败');
}
