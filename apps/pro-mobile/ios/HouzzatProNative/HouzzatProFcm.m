#import <React/RCTEventEmitter.h>
#import <UIKit/UIKit.h>
#import <UserNotifications/UserNotifications.h>

#if __has_include(<FirebaseMessaging/FirebaseMessaging.h>)
#import <FirebaseCore/FirebaseCore.h>
#import <FirebaseMessaging/FirebaseMessaging.h>
#define HOUZZAT_HAS_FIREBASE 1
#endif

static NSString *const HouzzatPushOpened = @"houzzatpro_fcm_opened";
static NSDictionary *HouzzatPendingOpen;
static __weak RCTEventEmitter *HouzzatPushEmitter;

static NSString *HouzzatString(id value) {
  return [value isKindOfClass:[NSString class]] ? value : @"";
}

static NSDictionary *HouzzatOpenPayload(NSDictionary *userInfo) {
  if (![userInfo isKindOfClass:[NSDictionary class]]) return nil;
  NSDictionary *data = [userInfo[@"data"] isKindOfClass:[NSDictionary class]] ? userInfo[@"data"] : userInfo;
  NSString *href = HouzzatString(data[@"href"]);
  NSString *type = HouzzatString(data[@"type"]);
  NSString *leadId = HouzzatString(data[@"leadId"]);
  if (href.length == 0 && type.length == 0 && leadId.length == 0) return nil;
  return @{
    @"href": href,
    @"type": type,
    @"leadId": leadId,
    @"conversationId": HouzzatString(data[@"conversationId"]),
    @"messageId": HouzzatString(data[@"messageId"]),
  };
}

static void HouzzatRememberOpen(NSDictionary *userInfo) {
  NSDictionary *payload = HouzzatOpenPayload(userInfo);
  if (!payload) return;
  HouzzatPendingOpen = payload;
  RCTEventEmitter *emitter = HouzzatPushEmitter;
  if (emitter.bridge) {
    [emitter sendEventWithName:HouzzatPushOpened body:payload];
  }
}

void HouzzatProPushInstall(void);
void HouzzatProPushCaptureUserInfo(NSDictionary *userInfo);
void HouzzatProPushDidRegisterDeviceToken(NSData *deviceToken);

static BOOL HouzzatFirebaseReady(void) {
#ifdef HOUZZAT_HAS_FIREBASE
  NSString *plistPath = [NSBundle.mainBundle pathForResource:@"GoogleService-Info" ofType:@"plist"];
  if (plistPath.length == 0) return NO;
  NSDictionary *plist = [NSDictionary dictionaryWithContentsOfFile:plistPath];
  NSString *expected = [plist[@"BUNDLE_ID"] isKindOfClass:[NSString class]] ? plist[@"BUNDLE_ID"] : @"";
  NSString *actual = NSBundle.mainBundle.bundleIdentifier ?: @"";
  if (expected.length == 0 || ![expected isEqualToString:actual]) return NO;
  if ([FIRApp defaultApp] == nil) {
    [FIRApp configure];
  }
  return [FIRApp defaultApp] != nil;
#else
  return NO;
#endif
}

@interface HouzzatProPushDelegate : NSObject <UNUserNotificationCenterDelegate>
@end

@implementation HouzzatProPushDelegate

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler
{
  completionHandler(UNNotificationPresentationOptionBanner |
                    UNNotificationPresentationOptionList |
                    UNNotificationPresentationOptionSound);
}

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
didReceiveNotificationResponse:(UNNotificationResponse *)response
         withCompletionHandler:(void (^)(void))completionHandler
{
  HouzzatRememberOpen(response.notification.request.content.userInfo);
  completionHandler();
}

@end

static HouzzatProPushDelegate *HouzzatPushDelegate;

void HouzzatProPushInstall(void) {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    HouzzatPushDelegate = [HouzzatProPushDelegate new];
    UNUserNotificationCenter.currentNotificationCenter.delegate = HouzzatPushDelegate;
  });
}

void HouzzatProPushCaptureUserInfo(NSDictionary *userInfo) {
  HouzzatRememberOpen(userInfo);
}

void HouzzatProPushDidRegisterDeviceToken(NSData *deviceToken) {
#ifdef HOUZZAT_HAS_FIREBASE
  if (deviceToken.length == 0 || !HouzzatFirebaseReady()) return;
  [FIRMessaging messaging].APNSToken = deviceToken;
#else
  (void)deviceToken;
#endif
}

@interface HouzzatProFcm : RCTEventEmitter
@end

@implementation HouzzatProFcm

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

- (instancetype)init
{
  self = [super init];
  if (self) {
    HouzzatPushEmitter = self;
    HouzzatProPushInstall();
  }
  return self;
}

- (NSArray<NSString *> *)supportedEvents
{
  return @[@"houzzatpro_fcm_token", HouzzatPushOpened];
}

RCT_EXPORT_METHOD(ensureProAlertsChannel:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  UNUserNotificationCenter *center = UNUserNotificationCenter.currentNotificationCenter;
  [center getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *settings) {
    dispatch_async(dispatch_get_main_queue(), ^{
      UNAuthorizationStatus status = settings.authorizationStatus;
      if (status == UNAuthorizationStatusDenied) {
        resolve(@NO);
        return;
      }
      if (status == UNAuthorizationStatusAuthorized ||
          status == UNAuthorizationStatusProvisional ||
          status == UNAuthorizationStatusEphemeral) {
        [UIApplication.sharedApplication registerForRemoteNotifications];
        resolve(@YES);
        return;
      }
      UNAuthorizationOptions options = UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge;
      [center requestAuthorizationWithOptions:options completionHandler:^(BOOL granted, NSError *error) {
        if (error) {
          reject(@"PUSH_PERMISSION_FAILED", error.localizedDescription, error);
          return;
        }
        if (granted) {
          dispatch_async(dispatch_get_main_queue(), ^{
            [UIApplication.sharedApplication registerForRemoteNotifications];
          });
        }
        resolve(granted ? @YES : @NO);
      }];
    });
  }];
}

RCT_EXPORT_METHOD(getToken:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
#ifndef HOUZZAT_HAS_FIREBASE
  reject(
    @"PUSH_UNCONFIGURED",
    @"The iOS Firebase Messaging SDK is not linked.",
    nil
  );
  return;
#else
  if (!HouzzatFirebaseReady()) {
    reject(
      @"PUSH_UNCONFIGURED",
      @"This build has no matching iOS Firebase configuration for its bundle identifier.",
      nil
    );
    return;
  }
  [[FIRMessaging messaging] tokenWithCompletion:^(NSString *token, NSError *error) {
    if (error || token.length < 16) {
      reject(@"TOKEN_FAILED", error.localizedDescription ?: @"Firebase did not return a registration token.", error);
      return;
    }
    resolve(token);
  }];
#endif
}

RCT_EXPORT_METHOD(getInitialNotification:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSDictionary *pending = HouzzatPendingOpen;
  HouzzatPendingOpen = nil;
  resolve(pending ?: (id)kCFNull);
}

RCT_EXPORT_METHOD(deliverSyntheticOpen:(NSDictionary *)payload
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (![payload isKindOfClass:[NSDictionary class]]) {
    reject(@"PUSH_PAYLOAD", @"A notification payload is required.", nil);
    return;
  }
  HouzzatRememberOpen(payload);
  resolve(@YES);
}

@end
