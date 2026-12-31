import { supabaseRepository } from '../services/supabaseRepository.js';
import {
    PLAN_THEMES,
    normalizePlanTier,
    renderPlanTierIconSvg
} from '../utils/planTierTheme.js';

/**
 * Top-Level Fullscreen Activation and Plan Upgrade Reveal Engine.
 * Zero spin / zero rotate animations — pure code-driven grand reveal choreography,
 * anamorphic light flares, staggered element entrances, pointer-interactive stars,
 * and a very minimal slow zoom-in / zoom-out background breathe.
 *
 * Precious-Metal Theme Mapping:
 * - free:           Slate (minimal calm reveal)
 * - basic:          Silver (minimal brushed metallic reveal)
 * - small_business: Platinum (Modern platinum atrium + brushed steel chamfered frame)
 * - large:          Gold (Grand flagship shop atrium + chamfered double-gold frame)
 * - max:            Gold and Diamond (Golden diamond truss atrium + pavé octagonal frame)
 *
 * Uses the real Workspace Logo inside the emblem box (falls back to monogram).
 * Zero Replay button, zero button arrows, zero technical words, zero vendor names, zero contractions.
 */

const OVERLAY_ID = 'pl-activation-overlay-root';
const STYLE_ID = 'pl-activation-overlay-styles';

const TIER_CONFIG = {
    free: {
        image: null,
        moteCount: 0,
        glintCount: 0,
        pulseCount: 0,
        introMs: 0,
        subtitle: 'Workspace Ready',
        tagline: 'Your workspace is ready. Start organizing products and billing.'
    },
    basic: {
        image: null,
        moteCount: 0,
        glintCount: 0,
        pulseCount: 0,
        introMs: 650,
        subtitle: 'Silver Tier Activated',
        tagline: 'Expanded capacity and daily billing tools are now active.'
    },
    small_business: {
        image: './assets/activation/small-business-platinum-bg.jpg',
        moteCount: 30,
        glintCount: 8,
        pulseCount: 1,
        introMs: 900,
        subtitle: 'Platinum Tier Activated',
        tagline: 'Collaborative retail power is now unlocked for your team.'
    },
    large: {
        image: './assets/activation/large-gold-shop-bg.jpg',
        moteCount: 54,
        glintCount: 12,
        pulseCount: 2,
        introMs: 1250,
        subtitle: 'Gold Tier Activated',
        tagline: 'Higher limits, multi-staff scale, and full operational command unlocked.'
    },
    max: {
        image: './assets/activation/max-golden-diamond-bg.jpg',
        moteCount: 84,
        glintCount: 20,
        pulseCount: 3,
        introMs: 1500,
        subtitle: 'Golden Diamond Tier Activated',
        tagline: 'Peak scale, broad-level control, and maximum capacity are now live.'
    }
};

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function renderStarSvg(size = 11, color = '#fde68a') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="flex-shrink:0;">
        <path d="M12 1L14.7 9.3L23 12L14.7 14.7L12 23L9.3 14.7L1 12L9.3 9.3L12 1Z"/>
    </svg>`;
}

function renderCloseIconSvg() {
    return `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" style="flex-shrink:0;">
        <path d="M18 6L6 18M6 6l12 12"/>
    </svg>`;
}

function renderDiamondStudSvg(size = 12) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="flex-shrink:0;filter:drop-shadow(0 0 5px rgba(254,249,195,0.85));">
        <circle cx="12" cy="12" r="9" fill="rgba(255,255,255,0.16)" stroke="rgba(254,243,199,0.75)" stroke-width="1.2"/>
        <polygon points="12,4 18,12 12,20 6,12" fill="#f8fafc" stroke="#fde68a" stroke-width="1"/>
        <polygon points="12,4 15.2,12 12,12" fill="#ffffff"/>
    </svg>`;
}

function renderWorkspaceEmblem(workspaceLogo, workspaceName, tier, theme) {
    if (workspaceLogo) {
        return `<img src="${escapeHtml(workspaceLogo)}" alt="${escapeHtml(workspaceName || 'Workspace')}" class="pl-act-emblem-img">`;
    }
    const cleanName = String(workspaceName || '').trim();
    if (cleanName && cleanName.toLowerCase() !== 'workspace created') {
        const initial = cleanName.charAt(0).toUpperCase();
        const fontSize = tier === 'max' ? '38px' : (tier === 'large' ? '36px' : '30px');
        const textShadow = (tier === 'max' || tier === 'large') ? `0 2px 18px ${theme.glow}` : 'none';
        const color = (tier === 'max' || tier === 'large') ? '#fef3c7' : theme.highlight;
        return `<span class="pl-act-emblem-mono" style="font-size:${fontSize};color:${color};text-shadow:${textShadow};">${escapeHtml(initial)}</span>`;
    }
    return renderPlanTierIconSvg(tier, tier === 'max' ? 40 : 32);
}

