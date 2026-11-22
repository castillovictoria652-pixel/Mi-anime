export interface NativePlatformInfo {
  platform: 'android' | 'web';
  native: boolean;
  bridgeVersion: string | null;
  sdkInt: number | null;
  webViewVersion: string | null;
  capabilities: Readonly<Record<string, boolean>>;
}

export interface RustRuntimeInfo {
  version?: string;
  backend?: string;
  ready?: boolean;
  fallback?: boolean;
}

export interface IntegrationStatus {
  contractVersion: string;
  platform: { name: string; native: boolean; bridgeVersion: string | null; capabilities: Readonly<Record<string, boolean>> };
  javascript: { active: true };
  typescript: { active: true; role: string };
  rust: { active: boolean; backend: string; fallback: boolean; version: string | null };
  database: { clientInitialized: boolean; provider: 'supabase' };
  playback: { html5ElementAvailable: boolean; nativePlayerAvailable: boolean };
  offline: { serviceWorkerSupported: boolean };
  delivery: { origin: string };
}

type NativeBridge = { getPlatformInfo?: () => string } | null | undefined;

const webPlatform = (): NativePlatformInfo => ({
  platform: 'web',
  native: false,
  bridgeVersion: null,
  sdkInt: null,
  webViewVersion: null,
  capabilities: Object.freeze({})
});

export function readNativePlatform(bridge: NativeBridge): NativePlatformInfo {
  if (typeof bridge?.getPlatformInfo !== 'function') return webPlatform();
  try {
    const raw: unknown = JSON.parse(bridge.getPlatformInfo());
    if (!raw || typeof raw !== 'object') return webPlatform();
    const value = raw as Record<string, unknown>;
    if (value.platform !== 'android' || value.native !== true) return webPlatform();
    const rawCapabilities = value.capabilities && typeof value.capabilities === 'object'
      ? value.capabilities as Record<string, unknown> : {};
    const capabilities: Record<string, boolean> = {};
    for (const [key, enabled] of Object.entries(rawCapabilities)) {
      if (typeof enabled === 'boolean') capabilities[key] = enabled;
    }
    return Object.freeze({
      platform: 'android',
      native: true,
      bridgeVersion: typeof value.bridgeVersion === 'string' ? value.bridgeVersion : null,
      sdkInt: typeof value.sdkInt === 'number' && Number.isFinite(value.sdkInt) ? value.sdkInt : null,
      webViewVersion: typeof value.webViewVersion === 'string' ? value.webViewVersion : null,
      capabilities: Object.freeze(capabilities)
    });
  } catch {
    return webPlatform();
  }
}

export function buildIntegrationStatus(input: {
  platform: NativePlatformInfo;
  rust: RustRuntimeInfo | null;
  supabaseClientReady: boolean;
  serviceWorkerSupported: boolean;
  nativePlayerReady: boolean;
  nativeVideoReady: boolean;
  origin: string;
}): IntegrationStatus {
  const rust = input.rust;
  return Object.freeze({
    contractVersion: '1.0.0',
    platform: Object.freeze({
      name: input.platform.platform,
      native: input.platform.native,
      bridgeVersion: input.platform.bridgeVersion,
      capabilities: input.platform.capabilities
    }),
    javascript: Object.freeze({ active: true as const }),
    typescript: Object.freeze({ active: true as const, role: 'Contratos tipados y validación del puente entre módulos' }),
    rust: Object.freeze({
      active: !!rust?.ready,
      backend: rust?.backend || 'loading',
      fallback: !!rust?.fallback,
      version: rust?.version || null
    }),
    database: Object.freeze({ clientInitialized: input.supabaseClientReady, provider: 'supabase' as const }),
    playback: Object.freeze({
      html5ElementAvailable: input.nativeVideoReady,
      nativePlayerAvailable: input.nativePlayerReady
    }),
    offline: Object.freeze({ serviceWorkerSupported: input.serviceWorkerSupported }),
    delivery: Object.freeze({ origin: String(input.origin || '').slice(0, 180) })
  });
}
