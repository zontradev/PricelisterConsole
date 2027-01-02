/**
 * PriceLister — Promo Poster Service & Browser ViewModel (Supabase)
 *
 * Fetches the active controllable promotional poster from Supabase (`public.promo_posters`).
 *
 * Browser-only persistence (per website testing requirement):
 * - Stores seen `posterCode` ONLY in `localStorage` (NOT tied to account).
 * - Clearing browser cache/storage resets seen state and shows the offer again.
 * - When a new `posterCode` arrives from Supabase, seen state resets automatically
 *   and the poster shows once to all eligible users.
 */

import { supabaseApp } from '../../supabase/supabase-config.js';
import { CONFIG } from '../../config.js';

const STORAGE_KEYS = Object.freeze({
    seenCode: 'pl_poster_seen_code',
    cachedPoster: 'pl_poster_cached_doc',
    testOverride: 'pl_poster_test_override'
});

const SUPABASE_POSTERS_TABLE = 'promo_posters';

/** Sample payload matching the requested Firestore schema for instant website testing */
export const SAMPLE_NEW_YEAR_POSTER = Object.freeze({
    posterCode: 1,
    duration: '01/01/2027 to 01/31/2027',
    isActive: true,
    image: './assets/posters/new-year-2027-banner.jpg',
    stickerImage: './assets/posters/new-year-2027-sticker.jpg',
    themePreset: 'midnight_blue',
    badgeText: 'ANNUAL EVENT',
    title: 'New Year Sale 2027',
    subtitle: 'Unlock unlimited invoicing, deep analytics, and team tools for the entire year at half price.',
    offer: '50% OFF',
    sticker: 'LIMITED',
    couponCode: 'NEWYEAR2027',
    newUsers: false,
    allUsers: true,
    oneTmeBanner: true,
    dismissible: true,
    minDelayMs: 500,
    priority: 10,
    DiscountTimer: new Date('2027-01-31T23:59:59Z').getTime(),
    DiscountTitle: 'New Year Sale!',
    mainButtonTitle: 'Claim 50% Off',
    secondaryButtonTitle: 'Maybe later',
    actionRoute: '/subscription'
});

function toBoolean(val, fallback = false) {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'string') {
        const s = val.trim().toLowerCase();
        if (s === 'true' || s === '1' || s === 'yes') return true;
        if (s === 'false' || s === '0' || s === 'no' || s === 'falls') return false;
    }
    return fallback;
}

function toTimestampMs(val) {
    if (!val) return 0;
    if (typeof val === 'number' && Number.isFinite(val)) {
        // Support seconds or milliseconds
        return val < 1e12 ? val * 1000 : val;
    }
    if (typeof val?.toDate === 'function') {
        try { return val.toDate().getTime(); } catch { return 0; }
    }
    if (typeof val?.seconds === 'number') {
        return val.seconds * 1000;
    }
    if (typeof val === 'string') {
        const parsed = Date.parse(val);
        return Number.isNaN(parsed) ? 0 : parsed;
    }
    return 0;
}

/**
 * Parse duration string like "01/01/2027 to 01/31/2027" into { startMs, endMs }.
 */
export function parsePosterDuration(durationStr) {
    if (!durationStr || typeof durationStr !== 'string') {
        return { startMs: 0, endMs: Infinity };
    }
    const parts = durationStr.split(/\s+(?:to|-|–|—)\s+/i).map((s) => s.trim()).filter(Boolean);
    if (parts.length !== 2) return { startMs: 0, endMs: Infinity };

    const parsePart = (raw, isEnd) => {
        const m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        let dt;
        if (m) {
            dt = new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2]));
        } else {
            dt = new Date(raw);
        }
        if (Number.isNaN(dt.getTime())) return isEnd ? Infinity : 0;
        if (isEnd) dt.setHours(23, 59, 59, 999);
        else dt.setHours(0, 0, 0, 0);
        return dt.getTime();
    };

    return {
        startMs: parsePart(parts[0], false),
        endMs: parsePart(parts[1], true)
    };
}

