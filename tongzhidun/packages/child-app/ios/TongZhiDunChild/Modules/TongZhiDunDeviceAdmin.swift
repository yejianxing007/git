import Foundation
import FamilyControls

/// 童之盾 — iOS 设备管理
///
/// 对应 Android 的 DeviceAdminReceiver。
/// iOS 15+ 使用 FamilyControls 框架实现家长控制授权。
///
/// FamilyControls 提供：
///  - 应用使用限制（时间限制、类别限制）
///  - 应用使用报告
///  - 阻止应用安装/购买
///
/// 授权流程：
///  1. 请求 AuthorizationCenter.shared.requestAuthorization
///  2. 弹出系统授权对话框
///  3. 家长输入屏幕使用时间密码确认
@available(iOS 15.0, *)
final class TongZhiDunDeviceAdmin {

  private let authCenter = AuthorizationCenter.shared

  var isAuthorized: Bool {
    return authCenter.authorizationStatus == .approved
  }

  func requestAuthorization(completion: @escaping (Bool) -> Void) {
    if isAuthorized {
      completion(true)
      return
    }

    Task {
      do {
        try await authCenter.requestAuthorization(for: .child)
        completion(authCenter.authorizationStatus == .approved)
      } catch {
        print("[TongZhiDun] FamilyControls 授权失败: \(error)")
        completion(false)
      }
    }
  }

  /// 撤销授权（解除绑定时调用）
  func revokeAuthorization() {
    // FamilyControls 没有提供撤销授权的公开 API
    // 用户需要在 设置 → 屏幕使用时间 → 应用限制 中手动撤销
  }

  /// 检查特定 Shield（应用限制）是否激活
  func fetchShieldStatus(for application: Application) {
    // ShieldManager 可用来查询和设置限制
  }
}
