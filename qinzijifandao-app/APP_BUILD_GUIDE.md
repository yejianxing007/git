# 亲子积分岛 - 多平台 App 开发与打包指南 (Capacitor 方案)

本文件夹已成功初始化为 **亲子积分岛多平台 App 项目**。我们采用了行业领先、兼容性最高且对现有代码零侵入的 **Capacitor 方案**：
- **核心逻辑**：通过将现有完美的 Taro + React 代码编译为 H5 (SPA 单页应用)，并使用 **Capacitor** 容器将其打包进原生的 iOS (Swift) 和 Android (Kotlin) 壳中。
- **优点**：
  1. **100% UI 还原**：由于原有项目基于 TailwindCSS 和精美的 React 组件，在 App WebView 容器中其渲染表现与微信小程序 100% 一致，彻底避免了使用 Taro Native (React Native) 导致的大量样式崩溃和样式重写问题。
  2. **Supabase 完美兼容**：在 H5/Web 模式下，Supabase 的底层网络、登录、安全和会话管理原生兼容，体验极佳。
  3. **账号登录原生可用**：项目已经原生自带了基于**用户名+密码**的登录与注册机制 (`src/pages/login2/index.tsx`)。在 App/Web 端中，微信登录按钮会自动降级提示（“微信登录仅在小程序中可用”），用户可以直接通过用户名和密码登录，并与小程序端的数据实时多端同步！

---

## 目录结构说明

- `/android` - 原生 Android 核心项目目录（可用 Android Studio 打开）。
- `/ios` - 原生 iOS 核心项目目录（在 macOS 上可用 Xcode 打开）。
- `/src` & `/config` - 共享的 React 业务源码和构建配置文件。
- `capacitor.config.json` - Capacitor 核心配置文件。
- `package.json` - 已新增 App 同步及原生打包所需的脚本。

---

## 🛠️ 第一步：开发环境准备

在使用 Android Studio 或 Xcode 运行/打包之前，您需要在电脑上准备以下开发环境。

