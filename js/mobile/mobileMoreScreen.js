/**
 * PriceLister — Dedicated Mobile "More" Screen
 * Centralized destination for secondary functionality organized into:
 * - WORKSPACE
 * - MANAGEMENT
 * - PREFERENCES
 * - ACCOUNT
 * Preserves every existing route and workflow without duplication or dead links.
 */

import { authService } from '../../firebase/auth.js';
import { escapeHtml, sanitizeAssetUrl } from '../utils/security.js';
import { showAlert } from '../alert-handler.js';
import { MobileThemeEngine, DENSITY_OPTIONS, LANGUAGE_OPTIONS } from './mobileThemeEngine.js';
import { MobileBottomSheetEngine } from './mobileBottomSheetEngine.js';
import { MobileFeedbackEngine } from './mobileUxCore.js';
import { MobileNavigationEngine } from './mobileNavigationEngine.js';
import { supabaseRepository } from '../services/supabaseRepository.js';

const ICONS = {
    settings: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/></svg>`,
    users: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    info: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
    store: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/></svg>`,
    sliders: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>`,
    chart: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
    database: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>`,
    transfer: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
    palette: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>`,
    bell: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`,
    globe: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
    layout: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>`,
    user: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
    shield: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
    card: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`,
    help: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    logout: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
    folder: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`,
    grid: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 3h18v18H3z"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>`,
    bag: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>`,
    truck: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
    barcode: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M3 5v14M8 5v14M12 5v14M17 5v14M21 5v14"/></svg>`,
    wallet: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2z"/><circle cx="16" cy="14" r="2"/></svg>`,
    calc: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><path d="M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M16 14v4"/></svg>`,
    schema: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2" y="3" width="8" height="6" rx="1.5"/><rect x="14" y="3" width="8" height="6" rx="1.5"/><rect x="8" y="15" width="8" height="6" rx="1.5"/><line x1="6" y1="9" x2="6" y2="12"/><line x1="18" y1="9" x2="18" y2="12"/><line x1="12" y1="12" x2="12" y2="15"/></svg>`,
    bolt: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
    mail: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>`,
    chevron: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`,
    check: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
    briefcase: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>`,
    activity: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`
};

function navigateToSettingsTab(tabId) {
    try {
        sessionStorage.setItem('pl_pending_settings_tab', tabId);
    } catch { }
    MobileNavigationEngine.navigate('/settings');
    // Activate tab once settings view renders
    let attempts = 0;
    const tryClick = () => {
        const btn = document.querySelector(`.settings-tab-btn[data-tab="${tabId}"]`);
        if (btn) {
            btn.click();
            try { sessionStorage.removeItem('pl_pending_settings_tab'); } catch { }
            return;
        }
        attempts += 1;
        if (attempts < 15) setTimeout(tryClick, 80);
    };
    setTimeout(tryClick, 60);
}

export function openThemeBottomSheet(onChanged) {
    const current = MobileThemeEngine.getMode();
    const options = [
        { mode: 'light', title: 'Light', desc: 'Clean neutral enterprise canvas (#F7F8FA)' },
        { mode: 'dark', title: 'Dark', desc: 'Layered charcoal graphite interface' },
        { mode: 'system', title: 'System', desc: 'Match your device appearance automatically' }
    ];

    MobileBottomSheetEngine.open({
        title: 'Theme & Appearance',
        subtitle: 'Choose how PriceLister looks on this device',
        bodyHtml: `
            <div class="pl-m-sheet-list">
                ${options.map((opt) => `
                    <button type="button" class="pl-m-sheet-opt ${current === opt.mode ? 'is-selected' : ''}" data-theme-pick="${opt.mode}">
                        <div class="pl-m-sheet-opt-text">
                            <div class="pl-m-sheet-opt-title">${escapeHtml(opt.title)}</div>
                            <div class="pl-m-sheet-opt-desc">${escapeHtml(opt.desc)}</div>
                        </div>
                        <span class="pl-m-sheet-opt-check">${current === opt.mode ? ICONS.check : ''}</span>
                    </button>
                `).join('')}
            </div>
        `,
        onMount: (sheet) => {
            sheet.bodyEl.querySelectorAll('[data-theme-pick]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const mode = btn.getAttribute('data-theme-pick');
                    MobileFeedbackEngine.haptic('light');
                    MobileThemeEngine.setMode(mode);
                    sheet.bodyEl.querySelectorAll('[data-theme-pick]').forEach((b) => {
                        const sel = b.getAttribute('data-theme-pick') === mode;
                        b.classList.toggle('is-selected', sel);
                        const ck = b.querySelector('.pl-m-sheet-opt-check');
                        if (ck) ck.innerHTML = sel ? ICONS.check : '';
                    });
                    if (typeof onChanged === 'function') onChanged(mode);
                    MobileFeedbackEngine.toast(`Appearance set to ${mode.charAt(0).toUpperCase() + mode.slice(1)}`, 'success');
                });
            });
        }
    });
}

