import { readValidatedPlanOverride } from './security.js';

/**
 * Shared Precious-Metal Plan Theme System
 * Single source of truth used by:
 * - Fullscreen Activation Overlay (colors, particles, rings, shockwaves, emblems)
 * - Workspace Hero Banner Frame and Plan Badge
 * - Workspace Settings Live Brand Hero Frame and Plan Badge
 *
 * Tiers:
 * - free:           Slate (minimal neutral)
 * - basic:          Silver
 * - small_business: Platinum
 * - large:          Gold
 * - max:            Gold and Diamond
 */

export function normalizePlanTier(code) {
    const c = String(code || 'free').trim().toLowerCase();
    if (c === 'max' || c === 'max_business' || c === 'enterprise') return 'max';
    if (c === 'large' || c === 'large_business') return 'large';
    if (c === 'small' || c === 'small_business') return 'small_business';
    if (c === 'basic') return 'basic';
    return 'free';
}

export function getActivePlanTier(wsInfo = null) {
    // Strictly validated local UI preview override (for testing plans as a real user).
    // Never modifies authoritative server subscription limits or permissions.
    const testOverride = readValidatedPlanOverride();
    if (testOverride) return testOverride;

    const explicit =
        wsInfo?.subscriptionPlan ||
        wsInfo?.planTier ||
        wsInfo?.planCode ||
        window.__activeSubscription?.planCode ||
        window.__activeWorkspace?.subscriptionPlan ||
        window.__activeWorkspace?.planTier ||
        '';
    if (explicit) return normalizePlanTier(explicit);

    try {
        const demoCode = localStorage.getItem('pl_demo_plan_code');
        const isDemo =
            sessionStorage.getItem('pricelister_explicit_demo') === 'true' ||
            localStorage.getItem('pricelister_demo_mode') === 'true' ||
            window.location.href.toLowerCase().includes('demo=true') ||
            wsInfo?.workspaceId === 'DEMO-SANDBOX-01';
        if (isDemo && demoCode) return normalizePlanTier(demoCode);
    } catch (_) { }

    return 'free';
}

export const PLAN_THEMES = {
    free: {
        tier: 'free',
        rank: 0,
        metalLabel: 'Slate',
        displayName: 'Free',
        primary: '#94a3b8',
        secondary: '#64748b',
        highlight: '#cbd5e1',
        accentSoft: 'rgba(148, 163, 184, 0.24)',
        glow: 'rgba(148, 163, 184, 0.14)',
        frameBorder: 'rgba(148, 163, 184, 0.28)',
        frameShadow: 'none',
        avatarBorder: 'rgba(255, 255, 255, 0.28)',
        pillBg: 'rgba(148, 163, 184, 0.14)',
        pillBorder: 'rgba(148, 163, 184, 0.34)',
        pillText: '#e2e8f0',
        overlayBg: 'radial-gradient(circle at 50% 38%, #1a1f26 0%, #0b0e12 65%, #06080b 100%)',
        artFilter: 'grayscale(1) brightness(0.72) contrast(1.05)',
        particles: ['#94a3b8', '#cbd5e1', '#64748b']
    },
    basic: {
        tier: 'basic',
        rank: 1,
        metalLabel: 'Silver',
        displayName: 'Basic',
        primary: '#cbd5e1',
        secondary: '#94a3b8',
        highlight: '#f1f5f9',
        accentSoft: 'rgba(203, 213, 225, 0.42)',
        glow: 'rgba(203, 213, 225, 0.28)',
        frameBorder: '#cbd5e1',
        frameShadow: '0 0 0 1px rgba(226, 232, 240, 0.35), 0 12px 32px rgba(148, 163, 184, 0.18)',
        avatarBorder: '#e2e8f0',
        pillBg: 'linear-gradient(135deg, rgba(241,245,249,0.22), rgba(148,163,184,0.18))',
        pillBorder: 'rgba(226, 232, 240, 0.65)',
        pillText: '#f8fafc',
        overlayBg: 'radial-gradient(circle at 50% 38%, #242b33 0%, #101419 55%, #07090c 100%)',
        artFilter: 'grayscale(1) brightness(0.95) contrast(1.12)',
        particles: ['#f1f5f9', '#cbd5e1', '#94a3b8']
    },
    small_business: {
        tier: 'small_business',
        rank: 2,
        metalLabel: 'Platinum',
        displayName: 'Small Business',
        primary: '#e2e8f0',
        secondary: '#9fb4c8',
        highlight: '#ffffff',
        accentSoft: 'rgba(226, 232, 240, 0.50)',
        glow: 'rgba(191, 219, 254, 0.34)',
        frameBorder: '#dbeafe',
        frameShadow: '0 0 0 1px rgba(241, 245, 249, 0.55), 0 14px 38px rgba(148, 163, 184, 0.28)',
        avatarBorder: '#f8fafc',
        pillBg: 'linear-gradient(135deg, rgba(255,255,255,0.26), rgba(191,219,254,0.20))',
        pillBorder: 'rgba(241, 245, 249, 0.80)',
        pillText: '#ffffff',
        overlayBg: 'radial-gradient(circle at 50% 38%, #1e2833 0%, #0d131a 52%, #05070a 100%)',
        artFilter: 'grayscale(0.55) hue-rotate(15deg) brightness(1.06) contrast(1.15)',
        particles: ['#ffffff', '#e2e8f0', '#bfdbfe', '#9fb4c8']
    },
    large: {
        tier: 'large',
        rank: 3,
        metalLabel: 'Gold',
        displayName: 'Large Business',
        primary: '#fbbf24',
        secondary: '#b45309',
        highlight: '#fef3c7',
        accentSoft: 'rgba(251, 191, 36, 0.48)',
        glow: 'rgba(245, 158, 11, 0.42)',
        frameBorder: '#fbbf24',
        frameShadow: '0 0 0 1px rgba(254, 243, 199, 0.45), 0 16px 42px rgba(217, 119, 6, 0.28)',
        avatarBorder: '#fde68a',
        pillBg: 'linear-gradient(135deg, rgba(251,191,36,0.28), rgba(180,83,9,0.28))',
        pillBorder: 'rgba(253, 230, 138, 0.80)',
        pillText: '#fef3c7',
        overlayBg: 'radial-gradient(circle at 50% 38%, #352509 0%, #161005 48%, #060402 100%)',
        artFilter: 'sepia(0.85) hue-rotate(355deg) saturate(1.85) brightness(0.95) contrast(1.14)',
        particles: ['#fef3c7', '#fbbf24', '#f59e0b', '#d97706']
    },
    max: {
        tier: 'max',
        rank: 4,
        metalLabel: 'Golden Dynasty',
        displayName: 'Max Business',
        primary: '#fbbf24',
        secondary: '#e0f2fe',
        highlight: '#ffffff',
        accentSoft: 'rgba(251, 191, 36, 0.56)',
        glow: 'rgba(251, 191, 36, 0.48)',
        frameBorder: '#fde68a',
        frameShadow: '0 0 0 1.5px rgba(224, 242, 254, 0.65), 0 0 32px rgba(251, 191, 36, 0.34), 0 18px 46px rgba(0, 0, 0, 0.42)',
        avatarBorder: '#fef9c3',
        pillBg: 'linear-gradient(135deg, rgba(251,191,36,0.34) 0%, rgba(224,242,254,0.26) 55%, rgba(245,158,11,0.30) 100%)',
        pillBorder: 'rgba(254, 249, 195, 0.90)',
        pillText: '#ffffff',
        overlayBg: 'radial-gradient(circle at 50% 38%, #3b2a09 0%, #121c26 52%, #030406 100%)',
        artFilter: 'sepia(0.55) hue-rotate(355deg) saturate(1.65) brightness(1.06) contrast(1.18)',
        particles: ['#ffffff', '#e0f2fe', '#fef3c7', '#fbbf24', '#f59e0b']
    }
};

