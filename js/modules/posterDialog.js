/**
 * PriceLister — Controllable Poster AlertDialog
 * Renders the Firebase-driven promotional poster with live DiscountTimer countdown,
 * safe-area mobile layout, Platinum + Deep-Grey theme awareness, and once-per-posterCode
 * browser-only dismissal tracking.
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
        .pl-poster-overlay {
            position: fixed;
            inset: 0;
            z-index: 99998;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
            background: rgba(9, 9, 11, 0.56);
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
            opacity: 0;
            transition: opacity 220ms ease;
        }
        .pl-poster-overlay.open {
            opacity: 1;
        }
        .pl-poster-dialog {
            position: relative;
            width: min(440px, calc(100vw - 24px));
            max-height: calc(100dvh - 32px);
            overflow-y: auto;
            background: var(--bg-card, #ffffff);
            color: var(--text-primary, #17191d);
            border: 1px solid var(--pl-plat-border-muted, #e5e7eb);
            border-radius: 20px;
            box-shadow: 0 24px 60px -16px rgba(0, 0, 0, 0.35);
            transform: translateY(12px) scale(0.96);
            transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
            box-sizing: border-box;
        }
        .pl-poster-overlay.open .pl-poster-dialog {
            transform: translateY(0) scale(1);
        }
        .pl-poster-media {
            position: relative;
            width: 100%;
            min-height: 168px;
            max-height: 240px;
            background: linear-gradient(135deg, #f1f4f8 0%, #e2e8f0 100%);
            overflow: hidden;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        [data-color-mode="dark"] .pl-poster-media {
            background: linear-gradient(135deg, #27272a 0%, #18181b 100%);
        }
        .pl-poster-media img {
            width: 100%;
            height: 210px;
            object-fit: cover;
            display: block;
        }
        .pl-poster-fallback-art {
            padding: 36px 20px;
            text-align: center;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 8px;
        }
        .pl-poster-fallback-offer {
            font-size: 2rem;
            font-weight: 900;
            letter-spacing: -0.03em;
            color: var(--pl-plat-text, #17191d);
            line-height: 1.1;
        }
        .pl-poster-sticker {
            position: absolute;
            top: 12px;
            left: 12px;
            padding: 4px 10px;
            border-radius: 999px;
            background: rgba(255, 255, 255, 0.92);
            color: #17191d;
            border: 1px solid rgba(23, 25, 29, 0.14);
            font-size: 0.68rem;
            font-weight: 800;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            backdrop-filter: blur(6px);
        }
        .pl-poster-close {
            position: absolute;
            top: 10px;
            right: 10px;
            width: 38px;
            height: 38px;
            min-height: 38px !important;
            border-radius: 999px;
            border: 1px solid rgba(23, 25, 29, 0.14);
            background: rgba(255, 255, 255, 0.92);
            color: #17191d;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            backdrop-filter: blur(6px);
            transition: transform 140ms ease, background-color 140ms ease;
        }
        .pl-poster-close:hover {
            background: #ffffff;
            transform: scale(1.05);
        }
        .pl-poster-body {
            padding: 20px 20px 18px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            text-align: center;
        }
        .pl-poster-meta-row {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .pl-poster-eyebrow {
            font-size: 0.74rem;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: var(--pl-plat-text-2, #52525b);
        }
        .pl-poster-offer-pill {
            font-size: 0.76rem;
            font-weight: 800;
            padding: 3px 10px;
            border-radius: 999px;
            background: var(--pl-plat-bg, #f1f4f8);
            border: 1px solid var(--pl-plat-border-subtle, #cbd5e1);
            color: var(--pl-plat-text, #17191d);
        }
        .pl-poster-title {
            margin: 0;
            font-size: 1.32rem;
            font-weight: 800;
            letter-spacing: -0.02em;
            color: var(--pl-plat-text, #17191d);
            line-height: 1.25;
        }
        .pl-poster-subtitle {
            margin: 0;
            font-size: 0.88rem;
            line-height: 1.48;
            color: var(--pl-plat-text-muted, #64748b);
        }
        .pl-poster-timer-box {
            margin-top: 4px;
            padding: 10px 12px;
            border-radius: 12px;
            background: var(--pl-plat-bg-soft, #f7f8fa);
            border: 1px solid var(--pl-plat-border-muted, #e5e7eb);
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .pl-poster-timer-lbl {
            font-size: 0.66rem;
            font-weight: 800;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: var(--pl-plat-text-muted, #64748b);
        }
        .pl-poster-timer-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 6px;
        }
        .pl-poster-time-cell {
            background: var(--bg-card, #ffffff);
            border: 1px solid var(--pl-plat-border-muted, #e5e7eb);
            border-radius: 8px;
            padding: 6px 4px;
        }
        .pl-poster-time-num {
            font-size: 1.02rem;
            font-weight: 800;
            font-variant-numeric: tabular-nums;
            color: var(--pl-plat-text, #17191d);
            line-height: 1.1;
        }
        .pl-poster-time-unit {
            font-size: 0.6rem;
            font-weight: 700;
            text-transform: uppercase;
            color: var(--pl-plat-text-muted, #64748b);
            margin-top: 2px;
        }
        .pl-poster-actions {
            display: flex;
            flex-direction: column;
            gap: 8px;
            margin-top: 6px;
        }
        .pl-poster-cta {
            width: 100%;
            min-height: 46px;
            border-radius: 12px;
            border: 1.5px solid var(--pl-plat-border, #52525b);
            background: var(--pl-plat-bg, #f1f4f8);
            color: var(--pl-plat-text, #17191d);
            font-size: 0.94rem;
            font-weight: 800;
            cursor: pointer;
            font-family: inherit;
            transition: background-color 150ms ease, transform 120ms ease;
        }
        .pl-poster-cta:hover {
            background: var(--pl-plat-bg-hover, #e7ecf2);
        }
        .pl-poster-cta:active {
            transform: scale(0.985);
        }
        .pl-poster-skip {
            border: none;
            background: transparent;
            color: var(--pl-plat-text-muted, #64748b);
            font-size: 0.82rem;
            font-weight: 600;
            min-height: 36px !important;
            cursor: pointer;
            font-family: inherit;
        }
        .pl-poster-skip:hover {
            color: var(--pl-plat-text, #17191d);
        }
        .pl-poster-duration {
            font-size: 0.68rem;
            color: var(--pl-plat-text-muted, #64748b);
            margin-top: 2px;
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
    const overlay = document.createElement('div');
    overlay.id = 'pl-promo-poster-overlay';
    overlay.className = 'pl-poster-overlay';
    overlay.innerHTML = `
        <div class="pl-poster-dialog" role="alertdialog" aria-modal="true" aria-labelledby="pl-poster-heading">
            <div class="pl-poster-media">
                ${safeImg
                    ? `<img src="${escapeHtml(safeImg)}" alt="${escapeHtml(poster.title || poster.discountTitle || 'Offer')}">`
                    : `<div class="pl-poster-fallback-art">
                        ${poster.discountTitle ? `<div class="pl-poster-eyebrow">${escapeHtml(poster.discountTitle)}</div>` : ''}
                        <div class="pl-poster-fallback-offer">${escapeHtml(poster.offer || poster.title || 'Special Offer')}</div>
                    </div>`
                }
                ${poster.sticker ? `<span class="pl-poster-sticker">${escapeHtml(poster.sticker)}</span>` : ''}
                <button type="button" class="pl-poster-close" id="pl-poster-close-btn" aria-label="Close offer">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
            </div>
            <div class="pl-poster-body">
                <div class="pl-poster-meta-row">
                    ${poster.discountTitle ? `<span class="pl-poster-eyebrow">${escapeHtml(poster.discountTitle)}</span>` : ''}
                    ${poster.offer && safeImg ? `<span class="pl-poster-offer-pill">${escapeHtml(poster.offer)}</span>` : ''}
                </div>
                ${poster.title ? `<h2 id="pl-poster-heading" class="pl-poster-title">${escapeHtml(poster.title)}</h2>` : ''}
                ${poster.subtitle ? `<p class="pl-poster-subtitle">${escapeHtml(poster.subtitle)}</p>` : ''}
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
                    <button type="button" class="pl-poster-skip" id="pl-poster-skip-btn">Maybe later</button>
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
            pushHistory: true,
            close: () => {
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
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) dismiss(true);
    });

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

    // Live countdown ticker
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
export async function initPromoPosterSystem({ force = false, delayMs = 600 } = {}) {
    // Expose clean browser console helpers for website testing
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
            showPromoPosterDialog(poster, { markSeenOnClose: true });
        }
    };

    if (delayMs > 0) setTimeout(run, delayMs);
    else await run();
}
