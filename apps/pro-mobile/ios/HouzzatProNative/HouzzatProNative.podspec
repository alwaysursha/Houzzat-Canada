Pod::Spec.new do |s|
  s.name         = "HouzzatProNative"
  s.version      = "1.0.0"
  s.summary      = "Keychain and app-variant adapters for the HouzzatPRO React Native app."
  s.homepage     = "https://houzzatpro.com"
  s.license      = { :type => "Proprietary" }
  s.author       = "Houzzat"
  s.platforms    = { :ios => "15.1" }
  s.source       = { :path => "." }
  s.source_files = "*.m"
  s.frameworks   = "Security", "WebKit"
  s.dependency "React-Core"
end
