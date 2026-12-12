#import <React/RCTBridgeModule.h>
#import <React/RCTUtils.h>
#import <PhotosUI/PhotosUI.h>

static const NSUInteger HouzzatPhotoMaxBytes = 5 * 1024 * 1024;
static const CGFloat HouzzatPortraitWidth = 1200;
static const CGFloat HouzzatPortraitHeight = 1600;

@interface HouzzatProPhoto : NSObject <RCTBridgeModule, PHPickerViewControllerDelegate>
@end

@implementation HouzzatProPhoto {
  RCTPromiseResolveBlock _pickResolve;
  RCTPromiseRejectBlock _pickReject;
}

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

- (NSString *)cacheDirectory
{
  return NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject;
}

- (NSString *)portraitPath
{
  NSString *dir = NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, YES).firstObject;
  [NSFileManager.defaultManager createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
  return [dir stringByAppendingPathComponent:@"houzzat-self-portrait.jpg"];
}

- (NSString *)cacheFile:(NSString *)path
{
  if (path.length == 0) return nil;
  NSString *raw = [path hasPrefix:@"file://"] ? [path substringFromIndex:7] : path;
  NSString *resolved = raw.stringByResolvingSymlinksInPath;
  NSString *cache = self.cacheDirectory.stringByResolvingSymlinksInPath;
  NSString *prefix = [cache hasSuffix:@"/"] ? cache : [cache stringByAppendingString:@"/"];
  if (![resolved hasPrefix:prefix]) return nil;
  BOOL isDir = NO;
  if (![NSFileManager.defaultManager fileExistsAtPath:resolved isDirectory:&isDir] || isDir) return nil;
  return resolved;
}

- (NSData *)jpegFromImageData:(NSData *)data
{
  UIImage *image = [UIImage imageWithData:data];
  if (!image) return nil;
  CGSize size = image.size;
  if (size.width < 1 || size.height < 1) return nil;
  UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
  format.scale = 1;
  format.opaque = YES;
  UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:size format:format];
  UIImage *flat = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
    [image drawInRect:CGRectMake(0, 0, size.width, size.height)];
  }];
  return UIImageJPEGRepresentation(flat, 0.92);
}

RCT_EXPORT_METHOD(pick:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (_pickResolve) {
    reject(@"BUSY", @"A photo selection is already open.", nil);
    return;
  }
  UIViewController *presenter = RCTPresentedViewController();
  if (!presenter) {
    reject(@"NO_ACTIVITY", @"Photo selection needs the open app screen.", nil);
    return;
  }
  _pickResolve = resolve;
  _pickReject = reject;
  PHPickerConfiguration *configuration = [[PHPickerConfiguration alloc] init];
  configuration.filter = PHPickerFilter.imagesFilter;
  configuration.selectionLimit = 1;
  PHPickerViewController *picker = [[PHPickerViewController alloc] initWithConfiguration:configuration];
  picker.delegate = self;
  [presenter presentViewController:picker animated:YES completion:nil];
}

- (void)picker:(PHPickerViewController *)picker didFinishPicking:(NSArray<PHPickerResult *> *)results
{
  RCTPromiseResolveBlock resolve = _pickResolve;
  RCTPromiseRejectBlock reject = _pickReject;
  _pickResolve = nil;
  _pickReject = nil;
  [picker dismissViewControllerAnimated:YES completion:nil];
  PHPickerResult *result = results.firstObject;
  if (!result || !resolve) {
    if (resolve) resolve((id)kCFNull);
    return;
  }
  NSItemProvider *provider = result.itemProvider;
  if (![provider canLoadObjectOfClass:[UIImage class]]) {
    reject(@"PICK_FAILED", @"Could not read the photo.", nil);
    return;
  }
  [provider loadDataRepresentationForTypeIdentifier:@"public.image" completionHandler:^(NSData *data, NSError *error) {
    dispatch_async(dispatch_get_main_queue(), ^{
      if (error || data.length == 0) {
        reject(@"PICK_FAILED", error.localizedDescription ?: @"Could not read the photo.", error);
        return;
      }
      if (data.length > HouzzatPhotoMaxBytes) {
        reject(@"TOO_LARGE", @"Photo must be 5 MB or smaller.", nil);
        return;
      }
      NSData *jpeg = [self jpegFromImageData:data];
      if (jpeg.length == 0 || jpeg.length > HouzzatPhotoMaxBytes) {
        reject(@"PICK_FAILED", @"Could not prepare the photo.", nil);
        return;
      }
      NSString *path = [self.cacheDirectory stringByAppendingPathComponent:
                        [NSString stringWithFormat:@"houzzat-portrait-%.0f.jpg", NSDate.date.timeIntervalSince1970 * 1000]];
      if (![jpeg writeToFile:path atomically:YES]) {
        reject(@"PICK_FAILED", @"Could not store the photo.", nil);
        return;
      }
      resolve(@{@"path": path, @"mimeType": @"image/jpeg"});
    });
  }];
}

