/**
 * PriceLister — MobileDialogEngine
 * Single source of truth for overlay lifecycle across sheets, dialogs, popovers,
 * and mobile drawers. Prevents:
 * - Overlapping dialogs / stale overlays
 * - Broken Android / browser back button handling
 * - Background scrolling while a modal is open
 * - Lost focus / missing focus restoration
 * - Double navigation from overlay menu selections
 */

import { MobileTransitionEngine } from './mobileUxCore.js';

const FOCUSABLE_SELECTOR = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
].join(',');

let seq = 0;
let initialized = false;
let suppressNextPop = false;
let isNavigatingFromOverlay = false;

/** @type {Array<{id: string, type: string, el: HTMLElement, close: Function, restoreFocusTo: HTMLElement|null, hasHistoryEntry: boolean, lockScroll: boolean}>} */
const stack = [];

let previousBodyOverflow = '';
let scrollLockCount = 0;

function lockBodyScroll() {
    if (scrollLockCount === 0) {
        previousBodyOverflow = document.body.style.overflow || '';
        document.body.style.overflow = 'hidden';
        document.body.classList.add('pl-m-scroll-locked');
        const ws = document.getElementById('workspace-container');
        if (ws) ws.setAttribute('data-prev-overflow', ws.style.overflow || '');
        if (ws) ws.style.overflow = 'hidden';
    }
    scrollLockCount += 1;
}

function unlockBodyScroll() {
    scrollLockCount = Math.max(0, scrollLockCount - 1);
    if (scrollLockCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
        document.body.classList.remove('pl-m-scroll-locked');
        const ws = document.getElementById('workspace-container');
        if (ws) {
            const prev = ws.getAttribute('data-prev-overflow') || '';
            ws.style.overflow = prev;
            ws.removeAttribute('data-prev-overflow');
        }
    }
}

function getTop() {
    return stack.length > 0 ? stack[stack.length - 1] : null;
}

function safeFocus(el) {
    if (!el || typeof el.focus !== 'function' || !document.contains(el)) return;
    try {
        el.focus({ preventScroll: true });
    } catch {
        try { el.focus(); } catch {}
    }
}

function focusFirstInside(container) {
    if (!container) return;
    const preferred = container.querySelector('[data-autofocus]');
    if (preferred) {
        safeFocus(preferred);
        return;
    }
    const list = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR))
        .filter((el) => el.offsetParent !== null);
    if (list.length > 0) safeFocus(list[0]);
    else {
        container.setAttribute('tabindex', '-1');
        safeFocus(container);
    }
}

function trapFocus(e, container) {
    if (e.key !== 'Tab' || !container) return;
    const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR))
        .filter((el) => el.offsetParent !== null);
    if (focusables.length === 0) {
        e.preventDefault();
        return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        safeFocus(last);
    } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        safeFocus(first);
    }
}

function consumeHistoryIfNeeded(entry, skipHistoryBack = false) {
    if (!entry.hasHistoryEntry) return;
    entry.hasHistoryEntry = false;
    if (skipHistoryBack) {
        // When navigating directly to a new route, replace the overlay state instead of calling history.back()
        try {
            const st = Object.assign({}, window.history.state || {});
            delete st.__plOverlayId;
            window.history.replaceState(st, '', window.location.href);
        } catch {}
        return;
    }
    try {
        if (window.history.state && window.history.state.__plOverlayId === entry.id) {
            suppressNextPop = true;
            window.history.back();
            // Safety reset in case popstate does not fire (e.g. sandboxed iframe)
            setTimeout(() => { suppressNextPop = false; }, 120);
        }
    } catch {}
}

