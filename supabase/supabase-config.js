import { CONFIG } from '../config.js';

let currentFirebaseJwt = null;
let authedClient = null;

function buildClient(jwt) {
    if (!window.supabase) return null;
    const options = jwt
        ? {
            global: {
                headers: {
                    Authorization: `Bearer ${jwt}`
                }
            },
            accessToken: async () => currentFirebaseJwt
        }
        : {
            accessToken: async () => currentFirebaseJwt
        };

    return window.supabase.createClient(
        CONFIG.SUPABASE.url,
        CONFIG.SUPABASE.anonKey,
        options
    );
}

export const supabaseApp = buildClient(null);

export const setSupabaseAuthToken = (jwt) => {
    currentFirebaseJwt = jwt || null;
    if (jwt) {
        authedClient = buildClient(jwt);
    } else {
        authedClient = null;
    }
};

export const getSupabaseClient = () => {
    return authedClient || supabaseApp;
};

export const getSupabaseConfig = () => ({
    isInitialized: !!(authedClient || supabaseApp),
    url: CONFIG.SUPABASE.url,
    hasJwt: !!currentFirebaseJwt
});
