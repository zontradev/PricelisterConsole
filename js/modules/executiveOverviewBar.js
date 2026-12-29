import { serverAnalyticsService, computeLocalFallbackOverview, MAX_WINDOW_SIZE } from '../services/serverAnalyticsService.js';
import { formatCurrency } from '../utilities.js';
import { getUserRestrictions } from '../auth-handler.js';

/**
 * YouTube Studio-Style Server-Calculated Executive Overview Analyzer.
 * - Loads stored database snapshots instantly when nothing changed.
 * - Triggers PostgreSQL recalculation automatically when workspace data changes or on manual Recalculate.
 * - Uses strict monochrome enterprise design tokens (Light & Dark mode compatible).
 * - Never downloads full product/invoice tables into the browser.
 */

const STYLE_ID = 'pl-exec-analyzer-styles';

function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .pl-an-wrap {
            border: 1px solid var(--border-color, #e2e8f0);
            border-radius: 14px;
            background: var(--bg-card, #ffffff);
            padding: 16px 18px;
            margin-bottom: 16px;
            display: flex;
            flex-direction: column;
            gap: 14px;
        }
        .pl-an-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 10px;
            padding-bottom: 12px;
            border-bottom: 1px solid var(--border-color, #e2e8f0);
        }
        .pl-an-title {
            font-size: 14px;
            font-weight: 800;
            color: var(--text-primary, #09090b);
            letter-spacing: -0.01em;
        }
        .pl-an-meta {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
            font-size: 11px;
            color: var(--text-secondary, #64748b);
            margin-top: 2px;
        }
        .pl-an-badge {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            font-size: 10px;
            font-weight: 700;
            letter-spacing: 0.03em;
            text-transform: uppercase;
            padding: 2px 8px;
            border-radius: 999px;
            border: 1px solid var(--border-color, #cbd5e1);
            background: var(--surface-50, rgba(128,128,128,0.06));
            color: var(--text-primary, #09090b);
        }
        .pl-an-badge.cached { border-color: rgba(22,163,74,0.35); color: #16a34a; background: rgba(22,163,74,0.08); }
        .pl-an-badge.recalc { border-color: rgba(37,99,235,0.35); color: #2563eb; background: rgba(37,99,235,0.08); }
        .pl-an-badge.local  { border-color: rgba(217,119,6,0.35); color: #d97706; background: rgba(217,119,6,0.08); }
        .pl-an-controls {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
        }
        .pl-an-seg {
            display: inline-flex;
            border: 1px solid var(--border-color, #e2e8f0);
            border-radius: 8px;
            padding: 2px;
            background: var(--surface-50, rgba(128,128,128,0.05));
        }
        .pl-an-seg button {
            height: 26px;
            padding: 0 9px;
            border: none;
            border-radius: 6px;
            background: transparent;
            color: var(--text-secondary, #64748b);
            font-size: 11px;
            font-weight: 700;
            cursor: pointer;
        }
        .pl-an-seg button.active {
            background: var(--text-primary, #09090b);
            color: var(--bg-card, #ffffff);
        }
        .pl-an-btn {
            height: 30px;
            padding: 0 10px;
            border-radius: 8px;
            border: 1px solid var(--border-color, #e2e8f0);
            background: var(--bg-card, #ffffff);
            color: var(--text-primary, #09090b);
            font-size: 11px;
            font-weight: 700;
            cursor: pointer;
        }
        .pl-an-btn:hover { border-color: var(--text-secondary, #71717a); }
        .pl-an-kpis {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
            gap: 8px;
        }
        .pl-an-kpi {
            border: 1px solid var(--border-color, #e2e8f0);
            border-radius: 10px;
            padding: 10px 12px;
            background: var(--surface-50, rgba(128,128,128,0.03));
            display: flex;
            flex-direction: column;
            gap: 3px;
        }
        .pl-an-kpi-lbl {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--text-secondary, #64748b);
        }
        .pl-an-kpi-val {
            font-size: 17px;
            font-weight: 800;
            color: var(--text-primary, #09090b);
            font-variant-numeric: tabular-nums;
            line-height: 1.2;
        }
        .pl-an-kpi-sub {
            font-size: 10.5px;
            color: var(--text-secondary, #64748b);
        }
        .pl-an-grid-2 {
            display: grid;
            grid-template-columns: 1.4fr 1fr;
            gap: 12px;
        }
        @media (max-width: 900px) {
            .pl-an-grid-2 { grid-template-columns: 1fr; }
        }
        .pl-an-card {
            border: 1px solid var(--border-color, #e2e8f0);
            border-radius: 10px;
            padding: 12px 14px;
            background: var(--bg-card, #ffffff);
            display: flex;
            flex-direction: column;
            gap: 8px;
        }
        .pl-an-card-title {
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--text-secondary, #64748b);
        }
        .pl-an-bar-track {
            height: 7px;
            border-radius: 999px;
            background: var(--surface-50, rgba(128,128,128,0.14));
            overflow: hidden;
            display: flex;
        }
        .pl-an-bar-row {
            display: flex;
            flex-direction: column;
            gap: 3px;
            font-size: 11.5px;
        }
        .pl-an-bar-labels {
            display: flex;
            justify-content: space-between;
            color: var(--text-primary, #09090b);
            font-weight: 600;
        }
        .pl-an-foot {
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 8px;
            font-size: 10.5px;
            color: var(--text-secondary, #64748b);
            padding-top: 6px;
            border-top: 1px dashed var(--border-color, #e2e8f0);
        }
    `;
    document.head.appendChild(style);
}

function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function timeAgo(ts) {
    if (!ts) return '—';
    const diff = Math.max(0, Date.now() - Number(ts));
    if (diff < 10_000) return 'just now';
    if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderTrendSvg(trend = []) {
    if (!Array.isArray(trend) || trend.length === 0) {
        return `<div style="padding:26px 8px; text-align:center; font-size:11.5px; color:var(--text-secondary,#64748b);">No invoice activity recorded for this window yet.</div>`;
    }
    const W = 520;
    const H = 128;
    const padX = 10;
    const padTop = 12;
    const padBot = 22;
    const maxVal = Math.max(...trend.map((t) => Number(t.revenue || 0)), 1);
    const barGap = 4;
    const plotW = W - padX * 2;
    const plotH = H - padTop - padBot;
    const barW = Math.max(4, (plotW - barGap * (trend.length - 1)) / trend.length);
    const showEvery = Math.max(1, Math.ceil(trend.length / 7));

    const bars = trend.map((t, i) => {
        const rev = Number(t.revenue || 0);
        const h = Math.max(2, (rev / maxVal) * plotH);
        const x = padX + i * (barW + barGap);
        const y = padTop + plotH - h;
        const lbl = i % showEvery === 0 || i === trend.length - 1
            ? `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="9" fill="currentColor" opacity="0.65">${escapeHtml(t.day || '')}</text>`
            : '';
        return `
            <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="currentColor" opacity="0.82">
                <title>${escapeHtml(t.day)}: ${escapeHtml(formatCurrency(rev))} (${t.orders || 0} orders)</title>
            </rect>
            ${lbl}
        `;
    }).join('');

    return `
        <svg viewBox="0 0 ${W} ${H}" style="width:100%; height:132px; display:block; color:var(--text-primary,#09090b);">
            <line x1="${padX}" y1="${padTop + plotH}" x2="${W - padX}" y2="${padTop + plotH}" stroke="currentColor" stroke-opacity="0.14" stroke-width="1"/>
            ${bars}
        </svg>
    `;
}

export function mountExecutiveOverviewAnalyzer(mountEl, { workspaceUuid, fallbackProducts = [], fallbackInvoices = [] } = {}) {
    if (!mountEl) return;
    injectStyles();

    const restrictions = getUserRestrictions();
    let activePeriod = localStorage.getItem('pl_exec_period') || '30d';
    let activeChannel = localStorage.getItem('pl_exec_channel') || 'all';
    let isLoading = false;
    let currentData = serverAnalyticsService.getCachedOverview(workspaceUuid, activePeriod, activeChannel)?.data
        || computeLocalFallbackOverview({
            products: fallbackProducts,
            invoices: fallbackInvoices,
            period: activePeriod,
            channel: activeChannel,
            canViewCost: !restrictions.cannotSeeCost,
            canViewProfit: !restrictions.cannotSeeProfit
        });

    const render = () => {
        const d = currentData || {};
        const totalRev = Number(d.totalRevenue || 0);
        const retailRev = Number(d.retailRevenue || 0);
        const b2bRev = Number(d.b2bRevenue || 0);
        const retailPct = totalRev > 0 ? (retailRev / totalRev) * 100 : 0;
        const b2bPct = totalRev > 0 ? (b2bRev / totalRev) * 100 : 0;
        const cats = Array.isArray(d.topCategories) ? d.topCategories : [];
        const maxCatVal = Math.max(...cats.map((c) => Number(c.stockValue || 0)), 1);

        const badgeClass = d.localFallback ? 'local' : (d.cacheHit ? 'cached' : 'recalc');
        const badgeText = d.localFallback
            ? 'Local Preview'
            : (isLoading ? 'Syncing…' : (d.cacheHit ? 'Server Cached' : 'Recalculated'));

        mountEl.innerHTML = `
            <div class="pl-an-wrap">
                <div class="pl-an-head">
                    <div>
                        <div class="pl-an-title">Server-Calculated Executive Analyzer</div>
                        <div class="pl-an-meta">
                            <span class="pl-an-badge ${badgeClass}">${badgeText}</span>
                            <span>Snapshot v${Number(d.dataVersion || 0)}</span>
                            <span>&bull;</span>
                            <span>Updated ${escapeHtml(timeAgo(d.computedAt))}</span>
                            <span>&bull;</span>
                            <span>Window Cap: ${MAX_WINDOW_SIZE}/fetch</span>
                        </div>
                    </div>
                    <div class="pl-an-controls">
                        <div class="pl-an-seg" role="group" aria-label="Period">
                            ${['today','7d','30d','90d','1y','all'].map((p) => `
                                <button type="button" data-pl-period="${p}" class="${activePeriod === p ? 'active' : ''}">${p.toUpperCase()}</button>
                            `).join('')}
                        </div>
                        <div class="pl-an-seg" role="group" aria-label="Channel">
                            ${[
                                { k: 'all', l: 'All' },
                                { k: 'retail', l: 'Retail' },
                                { k: 'b2b', l: 'B2B' }
                            ].map((ch) => `
                                <button type="button" data-pl-channel="${ch.k}" class="${activeChannel === ch.k ? 'active' : ''}">${ch.l}</button>
                            `).join('')}
                        </div>
                        <button type="button" class="pl-an-btn" data-pl-recalc="1" ${isLoading ? 'disabled' : ''}>
                            ${isLoading ? 'Computing…' : 'Recalculate'}
                        </button>
                    </div>
                </div>

                <div class="pl-an-kpis">
                    <div class="pl-an-kpi">
                        <div class="pl-an-kpi-lbl">Total Revenue</div>
                        <div class="pl-an-kpi-val">${escapeHtml(formatCurrency(totalRev))}</div>
                        <div class="pl-an-kpi-sub">${Number(d.totalInvoices || 0).toLocaleString()} invoice(s)</div>
                    </div>
                    <div class="pl-an-kpi">
                        <div class="pl-an-kpi-lbl">Net Profit</div>
                        <div class="pl-an-kpi-val">${d.totalProfit === null || d.totalProfit === undefined ? '•••• (RLS)' : escapeHtml(formatCurrency(d.totalProfit))}</div>
                        <div class="pl-an-kpi-sub">${d.grossMarginPct === null || d.grossMarginPct === undefined ? 'Restricted by role' : `${Number(d.grossMarginPct).toFixed(1)}% margin`}</div>
                    </div>
                    <div class="pl-an-kpi">
                        <div class="pl-an-kpi-lbl">Collected</div>
                        <div class="pl-an-kpi-val">${escapeHtml(formatCurrency(d.receivedTotal || 0))}</div>
                        <div class="pl-an-kpi-sub">${Number(d.collectionRatePct || 0).toFixed(1)}% collection rate</div>
                    </div>
                    <div class="pl-an-kpi">
                        <div class="pl-an-kpi-lbl">Receivables Due</div>
                        <div class="pl-an-kpi-val">${escapeHtml(formatCurrency(d.pendingTotal || 0))}</div>
                        <div class="pl-an-kpi-sub">${Number(d.unpaidInvoices || 0)} unpaid &bull; ${Number(d.partialInvoices || 0)} partial</div>
                    </div>
                    <div class="pl-an-kpi">
                        <div class="pl-an-kpi-lbl">Avg Order Value</div>
                        <div class="pl-an-kpi-val">${escapeHtml(formatCurrency(d.avgOrderValue || 0))}</div>
                        <div class="pl-an-kpi-sub">${Number(d.paidInvoices || 0)} settled</div>
                    </div>
                    <div class="pl-an-kpi">
                        <div class="pl-an-kpi-lbl">Inventory Value</div>
                        <div class="pl-an-kpi-val">${escapeHtml(formatCurrency(d.retailStockValue || 0))}</div>
                        <div class="pl-an-kpi-sub">${Number(d.totalProducts || 0)} SKUs &bull; ${Number(d.outOfStockCount || 0)} out &bull; ${Number(d.lowStockCount || 0)} low</div>
                    </div>
                </div>

                <div class="pl-an-grid-2">
                    <div class="pl-an-card">
                        <div class="pl-an-card-title">
                            <span>Revenue Velocity (${escapeHtml(activePeriod.toUpperCase())})</span>
                            <span>${Array.isArray(d.trend) ? d.trend.length : 0} day buckets</span>
                        </div>
                        ${renderTrendSvg(d.trend)}
                    </div>

                    <div class="pl-an-card">
                        <div class="pl-an-card-title">
                            <span>Channel &amp; Top Categories</span>
                            <span>Retail ${retailPct.toFixed(0)}% / B2B ${b2bPct.toFixed(0)}%</span>
                        </div>
                        <div class="pl-an-bar-track" style="height:9px;">
                            <div style="width:${retailPct.toFixed(1)}%; background:var(--text-primary,#09090b);"></div>
                            <div style="width:${b2bPct.toFixed(1)}%; background:var(--text-secondary,#94a3b8);"></div>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:7px; margin-top:4px;">
                            ${cats.length === 0
                                ? `<div style="font-size:11px; color:var(--text-secondary,#64748b);">No category valuation available yet.</div>`
                                : cats.slice(0, 5).map((c) => {
                                    const pct = Math.max(4, (Number(c.stockValue || 0) / maxCatVal) * 100);
                                    return `
                                        <div class="pl-an-bar-row">
                                            <div class="pl-an-bar-labels">
                                                <span>${escapeHtml(c.category)} <span style="opacity:.6; font-weight:500;">(${c.skuCount} SKUs)</span></span>
                                                <span>${escapeHtml(formatCurrency(c.stockValue || 0))}</span>
                                            </div>
                                            <div class="pl-an-bar-track">
                                                <div style="width:${pct.toFixed(1)}%; background:var(--text-primary,#09090b); opacity:0.75;"></div>
                                            </div>
                                        </div>
                                    `;
                                }).join('')
                            }
                        </div>
                    </div>
                </div>

                <div class="pl-an-foot">
                    <span>Analyzed entirely on Supabase PostgreSQL — only the compact summary snapshot is sent to your browser.</span>
                    <span>Instant cache hit when workspace data version is unchanged</span>
                </div>
            </div>
        `;

        mountEl.querySelectorAll('[data-pl-period]').forEach((btn) => {
            btn.addEventListener('click', () => {
                activePeriod = btn.dataset.plPeriod;
                localStorage.setItem('pl_exec_period', activePeriod);
                refresh(false);
            });
        });
        mountEl.querySelectorAll('[data-pl-channel]').forEach((btn) => {
            btn.addEventListener('click', () => {
                activeChannel = btn.dataset.plChannel;
                localStorage.setItem('pl_exec_channel', activeChannel);
                refresh(false);
            });
        });
        mountEl.querySelector('[data-pl-recalc]')?.addEventListener('click', () => refresh(true));
    };

    const refresh = async (forceRefresh = false) => {
        const cached = serverAnalyticsService.getCachedOverview(workspaceUuid, activePeriod, activeChannel);
        if (cached?.data && !forceRefresh) {
            currentData = cached.data;
        }
        isLoading = true;
        render();

        const res = await serverAnalyticsService.fetchExecutiveOverview({
            workspaceUuid,
            period: activePeriod,
            channel: activeChannel,
            forceRefresh
        });
        isLoading = false;
        if (res.data) {
            currentData = res.data;
        }
        render();
    };

    render();
    if (workspaceUuid) {
        refresh(false);
    }

    const onSyncUpdate = (e) => {
        if (workspaceUuid && e?.detail?.workspaceUuid === workspaceUuid && (e.detail.pushed > 0 || e.detail.pulled > 0)) {
            refresh(false);
        }
    };
    window.addEventListener('pl:supabase-sync-update', onSyncUpdate);
    return () => window.removeEventListener('pl:supabase-sync-update', onSyncUpdate);
}
