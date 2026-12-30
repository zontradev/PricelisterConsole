import { CONFIG } from '../config.js';

let currentFirebaseJwt = null;
let firebaseTokenProvider = null;
let lastTokenFetchedAt = 0;
let supabaseClientInstance = null;

/**
 * Resolve the freshest available Firebase ID token for Supabase Third-Party Auth.
 * Matches Android's `SupabaseSetup.client { accessToken = { ... } }`.
 */
async function resolveAccessToken(forceRefresh = false) {
    if (typeof firebaseTokenProvider === 'function') {
        try {
            const token = await firebaseTokenProvider(forceRefresh);
            if (token) {
                currentFirebaseJwt = token;
                lastTokenFetchedAt = Date.now();
                return token;
            }
        } catch (err) {
            console.warn('[SupabaseConfig] Token provider warning:', err?.message || err);
        }
    }
    return currentFirebaseJwt || null;
}

/**
 * Single persistent Supabase client instance.
 * Never recreates the client on token refresh so Realtime channels stay alive!
 */
function ensureClient() {
    if (supabaseClientInstance) return supabaseClientInstance;
    if (typeof window === 'undefined' || !window.supabase) return null;

    supabaseClientInstance = window.supabase.createClient(
        CONFIG.SUPABASE.url,
        CONFIG.SUPABASE.anonKey,
        {
            accessToken: async () => await resolveAccessToken(false),
            realtime: {
                params: {
                    eventsPerSecond: 10
                }
            }
        }
    );
    return supabaseClientInstance;
}

export const supabaseApp = ensureClient();

export const setFirebaseTokenProvider = (providerFn) => {
    firebaseTokenProvider = typeof providerFn === 'function' ? providerFn : null;
};

export const setSupabaseAuthToken = (jwt) => {
    currentFirebaseJwt = jwt || null;
    lastTokenFetchedAt = jwt ? Date.now() : 0;
    const client = ensureClient();
    if (client && client.realtime && typeof client.realtime.setAuth === 'function') {
        try {
            client.realtime.setAuth(jwt || null);
        } catch (_) {}
    }
};

export const forceRefreshSupabaseSession = async () => {
    const token = await resolveAccessToken(true);
    if (token) {
        const client = ensureClient();
        if (client && client.realtime && typeof client.realtime.setAuth === 'function') {
            try {
                client.realtime.setAuth(token);
            } catch (_) {}
        }
        return true;
    }
    return false;
};

export const getSupabaseClient = () => {
    return ensureClient();
};

export const getSupabaseConfig = () => ({
    isInitialized: !!ensureClient(),
    url: CONFIG.SUPABASE.url,
    hasJwt: !!currentFirebaseJwt,
    lastTokenFetchedAt,
    rlsEnforced: true
});

/**
 * Detect whether a Supabase/PostgREST error indicates an expired or missing JWT.
 */
export const isAuthTokenError = (error) => {
    if (!error) return false;
    const msg = String(error.message || error.error_description || error || '').toLowerCase();
    const code = String(error.code || error.status || '');
    return (
        code === '401' ||
        code === 'PGRST301' ||
        code === '28000' ||
        msg.includes('jwt expired') ||
        msg.includes('jwt not verified') ||
        msg.includes('invalid jwt') ||
        msg.includes('authentication required')
    );
};

/**
 * Execute a Supabase operation with automatic single Firebase JWT refresh + retry on 401/expired JWT.
 */
export const withSupabaseAuthRetry = async (operationFn) => {
    const client = getSupabaseClient();
    if (!client) {
        return { data: null, error: new Error('Service is unavailable right now.') };
    }
    let result = await operationFn(client);
    if (result?.error && isAuthTokenError(result.error)) {
        const refreshed = await forceRefreshSupabaseSession();
        if (refreshed) {
            result = await operationFn(client);
        }
    }
    return result;
};
