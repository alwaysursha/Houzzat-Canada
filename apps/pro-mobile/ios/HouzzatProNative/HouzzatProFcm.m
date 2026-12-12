#import <React/RCTEventEmitter.h>
#import <UIKit/UIKit.h>
#import <UserNotifications/UserNotifications.h>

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
    UNAuthorizationStatus status = settings.authorizationStatus;
    if (status == UNAuthorizationStatusDenied) {
      resolve(@NO);
      return;
    }
    if (status == UNAuthorizationStatusAuthorized ||
        status == UNAuthorizationStatusProvisional ||
        status == UNAuthorizationStatusEphemeral) {
      dispatch_async(dispatch_get_main_queue(), ^{
        [UIApplication.sharedApplication registerForRemoteNotifications];
      });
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
  }];
}

RCT_EXPORT_METHOD(getToken:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *plist = [NSBundle.mainBundle pathForResource:@"GoogleService-Info" ofType:@"plist"];
  if (plist.length == 0) {
    reject(
      @"PUSH_UNCONFIGURED",
      @"This build has no iOS Firebase configuration for its bundle identifier.",
      nil
    );
    return;
  }
  reject(
    @"PUSH_UNCONFIGURED",
    @"The iOS Firebase SDK is not linked. Add it only after the development app is registered.",
    nil
  );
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