RCT_EXPORT_METHOD(readBase64:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *file = [self cacheFile:path];
  if (!file) {
    reject(@"READ_FAILED", @"Photo file is missing.", nil);
    return;
  }
  NSData *data = [NSData dataWithContentsOfFile:file];
  if (data.length > HouzzatPhotoMaxBytes) {
    reject(@"TOO_LARGE", @"Photo must be 5 MB or smaller.", nil);
    return;
  }
  resolve([data base64EncodedStringWithOptions:0] ?: @"");
}

RCT_EXPORT_METHOD(readSize:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *file = [self cacheFile:path];
  UIImage *image = file ? [UIImage imageWithContentsOfFile:file] : nil;
  if (!image || image.size.width < 1 || image.size.height < 1) {
    reject(@"READ_FAILED", @"Could not read that photo.", nil);
    return;
  }
  resolve(@{
    @"width": @((int)llround(image.size.width * image.scale)),
    @"height": @((int)llround(image.size.height * image.scale)),
  });
}

RCT_EXPORT_METHOD(cropPortrait:(NSString *)path
                  focusX:(double)focusX
                  focusY:(double)focusY
                  focusW:(double)focusW
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *file = [self cacheFile:path];
  UIImage *source = file ? [UIImage imageWithContentsOfFile:file] : nil;
  CGFloat bmpW = source.size.width * source.scale;
  CGFloat bmpH = source.size.height * source.scale;
  if (!source || bmpW < 1 || bmpH < 1) {
    reject(@"CROP_FAILED", @"Photo file is missing.", nil);
    return;
  }
  CGFloat clampedX = MIN(1, MAX(0, focusX));
  CGFloat clampedY = MIN(1, MAX(0, focusY));
  CGFloat clampedW = MIN(1.2, MAX(0.08, focusW));
  CGFloat cx = clampedX * bmpW;
  CGFloat cy = clampedY * bmpH;
  CGFloat diameter = clampedW * bmpW;
  CGFloat scale = HouzzatPortraitWidth / diameter;
  CGFloat destCx = HouzzatPortraitWidth / 2.0;
  CGFloat destCy = HouzzatPortraitHeight / 2.0;
  CGRect destination = CGRectMake(destCx - cx * scale,
                                  destCy - cy * scale,
                                  bmpW * scale,
                                  bmpH * scale);
  UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
  format.scale = 1;
  format.opaque = YES;
  UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(HouzzatPortraitWidth, HouzzatPortraitHeight) format:format];
  UIImage *output = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
    [[UIColor whiteColor] setFill];
    UIRectFill(CGRectMake(0, 0, HouzzatPortraitWidth, HouzzatPortraitHeight));
    [source drawInRect:destination];
  }];
  NSData *jpeg = UIImageJPEGRepresentation(output, 0.92);
  if (jpeg.length == 0) {
    reject(@"CROP_FAILED", @"Could not prepare the photo.", nil);
    return;
  }
  NSString *dest = [self.cacheDirectory stringByAppendingPathComponent:
                    [NSString stringWithFormat:@"houzzat-portrait-crop-%.0f.jpg", NSDate.date.timeIntervalSince1970 * 1000]];
  if (![jpeg writeToFile:dest atomically:YES]) {
    reject(@"CROP_FAILED", @"Could not prepare the photo.", nil);
    return;
  }
  resolve(@{@"path": dest});
}

RCT_EXPORT_METHOD(persistPortrait:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *source = [self cacheFile:path];
  if (!source) {
    reject(@"SAVE_FAILED", @"Photo file is missing.", nil);
    return;
  }
  NSString *dest = [self portraitPath];
  [NSFileManager.defaultManager removeItemAtPath:dest error:nil];
  NSError *error = nil;
  if (![NSFileManager.defaultManager copyItemAtPath:source toPath:dest error:&error]) {
    reject(@"SAVE_FAILED", error.localizedDescription ?: @"Could not keep the photo.", error);
    return;
  }
  resolve(dest);
}

RCT_EXPORT_METHOD(savedPortrait:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *path = [self portraitPath];
  NSDictionary *attrs = [NSFileManager.defaultManager attributesOfItemAtPath:path error:nil];
  if ([attrs fileSize] > 0) resolve(path);
  else resolve((id)kCFNull);
}

RCT_EXPORT_METHOD(clearPortrait:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [NSFileManager.defaultManager removeItemAtPath:[self portraitPath] error:nil];
  resolve(@YES);
}

@end
