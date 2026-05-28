import Foundation
import FamilyControls
import DeviceActivity

/// 童之盾 — iOS 应用使用监控
///
/// 对应 Android 的 AppMonitorService (AccessibilityService)。
/// iOS 15+ 使用 FamilyControls + DeviceActivity 框架。
///
/// 注意：iOS 限制比 Android 严格得多：
///  - 无法实时监控前台应用切换
///  - DeviceActivity 提供的是每日聚合报告，非实时流
///  - FamilyControls 可以限制某些应用的使用时间
@available(iOS 15.0, *)
final class TongZhiDunAppMonitor: NSObject {

  private let center = DeviceActivityCenter()
  private var activityHandler: (([String: Any]) -> Void)?
  private var authorizedApps: Set<ApplicationToken> = []
  private var restrictedApps: Set<ApplicationToken> = []

  // MARK: - 监控

  func startMonitoring(onActivity: @escaping ([String: Any]) -> Void) {
    activityHandler = onActivity

    // 开始监控所有应用活动
    let schedule = DeviceActivitySchedule(
      intervalStart: DateComponents(hour: 0, minute: 0),
      intervalEnd: DateComponents(hour: 23, minute: 59),
      repeats: true
    )

    do {
      try center.startMonitoring(.all, during: schedule)
    } catch {
      print("[TongZhiDun] DeviceActivity 监控启动失败: \(error)")
    }
  }

  func stopMonitoring() {
    center.stopMonitoring()
  }

  // MARK: - 规则应用

  func applyRule(_ ruleJson: String) {
    guard let data = ruleJson.data(using: .utf8),
          let rule = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
      return
    }

    let restrictionType = rule["restrictionType"] as? String ?? "blacklist"
    let packageName = rule["packageName"] as? String ?? ""

    // 尝试匹配应用 token
    // 注意: ApplicationToken 需要通过 FamilyActivityPicker 获取
    // 这里仅记录规则，实际限制需要用户交互选择
    UserDefaults.standard.set(ruleJson, forKey: "tzd_rule_\(packageName)")
  }

  // MARK: - 使用报告

  static func fetchActivityReport() {
    // DeviceActivityReportExtension 可以生成详细报告
    // 需要在 Xcode 中添加 DeviceActivityReportExtension target
  }
}

// MARK: - DeviceActivityMonitor Extension (需要在单独 target 中)
//
// 以下代码应在 DeviceActivityMonitor Extension 中实现：
//
// class TongZhiDunActivityMonitor: DeviceActivityMonitor {
//   override func intervalDidStart(for activity: DeviceActivityName) {
//     super.intervalDidStart(for: activity)
//   }
//
//   override func intervalDidEnd(for activity: DeviceActivityName) {
//     super.intervalDidEnd(for: activity)
//   }
//
//   override func eventDidReachThreshold(_ event: DeviceActivityEvent.Name, activity: DeviceActivityName) {
//     super.eventDidReachThreshold(event, activity: activity)
//     // 触发限制
//   }
// }
