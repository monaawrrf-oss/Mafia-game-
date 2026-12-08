import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export function isNativeCapacitor(): boolean {
  return Capacitor.isNativePlatform();
}

export async function initCapacitorLandscape(
  onHardwareBack?: () => boolean,
): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  try {
    await ScreenOrientation.lock({ orientation: 'landscape' });
  } catch {
    // Ignore on platforms where orientation lock is restricted
  }

  try {
    await StatusBar.setOverlaysWebView({ overlay: true });
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.hide();
  } catch {
    // Ignore if StatusBar unavailable
  }

  try {
    await SplashScreen.hide();
  } catch {
    // Ignore
  }

  const backHandle = await CapApp.addListener('backButton', ({ canGoBack }) => {
    if (onHardwareBack && onHardwareBack()) {
      return;
    }
    if (canGoBack) {
      window.history.back();
    } else {
      void CapApp.minimizeApp();
    }
  });

  return () => {
    void backHandle.remove();
  };
}

export async function lockNativeOrWebLandscape(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ScreenOrientation.lock({ orientation: 'landscape' });
      await StatusBar.hide();
    } catch {
      // Ignore
    }
    return;
  }

  try {
    const rootEl = document.documentElement;
    if (rootEl.requestFullscreen && !document.fullscreenElement) {
      await rootEl.requestFullscreen();
    }
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (mode: string) => Promise<void>;
    };
    if (orientation?.lock) {
      await orientation.lock('landscape');
    }
  } catch {
    // Fullscreen + orientation lock requires user gesture on mobile browsers
  }
}
