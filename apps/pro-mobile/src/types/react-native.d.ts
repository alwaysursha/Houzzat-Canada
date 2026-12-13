/** Metro / React Native injects this global. */
declare const __DEV__: boolean;

declare module "react-native" {
  import * as React from "react";

  export interface StyleProp<T> {
    [key: string]: any;
  }

  export interface ViewStyle {
    [key: string]: any;
  }

  export interface TextStyle {
    [key: string]: any;
  }

  export const StyleSheet: {
    create<T extends Record<string, any>>(styles: T): T;
    absoluteFill: {
      position: "absolute";
      left: 0;
      right: 0;
      top: 0;
      bottom: 0;
    };
    absoluteFillObject: {
      position: "absolute";
      left: 0;
      right: 0;
      top: 0;
      bottom: 0;
    };
    hairlineWidth: number;
  };

  type AnimatedEnd = { finished: boolean };
  type AnimatedAnimation = {
    start: (callback?: (result: AnimatedEnd) => void) => void;
  };
  type AnimatedInterpolation = {
    interpolate: (config: {
      inputRange: number[];
      outputRange: number[] | string[];
    }) => AnimatedInterpolation;
  };

  export const Animated: {
    Value: new (value: number) => AnimatedInterpolation & {
      setValue: (value: number) => void;
    };
    timing: (value: unknown, config: unknown) => AnimatedAnimation;
    parallel: (animations: AnimatedAnimation[]) => AnimatedAnimation;
    event: (
      argMapping: unknown[],
      config?: { useNativeDriver?: boolean },
    ) => (event: unknown) => void;
    View: React.FC<{ style?: unknown; children?: React.ReactNode }>;
    ScrollView: React.ComponentType<any>;
  };

  export type ColorSchemeName = "light" | "dark" | null | undefined;

  export const Appearance: {
    getColorScheme(): ColorSchemeName;
    addChangeListener(
      listener: (preferences: { colorScheme: ColorSchemeName }) => void,
    ): { remove(): void };
  };

  export function useWindowDimensions(): {
    width: number;
    height: number;
    scale: number;
    fontScale: number;
  };

  export const NativeModules: {
    [key: string]: any;
    HouzzatProFcm?: {
      ensureProAlertsChannel(): Promise<boolean>;
      getToken(): Promise<string>;
      getInitialNotification(): Promise<{
        href?: string;
        type?: string;
        leadId?: string;
        conversationId?: string;
        messageId?: string;
      } | null>;
      addListener(eventName: string): void;
      removeListeners(count: number): void;
    };
    HouzzatProPdf?: {
      savePdf(filename: string, base64: string): Promise<string>;
      sharePdf(filename: string, base64: string): Promise<string>;
      printPdf(filename: string, base64: string): Promise<boolean>;
    };
    HouzzatProPrint?: {
      printHtml(title: string, html: string): Promise<boolean>;
    };
    HouzzatProWebSession?: {
      clear(): Promise<boolean>;
    };
    HouzzatProPlayUpdate?: {
      inspect(): Promise<{
        devFlavor?: boolean;
        installedFromPlay?: boolean;
        updateAvailable?: boolean;
        priority?: number;
      }>;
      start(mode: "flexible" | "immediate"): Promise<string>;
      setBusy(busy: boolean): void;
    };
    HouzzatProVariant?: {
      devFlavor?: boolean;
      perfLogs?: boolean;
      appName?: string;
      consumeLegacyWebSessionReset(): Promise<boolean>;
    };
  };

  export class NativeEventEmitter {
    constructor(_nativeModule?: any) {}
    addListener(
      _eventType: string,
      listener: (event: any) => void,
    ): { remove(): void } {
      return { remove() {} };
    }
    removeAllListeners(_eventType?: string): void {}
  }

  export const Dimensions: {
    get(dim: "window" | "screen"): {
      width: number;
      height: number;
      scale: number;
      fontScale: number;
    };
  };

  export const Platform: {
    OS: "ios" | "android" | "windows" | "macos" | "web";
    Version: number | string;
    select<T>(specifics: { [platform in "ios" | "android" | "default"]?: T }): T;
  };

