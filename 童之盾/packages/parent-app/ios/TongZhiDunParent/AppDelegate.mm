#import "AppDelegate.h"

#import <React/RCTBundleURLProvider.h>
#import "RNCConfig.h"
#import <UserNotifications/UserNotifications.h>

#if __has_include(<AMapFoundationKit/AMapFoundationKit.h>)
#import <AMapFoundationKit/AMapFoundationKit.h>
#endif

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
#if __has_include(<AMapFoundationKit/AMapFoundationKit.h>)
  NSString *amapKey = [RNCConfig envFor:@"AMAP_IOS_KEY"];
  if (amapKey.length > 0) {
    [AMapServices sharedServices].apiKey = amapKey;
  }
#endif

  self.moduleName = @"TongZhiDunParent";
  self.initialProps = @{};

  // 注册远程推送通知（接收孩子端告警）
  [self registerNotifications];

  return [super application:application didFinishLaunchingWithOptions:launchOptions];
}

- (void)registerNotifications {
  UNUserNotificationCenter *center = [UNUserNotificationCenter currentNotificationCenter];
  [center requestAuthorizationWithOptions:(UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge)
                        completionHandler:^(BOOL granted, NSError * _Nullable error) {
    if (error) {
      NSLog(@"[TongZhiDun] 通知注册失败: %@", error);
    }
  }];
  [[UIApplication sharedApplication] registerForRemoteNotifications];
}

// MARK: - 远程推送

- (void)application:(UIApplication *)application didRegisterForRemoteNotificationsWithDeviceToken:(NSData *)deviceToken {
  // 将 deviceToken 发送到后端服务器以接收推送
  // TODO: 调用后端 API 上传 deviceToken
  const unsigned char *tokenBytes = (const unsigned char *)deviceToken.bytes;
  NSMutableString *token = [NSMutableString string];
  for (NSUInteger i = 0; i < deviceToken.length; i++) {
    [token appendFormat:@"%02x", tokenBytes[i]];
  }
  NSLog(@"[TongZhiDun] 推送 token: %@", token);
}

- (void)application:(UIApplication *)application didFailToRegisterForRemoteNotificationsWithError:(NSError *)error {
  NSLog(@"[TongZhiDun] 推送注册失败: %@", error);
}

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}

- (NSURL *)bundleURL
{
#if DEBUG
  return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
#else
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
#endif
}

@end