function openLanguageBottomSheet(onChanged) {
    const current = MobileThemeEngine.getLanguage();
    MobileBottomSheetEngine.open({
        title: 'Language',
        subtitle: 'Regional locale preference for this device',
        bodyHtml: `
            <div class="pl-m-sheet-list">
                ${LANGUAGE_OPTIONS.map((opt) => `
                    <button type="button" class="pl-m-sheet-opt ${current === opt.code ? 'is-selected' : ''}" data-lang-pick="${opt.code}">
                        <div class="pl-m-sheet-opt-text">
                            <div class="pl-m-sheet-opt-title">${escapeHtml(opt.native)}</div>
                            <div class="pl-m-sheet-opt-desc">${escapeHtml(opt.region)}</div>
                        </div>
                        <span class="pl-m-sheet-opt-check">${current === opt.code ? ICONS.check : ''}</span>
                    </button>
                `).join('')}
            </div>
        `,
        onMount: (sheet) => {
            sheet.bodyEl.querySelectorAll('[data-lang-pick]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const code = btn.getAttribute('data-lang-pick');
                    MobileThemeEngine.setLanguage(code);
                    if (typeof onChanged === 'function') onChanged(code);
                    sheet.close();
                    MobileFeedbackEngine.toast(`Language preference saved: ${MobileThemeEngine.getLanguageLabel()}`, 'success');
                });
            });
        }
    });
}

