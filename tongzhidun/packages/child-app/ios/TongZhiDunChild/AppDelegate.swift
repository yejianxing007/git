import UIKit
import React
import React_RCTAppDelegate
import BackgroundTasks

@main
class AppDelegate: RCTAppDelegate {
    override func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
#if canImport(AMapFoundationKit)
        if let amapKey = RNCConfig.env(for: "AMAP_IOS_KEY"), !amapKey.isEmpty {
            AMapServices.shared().apiKey = amapKey
        }
#endif

        self.moduleName = "TongZhiDunChild"
        self.initialProps = [:]

        // 注册后台任务
        registerBackgroundTasks()

        // 注册通知
        registerNotifications()

        return super.application(application, didFinishLaunchingWithOptions: launchOptions)
    }

    override func bundleURL() -> URL? {
        #if DEBUG
            return RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
        #else
            return Bundle.main.url(forResource: "main", withExtension: "jsbundle")
        #endif
    }

    // MARK: - 后台任务注册

    private func registerBackgroundTasks() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: "com.tongzhidun.child.refresh", using: nil) { task in
            guard let refreshTask = task as? BGAppRefreshTask else { return }
            self.handleAppRefresh(refreshTask)
        }

        if #available(iOS 15.0, *) {
            BGTaskScheduler.shared.register(forTaskWithIdentifier: "com.tongzhidun.child.processing", using: nil) { task in
                guard let processingTask = task as? BGProcessingTask else { return }
                self.handleProcessing(processingTask)
            }
        }
    }

    private func handleAppRefresh(_ task: BGAppRefreshTask) {
        task.expirationHandler = {
            task.setTaskCompleted(success: false)
        }

        // 发送心跳到服务器
        sendHeartbeat()

        task.setTaskCompleted(success: true)

        // 安排下一次刷新
        let request = BGAppRefreshTaskRequest(identifier: "com.tongzhidun.child.refresh")
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    private func handleProcessing(_ task: BGProcessingTask) {
        task.expirationHandler = {
            task.setTaskCompleted(success: false)
        }

        sendHeartbeat()

        task.setTaskCompleted(success: true)

        let request = BGProcessingTaskRequest(identifier: "com.tongzhidun.child.processing")
        request.requiresNetworkConnectivity = true
        request.earliestBeginDate = Date(timeIntervalSinceNow: 30 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    private func sendHeartbeat() {
        guard let url = URL(string: "https://api.tongzhidun.com/api/device/heartbeat") else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 10
        URLSession.shared.dataTask(with: request).resume()
    }

    // MARK: - 通知注册

    private func registerNotifications() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in
            if let error = error {
                print("[TongZhiDun] 通知权限注册失败: \(error)")
            }
        }
    }
}
