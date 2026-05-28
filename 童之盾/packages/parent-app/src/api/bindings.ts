import api from './index';

export interface IBindingItem {
  _id: string;
  childId: string;
  childNickname: string;
  childId_populated?: { phone: string; nickname: string };
}

export async function bindChild(childPhone: string, childNickname: string): Promise<IBindingItem> {
  const res = (await api.post('/bindings', { childPhone, childNickname })) as {
    code: number;
    data: IBindingItem;
    message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '绑定失败');
  return res.data;
}

export async function fetchBindings(): Promise<IBindingItem[]> {
  const res = (await api.get('/bindings')) as {
    code: number;
    data: IBindingItem[];
    message?: string;
  };
  if (res.code !== 0) throw new Error(res.message ?? '获取绑定列表失败');
  return res.data;
}