function openDisplayPrefsBottomSheet(onChanged) {
    const currentDensity = MobileThemeEngine.getDensity();
    const currentMotion = MobileThemeEngine.getReducedMotionSetting();
    const hapticsOn = MobileThemeEngine.isHapticsEnabled();

    MobileBottomSheetEngine.open({
        title: 'Display Preferences',
        subtitle: 'Tune spacing, motion, and touch feedback',
        bodyHtml: `
            <div class="pl-m-sheet-section-lbl">Layout Density</div>
            <div class="pl-m-sheet-list">
                ${DENSITY_OPTIONS.map((opt) => `
                    <button type="button" class="pl-m-sheet-opt ${currentDensity === opt.code ? 'is-selected' : ''}" data-density-pick="${opt.code}">
                        <div class="pl-m-sheet-opt-text">
                            <div class="pl-m-sheet-opt-title">${escapeHtml(opt.label)}</div>
                            <div class="pl-m-sheet-opt-desc">${escapeHtml(opt.desc)}</div>
                        </div>
                        <span class="pl-m-sheet-opt-check">${currentDensity === opt.code ? ICONS.check : ''}</span>
                    </button>
                `).join('')}
            </div>

            <div class="pl-m-sheet-section-lbl" style="margin-top:14px;">Motion</div>
            <div class="pl-m-sheet-list">
                ${[
                { k: 'system', t: 'Follow System', d: 'Respect device reduced-motion setting' },
                { k: 'on', t: 'Reduced Motion', d: 'Instant transitions with minimal movement' },
                { k: 'off', t: 'Full Motion', d: 'Enable standard smooth slide & fade transitions' }
            ].map((opt) => `
                    <button type="button" class="pl-m-sheet-opt ${currentMotion === opt.k ? 'is-selected' : ''}" data-motion-pick="${opt.k}">
                        <div class="pl-m-sheet-opt-text">
                            <div class="pl-m-sheet-opt-title">${escapeHtml(opt.t)}</div>
                            <div class="pl-m-sheet-opt-desc">${escapeHtml(opt.d)}</div>
                        </div>
                        <span class="pl-m-sheet-opt-check">${currentMotion === opt.k ? ICONS.check : ''}</span>
                    </button>
                `).join('')}
            </div>

            <div class="pl-m-sheet-section-lbl" style="margin-top:14px;">Touch Feedback</div>
            <div class="pl-m-sheet-list">
                <button type="button" class="pl-m-sheet-opt ${hapticsOn ? 'is-selected' : ''}" id="pl-m-haptics-toggle">
                    <div class="pl-m-sheet-opt-text">
                        <div class="pl-m-sheet-opt-title">Subtle Haptics</div>
                        <div class="pl-m-sheet-opt-desc">Light vibration on supported Android devices</div>
                    </div>
                    <span class="pl-m-sheet-opt-check">${hapticsOn ? ICONS.check : ''}</span>
                </button>
            </div>
        `,
        onMount: (sheet) => {
            sheet.bodyEl.querySelectorAll('[data-density-pick]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const val = btn.getAttribute('data-density-pick');
                    MobileThemeEngine.setDensity(val);
                    sheet.bodyEl.querySelectorAll('[data-density-pick]').forEach((b) => {
                        const sel = b.getAttribute('data-density-pick') === val;
                        b.classList.toggle('is-selected', sel);
                        const ck = b.querySelector('.pl-m-sheet-opt-check');
                        if (ck) ck.innerHTML = sel ? ICONS.check : '';
                    });
                    if (typeof onChanged === 'function') onChanged();
                });
            });
            sheet.bodyEl.querySelectorAll('[data-motion-pick]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const val = btn.getAttribute('data-motion-pick');
                    MobileThemeEngine.setReducedMotionSetting(val);
                    sheet.bodyEl.querySelectorAll('[data-motion-pick]').forEach((b) => {
                        const sel = b.getAttribute('data-motion-pick') === val;
                        b.classList.toggle('is-selected', sel);
                        const ck = b.querySelector('.pl-m-sheet-opt-check');
                        if (ck) ck.innerHTML = sel ? ICONS.check : '';
                    });
                    if (typeof onChanged === 'function') onChanged();
                });
            });
            sheet.bodyEl.querySelector('#pl-m-haptics-toggle')?.addEventListener('click', (e) => {
                const next = !MobileThemeEngine.isHapticsEnabled();
                MobileThemeEngine.setHapticsEnabled(next);
                const btn = e.currentTarget;
                btn.classList.toggle('is-selected', next);
                const ck = btn.querySelector('.pl-m-sheet-opt-check');
                if (ck) ck.innerHTML = next ? ICONS.check : '';
                if (next) MobileFeedbackEngine.haptic('light');
            });
        }
    });
}

function openWorkspaceInfoSheet(workspaceId) {
    const ws = window.__activeWorkspace || {};
    const user = authService.getCurrentUser() || {};
    const rows = [
        { k: 'Workspace Name', v: ws.name || ws.businessName || 'My Workspace' },
        { k: 'Workspace ID', v: workspaceId || ws.id || '—' },
        { k: 'Role', v: ws.role || (ws.id === user.uid ? 'Creator Admin' : 'Member') },
        { k: 'Country', v: ws.country || 'Not configured' },
        { k: 'Currency', v: ws.currency || localStorage.getItem('pricelister_currency') || 'Default' },
        { k: 'Sync Mode', v: navigator.onLine ? 'Online' : 'Offline' }
    ];

    MobileBottomSheetEngine.open({
        title: 'Workspace Information',
        subtitle: 'Active tenant metadata and status',
        bodyHtml: `
            <div class="pl-m-info-card">
                ${rows.map((r) => `
                    <div class="pl-m-info-row">
                        <span class="pl-m-info-k">${escapeHtml(r.k)}</span>
                        <span class="pl-m-info-v">${escapeHtml(r.v)}</span>
                    </div>
                `).join('')}
            </div>
        `,
        footerHtml: `
            <button type="button" class="pl-m-card-btn" id="pl-m-copy-ws-id">Copy Workspace ID</button>
        `,
        onMount: (sheet) => {
            sheet.el.querySelector('#pl-m-copy-ws-id')?.addEventListener('click', async () => {
                const idVal = String(workspaceId || ws.id || '');
                try {
                    await navigator.clipboard.writeText(idVal);
                    MobileFeedbackEngine.toast('Workspace ID copied', 'success');
                } catch {
                    MobileFeedbackEngine.toast(idVal || 'No ID available', 'info');
                }
            });
        }
    });
}

