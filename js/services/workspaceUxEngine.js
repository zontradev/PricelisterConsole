/**
 * PriceLister — Shared Main Services UX Engine
 * Powers Product Catalog, Invoices, and Customer/Business Directory with:
 * - Zero visible checkboxes until press-and-hold (~420ms) or menu "Select"
 * - Borderless icon actions + universal 3-dot overflow menu (popover on desktop, bottom sheet on mobile)
 * - Hideable right-side Insights & Options panel (persisted in localStorage)
 * - Real-data pure SVG Donut charts, Ring gauges, and Micro sparklines
 * - Zero external dependencies; Light & Dark mode aware
 */

import { escapeHtml } from '../utils/security.js';
import { MobileBottomSheetEngine } from '../mobile/mobileBottomSheetEngine.js';

export const UX_ICONS = {
    eye: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    edit: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
    more: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>`,
    select: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>`,
    trash: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
    copy: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    share: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>`,
    pdf: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
    paid: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
    unpaid: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
    invoicePlus: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>`,
    star: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
    panel: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="15" y1="3" x2="15" y2="21"/></svg>`,
    list: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>`,
    compact: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="3" y1="14" x2="21" y2="14"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
    cards: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>`,
    download: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
    filter: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`,
    close: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`
};

// Active floating action popover cleanup
let activePopoverCleanup = null;

export function closeActionMenu() {
    if (typeof activePopoverCleanup === 'function') {
        activePopoverCleanup();
        activePopoverCleanup = null;
    }
}

/**
 * Open a crisp 3-dot overflow menu.
 * Uses a floating popover on desktop and a native bottom sheet on mobile (<= 768px).
 */
export function openActionMenu({ anchorEl, title = 'Actions', items = [] } = {}) {
    closeActionMenu();
    const visible = items.filter(Boolean);
    if (!visible.length) return;

    const isMobile = Boolean(window.matchMedia && window.matchMedia('(max-width: 768px)').matches);
    if (isMobile) {
        const html = `
            <div class="pl-m-sheet-list">
                ${visible.map((it, idx) => it.divider ? '' : `
                    <button type="button" class="pl-m-sheet-opt ${it.danger ? 'ux-menu-danger' : ''}" data-ux-idx="${idx}" ${it.disabled ? 'disabled style="opacity:0.45;"' : ''}>
                        <div style="display:flex; align-items:center; gap:10px; min-width:0;">
                            <span style="display:inline-flex; color:${it.danger ? '#dc2626' : 'var(--pl-plat-text-2, #52525b)'};">${it.icon || ''}</span>
                            <div class="pl-m-sheet-opt-text">
                                <div class="pl-m-sheet-opt-title" style="${it.danger ? 'color:#dc2626;' : ''}">${escapeHtml(it.label)}</div>
                                ${it.sub ? `<div class="pl-m-sheet-opt-desc">${escapeHtml(it.sub)}</div>` : ''}
                            </div>
                        </div>
                    </button>
                `).join('')}
            </div>
        `;
        MobileBottomSheetEngine.open({
            title,
            bodyHtml: html,
            onMount: (sheet) => {
                sheet.bodyEl.querySelectorAll('[data-ux-idx]').forEach((btn) => {
                    btn.addEventListener('click', () => {
                        const item = visible[Number(btn.getAttribute('data-ux-idx'))];
                        if (!item || item.disabled) return;
                        sheet.selectAndNavigate(item.label, () => item.onClick?.());
                    });
                });
            }
        });
        return;
    }

    const menu = document.createElement('div');
    menu.className = 'ux-action-popover';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = visible.map((it, idx) => {
        if (it.divider) return `<div class="ux-menu-divider" role="separator"></div>`;
        return `
            <button type="button" role="menuitem" class="ux-menu-item ${it.danger ? 'is-danger' : ''}" data-ux-idx="${idx}" ${it.disabled ? 'disabled' : ''}>
                <span class="ux-menu-icon">${it.icon || ''}</span>
                <span class="ux-menu-label">${escapeHtml(it.label)}</span>
            </button>
        `;
    }).join('');
    document.body.appendChild(menu);

    const position = () => {
        if (!anchorEl || !document.contains(anchorEl)) return;
        const a = anchorEl.getBoundingClientRect();
        const m = menu.getBoundingClientRect();
        let top = a.bottom + 6;
        let left = a.right - m.width;
        if (top + m.height > window.innerHeight - 10) {
            top = Math.max(10, a.top - m.height - 6);
        }
        if (left < 10) left = Math.max(10, a.left);
        if (left + m.width > window.innerWidth - 10) left = window.innerWidth - m.width - 10;
        menu.style.top = `${Math.round(top)}px`;
        menu.style.left = `${Math.round(left)}px`;
    };
    position();
    requestAnimationFrame(() => menu.classList.add('open'));

    const onOutside = (e) => {
        if (!menu.contains(e.target) && e.target !== anchorEl && !anchorEl?.contains?.(e.target)) {
            closeActionMenu();
        }
    };
    const onKey = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            closeActionMenu();
        }
    };
    const onScroll = () => closeActionMenu();

    menu.querySelectorAll('[data-ux-idx]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const item = visible[Number(btn.getAttribute('data-ux-idx'))];
            closeActionMenu();
            if (item && !item.disabled && typeof item.onClick === 'function') {
                item.onClick();
            }
        });
    });

    setTimeout(() => {
        document.addEventListener('pointerdown', onOutside, true);
        window.addEventListener('keydown', onKey, true);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onScroll, { passive: true });
    }, 0);

    activePopoverCleanup = () => {
        document.removeEventListener('pointerdown', onOutside, true);
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('resize', onScroll);
        menu.remove();
    };
}

/**
 * Pure SVG Donut Chart renderer (zero deps)
 */
export function renderDonutSvg(segments = [], { size = 112, stroke = 14, centerTop = '', centerSub = '' } = {}) {
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    const total = segments.reduce((s, seg) => s + Math.max(0, Number(seg.value) || 0), 0);

    let arcs = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--pl-plat-border-muted, #e5e7eb)" stroke-width="${stroke}"/>`;
    if (total > 0) {
        let offset = 0;
        arcs += segments.filter((s) => Number(s.value) > 0).map((seg) => {
            const frac = Number(seg.value) / total;
            const len = Math.max(2, frac * c - (segments.length > 1 ? 2 : 0));
            const el = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${escapeHtml(seg.color)}" stroke-width="${stroke}" stroke-dasharray="${len.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" stroke-linecap="butt" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
            offset += frac * c;
            return el;
        }).join('');
    }

    return `
        <div class="ux-donut-svg-wrap" style="width:${size}px; height:${size}px;">
            <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${arcs}</svg>
            <div class="ux-donut-center">
                <div class="ux-donut-val">${escapeHtml(centerTop)}</div>
                ${centerSub ? `<div class="ux-donut-sub">${escapeHtml(centerSub)}</div>` : ''}
            </div>
        </div>
    `;
}

/**
 * Pure SVG Micro Sparkline
 */
export function renderMicroSparkline(values = [], color = '#52525b', height = 28) {
    const pts = (Array.isArray(values) && values.length >= 2) ? values.map((v) => Number(v) || 0) : [2, 3, 3, 4, 4, 5];
    const w = 132;
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = Math.max(1, max - min);
    const coords = pts.map((v, i) => {
        const x = (i / (pts.length - 1)) * w;
        const y = height - 4 - ((v - min) / span) * (height - 8);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `
        <svg class="ux-micro-spark" viewBox="0 0 ${w} ${height}" preserveAspectRatio="none">
            <polyline fill="none" stroke="${escapeHtml(color)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${coords}"/>
        </svg>
    `;
}

/**
 * Hideable Right Insights Panel Preference Store
 */
export function isInsightsHidden(moduleKey) {
    try {
        return localStorage.getItem(`pl_ux_hide_insights_${moduleKey}`) === 'true';
    } catch {
        return false;
    }
}

export function setInsightsHidden(moduleKey, hidden) {
    try {
        localStorage.setItem(`pl_ux_hide_insights_${moduleKey}`, hidden ? 'true' : 'false');
    } catch {}
}

/**
 * Open an Insights HTML panel inside a mobile bottom sheet (used on < 1180px viewports)
 */
export function openInsightsSheet(title, html, onMount) {
    MobileBottomSheetEngine.open({
        title,
        subtitle: 'Live analytical breakdown',
        bodyHtml: `<div class="ux-insights-sheet-inner">${html}</div>`,
        onMount
    });
}

/**
 * Toggle checkbox visibility on a module container (NO checkboxes by default!)
 */
export function syncMultiSelectClass(containerEl, selectedCount, forceShow = false) {
    if (!containerEl) return;
    const active = forceShow || selectedCount > 0;
    containerEl.classList.toggle('ux-multiselect-active', active);
    containerEl.classList.toggle('ux-hide-checkboxes', !active);
}

/**
 * Universal Press-and-Hold (~420ms) Multi-Select Binder
 * - Works on touch and mouse
 * - Cancels cleanly if user scrolls/moves > 8px
 * - Suppresses trailing click right after long-press
 */
export function bindLongPressSelector({ rootEl, rowSelector, getId, onLongPress, ignoreSelector = 'button, a, input, select, textarea, .ux-action-popover' }) {
    if (!rootEl) return;
    let timer = null;
    let startX = 0;
    let startY = 0;
    let triggeredRow = null;

    const clear = () => {
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
    };

    rootEl.querySelectorAll(rowSelector).forEach((row) => {
        if (row.dataset.uxLpBound === '1') return;
        row.dataset.uxLpBound = '1';

        row.addEventListener('pointerdown', (e) => {
            if (e.button === 2) return;
            if (ignoreSelector && e.target.closest(ignoreSelector)) return;
            startX = e.clientX;
            startY = e.clientY;
            triggeredRow = null;
            clear();
            timer = setTimeout(() => {
                triggeredRow = row;
                row.dataset.uxSkipNextClick = '1';
                setTimeout(() => { delete row.dataset.uxSkipNextClick; }, 450);
                try { if (navigator.vibrate) navigator.vibrate(12); } catch {}
                const id = typeof getId === 'function' ? getId(row) : row.getAttribute('data-id');
                if (id && typeof onLongPress === 'function') {
                    onLongPress(id, row);
                }
            }, 420);
        }, { passive: true });

        row.addEventListener('pointermove', (e) => {
            if (!timer) return;
            if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) {
                clear();
            }
        }, { passive: true });

        row.addEventListener('pointerup', clear, { passive: true });
        row.addEventListener('pointercancel', clear, { passive: true });
        row.addEventListener('pointerleave', clear, { passive: true });

        row.addEventListener('click', (e) => {
            if (row.dataset.uxSkipNextClick === '1' || triggeredRow === row) {
                e.preventDefault();
                e.stopPropagation();
                delete row.dataset.uxSkipNextClick;
                triggeredRow = null;
            }
        }, true);
    });
}
