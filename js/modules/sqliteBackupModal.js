/**
 * PriceLister — SQLite Backup Import Modal (Android DownloadUtils.kt Parity)
 * Supports:
 * - Product Only Backup
 * - Custom Backup (selectable tables)
 * - All Data Backup
 * With strict malware/header verification, duplicate protection, and safe batch import.
 */

import { inspectSqliteBackupFile, extractBackupBundle } from '../utils/sqliteBackupImporter.js';
import { getProductService } from '../services/productService.js';
import { getCategoryService } from '../services/categoryService.js';
import { getPeopleService } from '../services/peopleService.js';
import { getInvoiceService } from '../services/invoiceService.js';
import { authService } from '../../firebase/auth.js';
import { showAlert } from '../alert-handler.js';
import { escapeHtml } from '../utils/security.js';

const TABLE_LABELS = {
    Categories: 'Categories',
    Products: 'Products (with Variations and Alternatives)',
    BusinessProfiles: 'Business Profiles',
    ClientProfiles: 'Customers and Clients',
    Invoices: 'Invoices'
};

export function openSqliteBackupImportModal(workspaceId) {
    const existing = document.getElementById('pl-sqlite-backup-overlay');
    if (existing) existing.remove();

    let loadedBytes = null;
    let currentReport = null;
    let activeMode = 'all_data'; // 'product_only' | 'custom' | 'all_data'
    let dupStrategy = 'skip'; // 'skip' | 'remake_id'
    let isImporting = false;

    const handleBeforeUnload = (e) => {
        if (!isImporting) return;
        e.preventDefault();
        e.returnValue = 'A backup import is currently in progress. Closing this tab may leave your data incomplete.';
        return e.returnValue;
    };

    const overlay = document.createElement('div');
    overlay.id = 'pl-sqlite-backup-overlay';
    overlay.style.cssText = [
        'position:fixed',
        'inset:0',
        'z-index:100040',
        'background:rgba(15,23,42,0.42)',
        'backdrop-filter:blur(8px)',
        '-webkit-backdrop-filter:blur(8px)',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'padding:1.25rem'
    ].join(';');

    overlay.innerHTML = `
        <style>
            #pl-sqlite-dialog {
                width: min(640px, 96vw);
                max-height: 92dvh;
                overflow-y: auto;
                background: #ffffff;
                border: 1px solid #e4e6e9;
                border-radius: 18px;
                box-shadow: 0 24px 64px rgba(15, 23, 42, 0.22);
                color: #09090b;
                display: flex;
                flex-direction: column;
            }
            .pl-bk-hdr {
                padding: 1.15rem 1.35rem;
                border-bottom: 1px solid #e4e6e9;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 1rem;
            }
            .pl-bk-close {
                width: 34px;
                height: 34px;
                border-radius: 10px;
                border: 1px solid #e4e6e9;
                background: #F4F5F6;
                color: #09090b;
                font-size: 1.15rem;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
            }
            .pl-bk-body {
                padding: 1.25rem 1.35rem;
                display: flex;
                flex-direction: column;
                gap: 1rem;
            }
            .pl-bk-drop {
                border: 1.5px dashed #cbd5e1;
                background: #F4F5F6;
                border-radius: 14px;
                padding: 1.65rem 1.25rem;
                text-align: center;
                cursor: pointer;
                transition: border-color 0.16s ease, background-color 0.16s ease;
            }
            .pl-bk-drop:hover {
                border-color: #64748b;
                background: #eef0f3;
            }
            .pl-bk-modes {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 0.55rem;
            }
            @media (max-width: 560px) {
                .pl-bk-modes { grid-template-columns: 1fr; }
            }
            .pl-bk-mode-btn {
                padding: 0.7rem 0.75rem;
                border-radius: 11px;
                border: 1px solid #e4e6e9;
                background: #ffffff;
                text-align: left;
                cursor: pointer;
                color: #09090b;
            }
            .pl-bk-mode-btn.active {
                background: #F4F5F6;
                border-color: #64748b;
            }
            .pl-bk-panel {
                background: #F4F5F6;
                border: 1px solid #e4e6e9;
                border-radius: 12px;
                padding: 0.9rem 1rem;
                font-size: 0.82rem;
            }
            .pl-bk-ftr {
                padding: 0.95rem 1.35rem 1.15rem;
                border-top: 1px solid #e4e6e9;
                display: flex;
                justify-content: flex-end;
                gap: 0.6rem;
            }
            .pl-bk-btn {
                height: 38px;
                padding: 0 1.05rem;
                border-radius: 10px;
                border: 1px solid #cbd5e1;
                background: #F4F5F6;
                color: #09090b;
                font-size: 0.84rem;
                font-weight: 700;
                cursor: pointer;
            }
            .pl-bk-btn:disabled {
                opacity: 0.5;
                cursor: not-allowed;
            }
            @keyframes plBkShimmer {
                0% { background-position: 0% 50%; }
                100% { background-position: 200% 50%; }
            }
            @keyframes plBkSpin {
                to { transform: rotate(360deg); }
            }
            @keyframes plBkFloat {
                0%, 100% { transform: translateY(2px); }
                50% { transform: translateY(-3px); }
            }
            @keyframes plBkPulse {
                0%, 100% { opacity: 0.9; transform: scale(1); }
                50% { opacity: 0.45; transform: scale(1.06); }
            }
            .pl-bk-progress-wrap {
                display: flex;
                flex-direction: column;
                gap: 1rem;
                padding: 0.25rem 0;
            }
            .pl-bk-hero {
                display: flex;
                align-items: center;
                gap: 1.15rem;
                padding: 1rem 1.1rem;
                border-radius: 14px;
                background: linear-gradient(135deg, #F8FAFC 0%, #EFF6FF 100%);
                border: 1px solid #DBEAFE;
            }
            .pl-bk-ring-box {
                position: relative;
                width: 74px;
                height: 74px;
                flex-shrink: 0;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            .pl-bk-ring-icon {
                position: absolute;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                line-height: 1.05;
            }
            .pl-bk-upload-arrow {
                animation: plBkFloat 1.5s ease-in-out infinite;
                color: #2563EB;
            }
            .pl-bk-bar-track {
                width: 100%;
                height: 10px;
                border-radius: 999px;
                background: #E2E8F0;
                overflow: hidden;
                position: relative;
            }
            .pl-bk-bar-fill {
                height: 100%;
                width: 0%;
                border-radius: 999px;
                background: linear-gradient(90deg, #1D4ED8 0%, #3B82F6 50%, #0EA5E9 100%);
                background-size: 200% 100%;
                animation: plBkShimmer 1.8s linear infinite;
                transition: width 260ms ease;
            }
            .pl-bk-stats {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 0.6rem;
            }
            @media (max-width: 480px) {
                .pl-bk-hero { flex-direction: column; text-align: center; }
                .pl-bk-stats { grid-template-columns: 1fr; }
            }
            .pl-bk-stat-tile {
                background: #F8FAFC;
                border: 1px dashed #CBD5E1;
                border-radius: 10px;
                padding: 0.6rem 0.75rem;
                text-align: center;
            }
            .pl-bk-stat-lbl {
                font-size: 0.67rem;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.04em;
                color: #64748B;
            }
            .pl-bk-stat-val {
                font-size: 0.96rem;
                font-weight: 800;
                color: #111827;
                margin-top: 2px;
                font-variant-numeric: tabular-nums;
            }
            .pl-bk-stage-list {
                display: flex;
                flex-direction: column;
                gap: 0.45rem;
            }
            .pl-bk-stage-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.65rem;
                padding: 0.6rem 0.8rem;
                border-radius: 10px;
                border: 1px solid #E5E7EB;
                background: #FFFFFF;
                font-size: 0.82rem;
                transition: border-color 180ms ease, background-color 180ms ease;
            }
            .pl-bk-stage-row.active {
                border-color: #93C5FD;
                background: #EFF6FF;
            }
            .pl-bk-stage-row.done {
                border-color: #A7F3D0;
                background: #ECFDF5;
            }
            .pl-bk-spinner {
                width: 15px;
                height: 15px;
                border-radius: 50%;
                border: 2px solid #BFDBFE;
                border-top-color: #2563EB;
                animation: plBkSpin 0.8s linear infinite;
                flex-shrink: 0;
            }
            .pl-bk-warning {
                display: flex;
                align-items: flex-start;
                gap: 0.6rem;
                padding: 0.72rem 0.9rem;
                border-radius: 10px;
                background: #FFFBEB;
                border: 1px solid #FDE68A;
                color: #92400E;
                font-size: 0.77rem;
                line-height: 1.45;
            }
            @media (prefers-reduced-motion: reduce) {
                .pl-bk-upload-arrow,
                .pl-bk-bar-fill,
                .pl-bk-spinner { animation: none; }
            }
        </style>
        <div id="pl-sqlite-dialog" role="dialog" aria-modal="true" aria-label="Import SQLite Backup">
            <div class="pl-bk-hdr">
                <div>
                    <h3 style="margin:0; font-size:1.05rem; font-weight:800;">Import Android SQLite Backup</h3>
                    <p style="margin:2px 0 0; font-size:0.78rem; color:#64748b;">Restore verified PriceLister backup files (.db, .sqlite, .backup)</p>
                </div>
                <button type="button" class="pl-bk-close" id="pl-bk-close" aria-label="Close">&times;</button>
            </div>

            <div class="pl-bk-body">
                <div class="pl-bk-drop" id="pl-bk-drop">
                    <input type="file" id="pl-bk-file" accept=".db,.sqlite,.sqlite3,.backup" style="display:none;">
                    <div style="font-weight:800; font-size:0.94rem; margin-bottom:0.25rem;">Choose or Drop SQLite Backup File</div>
                    <div style="font-size:0.78rem; color:#64748b;">Protected with header verification, malware screening, structure validation, and duplicate prevention (max 50 MB).</div>
                </div>

                <div id="pl-bk-status" style="display:none;"></div>

                <div id="pl-bk-options" style="display:none; flex-direction:column; gap:0.85rem;">
                    <div>
                        <div style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:#64748b; margin-bottom:0.45rem;">Backup Scope</div>
                        <div class="pl-bk-modes">
                            <button type="button" class="pl-bk-mode-btn" data-mode="product_only">
                                <div style="font-size:0.82rem; font-weight:800;">Product Only</div>
                                <div style="font-size:0.7rem; color:#64748b;">Categories and Products</div>
                            </button>
                            <button type="button" class="pl-bk-mode-btn" data-mode="custom">
                                <div style="font-size:0.82rem; font-weight:800;">Custom Backup</div>
                                <div style="font-size:0.7rem; color:#64748b;">Select exact tables</div>
                            </button>
                            <button type="button" class="pl-bk-mode-btn active" data-mode="all_data">
                                <div style="font-size:0.82rem; font-weight:800;">All Data Backup</div>
                                <div style="font-size:0.7rem; color:#64748b;">Full verified restore</div>
                            </button>
                        </div>
                    </div>

                    <div id="pl-bk-tables-panel" class="pl-bk-panel" style="display:none;">
                        <div style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:#475569; margin-bottom:0.5rem;">Select Tables to Restore</div>
                        <div id="pl-bk-table-checks" style="display:flex; flex-direction:column; gap:0.4rem;"></div>
                    </div>

                    <div class="pl-bk-panel">
                        <div style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:#475569; margin-bottom:0.45rem;">Duplicate and Double Data Protection</div>
                        <div style="display:flex; gap:0.9rem; flex-wrap:wrap;">
                            <label style="display:inline-flex; align-items:center; gap:0.4rem; cursor:pointer; font-weight:600;">
                                <input type="radio" name="pl-bk-dup" value="skip" checked>
                                <span>Skip duplicates (Recommended)</span>
                            </label>
                            <label style="display:inline-flex; align-items:center; gap:0.4rem; cursor:pointer; font-weight:600;">
                                <input type="radio" name="pl-bk-dup" value="remake_id">
                                <span>Remake new IDs</span>
                            </label>
                        </div>
                    </div>
                </div>

                <!-- Animated Progressive Import View -->
                <div id="pl-bk-progress-view" class="pl-bk-progress-wrap" style="display:none;"></div>
            </div>

            <div class="pl-bk-ftr">
                <button type="button" class="pl-bk-btn" id="pl-bk-cancel" style="background:#ffffff;">Cancel</button>
                <button type="button" class="pl-bk-btn" id="pl-bk-run" disabled>Verify and Import</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    const dropEl = overlay.querySelector('#pl-bk-drop');
    const fileInput = overlay.querySelector('#pl-bk-file');
    const statusEl = overlay.querySelector('#pl-bk-status');
    const optionsEl = overlay.querySelector('#pl-bk-options');
    const progressViewEl = overlay.querySelector('#pl-bk-progress-view');
    const tablesPanel = overlay.querySelector('#pl-bk-tables-panel');
    const tableChecksEl = overlay.querySelector('#pl-bk-table-checks');
    const closeBtn = overlay.querySelector('#pl-bk-close');
    const cancelBtn = overlay.querySelector('#pl-bk-cancel');
    const runBtn = overlay.querySelector('#pl-bk-run');

    const close = (force = false) => {
        if (isImporting && !force) return;
        window.removeEventListener('beforeunload', handleBeforeUnload);
        overlay.remove();
    };
    closeBtn?.addEventListener('click', () => close(false));
    cancelBtn?.addEventListener('click', () => close(false));
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay && !isImporting) close(false);
    });

    const syncModeUi = () => {
        overlay.querySelectorAll('.pl-bk-mode-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.getAttribute('data-mode') === activeMode);
        });
        if (tablesPanel) {
            tablesPanel.style.display = activeMode === 'custom' ? 'block' : 'none';
        }
    };

    overlay.querySelectorAll('.pl-bk-mode-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            activeMode = btn.getAttribute('data-mode') || 'all_data';
            syncModeUi();
        });
    });

    overlay.querySelectorAll('input[name="pl-bk-dup"]').forEach((r) => {
        r.addEventListener('change', (e) => {
            dupStrategy = e.target.value === 'remake_id' ? 'remake_id' : 'skip';
        });
    });

    const renderSecurityReport = (report, fileName) => {
        if (!statusEl) return;
        statusEl.style.display = 'block';
        if (!report.valid) {
            statusEl.innerHTML = `
                <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:12px; padding:0.9rem 1rem; color:#991b1b; font-size:0.84rem;">
                    <div style="font-weight:800; margin-bottom:0.25rem;">Security Check Failed</div>
                    <div>${escapeHtml(report.reason)}</div>
                </div>
            `;
            if (optionsEl) optionsEl.style.display = 'none';
            if (runBtn) runBtn.disabled = true;
            return;
        }

        const sizeMb = (report.fileSizeBytes / (1024 * 1024)).toFixed(2);
        const rowsHtml = report.tablesFound.map((t) => `
            <span style="font-size:0.74rem; font-weight:700; padding:3px 9px; border-radius:999px; background:#ffffff; border:1px solid #d4d6d9; color:#09090b;">
                ${escapeHtml(t)}: ${report.counts[t]}
            </span>
        `).join('');

        statusEl.innerHTML = `
            <div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:12px; padding:0.9rem 1rem; color:#065f46; font-size:0.82rem;">
                <div style="font-weight:800; margin-bottom:0.25rem;">Verified Backup: ${escapeHtml(fileName)} (${sizeMb} MB)</div>
                <div style="display:flex; gap:0.4rem; flex-wrap:wrap; margin-top:0.45rem;">${rowsHtml}</div>
                ${report.threatsBlocked.length > 0 ? `<div style="margin-top:0.45rem; color:#92400e; font-size:0.76rem;">Blocked ${report.threatsBlocked.length} unexpected schema item(s).</div>` : ''}
            </div>
        `;

        if (tableChecksEl) {
            tableChecksEl.innerHTML = report.tablesFound.map((t) => `
                <label style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; cursor:pointer; font-weight:600;">
                    <span style="display:inline-flex; align-items:center; gap:0.45rem;">
                        <input type="checkbox" class="pl-bk-tbl-chk" value="${t}" checked>
                        <span>${escapeHtml(TABLE_LABELS[t] || t)}</span>
                    </span>
                    <span style="color:#64748b; font-size:0.76rem;">${report.counts[t]} row(s)</span>
                </label>
            `).join('');
        }

        if (optionsEl) optionsEl.style.display = 'flex';
        if (runBtn) runBtn.disabled = false;
        syncModeUi();
    };

    const inspectFile = async (file) => {
        if (!file) return;
        if (statusEl) {
            statusEl.style.display = 'block';
            statusEl.innerHTML = `<div class="pl-bk-panel">Scanning file structure and security signature...</div>`;
        }
        if (runBtn) runBtn.disabled = true;

        try {
            const { report, bytes } = await inspectSqliteBackupFile(file);
            loadedBytes = bytes;
            currentReport = report;
            renderSecurityReport(report, file.name);
        } catch (err) {
            loadedBytes = null;
            currentReport = null;
            renderSecurityReport({ valid: false, reason: err?.message || 'Could not inspect this file.', tablesFound: [], counts: {}, threatsBlocked: [], fileSizeBytes: file.size || 0 }, file.name);
        }
    };

    dropEl?.addEventListener('click', () => fileInput?.click());
    dropEl?.addEventListener('dragover', (e) => { e.preventDefault(); });
    dropEl?.addEventListener('drop', (e) => {
        e.preventDefault();
        const file = e.dataTransfer?.files?.[0];
        if (file) inspectFile(file);
    });
    fileInput?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (file) inspectFile(file);
        fileInput.value = '';
    });

    runBtn?.addEventListener('click', async () => {
        if (runBtn.dataset.done === 'true' || isImporting) return;
        if (!loadedBytes || !currentReport?.valid) return;

        const selection = {
            Categories: false,
            Products: false,
            BusinessProfiles: false,
            ClientProfiles: false,
            Invoices: false
        };

        if (activeMode === 'product_only') {
            selection.Categories = true;
            selection.Products = true;
        } else if (activeMode === 'all_data') {
            currentReport.tablesFound.forEach((t) => { selection[t] = true; });
        } else {
            overlay.querySelectorAll('.pl-bk-tbl-chk:checked').forEach((chk) => {
                selection[chk.value] = true;
            });
        }

        if (!Object.values(selection).some(Boolean)) {
            showAlert.warning('Select at least one table to restore.');
            return;
        }

        isImporting = true;
        window.addEventListener('beforeunload', handleBeforeUnload);
        if (closeBtn) closeBtn.disabled = true;
        if (cancelBtn) cancelBtn.disabled = true;
        if (dropEl) dropEl.style.display = 'none';
        if (statusEl) statusEl.style.display = 'none';
        if (optionsEl) optionsEl.style.display = 'none';
        runBtn.disabled = true;
        runBtn.textContent = 'Preparing...';

        const formatDuration = (sec) => {
            const s = Math.max(0, Math.round(sec || 0));
            const m = Math.floor(s / 60);
            const r = s % 60;
            return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
        };

        const RING_CIRCUMFERENCE = 2 * Math.PI * 30;
        const startTimeMs = Date.now();
        let elapsedTimer = null;

        const stageState = {
            Categories: { label: 'Categories', selected: selection.Categories, status: selection.Categories ? 'pending' : 'skip', done: 0, total: 0, failed: 0 },
            Products: { label: 'Products', selected: selection.Products, status: selection.Products ? 'pending' : 'skip', done: 0, total: 0, failed: 0 },
            BusinessProfiles: { label: 'Business Profiles', selected: selection.BusinessProfiles, status: selection.BusinessProfiles ? 'pending' : 'skip', done: 0, total: 0, failed: 0 },
            ClientProfiles: { label: 'Customers & Clients', selected: selection.ClientProfiles, status: selection.ClientProfiles ? 'pending' : 'skip', done: 0, total: 0, failed: 0 },
            Invoices: { label: 'Invoices', selected: selection.Invoices, status: selection.Invoices ? 'pending' : 'skip', done: 0, total: 0, failed: 0 }
        };

        const renderProgressSkeleton = () => {
            if (!progressViewEl) return;
            progressViewEl.style.display = 'flex';
            const rowsHtml = Object.entries(stageState)
                .filter(([, st]) => st.selected)
                .map(([key, st]) => `
                    <div class="pl-bk-stage-row" id="pl-bk-stage-${key}">
                        <span style="display:inline-flex; align-items:center; gap:0.55rem; font-weight:700; color:#111827;">
                            <span id="pl-bk-stage-icon-${key}" style="width:15px; height:15px; border-radius:50%; border:2px solid #CBD5E1; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;"></span>
                            <span>${escapeHtml(st.label)}</span>
                        </span>
                        <span id="pl-bk-stage-count-${key}" style="font-size:0.76rem; font-weight:700; color:#64748B; font-variant-numeric:tabular-nums;">Queued</span>
                    </div>
                `).join('');

            progressViewEl.innerHTML = `
                <div class="pl-bk-hero">
                    <div class="pl-bk-ring-box">
                        <svg width="74" height="74" viewBox="0 0 74 74" style="transform:rotate(-90deg);">
                            <circle cx="37" cy="37" r="30" fill="none" stroke="#DBEAFE" stroke-width="5.5" />
                            <circle id="pl-bk-ring-progress" cx="37" cy="37" r="30" fill="none" stroke="#2563EB" stroke-width="5.5"
                                stroke-linecap="round"
                                stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}"
                                stroke-dashoffset="${RING_CIRCUMFERENCE.toFixed(2)}"
                                style="transition:stroke-dashoffset 260ms ease;" />
                        </svg>
                        <div class="pl-bk-ring-icon">
                            <svg class="pl-bk-upload-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
                            <span id="pl-bk-pct-text" style="font-size:0.78rem; font-weight:800; color:#1D4ED8; font-variant-numeric:tabular-nums;">0%</span>
                        </div>
                    </div>
                    <div style="flex:1; min-width:0;">
                        <div id="pl-bk-headline" style="font-size:1rem; font-weight:800; color:#111827;">Preparing Backup Bundle...</div>
                        <div id="pl-bk-subline" style="font-size:0.8rem; color:#475569; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">Checking existing workspace records for duplicate protection</div>
                        <div class="pl-bk-bar-track" style="margin-top:0.65rem;">
                            <div id="pl-bk-bar-fill" class="pl-bk-bar-fill"></div>
                        </div>
                    </div>
                </div>

                <div class="pl-bk-stats">
                    <div class="pl-bk-stat-tile">
                        <div class="pl-bk-stat-lbl">Processed</div>
                        <div class="pl-bk-stat-val" id="pl-bk-stat-count">0 / 0</div>
                    </div>
                    <div class="pl-bk-stat-tile">
                        <div class="pl-bk-stat-lbl">Elapsed</div>
                        <div class="pl-bk-stat-val" id="pl-bk-stat-elapsed">00:00</div>
                    </div>
                    <div class="pl-bk-stat-tile">
                        <div class="pl-bk-stat-lbl">Est. Remaining</div>
                        <div class="pl-bk-stat-val" id="pl-bk-stat-eta" style="color:#1D4ED8;">Calculating...</div>
                    </div>
                </div>

                <div class="pl-bk-stage-list">${rowsHtml}</div>

                <div class="pl-bk-warning">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="flex-shrink:0; margin-top:1px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                    <div>
                        <strong style="display:block; margin-bottom:1px;">Do not close or refresh this browser tab</strong>
                        Keep this window open until the restore completes. Closing early may leave your workspace partially synced.
                    </div>
                </div>
            `;
        };

        const updateStageUi = (key) => {
            const st = stageState[key];
            if (!st || !st.selected) return;
            const row = progressViewEl?.querySelector(`#pl-bk-stage-${key}`);
            const icon = progressViewEl?.querySelector(`#pl-bk-stage-icon-${key}`);
            const count = progressViewEl?.querySelector(`#pl-bk-stage-count-${key}`);
            if (!row || !icon || !count) return;
            row.classList.toggle('active', st.status === 'active');
            row.classList.toggle('done', st.status === 'done');
            if (st.status === 'active') {
                icon.style.cssText = '';
                icon.className = 'pl-bk-spinner';
                icon.innerHTML = '';
                count.style.color = '#1D4ED8';
                count.textContent = `${st.done} / ${st.total}${st.failed > 0 ? ` (${st.failed} skipped)` : ''}`;
            } else if (st.status === 'done') {
                icon.className = '';
                icon.style.cssText = 'width:16px; height:16px; border-radius:50%; background:#059669; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; font-size:10px; font-weight:800; flex-shrink:0;';
                icon.innerHTML = '✓';
                count.style.color = '#065F46';
                count.textContent = `${st.done} / ${st.total}${st.failed > 0 ? ` • ${st.failed} failed` : ' Done'}`;
            }
        };

        let processedGlobal = 0;
        let totalGlobal = 0;
        const updateOverallUi = (headline, subline) => {
            const pct = totalGlobal > 0 ? Math.min(100, Math.round((processedGlobal / totalGlobal) * 100)) : 5;
            const ring = progressViewEl?.querySelector('#pl-bk-ring-progress');
            const pctText = progressViewEl?.querySelector('#pl-bk-pct-text');
            const barFill = progressViewEl?.querySelector('#pl-bk-bar-fill');
            const hEl = progressViewEl?.querySelector('#pl-bk-headline');
            const sEl = progressViewEl?.querySelector('#pl-bk-subline');
            const countEl = progressViewEl?.querySelector('#pl-bk-stat-count');
            const etaEl = progressViewEl?.querySelector('#pl-bk-stat-eta');

            if (ring) ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - pct / 100));
            if (pctText) pctText.textContent = `${pct}%`;
            if (barFill) barFill.style.width = `${pct}%`;
            if (hEl && headline) hEl.textContent = headline;
            if (sEl && subline !== undefined) sEl.textContent = subline;
            if (countEl) countEl.textContent = `${processedGlobal} / ${totalGlobal}`;
            if (etaEl && totalGlobal > 0) {
                const elapsedSec = (Date.now() - startTimeMs) / 1000;
                if (processedGlobal >= 2 && processedGlobal < totalGlobal) {
                    const rate = processedGlobal / Math.max(0.5, elapsedSec);
                    const remSec = Math.ceil((totalGlobal - processedGlobal) / rate);
                    etaEl.textContent = `~${formatDuration(remSec)}`;
                } else if (processedGlobal >= totalGlobal) {
                    etaEl.textContent = '00:00';
                } else {
                    const approx = Math.max(3, Math.ceil(totalGlobal * 0.25));
                    etaEl.textContent = `~${formatDuration(approx)}`;
                }
            }
            runBtn.textContent = `Importing ${pct}%`;
        };

        renderProgressSkeleton();
        elapsedTimer = setInterval(() => {
            const elEl = progressViewEl?.querySelector('#pl-bk-stat-elapsed');
            if (elEl) elEl.textContent = formatDuration((Date.now() - startTimeMs) / 1000);
        }, 1000);

        try {
            const catSvc = getCategoryService(workspaceId);
            const prdSvc = getProductService(workspaceId);
            const peopleSvc = getPeopleService(workspaceId);
            const invSvc = getInvoiceService(workspaceId);
            const currentUser = authService.getCurrentUser();
            const creatorId = currentUser?.uid || currentUser?.email || 'system';

            const [existingCats, existingPrds, existingBus, existingCli, existingCustInv, existingBusInv] = await Promise.all([
                (typeof catSvc.getAllCategories === 'function' ? catSvc.getAllCategories() : Promise.resolve([])).catch(() => []),
                (typeof prdSvc.getAllActiveProducts === 'function' ? prdSvc.getAllActiveProducts() : Promise.resolve([])).catch(() => []),
                (typeof peopleSvc.getAllBusinesses === 'function' ? peopleSvc.getAllBusinesses() : Promise.resolve([])).catch(() => []),
                (typeof peopleSvc.getAllClients === 'function' ? peopleSvc.getAllClients() : Promise.resolve([])).catch(() => []),
                (typeof invSvc.getAllInvoices === 'function' ? invSvc.getAllInvoices(false) : Promise.resolve([])).catch(() => []),
                (typeof invSvc.getAllInvoices === 'function' ? invSvc.getAllInvoices(true) : Promise.resolve([])).catch(() => [])
            ]);
            const existingInv = [...existingCustInv, ...existingBusInv];

            updateOverallUi('Reading Backup Records...', 'Extracting tables and checking duplicate IDs');
            const bundle = await extractBackupBundle(loadedBytes, selection, dupStrategy, {
                categories: existingCats,
                products: existingPrds,
                businesses: existingBus,
                clients: existingCli,
                invoices: existingInv
            });

            stageState.Categories.total = bundle.categories.length;
            stageState.Products.total = bundle.products.length;
            stageState.BusinessProfiles.total = bundle.businesses.length;
            stageState.ClientProfiles.total = bundle.clients.length;
            stageState.Invoices.total = bundle.invoices.length;
            totalGlobal =
                bundle.categories.length +
                bundle.products.length +
                bundle.businesses.length +
                bundle.clients.length +
                bundle.invoices.length;

            let importedTotal = 0;
            let failedTotal = 0;

            const runStage = async (key, list, workerFn, getItemName) => {
                if (!stageState[key].selected) return;
                stageState[key].status = 'active';
                updateStageUi(key);
                if (list.length === 0) {
                    stageState[key].status = 'done';
                    updateStageUi(key);
                    return;
                }
                for (let i = 0; i < list.length; i++) {
                    const item = list[i];
                    const itemName = getItemName(item) || `Item ${i + 1}`;
                    updateOverallUi(`Importing ${stageState[key].label}...`, `${i + 1} of ${list.length} • ${itemName}`);
                    try {
                        await workerFn(item);
                        importedTotal++;
                        stageState[key].done++;
                    } catch (e) {
                        failedTotal++;
                        stageState[key].failed++;
                        console.warn(`Backup ${key} skip:`, e?.message || e);
                    }
                    processedGlobal++;
                    updateStageUi(key);
                    updateOverallUi(`Importing ${stageState[key].label}...`, `${i + 1} of ${list.length} • ${itemName}`);
                }
                stageState[key].status = 'done';
                updateStageUi(key);
            };

            await runStage('Categories', bundle.categories, (c) => catSvc.addCategory(c, creatorId), (c) => c?.name || c?.categoryName);
            await runStage('Products', bundle.products, (p) => prdSvc.addProduct(p, creatorId), (p) => p?.name || p?.productName);
            if (typeof peopleSvc.addBusiness === 'function') {
                await runStage('BusinessProfiles', bundle.businesses, (b) => peopleSvc.addBusiness(b, creatorId), (b) => b?.name || b?.businessName);
            }
            if (typeof peopleSvc.addClient === 'function') {
                await runStage('ClientProfiles', bundle.clients, (cl) => peopleSvc.addClient(cl, creatorId), (cl) => cl?.name || cl?.clientName);
            }
            if (typeof invSvc.createInvoice === 'function') {
                await runStage('Invoices', bundle.invoices, (inv) => {
                    const items = Array.isArray(inv.items) ? inv.items : [];
                    return invSvc.createInvoice(inv, items, creatorId, false);
                }, (inv) => inv?.invoiceNumber || inv?.busInvNumber || inv?.customerName || 'Invoice');
            }

            if (elapsedTimer) clearInterval(elapsedTimer);
            isImporting = false;
            window.removeEventListener('beforeunload', handleBeforeUnload);
            const totalElapsed = formatDuration((Date.now() - startTimeMs) / 1000);

            if (progressViewEl) {
                progressViewEl.innerHTML = `
                    <div style="padding:1.15rem; border-radius:14px; background:#ECFDF5; border:1px solid #A7F3D0; text-align:center;">
                        <div style="width:46px; height:46px; border-radius:50%; background:#059669; color:#FFFFFF; display:inline-flex; align-items:center; justify-content:center; font-size:1.35rem; font-weight:800; margin-bottom:0.55rem;">✓</div>
                        <div style="font-size:1.08rem; font-weight:800; color:#065F46;">Backup Restore Complete</div>
                        <div style="font-size:0.82rem; color:#047857; margin-top:0.2rem;">Completed in ${totalElapsed}</div>
                    </div>
                    <div class="pl-bk-stats">
                        <div class="pl-bk-stat-tile">
                            <div class="pl-bk-stat-lbl">Restored</div>
                            <div class="pl-bk-stat-val" style="color:#059669;">${importedTotal}</div>
                        </div>
                        <div class="pl-bk-stat-tile">
                            <div class="pl-bk-stat-lbl">Duplicates Skipped</div>
                            <div class="pl-bk-stat-val">${bundle.duplicatesSkipped}</div>
                        </div>
                        <div class="pl-bk-stat-tile">
                            <div class="pl-bk-stat-lbl">${failedTotal > 0 ? 'Failed' : 'Remade IDs'}</div>
                            <div class="pl-bk-stat-val" style="color:${failedTotal > 0 ? '#DC2626' : '#1D4ED8'};">${failedTotal > 0 ? failedTotal : bundle.idsRemade}</div>
                        </div>
                    </div>
                    ${bundle.blockedBlobs > 0 ? `<div style="font-size:0.78rem; color:#92400E; background:#FFFBEB; border:1px solid #FDE68A; border-radius:9px; padding:0.6rem 0.8rem;">Blocked ${bundle.blockedBlobs} unsafe image blob(s) for security.</div>` : ''}
                `;
            }

            if (closeBtn) closeBtn.disabled = false;
            if (cancelBtn) cancelBtn.style.display = 'none';
            runBtn.disabled = false;
            runBtn.dataset.done = 'true';
            runBtn.textContent = 'Done';
            runBtn.onclick = () => close(true);

            showAlert.success(
                `Restored ${importedTotal} item(s). Skipped ${bundle.duplicatesSkipped} duplicate(s)` +
                (bundle.idsRemade > 0 ? `, remade ${bundle.idsRemade} ID(s)` : '') +
                (failedTotal > 0 ? `, ${failedTotal} failed` : '') +
                (bundle.blockedBlobs > 0 ? `. Blocked ${bundle.blockedBlobs} unsafe image blob(s).` : '.')
            );
            window.dispatchEvent(new CustomEvent('pl:workspace-data-changed', { detail: { source: 'sqlite_backup' } }));
        } catch (err) {
            if (elapsedTimer) clearInterval(elapsedTimer);
            isImporting = false;
            window.removeEventListener('beforeunload', handleBeforeUnload);
            console.error('SQLite backup import failed:', err);
            showAlert.error(err?.message || 'Could not import backup file.');
            if (closeBtn) closeBtn.disabled = false;
            if (cancelBtn) cancelBtn.disabled = false;
            if (dropEl) dropEl.style.display = '';
            if (statusEl) statusEl.style.display = 'block';
            if (optionsEl) optionsEl.style.display = 'flex';
            if (progressViewEl) progressViewEl.style.display = 'none';
            runBtn.disabled = false;
            runBtn.textContent = 'Verify and Import';
        }
    });
}