function openImportExportSheet(workspaceId) {
    MobileBottomSheetEngine.open({
        title: 'Import & Export',
        subtitle: 'Move catalogs, invoices, and backups safely',
        bodyHtml: `
            <div class="pl-m-sheet-list">
                <button type="button" class="pl-m-sheet-opt" data-ie-action="import">
                    <div class="pl-m-sheet-opt-text">
                        <div class="pl-m-sheet-opt-title">Import Excel / CSV Products</div>
                        <div class="pl-m-sheet-opt-desc">Batch upload products with validation preview</div>
                    </div>
                    <span class="pl-m-sheet-opt-check">${ICONS.chevron}</span>
                </button>
                <button type="button" class="pl-m-sheet-opt" data-ie-action="export">
                    <div class="pl-m-sheet-opt-text">
                        <div class="pl-m-sheet-opt-title">Export Workspace Data</div>
                        <div class="pl-m-sheet-opt-desc">Download PDF, Excel, or full JSON backup</div>
                    </div>
                    <span class="pl-m-sheet-opt-check">${ICONS.chevron}</span>
                </button>
                <button type="button" class="pl-m-sheet-opt" data-ie-action="backup">
                    <div class="pl-m-sheet-opt-text">
                        <div class="pl-m-sheet-opt-title">Open Data & Backup Settings</div>
                        <div class="pl-m-sheet-opt-desc">Manage automated backups and restore points</div>
                    </div>
                    <span class="pl-m-sheet-opt-check">${ICONS.chevron}</span>
                </button>
            </div>
        `,
        onMount: (sheet) => {
            sheet.bodyEl.querySelectorAll('[data-ie-action]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const action = btn.getAttribute('data-ie-action');
                    sheet.selectAndNavigate(action, async () => {
                        if (action === 'backup') {
                            navigateToSettingsTab('tab-data');
                            return;
                        }
                        try {
                            const mod = await import('../modules/importExportModal.js');
                            if (action === 'import' && typeof mod.openExcelImportModal === 'function') {
                                mod.openExcelImportModal(workspaceId);
                            } else if (action === 'export' && typeof mod.openExportModal === 'function') {
                                mod.openExportModal(workspaceId);
                            }
                        } catch (err) {
                            MobileFeedbackEngine.toast(`Unable to open ${action}: ${err?.message || 'Error'}`, 'error');
                        }
                    });
                });
            });
        }
    });
}

function openNotificationsQuickSheet() {
    MobileBottomSheetEngine.open({
        title: 'Notifications',
        subtitle: 'Choose where to manage alerts and rules',
        bodyHtml: `
            <div class="pl-m-sheet-list">
                <button type="button" class="pl-m-sheet-opt" data-n-route="/notifications-center">
                    <div class="pl-m-sheet-opt-text">
                        <div class="pl-m-sheet-opt-title">Notifications Center</div>
                        <div class="pl-m-sheet-opt-desc">Recent workspace alerts and broadcasts</div>
                    </div>
                    <span class="pl-m-sheet-opt-check">${ICONS.chevron}</span>
                </button>
                <button type="button" class="pl-m-sheet-opt" data-n-route="/notification-settings">
                    <div class="pl-m-sheet-opt-text">
                        <div class="pl-m-sheet-opt-title">Notification Settings</div>
                        <div class="pl-m-sheet-opt-desc">Channels, triggers, and quiet preferences</div>
                    </div>
                    <span class="pl-m-sheet-opt-check">${ICONS.chevron}</span>
                </button>
                <button type="button" class="pl-m-sheet-opt" data-n-route="/mailbox">
                    <div class="pl-m-sheet-opt-text">
                        <div class="pl-m-sheet-opt-title">Mailbox</div>
                        <div class="pl-m-sheet-opt-desc">Messages and account announcements</div>
                    </div>
                    <span class="pl-m-sheet-opt-check">${ICONS.chevron}</span>
                </button>
            </div>
        `,
        onMount: (sheet) => {
            sheet.bodyEl.querySelectorAll('[data-n-route]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const route = btn.getAttribute('data-n-route');
                    sheet.selectAndNavigate(route);
                });
            });
        }
    });
}