  export const PermissionsAndroid: {
    PERMISSIONS: {
      POST_NOTIFICATIONS: string;
      [key: string]: string;
    };
    RESULTS: {
      GRANTED: string;
      DENIED: string;
      NEVER_ASK_AGAIN: string;
    };
    check(permission: string): Promise<boolean>;
    request(permission: string): Promise<string>;
  };

  export const Switch: React.FC<{
    value?: boolean;
    onValueChange?: (value: boolean) => void;
    disabled?: boolean;
    trackColor?: { false?: string; true?: string };
    thumbColor?: string;
    [key: string]: any;
  }>;

  export const AppRegistry: {
    registerComponent(appKey: string, componentProvider: () => React.ComponentType<any>): void;
  };

  export type AppStateStatus = "active" | "background" | "inactive" | "unknown" | "extension";

  export const AppState: {
    currentState: AppStateStatus;
    addEventListener(
      type: "change",
      listener: (state: AppStateStatus) => void,
    ): { remove: () => void };
  };

  export interface AlertButton {
    text?: string;
    onPress?: (value?: string) => void;
    style?: "default" | "cancel" | "destructive";
  }

  export const Alert: {
    alert(
      title: string,
      message?: string,
      buttons?: AlertButton[],
      options?: { cancelable?: boolean }
    ): void;
  };

  export const LayoutAnimation: {
    configureNext(config: any, onAnimationDidEnd?: () => void): void;
    create(duration: number, type?: any, creationProp?: any): any;
    Presets: {
      easeInEaseOut: any;
      linear: any;
      spring: any;
    };
  };

  export const UIManager: {
    setLayoutAnimationEnabledExperimental?: (enabled: boolean) => void;
    [key: string]: any;
  };

  export const StatusBar: React.FC<{
    barStyle?: "default" | "light-content" | "dark-content";
    backgroundColor?: string;
  }> & {
    currentHeight?: number;
  };

  export const View: React.FC<{
    style?: any;
    children?: React.ReactNode;
    [key: string]: any;
  }>;

  export const Text: React.FC<{
    style?: any;
    children?: React.ReactNode;
    numberOfLines?: number;
    [key: string]: any;
  }>;

  export const Image: React.FC<{
    source: { uri?: string } | number;
    style?: any;
    resizeMode?: "cover" | "contain" | "stretch" | "repeat" | "center";
    [key: string]: any;
  }>;

  export const SafeAreaView: React.FC<{
    style?: any;
    children?: React.ReactNode;
    [key: string]: any;
  }>;

  export const ScrollView: React.FC<{
    style?: any;
    contentContainerStyle?: any;
    children?: React.ReactNode;
    showsVerticalScrollIndicator?: boolean;
    showsHorizontalScrollIndicator?: boolean;
    refreshControl?: React.ReactElement;
    [key: string]: any;
  }>;

  export const RefreshControl: React.FC<{
    refreshing: boolean;
    onRefresh: () => void;
    colors?: string[];
    tintColor?: string;
    [key: string]: any;
  }>;

  export const Linking: {
    openURL(url: string): Promise<void>;
    canOpenURL(url: string): Promise<boolean>;
    openSettings(): Promise<void>;
  };

  export const Clipboard: {
    setString(text: string): void;
    getString(): Promise<string>;
  };

  export const Share: {
    share(options: { message?: string; url?: string; title?: string }): Promise<{ action: string }>;
  };

  export const TextInput: React.FC<{
    style?: any;
    value?: string;
    onChangeText?: (text: string) => void;
    placeholder?: string;
    placeholderTextColor?: string;
    secureTextEntry?: boolean;
    autoCapitalize?: "none" | "sentences" | "words" | "characters";
    keyboardType?:
      | "default"
      | "email-address"
      | "numeric"
      | "phone-pad"
      | "visible-password";
    editable?: boolean;
    [key: string]: any;
  }>;

