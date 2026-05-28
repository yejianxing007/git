import UIKit
import CoreLocation
import React

/// 童之盾 孩子端 — iOS 原生后台服务模块
///
/// 核心能力（iOS 适配）：
///  1. BGTaskScheduler 后台保活（对应 Android 前台服务）
///  2. DeviceActivity 应用使用监控（iOS 15+）
///  3. FamilyControls 应用限制（iOS 15+）
///  4. MDM / 家长控制防卸载
///  5. CLLocationManager 后台持续定位
///
/// 注意：iOS 沙盒限制比 Android 严格很多，以下功能受限：
///  - 无法显示全局悬浮窗（使用本地通知替代）
///  - 无法监控前台应用（使用 DeviceActivity 每日报告替代）
///  - 无法隐藏应用图标（需要 MDM 证书）

@objc(TongZhiDunBackground)
class TongZhiDunBackgroundModule: NSObject {

  private let locationManager = TongZhiDunLocationManager()
  private let appMonitor = TongZhiDunAppMonitor()
  private let deviceAdmin = TongZhiDunDeviceAdmin()
  private let bgTaskManager = TongZhiDunBackgroundTask()
  private var hasListeners = false

  // MARK: - Event Emitter support

  @objc(addListener:)
  func addListener(_ eventName: String) {
    hasListeners = true
  }

  @objc(removeListeners:)
  func removeListeners(_ count: Double) {
    hasListeners = false
  }

  func sendEvent(_ eventName: String, body: [String: Any]) {
    guard hasListeners else { return }
    DispatchQueue.main.async {
      // Events sent via RCTDeviceEventEmitter
      if let bridge = RCTBridge.current(), let eventEmitter = bridge.module(forName: "RCTDeviceEventEmitter") as? RCTEventEmitter {
        (eventEmitter as AnyObject).sendEvent?(withName: eventName, body: body)
      }
    }
  }

  // MARK: - 后台服务

  @objc
  func startForegroundService(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    bgTaskManager.registerBackgroundTasks()
    bgTaskManager.scheduleAppRefresh()
    bgTaskManager.startForegroundNotification()
    resolve(true)
  }

  @objc
  func stopForegroundService(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    bgTaskManager.cancelAllTasks()
    bgTaskManager.stopForegroundNotification()
    resolve(true)
  }

  @objc
  func startBackgroundTask(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    // iOS: 注册后台任务并请求额外执行时间
    bgTaskManager.registerBackgroundTasks()
    UIApplication.shared.beginBackgroundTask(withName: "TongZhiDunBackground") { [weak self] in
      self?.bgTaskManager.cancelAllTasks()
    }
    resolve(true)
  }

  @objc
  func stopBackgroundTask(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    bgTaskManager.cancelAllTasks()
    resolve(true)
  }

  // MARK: - 应用监控