function openHelpSheet() {
    MobileBottomSheetEngine.open({
        title: 'Help & Support',
        subtitle: 'Quick guidance for PriceLister Mobile',
        bodyHtml: `
            <div class="pl-m-info-card">
                <div class="pl-m-info-row">
                    <span class="pl-m-info-k">Navigation</span>
                    <span class="pl-m-info-v">Use bottom tabs or swipe back</span>
                </div>
                <div class="pl-m-info-row">
                    <span class="pl-m-info-k">Chart Details</span>
                    <span class="pl-m-info-v">Tap any bar or KPI card</span>
                </div>
                <div class="pl-m-info-row">
                    <span class="pl-m-info-k">Dismiss Sheets</span>
                    <span class="pl-m-info-v">Swipe down, tap outside, or Back</span>
                </div>
                <div class="pl-m-info-row">
                    <span class="pl-m-info-k">Theme</span>
                    <span class="pl-m-info-v">More ; Theme & Appearance</span>
                </div>
            </div>
        `,
        footerHtml: `<button type="button" class="pl-m-card-btn" id="pl-m-help-settings">Open User Preference</button>`,
        onMount: (sheet) => {
            sheet.el.querySelector('#pl-m-help-settings')?.addEventListener('click', () => {
                sheet.selectAndNavigate('user-preference', () => {
                    if (typeof window.openCriticalBoard === 'function') window.openCriticalBoard('preferences');
                });
            });
        }
    });
}

function openAboutSheet() {
    const mode = MobileThemeEngine.getEffectiveMode();
    MobileBottomSheetEngine.open({
        title: 'About PriceLister',
        subtitle: 'Enterprise Catalog, Pricing & Invoicing Console',
        bodyHtml: `
            <div class="pl-m-info-card">
                <div class="pl-m-info-row"><span class="pl-m-info-k">UI Engine</span><span class="pl-m-info-v">Mobile UX Engine v2</span></div>
                <div class="pl-m-info-row"><span class="pl-m-info-k">Active Theme</span><span class="pl-m-info-v">${escapeHtml(mode.charAt(0).toUpperCase() + mode.slice(1))}</span></div>
                <div class="pl-m-info-row"><span class="pl-m-info-k">Density</span><span class="pl-m-info-v">${escapeHtml(MobileThemeEngine.getDensity())}</span></div>
                <div class="pl-m-info-row"><span class="pl-m-info-k">Reduced Motion</span><span class="pl-m-info-v">${MobileThemeEngine.isReducedMotionPreferred() ? 'On' : 'Off'}</span></div>
                <div class="pl-m-info-row"><span class="pl-m-info-k">Connection</span><span class="pl-m-info-v">${navigator.onLine ? 'Online' : 'Offline'}</span></div>
            </div>
        `
    });
}

function renderSection(title, items) {
    return `
        <section class="pl-m-more-section" aria-label="${escapeHtml(title)}">
            <h2 class="pl-m-more-sec-title">${escapeHtml(title)}</h2>
            <div class="pl-m-more-card">
                ${items.map((it) => `
                    <button type="button" class="pl-m-row ${it.danger ? 'is-danger' : ''}" data-more-action="${escapeHtml(it.id)}">
                        <span class="pl-m-row-icon">${ICONS[it.icon] || ICONS.folder}</span>
                        <span class="pl-m-row-body">
                            <span class="pl-m-row-title">${escapeHtml(it.title)}</span>
                            ${it.desc ? `<span class="pl-m-row-desc">${escapeHtml(it.desc)}</span>` : ''}
                        </span>
                        <span class="pl-m-row-meta">
                            ${it.value ? `<span class="pl-m-row-val">${escapeHtml(it.value)}</span>` : ''}
                            ${it.danger ? '' : ICONS.chevron}
                        </span>
                    </button>
                `).join('')}
            </div>
        </section>
    `;
}

