/**
 * Runtime platform helpers prepared for future Capacitor integration (Android APK / iOS).
 * Avoids importing `@capacitor/core` until mobile packages are explicitly added.
 */

export type RuntimePlatform = 'web' | 'android' | 'ios';

interface CapacitorBridgeGlobal {
  getPlatform?: () => string;
  isNativePlatform?: () => boolean;
}

function getCapacitorBridge(): CapacitorBridgeGlobal | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as { Capacitor?: CapacitorBridgeGlobal };
  return win.Capacitor ?? null;
}

export function getRuntimePlatform(): RuntimePlatform {
  const bridge = getCapacitorBridge();
  const raw = bridge?.getPlatform?.();
  if (raw === 'android' || raw === 'ios') {
    return raw;
  }
  return 'web';
}

export function isNativeContainer(): boolean {
  const bridge = getCapacitorBridge();
  return Boolean(bridge?.isNativePlatform?.());
}
