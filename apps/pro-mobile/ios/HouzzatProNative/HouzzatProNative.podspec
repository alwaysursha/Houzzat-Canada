Pod::Spec.new do |s|
  s.name         = "HouzzatProNative"
  s.version      = "1.0.0"
  s.summary      = "Keychain, push, voice, PDF, print, and photo adapters for the HouzzatPRO React Native app."
  s.homepage     = "https://houzzatpro.com"
  s.license      = { :type => "Proprietary" }
  s.author       = "Houzzat"
  s.platforms    = { :ios => "15.1" }
  s.source       = { :path => "." }
  s.source_files = "*.m"
  s.frameworks   = "Security", "WebKit", "AVFoundation", "UserNotifications", "PhotosUI"
  s.dependency "React-Core"
  s.dependency "FirebaseCore", "11.15.0"
  s.dependency "FirebaseMessaging", "11.15.0"
end