  export const TouchableOpacity: React.FC<{
    style?: any;
    children?: React.ReactNode;
    onPress?: () => void;
    activeOpacity?: number;
    disabled?: boolean;
    [key: string]: any;
  }>;

  export const Pressable: React.FC<{
    style?: any;
    children?: React.ReactNode;
    onPress?: () => void;
    hitSlop?:
      | number
      | { top?: number; bottom?: number; left?: number; right?: number };
    disabled?: boolean;
    accessibilityRole?: string;
    accessibilityLabel?: string;
    accessibilityState?: { checked?: boolean; disabled?: boolean };
    [key: string]: any;
  }>;

  export const ActivityIndicator: React.FC<{
    size?: "small" | "large" | number;
    color?: string;
  }>;

  export const Keyboard: {
    addListener(
      eventName:
        | "keyboardWillShow"
        | "keyboardDidShow"
        | "keyboardWillHide"
        | "keyboardDidHide"
        | "keyboardDidChangeFrame",
      callback: (event?: { endCoordinates?: { height: number; screenY?: number } }) => void,
    ): { remove: () => void };
    dismiss(): void;
  };

  export const KeyboardAvoidingView: React.FC<{
    style?: any;
    behavior?: "height" | "position" | "padding";
    keyboardVerticalOffset?: number;
    children?: React.ReactNode;
  }>;

  export const Modal: React.FC<{
    visible?: boolean;
    transparent?: boolean;
    animationType?: "none" | "slide" | "fade";
    onRequestClose?: () => void;
    children?: React.ReactNode;
    [key: string]: any;
  }>;

  export const TouchableWithoutFeedback: React.FC<{
    onPress?: () => void;
    children?: React.ReactNode;
    [key: string]: any;
  }>;

  export const FlatList: React.FC<{
    ref?: React.Ref<{
      scrollToEnd: (options?: { animated?: boolean }) => void;
      scrollToOffset: (options: { offset: number; animated?: boolean }) => void;
    } | null>;
    inverted?: boolean;
    data: any[];
    keyExtractor: (item: any, index: number) => string;
    renderItem: (info: { item: any; index: number }) => React.ReactElement | null;
    style?: any;
    contentContainerStyle?: any;
    horizontal?: boolean;
    showsHorizontalScrollIndicator?: boolean;
    showsVerticalScrollIndicator?: boolean;
    refreshing?: boolean;
    onRefresh?: () => void;
    refreshControl?: React.ReactElement;
    ListEmptyComponent?: React.ReactElement | null;
    ListHeaderComponent?: React.ReactElement | null;
    ListFooterComponent?: React.ReactElement | null;
    extraData?: unknown;
    removeClippedSubviews?: boolean;
    initialNumToRender?: number;
    maxToRenderPerBatch?: number;
    windowSize?: number;
    keyboardShouldPersistTaps?: "always" | "never" | "handled" | boolean;
    onContentSizeChange?: (width: number, height: number) => void;
    onScroll?: (event: { nativeEvent: unknown }) => void;
    onScrollBeginDrag?: () => void;
    scrollEventThrottle?: number;
  }>;

  export const BackHandler: {
    addEventListener(
      eventName: "hardwareBackPress",
      handler: () => boolean | null | undefined,
    ): { remove: () => void };
    exitApp(): void;
  };

  export const ToastAndroid: {
    SHORT: number;
    LONG: number;
    show(message: string, duration: number): void;
  };

  export const PanResponder: {
    create(config: {
      onStartShouldSetPanResponder?: () => boolean;
      onMoveShouldSetPanResponder?: (
        event: unknown,
        gesture: { dx: number; dy: number },
      ) => boolean;
      onPanResponderGrant?: () => void;
      onPanResponderMove?: (
        event: unknown,
        gesture: { dx: number; dy: number },
      ) => void;
      onPanResponderRelease?: (
        event: unknown,
        gesture: { dx: number; dy: number },
      ) => void;
      onPanResponderTerminate?: () => void;
    }): { panHandlers: { [key: string]: unknown } };
  };

  export const Vibration: {
    vibrate(pattern?: number | number[], repeat?: boolean): void;
    cancel(): void;
  };
}
