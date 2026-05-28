import CoreLocation
import UIKit

/// 童之盾 — iOS 定位管理器
///
/// 提供单次定位 + 后台持续定位能力。
/// 对应 Android 的 LocationManager + LocationListener。
final class TongZhiDunLocationManager: NSObject {

  private let manager = CLLocationManager()
  private var singleCompletion: ((Result<CLLocation, Error>) -> Void)?
  private var continuousHandler: ((CLLocation) -> Void)?

  override init() {
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyBest
    manager.distanceFilter = 10 // 每 10 米更新一次
    manager.allowsBackgroundLocationUpdates = true
    manager.pausesLocationUpdatesAutomatically = false
    manager.showsBackgroundLocationIndicator = true
  }

  func requestSingleLocation(completion: @escaping (Result<CLLocation, Error>) -> Void) {
    singleCompletion = completion
    let status = manager.authorizationStatus

    switch status {
    case .notDetermined:
      manager.requestAlwaysAuthorization()
      // 授权结果在 delegate 中处理，重新请求
      DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak self] in
        if self?.manager.authorizationStatus == .authorizedAlways ||
           self?.manager.authorizationStatus == .authorizedWhenInUse {
          self?.manager.requestLocation()
        } else {
          completion(.failure(NSError(domain: "TongZhiDun", code: -1,
            userInfo: [NSLocalizedDescriptionKey: "定位权限未授予"])))
        }
      }
    case .authorizedWhenInUse, .authorizedAlways:
      manager.requestLocation()
    case .denied, .restricted:
      completion(.failure(NSError(domain: "TongZhiDun", code: -2,
        userInfo: [NSLocalizedDescriptionKey: "定位权限被拒绝"])))
    @unknown default:
      manager.requestAlwaysAuthorization()
      completion(.failure(NSError(domain: "TongZhiDun", code: -3,
        userInfo: [NSLocalizedDescriptionKey: "未知授权状态"])))
    }
  }

  func startContinuousUpdates(handler: @escaping (CLLocation) -> Void) {
    continuousHandler = handler
    manager.startUpdatingLocation()
  }

  func stopContinuousUpdates() {
    continuousHandler = nil
    manager.stopUpdatingLocation()
  }
}

extension TongZhiDunLocationManager: CLLocationManagerDelegate {

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard let location = locations.last else { return }

    if let single = singleCompletion {
      singleCompletion = nil
      single(.success(location))
    }

    if let continuous = continuousHandler {
      continuous(location)
    }
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    singleCompletion?(.failure(error))
    singleCompletion = nil
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    switch manager.authorizationStatus {
    case .authorizedWhenInUse, .authorizedAlways:
      // 权限已授予，如果有等待中的单次请求则执行
      if singleCompletion != nil {
        manager.requestLocation()
      }
    case .denied, .restricted:
      singleCompletion?(.failure(NSError(domain: "TongZhiDun", code: -2,
        userInfo: [NSLocalizedDescriptionKey: "定位权限被拒绝"])))
      singleCompletion = nil
    default:
      break
    }
  }
}