/**
 * Normalize raw Firestore document into a strict typed poster object.
 */
export function normalizePoster(raw) {
    if (!raw || typeof raw !== 'object') return null;

    const codeNum = Number(raw.posterCode ?? raw.poster_code ?? 0);
    const posterCode = Number.isFinite(codeNum) ? Math.floor(codeNum) : 0;

    return {
        posterCode,
        duration: String(raw.duration || '').trim(),
        isActive: toBoolean(raw.isActive ?? raw.is_active, false),
        image: String(raw.image || '').trim(),
        stickerImage: String(raw.stickerImage ?? raw.sticker_image ?? '').trim(),
        themePreset: String(raw.themePreset ?? raw.theme_preset ?? 'midnight_blue').trim() || 'midnight_blue',
        badgeText: String(raw.badgeText ?? raw.badge_text ?? '').trim(),
        title: String(raw.title || '').trim(),
        subtitle: String(raw.subtitle || '').trim(),
        offer: String(raw.offer || '').trim(),
        sticker: String(raw.sticker || '').trim(),
        couponCode: String(raw.couponCode ?? raw.coupon_code ?? '').trim(),
        newUsers: toBoolean(raw.newUsers ?? raw.new_users, false),
        allUsers: toBoolean(raw.allUsers ?? raw.all_users, true),
        oneTmeBanner: toBoolean(raw.oneTmeBanner ?? raw.oneTimeBanner ?? raw.one_time_banner, true),
        dismissible: toBoolean(raw.dismissible, true),
        minDelayMs: Math.max(0, Number(raw.minDelayMs ?? raw.min_delay_ms ?? 500) || 0),
        priority: Number(raw.priority ?? 0) || 0,
        discountTimerMs: toTimestampMs(raw.DiscountTimer ?? raw.discountTimer ?? raw.discount_timer),
        discountTitle: String(raw.DiscountTitle ?? raw.discountTitle ?? raw.discount_title ?? '').trim(),
        mainButtonTitle: String(raw.mainButtonTitle ?? raw.main_button_title ?? 'Claim Offer!').trim() || 'Claim Offer!',
        secondaryButtonTitle: String(raw.secondaryButtonTitle ?? raw.secondary_button_title ?? 'Maybe later').trim() || 'Maybe later',
        actionUrl: String(raw.actionUrl ?? raw.action_url ?? '').trim(),
        actionRoute: String(raw.actionRoute ?? raw.action_route ?? '/subscription').trim() || '/subscription'
    };
}

/**
 * Browser-only ViewModel for poster state & seen-code comparison.
 */
