/**
 * PriceLister — MobileUxCore
 * Combined core mobile UX micro-engines for fewer module requests and clean loading:
 * - MobileFeedbackEngine   (press states, haptics, toast, skeleton cards)
 * - MobileTransitionEngine (GPU-composited transitions & double-tap lock)
 * - MobileGestureEngine    (swipe-down bottom-sheet dismiss)
 */

import { showAlert } from '../alert-handler.js';
import { MobileThemeEngine, MOBILE_TOKENS } from './mobileThemeEngine.js';

/* ==========================================================================
   FEEDBACK ENGINE
   ========================================================================== */
export const MobileFeedbackEngine = {
    haptic(type = 'light') {
        if (!MobileThemeEngine.isHapticsEnabled()) return;
        if (MobileThemeEngine.isReducedMotionPreferred()) return;
        if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
        try {
            const ms = type === 'medium' ? 16 : (type === 'success' ? [8, 28, 12] : 8);
            navigator.vibrate(ms);
        } catch {}
    },

    bindPressFeedback(root = document) {
        if (!root || root.__plPressBound) return;
        root.__plPressBound = true;

        const SELECTOR = '.pl-m-nav-item, .pl-m-icon-btn, .pl-m-row, .pl-m-sheet-opt, .pl-an-kpi, .pl-m-quick-chip, .pl-m-card-btn';
        let activeEl = null;

        const clear = () => {
            if (activeEl) {
                activeEl.classList.remove('is-pressed');
                activeEl = null;
            }
        };

        root.addEventListener('pointerdown', (e) => {
            const target = e.target?.closest?.(SELECTOR);
            if (!target) return;
            clear();
            activeEl = target;
            target.classList.add('is-pressed');
        }, { passive: true });

        root.addEventListener('pointerup', clear, { passive: true });
        root.addEventListener('pointercancel', clear, { passive: true });
        root.addEventListener('pointerleave', clear, { passive: true });
    },

    toast(message, type = 'info', title = '') {
        if (typeof showAlert?.[type] === 'function') {
            showAlert[type](message, title);
        } else {
            showAlert.info(message, title);
        }
    },

    renderSkeletonCards(count = 4) {
        const cards = Array.from({ length: count }).map(() => `
            <div class="pl-m-skel-card">
                <div class="skeleton-shimmer pl-m-skel-line" style="width: 45%; height: 10px;"></div>
                <div class="skeleton-shimmer pl-m-skel-line" style="width: 72%; height: 22px; margin-top: 8px;"></div>
                <div class="skeleton-shimmer pl-m-skel-line" style="width: 55%; height: 10px; margin-top: 8px;"></div>
            </div>
        `).join('');
        return `<div class="pl-m-skel-grid">${cards}</div>`;
    }
};

/* ==========================================================================
   TRANSITION ENGINE
   ========================================================================== */
const DURATIONS = MOBILE_TOKENS.motion;
const TAB_ORDER = ['overview', 'products', 'sales', 'contacts', 'more'];

let activeTransitionTimer = null;
let isTransitioning = false;

