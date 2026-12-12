#import <React/RCTBridgeModule.h>
#import <UIKit/UIKit.h>

@interface HouzzatProPrint : NSObject <RCTBridgeModule>
@end

@implementation HouzzatProPrint

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

- (UIViewController *)presenter
{
  UIWindow *window = nil;
  for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
    if (![scene isKindOfClass:[UIWindowScene class]]) continue;
    for (UIWindow *candidate in ((UIWindowScene *)scene).windows) {
      if (candidate.isKeyWindow) window = candidate;
    }
  }
  UIViewController *controller = window.rootViewController;
  while (controller.presentedViewController) controller = controller.presentedViewController;
  return controller;
}

RCT_EXPORT_METHOD(printHtml:(NSString *)title
                  html:(NSString *)html
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (html.length == 0) {
    reject(@"PRINT_FAILED", @"There is nothing to print.", nil);
    return;
  }
  UIViewController *presenter = [self presenter];
  if (!presenter) {
    reject(@"NO_ACTIVITY", @"Printing needs the open app screen.", nil);
    return;
  }
  UIMarkupTextPrintFormatter *formatter = [[UIMarkupTextPrintFormatter alloc] initWithMarkupText:html];
  UIPrintInteractionController *controller = UIPrintInteractionController.sharedPrintController;
  UIPrintInfo *info = [UIPrintInfo printInfo];
  info.outputType = UIPrintInfoOutputGeneral;
  info.jobName = title.length > 0 ? title : @"HouzzatPRO";
  controller.printInfo = info;
  controller.printFormatter = formatter;
  [controller presentAnimated:YES completionHandler:^(UIPrintInteractionController *printController, BOOL completed, NSError *error) {
    if (error) {
      reject(@"PRINT_FAILED", error.localizedDescription, error);
      return;
    }
    resolve(completed ? @YES : @NO);
  }];
}

@end