export const PosterViewModel = {
    currentPoster: null,

    getSeenCode() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.seenCode);
            if (raw === null || raw === '') return null;
            const n = Number(raw);
            return Number.isFinite(n) ? Math.floor(n) : null;
        } catch {
            return null;
        }
    },

    markSeen(posterCode) {
        const code = Number(posterCode);
        if (!Number.isFinite(code)) return;
        try {
            localStorage.setItem(STORAGE_KEYS.seenCode, String(Math.floor(code)));
        } catch {}
    },

    resetSeen() {
        try {
            localStorage.removeItem(STORAGE_KEYS.seenCode);
            localStorage.removeItem(STORAGE_KEYS.cachedPoster);
        } catch {}
    },

    cachePoster(poster) {
        try {
            localStorage.setItem(STORAGE_KEYS.cachedPoster, JSON.stringify({
                poster,
                savedAt: Date.now()
            }));
        } catch {}
    },

    getCachedPoster() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.cachedPoster);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return parsed?.poster || null;
        } catch {
            return null;
        }
    },

    setTestOverride(posterObj) {
        try {
            if (!posterObj) localStorage.removeItem(STORAGE_KEYS.testOverride);
            else localStorage.setItem(STORAGE_KEYS.testOverride, JSON.stringify(posterObj));
        } catch {}
    },

    getTestOverride() {
        try {
            const raw = localStorage.getItem(STORAGE_KEYS.testOverride);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    },

    /**
     * Evaluate whether a poster should be displayed in this browser right now.
     */
    shouldShow(poster, { nowMs = Date.now(), isNewUser = false, force = false } = {}) {
        if (!poster) return false;
        if (force) return true;
        if (!poster.isActive) return false;

        // Date window check
        const { startMs, endMs } = parsePosterDuration(poster.duration);
        if (nowMs < startMs || nowMs > endMs) return false;

        // Audience check
        if (!poster.allUsers && !(poster.newUsers && isNewUser)) return false;

        // Poster code comparison (browser-only)
        const seenCode = this.getSeenCode();
        if (poster.posterCode > 0 && seenCode !== null && seenCode !== poster.posterCode) {
            // New posterCode arrived! Reset old seen state so all eligible users see it once.
            try { localStorage.removeItem(STORAGE_KEYS.seenCode); } catch {}
            return true;
        }

        if (poster.oneTmeBanner && poster.posterCode > 0 && seenCode === poster.posterCode) {
            return false;
        }

        return true;
    },

    /**
     * Fetch active poster from Supabase `public.promo_posters` (or local test override).
     */
    async fetchActivePoster() {
        const override = this.getTestOverride();
        if (override) {
            const normalized = normalizePoster(override);
            this.currentPoster = normalized;
            return normalized;
        }

        // 1. Primary: Supabase SDK query (ordered by priority DESC, then poster_code DESC)
        if (supabaseApp && typeof supabaseApp.from === 'function') {
            try {
                let res = await supabaseApp
                    .from(SUPABASE_POSTERS_TABLE)
                    .select('*')
                    .eq('is_active', true)
                    .order('priority', { ascending: false })
                    .order('poster_code', { ascending: false })
                    .limit(1)
                    .maybeSingle();

                // Graceful fallback if optional `priority` column hasn't been added yet
                if (res.error && /priority/i.test(String(res.error.message || ''))) {
                    res = await supabaseApp
                        .from(SUPABASE_POSTERS_TABLE)
                        .select('*')
                        .eq('is_active', true)
                        .order('poster_code', { ascending: false })
                        .limit(1)
                        .maybeSingle();
                }

                if (!res.error && res.data) {
                    const normalized = normalizePoster(res.data);
                    if (normalized) {
                        this.currentPoster = normalized;
                        this.cachePoster(normalized);
                        return normalized;
                    }
                }
                if (res.error) {
                    console.debug('[PromoPoster] Supabase query warning:', res.error.message || res.error);
                }
            } catch (err) {
                console.debug('[PromoPoster] Supabase fetch skipped:', err?.message || err);
            }
        }

        // 2. Fallback: Direct Supabase REST call (works even if window.supabase wasn't ready yet)
        if (CONFIG?.SUPABASE?.url && CONFIG?.SUPABASE?.anonKey && typeof fetch === 'function') {
            try {
                const restUrl = `${CONFIG.SUPABASE.url.replace(/\/$/, '')}/rest/v1/${SUPABASE_POSTERS_TABLE}?is_active=eq.true&order=poster_code.desc&limit=1`;
                const res = await fetch(restUrl, {
                    headers: {
                        apikey: CONFIG.SUPABASE.anonKey,
                        Authorization: `Bearer ${CONFIG.SUPABASE.anonKey}`,
                        Accept: 'application/json'
                    }
                });
                if (res.ok) {
                    const rows = await res.json();
                    if (Array.isArray(rows) && rows[0]) {
                        const normalized = normalizePoster(rows[0]);
                        if (normalized) {
                            this.currentPoster = normalized;
                            this.cachePoster(normalized);
                            return normalized;
                        }
                    }
                }
            } catch (err) {
                console.debug('[PromoPoster] REST fallback skipped:', err?.message || err);
            }
        }

        // 3. Offline fallback: cached poster in this browser
        const cached = this.getCachedPoster();
        if (cached) {
            this.currentPoster = normalizePoster(cached);
            return this.currentPoster;
        }

        return null;
    }
};
