import { config } from '../config';

export interface AmapRegeoResult {
  formattedAddress: string;
  province?: string;
  city?: string;
  district?: string;
  township?: string;
  street?: string;
  adcode?: string;
}

interface AmapRegeoApiResponse {
  status: string;
  info: string;
  regeocode?: {
    formatted_address?: string;
    addressComponent?: {
      province?: string;
      city?: string | string[];
      district?: string;
      township?: string;
      streetNumber?: { street?: string };
      adcode?: string;
    };
  };
}

function normalizeCity(city: string | string[] | undefined): string | undefined {
  if (Array.isArray(city)) {
    return city[0] || undefined;
  }
  return city;
}

/**
 * 逆地理编码：经纬度 → 地址（使用服务端 Web 服务 Key，不暴露给客户端）
 */
export async function regeo(lng: number, lat: number): Promise<AmapRegeoResult> {
  const key = config.amapWebServiceKey;
  if (!key) {
    throw new Error('AMAP_WEB_SERVICE_KEY 未配置，请在 backend/.env 中设置');
  }

  const location = `${lng},${lat}`;
  const url = new URL('https://restapi.amap.com/v3/geocode/regeo');
  url.searchParams.set('key', key);
  url.searchParams.set('location', location);
  url.searchParams.set('extensions', 'base');
  url.searchParams.set('output', 'json');

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`高德逆地理请求失败: HTTP ${res.status}`);
  }

  const data = (await res.json()) as AmapRegeoApiResponse;
  if (data.status !== '1' || !data.regeocode) {
    throw new Error(data.info || '高德逆地理编码失败');
  }

  const comp = data.regeocode.addressComponent;
  return {
    formattedAddress: data.regeocode.formatted_address ?? '',
    province: comp?.province,
    city: normalizeCity(comp?.city),
    district: comp?.district,
    township: comp?.township,
    street: comp?.streetNumber?.street,
    adcode: comp?.adcode,
  };
}
