#import <React/RCTBridgeModule.h>
#import <WebKit/WebKit.h>

static NSString *const HouzzatInstallDefaults = @"houzzat_pro_rn_install";
static NSString *const HouzzatWebViewJarReset = @"webview_jar_reset";

@interface HouzzatProVariant : NSObject <RCTBridgeModule>
@end

@implementation HouzzatProVariant

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (dispatch_queue_t)methodQueue
{
  // WKWebsiteDataStore initialization traps when it runs off the main thread.
  return dispatch_get_main_queue();
}

- (NSDictionary *)constantsToExport
{
#ifdef DEBUG
  return @{
    @"devFlavor": @YES,
    @"perfLogs": @YES,
    @"appName": @"HouzzatPRO Staging",
    @"stagingWebOrigin": @"https://houzzat-vercel-test-git-feat-cma-studio-v2-houzzat.vercel.app",
  };
#else
  return @{
    @"devFlavor": @YES,
    @"perfLogs": @YES,
    @"appName": @"HouzzatPRO",
    @"stagingWebOrigin": @"",
  };
#endif
}

RCT_EXPORT_METHOD(consumeLegacyWebSessionReset:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [NSUserDefaults standardUserDefaults];
  if ([defaults boolForKey:HouzzatWebViewJarReset]) {
    resolve(@NO);
    return;
  }
  NSSet *types = [WKWebsiteDataStore allWebsiteDataTypes];
  [[WKWebsiteDataStore defaultDataStore] removeDataOfTypes:types
                                             modifiedSince:[NSDate dateWithTimeIntervalSince1970:0]
                                         completionHandler:^{
    [defaults setBool:YES forKey:HouzzatWebViewJarReset];
    resolve(@YES);
  }];
}

@end
