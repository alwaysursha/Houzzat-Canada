#import "AppDelegate.h"

#import <React/RCTBundleURLProvider.h>
#import <UserNotifications/UserNotifications.h>

#ifdef __cplusplus
extern "C" {
#endif
void HouzzatProPushInstall(void);
void HouzzatProPushCaptureUserInfo(NSDictionary *userInfo);
void HouzzatProPushDidRegisterDeviceToken(NSData *deviceToken);
#ifdef __cplusplus
}
#endif

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
  self.moduleName = @"HouzzatPro";
  // You can add your custom initial props in the dictionary below.
  // They will be passed down to the ViewController used by React Native.
  self.initialProps = @{};
  self.launchOptions = launchOptions;
  // iOS 26+ requires a UIScene. The window is attached in the scene delegate below.
  self.automaticallyLoadReactNativeWindow = NO;
  HouzzatProPushInstall();
  NSDictionary *launchPush = launchOptions[UIApplicationLaunchOptionsRemoteNotificationKey];
  if ([launchPush isKindOfClass:[NSDictionary class]]) {
    HouzzatProPushCaptureUserInfo(launchPush);
  }

  return [super application:application didFinishLaunchingWithOptions:launchOptions];
}

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
                 options:(UISceneConnectionOptions *)connectionOptions
{
  if (![scene isKindOfClass:[UIWindowScene class]]) {
    return;
  }

  AppDelegate *appDelegate = (AppDelegate *)UIApplication.sharedApplication.delegate;
  if (appDelegate.window != nil) {
    return;
  }

  UIView *rootView = [appDelegate.rootViewFactory viewWithModuleName:appDelegate.moduleName
                                                   initialProperties:appDelegate.initialProps
                                                       launchOptions:appDelegate.launchOptions];
  appDelegate.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
  UIViewController *rootViewController = [UIViewController new];
  rootViewController.view = rootView;
  appDelegate.window.rootViewController = rootViewController;
  [appDelegate.window makeKeyAndVisible];
  if (connectionOptions.notificationResponse) {
    HouzzatProPushCaptureUserInfo(connectionOptions.notificationResponse.notification.request.content.userInfo);
  }
}

- (void)application:(UIApplication *)application
    didRegisterForRemoteNotificationsWithDeviceToken:(NSData *)deviceToken
{
  HouzzatProPushDidRegisterDeviceToken(deviceToken);
}

- (void)application:(UIApplication *)application
    didFailToRegisterForRemoteNotificationsWithError:(NSError *)error
{
}

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}

- (NSURL *)bundleURL
{
#if DEBUG
  // Metro is optional. Set USE_METRO=1 (simctl: SIMCTL_CHILD_USE_METRO=1) to load from the packager.
  if ([NSProcessInfo.processInfo.environment[@"USE_METRO"] isEqualToString:@"1"]) {
    return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
  }
#endif
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
}

@end
