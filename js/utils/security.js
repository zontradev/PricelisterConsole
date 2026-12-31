// @ts-check
/**
 * Strict TypeScript-checked runtime security utilities for PriceLister Web Console.
 * Zero-build compatible native ES module checked via `tsconfig.json` (`checkJs: true`).
 *
 * Security priorities:
 * - Block javascript:, vbscript:, data:text/html, and data:image/svg+xml URLs
 * - Strictly escape untrusted text before HTML template insertion
 * - Validate image uploads (MIME allowlist + byte size cap)
 * - Restrict client-side plan preview overrides strictly to allowed enum values
 *   (NOTE: Server/Supabase remains the sole authority for real quotas and billing.)
 */

/** @type {ReadonlySet<string>} */
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
    'image/png',
    'image/jpeg',
    'image/webp'
]);

/** @type {number} */
export const MAX_IMAGE_UPLOAD_BYTES = 3.5 * 1024 * 1024;

/** @type {ReadonlyArray<'free' | 'basic' | 'small_business' | 'large' | 'max'>} */
export const ALLOWED_PLAN_TIERS = Object.freeze([
    'free',
    'basic',
    'small_business',
    'large',
    'max'
]);

/** @type {string} */
export const TEST_PLAN_OVERRIDE_KEY = 'pl_test_plan_override';

/**
 * Escape HTML metacharacters to prevent reflected/stored XSS.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

/**
 * Sanitize asset URLs (logos, banners, avatars, wallpapers).
 * Allows only relative paths, http(s) URLs, and raster base64 data URIs.
 * Explicitly blocks javascript:, vbscript:, data:text/html, and data:image/svg+xml.
 * @param {unknown} raw
 * @returns {string}
 */
export function sanitizeAssetUrl(raw) {
    const val = String(raw ?? '').trim();
    if (!val) return '';
    if (val.startsWith('./') || val.startsWith('../') || val.startsWith('/')) {
        return val.replace(/[\r\n"'<>]/g, '');
    }
    if (/^https?:\/\//i.test(val)) {
        try {
            const parsed = new URL(val);
            if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                return parsed.href;
            }
        } catch {
            return '';
        }
    }
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(val)) {
        return val;
    }
    return '';
}

/**
 * Validate a user-selected image file before reading or uploading.
 * @param {File | null | undefined} file
 * @param {number} [maxBytes]
 * @returns {{ ok: true } | { ok: false, reason: string }}
 */
export function validateImageUpload(file, maxBytes = MAX_IMAGE_UPLOAD_BYTES) {
    if (!file) return { ok: false, reason: 'No file selected.' };
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
        return { ok: false, reason: 'Please select a PNG, JPG, or WebP image.' };
    }
    if (file.size > maxBytes) {
        const mb = (maxBytes / (1024 * 1024)).toFixed(1);
        return { ok: false, reason: `Image must be ${mb} MB or smaller.` };
    }
    return { ok: true };
}

/**
 * Safely navigate to an internal route (blocks external/protocol URLs).
 * @param {unknown} route
 * @returns {boolean}
 */
export function safeNavigate(route) {
    const clean = String(route ?? '').trim();
    if (!clean.startsWith('/') || clean.startsWith('//')) return false;
    const win = /** @type {any} */ (window);
    if (typeof win.navigateToRoute === 'function') {
        win.navigateToRoute(clean);
    } else {
        window.location.hash = `#${clean}`;
    }
    return true;
}

/**
 * Read a strictly validated local UI plan preview override (used for testing only;
 * never grants server permissions or alters backend entitlements).
 * @returns {'free' | 'basic' | 'small_business' | 'large' | 'max' | ''}
 */
export function readValidatedPlanOverride() {
    try {
        const raw = String(localStorage.getItem(TEST_PLAN_OVERRIDE_KEY) || '').trim().toLowerCase();
        if (raw === 'max_business') return 'max';
        if (raw === 'large_business') return 'large';
        if (raw === 'small') return 'small_business';
        if (/** @type {ReadonlyArray<string>} */ (ALLOWED_PLAN_TIERS).includes(raw)) {
            return /** @type {'free' | 'basic' | 'small_business' | 'large' | 'max'} */ (raw);
        }
    } catch {
        // Storage unavailable
    }
    return '';
}

/**
 * Persist a strictly validated local UI plan preview override for testing.
 * @param {unknown} code
 * @returns {boolean}
 */
export function writeValidatedPlanOverride(code) {
    const raw = String(code ?? '').trim().toLowerCase();
    /** @type {string} */
    const norm = raw === 'max_business' ? 'max' : (raw === 'large_business' ? 'large' : (raw === 'small' ? 'small_business' : raw));
    if (!norm) {
        clearPlanOverride();
        return true;
    }
    if (!/** @type {ReadonlyArray<string>} */ (ALLOWED_PLAN_TIERS).includes(norm)) {
        return false;
    }
    try {
        localStorage.setItem(TEST_PLAN_OVERRIDE_KEY, norm);
        return true;
    } catch {
        return false;
    }
}

/**
 * Clear any active local UI plan preview override so live server plan takes effect.
 */
export function clearPlanOverride() {
    try {
        localStorage.removeItem(TEST_PLAN_OVERRIDE_KEY);
    } catch {
        // Storage unavailable
    }
}
