#import <React/RCTEventEmitter.h>
#import <AVFoundation/AVFoundation.h>

static const NSUInteger HouzzatVoiceMaxBytes = 5 * 1024 * 1024;
static const NSTimeInterval HouzzatVoiceMaxSeconds = 120;

@interface HouzzatProVoice : RCTEventEmitter
@end

@implementation HouzzatProVoice {
  AVAudioRecorder *_recorder;
  NSString *_recordPath;
  NSDate *_recordStarted;
  AVAudioPlayer *_player;
  NSString *_playbackPath;
  NSTimer *_progressTimer;
  NSTimer *_limitTimer;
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

- (instancetype)init
{
  self = [super init];
  if (self) {
    [[NSNotificationCenter defaultCenter] addObserver:self
                                             selector:@selector(audioInterrupted)
                                                 name:AVAudioSessionInterruptionNotification
                                               object:nil];
  }
  return self;
}

- (void)invalidate
{
  [[NSNotificationCenter defaultCenter] removeObserver:self];
  [self cancelRecordingInternal];
  [self stopPlaybackInternal:NO];
}

- (NSArray<NSString *> *)supportedEvents
{
  return @[@"HouzzatProVoiceProgress"];
}

- (NSString *)cacheDirectory
{
  return NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject;
}

- (NSString *)cachePath:(NSString *)path
{
  if (path.length == 0) return nil;
  NSString *raw = [path hasPrefix:@"file://"] ? [path substringFromIndex:7] : path;
  NSString *resolved = raw.stringByResolvingSymlinksInPath;
  NSString *cache = self.cacheDirectory.stringByResolvingSymlinksInPath;
  NSString *prefix = [cache hasSuffix:@"/"] ? cache : [cache stringByAppendingString:@"/"];
  if (![resolved hasPrefix:prefix] || ![[NSFileManager defaultManager] fileExistsAtPath:resolved]) return nil;
  return resolved;
}

- (void)emitProgressEnded:(BOOL)ended
{
  if (!self.bridge) return;
  NSTimeInterval position = _player.currentTime;
  NSTimeInterval duration = _player.duration;
  [self sendEventWithName:@"HouzzatProVoiceProgress" body:@{
    @"positionMs": @((int)llround(position * 1000.0)),
    @"durationMs": @((int)llround(MAX(0, duration) * 1000.0)),
    @"ended": @(ended),
  }];
}

- (void)audioInterrupted
{
  [self cancelRecordingInternal];
  [self stopPlaybackInternal:YES];
}

- (BOOL)activateSession:(NSString *)category
{
  AVAudioSession *session = AVAudioSession.sharedInstance;
  NSError *error = nil;
  if (![session setCategory:category error:&error]) return NO;
  return [session setActive:YES error:&error];
}

RCT_EXPORT_METHOD(startRecording:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [[AVAudioSession sharedInstance] requestRecordPermission:^(BOOL granted) {
    dispatch_async(dispatch_get_main_queue(), ^{
      if (!granted) {
        reject(@"MIC_DENIED", @"Microphone access is turned off.", nil);
        return;
      }
      [self cancelRecordingInternal];
      if (![self activateSession:AVAudioSessionCategoryPlayAndRecord]) {
        reject(@"AUDIO_FOCUS", @"Another app is using audio.", nil);
        return;
      }
      NSString *path = [self.cacheDirectory stringByAppendingPathComponent:
                        [NSString stringWithFormat:@"houzzat-voice-%.0f.m4a", NSDate.date.timeIntervalSince1970 * 1000]];
      NSDictionary *settings = @{
        AVFormatIDKey: @(kAudioFormatMPEG4AAC),
        AVSampleRateKey: @44100,
        AVNumberOfChannelsKey: @1,
        AVEncoderAudioQualityKey: @(AVAudioQualityHigh),
      };
      NSError *error = nil;
      AVAudioRecorder *recorder = [[AVAudioRecorder alloc] initWithURL:[NSURL fileURLWithPath:path]
                                                                settings:settings
                                                                   error:&error];
      if (!recorder || ![recorder prepareToRecord] || ![recorder record]) {
        reject(@"RECORD_FAILED", error.localizedDescription ?: @"Could not start recording.", error);
        return;
      }
      self->_recorder = recorder;
      self->_recordPath = path;
      self->_recordStarted = NSDate.date;
      self->_limitTimer = [NSTimer scheduledTimerWithTimeInterval:HouzzatVoiceMaxSeconds
                                                            target:self
                                                          selector:@selector(recordingLimitReached)
                                                          userInfo:nil
                                                           repeats:NO];
      resolve(path);
    });
  }];
}

- (void)recordingLimitReached
{
  [_recorder stop];
}

RCT_EXPORT_METHOD(stopRecording:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *path = _recordPath;
  NSDate *started = _recordStarted ?: NSDate.date;
  [_limitTimer invalidate];
  _limitTimer = nil;
  [_recorder stop];
  _recorder = nil;
  _recordPath = nil;
  NSDictionary *attrs = [NSFileManager.defaultManager attributesOfItemAtPath:path error:nil];
  unsigned long long bytes = [attrs fileSize];
  if (path.length == 0 || bytes == 0) {
    reject(@"RECORD_FAILED", @"Recording file is missing.", nil);
    return;
  }
  if (bytes > HouzzatVoiceMaxBytes) {
    [NSFileManager.defaultManager removeItemAtPath:path error:nil];
    reject(@"TOO_LARGE", @"Voice note must be 5 MB or smaller.", nil);
    return;
  }
  NSTimeInterval elapsed = [NSDate.date timeIntervalSinceDate:started];
  resolve(@{
    @"path": path,
    @"durationMs": @(MAX(0, elapsed) * 1000.0),
    @"byteSize": @(bytes),
  });
}

RCT_EXPORT_METHOD(cancelRecording:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self cancelRecordingInternal];
  resolve(@YES);
}

