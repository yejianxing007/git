#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

/// ObjC Bridge — 将 Swift TongZhiDunBackgroundModule 暴露给 React Native
@interface RCT_EXTERN_MODULE(TongZhiDunBackground, NSObject)

// 后台服务
RCT_EXTERN_METHOD(startForegroundService:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(stopForegroundService:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(startBackgroundTask:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(stopBackgroundTask:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)

// 应用监控
RCT_EXTERN_METHOD(startAppMonitor:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(getCurrentForegroundApp:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)

// 应用管控
RCT_EXTERN_METHOD(applyRule:(NSString *)ruleJson resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(showOverlay:(NSString *)message resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(hideOverlay:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(lockScreen:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)

// 防卸载 & 图标隐藏
RCT_EXTERN_METHOD(hideAppIcon:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(restoreAppIcon:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(registerUninstallListener:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)

// 设备管理
RCT_EXTERN_METHOD(isDeviceAdminActive:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(requestDeviceAdmin:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)

// 权限检查
RCT_EXTERN_METHOD(hasUsageStatsPermission:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(requestUsageStatsPermission:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(canDrawOverlays:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(requestOverlayPermission:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)

// 定位
RCT_EXTERN_METHOD(requestLocation:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(startContinuousLocation:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(stopContinuousLocation:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)

// Event emitter
RCT_EXTERN_METHOD(addListener:(NSString *)eventName)
RCT_EXTERN_METHOD(removeListeners:(double)count)

@end
