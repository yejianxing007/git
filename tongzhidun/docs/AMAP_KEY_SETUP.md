# 高德地图 Key 申请与绑定指南

在 [高德开放平台](https://lbs.amap.com/) 完成以下配置后，将 Key 填入各包的 `.env` 文件（由 `.env.example` 复制）。

## 1. 创建应用

控制台 → **应用管理** → **我的应用** → **创建新应用**，名称建议：`童之盾`。

## 2. 添加 Key（共 5 个）

| Key 名称 | 类型 | 绑定信息 |
|---------|------|----------|
| 童之盾-家长端-Android | Android 平台 | 包名 `com.tongzhidun.parent` + SHA1 |
| 童之盾-家长端-iOS | iOS 平台 | Bundle ID `com.tongzhidun.parent` |
| 童之盾-孩子端-Android | Android 平台 | 包名 `com.tongzhidun.child` + SHA1 |
| 童之盾-孩子端-iOS | iOS 平台 | Bundle ID `com.tongzhidun.child` |
| 童之盾-后端-Web | Web 服务 | 配置 IP 白名单（生产环境） |

## 3. 开通服务

每个客户端 Key 勾选：**Android/iOS 定位 SDK**、**地图 SDK**。  
Web 服务 Key 勾选：**Web 服务 API**（逆地理编码等）。

## 4. 获取 Android 调试 SHA1

在项目根目录执行：

```powershell
.\scripts\get-android-sha1.ps1
```

或手动：

```powershell
keytool -list -v -keystore "$env:USERPROFILE\.android\debug.keystore" -alias androiddebugkey -storepass android -keypass android
```

将 **SHA1** 填入高德控制台对应 Android Key。Release 包需使用正式签名 keystore 再申请一条 Key。

## 5. 填入项目

```bash
# 家长端
cp packages/parent-app/.env.example packages/parent-app/.env

# 孩子端
cp packages/child-app/.env.example packages/child-app/.env

# 后端（仅 Web 服务 Key，切勿写入 App）
cp packages/backend/.env.example packages/backend/.env
```

## 6. 备选地图（可选）

若需 Google / 百度，在 `.env` 中取消注释对应变量，并参阅 [MAP_VERIFICATION.md](./MAP_VERIFICATION.md)。