- (void)cancelRecordingInternal
{
  [_limitTimer invalidate];
  _limitTimer = nil;
  [_recorder stop];
  _recorder = nil;
  if (_recordPath) {
    [NSFileManager.defaultManager removeItemAtPath:_recordPath error:nil];
  }
  _recordPath = nil;
  _recordStarted = nil;
}

RCT_EXPORT_METHOD(writeCache:(NSString *)base64
                  extension:(NSString *)extension
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSData *bytes = [[NSData alloc] initWithBase64EncodedString:base64 options:NSDataBase64DecodingIgnoreUnknownCharacters];
  if (bytes.length == 0) {
    reject(@"WRITE_FAILED", @"Voice note data is empty.", nil);
    return;
  }
  if (bytes.length > HouzzatVoiceMaxBytes) {
    reject(@"TOO_LARGE", @"Voice note must be 5 MB or smaller.", nil);
    return;
  }
  if (_playbackPath) {
    [NSFileManager.defaultManager removeItemAtPath:_playbackPath error:nil];
  }
  NSString *path = [self.cacheDirectory stringByAppendingPathComponent:
                    [NSString stringWithFormat:@"houzzat-play-%.0f.m4a", NSDate.date.timeIntervalSince1970 * 1000]];
  if (![bytes writeToFile:path atomically:YES]) {
    reject(@"WRITE_FAILED", @"Could not store the voice note.", nil);
    return;
  }
  _playbackPath = path;
  resolve(path);
}

RCT_EXPORT_METHOD(play:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self stopPlaybackInternal:NO];
  if (![self activateSession:AVAudioSessionCategoryPlayback]) {
    reject(@"AUDIO_FOCUS", @"Another app is using audio.", nil);
    return;
  }
  NSError *error = nil;
  AVAudioPlayer *player = [[AVAudioPlayer alloc] initWithContentsOfURL:[NSURL fileURLWithPath:path] error:&error];
  if (!player || ![player prepareToPlay] || ![player play]) {
    reject(@"PLAY_FAILED", error.localizedDescription ?: @"Could not play this voice note.", error);
    return;
  }
  player.enableRate = YES;
  _player = player;
  _progressTimer = [NSTimer scheduledTimerWithTimeInterval:0.25
                                                     target:self
                                                   selector:@selector(progressTick)
                                                   userInfo:nil
                                                    repeats:YES];
  resolve(@YES);
}

- (void)progressTick
{
  if (!_player.playing) {
    if (_player && _player.currentTime >= _player.duration - 0.05) {
      [self stopPlaybackInternal:YES];
    }
    return;
  }
  [self emitProgressEnded:NO];
}

RCT_EXPORT_METHOD(setSpeed:(double)speed
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (!_player) {
    resolve(@NO);
    return;
  }
  float rate = 1;
  if (speed >= 1.75) rate = 2;
  else if (speed >= 1.25) rate = 1.5f;
  _player.enableRate = YES;
  _player.rate = rate;
  resolve(@YES);
}

RCT_EXPORT_METHOD(seekTo:(double)positionMs
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (!_player) {
    resolve(@NO);
    return;
  }
  _player.currentTime = MAX(0, positionMs) / 1000.0;
  [self emitProgressEnded:NO];
  resolve(@YES);
}

RCT_EXPORT_METHOD(pause:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [_player pause];
  resolve(@YES);
}

RCT_EXPORT_METHOD(resume:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (!_player) {
    resolve(@NO);
    return;
  }
  [_player play];
  resolve(@YES);
}

RCT_EXPORT_METHOD(stop:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self stopPlaybackInternal:YES];
  resolve(@YES);
}

- (void)stopPlaybackInternal:(BOOL)emitEnd
{
  [_progressTimer invalidate];
  _progressTimer = nil;
  if (emitEnd) [self emitProgressEnded:YES];
  [_player stop];
  _player = nil;
}

RCT_EXPORT_METHOD(readBase64:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *file = [self cachePath:path];
  if (!file) {
    reject(@"READ_FAILED", @"Recording file is missing.", nil);
    return;
  }
  NSData *data = [NSData dataWithContentsOfFile:file];
  if (data.length > HouzzatVoiceMaxBytes) {
    reject(@"TOO_LARGE", @"Voice note must be 5 MB or smaller.", nil);
    return;
  }
  resolve([data base64EncodedStringWithOptions:0] ?: @"");
}

RCT_EXPORT_METHOD(discard:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *file = [self cachePath:path];
  if (file) [NSFileManager.defaultManager removeItemAtPath:file error:nil];
  resolve(@YES);
}

RCT_EXPORT_METHOD(release:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self cancelRecordingInternal];
  [self stopPlaybackInternal:YES];
  resolve(@YES);
}

@end