### 1. Android (安卓平台) 环境
- **安装 JDK 17**：
  - 安卓编译强烈建议使用 Java 17，推荐安装 [Azul Zulu JDK 17](https://www.azul.com/downloads/?version=java-17-lts&package=jdk) 或 Oracle JDK 17。
- **安装 Android Studio**：
  - 前往官网下载并安装 [Android Studio](https://developer.android.google.cn/studio)。
  - 在 Android Studio 中打开 `SDK Manager`，确保已安装 `Android SDK (如 API 34)` 以及对应的 `Build-Tools`。
  - 配置系统环境变量 `ANDROID_HOME`，指向您的 Android SDK 目录（通常为 `C:\Users\用户名\AppData\Local\Android\Sdk`）。

### 2. iOS (苹果平台) 环境（仅限 macOS 电脑）
- **安装 Xcode**：在 Mac App Store 下载安装最新版的 Xcode。
- **安装 CocoaPods**：
  - 在 Mac 终端运行：`sudo gem install cocoapods`（或通过 Homebrew 安装 `brew install cocoapods`）。

---

## 🚀 第二步：日常开发与同步工作流

每次您修改了 `/src` 下的代码，并期望将修改更新到手机 App 中时，请遵循以下流程：

### 1. 运行 H5 网页版进行联调开发
如果您想直接在电脑浏览器上进行极速联调：
```bash
pnpm dev:h5
```
运行后会在本地启动一个开发服务器（如 `http://localhost:10086`），供浏览器调试。

---

### 2. 编译并同步到 App 原生端 (核心三步)

当您在多平台 App 中完成了代码开发，想在模拟器或真机上预览时：

#### 步骤一：编译 H5 生产环境资源
在项目根目录运行以下命令，将 React 代码编译并打包进本地 `/dist` 目录：
```bash
pnpm build:h5
```

#### 步骤二：将网页资源同步到原生代码中
运行以下命令，将 `/dist` 文件夹下的最新代码和静态资源一键拷贝到原生的 `android` 和 `ios` 项目资源包中：
```bash
pnpm app:sync
```

#### 步骤三：在原生 IDE 中运行和调试

##### 运行 Android 平台：
- **方法 A (命令行直接启动)**：
  确保手机已经通过 USB 开启“USB 调试”连接至电脑，或者已打开安卓模拟器，运行：
  ```bash
  pnpm app:run:android
  ```
- **方法 B (Android Studio 启动，推荐)**：
  使用命令行一键拉起 Android Studio 打开项目：
  ```bash
  pnpm app:open:android
  ```
  或者手动打开 Android Studio -> `Open an Existing Project` -> 选择 `D:\Cursor\App\亲子积分岛多平台app\android` 文件夹。
  *点击工具栏上方的 🟢 绿色运行按钮，即可在您的物理真机或模拟器上启动并调试 App！*

##### 运行 iOS 平台（仅限 macOS）：
- **方法 A (命令行直接启动)**：
  ```bash
  pnpm app:run:ios
  ```
- **方法 B (Xcode 启动，推荐)**：
  使用命令行一键拉起 Xcode 打开项目：
  ```bash
  pnpm app:open:ios
  ```
  或者在 Finder 中双击打开 `ios/App/App.xcworkspace` 文件夹。
  *在 Xcode 左上角选择您的 iPhone 手机，点击 ▶ 运行按钮，即可进行真机调试。*

---

## 📦 第三步：App 签名与正式打包 (Release)

当您完成了全部测试，准备导出正式包（如 `.apk` 格式）发送给家人安装时：

### 1. Android (安卓) 正式打包：
1. **生成 H5 最新代码并同步**：
   ```bash
   pnpm build:h5 && pnpm app:sync
   ```
2. **在 Android Studio 中打开项目**：
   ```bash
   pnpm app:open:android
   ```
3. **开始签名与打包**：
   - 在 Android Studio 顶部菜单选择：`Build` -> `Generate Signed Bundle / APK...`。
   - 选择 `APK`，点击 `Next`。
   - **Key store path**（密钥库路径）：
     - 如果您已有密钥库，请选择它并输入密码。
     - 如果没有，点击 `Create new...` 新建一个密钥，填写密码和别名。
   - **Build Type**（构建类型）：选择 `release`。
   - **Signature Versions**：勾选 `V1` 和 `V2` (确保全面兼容)。
   - 点击 `Finish`，等待编译完成后，点击右下角弹出的 `locate`，即可在目标目录找到正式版 **`app-release.apk`**。

### 2. iOS (苹果) 正式打包：
1. 确保在 macOS 下同步了最新代码：
   ```bash
   pnpm build:h5 && pnpm app:sync
   ```
2. 在 Xcode 中打开项目：
   ```bash
   pnpm app:open:ios
   ```
3. 在 `Signing & Capabilities` 中，配置您的 Apple 开发者账号，并生成证书和 `Provisioning Profile`。
4. 顶部菜单栏选择：`Product` -> `Destination` -> 选择 `Any iOS Device (arm64)`。
5. 顶部菜单栏选择：`Product` -> `Archive`（归档）。
6. 打包成功后，点击 `Distribute App` 导出为 `Ad Hoc` 或发布到 App Store，即可生成最终的 `.ipa` 安装包。

---

## 💡 开发者避坑与优化指南

### 1. 安全区域 (Safe Area) 适配
为防止 App 在全面屏手机上（如 iPhone 14/15 底部小横条，或安卓挖孔屏）出现文字、按钮被遮挡的情况，我们在样式中已经引入了 Tailwind 的安全区域类名。
如果发现页面顶部或底部被状态栏/导航栏遮挡，可在相关页面父容器添加以下样式：
```css
padding-top: env(safe-area-inset-top);
padding-bottom: env(safe-area-inset-bottom);
```

### 2. 状态栏颜色美化
在 Android 中，您可以通过修改 `android/app/src/main/res/values/styles.xml` 下的色彩配置，让 App 的顶部状态栏与品牌的主题橙色 (`#FF8C42`) 完美契合。
同样，Capacitor 原生提供了 `@capacitor/status-bar` 插件。后续如果需要，可以用 pnpm 安装它，在代码中一行配置：
```typescript
import { StatusBar, Style } from '@capacitor/status-bar';
StatusBar.setBackgroundColor({ color: '#FF8C42' });
```

祝您打包顺利！如果在调试中有任何开发问题，请随时告诉我。