  @objc
  func startAppMonitor(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    if #available(iOS 15.0, *) {
      appMonitor.startMonitoring { [weak self] activity in
        self?.sendEvent("onAppActivity", body: activity)
      }
      resolve(true)
    } else {
      reject("UNSUPPORTED", "DeviceActivity requires iOS 15.0+", nil)
    }
  }

  @objc
  func getCurrentForegroundApp(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    // iOS 不允许读取其他应用的前台状态
    // 返回当前应用自身的信息作为占位
    let info: [String: Any] = [
      "packageName": Bundle.main.bundleIdentifier ?? "com.tongzhidun.child",
      "appName": "童之盾",
      "isForeground": true,
      "lastUsedTimestamp": Date().timeIntervalSince1970 * 1000,
    ]
    resolve(info)
  }

  // MARK: - 应用管控

  @objc
  func applyRule(_ ruleJson: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    // 存储规则到 UserDefaults
    let key = "tzd_rule_\(ruleJson.hashValue)"
    UserDefaults.standard.set(ruleJson, forKey: key)

    if #available(iOS 15.0, *) {
      appMonitor.applyRule(ruleJson)
    }
    resolve(true)
  }

  @objc
  func showOverlay(_ message: String, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    // iOS 不支持全局悬浮窗 → 发送本地通知替代
    let content = UNMutableNotificationContent()
    content.title = "童之盾"
    content.body = message
    content.sound = .default

    let request = UNNotificationRequest(
      identifier: "tzd_overlay_\(Date().timeIntervalSince1970)",
      content: content,
      trigger: UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false)
    )
    UNUserNotificationCenter.current().add(request)
    resolve(true)
  }

  @objc
  func hideOverlay(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: ["tzd_overlay"])
    resolve(true)
  }

  @objc
  func lockScreen(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    // iOS: 没有公开 API 可实现远程锁屏
    // 可以通过 MDM 协议实现 (managed app configuration)
    reject("UNSUPPORTED", "iOS 不支持编程方式锁屏，需要 MDM 证书", nil)
  }

  // MARK: - 防卸载 & 图标隐藏

  @objc
  func hideAppIcon(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    // iOS: 无法通过公开 API 隐藏应用图标
    // 需要 MDM / Apple Configurator 配置文件才能实现
    reject("UNSUPPORTED", "iOS 不支持隐藏应用图标，需要 MDM 配置文件", nil)
  }

  @objc
  func restoreAppIcon(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    reject("UNSUPPORTED", "iOS 不支持恢复应用图标", nil)
  }

  @objc
  func registerUninstallListener(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    // iOS: 应用被删除时无法发送通知
    // 替代方案: 服务端心跳超时检测
    resolve(true)
  }

  // MARK: - 设备管理

  @objc
  func isDeviceAdminActive(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    if #available(iOS 15.0, *) {
      resolve(deviceAdmin.isAuthorized)
    } else {
      resolve(false)
    }
  }

  @objc
  func requestDeviceAdmin(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    if #available(iOS 15.0, *) {
      deviceAdmin.requestAuthorization { granted in
        resolve(granted)
      }
    } else {
      // iOS 14 及以下跳转到设置页面（通用页面）
      if let url = URL(string: UIApplication.openSettingsURLString) {
        DispatchQueue.main.async {
          UIApplication.shared.open(url)
        }
      }
      resolve(false)
    }
  }

  // MARK: - 权限检查

  @objc
  func hasUsageStatsPermission(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    if #available(iOS 15.0, *) {
      resolve(deviceAdmin.isAuthorized)
    } else {
      resolve(false)
    }
  }

  @objc
  func requestUsageStatsPermission(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    if #available(iOS 15.0, *) {
      deviceAdmin.requestAuthorization { granted in
        resolve(granted)
      }
    } else {
      if let url = URL(string: UIApplication.openSettingsURLString) {
        DispatchQueue.main.async {
          UIApplication.shared.open(url)
        }
      }
      resolve(false)
    }
  }

  @objc
  func canDrawOverlays(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    // iOS 不支持悬浮窗 → 检查通知权限替代
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      resolve(settings.authorizationStatus == .authorized)
    }
  }

  @objc
  func requestOverlayPermission(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
      if let error = error {
        reject("PERMISSION_ERROR", error.localizedDescription, error)
      } else {
        resolve(granted)
      }
    }
  }

  // MARK: - 定位

  @objc
  func requestLocation(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    locationManager.requestSingleLocation { result in
      switch result {
      case .success(let location):
        resolve([
          "latitude": location.coordinate.latitude,
          "longitude": location.coordinate.longitude,
          "accuracy": location.horizontalAccuracy,
          "timestamp": location.timestamp.timeIntervalSince1970 * 1000,
        ])
      case .failure(let error):
        reject("LOCATION_ERROR", error.localizedDescription, error)
      }
    }
  }

  @objc
  func startContinuousLocation(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    locationManager.startContinuousUpdates { [weak self] location in
      self?.sendEvent("onLocationUpdate", body: [
        "latitude": location.coordinate.latitude,
        "longitude": location.coordinate.longitude,
        "accuracy": location.horizontalAccuracy,
        "timestamp": location.timestamp.timeIntervalSince1970 * 1000,
      ])
    }
    resolve(true)
  }

  @objc
  func stopContinuousLocation(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    locationManager.stopContinuousUpdates()
    resolve(true)
  }

  // MARK: - Constants

  @objc
  func constantsToExport() -> [String: Any] {
    return [
      "CHANNEL_ID": "tongzhidun_foreground",
      "NOTIFICATION_ID": 1001,
      "platform": "ios",
    ]
  }

  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }
}