export function getPlanTheme(code) {
    return PLAN_THEMES[normalizePlanTier(code)] || PLAN_THEMES.free;
}

export function renderPlanTierIconSvg(code, size = 14) {
    const tier = normalizePlanTier(code);
    const t = PLAN_THEMES[tier];
    if (tier === 'max') {
        // Faceted Diamond framed in Gold
        return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="flex-shrink:0;filter:drop-shadow(0 0 6px rgba(251,191,36,0.65));">
            <path d="M6.5 3h11L22 9.2 12 21 2 9.2 6.5 3z" fill="url(#plGradMax)" stroke="${t.highlight}" stroke-width="1.4" stroke-linejoin="round"/>
            <path d="M2 9.2h20M12 21L8.5 9.2 11 3M12 21l3.5-11.8L13 3" stroke="rgba(255,255,255,0.65)" stroke-width="0.9"/>
            <defs>
                <linearGradient id="plGradMax" x1="2" y1="3" x2="22" y2="21" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stop-color="#e0f2fe"/>Empire
                    <stop offset="48%" stop-color="#fbbf24"/>
                    <stop offset="100%" stop-color="#b45309"/>
                </linearGradient>
            </defs>
        </svg>`;
    }
    if (tier === 'large') {
        // Gold Crown Emblem
        return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="flex-shrink:0;filter:drop-shadow(0 0 5px rgba(251,191,36,0.55));">
            <path d="M3 18L5 7l4.5 4.2L12 5l2.5 6.2L19 7l2 11H3z" fill="${t.primary}" stroke="${t.highlight}" stroke-width="1.3" stroke-linejoin="round"/>
            <path d="M4 20h16" stroke="${t.highlight}" stroke-width="1.5" stroke-linecap="round"/>
        </svg>`;
    }
    if (tier === 'small_business') {
        // Platinum Faceted Prism
        return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="flex-shrink:0;">
            <path d="M12 2L20 9.5 12 22 4 9.5 12 2z" fill="rgba(226,232,240,0.42)" stroke="${t.highlight}" stroke-width="1.5" stroke-linejoin="round"/>
            <path d="M4 9.5h16M12 2v20" stroke="rgba(255,255,255,0.6)" stroke-width="0.9"/>
        </svg>`;
    }
    if (tier === 'basic') {
        // Silver Shield Emblem
        return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="flex-shrink:0;">
            <path d="M12 3l8 3.2v5.6c0 4.5-3.2 8.2-8 9.2-4.8-1-8-4.7-8-9.2V6.2L12 3z" fill="rgba(203,213,225,0.28)" stroke="${t.highlight}" stroke-width="1.5" stroke-linejoin="round"/>
            <path d="M9 12.2l2 2 4-4.2" stroke="${t.highlight}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`;
    }
    // Free: minimal Slate ring
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="flex-shrink:0;">
        <circle cx="12" cy="12" r="8" stroke="${t.primary}" stroke-width="1.8"/>
        <circle cx="12" cy="12" r="2.5" fill="${t.primary}"/>
    </svg>`;
}

export function renderPlanTierBadgeHtml(code, labelOverride = '') {
    const tier = normalizePlanTier(code);
    const t = PLAN_THEMES[tier];
    const label = labelOverride || `${t.displayName}`;
    return `
        <span style="display:inline-flex;align-items:center;gap:5px;padding:0.2rem 0.62rem;border-radius:999px;background:${t.pillBg};border:1px solid ${t.pillBorder};color:${t.pillText};font-size:0.68rem;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;backdrop-filter:blur(8px);white-space:nowrap;">
            ${renderPlanTierIconSvg(tier, 13)}
            <span>${label}</span>
        </span>
    `;
}

export function getHeroFrameCss(code) {
    const tier = normalizePlanTier(code);
    const t = PLAN_THEMES[tier];
    if (tier === 'max') {
        return `border: 2px solid ${t.frameBorder}; box-shadow: ${t.frameShadow};`;
    }
    if (tier === 'large') {
        return `border: 1.5px solid ${t.frameBorder}; box-shadow: ${t.frameShadow};`;
    }
    if (tier === 'small_business') {
        return `border: 1.5px solid ${t.frameBorder}; box-shadow: ${t.frameShadow};`;
    }
    if (tier === 'basic') {
        return `border: 1.5px solid ${t.frameBorder}; box-shadow: ${t.frameShadow};`;
    }
    return `border: 1px solid ${t.frameBorder}; box-shadow: none;`;
}

/**
 * Curated Nano Banana Designer Wallpapers unlocked exclusively for Max Business.
 * Users can also upload their own custom image stored locally per workspace.
 */
export const MAX_DESIGNER_WALLPAPERS = [
    {
        id: 'max-citadel',
        label: 'Obsidian Citadel',
        subtitle: 'Floating tower and golden arcs',
        url: './assets/activation/max-citadel-wallpaper.jpg',
        breakSurface: true
    },
    {
        id: 'max-golden-diamond',
        label: 'Golden Diamond Atrium',
        subtitle: 'Twilight truss and diagrid skyline',
        url: './assets/activation/max-golden-diamond-bg.jpg',
        breakSurface: true
    },
    {
        id: 'large-gold-shop',
        label: 'Flagship Grand Atrium',
        subtitle: 'Multi-level golden twilight hall',
        url: './assets/activation/large-gold-shop-bg.jpg',
        breakSurface: false
    },
    {
        id: 'gold-lounge',
        label: 'Executive Gold Lounge',
        subtitle: 'Obsidian stone and brass skyline',
        url: './assets/activation/gold-workspace-banner.jpg',
        breakSurface: false
    },
    {
        id: 'platinum-atrium',
        label: 'Platinum Horizon',
        subtitle: 'Brushed steel blue-hour atrium',
        url: './assets/activation/small-business-platinum-bg.jpg',
        breakSurface: false
    }
];

export function getTierWorkspaceBannerUrl(code, workspaceId = '') {
    const tier = normalizePlanTier(code);
    const isPremium = tier === 'small_business' || tier === 'large' || tier === 'max';
    if (isPremium) {
        try {
            const key = `pl_max_wallpaper_${workspaceId || 'default'}`;
            const saved = localStorage.getItem(key);
            if (saved) return saved;
        } catch (_) { }
    }
    if (tier === 'max') return './assets/activation/max-citadel-wallpaper.jpg';
    if (tier === 'large') return './assets/activation/gold-workspace-banner.jpg';
    if (tier === 'small_business') return './assets/activation/small-business-platinum-bg.jpg';
    return '';
}

export function isPremiumBannerTier(code) {
    const tier = normalizePlanTier(code);
    return tier === 'small_business' || tier === 'large' || tier === 'max';
}

export function saveMaxCustomWallpaper(workspaceId, urlOrDataUrl) {
    try {
        const key = `pl_max_wallpaper_${workspaceId || 'default'}`;
        if (urlOrDataUrl) {
            localStorage.setItem(key, urlOrDataUrl);
        } else {
            localStorage.removeItem(key);
        }
        return true;
    } catch (_) {
        return false;
    }
}
