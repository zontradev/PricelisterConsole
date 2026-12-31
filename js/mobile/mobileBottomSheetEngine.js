/**
 * PriceLister — MobileBottomSheetEngine
 * Native-feeling upward-sliding bottom sheets for contextual actions and mobile settings.
 * Features:
 * - Single active sheet (closes any existing overlay first)
 * - Backdrop click, close button, Escape, Android back, and swipe-down dismissal
 * - Keyboard-aware max-height via visualViewport
 * - Predictable close-before-navigate action handler
 */

import { escapeHtml } from '../utils/security.js';
import { MobileDialogEngine } from './mobileDialogEngine.js';
import { MobileGestureEngine, MobileTransitionEngine, MobileFeedbackEngine } from './mobileUxCore.js';

let activeSheetController = null;

function adjustForViewport(sheetEl) {
    if (!sheetEl || !window.visualViewport) return;
    const vv = window.visualViewport;
    const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    sheetEl.style.bottom = offset > 40 ? `${Math.round(offset)}px` : '0px';
    sheetEl.style.maxHeight = `${Math.max(260, Math.round(vv.height * 0.88))}px`;
}

export const MobileBottomSheetEngine = {
    open({
        title = '',
        subtitle = '',
        bodyHtml = '',
        footerHtml = '',
        ariaLabel = 'Options sheet',
        onMount = null,
        onClose = null,
        dismissOnBackdrop = true
    } = {}) {
        // Close any previous overlay cleanly first
        if (activeSheetController) {
            activeSheetController.close({ immediate: true, skipHistoryBack: true });
            activeSheetController = null;
        }

        const backdrop = document.createElement('div');
        backdrop.className = 'pl-m-bs-backdrop';

        const sheet = document.createElement('div');
        sheet.className = 'pl-m-bs-sheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-label', ariaLabel || title || 'Options');
        sheet.innerHTML = `
            <div class="pl-m-bs-handle-wrap" aria-hidden="true">
                <div class="pl-m-bs-handle"></div>
            </div>
            <div class="pl-m-bs-header">
                <div class="pl-m-bs-header-text">
                    <h3 class="pl-m-bs-title">${escapeHtml(title)}</h3>
                    ${subtitle ? `<p class="pl-m-bs-subtitle">${escapeHtml(subtitle)}</p>` : ''}
                </div>
                <button type="button" class="pl-m-bs-close" aria-label="Close">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
            </div>
            <div class="pl-m-bs-body">${bodyHtml}</div>
            ${footerHtml ? `<div class="pl-m-bs-footer">${footerHtml}</div>` : ''}
        `;

        document.body.appendChild(backdrop);
        document.body.appendChild(sheet);

        const bodyEl = sheet.querySelector('.pl-m-bs-body');
        const handleWrap = sheet.querySelector('.pl-m-bs-handle-wrap');
        const closeBtn = sheet.querySelector('.pl-m-bs-close');

        const duration = MobileTransitionEngine.getDuration('sheet');
        sheet.style.setProperty('--pl-bs-duration', `${duration}ms`);
        backdrop.style.setProperty('--pl-bs-duration', `${duration}ms`);

        let destroyed = false;
        let overlayId = null;

        const onViewportChange = () => adjustForViewport(sheet);
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', onViewportChange);
            window.visualViewport.addEventListener('scroll', onViewportChange);
            adjustForViewport(sheet);
        }

        const destroyDom = ({ immediate = false } = {}) => {
            if (destroyed) return;
            destroyed = true;
            if (activeSheetController?.id === overlayId) activeSheetController = null;
            if (window.visualViewport) {
                window.visualViewport.removeEventListener('resize', onViewportChange);
                window.visualViewport.removeEventListener('scroll', onViewportChange);
            }
            cleanupSwipe();
            backdrop.classList.remove('open');
            sheet.classList.remove('open');

            const removeNodes = () => {
                backdrop.remove();
                sheet.remove();
                if (typeof onClose === 'function') onClose();
            };

            if (immediate || duration <= 0) removeNodes();
            else setTimeout(removeNodes, duration + 20);
        };

        const cleanupSwipe = MobileGestureEngine.bindSheetSwipeDismiss(sheet, {
            handleEl: handleWrap,
            scrollEl: bodyEl,
            onDismiss: () => MobileDialogEngine.dismiss(overlayId)
        });

        overlayId = MobileDialogEngine.register({
            type: 'sheet',
            el: sheet,
            lockScroll: true,
            pushHistory: true,
            close: destroyDom
        });

        closeBtn?.addEventListener('click', () => {
            MobileFeedbackEngine.haptic('light');
            MobileDialogEngine.dismiss(overlayId);
        });

        if (dismissOnBackdrop) {
            backdrop.addEventListener('click', () => {
                MobileDialogEngine.dismiss(overlayId);
            });
        }

        const controller = {
            id: overlayId,
            el: sheet,
            bodyEl,
            close: (opts = {}) => MobileDialogEngine.dismiss(overlayId, opts),
            selectAndNavigate: (destination, onNavigate) => {
                MobileFeedbackEngine.haptic('light');
                MobileDialogEngine.selectAndNavigate(overlayId, destination, { onNavigate });
            }
        };
        activeSheetController = controller;

        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                backdrop.classList.add('open');
                sheet.classList.add('open');
            });
        });

        if (typeof onMount === 'function') {
            onMount(controller);
        }

        return controller;
    },

    closeActive() {
        if (activeSheetController) {
            activeSheetController.close();
        }
    }
};
