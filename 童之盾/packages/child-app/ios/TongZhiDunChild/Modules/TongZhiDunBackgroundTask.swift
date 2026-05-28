import UIKit
import BackgroundTasks
import UserNotifications

/// 童之盾 — iOS 后台任务管理器
///
/// 对应 Android 的 ForegroundService。
/// iOS 使用 BGTaskScheduler 代替前台常驻服务。
/// 同时管理本地通知作为"前台通知"的替代。
final class TongZhiDunBackgroundTask {

  private let appRefreshId = "com.tongzhidun.child.refresh"
  private let processingId = "com.tongzhidun.child.processing"
  private let locationId = "com.tongzhidun.child.location"

  // MARK: - 任务注册

  func registerBackgroundTasks() {
    BGTaskScheduler.shared.register(forTaskWithIdentifier: appRefreshId, using: nil) { task in
      self.handleAppRefresh(task as! BGAppRefreshTask)
    }

    if #available(iOS 15.0, *) {
      BGTaskScheduler.shared.register(forTaskWithIdentifier: processingId, using: nil) { task in
        self.handleProcessing(task as! BGProcessingTask)
      }
    }
  }

  func scheduleAppRefresh() {
    let request = BGAppRefreshTaskRequest(identifier: appRefreshId)
    request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60) // 最少 15 分钟
    do {
      try BGTaskScheduler.shared.submit(request)
    } catch {
      print("[TongZhiDun] 无法提交 AppRefresh 任务: \(error)")
    }
  }

  func scheduleProcessing() {
    guard #available(iOS 15.0, *) else { return }

    let request = BGProcessingTaskRequest(identifier: processingId)
    request.requiresNetworkConnectivity = true
    request.requiresExternalPower = false
    request.earliestBeginDate = Date(timeIntervalSinceNow: 30 * 60)
    do {
      try BGTaskScheduler.shared.submit(request)
    } catch {
      print("[TongZhiDun] 无法提交 Processing 任务: \(error)")
    }
  }

  func cancelAllTasks() {
    BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: appRefreshId)
    BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: processingId)
  }

  // MARK: - 任务处理

  private func handleAppRefresh(_ task: BGAppRefreshTask) {
    // 执行后台刷新逻辑（上报心跳到服务器）
    task.expirationHandler = {
      // 超时取消
    }

    // 发送服务器心跳
    sendHeartbeat()

    task.setTaskCompleted(success: true)
    scheduleAppRefresh() // 安排下一次刷新
  }

  private func handleProcessing(_ task: BGProcessingTask) {
    task.expirationHandler = {
      // 超时取消
    }

    sendHeartbeat()

    task.setTaskCompleted(success: true)
    scheduleProcessing()
  }

  private func sendHeartbeat() {
    // 通过 URLSession 发送心跳请求到后端
    guard let url = URL(string: "https://api.tongzhidun.com/api/device/heartbeat") else { return }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.timeoutInterval = 10
    URLSession.shared.dataTask(with: request).resume()
  }

  // MARK: - 前台通知（Foreground Notification）

  private var notificationTimer: Timer?

  func startForegroundNotification() {
    let content = UNMutableNotificationContent()
    content.title = "童之盾 守护中"
    content.body = "正在后台守护，保护孩子数字安全"
    content.sound = nil
    content.categoryIdentifier = "tzd_foreground"

    let request = UNNotificationRequest(
      identifier: "tzd_foreground",
      content: content,
      trigger: nil // 立即显示
    )
    UNUserNotificationCenter.current().add(request) { error in
      if let error = error {
        print("[TongZhiDun] 通知发送失败: \(error)")
      }
    }
  }

  func stopForegroundNotification() {
    UNUserNotificationCenter.current().removeDeliveredNotifications(
      withIdentifiers: ["tzd_foreground"])
    UNUserNotificationCenter.current().removePendingNotificationRequests(
      withIdentifiers: ["tzd_foreground"])
  }
}
