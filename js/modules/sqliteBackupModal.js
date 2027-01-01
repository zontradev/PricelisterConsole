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
    const tablesPanel = overlay.querySelector('#pl-bk-tables-panel');
    const tableChecksEl = overlay.querySelector('#pl-bk-table-checks');
    const runBtn = overlay.querySelector('#pl-bk-run');

    const close = () => overlay.remove();
    overlay.querySelector('#pl-bk-close')?.addEventListener('click', close);
    overlay.querySelector('#pl-bk-cancel')?.addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) close();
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

        runBtn.disabled = true;
        runBtn.textContent = 'Importing...';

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

            const bundle = await extractBackupBundle(loadedBytes, selection, dupStrategy, {
                categories: existingCats,
                products: existingPrds,
                businesses: existingBus,
                clients: existingCli,
                invoices: existingInv
            });

            let importedTotal = 0;
            let failedTotal = 0;
            for (const c of bundle.categories) {
                try { await catSvc.addCategory(c, creatorId); importedTotal++; } catch (e) { failedTotal++; console.warn('Backup category skip:', e?.message || e); }
            }
            for (const p of bundle.products) {
                try { await prdSvc.addProduct(p, creatorId); importedTotal++; } catch (e) { failedTotal++; console.warn('Backup product skip:', e?.message || e); }
            }
            if (typeof peopleSvc.addBusiness === 'function') {
                for (const b of bundle.businesses) {
                    try { await peopleSvc.addBusiness(b, creatorId); importedTotal++; } catch (e) { failedTotal++; console.warn('Backup business skip:', e?.message || e); }
                }
            }
            if (typeof peopleSvc.addClient === 'function') {
                for (const cl of bundle.clients) {
                    try { await peopleSvc.addClient(cl, creatorId); importedTotal++; } catch (e) { failedTotal++; console.warn('Backup client skip:', e?.message || e); }
                }
            }
            if (typeof invSvc.createInvoice === 'function') {
                for (const inv of bundle.invoices) {
                    try {
                        const items = Array.isArray(inv.items) ? inv.items : [];
                        await invSvc.createInvoice(inv, items, creatorId, false);
                        importedTotal++;
                    } catch (e) {
                        failedTotal++;
                        console.warn('Backup invoice skip:', e?.message || e);
                    }
                }
            }

            close();
            showAlert.success(
                `Restored ${importedTotal} item(s). Skipped ${bundle.duplicatesSkipped} duplicate(s)` +
                (bundle.idsRemade > 0 ? `, remade ${bundle.idsRemade} ID(s)` : '') +
                (failedTotal > 0 ? `, ${failedTotal} failed` : '') +
                (bundle.blockedBlobs > 0 ? `. Blocked ${bundle.blockedBlobs} unsafe image blob(s).` : '.')
            );
            window.dispatchEvent(new CustomEvent('pl:workspace-data-changed', { detail: { source: 'sqlite_backup' } }));
        } catch (err) {
            console.error('SQLite backup import failed:', err);
            showAlert.error(err?.message || 'Could not import backup file.');
            runBtn.disabled = false;
            runBtn.textContent = 'Verify and Import';
        }
    });
}
