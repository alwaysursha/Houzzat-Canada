#import <React/RCTBridgeModule.h>
#import <Security/Security.h>

static NSString *const HouzzatKeychainService = @"com.houzzat.pro.secure";

static NSMutableDictionary *HouzzatKeychainQuery(NSString *key) {
  NSMutableDictionary *query = [@{
    (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService: HouzzatKeychainService,
    (__bridge id)kSecAttrAccessible: (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
  } mutableCopy];
  if (key != nil) {
    query[(__bridge id)kSecAttrAccount] = key;
  }
  return query;
}

@interface SecureKeystoreBridge : NSObject <RCTBridgeModule>
@end

@implementation SecureKeystoreBridge

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

RCT_EXPORT_METHOD(getSecureItem:(NSString *)key
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (key.length == 0) {
    reject(@"SECURE_GET_FAILED", @"Missing key", nil);
    return;
  }
  NSMutableDictionary *query = HouzzatKeychainQuery(key);
  query[(__bridge id)kSecReturnData] = @YES;
  query[(__bridge id)kSecMatchLimit] = (__bridge id)kSecMatchLimitOne;
  CFTypeRef result = NULL;
  OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &result);
  if (status == errSecItemNotFound) {
    resolve(nil);
    return;
  }
  if (status != errSecSuccess || result == NULL) {
    reject(@"SECURE_GET_FAILED", @"Failed to retrieve from iOS Keychain", nil);
    return;
  }
  NSData *data = (__bridge_transfer NSData *)result;
  NSString *value = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
  resolve(value);
}

RCT_EXPORT_METHOD(setSecureItem:(NSString *)key
                  value:(NSString *)value
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (key.length == 0 || value == nil) {
    reject(@"SECURE_SET_FAILED", @"Missing key or value", nil);
    return;
  }
  NSData *data = [value dataUsingEncoding:NSUTF8StringEncoding];
  if (data == nil) {
    reject(@"SECURE_SET_FAILED", @"Value is not valid text", nil);
    return;
  }
  NSMutableDictionary *query = HouzzatKeychainQuery(key);
  NSDictionary *update = @{(__bridge id)kSecValueData: data};
  OSStatus status = SecItemUpdate((__bridge CFDictionaryRef)query, (__bridge CFDictionaryRef)update);
  if (status == errSecItemNotFound) {
    query[(__bridge id)kSecValueData] = data;
    status = SecItemAdd((__bridge CFDictionaryRef)query, NULL);
  }
  if (status != errSecSuccess) {
    reject(@"SECURE_SET_FAILED", @"Failed to write to iOS Keychain", nil);
    return;
  }
  resolve(nil);
}

RCT_EXPORT_METHOD(removeSecureItem:(NSString *)key
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (key.length == 0) {
    reject(@"SECURE_REMOVE_FAILED", @"Missing key", nil);
    return;
  }
  OSStatus status = SecItemDelete((__bridge CFDictionaryRef)HouzzatKeychainQuery(key));
  if (status != errSecSuccess && status != errSecItemNotFound) {
    reject(@"SECURE_REMOVE_FAILED", @"Failed to remove from iOS Keychain", nil);
    return;
  }
  resolve(nil);
}

RCT_EXPORT_METHOD(clearSecureItems:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  OSStatus status = SecItemDelete((__bridge CFDictionaryRef)HouzzatKeychainQuery(nil));
  if (status != errSecSuccess && status != errSecItemNotFound) {
    reject(@"SECURE_CLEAR_FAILED", @"Failed to clear iOS Keychain", nil);
    return;
  }
  resolve(nil);
}

@end
