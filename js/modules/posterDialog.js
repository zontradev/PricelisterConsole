/**
 * PriceLister — Controllable Promo Poster AlertDialog (Supabase-Driven)
 * Features:
 * - Theme presets: midnight_blue | obsidian_gold | platinum_light
 * - Custom hero banner image + floating 3D sticker seal image
 * - One-click copy coupon code chip
 * - Live countdown timer (Days / Hrs / Min / Sec)
 * - Controllable dismissible flag, secondary button text, and entrance delay
 * - Browser-only once-per-posterCode dismissal tracking
 */

import { escapeHtml, sanitizeAssetUrl } from '../utils/security.js';
import { PosterViewModel, SAMPLE_NEW_YEAR_POSTER, normalizePoster } from '../services/posterService.js';

const STYLE_ID = 'pl-promo-poster-styles';
let activeOverlay = null;
let countdownTimer = null;

function injectPosterStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        @keyframes plPosterFloat {
            0%, 100% { transform: translateY(0px) rotate(-6deg); }
            50% { transform: translateY(-5px) rotate(-3deg); }
        }
        @keyframes plPosterCtaShimmer {
            0% { background-position: 0% 50%; }
            100% { background-position: 200% 50%; }
        }
        @keyframes plPosterGlowPulse {
            0%, 100% { opacity: 0.7; }
            50% { opacity: 1; }
        }
        .pl-poster-overlay {
            position: fixed;
            inset: 0;
            z-index: 99998;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
            background: rgba(2, 6, 23, 0.68);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            opacity: 0;
            transition: opacity 240ms ease;
        }
        .pl-poster-overlay.open {
            opacity: 1;
        }
        .pl-poster-dialog {
            position: relative;
            width: min(468px, calc(100vw - 24px));
            max-height: calc(100dvh - 30px);
            overflow-y: auto;
            overflow-x: hidden;
            border-radius: 22px;
            box-shadow: 0 32px 80px -20px rgba(0, 0, 0, 0.55);
            transform: translateY(18px) scale(0.95);
            transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
            box-sizing: border-box;
            background: #ffffff;
            color: #111827;
            border: 1px solid #e5e7eb;
        }
        .pl-poster-overlay.open .pl-poster-dialog {
            transform: translateY(0) scale(1);
        }

        /* Theme: Midnight Blue (Default New Year 2027) */
        .pl-poster-dialog.theme-midnight_blue {
            background: linear-gradient(180deg, #0f172a 0%, #111827 52%, #0b1120 100%);
            color: #f8fafc;
            border: 1px solid rgba(96, 165, 250, 0.28);
            box-shadow: 0 32px 90px -18px rgba(37, 99, 235, 0.36), 0 0 0 1px rgba(255, 255, 255, 0.06) inset;
        }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-subtitle { color: #cbd5e1; }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-eyebrow { color: #93c5fd; }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-timer-box {
            background: rgba(15, 23, 42, 0.72);
            border-color: rgba(147, 197, 253, 0.22);
        }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-time-cell {
            background: rgba(30, 41, 59, 0.85);
            border-color: rgba(148, 163, 184, 0.2);
        }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-time-num { color: #ffffff; }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-time-unit { color: #93c5fd; }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-cta {
            background: linear-gradient(90deg, #2563eb 0%, #3b82f6 50%, #0ea5e9 100%);
            background-size: 200% 100%;
            border: 1px solid rgba(191, 219, 254, 0.55);
            color: #ffffff;
            box-shadow: 0 12px 28px -8px rgba(37, 99, 235, 0.65);
            animation: plPosterCtaShimmer 3.2s linear infinite;
        }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-skip { color: #94a3b8; }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-skip:hover { color: #f8fafc; }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-coupon {
            background: rgba(37, 99, 235, 0.16);
            border-color: rgba(96, 165, 250, 0.42);
            color: #dbeafe;
        }
        .pl-poster-dialog.theme-midnight_blue .pl-poster-duration { color: #64748b; }

        /* Theme: Obsidian Gold */
        .pl-poster-dialog.theme-obsidian_gold {
            background: linear-gradient(180deg, #111113 0%, #18181b 100%);
            color: #fafafa;
            border: 1px solid rgba(251, 191, 36, 0.35);
        }
        .pl-poster-dialog.theme-obsidian_gold .pl-poster-subtitle { color: #d4d4d8; }
        .pl-poster-dialog.theme-obsidian_gold .pl-poster-eyebrow { color: #fcd34d; }
        .pl-poster-dialog.theme-obsidian_gold .pl-poster-timer-box {
            background: rgba(24, 24, 27, 0.85);
            border-color: rgba(251, 191, 36, 0.25);
        }
        .pl-poster-dialog.theme-obsidian_gold .pl-poster-time-cell {
            background: rgba(39, 39, 42, 0.85);
            border-color: rgba(251, 191, 36, 0.2);
        }
        .pl-poster-dialog.theme-obsidian_gold .pl-poster-time-num { color: #fef3c7; }
        .pl-poster-dialog.theme-obsidian_gold .pl-poster-time-unit { color: #fbbf24; }
        .pl-poster-dialog.theme-obsidian_gold .pl-poster-cta {
            background: linear-gradient(90deg, #f59e0b 0%, #fbbf24 50%, #f59e0b 100%);
            background-size: 200% 100%;
            border: 1px solid rgba(254, 243, 199, 0.6);
            color: #111827;
            animation: plPosterCtaShimmer 3.2s linear infinite;
        }
        .pl-poster-dialog.theme-obsidian_gold .pl-poster-skip { color: #a1a1aa; }
        .pl-poster-dialog.theme-obsidian_gold .pl-poster-coupon {
            background: rgba(245, 158, 11, 0.14);
            border-color: rgba(251, 191, 36, 0.42);
            color: #fef3c7;
        }

        /* Theme: Platinum Light */
        .pl-poster-dialog.theme-platinum_light .pl-poster-cta {
            background: #111827;
            border: 1px solid #111827;
            color: #ffffff;
        }

        /* Top Hero Media */
        .pl-poster-media {
            position: relative;
            width: 100%;
            height: 215px;
            background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 55%, #2563eb 100%);
            overflow: hidden;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .pl-poster-media img.pl-poster-banner-img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .pl-poster-media-scrim {
            position: absolute;
            inset: 0;
            background: linear-gradient(180deg, rgba(15, 23, 42, 0.12) 0%, rgba(15, 23, 42, 0.55) 75%, rgba(15, 23, 42, 0.92) 100%);
            pointer-events: none;
        }
        .theme-platinum_light .pl-poster-media-scrim {
            background: linear-gradient(180deg, rgba(15, 23, 42, 0.06) 0%, rgba(15, 23, 42, 0.42) 100%);
        }
        .pl-poster-sticker-pill {
            position: absolute;
            top: 13px;
            left: 13px;
            padding: 4px 11px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.94);
            color: #0f172a;
            border: 1px solid rgba(15, 23, 42, 0.12);
            font-size: 0.67rem;
            font-weight: 800;
            letter-spacing: 0.07em;
            text-transform: uppercase;
            backdrop-filter: blur(8px);
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
        }
        .pl-poster-sticker-badge {
            position: absolute;
            bottom: 10px;
            right: 16px;
            width: 78px;
            height: 78px;
            border-radius: 50%;
            filter: drop-shadow(0 12px 22px rgba(0, 0, 0, 0.42));
            animation: plPosterFloat 3.6s ease-in-out infinite;
            z-index: 3;
            object-fit: cover;
            border: 2px solid rgba(255, 255, 255, 0.55);
            background: rgba(15, 23, 42, 0.4);
        }
        .pl-poster-close {
            position: absolute;
            top: 11px;
            right: 11px;
            width: 36px;
            height: 36px;
            min-height: 36px !important;
            border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.35);
            background: rgba(15, 23, 42, 0.52);
            color: #ffffff;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            backdrop-filter: blur(8px);
            z-index: 4;
            transition: transform 140ms ease, background-color 140ms ease;
        }
        .pl-poster-close:hover {
            background: rgba(15, 23, 42, 0.8);
            transform: scale(1.06);
        }
        .pl-poster-hero-caption {
            position: absolute;
            left: 18px;
            bottom: 14px;
            right: 104px;
            z-index: 2;
            text-align: left;
        }
        .pl-poster-hero-offer {
            font-size: 2.05rem;
            font-weight: 900;
            letter-spacing: -0.04em;
            line-height: 1;
            color: #ffffff;
            text-shadow: 0 4px 18px rgba(0, 0, 0, 0.45);
        }
        .pl-poster-hero-tag {
            display: inline-block;
            font-size: 0.68rem;
            font-weight: 800;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: #bfdbfe;
            margin-bottom: 4px;
        }

        /* Body */
        .pl-poster-body {
            padding: 18px 22px 20px;
            display: flex;
            flex-direction: column;
            gap: 11px;
            text-align: center;
        }
        .pl-poster-eyebrow {
            font-size: 0.72rem;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.08em;
            color: #2563eb;
        }
        .pl-poster-title {
            margin: 0;
            font-size: 1.38rem;
            font-weight: 800;
            letter-spacing: -0.025em;
            line-height: 1.22;
        }
        .pl-poster-subtitle {
            margin: 0;
            font-size: 0.88rem;
            line-height: 1.5;
            color: #64748b;
        }
        .pl-poster-coupon-row {
            display: flex;
            justify-content: center;
            margin-top: 2px;
        }
        .pl-poster-coupon {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 7px 14px;
            border-radius: 999px;
            border: 1px dashed #93c5fd;
            background: #eff6ff;
            color: #1d4ed8;
            font-size: 0.78rem;
            font-weight: 800;
            letter-spacing: 0.06em;
            cursor: pointer;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            transition: transform 120ms ease, opacity 140ms ease;
        }
        .pl-poster-coupon:active {
            transform: scale(0.96);
        }
        .pl-poster-timer-box {
            margin-top: 2px;
            padding: 11px 12px;
            border-radius: 14px;
            background: #f8fafc;
            border: 1px dashed #cbd5e1;
            display: flex;
            flex-direction: column;
            gap: 7px;
        }
        .pl-poster-timer-lbl {
            font-size: 0.65rem;
            font-weight: 800;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            color: #64748b;
            animation: plPosterGlowPulse 2.4s ease-in-out infinite;
        }
        .pl-poster-timer-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 7px;
        }
        .pl-poster-time-cell {
            background: #ffffff;
            border: 1px solid #e2e8f0;
            border-radius: 10px;
            padding: 7px 4px;
        }
        .pl-poster-time-num {
            font-size: 1.08rem;
            font-weight: 800;
            font-variant-numeric: tabular-nums;
            color: #111827;
            line-height: 1.1;
        }
        .pl-poster-time-unit {
            font-size: 0.59rem;
            font-weight: 700;
            text-transform: uppercase;
            color: #64748b;
            margin-top: 2px;
            letter-spacing: 0.04em;
        }
        .pl-poster-actions {
            display: flex;
            flex-direction: column;
            gap: 7px;
            margin-top: 4px;
        }
        .pl-poster-cta {
            width: 100%;
            min-height: 48px;
            border-radius: 13px;
            font-size: 0.96rem;
            font-weight: 800;
            letter-spacing: -0.01em;
            cursor: pointer;
            font-family: inherit;
            transition: transform 120ms ease, filter 150ms ease;
        }
        .pl-poster-cta:hover {
            filter: brightness(1.06);
        }
        .pl-poster-cta:active {
            transform: scale(0.985);
        }
        .pl-poster-skip {
            border: none;
            background: transparent;
            color: #64748b;
            font-size: 0.82rem;
            font-weight: 600;
            min-height: 34px !important;
            cursor: pointer;
            font-family: inherit;
        }
        .pl-poster-duration {
            font-size: 0.68rem;
            color: #94a3b8;
        }
        @media (prefers-reduced-motion: reduce) {
            .pl-poster-sticker-badge,
            .pl-poster-cta,
            .pl-poster-timer-lbl { animation: none !important; }
        }
        @media (max-width: 480px) {
            .pl-poster-media { height: 185px; }
            .pl-poster-hero-offer { font-size: 1.7rem; }
            .pl-poster-sticker-badge { width: 66px; height: 66px; right: 12px; }
        }
    `;
    document.head.appendChild(style);
}

function stopCountdown() {
    if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
    }
}

function formatParts(diffMs) {
    const clamped = Math.max(0, Math.floor(diffMs / 1000));
    const d = Math.floor(clamped / 86400);
    const h = Math.floor((clamped % 86400) / 3600);
    const m = Math.floor((clamped % 3600) / 60);
    const s = clamped % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return { d: String(d), h: pad(h), m: pad(m), s: pad(s) };
}

export function closePromoPoster() {
    stopCountdown();
    if (!activeOverlay) return;
    const ov = activeOverlay;
    activeOverlay = null;
    if (ov.__plOverlayId && window.__mobileDialogEngine) {
        const id = ov.__plOverlayId;
        ov.__plOverlayId = null;
        window.__mobileDialogEngine.unregister(id, { skipHistoryBack: true });
    }
    ov.classList.remove('open');
    setTimeout(() => ov.remove(), 220);
}

export function showPromoPosterDialog(posterInput, { markSeenOnClose = true } = {}) {
    const poster = normalizePoster(posterInput);
    if (!poster) return;

    injectPosterStyles();
    closePromoPoster();

    const safeImg = sanitizeAssetUrl(poster.image || '');
    const safeStickerImg = sanitizeAssetUrl(poster.stickerImage || '');
    const themeClass = ['midnight_blue', 'obsidian_gold', 'platinum_light'].includes(poster.themePreset)
        ? `theme-${poster.themePreset}`
        : 'theme-midnight_blue';
    const isDismissible = poster.dismissible !== false;

    const overlay = document.createElement('div');
    overlay.id = 'pl-promo-poster-overlay';
    overlay.className = 'pl-poster-overlay';
    overlay.innerHTML = `
        <div class="pl-poster-dialog ${themeClass}" role="alertdialog" aria-modal="true" aria-labelledby="pl-poster-heading">
            <div class="pl-poster-media">
                ${safeImg ? `<img class="pl-poster-banner-img" src="${escapeHtml(safeImg)}" alt="${escapeHtml(poster.title || poster.discountTitle || 'Offer')}">` : ''}
                <div class="pl-poster-media-scrim"></div>
                ${poster.sticker ? `<span class="pl-poster-sticker-pill">${escapeHtml(poster.sticker)}</span>` : ''}
                ${isDismissible ? `
                    <button type="button" class="pl-poster-close" id="pl-poster-close-btn" aria-label="Close offer">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                    </button>
                ` : ''}
                <div class="pl-poster-hero-caption">
                    ${poster.badgeText ? `<span class="pl-poster-hero-tag">${escapeHtml(poster.badgeText)}</span>` : ''}
                    ${poster.offer ? `<div class="pl-poster-hero-offer">${escapeHtml(poster.offer)}</div>` : ''}
                </div>
                ${safeStickerImg ? `<img class="pl-poster-sticker-badge" src="${escapeHtml(safeStickerImg)}" alt="">` : ''}
            </div>

            <div class="pl-poster-body">
                ${poster.discountTitle ? `<div class="pl-poster-eyebrow">${escapeHtml(poster.discountTitle)}</div>` : ''}
                ${poster.title ? `<h2 id="pl-poster-heading" class="pl-poster-title">${escapeHtml(poster.title)}</h2>` : ''}
                ${poster.subtitle ? `<p class="pl-poster-subtitle">${escapeHtml(poster.subtitle)}</p>` : ''}

                ${poster.couponCode ? `
                    <div class="pl-poster-coupon-row">
                        <button type="button" class="pl-poster-coupon" id="pl-poster-coupon-btn" data-code="${escapeHtml(poster.couponCode)}" title="Click to copy promo code">
                            <span>${escapeHtml(poster.couponCode)}</span>
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                        </button>
                    </div>
                ` : ''}

                ${poster.discountTimerMs > Date.now() ? `
                    <div class="pl-poster-timer-box" id="pl-poster-timer-box">
                        <div class="pl-poster-timer-lbl">Offer Ends In</div>
                        <div class="pl-poster-timer-grid">
                            <div class="pl-poster-time-cell"><div class="pl-poster-time-num" id="pl-pt-d">0</div><div class="pl-poster-time-unit">Days</div></div>
                            <div class="pl-poster-time-cell"><div class="pl-poster-time-num" id="pl-pt-h">00</div><div class="pl-poster-time-unit">Hrs</div></div>
                            <div class="pl-poster-time-cell"><div class="pl-poster-time-num" id="pl-pt-m">00</div><div class="pl-poster-time-unit">Min</div></div>
                            <div class="pl-poster-time-cell"><div class="pl-poster-time-num" id="pl-pt-s">00</div><div class="pl-poster-time-unit">Sec</div></div>
                        </div>
                    </div>
                ` : ''}

                <div class="pl-poster-actions">
                    <button type="button" class="pl-poster-cta" id="pl-poster-cta-btn">${escapeHtml(poster.mainButtonTitle || 'Claim Offer!')}</button>
                    ${isDismissible ? `<button type="button" class="pl-poster-skip" id="pl-poster-skip-btn">${escapeHtml(poster.secondaryButtonTitle || 'Maybe later')}</button>` : ''}
                </div>
                ${poster.duration ? `<div class="pl-poster-duration">Valid: ${escapeHtml(poster.duration)}</div>` : ''}
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    activeOverlay = overlay;

    const dismiss = (markSeen = true) => {
        if (markSeen && markSeenOnClose && poster.posterCode > 0) {
            PosterViewModel.markSeen(poster.posterCode);
        }
        closePromoPoster();
    };

    if (window.__mobileDialogEngine && typeof window.__mobileDialogEngine.register === 'function') {
        overlay.__plOverlayId = window.__mobileDialogEngine.register({
            type: 'dialog',
            el: overlay.querySelector('.pl-poster-dialog') || overlay,
            lockScroll: true,
            pushHistory: isDismissible,
            close: () => {
                if (!isDismissible) return;
                overlay.__plOverlayId = null;
                if (markSeenOnClose && poster.posterCode > 0) {
                    PosterViewModel.markSeen(poster.posterCode);
                }
                stopCountdown();
                activeOverlay = null;
                overlay.classList.remove('open');
                setTimeout(() => overlay.remove(), 200);
            }
        });
    }

    overlay.querySelector('#pl-poster-close-btn')?.addEventListener('click', () => dismiss(true));
    overlay.querySelector('#pl-poster-skip-btn')?.addEventListener('click', () => dismiss(true));
    if (isDismissible) {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) dismiss(true);
        });
    }

    const couponBtn = overlay.querySelector('#pl-poster-coupon-btn');
    if (couponBtn) {
        couponBtn.addEventListener('click', async () => {
            const code = couponBtn.dataset.code || '';
            try {
                await navigator.clipboard.writeText(code);
                const span = couponBtn.querySelector('span');
                if (span) {
                    span.textContent = `Copied: ${code} ✓`;
                    setTimeout(() => { span.textContent = code; }, 1600);
                }
            } catch {
                // ignore clipboard permission errors
            }
        });
    }

    overlay.querySelector('#pl-poster-cta-btn')?.addEventListener('click', () => {
        dismiss(true);
        if (poster.actionUrl && /^https?:\/\//i.test(poster.actionUrl)) {
            window.open(poster.actionUrl, '_blank', 'noopener,noreferrer');
        } else if (poster.actionRoute) {
            if (typeof window.navigateToRoute === 'function') {
                window.navigateToRoute(poster.actionRoute);
            } else {
                window.location.hash = `#${poster.actionRoute}`;
            }
        }
    });

    if (poster.discountTimerMs > Date.now()) {
        const updateTick = () => {
            const diff = poster.discountTimerMs - Date.now();
            if (diff <= 0) {
                stopCountdown();
                const box = overlay.querySelector('#pl-poster-timer-box');
                if (box) box.style.display = 'none';
                return;
            }
            const p = formatParts(diff);
            const dEl = overlay.querySelector('#pl-pt-d');
            const hEl = overlay.querySelector('#pl-pt-h');
            const mEl = overlay.querySelector('#pl-pt-m');
            const sEl = overlay.querySelector('#pl-pt-s');
            if (dEl) dEl.textContent = p.d;
            if (hEl) hEl.textContent = p.h;
            if (mEl) mEl.textContent = p.m;
            if (sEl) sEl.textContent = p.s;
        };
        updateTick();
        countdownTimer = setInterval(updateTick, 1000);
    }

    requestAnimationFrame(() => overlay.classList.add('open'));
}

/**
 * Main entry point — runs automatically on app open.
 */
export async function initPromoPosterSystem({ force = false, delayMs = 500 } = {}) {
    window.previewPromoPoster = (overrides = {}) => {
        showPromoPosterDialog({ ...SAMPLE_NEW_YEAR_POSTER, ...overrides }, { markSeenOnClose: false });
    };
    window.resetPromoPoster = () => {
        PosterViewModel.resetSeen();
        console.log('[PromoPoster] Browser seen cache cleared.');
    };
    window.checkPromoPoster = (opts = {}) => initPromoPosterSystem({ ...opts, delayMs: 0 });
    window.setPromoPosterTestOverride = (posterObj) => {
        PosterViewModel.setTestOverride(posterObj);
        console.log('[PromoPoster] Test override updated:', posterObj ? `posterCode=${posterObj.posterCode}` : 'cleared');
    };

    const run = async () => {
        const poster = await PosterViewModel.fetchActivePoster();
        if (!poster) return;
        if (PosterViewModel.shouldShow(poster, { force })) {
            const wait = force ? 0 : Math.max(0, poster.minDelayMs ?? delayMs);
            if (wait > 0) setTimeout(() => showPromoPosterDialog(poster, { markSeenOnClose: true }), wait);
            else showPromoPosterDialog(poster, { markSeenOnClose: true });
        }
    };

    await run();
}