export const MobileTransitionEngine = {
    durations: DURATIONS,

    isLocked() {
        return isTransitioning;
    },

    getDuration(kind = 'screen') {
        if (MobileThemeEngine.isReducedMotionPreferred()) return 0;
        return Number(DURATIONS[kind] ?? DURATIONS.screen);
    },

    getTabDirection(fromTab, toTab) {
        const a = TAB_ORDER.indexOf(fromTab);
        const b = TAB_ORDER.indexOf(toTab);
        if (a === -1 || b === -1 || a === b) return 'none';
        return b > a ? 'forward' : 'back';
    },

    applyScreenEnter(viewEl, { mode = 'fade', direction = 'none' } = {}) {
        if (!viewEl) return;
        const duration = this.getDuration('screen');

        viewEl.classList.remove(
            'pl-m-tx-fade',
            'pl-m-tx-slide-forward',
            'pl-m-tx-slide-back',
            'pl-m-tx-more-enter',
            'pl-m-tx-active'
        );

        if (duration <= 0) return;

        let cls = 'pl-m-tx-fade';
        if (mode === 'more') cls = 'pl-m-tx-more-enter';
        else if (direction === 'forward') cls = 'pl-m-tx-slide-forward';
        else if (direction === 'back') cls = 'pl-m-tx-slide-back';

        viewEl.style.setProperty('--pl-tx-duration', `${duration}ms`);
        viewEl.classList.add(cls);

        clearTimeout(activeTransitionTimer);
        isTransitioning = true;

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                viewEl.classList.add('pl-m-tx-active');
            });
        });

        activeTransitionTimer = setTimeout(() => {
            viewEl.classList.remove(cls, 'pl-m-tx-active');
            isTransitioning = false;
        }, duration + 40);
    },

    lockBriefly(ms = 180) {
        isTransitioning = true;
        clearTimeout(activeTransitionTimer);
        activeTransitionTimer = setTimeout(() => {
            isTransitioning = false;
        }, Math.max(0, ms));
    },

    resetLock() {
        clearTimeout(activeTransitionTimer);
        isTransitioning = false;
    }
};

/* ==========================================================================
   GESTURE ENGINE
   ========================================================================== */
export const MobileGestureEngine = {
    bindSheetSwipeDismiss(sheetEl, { handleEl, scrollEl, onDismiss, threshold = 96 } = {}) {
        if (!sheetEl || typeof onDismiss !== 'function') return () => {};

        let startY = 0;
        let startX = 0;
        let currentDeltaY = 0;
        let tracking = false;
        let decided = false;

        const isAtScrollTop = () => {
            if (!scrollEl) return true;
            return scrollEl.scrollTop <= 1;
        };

        const onTouchStart = (e) => {
            if (e.touches.length !== 1) return;
            const startedOnHandle = handleEl && handleEl.contains(e.target);
            if (!startedOnHandle && !isAtScrollTop()) return;
            startY = e.touches[0].clientY;
            startX = e.touches[0].clientX;
            currentDeltaY = 0;
            tracking = true;
            decided = Boolean(startedOnHandle);
        };

        const onTouchMove = (e) => {
            if (!tracking || e.touches.length !== 1) return;
            const dy = e.touches[0].clientY - startY;
            const dx = e.touches[0].clientX - startX;

            if (!decided) {
                if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
                    tracking = false;
                    return;
                }
                if (dy > 8) {
                    decided = true;
                } else if (dy < -8) {
                    tracking = false;
                    return;
                }
            }

            if (decided && dy > 0) {
                currentDeltaY = dy;
                sheetEl.classList.add('is-dragging');
                sheetEl.style.transform = `translate3d(0, ${Math.round(dy)}px, 0)`;
                if (e.cancelable) e.preventDefault();
            }
        };

        const onTouchEnd = () => {
            if (!tracking) return;
            tracking = false;
            sheetEl.classList.remove('is-dragging');
            if (currentDeltaY >= threshold) {
                sheetEl.style.transform = '';
                onDismiss();
            } else {
                sheetEl.style.transform = '';
            }
            currentDeltaY = 0;
            decided = false;
        };

        sheetEl.addEventListener('touchstart', onTouchStart, { passive: true });
        sheetEl.addEventListener('touchmove', onTouchMove, { passive: false });
        sheetEl.addEventListener('touchend', onTouchEnd, { passive: true });
        sheetEl.addEventListener('touchcancel', onTouchEnd, { passive: true });

        return () => {
            sheetEl.removeEventListener('touchstart', onTouchStart);
            sheetEl.removeEventListener('touchmove', onTouchMove);
            sheetEl.removeEventListener('touchend', onTouchEnd);
            sheetEl.removeEventListener('touchcancel', onTouchEnd);
        };
    }
};
