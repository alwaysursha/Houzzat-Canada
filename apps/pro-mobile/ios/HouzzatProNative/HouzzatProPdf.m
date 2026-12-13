#import <React/RCTBridgeModule.h>
#import <UIKit/UIKit.h>

@interface HouzzatProPdf : NSObject <RCTBridgeModule>
@end

@implementation HouzzatProPdf

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

- (NSURL *)writePdf:(NSString *)filename base64:(NSString *)base64 error:(NSError **)error
{
  NSString *safe = [[filename stringByReplacingOccurrencesOfString:@"[^a-zA-Z0-9._-]"
                                                          withString:@"-"
                                                             options:NSRegularExpressionSearch
                                                               range:NSMakeRange(0, filename.length)] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  if (safe.length == 0) safe = @"CMA.pdf";
  if (![safe.lowercaseString hasSuffix:@".pdf"]) safe = [safe stringByAppendingString:@".pdf"];
  NSData *bytes = [[NSData alloc] initWithBase64EncodedString:base64 options:NSDataBase64DecodingIgnoreUnknownCharacters];
  if (bytes.length < 5) {
    if (error) *error = [NSError errorWithDomain:@"HouzzatProPdf" code:1 userInfo:@{NSLocalizedDescriptionKey: @"PDF data is empty."}];
    return nil;
  }
  NSString *dir = [NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject
                   stringByAppendingPathComponent:@"cma-pdf"];
  [NSFileManager.defaultManager createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
  NSString *path = [dir stringByAppendingPathComponent:safe];
  if (![bytes writeToFile:path options:NSDataWritingAtomic error:error]) return nil;
  return [NSURL fileURLWithPath:path];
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

RCT_EXPORT_METHOD(savePdf:(NSString *)filename
                  base64:(NSString *)base64
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSError *error = nil;
  NSURL *url = [self writePdf:filename base64:base64 error:&error];
  if (!url) {
    reject(@"PDF_SAVE_FAILED", error.localizedDescription ?: @"Could not save the PDF.", error);
    return;
  }
  resolve(url.absoluteString);
}

RCT_EXPORT_METHOD(sharePdf:(NSString *)filename
                  base64:(NSString *)base64
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSError *error = nil;
  NSURL *url = [self writePdf:filename base64:base64 error:&error];
  if (!url) {
    reject(@"PDF_SHARE_FAILED", error.localizedDescription ?: @"Could not prepare the PDF.", error);
    return;
  }
  UIViewController *presenter = [self presenter];
  if (!presenter) {
    reject(@"PDF_SHARE_FAILED", @"Sharing needs the open app screen.", nil);
    return;
  }
  UIActivityViewController *activity = [[UIActivityViewController alloc] initWithActivityItems:@[url]
                                                                         applicationActivities:nil];
  activity.popoverPresentationController.sourceView = presenter.view;
  activity.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(presenter.view.bounds), CGRectGetMidY(presenter.view.bounds), 1, 1);
  [presenter presentViewController:activity animated:YES completion:^{
    resolve(url.absoluteString);
  }];
}

RCT_EXPORT_METHOD(printPdf:(NSString *)filename
                  base64:(NSString *)base64
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSError *error = nil;
  NSURL *url = [self writePdf:filename base64:base64 error:&error];
  if (!url) {
    reject(@"PRINT_FAILED", error.localizedDescription ?: @"Could not prepare the PDF.", error);
    return;
  }
  UIViewController *presenter = [self presenter];
  if (!presenter) {
    reject(@"NO_ACTIVITY", @"Printing needs the open app screen.", nil);
    return;
  }
  UIPrintInteractionController *controller = UIPrintInteractionController.sharedPrintController;
  UIPrintInfo *info = [UIPrintInfo printInfo];
  info.outputType = UIPrintInfoOutputGeneral;
  info.jobName = filename.length > 0 ? filename : @"HouzzatPRO";
  controller.printInfo = info;
  controller.printingItem = url;
  [controller presentAnimated:YES completionHandler:^(UIPrintInteractionController *printController, BOOL completed, NSError *printError) {
    if (printError) {
      reject(@"PRINT_FAILED", printError.localizedDescription, printError);
      return;
    }
    resolve(completed ? @YES : @NO);
  }];
}

@end