export const MobileDialogEngine = {
    init() {
        if (initialized) return;
        initialized = true;

        // Capture-phase popstate: close top overlay on Android/browser back without changing route!
        window.addEventListener('popstate', (e) => {
            if (suppressNextPop) {
                suppressNextPop = false;
                e.stopImmediatePropagation();
                return;
            }
            const top = getTop();
            if (top) {
                e.stopImmediatePropagation();
                top.hasHistoryEntry = false;
                this.unregister(top.id, { fromPopState: true, invokeClose: true });
            }
        }, true);

        // Capture-phase keyboard: Escape closes top overlay; Tab traps focus inside it
        window.addEventListener('keydown', (e) => {
            const top = getTop();
            if (!top) return;

            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                this.dismiss(top.id);
                return;
            }

            if (e.key === 'Tab') {
                trapFocus(e, top.el);
            }
        }, true);

        // Expose globally so router.js and alert-handler.js can coordinate cleanly
        window.__mobileDialogEngine = this;
    },

    hasOpen() {
        return stack.length > 0;
    },

    getTop() {
        return getTop();
    },

    /**
     * Register a newly opened overlay. Closes any conflicting prior overlay unless allowStack is explicitly true.
     */
    register({ type = 'dialog', el, close, lockScroll = true, pushHistory = true, allowStack = false }) {
        this.init();
        if (!allowStack && stack.length > 0) {
            this.closeAll({ immediate: true, skipHistoryBack: true });
        }

        const id = `pl-ov-${++seq}`;
        const restoreFocusTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;

        let hasHistoryEntry = false;
        if (pushHistory) {
            try {
                const nextState = Object.assign({}, window.history.state || {}, { __plOverlayId: id });
                window.history.pushState(nextState, '', window.location.href);
                hasHistoryEntry = true;
            } catch {}
        }

        const entry = {
            id,
            type,
            el,
            close: typeof close === 'function' ? close : () => {},
            restoreFocusTo,
            hasHistoryEntry,
            lockScroll,
            closed: false
        };

        stack.push(entry);
        if (lockScroll) lockBodyScroll();

        requestAnimationFrame(() => focusFirstInside(el));
        return id;
    },

    unregister(id, { fromPopState = false, invokeClose = false, skipHistoryBack = false, immediate = false } = {}) {
        const idx = stack.findIndex((item) => item.id === id);
        if (idx === -1) return false;
        const [entry] = stack.splice(idx, 1);
        if (entry.closed) return false;
        entry.closed = true;

        if (entry.lockScroll) unlockBodyScroll();

        if (!fromPopState) {
            consumeHistoryIfNeeded(entry, skipHistoryBack);
        }

        if (invokeClose) {
            try { entry.close({ fromPopState, immediate }); } catch {}
        }

        if (entry.restoreFocusTo && !isNavigatingFromOverlay) {
            requestAnimationFrame(() => safeFocus(entry.restoreFocusTo));
        }

        return true;
    },

    dismiss(id, opts = {}) {
        const entry = id ? stack.find((item) => item.id === id) : getTop();
        if (!entry) return false;
        return this.unregister(entry.id, { invokeClose: true, ...opts });
    },

    closeAll({ immediate = true, skipHistoryBack = true } = {}) {
        while (stack.length > 0) {
            const top = stack[stack.length - 1];
            this.unregister(top.id, {
                invokeClose: true,
                immediate,
                skipHistoryBack
            });
        }
    },

    /**
     * Predictable Phase 4 Navigation Lifecycle:
     * 1. Capture selected destination
     * 2. Close current overlay immediately
     * 3. Wait for exit frame (or instant when reduced motion)
     * 4. Execute navigation callback / route
     */
    selectAndNavigate(overlayId, destination, { onNavigate } = {}) {
        if (isNavigatingFromOverlay) return;
        isNavigatingFromOverlay = true;
        MobileTransitionEngine.lockBriefly(260);

        const target = destination;
        const entry = overlayId ? stack.find((item) => item.id === overlayId) : getTop();
        const exitMs = entry?.type === 'sheet'
            ? Math.min(180, MobileTransitionEngine.getDuration('sheet'))
            : Math.min(140, MobileTransitionEngine.getDuration('dialog'));

        this.closeAll({ immediate: false, skipHistoryBack: true });

        const runNav = () => {
            try {
                if (typeof onNavigate === 'function') {
                    onNavigate(target);
                } else if (typeof target === 'string' && target.startsWith('/')) {
                    if (typeof window.navigateToRoute === 'function') {
                        window.navigateToRoute(target);
                    } else {
                        window.location.hash = `#${target}`;
                    }
                }
            } finally {
                setTimeout(() => { isNavigatingFromOverlay = false; }, 120);
            }
        };

        if (exitMs <= 0) {
            runNav();
        } else {
            setTimeout(runNav, exitMs);
        }
    }
};