function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .pl-act-root {
            position: fixed;
            inset: 0;
            z-index: 999999;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
            color: #f8fafc;
            font-family: 'Plus Jakarta Sans', Inter, system-ui, -apple-system, sans-serif;
            opacity: 0;
            animation: plActFadeIn 0.42s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .pl-act-root.closing {
            animation: plActFadeOut 0.30s cubic-bezier(0.4, 0, 1, 1) forwards;
            pointer-events: none;
        }
        @keyframes plActFadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
        }
        @keyframes plActFadeOut {
            from { opacity: 1; transform: scale(1); }
            to { opacity: 0; transform: scale(1.015); }
        }

        /* High-Resolution Architectural Backdrop (very minimal slow zoom in/out, NO mouse move, NO rotation) */
        .pl-act-bg-wrap {
            position: absolute;
            inset: 0;
            overflow: hidden;
            pointer-events: none;
        }
        .pl-act-bg-img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            object-position: center;
            display: block;
            opacity: 0;
            transform: scale(1.03);
            animation:
                plActBgReveal 1.35s cubic-bezier(0.16, 1, 0.3, 1) forwards,
                plActBgSlowZoom 28s ease-in-out 1.35s infinite;
            will-change: transform, opacity;
        }
        @keyframes plActBgReveal {
            0% { opacity: 0; transform: scale(1.045); }
            100% { opacity: 1; transform: scale(1.00); }
        }
        @keyframes plActBgSlowZoom {
            0% { transform: scale(1.00); }
            50% { transform: scale(1.042); }
            100% { transform: scale(1.00); }
        }

        /* Grand Reveal Opening Light Flash & Anamorphic Flare (opacity + scale only, NO rotation) */
        .pl-act-flash {
            position: absolute;
            inset: 0;
            pointer-events: none;
            z-index: 3;
            background: radial-gradient(circle at 50% 48%, var(--act-flash-core) 0%, var(--act-glow) 34%, transparent 72%);
            opacity: 0;
            animation: plActFlashSurge 1.45s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @keyframes plActFlashSurge {
            0% { opacity: 0; transform: scale(0.55); }
            22% { opacity: 0.92; transform: scale(1.05); }
            100% { opacity: 0; transform: scale(1.38); }
        }
        .pl-act-flare {
            position: absolute;
            left: 50%;
            top: 50%;
            width: min(110vw, 1500px);
            height: 2px;
            pointer-events: none;
            z-index: 5;
            background: linear-gradient(90deg, transparent 0%, rgba(254, 243, 199, 0.16) 18%, var(--act-flare-peak) 50%, rgba(254, 243, 199, 0.16) 82%, transparent 100%);
            box-shadow: 0 0 28px 6px var(--act-glow), 0 0 8px 1px var(--act-flare-peak);
            transform: translate(-50%, -50%) scaleX(0.05);
            opacity: 0;
            animation: plActFlareStreak 1.5s cubic-bezier(0.16, 1, 0.3, 1) 0.08s forwards;
        }
        .pl-act-flare.sub {
            height: 1px;
            width: min(88vw, 1100px);
            top: 50%;
            opacity: 0;
            animation: plActFlareStreak 1.25s cubic-bezier(0.16, 1, 0.3, 1) 0.24s forwards;
        }
        @keyframes plActFlareStreak {
            0% { opacity: 0; transform: translate(-50%, -50%) scaleX(0.05); }
            26% { opacity: 1; transform: translate(-50%, -50%) scaleX(1.0); }
            100% { opacity: 0; transform: translate(-50%, -50%) scaleX(1.22); }
        }

        /* Vertical Reveal Beam behind Crest */
        .pl-act-vertical-beam {
            position: absolute;
            left: 50%;
            top: 50%;
            width: min(44vw, 460px);
            height: 100vh;
            pointer-events: none;
            z-index: 2;
            transform: translate(-50%, -50%) scaleX(0.35);
            background: linear-gradient(90deg, transparent 0%, var(--act-glow) 50%, transparent 100%);
            opacity: 0;
            animation: plActBeamPulse 2.4s cubic-bezier(0.16, 1, 0.3, 1) 0.05s forwards;
        }
        @keyframes plActBeamPulse {
            0% { opacity: 0; transform: translate(-50%, -50%) scaleX(0.25); }
            30% { opacity: 0.42; transform: translate(-50%, -50%) scaleX(1.0); }
            100% { opacity: 0.08; transform: translate(-50%, -50%) scaleX(1.18); }
        }

        /* Depth Vignette and Center Aura */
        .pl-act-vignette {
            position: absolute;
            inset: 0;
            pointer-events: none;
        }
        .pl-act-root.tier-max .pl-act-vignette {
            background:
                radial-gradient(circle at 50% 48%, rgba(251, 191, 36, 0.10) 0%, rgba(10, 9, 7, 0.24) 44%, rgba(5, 4, 3, 0.72) 100%);
        }
        .pl-act-root.tier-large .pl-act-vignette {
            background:
                radial-gradient(circle at 50% 48%, rgba(251, 191, 36, 0.08) 0%, rgba(12, 9, 5, 0.26) 46%, rgba(5, 4, 2, 0.74) 100%);
        }
        .pl-act-root.tier-small_business .pl-act-bg-img {
            filter: brightness(0.92) contrast(1.06);
        }
        .pl-act-root.tier-small_business .pl-act-vignette {
            background:
                radial-gradient(circle at 50% 48%, rgba(226, 232, 240, 0.08) 0%, rgba(12, 16, 22, 0.28) 46%, rgba(6, 8, 12, 0.72) 100%);
        }
        .pl-act-root.is-minimal .pl-act-vignette {
            background: radial-gradient(circle at 50% 35%, rgba(255, 255, 255, 0.045) 0%, rgba(0, 0, 0, 0.32) 100%);
        }

        /* Breathing Halo Glow (NO spin / NO rotate) */
        .pl-act-aura {
            position: absolute;
            left: 50%;
            top: 50%;
            width: min(76vw, 760px);
            height: min(56vh, 460px);
            transform: translate(-50%, -50%) scale(0.95);
            border-radius: 50%;
            background: radial-gradient(ellipse at center, var(--act-glow) 0%, transparent 72%);
            opacity: 0.45;
            pointer-events: none;
            animation: plActAuraPulse 5.2s ease-in-out infinite alternate;
        }
        @keyframes plActAuraPulse {
            0% { opacity: 0.30; transform: translate(-50%, -50%) scale(0.92); }
            100% { opacity: 0.62; transform: translate(-50%, -50%) scale(1.08); }
        }

        /* Expanding Linear Pulse Halo on Reveal (scale + opacity only, NO rotation) */
        .pl-act-pulse-ring {
            position: absolute;
            left: 50%;
            top: 50%;
            width: 240px;
            height: 240px;
            border-radius: 50%;
            border: 1.5px solid var(--act-cta-border);
            transform: translate(-50%, -50%) scale(0.45);
            opacity: 0;
            pointer-events: none;
            animation: plActPulseExpand 1.65s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .pl-act-pulse-ring.alt {
            border-color: rgba(224, 242, 254, 0.78);
        }
        @keyframes plActPulseExpand {
            0% { opacity: 0.75; transform: translate(-50%, -50%) scale(0.45); }
            100% { opacity: 0; transform: translate(-50%, -50%) scale(4.6); }
        }

        /* Code-Animated Atmospheric Particles and Glints */
        .pl-act-canvas {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
        }

        /* Top Chrome */
        .pl-act-topbar {
            position: fixed;
            top: 22px;
            left: 28px;
            right: 28px;
            z-index: 6;
            display: flex;
            align-items: center;
            justify-content: space-between;
            pointer-events: none;
        }
        .pl-act-topbar button { pointer-events: auto; }
        .pl-act-top-label {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            font-size: 11.5px;
            font-weight: 800;
            letter-spacing: 0.14em;
            text-transform: uppercase;
            color: var(--act-highlight);
            text-shadow: 0 2px 14px rgba(0, 0, 0, 0.78);
        }
        .pl-act-close-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 36px;
            height: 36px;
            padding: 0;
            border-radius: 50%;
            border: 1px solid rgba(255, 255, 255, 0.28);
            background: rgba(12, 13, 16, 0.62);
            backdrop-filter: blur(14px);
            color: #f8fafc;
            cursor: pointer;
            transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease, transform 0.14s ease;
        }
        .pl-act-root.is-minimal .pl-act-close-btn {
            border-color: rgba(255, 255, 255, 0.22);
            background: rgba(255, 255, 255, 0.06);
        }
        .pl-act-close-btn:hover {
            background: rgba(255, 255, 255, 0.18);
            border-color: rgba(255, 255, 255, 0.56);
            color: #ffffff;
            transform: scale(1.05);
        }

        /* Shared Action Buttons */
        .pl-act-pill-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            height: 38px;
            padding: 0 20px;
            border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.24);
            background: rgba(14, 14, 16, 0.60);
            backdrop-filter: blur(12px);
            color: #e2e8f0;
            font-size: 12.5px;
            font-weight: 600;
            cursor: pointer;
            transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease, transform 0.15s ease, box-shadow 0.2s ease;
        }
        .pl-act-pill-btn:hover {
            background: rgba(255, 255, 255, 0.14);
            border-color: rgba(255, 255, 255, 0.48);
            color: #ffffff;
        }
        .pl-act-pill-btn.primary {
            position: relative;
            overflow: hidden;
            height: 42px;
            padding: 0 28px;
            background: var(--act-cta-bg);
            border: 1.5px solid var(--act-cta-border);
            color: var(--act-cta-text);
            font-weight: 700;
            letter-spacing: 0.015em;
            box-shadow: 0 0 24px var(--act-glow), inset 0 1px 0 rgba(255, 255, 255, 0.34);
        }
        .pl-act-root.tier-max .pl-act-pill-btn.primary {
            background: linear-gradient(180deg, rgba(247, 224, 152, 0.94) 0%, rgba(212, 162, 62, 0.92) 55%, rgba(176, 122, 30, 0.94) 100%);
            color: #171206;
            border-color: #fef9c3;
            box-shadow: 0 0 0 2px rgba(217, 167, 68, 0.28), 0 8px 28px rgba(217, 155, 38, 0.40), inset 0 1px 0 rgba(255, 255, 255, 0.72);
        }
        .pl-act-root.tier-small_business .pl-act-pill-btn.primary {
            background: linear-gradient(180deg, rgba(248, 250, 252, 0.96) 0%, rgba(203, 213, 225, 0.94) 55%, rgba(148, 163, 184, 0.96) 100%);
            color: #0f172a;
            border-color: #ffffff;
            box-shadow: 0 0 22px rgba(226, 232, 240, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.85);
        }
        .pl-act-root.tier-large .pl-act-pill-btn.primary {
            background: linear-gradient(180deg, rgba(242, 212, 128, 0.95) 0%, rgba(206, 156, 56, 0.94) 100%);
            color: #1a1407;
            border-color: #fef3c7;
            box-shadow: 0 0 26px rgba(245, 158, 11, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.65);
        }
        .pl-act-pill-btn.primary:hover {
            filter: brightness(1.08);
            transform: translateY(-1px);
        }

        /* Stage Container (stationary — mouse pointer interacts with stars only) */
        .pl-act-stage-wrap {
            position: relative;
            z-index: 4;
            width: min(92vw, 760px);
            display: flex;
            flex-direction: column;
            align-items: center;
        }
        .pl-act-root.is-minimal .pl-act-stage-wrap {
            width: min(92vw, 540px);
        }
        /* Steady card width across all journey steps (zero horizontal jump) */
        .pl-act-root.tier-small_business .pl-act-stage-wrap {
            width: min(92vw, 720px);
        }
        .pl-act-root.tier-large .pl-act-stage-wrap {
            width: min(92vw, 780px);
        }
        .pl-act-root.tier-max .pl-act-stage-wrap {
            width: min(92vw, 760px);
        }

        /* Grand Reveal Card & Staggered Element Entrances (NO rotation) */
        @keyframes plActCardLift {
            0% { opacity: 0; transform: translateY(28px) scale(0.90); filter: blur(6px); }
            65% { opacity: 1; filter: blur(0px); }
            100% { opacity: 1; transform: translateY(0) scale(1); filter: blur(0px); }
        }
        @keyframes plActElemRise {
            0% { opacity: 0; transform: translateY(14px) scale(0.97); }
            100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes plActCrestReveal {
            0% { opacity: 0; transform: scale(0.68); filter: brightness(2.2) drop-shadow(0 0 36px rgba(254, 249, 195, 0.9)); }
            60% { opacity: 1; transform: scale(1.05); filter: brightness(1.3) drop-shadow(0 0 28px rgba(251, 191, 36, 0.65)); }
            100% { opacity: 1; transform: scale(1); filter: brightness(1) drop-shadow(0 0 20px rgba(251, 191, 36, 0.40)); }
        }
        @keyframes plActRuleDraw {
            0% { transform: scaleX(0); opacity: 0; }
            100% { transform: scaleX(1); opacity: 1; }
        }
        .pl-act-reveal-item {
            opacity: 0;
            animation: plActElemRise 0.62s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .pl-act-crest-enter {
            opacity: 0;
            animation: plActCrestReveal 0.85s cubic-bezier(0.16, 1, 0.3, 1) 0.10s forwards;
        }
        @keyframes plActSheenGlide {
            0% { transform: translateX(-125%); opacity: 0; }
            15% { opacity: 1; }
            75% { opacity: 1; }
            100% { transform: translateX(125%); opacity: 0; }
        }

        /* MINIMAL TIERS: Free (Slate), Basic (Silver), Small Business (Platinum) */
        .pl-act-root.is-minimal .pl-act-panel {
            position: relative;
            width: 100%;
            border-radius: 20px;
            padding: 36px 32px 30px;
            background: rgba(15, 18, 24, 0.92);
            border: 1px solid var(--act-accent-soft);
            box-shadow: 0 24px 64px rgba(0, 0, 0, 0.52);
            backdrop-filter: blur(18px);
            text-align: center;
            overflow: hidden;
            animation: plActCardLift 0.52s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .pl-act-root.tier-basic .pl-act-panel,
        .pl-act-root.tier-small_business .pl-act-panel {
            border-color: var(--act-frame-border);
            box-shadow: 0 26px 70px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 255, 255, 0.14);
        }

        /* SMALL BUSINESS: Brushed Platinum Double-Chamfered Steel Panel */
        .pl-act-plat-shell {
            position: relative;
            width: 100%;
            padding: 2px;
            clip-path: polygon(22px 0%, calc(100% - 22px) 0%, 100% 22px, 100% calc(100% - 22px), calc(100% - 22px) 100%, 22px 100%, 0% calc(100% - 22px), 0% 22px);
            background: linear-gradient(135deg, #ffffff 0%, #cbd5e1 28%, #f8fafc 52%, #64748b 78%, #e2e8f0 100%);
            filter: drop-shadow(0 28px 66px rgba(0, 0, 0, 0.72)) drop-shadow(0 0 20px rgba(226, 232, 240, 0.20));
            animation: plActCardLift 0.56s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .pl-act-plat-mid {
            position: relative;
            padding: 5px;
            clip-path: polygon(21px 0%, calc(100% - 21px) 0%, 100% 21px, 100% calc(100% - 21px), calc(100% - 21px) 100%, 21px 100%, 0% calc(100% - 21px), 0% 21px);
            background: rgba(15, 19, 25, 0.88);
            backdrop-filter: blur(18px);
        }
        .pl-act-plat-hair {
            padding: 1px;
            clip-path: polygon(17px 0%, calc(100% - 17px) 0%, 100% 17px, 100% calc(100% - 17px), calc(100% - 17px) 100%, 17px 100%, 0% calc(100% - 17px), 0% 17px);
            background: linear-gradient(145deg, rgba(255, 255, 255, 0.82), rgba(148, 163, 184, 0.42), rgba(241, 245, 249, 0.72));
        }
        .pl-act-plat-inner {
            position: relative;
            padding: 38px 42px 32px;
            clip-path: polygon(16px 0%, calc(100% - 16px) 0%, 100% 16px, 100% calc(100% - 16px), calc(100% - 16px) 100%, 16px 100%, 0% calc(100% - 16px), 0% 16px);
            background: linear-gradient(168deg, rgba(28, 33, 41, 0.88) 0%, rgba(14, 17, 22, 0.93) 56%, rgba(20, 24, 30, 0.90) 100%);
            text-align: center;
            overflow: hidden;
        }
        .pl-act-plat-inner::after {
            content: '';
            position: absolute;
            inset: 0;
            background: linear-gradient(115deg, transparent 28%, rgba(248, 250, 252, 0.10) 48%, transparent 66%);
            transform: translateX(-125%);
            animation: plActSheenGlide 7.6s ease-in-out 0.55s infinite;
            pointer-events: none;
        }

        /* LARGE BUSINESS: Chamfered Double-Line Gold Frame with 4 Diamond Corner Studs */
        .pl-act-large-shell {
            position: relative;
            width: 100%;
            padding: 2px;
            clip-path: polygon(22px 0%, calc(100% - 22px) 0%, 100% 22px, 100% calc(100% - 22px), calc(100% - 22px) 100%, 22px 100%, 0% calc(100% - 22px), 0% 22px);
            background: linear-gradient(135deg, #fef3c7 0%, #c89632 28%, #f8df96 52%, #9a6c1d 78%, #fef3c7 100%);
            filter: drop-shadow(0 28px 68px rgba(0, 0, 0, 0.78)) drop-shadow(0 0 24px rgba(217, 155, 38, 0.24));
            animation: plActCardLift 0.58s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .pl-act-large-mid {
            padding: 6px;
            clip-path: polygon(21px 0%, calc(100% - 21px) 0%, 100% 21px, 100% calc(100% - 21px), calc(100% - 21px) 100%, 21px 100%, 0% calc(100% - 21px), 0% 21px);
            background: rgba(15, 13, 9, 0.90);
            backdrop-filter: blur(18px);
        }
        .pl-act-large-hair {
            padding: 1.5px;
            clip-path: polygon(16px 0%, calc(100% - 16px) 0%, 100% 16px, 100% calc(100% - 16px), calc(100% - 16px) 100%, 16px 100%, 0% calc(100% - 16px), 0% 16px);
            background: linear-gradient(155deg, rgba(254, 243, 199, 0.85), rgba(206, 156, 56, 0.50), rgba(254, 243, 199, 0.75));
        }
        .pl-act-large-inner {
            position: relative;
            padding: 40px 44px 34px;
            clip-path: polygon(15px 0%, calc(100% - 15px) 0%, 100% 15px, 100% calc(100% - 15px), calc(100% - 15px) 100%, 15px 100%, 0% calc(100% - 15px), 0% 15px);
            background: linear-gradient(168deg, rgba(24, 21, 15, 0.88) 0%, rgba(12, 11, 8, 0.93) 56%, rgba(18, 15, 10, 0.90) 100%);
            text-align: center;
            overflow: hidden;
        }
        .pl-act-large-inner::after {
            content: '';
            position: absolute;
            inset: 0;
            background: linear-gradient(115deg, transparent 28%, rgba(254, 243, 199, 0.12) 48%, transparent 66%);
            transform: translateX(-125%);
            animation: plActSheenGlide 6.8s ease-in-out 0.45s infinite;
            pointer-events: none;
        }
        .pl-act-corner-stud {
            position: absolute;
            z-index: 3;
            pointer-events: none;
            animation: plActStudTwinkle 3.8s ease-in-out infinite alternate;
        }
        .pl-act-corner-stud.tl { top: 14px; left: 14px; }
        .pl-act-corner-stud.tr { top: 14px; right: 14px; animation-delay: 0.9s; }
        .pl-act-corner-stud.bl { bottom: 14px; left: 14px; animation-delay: 1.8s; }
        .pl-act-corner-stud.br { bottom: 14px; right: 14px; animation-delay: 2.7s; }
        @keyframes plActStudTwinkle {
            0% { opacity: 0.72; transform: scale(0.94); }
            100% { opacity: 1; transform: scale(1.10); }
        }

        /* MAX BUSINESS: Double-Chamfered Octagonal Gold and Diamond Pavé Beaded Panel */
        .pl-act-max-shell {
            position: relative;
            width: 100%;
            padding: 3px;
            clip-path: polygon(30px 0%, calc(100% - 30px) 0%, 100% 30px, 100% calc(100% - 30px), calc(100% - 30px) 100%, 30px 100%, 0% calc(100% - 30px), 0% 30px);
            background: linear-gradient(135deg, #ffffff 0%, #fef3c7 18%, #d4a13c 44%, #e0f2fe 62%, #fef9c3 82%, #a8741e 100%);
            filter: drop-shadow(0 30px 76px rgba(0, 0, 0, 0.82)) drop-shadow(0 0 32px rgba(251, 191, 36, 0.30));
            animation: plActCardLift 0.62s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .pl-act-max-mid {
            position: relative;
            padding: 6px;
            clip-path: polygon(28px 0%, calc(100% - 28px) 0%, 100% 28px, 100% calc(100% - 28px), calc(100% - 28px) 100%, 28px 100%, 0% calc(100% - 28px), 0% 28px);
            background: rgba(13, 12, 9, 0.92);
            backdrop-filter: blur(20px);
        }
        .pl-act-pave-svg {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
            z-index: 3;
            animation: plActPaveShimmer 4.4s ease-in-out infinite alternate;
        }
        @keyframes plActPaveShimmer {
            0% { opacity: 0.72; }
            100% { opacity: 1; }
        }
        .pl-act-max-hair {
            padding: 1px;
            clip-path: polygon(24px 0%, calc(100% - 24px) 0%, 100% 24px, 100% calc(100% - 24px), calc(100% - 24px) 100%, 24px 100%, 0% calc(100% - 24px), 0% 24px);
            background: linear-gradient(145deg, rgba(254, 249, 195, 0.80), rgba(224, 242, 254, 0.45), rgba(212, 161, 60, 0.65), rgba(254, 243, 199, 0.75));
        }
        .pl-act-max-inner {
            position: relative;
            padding: 40px 42px 34px;
            clip-path: polygon(23px 0%, calc(100% - 23px) 0%, 100% 23px, 100% calc(100% - 23px), calc(100% - 23px) 100%, 23px 100%, 0% calc(100% - 23px), 0% 23px);
            background: linear-gradient(166deg, rgba(26, 22, 15, 0.88) 0%, rgba(12, 11, 8, 0.94) 55%, rgba(18, 15, 10, 0.91) 100%);
            text-align: center;
            overflow: hidden;
        }
        .pl-act-max-inner::after {
            content: '';
            position: absolute;
            inset: 0;
            background: linear-gradient(115deg, transparent 26%, rgba(254, 249, 195, 0.14) 48%, rgba(224, 242, 254, 0.08) 54%, transparent 68%);
            transform: translateX(-125%);
            animation: plActSheenGlide 6.2s ease-in-out 0.45s infinite;
            pointer-events: none;
        }

        /* Emblem Crest holding real Workspace Logo */
        .pl-act-emblem {
            width: 74px;
            height: 74px;
            margin: 0 auto 20px;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
            background: rgba(16, 18, 22, 0.88);
            border: 1px solid var(--act-accent-soft);
            border-radius: 18px;
        }
        .pl-act-emblem-img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            padding: 0;
            display: block;
        }
        .pl-act-emblem-mono {
            font-weight: 800;
            letter-spacing: -0.03em;
            line-height: 1;
        }
        .pl-act-crest-frame {
            width: 92px;
            height: 92px;
            margin: 0 auto 20px;
            padding: 4px;
            clip-path: polygon(24% 0%, 76% 0%, 100% 24%, 100% 76%, 76% 100%, 24% 100%, 0% 76%, 0% 24%);
            background: linear-gradient(145deg, #fffdf2 0%, #f7dc88 26%, #9b6b18 58%, #e0f2fe 84%, #fde68a 100%);
            filter: drop-shadow(0 0 20px rgba(251, 191, 36, 0.40));
            display: flex;
            align-items: center;
            justify-content: center;
            animation: plActCrestGlow 3.6s ease-in-out infinite alternate;
        }
        .pl-act-root.tier-large .pl-act-crest-frame {
            width: 86px;
            height: 86px;
            background: linear-gradient(145deg, #fef3c7 0%, #e4b54b 36%, #8f6216 74%, #fde68a 100%);
            filter: drop-shadow(0 0 18px rgba(245, 158, 11, 0.34));
        }
        @keyframes plActCrestGlow {
            0% { filter: drop-shadow(0 0 14px rgba(251, 191, 36, 0.28)); }
            100% { filter: drop-shadow(0 0 26px rgba(254, 243, 199, 0.52)); }
        }
        .pl-act-crest-inner {
            width: 100%;
            height: 100%;
            clip-path: polygon(24% 0%, 76% 0%, 100% 24%, 100% 76%, 76% 100%, 24% 100%, 0% 76%, 0% 24%);
            background: linear-gradient(165deg, #2d2412 0%, #100d07 100%);
            border: 0;
            padding: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
        }

        /* Intro-Only Step (NO spin / NO rotate) */
        .pl-act-intro-only {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 12px;
            padding: 28px 38px;
            border-radius: 20px;
            animation: plActCardLift 0.55s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .pl-act-root.tier-small_business .pl-act-crest-frame {
            width: 82px;
            height: 82px;
            background: linear-gradient(145deg, #ffffff 0%, #cbd5e1 36%, #64748b 74%, #e2e8f0 100%);
            filter: drop-shadow(0 0 16px rgba(226, 232, 240, 0.30));
        }
        .pl-act-root.tier-small_business .pl-act-crest-inner {
            background: linear-gradient(165deg, #27303c 0%, #0f1318 100%);
            border-color: rgba(241, 245, 249, 0.52);
        }
        .pl-act-root.tier-small_business .pl-act-intro-only,
        .pl-act-root.tier-large .pl-act-intro-only,
        .pl-act-root.tier-max .pl-act-intro-only {
            background: rgba(12, 13, 16, 0.52);
            backdrop-filter: blur(12px);
            border: 1px solid rgba(255, 255, 255, 0.22);
        }

        /* Typography */
        .pl-act-eyebrow-row {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            margin-bottom: 14px;
        }
        .pl-act-eyebrow {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            font-size: 10.5px;
            font-weight: 800;
            letter-spacing: 0.14em;
            text-transform: uppercase;
            color: var(--act-highlight);
            padding: 5px 14px;
            border-radius: 999px;
            border: 1px solid var(--act-accent-soft);
            background: rgba(255, 255, 255, 0.05);
        }
        .pl-act-title {
            margin: 0;
            font-size: clamp(26px, 4.0vw, 40px);
            font-weight: 800;
            letter-spacing: -0.028em;
            line-height: 1.1;
            color: #ffffff;
        }
        .pl-act-root.tier-max .pl-act-title {
            background: linear-gradient(180deg, #fffdf4 0%, #f6df9d 54%, #d6a442 100%);
            -webkit-background-clip: text;
            background-clip: text;
            color: transparent;
        }
        .pl-act-plan-rule {
            margin: 14px auto 0;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 12px;
            max-width: 440px;
        }
        .pl-act-plan-rule-line {
            flex: 1;
            height: 1px;
            background: linear-gradient(90deg, transparent, var(--act-accent-soft));
            transform-origin: right center;
            opacity: 0;
            animation: plActRuleDraw 0.72s cubic-bezier(0.16, 1, 0.3, 1) 0.38s forwards;
        }
        .pl-act-plan-rule-line.right {
            background: linear-gradient(90deg, var(--act-accent-soft), transparent);
            transform-origin: left center;
        }
        .pl-act-plan-line {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            font-size: clamp(18px, 2.4vw, 23px);
            font-weight: 800;
            color: var(--act-highlight);
            letter-spacing: -0.015em;
            white-space: nowrap;
        }
        .pl-act-metal-tag {
            margin-top: 8px;
            display: inline-flex;
            align-items: center;
            gap: 8px;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.16em;
            text-transform: uppercase;
            color: var(--act-accent);
        }
        .pl-act-desc {
            margin: 12px auto 0;
            max-width: 470px;
            font-size: 13.5px;
            line-height: 1.56;
            color: #d6d3cb;
        }
        .pl-act-root.is-minimal .pl-act-desc {
            color: #cbd5e1;
        }

        /* In-place Animated Height Viewport & Directional Slide Content */
        .pl-act-viewport {
            position: relative;
            width: 100%;
            overflow: hidden;
            transition: height 0.46s cubic-bezier(0.22, 1, 0.36, 1);
            will-change: height;
        }
        .pl-act-slide {
            width: 100%;
            transition: opacity 0.34s cubic-bezier(0.22, 1, 0.36, 1), transform 0.38s cubic-bezier(0.22, 1, 0.36, 1);
            will-change: opacity, transform;
        }
        .pl-act-slide.pl-slide-exit-next {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            opacity: 0;
            transform: translateX(-18px);
            pointer-events: none;
        }
        .pl-act-slide.pl-slide-exit-prev {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            opacity: 0;
            transform: translateX(18px);
            pointer-events: none;
        }
        .pl-act-slide.pl-slide-enter-next {
            opacity: 0;
            transform: translateX(18px);
        }
        .pl-act-slide.pl-slide-enter-prev {
            opacity: 0;
            transform: translateX(-18px);
        }

        /* Benefits and Compare Sections (Subscription Upgrade Flow) */
        .pl-act-benefit-grid {
            margin-top: 20px;
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
            gap: 11px;
            text-align: left;
        }
        .pl-act-benefit-card {
            position: relative;
            border: 1px solid rgba(254, 243, 199, 0.14);
            background: linear-gradient(160deg, rgba(255, 255, 255, 0.055) 0%, rgba(255, 255, 255, 0.025) 100%);
            border-radius: 13px;
            padding: 15px 16px;
            opacity: 0;
            transform: translateY(8px);
            animation: plActStaggerIn 0.38s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            overflow: hidden;
        }
        .pl-act-benefit-card::before {
            content: '';
            position: absolute;
            top: 0;
            left: 14px;
            right: 14px;
            height: 1px;
            background: linear-gradient(90deg, transparent, var(--act-accent-soft), transparent);
            pointer-events: none;
        }
        @keyframes plActStaggerIn {
            to { opacity: 1; transform: translateY(0); }
        }
        .pl-act-benefit-title {
            font-size: 13px;
            font-weight: 700;
            color: #ffffff;
            display: flex;
            align-items: center;
            gap: 7px;
        }
        .pl-act-benefit-sub {
            margin-top: 5px;
            font-size: 11.5px;
            line-height: 1.45;
            color: #a8a29e;
        }
        .pl-act-compare {
            margin-top: 18px;
            border: 1px solid rgba(254, 243, 199, 0.14);
            border-radius: 14px;
            overflow: hidden;
            text-align: left;
            background: rgba(255, 255, 255, 0.028);
        }
        .pl-act-compare-row {
            display: grid;
            grid-template-columns: 1.35fr 0.9fr 1fr auto;
            gap: 12px;
            align-items: center;
            padding: 11px 16px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.075);
            font-size: 12.5px;
        }
        .pl-act-compare-row:last-child { border-bottom: none; }
        .pl-act-compare-row.head {
            font-size: 10.5px;
            font-weight: 800;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: #a8a29e;
            background: rgba(255, 255, 255, 0.035);
        }
        .pl-act-compare-metric {
            display: flex;
            flex-direction: column;
            gap: 5px;
        }
        .pl-act-bar-track {
            width: 100%;
            height: 3px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.09);
            overflow: hidden;
        }
        .pl-act-bar-fill {
            height: 100%;
            width: 0;
            border-radius: 999px;
            background: linear-gradient(90deg, var(--act-accent), var(--act-highlight));
            transition: width 0.65s cubic-bezier(0.22, 1, 0.36, 1) 0.18s;
        }
        .pl-act-delta {
            font-size: 10.5px;
            font-weight: 700;
            color: var(--act-highlight);
            background: rgba(251, 191, 36, 0.14);
            border: 1px solid var(--act-accent-soft);
            padding: 2px 9px;
            border-radius: 999px;
            white-space: nowrap;
        }

        /* 4th Journey Step: Readiness Summary Grid */
        .pl-act-ready-grid {
            margin-top: 20px;
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 11px;
            text-align: left;
        }
        .pl-act-ready-card {
            border: 1px solid rgba(254, 243, 199, 0.15);
            background: linear-gradient(165deg, rgba(255, 255, 255, 0.05) 0%, rgba(255, 255, 255, 0.02) 100%);
            border-radius: 13px;
            padding: 15px;
            opacity: 0;
            transform: translateY(8px);
            animation: plActStaggerIn 0.38s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .pl-act-ready-kicker {
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 0.1em;
            text-transform: uppercase;
            color: var(--act-accent);
        }
        .pl-act-ready-title {
            margin-top: 6px;
            font-size: 13.5px;
            font-weight: 700;
            color: #ffffff;
        }
        .pl-act-ready-sub {
            margin-top: 4px;
            font-size: 11.5px;
            line-height: 1.45;
            color: #a8a29e;
        }

        /* Persistent Footer with Smooth Sliding Stepper Indicator */
        .pl-act-footer {
            margin-top: 22px;
            padding-top: 18px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 16px;
        }
        .pl-act-stepper {
            position: relative;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            padding: 4px;
            border-radius: 999px;
            border: 1px solid rgba(254, 243, 199, 0.16);
            background: rgba(8, 8, 10, 0.54);
            box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.38);
            flex-wrap: nowrap;
        }
        .pl-act-stepper-indicator {
            position: absolute;
            top: 4px;
            bottom: 4px;
            left: 0;
            border-radius: 999px;
            border: 1px solid var(--act-accent-soft);
            background: linear-gradient(180deg, rgba(251, 191, 36, 0.22) 0%, rgba(180, 122, 30, 0.16) 100%);
            box-shadow: 0 0 14px rgba(251, 191, 36, 0.18), inset 0 1px 0 rgba(254, 243, 199, 0.28);
            transition: transform 0.38s cubic-bezier(0.22, 1, 0.36, 1), width 0.38s cubic-bezier(0.22, 1, 0.36, 1);
            pointer-events: none;
            z-index: 0;
        }
        .pl-act-root.tier-small_business .pl-act-stepper-indicator {
            background: linear-gradient(180deg, rgba(241, 245, 249, 0.22) 0%, rgba(148, 163, 184, 0.16) 100%);
            box-shadow: 0 0 12px rgba(226, 232, 240, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.32);
        }
        .pl-act-root.is-minimal .pl-act-stepper-indicator {
            background: rgba(226, 232, 240, 0.16);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
        }
        .pl-act-dot-btn {
            position: relative;
            z-index: 1;
            height: 29px;
            padding: 0 15px;
            border-radius: 999px;
            border: none;
            background: transparent;
            color: #a8a29e;
            font-size: 10.5px;
            font-weight: 700;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            cursor: pointer;
            white-space: nowrap;
            transition: color 0.24s ease;
        }
        .pl-act-dot-btn:hover {
            color: #f8fafc;
        }
        .pl-act-dot-btn.active {
            color: var(--act-highlight);
        }
        .pl-act-root.is-minimal .pl-act-dot-btn.active {
            color: #ffffff;
        }
        .pl-act-dot-btn:disabled,
        .pl-act-pill-btn:disabled {
            opacity: 0.72;
            cursor: default;
        }

        .pl-act-cta-row {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            min-height: 44px;
        }
        .pl-act-back-btn {
            overflow: hidden;
            white-space: nowrap;
            transition: opacity 0.26s ease, max-width 0.34s cubic-bezier(0.22, 1, 0.36, 1), padding 0.34s cubic-bezier(0.22, 1, 0.36, 1), margin 0.34s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s ease, background 0.2s ease;
            max-width: 120px;
            border-color: rgba(254, 243, 199, 0.22);
        }
        .pl-act-back-btn.is-hidden {
            opacity: 0;
            max-width: 0;
            padding-left: 0;
            padding-right: 0;
            margin-right: -10px;
            border-width: 0;
            pointer-events: none;
        }
        .pl-act-cta-label {
            display: inline-block;
            transition: opacity 0.18s ease, transform 0.18s ease;
        }
        .pl-act-cta-label.is-swapping {
            opacity: 0;
            transform: translateY(-4px);
        }

        @media (max-width: 900px) {
            .pl-act-stage-wrap {
                width: min(94vw, 620px);
            }
            .pl-act-ready-grid {
                grid-template-columns: repeat(2, minmax(0, 1fr));
            }
            .pl-act-benefit-grid {
                grid-template-columns: repeat(2, minmax(0, 1fr));
            }
        }

        @media (max-width: 680px) {
            .pl-act-root {
                height: 100dvh;
                align-items: flex-start;
                overflow-y: auto;
                overflow-x: hidden;
                -webkit-overflow-scrolling: touch;
                padding: calc(64px + env(safe-area-inset-top, 0px)) 12px calc(28px + env(safe-area-inset-bottom, 0px));
                box-sizing: border-box;
            }
            .pl-act-topbar {
                top: 0;
                left: 0;
                right: 0;
                padding: calc(12px + env(safe-area-inset-top, 0px)) 14px 10px;
                background: linear-gradient(180deg, rgba(10, 11, 14, 0.72) 0%, transparent 100%);
            }
            .pl-act-top-label {
                font-size: 10.5px;
                letter-spacing: 0.11em;
            }
            .pl-act-close-btn {
                width: 40px;
                height: 40px;
            }
            .pl-act-stage-wrap,
            .pl-act-root.is-minimal .pl-act-stage-wrap,
            .pl-act-root.tier-small_business .pl-act-stage-wrap,
            .pl-act-root.tier-large .pl-act-stage-wrap,
            .pl-act-root.tier-max .pl-act-stage-wrap {
                width: 100% !important;
                max-width: 500px;
                margin: auto 0;
            }
            .pl-act-root.is-minimal .pl-act-panel {
                padding: 26px 18px 22px;
                border-radius: 18px;
            }
            .pl-act-plat-shell,
            .pl-act-large-shell,
            .pl-act-max-shell {
                clip-path: polygon(16px 0%, calc(100% - 16px) 0%, 100% 16px, 100% calc(100% - 16px), calc(100% - 16px) 100%, 16px 100%, 0% calc(100% - 16px), 0% 16px);
            }
            .pl-act-plat-mid,
            .pl-act-large-mid,
            .pl-act-max-mid {
                padding: 4px;
                clip-path: polygon(15px 0%, calc(100% - 15px) 0%, 100% 15px, 100% calc(100% - 15px), calc(100% - 15px) 100%, 15px 100%, 0% calc(100% - 15px), 0% 15px);
            }
            .pl-act-plat-hair,
            .pl-act-large-hair,
            .pl-act-max-hair {
                clip-path: polygon(13px 0%, calc(100% - 13px) 0%, 100% 13px, 100% calc(100% - 13px), calc(100% - 13px) 100%, 13px 100%, 0% calc(100% - 13px), 0% 13px);
            }
            .pl-act-plat-inner,
            .pl-act-large-inner,
            .pl-act-max-inner {
                padding: 26px 16px 20px;
                clip-path: polygon(12px 0%, calc(100% - 12px) 0%, 100% 12px, 100% calc(100% - 12px), calc(100% - 12px) 100%, 12px 100%, 0% calc(100% - 12px), 0% 12px);
            }
            .pl-act-corner-stud {
                transform: scale(0.8);
            }
            .pl-act-corner-stud.tl { top: 9px; left: 9px; }
            .pl-act-corner-stud.tr { top: 9px; right: 9px; }
            .pl-act-corner-stud.bl { bottom: 9px; left: 9px; }
            .pl-act-corner-stud.br { bottom: 9px; right: 9px; }
            .pl-act-emblem {
                width: 64px;
                height: 64px;
                margin-bottom: 14px;
            }
            .pl-act-crest-frame,
            .pl-act-root.tier-large .pl-act-crest-frame,
            .pl-act-root.tier-small_business .pl-act-crest-frame {
                width: 72px;
                height: 72px;
                margin-bottom: 14px;
            }
            .pl-act-title {
                font-size: clamp(22px, 6.2vw, 30px);
                line-height: 1.14;
            }
            .pl-act-plan-rule {
                gap: 8px;
                margin-top: 10px;
            }
            .pl-act-plan-line {
                font-size: 16px;
                white-space: normal;
                text-align: center;
                line-height: 1.25;
            }
            .pl-act-metal-tag {
                font-size: 10px;
                letter-spacing: 0.13em;
            }
            .pl-act-desc {
                font-size: 12.5px;
                line-height: 1.5;
                margin-top: 10px;
            }
            .pl-act-benefit-grid,
            .pl-act-ready-grid {
                grid-template-columns: 1fr;
                gap: 9px;
                margin-top: 16px;
            }
            .pl-act-benefit-card,
            .pl-act-ready-card {
                padding: 13px 14px;
            }
            /* Show ALL compare data including the delta badge in clean stacked mobile rows */
            .pl-act-compare {
                margin-top: 14px;
            }
            .pl-act-compare-row.head {
                display: none;
            }
            .pl-act-compare-row {
                grid-template-columns: minmax(0, 1fr) auto;
                grid-template-areas:
                    "metric delta"
                    "prev next";
                gap: 6px 10px;
                padding: 12px 14px;
                font-size: 12px;
            }
            .pl-act-compare-row > :nth-child(1) { grid-area: metric; }
            .pl-act-compare-row > :nth-child(2) { grid-area: prev; font-size: 11px; color: #9ca3af; }
            .pl-act-compare-row > :nth-child(3) { grid-area: next; font-size: 12.5px; font-weight: 700; text-align: right; color: #f8fafc; }
            .pl-act-compare-row > :nth-child(4) { grid-area: delta; display: inline-flex; justify-self: end; }
            .pl-act-footer {
                margin-top: 18px;
                padding-top: 14px;
                gap: 12px;
                width: 100%;
            }
            .pl-act-stepper {
                width: 100%;
                display: flex;
                justify-content: space-between;
                box-sizing: border-box;
                padding: 3px;
            }
            .pl-act-dot-btn {
                flex: 1;
                height: 32px;
                padding: 0 6px;
                font-size: 9.5px;
                letter-spacing: 0.04em;
            }
            .pl-act-cta-row {
                width: 100%;
                gap: 8px;
            }
            .pl-act-cta-row .pl-act-pill-btn.primary {
                flex: 1;
                height: 46px;
                padding: 0 18px;
                font-size: 13px;
            }
            .pl-act-back-btn {
                height: 46px;
                padding: 0 16px;
                max-width: 108px;
            }
            .pl-act-intro-only {
                padding: 22px 24px;
                width: calc(100% - 24px);
                max-width: 340px;
                box-sizing: border-box;
            }
        }
        @media (prefers-reduced-motion: reduce) {
            .pl-act-bg-img, .pl-act-aura, .pl-act-flash, .pl-act-flare, .pl-act-vertical-beam,
            .pl-act-large-inner::after, .pl-act-max-inner::after, .pl-act-pave-svg,
            .pl-act-corner-stud, .pl-act-crest-frame, .pl-act-reveal-item, .pl-act-crest-enter,
            .pl-act-plan-rule-line {
                animation: none !important;
                opacity: 1 !important;
                transform: none !important;
            }
            .pl-act-bg-img { transform: scale(1.00) !important; }
            .pl-act-flash, .pl-act-flare, .pl-act-vertical-beam { display: none !important; }
        }
    `;
    document.head.appendChild(style);
}

/**
 * Code-driven rising golden embers and twinkling 4-point diamond glints.
 * Mouse pointer interacts EXCLUSIVELY with the stars & embers (gentle scatter,
 * proximity bloom/brightening, and sparse trailing diamond stardust).
 * Strictly zero rotation / zero spin.
 */
function startAmbientCanvas(canvas, tierKey) {
    const cfg = TIER_CONFIG[tierKey];
    if (!canvas || !cfg || (cfg.moteCount <= 0 && cfg.glintCount <= 0)) return () => { };
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return () => { };
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return () => { };

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);
    let rafId = null;
    let frame = 0;

    // Pointer state (used strictly by canvas stars)
    let pointerActive = false;
    let px = -9999;
    let py = -9999;
    let lastTrailX = -9999;
    let lastTrailY = -9999;

    const onResize = () => {
        width = canvas.width = window.innerWidth;
        height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    const isMax = tierKey === 'max';
    const isPlat = tierKey === 'small_business';
    const moteColors = isMax
        ? ['#fef9c3', '#fde68a', '#fbbf24', '#e0f2fe', '#ffffff']
        : (isPlat
            ? ['#ffffff', '#f1f5f9', '#cbd5e1', '#dbeafe']
            : ['#fef3c7', '#fde68a', '#f5b942', '#d99b26']);

    const trailSparks = [];

    const onPointerMove = (e) => {
        px = e.clientX;
        py = e.clientY;
        pointerActive = true;

        const distMoved = Math.hypot(px - lastTrailX, py - lastTrailY);
        if (distMoved > 20) {
            lastTrailX = px;
            lastTrailY = py;
            const spawnCount = isMax ? 2 : 1;
            for (let k = 0; k < spawnCount; k++) {
                trailSparks.push({
                    x: px + (Math.random() - 0.5) * 20,
                    y: py + (Math.random() - 0.5) * 20,
                    vx: (Math.random() - 0.5) * 0.45,
                    vy: -0.35 - Math.random() * 0.55,
                    size: (isMax ? 4.8 : 3.8) + Math.random() * 3.8,
                    life: 1.0,
                    decay: 0.022 + Math.random() * 0.018,
                    color: moteColors[Math.floor(Math.random() * moteColors.length)],
                    isStar: Math.random() < (isMax ? 0.65 : 0.45)
                });
            }
            if (trailSparks.length > 64) {
                trailSparks.splice(0, trailSparks.length - 64);
            }
        }
    };
    const onPointerLeave = () => {
        pointerActive = false;
        px = -9999;
        py = -9999;
    };
    window.addEventListener('mousemove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave);

    const motes = Array.from({ length: cfg.moteCount }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        ox: 0,
        oy: 0,
        r: (isMax ? 2.1 : 1.75) * (0.45 + Math.random() * 0.9),
        vy: 0.20 + Math.random() * 0.36,
        swayAmp: 0.12 + Math.random() * 0.22,
        phase: Math.random() * Math.PI * 2,
        color: moteColors[i % moteColors.length]
    }));

    // Faceted stationary twinkling stars placed around the architectural framing
    const glints = Array.from({ length: cfg.glintCount }, (_, i) => {
        const edgeSide = i % 4;
        let gx = Math.random() * width;
        let gy = Math.random() * height;
        if (edgeSide === 0) gx = width * (0.06 + Math.random() * 0.20);
        if (edgeSide === 1) gx = width * (0.74 + Math.random() * 0.20);
        if (edgeSide === 2) gy = height * (0.06 + Math.random() * 0.20);
        if (edgeSide === 3) gy = height * (0.74 + Math.random() * 0.20);
        return {
            baseX: gx,
            baseY: gy,
            x: gx,
            y: gy,
            size: (isMax ? 9.5 : 7.5) + Math.random() * 6.5,
            phase: Math.random() * Math.PI * 2,
            speed: 0.024 + Math.random() * 0.026,
            boost: 0,
            color: isMax && i % 3 === 0 ? '#e0f2fe' : (isPlat ? '#f1f5f9' : '#fef3c7')
        };
    });

    const drawFourPointStar = (cx, cy, s, alpha, color, glowBlur = 10) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = glowBlur;
        ctx.beginPath();
        ctx.moveTo(cx, cy - s);
        ctx.lineTo(cx + s * 0.18, cy - s * 0.18);
        ctx.lineTo(cx + s, cy);
        ctx.lineTo(cx + s * 0.18, cy + s * 0.18);
        ctx.lineTo(cx, cy + s);
        ctx.lineTo(cx - s * 0.18, cy + s * 0.18);
        ctx.lineTo(cx - s, cy);
        ctx.lineTo(cx - s * 0.18, cy - s * 0.18);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    };

    const draw = () => {
        frame++;
        ctx.clearRect(0, 0, width, height);

        const interactRadius = isMax ? 165 : 135;

        // Rising golden dust motes and bokeh embers with gentle pointer scatter & bloom
        for (const m of motes) {
            m.y -= m.vy;
            m.x += Math.sin(frame * 0.012 + m.phase) * m.swayAmp;
            if (m.y < -16) {
                m.y = height + 12;
                m.x = Math.random() * width;
                m.ox = 0;
                m.oy = 0;
            }
            if (m.x < -16) m.x = width + 12;
            if (m.x > width + 16) m.x = -12;

            let nearBoost = 0;
            if (pointerActive) {
                const dx = (m.x + m.ox) - px;
                const dy = (m.y + m.oy) - py;
                const d = Math.hypot(dx, dy);
                if (d < interactRadius && d > 1) {
                    const f = (1 - d / interactRadius);
                    nearBoost = f;
                    m.ox += (dx / d) * f * 1.45;
                    m.oy += (dy / d) * f * 1.45;
                }
            }
            m.ox *= 0.94;
            m.oy *= 0.94;

            const rx = m.x + m.ox;
            const ry = m.y + m.oy;
            const pulse = 0.24 + 0.56 * (0.5 + 0.5 * Math.sin(frame * 0.03 + m.phase));
            const alpha = Math.min(1, pulse + nearBoost * 0.55);

            if (nearBoost > 0.35 && isMax) {
                drawFourPointStar(rx, ry, m.r * (2.2 + nearBoost * 1.8), alpha, '#ffffff', 12);
            } else {
                ctx.globalAlpha = alpha;
                ctx.fillStyle = nearBoost > 0.25 ? '#fffdf4' : m.color;
                ctx.beginPath();
                ctx.arc(rx, ry, m.r * (1 + nearBoost * 0.8), 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Crisp stationary 4-point diamond/gold glint stars that bloom & gently yield to pointer
        for (const g of glints) {
            let targetX = g.baseX;
            let targetY = g.baseY;
            let targetBoost = 0;
            if (pointerActive) {
                const dx = g.baseX - px;
                const dy = g.baseY - py;
                const d = Math.hypot(dx, dy);
                const starRadius = interactRadius * 1.25;
                if (d < starRadius && d > 1) {
                    const f = 1 - d / starRadius;
                    targetBoost = f;
                    targetX = g.baseX + (dx / d) * f * 16;
                    targetY = g.baseY + (dy / d) * f * 16;
                }
            }
            g.x += (targetX - g.x) * 0.12;
            g.y += (targetY - g.y) * 0.12;
            g.boost += (targetBoost - g.boost) * 0.14;

            const wave = 0.5 + 0.5 * Math.sin(frame * g.speed + g.phase);
            const alpha = Math.min(1, Math.pow(wave, 2.0) * 0.82 + g.boost * 0.85);
            if (alpha < 0.08) continue;
            const s = g.size * (0.48 + 0.52 * wave + g.boost * 0.72);
            drawFourPointStar(g.x, g.y, s, alpha, g.boost > 0.3 ? '#ffffff' : g.color, 10 + g.boost * 12);
        }

        // Sparse pointer stardust trail
        for (let i = trailSparks.length - 1; i >= 0; i--) {
            const sp = trailSparks[i];
            sp.x += sp.vx;
            sp.y += sp.vy;
            sp.life -= sp.decay;
            if (sp.life <= 0) {
                trailSparks.splice(i, 1);
                continue;
            }
            if (sp.isStar) {
                drawFourPointStar(sp.x, sp.y, sp.size * sp.life, sp.life * 0.88, sp.color, 10);
            } else {
                ctx.globalAlpha = sp.life * 0.85;
                ctx.fillStyle = sp.color;
                ctx.beginPath();
                ctx.arc(sp.x, sp.y, Math.max(0.8, sp.size * 0.32 * sp.life), 0, Math.PI * 2);
                ctx.fill();
            }
        }

        ctx.globalAlpha = 1;
        rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
        if (rafId) cancelAnimationFrame(rafId);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('mousemove', onPointerMove);
        document.removeEventListener('mouseleave', onPointerLeave);
    };
}

/**
 * Draw crisp pixel-accurate diamond pavé bead dots along the 8-sided chamfered
 * perimeter of the Max Business panel (never stretches at any screen size).
 */
function attachMaxPaveBorder(shellEl) {
    if (!shellEl) return () => { };
    const mid = shellEl.querySelector('.pl-act-max-mid');
    const svg = shellEl.querySelector('.pl-act-pave-svg');
    if (!mid || !svg) return () => { };

    const update = () => {
        const w = mid.clientWidth;
        const h = mid.clientHeight;
        if (!w || !h) return;
        const c = 28;
        const inset = 2;
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        const pts = [
            `${c},${inset}`,
            `${w - c},${inset}`,
            `${w - inset},${c}`,
            `${w - inset},${h - c}`,
            `${w - c},${h - inset}`,
            `${c},${h - inset}`,
            `${inset},${h - c}`,
            `${inset},${c}`
        ].join(' ');
        svg.innerHTML = `
            <polygon points="${pts}" fill="none" stroke="rgba(254,249,195,0.22)" stroke-width="1"/>
            <polygon points="${pts}" fill="none" stroke="#fffdf4" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="0.6 7.4"/>
        `;
    };

    update();
    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(update);
        ro.observe(mid);
        return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
}

function buildDefaultCompare(fromTier, toTier, customCompare) {
    if (Array.isArray(customCompare) && customCompare.length > 0) return customCompare;
    const sampleLimits = {
        free: { products: 250, invoices: 300, members: 1, storage: '250 MB', retention: '7 days' },
        basic: { products: 1000, invoices: 1500, members: 1, storage: '1 GB', retention: '30 days' },
        small_business: { products: 5000, invoices: 7000, members: 5, storage: '5 GB', retention: '90 days' },
        large: { products: 25000, invoices: 50000, members: 20, storage: '25 GB', retention: '180 days' },
        max: { products: 100000, invoices: 250000, members: 50, storage: '100 GB', retention: '365 days' }
    };
    const a = sampleLimits[fromTier] || sampleLimits.free;
    const b = sampleLimits[toTier] || sampleLimits.small_business;
    const mult = (x, y) => (x > 0 && y > x ? `${(y / x).toFixed(y / x >= 10 ? 0 : 1)}x` : 'Included');
    return [
        { label: 'Products', prev: a.products.toLocaleString(), next: b.products.toLocaleString(), delta: mult(a.products, b.products) },
        { label: 'Invoices', prev: a.invoices.toLocaleString(), next: b.invoices.toLocaleString(), delta: mult(a.invoices, b.invoices) },
        { label: 'Workspace Members', prev: String(a.members), next: String(b.members), delta: b.members > a.members ? `+${b.members - a.members}` : 'Included' },
        { label: 'Cloud Storage', prev: a.storage, next: b.storage, delta: 'Expanded' },
        { label: 'Backup History', prev: a.retention, next: b.retention, delta: 'Extended' }
    ];
}

function buildDefaultBenefits(fromTier, toTier, customBenefits) {
    if (Array.isArray(customBenefits) && customBenefits.length > 0) return customBenefits;
    const pool = {
        free: [
            { title: 'Workspace Ready', detail: 'Start adding products and daily records right away.' },
            { title: 'Barcode Tools', detail: 'Generate clean product labels on demand.' }
        ],
        basic: [
            { title: 'Data Export Unlocked', detail: 'Export catalog and report files anytime.' },
            { title: 'Finance Tracker', detail: 'Track revenue, collections, and dues clearly.' },
            { title: 'Cloud Backup', detail: 'Keep your workspace protected automatically.' }
        ],
        small_business: [
            { title: 'Team Collaboration', detail: 'Invite up to 5 members to work together.' },
            { title: 'Advanced Reports', detail: 'Unlock deeper sales and inventory insights.' },
            { title: 'Bulk Actions', detail: 'Manage multiple products and invoices faster.' },
            { title: '5 GB Storage', detail: 'Room for product images and invoice archives.' }
        ],
        large: [
            { title: 'Multi-Staff Scale', detail: 'Support up to 20 active team members.' },
            { title: '50,000 Invoices', detail: 'High-volume billing ready for busy stores.' },
            { title: '25 GB Storage', detail: 'Ample capacity for media and business history.' },
            { title: 'Extended Backup History', detail: 'Keep 180 days of protected restore history.' }
        ],
        max: [
            { title: 'Maximum Capacity', detail: 'Built for 100,000 products and 250,000 invoices.' },
            { title: 'Full Organization Scale', detail: 'Up to 50 team members and 15 workspaces.' },
            { title: '100 GB Storage', detail: 'High-headroom storage for large networks.' },
            { title: 'One-Year Backup History', detail: 'Long-term peace of mind across every store.' }
        ]
    };
    return pool[toTier] || pool.small_business;
}

function wrapPanelHtml(toTier, innerHtml) {
    if (toTier === 'max') {
        return `
            <div class="pl-act-max-shell">
                <div class="pl-act-max-mid">
                    <svg class="pl-act-pave-svg" aria-hidden="true"></svg>
                    <div class="pl-act-max-hair">
                        <div class="pl-act-max-inner">${innerHtml}</div>
                    </div>
                </div>
            </div>
        `;
    }
    if (toTier === 'large') {
        return `
            <div class="pl-act-large-shell">
                <div class="pl-act-large-mid">
                    <span class="pl-act-corner-stud tl">${renderDiamondStudSvg(11)}</span>
                    <span class="pl-act-corner-stud tr">${renderDiamondStudSvg(11)}</span>
                    <span class="pl-act-corner-stud bl">${renderDiamondStudSvg(11)}</span>
                    <span class="pl-act-corner-stud br">${renderDiamondStudSvg(11)}</span>
                    <div class="pl-act-large-hair">
                        <div class="pl-act-large-inner">${innerHtml}</div>
                    </div>
                </div>
            </div>
        `;
    }
    if (toTier === 'small_business') {
        return `
            <div class="pl-act-plat-shell">
                <div class="pl-act-plat-mid">
                    <span class="pl-act-corner-stud tl">${renderDiamondStudSvg(10)}</span>
                    <span class="pl-act-corner-stud tr">${renderDiamondStudSvg(10)}</span>
                    <span class="pl-act-corner-stud bl">${renderDiamondStudSvg(10)}</span>
                    <span class="pl-act-corner-stud br">${renderDiamondStudSvg(10)}</span>
                    <div class="pl-act-plat-hair">
                        <div class="pl-act-plat-inner">${innerHtml}</div>
                    </div>
                </div>
            </div>
        `;
    }
    return `<div class="pl-act-panel">${innerHtml}</div>`;
}

function renderEmblemBlock(toTier, emblemInner) {
    if (toTier === 'max' || toTier === 'large' || toTier === 'small_business') {
        return `<div class="pl-act-crest-enter"><div class="pl-act-crest-frame"><div class="pl-act-crest-inner">${emblemInner}</div></div></div>`;
    }
    return `<div class="pl-act-emblem">${emblemInner}</div>`;
}

export function playActivationAnimation({
    eventType = 'workspace_created',
    fromPlanCode = 'free',
    toPlanCode = 'small_business',
    toPlanName = '',
    workspaceName = '',
    workspaceLogo = '',
    benefits = null,
    compare = null,
    eventId = null,
    onClose = null
} = {}) {
    injectStyles();

    const prev = document.getElementById(OVERLAY_ID);
    if (prev) prev.remove();

    const toTier = normalizePlanTier(toPlanCode);
    const fromTier = normalizePlanTier(fromPlanCode);
    const isShowcase = toTier === 'small_business' || toTier === 'large' || toTier === 'max';
    const theme = PLAN_THEMES[toTier] || PLAN_THEMES.free;
    const fromTheme = PLAN_THEMES[fromTier] || PLAN_THEMES.free;
    const cfg = TIER_CONFIG[toTier] || TIER_CONFIG.free;
    const planDisplay = toPlanName || theme.displayName;
    const isUpgrade = eventType === 'subscription_upgrade';
    const benefitItems = buildDefaultBenefits(fromTier, toTier, benefits);
    const compareRows = buildDefaultCompare(fromTier, toTier, compare);

    const activeWsLogo = workspaceLogo || window.__activeWorkspace?.logoUrl || window.__activeWorkspace?.logo || '';
    const activeWsName = workspaceName || window.__activeWorkspace?.name || '';

    const root = document.createElement('div');
    root.id = OVERLAY_ID;
    root.className = `pl-act-root tier-${toTier} ${isShowcase ? 'is-showcase' : 'is-minimal'}`;
    root.style.background = theme.overlayBg;
    root.style.setProperty('--act-accent', theme.primary);
    root.style.setProperty('--act-highlight', toTier === 'max' ? '#fef3c7' : (toTier === 'large' ? '#fde68a' : (toTier === 'small_business' ? '#f8fafc' : theme.highlight)));
    root.style.setProperty('--act-accent-soft', theme.accentSoft);
    root.style.setProperty('--act-frame-border', theme.frameBorder);
    root.style.setProperty('--act-glow', isShowcase ? theme.glow : 'transparent');
    root.style.setProperty('--act-flash-core', toTier === 'max' ? 'rgba(255, 253, 240, 0.72)' : (toTier === 'small_business' ? 'rgba(241, 245, 249, 0.42)' : 'rgba(254, 243, 199, 0.56)'));
    root.style.setProperty('--act-flare-peak', toTier === 'max' || toTier === 'small_business' ? '#ffffff' : '#fef3c7');
    root.style.setProperty('--act-cta-bg', 'rgba(226, 232, 240, 0.14)');
    root.style.setProperty('--act-cta-border', toTier === 'max' ? '#fef9c3' : (toTier === 'large' ? '#fde68a' : theme.frameBorder));
    root.style.setProperty('--act-cta-text', isShowcase ? (toTier === 'small_business' ? '#0f172a' : '#181307') : '#f8fafc');

    const pulsesHtml = Array.from({ length: cfg.pulseCount }, (_, idx) =>
        `<div class="pl-act-pulse-ring ${idx % 2 === 1 && toTier === 'max' ? 'alt' : ''}" style="animation-delay:${idx * 210}ms;"></div>`
    ).join('');

    const bgLayerHtml = isShowcase && cfg.image ? `
        <div class="pl-act-bg-wrap">
            <img src="${cfg.image}" alt="" class="pl-act-bg-img" decoding="async">
        </div>
        <div class="pl-act-vignette"></div>
        <div class="pl-act-vertical-beam"></div>
        <div class="pl-act-aura"></div>
        <div id="pl-act-burst-layer"></div>
        <canvas class="pl-act-canvas"></canvas>
    ` : `<div class="pl-act-vignette"></div>`;

    root.innerHTML = `
        ${bgLayerHtml}
        <div class="pl-act-topbar">
            <span class="pl-act-top-label">
                ${isShowcase ? renderPlanTierIconSvg(toTier, 15) : ''}
                <span>${isUpgrade ? 'Plan Upgraded' : 'Workspace Created'}</span>
            </span>
            <button type="button" class="pl-act-close-btn" data-act-close="1" aria-label="Close" title="Close">${renderCloseIconSvg()}</button>
        </div>
        <div class="pl-act-stage-wrap" id="pl-act-stage-wrap"></div>
    `;

    document.body.appendChild(root);

    const canvas = root.querySelector('.pl-act-canvas');
    const burstLayer = root.querySelector('#pl-act-burst-layer');
    const stopCanvas = isShowcase ? startAmbientCanvas(canvas, toTier) : () => { };
    const stageWrap = root.querySelector('#pl-act-stage-wrap');
    let revealBurstPlayed = false;

    const triggerRevealBurst = () => {
        if (!isShowcase || !burstLayer || revealBurstPlayed) return;
        revealBurstPlayed = true;
        burstLayer.innerHTML = `
            <div class="pl-act-flash"></div>
            <div class="pl-act-flare"></div>
            <div class="pl-act-flare sub"></div>
            ${pulsesHtml}
        `;
    };

    let step = (isUpgrade && cfg.introMs > 0) ? 'intro' : (isShowcase && cfg.introMs > 0 ? 'intro' : 'reveal');
    let autoTimer = null;
    let morphTimer = null;
    let stopPave = () => { };
    let closed = false;
    let isTransitioning = false;
    let shellMounted = false;
    let viewportEl = null;
    let stepperEl = null;
    let indicatorEl = null;
    let backBtnEl = null;
    let primaryBtnEl = null;
    let primaryLabelEl = null;

    const JOURNEY_STEPS = isUpgrade
        ? [
            { id: 'reveal', label: 'Reveal', cta: 'See Unlocked Benefits' },
            { id: 'benefits', label: 'Benefits', cta: 'Compare Plans' },
            { id: 'compare', label: 'Compare', cta: 'Review Readiness' },
            { id: 'ready', label: 'Ready', cta: 'Enter Workspace' }
        ]
        : [{ id: 'reveal', label: 'Reveal', cta: 'Open Workspace' }];

    const stepIndex = (id) => JOURNEY_STEPS.findIndex((s) => s.id === id);

    const setButtonsLocked = (locked) => {
        if (backBtnEl) backBtnEl.disabled = locked;
        if (primaryBtnEl) primaryBtnEl.disabled = locked;
        if (stepperEl) {
            stepperEl.querySelectorAll('[data-act-step]').forEach((b) => {
                b.disabled = locked;
            });
        }
        stageWrap.setAttribute('aria-busy', locked ? 'true' : 'false');
    };

    const syncStepperIndicator = () => {
        if (!stepperEl || !indicatorEl) return;
        const activeBtn = stepperEl.querySelector(`.pl-act-dot-btn[data-act-step="${step}"]`);
        if (!activeBtn) return;
        stepperEl.querySelectorAll('.pl-act-dot-btn').forEach((b) => {
            b.classList.toggle('active', b === activeBtn);
        });
        indicatorEl.style.width = `${activeBtn.offsetWidth}px`;
        indicatorEl.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
    };

    const syncFooterButtons = (animateText = false) => {
        const idx = stepIndex(step);
        const cur = JOURNEY_STEPS[idx] || JOURNEY_STEPS[0];
        if (backBtnEl) {
            backBtnEl.classList.toggle('is-hidden', idx <= 0);
        }
        if (primaryLabelEl) {
            if (animateText && primaryLabelEl.textContent !== cur.cta) {
                primaryLabelEl.classList.add('is-swapping');
                setTimeout(() => {
                    if (closed || !primaryLabelEl) return;
                    primaryLabelEl.textContent = cur.cta;
                    primaryLabelEl.classList.remove('is-swapping');
                }, 150);
            } else {
                primaryLabelEl.textContent = cur.cta;
            }
        }
    };

    const finish = () => {
        if (closed) return;
        closed = true;
        if (autoTimer) clearTimeout(autoTimer);
        if (morphTimer) clearTimeout(morphTimer);
        setButtonsLocked(true);
        stopPave();
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('resize', syncStepperIndicator);
        root.classList.add('closing');
        if (eventId) {
            supabaseRepository.ackActivationEvent(eventId).catch(() => { });
        }
        setTimeout(() => {
            stopCanvas();
            root.remove();
            if (typeof onClose === 'function') onClose();
        }, 300);
    };

    const onKeyDown = (e) => {
        if (e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', onKeyDown);

    const emblemInner = renderWorkspaceEmblem(activeWsLogo, activeWsName, toTier, theme);

    const buildStepContentHtml = (targetStep) => {
        if (targetStep === 'reveal') {
            const starColor = toTier === 'small_business' ? '#e2e8f0' : '#fde68a';
            const sideStar = isShowcase ? renderStarSvg(10, starColor) : '';
            return `
                ${renderEmblemBlock(toTier, emblemInner)}
                <div class="pl-act-eyebrow-row pl-act-reveal-item" style="animation-delay:0.16s;">
                    ${sideStar}
                    <div class="pl-act-eyebrow">
                        ${renderPlanTierIconSvg(toTier, 12)}
                        <span>${isUpgrade ? 'Subscription Upgraded' : 'Workspace Created'}</span>
                    </div>
                    ${sideStar}
                </div>
                <h1 class="pl-act-title pl-act-reveal-item" style="animation-delay:0.24s;">
                    ${isUpgrade
                        ? `Welcome to ${escapeHtml(planDisplay)}`
                        : (activeWsName && activeWsName.toLowerCase() !== 'workspace created' ? escapeHtml(activeWsName) : 'Workspace Created')}
                </h1>
                <div class="pl-act-plan-rule">
                    <span class="pl-act-plan-rule-line"></span>
                    <div class="pl-act-plan-line pl-act-reveal-item" style="animation-delay:0.34s;">
                        ${renderPlanTierIconSvg(toTier, toTier === 'max' ? 24 : 20)}
                        <span>${escapeHtml(planDisplay)}</span>
                    </div>
                    <span class="pl-act-plan-rule-line right"></span>
                </div>
                <div class="pl-act-metal-tag pl-act-reveal-item" style="animation-delay:0.42s;">
                    ${isShowcase ? renderStarSvg(8, starColor) : ''}
                    <span>${escapeHtml(theme.metalLabel)}</span>
                    ${isShowcase ? renderStarSvg(8, starColor) : ''}
                </div>
                <p class="pl-act-desc pl-act-reveal-item" style="animation-delay:0.48s;">${escapeHtml(cfg.tagline)}</p>
            `;
        }
        if (targetStep === 'benefits') {
            return `
                <div class="pl-act-eyebrow-row">
                    <div class="pl-act-eyebrow">${renderPlanTierIconSvg(toTier, 12)}<span>Now Unlocked</span></div>
                </div>
                <h1 class="pl-act-title" style="font-size:clamp(22px,3.1vw,32px);">Benefits Included in ${escapeHtml(planDisplay)}</h1>
                <p class="pl-act-desc" style="margin-top:8px;">Every capability below is now active across your workspace.</p>
                <div class="pl-act-benefit-grid">
                    ${benefitItems.map((b, i) => `
                        <div class="pl-act-benefit-card" style="animation-delay:${i * 65}ms;">
                            <div class="pl-act-benefit-title">${renderPlanTierIconSvg(toTier, 14)}<span>${escapeHtml(b.title)}</span></div>
                            <div class="pl-act-benefit-sub">${escapeHtml(b.detail)}</div>
                        </div>
                    `).join('')}
                </div>
            `;
        }
        if (targetStep === 'compare') {
            const barWidths = [88, 94, 78, 84, 72];
            return `
                <div class="pl-act-eyebrow-row">
                    <div class="pl-act-eyebrow">${renderPlanTierIconSvg(toTier, 12)}<span>Previous vs Current</span></div>
                </div>
                <h1 class="pl-act-title" style="font-size:clamp(22px,3.1vw,32px);">${escapeHtml(fromTheme.displayName)} to ${escapeHtml(planDisplay)}</h1>
                <div class="pl-act-compare">
                    <div class="pl-act-compare-row head">
                        <span>Limit</span>
                        <span>${escapeHtml(fromTheme.displayName)}</span>
                        <span>${escapeHtml(planDisplay)}</span>
                        <span>Change</span>
                    </div>
                    ${compareRows.map((r, i) => `
                        <div class="pl-act-compare-row">
                            <div class="pl-act-compare-metric">
                                <span style="font-weight:700;color:#ffffff;">${escapeHtml(r.label)}</span>
                                <div class="pl-act-bar-track"><div class="pl-act-bar-fill" data-bar-width="${barWidths[i % barWidths.length]}%"></div></div>
                            </div>
                            <span style="color:#a8a29e;">${escapeHtml(r.prev)}</span>
                            <span style="font-weight:800;color:${theme.highlight};">${escapeHtml(r.next)}</span>
                            <span class="pl-act-delta">${escapeHtml(r.delta)}</span>
                        </div>
                    `).join('')}
                </div>
            `;
        }
        return `
            ${renderEmblemBlock(toTier, emblemInner)}
            <div class="pl-act-eyebrow-row">
                <div class="pl-act-eyebrow">${renderPlanTierIconSvg(toTier, 12)}<span>Ready to Begin</span></div>
            </div>
            <h1 class="pl-act-title" style="font-size:clamp(22px,3.2vw,34px);">Your Upgraded Workspace is Live</h1>
            <p class="pl-act-desc" style="margin-top:8px;">Everything is verified and ready for immediate operation under ${escapeHtml(planDisplay)}.</p>
            <div class="pl-act-ready-grid">
                <div class="pl-act-ready-card" style="animation-delay:0.06s;">
                    <div class="pl-act-ready-kicker">Capacity</div>
                    <div class="pl-act-ready-title">New Limits Active</div>
                    <div class="pl-act-ready-sub">Expanded product, invoice, and storage allowances apply now.</div>
                </div>
                <div class="pl-act-ready-card" style="animation-delay:0.13s;">
                    <div class="pl-act-ready-kicker">Collaboration</div>
                    <div class="pl-act-ready-title">Team Access Ready</div>
                    <div class="pl-act-ready-sub">Add staff members and assign roles cleanly across stores.</div>
                </div>
                <div class="pl-act-ready-card" style="animation-delay:0.20s;">
                    <div class="pl-act-ready-kicker">Protection</div>
                    <div class="pl-act-ready-title">Protected Backups</div>
                    <div class="pl-act-ready-sub">Extended restore history keeps business records safe.</div>
                </div>
            </div>
        `;
    };

    const hydrateSlideBars = (slideEl) => {
        if (!slideEl) return;
        const bars = slideEl.querySelectorAll('.pl-act-bar-fill[data-bar-width]');
        if (!bars.length) return;
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                bars.forEach((b) => {
                    b.style.width = b.dataset.barWidth;
                });
            });
        });
    };

    const mountPersistentCard = (initialStep) => {
        if (shellMounted) return;
        shellMounted = true;
        triggerRevealBurst();

        const stepperHtml = isUpgrade ? `
            <div class="pl-act-stepper" role="tablist" aria-label="Upgrade journey">
                <span class="pl-act-stepper-indicator" aria-hidden="true"></span>
                ${JOURNEY_STEPS.map((s) => `
                    <button type="button" role="tab" class="pl-act-dot-btn ${s.id === initialStep ? 'active' : ''}" data-act-step="${s.id}">${s.label}</button>
                `).join('')}
            </div>
        ` : '';

        const innerShellHtml = `
            <div class="pl-act-viewport" id="pl-act-viewport">
                <div class="pl-act-slide" data-slide-step="${initialStep}">
                    ${buildStepContentHtml(initialStep)}
                </div>
            </div>
            <div class="pl-act-footer">
                ${stepperHtml}
                <div class="pl-act-cta-row">
                    ${isUpgrade ? `<button type="button" class="pl-act-pill-btn pl-act-back-btn is-hidden" data-act-back="1">Back</button>` : ''}
                    <button type="button" class="pl-act-pill-btn primary" data-act-primary="1"><span class="pl-act-cta-label"></span></button>
                </div>
            </div>
        `;

        stageWrap.innerHTML = wrapPanelHtml(toTier, innerShellHtml);

        viewportEl = stageWrap.querySelector('#pl-act-viewport');
        stepperEl = stageWrap.querySelector('.pl-act-stepper');
        indicatorEl = stageWrap.querySelector('.pl-act-stepper-indicator');
        backBtnEl = stageWrap.querySelector('[data-act-back]');
        primaryBtnEl = stageWrap.querySelector('[data-act-primary]');
        primaryLabelEl = primaryBtnEl?.querySelector('.pl-act-cta-label');

        if (toTier === 'max') {
            stopPave = attachMaxPaveBorder(stageWrap.querySelector('.pl-act-max-shell'));
        }

        syncFooterButtons(false);
        requestAnimationFrame(() => syncStepperIndicator());
        window.addEventListener('resize', syncStepperIndicator);
        window.addEventListener('orientationchange', () => setTimeout(syncStepperIndicator, 120));

        // Mobile & tablet horizontal swipe gesture between upgrade journey steps
        if (viewportEl && isUpgrade) {
            let touchStartX = 0;
            let touchStartY = 0;
            viewportEl.addEventListener('touchstart', (e) => {
                const t = e.touches?.[0];
                if (!t) return;
                touchStartX = t.clientX;
                touchStartY = t.clientY;
            }, { passive: true });
            viewportEl.addEventListener('touchend', (e) => {
                if (isTransitioning || closed) return;
                const t = e.changedTouches?.[0];
                if (!t) return;
                const dx = t.clientX - touchStartX;
                const dy = t.clientY - touchStartY;
                if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
                const idx = stepIndex(step);
                if (dx < 0 && idx < JOURNEY_STEPS.length - 1) {
                    transitionToStep(JOURNEY_STEPS[idx + 1].id);
                } else if (dx > 0 && idx > 0) {
                    transitionToStep(JOURNEY_STEPS[idx - 1].id);
                }
            }, { passive: true });
        }

        if (stepperEl) {
            stepperEl.querySelectorAll('[data-act-step]').forEach((btn) => {
                btn.addEventListener('click', () => transitionToStep(btn.dataset.actStep));
            });
        }
        backBtnEl?.addEventListener('click', () => {
            const idx = stepIndex(step);
            if (idx > 0) transitionToStep(JOURNEY_STEPS[idx - 1].id);
        });
        primaryBtnEl?.addEventListener('click', () => {
            if (isTransitioning || closed) return;
            const idx = stepIndex(step);
            if (idx < JOURNEY_STEPS.length - 1) {
                transitionToStep(JOURNEY_STEPS[idx + 1].id);
            } else {
                finish();
            }
        });
    };

    const transitionToStep = (targetStep) => {
        if (closed || isTransitioning || !targetStep || targetStep === step) return;
        const fromIdx = stepIndex(step);
        const toIdx = stepIndex(targetStep);
        if (toIdx < 0 || !viewportEl) return;

        isTransitioning = true;
        setButtonsLocked(true);

        const dirNext = toIdx > fromIdx;
        if (window.innerWidth <= 680 && overlay.scrollTop > 40) {
            overlay.scrollTo({ top: 0, behavior: 'smooth' });
        }
        const oldSlide = viewportEl.querySelector('.pl-act-slide');
        const fromHeight = viewportEl.offsetHeight;

        // Lock current height before swapping so the card smoothly expands or contracts in place
        viewportEl.style.height = `${fromHeight}px`;

        const newSlide = document.createElement('div');
        newSlide.className = `pl-act-slide ${dirNext ? 'pl-slide-enter-next' : 'pl-slide-enter-prev'}`;
        newSlide.dataset.slideStep = targetStep;
        newSlide.innerHTML = buildStepContentHtml(targetStep);
        viewportEl.appendChild(newSlide);

        // Measure exact natural target height before animating
        const toHeight = newSlide.offsetHeight;

        // Commit state & glide stepper indicator + button text smoothly in place
        step = targetStep;
        syncStepperIndicator();
        syncFooterButtons(true);

        // Force layout then animate height + cross-slide simultaneously
        void viewportEl.offsetHeight;
        viewportEl.style.height = `${toHeight}px`;

        if (oldSlide) {
            oldSlide.classList.add(dirNext ? 'pl-slide-exit-next' : 'pl-slide-exit-prev');
        }
        newSlide.classList.remove('pl-slide-enter-next', 'pl-slide-enter-prev');
        hydrateSlideBars(newSlide);

        if (morphTimer) clearTimeout(morphTimer);
        morphTimer = setTimeout(() => {
            if (closed) return;
            oldSlide?.remove();
            if (viewportEl) {
                viewportEl.style.height = 'auto';
            }
            isTransitioning = false;
            setButtonsLocked(false);
        }, 470);
    };

    const renderInitial = () => {
        if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }

        if (step === 'intro') {
            stageWrap.innerHTML = `
                <div class="pl-act-intro-only">
                    ${renderEmblemBlock(toTier, emblemInner)}
                    <div class="pl-act-eyebrow">
                        ${renderPlanTierIconSvg(toTier, 13)}
                        <span>${isUpgrade ? `Upgrading to ${escapeHtml(planDisplay)}` : escapeHtml(cfg.subtitle)}</span>
                    </div>
                    <div class="pl-act-title">${escapeHtml(planDisplay)}</div>
                </div>
            `;
            autoTimer = setTimeout(() => {
                step = 'reveal';
                mountPersistentCard(step);
            }, cfg.introMs);
            return;
        }

        mountPersistentCard(step);
    };

    root.querySelector('[data-act-close]')?.addEventListener('click', finish);
    renderInitial();
    return finish;
}

/**
 * Fetch any unseen server-stored activation event for the signed-in real user,
 * play the fullscreen animation, and acknowledge it so it never replays.
 */
export async function checkAndPlayPendingActivation() {
    const isDemo =
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelister_explicit_demo') === 'true') ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('pricelister_demo_mode') === 'true') ||
        (typeof window !== 'undefined' && window.location.href.toLowerCase().includes('demo=true'));
    if (isDemo) return false;

    try {
        const ev = await supabaseRepository.getPendingActivationEvent();
        if (!ev || !ev.id) return false;
        playActivationAnimation({
            eventType: ev.eventType,
            fromPlanCode: ev.fromPlanCode || 'free',
            toPlanCode: ev.toPlanCode || ev.animationTier || 'free',
            toPlanName: ev.toPlanName || '',
            workspaceName: ev.workspaceName || '',
            workspaceLogo: window.__activeWorkspace?.logoUrl || window.__activeWorkspace?.logo || '',
            benefits: ev.payload?.benefits || null,
            compare: ev.payload?.compare || null,
            eventId: ev.id
        });
        return true;
    } catch (_) {
        return false;
    }
}
