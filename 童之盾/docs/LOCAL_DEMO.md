# 童之盾 — 本地联调与演示指南

本文说明如何在 Windows/macOS 上启动 MongoDB、后端与家长/孩子端 App，并完成一条完整的绑定与监控演示链路。

## 环境要求

| 组件 | 版本建议 |
|------|----------|
| Node.js | ≥ 20 |
| npm | ≥ 10 |
| MongoDB | 7.x（Docker 或本机安装） |
| Android | JDK 17、Android SDK、模拟器或真机 |
| iOS | 仅 macOS + Xcode（可选） |

## 1. 安装依赖

在项目根目录执行（PowerShell 若报「禁止运行脚本」，见下文）：

```powershell
Set-Alias npm "C:\Program Files\nodejs\npm.cmd" -Force
cd "d:\Cursor\App\童之盾"
npm install
```

`npm install` 会自动执行 `postinstall`，修复 React Native CLI 与 monorepo 相关补丁。

### PowerShell 无法运行 npm

```powershell
Set-Alias npm "C:\Program Files\nodejs\npm.cmd" -Force
Set-Alias npx "C:\Program Files\nodejs\npx.cmd" -Force
```

### `unknown command 'start'` / `run-android`

1. 确认根目录 `@react-native-community/cli` 为 **15.1.3**（与 RN 0.76 匹配，不要用 20.x）。
2. 重新执行：`npm install`（会运行 `scripts/fix-cli-server-api.js`）。
3. 再试：`npm run child:start` 或 `npm run parent:android`。

## 2. 启动 MongoDB

### 方式 A：Docker（推荐）

```powershell
# 项目路径含中文时建议指定项目名
$env:COMPOSE_PROJECT_NAME="tongzhidun"
docker compose up -d mongodb
```

### 方式 B：本机 MongoDB

确保 `mongodb://localhost:27017/tongzhidun` 可连接，并与 `packages/backend/.env` 中 `MONGO_URI` 一致。

## 3. 配置后端

```bash
cp packages/backend/.env.example packages/backend/.env
```

至少确认：

- `MONGO_URI` — 数据库连接串
- `JWT_SECRET` — 开发环境可用随机字符串
- `AMAP_WEB_SERVICE_KEY` — 逆地理编码（地图选点地址），见 [AMAP_KEY_SETUP.md](./AMAP_KEY_SETUP.md)

启动后端：

```bash
npm run backend:dev
```

验证：浏览器或 curl 访问

```text
http://localhost:3000/api/health
```

应返回 `status: "ok"` 且 `mongo: "connected"`。

后端已监听 `0.0.0.0:3000`，局域网内手机可访问。

## 4. 配置 App 网络地址（真机必看）

### 4.1 查看电脑 IP

```bash
npm run print:ip
```

记下局域网 IPv4（如 `192.168.1.8`）。

### 4.2 写入家长端 / 孩子端 `.env`

```bash
cp packages/parent-app/.env.example packages/parent-app/.env
cp packages/child-app/.env.example packages/child-app/.env
```

在**两个** `.env` 顶部增加（IP 换成你的）：

```env
DEV_API_HOST=192.168.1.8
```

| 场景 | DEV_API_HOST |
|------|----------------|
| Android 模拟器 | 可留空（默认 `10.0.2.2`） |
| Android 真机 | 电脑局域网 IP |
| iOS 模拟器 | 可留空（默认 `localhost`） |
| iOS 真机 | 电脑局域网 IP |

也可直接写完整地址（优先级更高）：

```env
API_URL=http://192.168.1.8:3000/api
WS_URL=ws://192.168.1.8:3000/ws
```

### 4.3 重新编译 App

修改 `.env` 后需重新安装 Android 包（react-native-config 在构建时注入）：

```bash
npm run parent:android
npm run child:android
```

## 5. 配置高德 Key（地图 / 围栏）

1. 按 [AMAP_KEY_SETUP.md](./AMAP_KEY_SETUP.md) 申请 Key  
2. 填入 `packages/parent-app/.env`、`packages/child-app/.env` 的 `AMAP_*`  
3. 后端 `.env` 配置 `AMAP_WEB_SERVICE_KEY`（Web 服务，仅服务端）

联调检查清单见 [MAP_VERIFICATION.md](./MAP_VERIFICATION.md)。

## 6. 启动 Metro 与安装 App

开多个终端：

```bash
# 终端 1 — 家长端 Metro
npm run parent:start

# 终端 2 — 孩子端 Metro（默认 8082，与家长端 8081 并存）
npm run child:start

# 终端 3 — 安装家长端（模拟器或已连接真机）
# Windows 且路径含中文时请用 parent:android:win
npm run parent:android

# 终端 4 — 安装孩子端
npm run child:android
```

## 7. 演示流程（推荐顺序）

```text
┌─────────────┐     注册/登录      ┌─────────────┐
│  家长端 App  │ ◄──────────────► │   后端 API   │
└──────┬──────┘                   └──────▲──────┘
       │ 绑定孩子手机号                     │
       ▼                                   │ WS / REST
┌─────────────┐     注册/登录              │
│  孩子端 App  │ ── 权限页注册设备 ────────┘
└─────────────┘
```