export async function renderMoreScreen(container, workspaceId) {
    const user = authService.getCurrentUser() || {};
    const ws = window.__activeWorkspace || {};
    const name = (user.displayName || user.email || 'Account').trim();
    const email = user.email || 'demo@pricelister.app';
    const photo = sanitizeAssetUrl(user.photoURL || user.photoUrl || '');
    const initial = escapeHtml((name.charAt(0) || 'U').toUpperCase());

    let isPlatformAdmin = false;
    try {
        if (user.uid) isPlatformAdmin = await supabaseRepository.checkIsPlatformAdmin();
    } catch { }

    const renderView = () => {
        const themeLabel = MobileThemeEngine.getMode();
        const themeText = themeLabel.charAt(0).toUpperCase() + themeLabel.slice(1);
        const densityText = MobileThemeEngine.getDensity();
        const langText = MobileThemeEngine.getLanguageLabel();

        const workspaceItems = [
            { id: 'ws-settings', icon: 'settings', title: 'Workspace settings', desc: 'Brand, currency, receipts, and defaults', route: '/settings' },
            { id: 'ws-members', icon: 'users', title: 'Members and permissions', desc: 'Hub, staff access, and activity log', route: '/workspace' },
            { id: 'ws-activity', icon: 'activity', title: 'Members activity', desc: 'Team contributions and recent changes', route: '/members' },
            { id: 'ws-storefront', icon: 'store', title: 'Storefront panel', desc: 'Public catalog setup and live status', route: '/customer-panel' },
            { id: 'ws-info', icon: 'info', title: 'Workspace information', desc: ws.name || ws.businessName || 'Tenant ID, role, and sync status' }
        ];

        const managementItems = [
            { id: 'mg-critical', icon: 'sliders', title: 'User Preference', desc: 'Language, display, fonts, and layout' },
            { id: 'mg-analytics', icon: 'chart', title: 'Reports and analytics', desc: 'Deep performance and revenue reports', route: '/analytics' },
            { id: 'mg-schema', icon: 'schema', title: 'Schema analyzer', desc: 'Relational demand and link explorer', route: '/schema-analyzer' },
            { id: 'mg-data', icon: 'database', title: 'Data management', desc: 'Backup, restore, and storage tools' },
            { id: 'mg-ie', icon: 'transfer', title: 'Import and export', desc: 'Excel, CSV, PDF, and JSON backup' },
            { id: 'mg-categories', icon: 'folder', title: 'Categories', desc: 'Organize product taxonomy', route: '/categories' },
            { id: 'mg-inserter', icon: 'grid', title: 'Market inserter', desc: 'Fast spreadsheet-style entry grid', route: '/market-inserter' },
            { id: 'mg-b2b', icon: 'briefcase', title: 'Business invoices', desc: 'B2B billing and corporate invoices', route: '/invoices/business' },
            { id: 'mg-orders', icon: 'bag', title: 'Storefront orders', desc: 'Incoming customer orders', route: '/orders' },
            { id: 'mg-shipping', icon: 'truck', title: 'Shipping and export', desc: 'Dispatches, packing slips, customs', route: '/shipping-export' },
            { id: 'mg-suppliers', icon: 'briefcase', title: 'Suppliers and market', desc: 'Vendors, pricing, and benchmarks', route: '/suppliers' },
            { id: 'mg-regions', icon: 'globe', title: 'Country and region', desc: 'Territory taxonomy and geo stats', route: '/country-region' },
            { id: 'mg-barcode', icon: 'barcode', title: 'Barcode generator', desc: 'Barcodes and QR label builder', route: '/barcode-generator' },
            { id: 'mg-finance', icon: 'wallet', title: 'Finance tracker', desc: 'Ledger, EMI, and collections', route: '/finance-tracker' },
            { id: 'mg-profit', icon: 'calc', title: 'Profit calculator', desc: 'Margin and target pricing engine', route: '/profit-calculator' }
        ];

        const prefItems = [
            { id: 'pr-theme', icon: 'palette', title: 'Theme and appearance', desc: 'Light, dark, or match device', value: themeText },
            { id: 'pr-notif', icon: 'bell', title: 'Notifications', desc: 'Alerts center, channels, and mailbox' },
            { id: 'pr-rules', icon: 'bolt', title: 'Automation rules', desc: 'Triggers, reports, and task monitor', route: '/automation-rules' },
            { id: 'pr-lang', icon: 'globe', title: 'Language', desc: 'Regional display preference', value: langText },
            { id: 'pr-display', icon: 'layout', title: 'Display preferences', desc: 'Density, reduced motion, haptics', value: densityText.charAt(0).toUpperCase() + densityText.slice(1) }
        ];

        const accountItems = [
            { id: 'ac-profile', icon: 'user', title: 'Profile', desc: 'Personal details and account info', route: '/profile' },
            { id: 'ac-mailbox', icon: 'mail', title: 'Mailbox', desc: 'Workspace messages and notices', route: '/mailbox' },
            { id: 'ac-security', icon: 'shield', title: 'Security and privacy', desc: 'Access protection and session safety' },
            { id: 'ac-sub', icon: 'card', title: 'Subscription and billing', desc: 'Usage, limits, and active plan', route: '/subscription' },
            ...(isPlatformAdmin ? [{ id: 'ac-admin', icon: 'shield', title: 'Plan control', desc: 'Platform administration', route: '/platform-admin' }] : []),
            { id: 'ac-help', icon: 'help', title: 'Help and support', desc: 'Gestures, tips, and diagnostics' },
            { id: 'ac-about', icon: 'info', title: 'About PriceLister', desc: 'Version and system status' },
            { id: 'ac-logout', icon: 'logout', title: 'Sign out', desc: 'Log out from this device', danger: true }
        ];

        const allItems = [...workspaceItems, ...managementItems, ...prefItems, ...accountItems];

        container.innerHTML = `
            <div class="pl-m-more-page">
                <header class="pl-m-more-header">
                    <button type="button" class="pl-m-more-profile" data-more-action="ac-profile">
                        <span class="pl-m-more-avatar">
                            ${photo ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(name)}">` : initial}
                        </span>
                        <span class="pl-m-more-profile-text">
                            <span class="pl-m-more-profile-name">${escapeHtml(name)}</span>
                            <span class="pl-m-more-profile-email">${escapeHtml(email)}</span>
                        </span>
                        <span class="pl-m-more-profile-chevron">${ICONS.chevron}</span>
                    </button>
                </header>

                ${renderSection('WORKSPACE', workspaceItems)}
                ${renderSection('MANAGEMENT', managementItems)}
                ${renderSection('PREFERENCES', prefItems)}
                ${renderSection('ACCOUNT', accountItems)}

                <footer class="pl-m-more-footer">
                    PriceLister Mobile UX Engine &bull; ${escapeHtml(themeText)} mode
                </footer>
            </div>
        `;

        const actionMap = Object.fromEntries(allItems.map((it) => [it.id, it]));

        container.querySelectorAll('[data-more-action]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-more-action');
                const item = actionMap[id];
                if (!item) return;

                MobileFeedbackEngine.haptic('light');

                if (item.route) {
                    MobileNavigationEngine.navigate(item.route);
                    return;
                }

                switch (id) {
                    case 'ws-info':
                        openWorkspaceInfoSheet(workspaceId);
                        break;
                    case 'mg-critical':
                        if (typeof window.openCriticalBoard === 'function') {
                            window.openCriticalBoard('preferences');
                        }
                        break;
                    case 'mg-data':
                        navigateToSettingsTab('tab-data');
                        break;
                    case 'mg-ie':
                        openImportExportSheet(workspaceId);
                        break;
                    case 'pr-theme':
                        openThemeBottomSheet(() => renderView());
                        break;
                    case 'pr-notif':
                        openNotificationsQuickSheet();
                        break;
                    case 'pr-lang':
                        openLanguageBottomSheet(() => renderView());
                        break;
                    case 'pr-display':
                        openDisplayPrefsBottomSheet(() => renderView());
                        break;
                    case 'ac-security':
                        navigateToSettingsTab('tab-security');
                        break;
                    case 'ac-help':
                        openHelpSheet();
                        break;
                    case 'ac-about':
                        openAboutSheet();
                        break;
                    case 'ac-logout': {
                        const confirmed = await showAlert.confirm(
                            'Are you sure you want to sign out of PriceLister on this device?',
                            'Log Out'
                        );
                        if (confirmed) {
                            try {
                                await authService.signOut();
                            } finally {
                                window.location.replace('/index.html');
                            }
                        }
                        break;
                    }
                    default:
                        break;
                }
            });
        });
    };

    renderView();
}
