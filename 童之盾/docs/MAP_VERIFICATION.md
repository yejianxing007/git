# 地图与 Key 验证清单

完成 [AMAP_KEY_SETUP.md](./AMAP_KEY_SETUP.md) 后，按下列步骤验证。

## 1. 环境变量

- [ ] `packages/parent-app/.env` 已填写 `AMAP_ANDROID_KEY`、`AMAP_IOS_KEY`
- [ ] `packages/child-app/.env` 已填写对应孩子端 Key
- [ ] `packages/backend/.env` 已填写 `AMAP_WEB_SERVICE_KEY`（勿写入 App）

## 2. Android SHA1 与包名

```powershell
.\scripts\get-android-sha1.ps1
```

- [ ] 家长端：`com.tongzhidun.parent` + 调试 SHA1 已绑定
- [ ] 孩子端：`com.tongzhidun.child` + 调试 SHA1 已绑定

## 3. 构建

```bash
# 根目录安装依赖
npm install

# 家长端 Android（需已配置 .env）
npm run parent:android

# iOS（macOS）
cd packages/parent-app/ios && pod install && cd ../../..
npm run parent:ios
```

## 4. 功能验证

### 家长端地图

- [ ] 打开「安全围栏」页，地图正常显示（非灰屏/非 Key 错误提示）
- [ ] 点击地图某点，底部出现解析后的地址文案

### 后端逆地理

```bash
npm run backend:dev
```

使用已登录 Token 请求（将 `TOKEN` 替换为实际 JWT）：

```bash
curl "http://localhost:3000/api/location/regeo?lng=116.4074&lat=39.9042" -H "Authorization: Bearer TOKEN"
```

- [ ] 返回 `code: 0` 且 `data.formattedAddress` 有值
- [ ] 未配置 `AMAP_WEB_SERVICE_KEY` 时返回 502 及明确错误信息

## 5. 常见问题

| 现象 | 处理 |
|------|------|
| Android 地图空白 | 检查包名、SHA1 与 `AMAP_ANDROID_KEY` 是否匹配 |
| iOS 地图 INVALID_USER_KEY | 检查 Bundle ID 与 `AMAP_IOS_KEY` |
| 逆地理 502 | 检查后端 `.env` 中 Web 服务 Key 及服务是否开通 |
| 构建找不到 `.env` | 确认 `.env` 在 `packages/parent-app/` 根目录，非 `android/` 下 |

## 6. 备选地图

`MAP_PROVIDER=google` 时需配置 `GOOGLE_MAPS_API_KEY` 并使用 `react-native-maps`。  
`MAP_PROVIDER=baidu` 时需配置 `BAIDU_ANDROID_KEY` 等，参见各平台百度 SDK 文档。