| 步骤 | 端 | 操作 |
|------|-----|------|
| 1 | 家长 | 注册家长账号并登录 |
| 2 | 孩子 | 用**另一手机号**注册孩子账号 |
| 3 | 家长 | 首页 → **绑定孩子** → 输入孩子手机号 + 备注名 |
| 4 | 孩子 | 登录 → **一键授权并启动**（注册设备、连 WS） |
| 5 | 家长 | 首页应出现孩子设备；绿点表示 WS 在线 |
| 6 | 家长 | **应用管控** 为孩子添加限制规则 |
| 7 | 家长 | **安全围栏** 在地图上创建围栏 |

### 测试账号示例

| 角色 | 手机号 | 密码 | 昵称 |
|------|--------|------|------|
| 家长 | 13800000001 | test123456 | 爸爸 |
| 孩子 | 13800000002 | test123456 | 小明 |

（需自行在 App 内注册；手机号须 11 位。）

## 8. 常见问题

### 孩子端提示「请先在家长端绑定您的手机号」

- 家长未完成绑定，或绑定的手机号与孩子注册号不一致。

### 家长端「加载失败」/ 网络错误

- 后端未启动或 MongoDB 未连接。  
- 真机 `DEV_API_HOST` 错误或与电脑不在同一 WiFi。  
- Windows 防火墙拦截 3000 端口 — 添加入站规则或临时关闭测试。

### 首页显示孩子但「离线」

- 孩子端未完成权限页或未连上 WS。  
- 检查孩子端设置页 WS 状态；确认 `WS_URL` / `DEV_API_HOST` 正确。

### 应用列表为空

- 孩子端注册设备时会写入演示应用列表；若仍为空，打开孩子端后等待数秒上报，或重新走权限页注册设备。

### 修改 `.env` 后不生效

- 执行 `npm run parent:android` / `child:android` 重新构建。  
- Metro 可 `r` 重载，但 **Config 变量必须重新编译原生包**。

### 模拟器一点图标就闪退（`libjscexecutor.so` / `libhermes_executor.so` not found）

RN 0.76 把 JS 引擎相关 native 库合并进 `libhermestooling.so`（Hermes）或 `libjsctooling.so`（JSC），不再单独打包 `libhermes_executor.so`。`MainApplication` 必须使用：

```kotlin
SoLoader.init(this, OpenSourceMergedSoMapping)
```

（不要用旧的 `SoLoader.init(this, false)`。）家长端 `gradle.properties` 保持 `hermesEnabled=true`。改完后重新 `npm run parent:android`，并先开 Metro：`npm run parent:start`。

### Metro 报 `Invalid character in header ... X-React-Native-Project-Root`

项目路径含中文时，旧版 Metro 会在 HTTP 头里写入非法字符。已用 `npm run parent:start`（内部走 `scripts/metro-start.js` + `tongzhidun` 联接路径）规避。若仍报错，执行 `node scripts/postinstall.js` 后重启 Metro。

### Docker `project name must not be empty`

- 路径含中文时：`$env:COMPOSE_PROJECT_NAME="tongzhidun"; docker compose up -d mongodb`

### Windows：`react-native run-android` / `ninja` / `AMap3DPackage` 编译失败

项目目录名含中文（如 `童之盾`）时，Android 原生构建（`react-native-screens` 的 CMake、Kotlin 编译）常会失败。

**推荐做法（任选其一）：**

1. **使用专用安装脚本（无需搬家）**

   ```powershell
   npm run parent:android:win   # 家长端，Metro 8081
   npm run child:android:win    # 孩子端，Metro 8082
   ```

   脚本会在 `D:\Cursor\App\tongzhidun` 创建目录联接（junction）指向当前项目，并从英文路径执行 `gradlew app:installDebug`。

2. **在 Cursor 中打开英文路径**

   打开文件夹：`D:\Cursor\App\tongzhidun`（与上面 junction 相同），再执行 `npm run parent:android`。

3. **将仓库克隆/移动到纯英文路径**（如 `D:\dev\tongzhidun`），一劳永逸。

`npm install` 会自动为 `react-native-amap3d` 打 Android 补丁；若仍报 `AMap3DPackage` 找不到，请重新执行 `npm install` 后再跑 `:win` 脚本。

## 9. 常用命令速查

```bash
npm run db:up          # 启动 MongoDB 容器
npm run db:down        # 停止 MongoDB 容器
npm run backend:dev    # 后端开发模式
npm run backend:build  # 编译后端
npm run print:ip       # 打印本机局域网 IP
npm run parent:android      # Windows 中文路径见 parent:android:win
npm run child:android
npm run parent:android:win  # Windows 推荐
npm run child:android:win
```

## 10. API 与文档索引

| 文档 | 说明 |
|------|------|
| [AMAP_KEY_SETUP.md](./AMAP_KEY_SETUP.md) | 高德 Key 申请与包名 |
| [MAP_VERIFICATION.md](./MAP_VERIFICATION.md) | 地图功能验收 |

主要 REST 前缀：`http://<host>:3000/api`

| 路径 | 说明 |
|------|------|
| `/auth/register` `/auth/login` | 注册登录 |
| `/bindings` | 家长绑定孩子 |
| `/child-devices` | 设备列表 |
| `/child-devices/register` | 孩子端注册设备 |
| `/app-rules` | 应用规则 |
| `/geo-fences` | 地理围栏 |
| `/location/regeo` | 逆地理编码 |

WebSocket：`ws://<host>:3000/ws?token=<JWT>`
