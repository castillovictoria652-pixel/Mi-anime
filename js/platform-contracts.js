export function readNativePlatform(bridge) {
    const webPlatform = () => ({
        platform: 'web',
        native: false,
        bridgeVersion: null,
        sdkInt: null,
        webViewVersion: null,
        capabilities: Object.freeze({})
    });
    if (typeof (bridge === null || bridge === void 0 ? void 0 : bridge.getPlatformInfo) !== 'function')
        return webPlatform();
    try {
        const raw = JSON.parse(bridge.getPlatformInfo());
        if (!raw || typeof raw !== 'object')
            return webPlatform();
        const value = raw;
        if (value.platform !== 'android' || value.native !== true)
            return webPlatform();
        const rawCapabilities = value.capabilities && typeof value.capabilities === 'object'
            ? value.capabilities
            : {};
        const capabilities = {};
        for (const [key, enabled] of Object.entries(rawCapabilities)) {
            if (typeof enabled === 'boolean')
                capabilities[key] = enabled;
        }
        return Object.freeze({
            platform: 'android',
            native: true,
            bridgeVersion: typeof value.bridgeVersion === 'string' ? value.bridgeVersion : null,
            sdkInt: typeof value.sdkInt === 'number' && Number.isFinite(value.sdkInt) ? value.sdkInt : null,
            webViewVersion: typeof value.webViewVersion === 'string' ? value.webViewVersion : null,
            capabilities: Object.freeze(capabilities)
        });
    }
    catch {
        return webPlatform();
    }
}
export function buildIntegrationStatus(input) {
    const rust = input.rust;
    return Object.freeze({
        contractVersion: '1.0.0',
        platform: Object.freeze({
            name: input.platform.platform,
            native: input.platform.native,
            bridgeVersion: input.platform.bridgeVersion,
            capabilities: input.platform.capabilities
        }),
        javascript: Object.freeze({ active: true }),
        typescript: Object.freeze({ active: true, role: 'Contratos tipados y validación del puente entre módulos' }),
        rust: Object.freeze({
            active: !!(rust === null || rust === void 0 ? void 0 : rust.ready),
            backend: (rust === null || rust === void 0 ? void 0 : rust.backend) || 'loading',
            fallback: !!(rust === null || rust === void 0 ? void 0 : rust.fallback),
            version: (rust === null || rust === void 0 ? void 0 : rust.version) || null
        }),
        database: Object.freeze({ clientInitialized: input.supabaseClientReady, provider: 'supabase' }),
        playback: Object.freeze({
            html5ElementAvailable: input.nativeVideoReady,
            videoJsAvailable: input.videoJsReady
        }),
        offline: Object.freeze({ serviceWorkerSupported: input.serviceWorkerSupported }),
        delivery: Object.freeze({ origin: String(input.origin || '').slice(0, 180) })
    });
}
