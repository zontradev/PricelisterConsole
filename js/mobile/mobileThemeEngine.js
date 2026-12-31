/**
 * PriceLister — MobileThemeEngine
 * Centralized design tokens, theme sync (light/dark/system), display preferences,
 * language preference, and reduced-motion detection.
 * Wraps existing themeManager.js without duplicating business logic.
 */

import { getThemeMode, getEffectiveThemeMode, applyThemeMode } from '../utils/themeManager.js';

export const MOBILE_TOKENS = Object.freeze({
    colors: Object.freeze({
        bgApp: '#F7F8FA',
        surfacePrimary: '#FFFFFF',
        surfaceSecondary: '#F1F4F8',
        textPrimary: '#17191D',
        textSecondary: '#64748B',
        borderPrimary: '#E5E7EB',
        borderSecondary: '#DCE3EB',
        accent: '#17191D',
        success: '#15803D',
        warning: '#B45309',
        danger: '#B91C1C',
        info: '#1D4ED8'
    }),
    touch: Object.freeze({
        minTarget: 44,
        comfortableTarget: 48
    }),
    motion: Object.freeze({
        micro: 150,
        screen: 240,
        sheet: 280,
        dialog: 200
    })
});

const PREF_KEYS = {
    density: 'pl_mobile_density',
    reducedMotion: 'pl_mobile_reduced_motion',
    language: 'pl_mobile_language',
    haptics: 'pl_mobile_haptics'
};

export const LANGUAGE_OPTIONS = [
    { code: 'en', label: 'English', native: 'English', region: 'Global Default' },
    { code: 'en-GB', label: 'English (UK)', native: 'English (UK)', region: 'United Kingdom' },
    { code: 'en-US', label: 'English (US)', native: 'English (US)', region: 'United States' },
    { code: 'de', label: 'German', native: 'Deutsch', region: 'DACH (Display label)' },
    { code: 'fr', label: 'French', native: 'Français', region: 'Europe (Display label)' },
    { code: 'es', label: 'Spanish', native: 'Español', region: 'International (Display label)' }
];

export const DENSITY_OPTIONS = [
    { code: 'comfortable', label: 'Comfortable', desc: 'Balanced spacing and 48px rows' },
    { code: 'compact', label: 'Compact', desc: 'Higher data density for large catalogs' },
    { code: 'spacious', label: 'Spacious', desc: 'Extra breathing room for one-hand use' }
];

function readPref(key, fallback) {
    try {
        const val = localStorage.getItem(key);
        return val === null ? fallback : val;
    } catch {
        return fallback;
    }
}

function writePref(key, value) {
    try {
        localStorage.setItem(key, String(value));
    } catch {}
}

export const MobileThemeEngine = {
    tokens: MOBILE_TOKENS,

    getMode() {
        return getThemeMode();
    },

    getEffectiveMode() {
        return getEffectiveThemeMode(getThemeMode());
    },

    setMode(mode) {
        const effective = applyThemeMode(mode);
        this.syncDocumentAttributes();
        return effective;
    },

    getDensity() {
        const val = readPref(PREF_KEYS.density, 'comfortable');
        return DENSITY_OPTIONS.some((o) => o.code === val) ? val : 'comfortable';
    },

    setDensity(density) {
        const valid = DENSITY_OPTIONS.some((o) => o.code === density) ? density : 'comfortable';
        writePref(PREF_KEYS.density, valid);
        this.syncDocumentAttributes();
        window.dispatchEvent(new CustomEvent('pl:mobile-prefs-changed', { detail: { density: valid } }));
        return valid;
    },

    getLanguage() {
        const val = readPref(PREF_KEYS.language, 'en');
        return LANGUAGE_OPTIONS.some((o) => o.code === val) ? val : 'en';
    },

    setLanguage(code) {
        const valid = LANGUAGE_OPTIONS.some((o) => o.code === code) ? code : 'en';
        writePref(PREF_KEYS.language, valid);
        try {
            document.documentElement.setAttribute('data-pl-lang', valid);
        } catch {}
        window.dispatchEvent(new CustomEvent('pl:mobile-prefs-changed', { detail: { language: valid } }));
        return valid;
    },

    getLanguageLabel() {
        const code = this.getLanguage();
        return LANGUAGE_OPTIONS.find((o) => o.code === code)?.label || 'English';
    },

    isReducedMotionPreferred() {
        const userPref = readPref(PREF_KEYS.reducedMotion, 'system');
        if (userPref === 'on') return true;
        if (userPref === 'off') return false;
        try {
            return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        } catch {
            return false;
        }
    },

    getReducedMotionSetting() {
        const val = readPref(PREF_KEYS.reducedMotion, 'system');
        return (val === 'on' || val === 'off' || val === 'system') ? val : 'system';
    },

    setReducedMotionSetting(setting) {
        const valid = (setting === 'on' || setting === 'off' || setting === 'system') ? setting : 'system';
        writePref(PREF_KEYS.reducedMotion, valid);
        this.syncDocumentAttributes();
        window.dispatchEvent(new CustomEvent('pl:mobile-prefs-changed', { detail: { reducedMotion: valid } }));
        return valid;
    },

    isHapticsEnabled() {
        return readPref(PREF_KEYS.haptics, 'true') !== 'false';
    },

    setHapticsEnabled(enabled) {
        writePref(PREF_KEYS.haptics, enabled ? 'true' : 'false');
        window.dispatchEvent(new CustomEvent('pl:mobile-prefs-changed', { detail: { haptics: Boolean(enabled) } }));
    },

    syncDocumentAttributes() {
        const root = document.documentElement;
        if (!root) return;
        root.setAttribute('data-pl-density', this.getDensity());
        root.setAttribute('data-pl-reduced-motion', this.isReducedMotionPreferred() ? 'true' : 'false');
        root.setAttribute('data-pl-lang', this.getLanguage());
    },

    init() {
        this.syncDocumentAttributes();
        if (window.matchMedia) {
            const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
            const onChange = () => this.syncDocumentAttributes();
            if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange);
            else if (typeof mq.addListener === 'function') mq.addListener(onChange);
        }
        window.addEventListener('pricelister-theme-changed', () => this.syncDocumentAttributes());
    }
};
