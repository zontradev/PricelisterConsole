import { supabaseSyncService } from '../services/supabaseSyncService.js';
import { forceRefreshSupabaseSession, getSupabaseConfig } from '../../supabase/supabase-config.js';

/**
 * Console-Vibe Sync & RLS Security Status Pill + Diagnostics Panel.
 * Uses strictly neutral/monochrome design tokens from the existing PriceLister Console theme
 * (Light & Dark mode compatible). Exposes zero credentials or internal secrets.
 */

const STYLE_ID = 'pl-sync-console-styles';
const PILL_ID = 'pl-sync-status-pill';
const PANEL_ID = 'pl-sync-diagnostics-overlay';

let unsubStatus = null;

function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .pl-sync-pill {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            height: 30px;
            padding: 0 10px;
            border-radius: 999px;
            border: 1px solid var(--border-color, #e4e4e7);
            background: var(--bg-card, var(--surface-main, #ffffff));
            color: var(--text-primary, #18181b);
            font-size: 11px;
            font-weight: 600;
            letter-spacing: 0.01em;
            cursor: pointer;
            white-space: nowrap;
            transition: border-color 0.16s ease, background 0.16s ease;
        }
        .pl-sync-pill:hover {
            border-color: var(--text-secondary, #71717a);
        }
        .pl-sync-dot {
            width: 7px;
            height: 7px;
            border-radius: 50%;
            background: #71717a;
            flex-shrink: 0;
        }
        .pl-sync-dot.synced { background: #16a34a; box-shadow: 0 0 0 2px rgba(22, 163, 74, 0.18); }
        .pl-sync-dot.syncing { background: #2563eb; animation: plSyncPulse 1.1s ease-in-out infinite; }
        .pl-sync-dot.offline { background: #f59e0b; }
        .pl-sync-dot.error, .pl-sync-dot.conflict { background: #dc2626; box-shadow: 0 0 0 2px rgba(220, 38, 38, 0.18); }
        .pl-sync-rls-tag {
            font-size: 9px;
            font-weight: 800;
            letter-spacing: 0.06em;
            padding: 1px 5px;
            border-radius: 4px;
            border: 1px solid var(--border-color, #e4e4e7);
            color: var(--text-secondary, #52525b);
            background: var(--surface-50, rgba(128, 128, 128, 0.08));
        }
        @keyframes plSyncPulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.45; transform: scale(0.85); }
        }
        .pl-sync-overlay {
            position: fixed;
            inset: 0;
            z-index: 99980;
            background: rgba(9, 9, 11, 0.45);
            backdrop-filter: blur(4px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
        }
        .pl-sync-modal {
            width: 100%;
            max-width: 560px;
            max-height: 85vh;
            overflow: hidden;
            display: flex;
            flex-direction: column;
            border-radius: 14px;
            border: 1px solid var(--border-color, #e4e4e7);
            background: var(--bg-card, var(--surface-main, #ffffff));
            color: var(--text-primary, #18181b);
            box-shadow: 0 24px 48px rgba(0, 0, 0, 0.22);
        }
        .pl-sync-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 14px 18px;
            border-bottom: 1px solid var(--border-color, #e4e4e7);
        }
        .pl-sync-body {
            padding: 16px 18px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 14px;
        }
        .pl-sync-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px;
        }
        .pl-sync-stat {
            border: 1px solid var(--border-color, #e4e4e7);
            border-radius: 10px;
            padding: 10px 12px;
            background: var(--surface-50, rgba(128, 128, 128, 0.05));
        }
        .pl-sync-stat-label {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: var(--text-secondary, #71717a);
        }
        .pl-sync-stat-val {
            font-size: 13px;
            font-weight: 700;
            margin-top: 2px;
            color: var(--text-primary, #18181b);
            word-break: break-word;
        }
        .pl-sync-actions {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
        }
        .pl-sync-btn {
            height: 32px;
            padding: 0 12px;
            border-radius: 8px;
            border: 1px solid var(--border-color, #e4e4e7);
            background: var(--bg-card, var(--surface-main, #ffffff));
            color: var(--text-primary, #18181b);
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
        }
        .pl-sync-btn.primary {
            background: var(--text-primary, #18181b);
            color: var(--bg-card, #ffffff);
            border-color: var(--text-primary, #18181b);
        }
        .pl-sync-btn:hover { opacity: 0.9; }
        .pl-sync-log {
            border: 1px solid var(--border-color, #e4e4e7);
            border-radius: 10px;
            padding: 10px;
            max-height: 190px;
            overflow-y: auto;
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 11px;
            line-height: 1.5;
            background: var(--surface-50, rgba(128, 128, 128, 0.05));
        }
        .pl-sync-log-row {
            display: flex;
            gap: 8px;
            padding: 2px 0;
            border-bottom: 1px dashed rgba(128, 128, 128, 0.16);
        }
        .pl-sync-log-row:last-child { border-bottom: none; }
        .pl-sync-log-ts { color: var(--text-secondary, #71717a); flex-shrink: 0; }
        .pl-sync-log-ok { color: #16a34a; font-weight: 700; }
        .pl-sync-log-warn { color: #d97706; font-weight: 700; }
        .pl-sync-log-error { color: #dc2626; font-weight: 700; }
    `;
    document.head.appendChild(style);
}

function escapeHtml(s) {
    return String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function formatTime(ts) {
    if (!ts) return 'Never';
    try {
        return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (_) {
        return '—';
    }
}

function statusLabel(st) {
    if (!st.isOnline) return 'Offline';
    if (st.state === 'syncing') return st.pendingCount > 0 ? `Syncing (${st.pendingCount})` : 'Syncing…';
    if (st.conflictCount > 0 || st.rejectedCount > 0) return `Attention (${st.conflictCount + st.rejectedCount})`;
    if (st.lastError) return 'Sync Error';
    if (st.pendingCount > 0) return `Queued (${st.pendingCount})`;
    if (st.lastSyncedAt > 0) return 'Synced';
    return 'Ready';
}

function openDiagnosticsModal() {
    const existing = document.getElementById(PANEL_ID);
    if (existing) existing.remove();

    const st = supabaseSyncService.getStatus();
    const cfg = getSupabaseConfig();
    const log = supabaseSyncService.getSyncLog();

    const overlay = document.createElement('div');
    overlay.id = PANEL_ID;
    overlay.className = 'pl-sync-overlay';
    overlay.innerHTML = `
        <div class="pl-sync-modal" role="dialog" aria-label="Cloud Sync & Security">
            <div class="pl-sync-head">
                <div>
                    <div style="font-size:14px; font-weight:800;">Cloud Sync &amp; Security Console</div>
                    <div style="font-size:11px; color:var(--text-secondary,#71717a);">Firebase Auth + Supabase RLS Super-Sync</div>
                </div>
                <button type="button" class="pl-sync-btn" data-action="close">Close</button>
            </div>
            <div class="pl-sync-body">
                <div class="pl-sync-grid">
                    <div class="pl-sync-stat">
                        <div class="pl-sync-stat-label">Connection</div>
                        <div class="pl-sync-stat-val">${st.isOnline ? 'Online' : 'Offline'} • ${escapeHtml(statusLabel(st))}</div>
                    </div>
                    <div class="pl-sync-stat">
                        <div class="pl-sync-stat-label">Auth Bridge</div>
                        <div class="pl-sync-stat-val">${cfg.hasJwt ? 'Firebase JWT Verified' : 'Awaiting Sign-In'}</div>
                    </div>
                    <div class="pl-sync-stat">
                        <div class="pl-sync-stat-label">Row Level Security</div>
                        <div class="pl-sync-stat-val">Active • Server Enforced</div>
                    </div>
                    <div class="pl-sync-stat">
                        <div class="pl-sync-stat-label">Realtime Channel</div>
                        <div class="pl-sync-stat-val">${st.realtimeConnected ? 'Connected' : 'Standby'}</div>
                    </div>
                    <div class="pl-sync-stat">
                        <div class="pl-sync-stat-label">Outbox Queue</div>
                        <div class="pl-sync-stat-val">${st.pendingCount} pending • ${st.conflictCount} conflict • ${st.rejectedCount} rejected</div>
                    </div>
                    <div class="pl-sync-stat">
                        <div class="pl-sync-stat-label">Last Synced</div>
                        <div class="pl-sync-stat-val">${escapeHtml(formatTime(st.lastSyncedAt))} • v${st.configVersion || 1}</div>
                    </div>
                </div>

                ${st.lastError ? `
                    <div style="border:1px solid rgba(220,38,38,0.35); background:rgba(220,38,38,0.08); border-radius:10px; padding:10px 12px; font-size:12px; color:#dc2626;">
                        <strong>Last Notice:</strong> ${escapeHtml(st.lastError)}
                    </div>
                ` : ''}

                <div class="pl-sync-actions">
                    <button type="button" class="pl-sync-btn primary" data-action="sync">Sync Now</button>
                    <button type="button" class="pl-sync-btn" data-action="refresh-jwt">Refresh Token</button>
                    <button type="button" class="pl-sync-btn" data-action="full-resync">Full Resync</button>
                    ${(st.conflictCount + st.rejectedCount > 0) ? `
                        <button type="button" class="pl-sync-btn" data-action="retry-failed">Retry Failed</button>
                        <button type="button" class="pl-sync-btn" data-action="discard-failed">Discard Failed</button>
                    ` : ''}
                </div>

                <div>
                    <div class="pl-sync-stat-label" style="margin-bottom:6px;">Sync Activity Log</div>
                    <div class="pl-sync-log">
                        ${log.length === 0
                            ? `<div style="color:var(--text-secondary,#71717a);">No sync events recorded yet in this session.</div>`
                            : log.slice(0, 25).map((entry) => `
                                <div class="pl-sync-log-row">
                                    <span class="pl-sync-log-ts">${escapeHtml(formatTime(entry.ts))}</span>
                                    <span class="pl-sync-log-${entry.level}">[${entry.level.toUpperCase()}]</span>
                                    <span>${escapeHtml(entry.message)}${entry.meta ? ` — ${escapeHtml(entry.meta)}` : ''}</span>
                                </div>
                            `).join('')
                        }
                    </div>
                </div>
            </div>
        </div>
    `;

    overlay.addEventListener('click', async (e) => {
        if (e.target === overlay || e.target.closest('[data-action="close"]')) {
            overlay.remove();
            return;
        }
        const action = e.target.closest('[data-action]')?.dataset?.action;
        if (!action) return;
        if (action === 'sync') {
            await supabaseSyncService.runSyncCycle();
            openDiagnosticsModal();
        } else if (action === 'refresh-jwt') {
            await forceRefreshSupabaseSession();
            openDiagnosticsModal();
        } else if (action === 'full-resync') {
            await supabaseSyncService.runSyncCycle(undefined, { forceFullResync: true });
            openDiagnosticsModal();
        } else if (action === 'retry-failed') {
            await supabaseSyncService.retryFailed();
            openDiagnosticsModal();
        } else if (action === 'discard-failed') {
            await supabaseSyncService.discardFailed();
            openDiagnosticsModal();
        }
    });

    document.body.appendChild(overlay);
}

function renderPill(st) {
    const actions = document.getElementById('topbar-actions');
    if (!actions) return;

    let pill = document.getElementById(PILL_ID);
    if (!pill) {
        pill = document.createElement('button');
        pill.id = PILL_ID;
        pill.type = 'button';
        pill.className = 'pl-sync-pill';
        pill.title = 'Cloud Sync & Security Console';
        pill.addEventListener('click', openDiagnosticsModal);
        actions.prepend(pill);
    }

    const dotClass = !st.isOnline ? 'offline'
        : st.state === 'syncing' ? 'syncing'
        : (st.conflictCount > 0 || st.rejectedCount > 0) ? 'conflict'
        : st.lastError ? 'error'
        : st.lastSyncedAt > 0 ? 'synced'
        : '';

    pill.innerHTML = `
        <span class="pl-sync-dot ${dotClass}"></span>
        <span>${escapeHtml(statusLabel(st))}</span>
        <span class="pl-sync-rls-tag">RLS</span>
    `;
}

export function initSyncStatusWidget() {
    injectStyles();
    if (unsubStatus) {
        try { unsubStatus(); } catch (_) {}
    }
    unsubStatus = supabaseSyncService.subscribeStatus((st) => renderPill(st));

    // Re-mount cleanly if globalSearch.js re-renders #topbar-actions
    const topbar = document.getElementById('app-topbar');
    if (topbar && typeof MutationObserver !== 'undefined') {
        const observer = new MutationObserver(() => {
            if (!document.getElementById(PILL_ID)) {
                renderPill(supabaseSyncService.getStatus());
            }
        });
        observer.observe(topbar, { childList: true, subtree: true });
    }
}
