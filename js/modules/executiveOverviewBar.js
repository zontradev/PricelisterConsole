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
            position: relative;
            overflow: hidden;
            border: 1px solid var(--border-color, #e2e8f0);
            border-radius: 16px;
            background: var(--bg-card, #ffffff);
            padding: 20px 22px;
            margin-bottom: 4px;
            display: flex;
            flex-direction: column;
            gap: 18px;
            box-shadow: 0 1px 3px rgba(15, 23, 42, 0.03);
        }
        .pl-an-wrap::after {
            content: '';
            position: absolute;
            top: 0;
            bottom: 0;
            left: 0;
            width: 30%;
            background: linear-gradient(108deg, transparent 22%, rgba(255, 255, 255, 0.42) 50%, transparent 78%);
            transform: translateX(-160%) skewX(-18deg);
            pointer-events: none;
            animation: plBladeSweep 9s cubic-bezier(0.22, 1, 0.36, 1) infinite;
        }
        .pl-an-wrap > * {
            position: relative;
            z-index: 1;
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
            border-radius: 10px;
            padding: 3px;
            background: var(--surface-secondary, #F1F4F8);
            gap: 2px;
        }
        .pl-an-seg button {
            height: 28px;
            padding: 0 10px;
            border: 1px solid transparent;
            border-radius: 7px;
            background: transparent;
            color: var(--text-secondary, #64748b);
            font-size: 11px;
            font-weight: 600;
            cursor: pointer;
            transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
        }
        .pl-an-seg button:hover {
            color: var(--text-primary, #17191d);
        }
        .pl-an-seg button.active {
            background: var(--bg-card, #ffffff);
            border-color: var(--border-color, #cbd5e1);
            color: var(--text-primary, #17191d);
            font-weight: 700;
        }
        .pl-an-vel-scroll {
            width: 100%;
            overflow-x: auto;
            overflow-y: hidden;
            cursor: default;
            scrollbar-width: thin;
            scrollbar-color: #cbd5e1 transparent;
        }
        .pl-an-vel-scroll.is-panning {
            cursor: grabbing !important;
            user-select: none;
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
            grid-template-columns: repeat(auto-fit, minmax(168px, 1fr));
            gap: 12px;
        }
        .pl-an-kpi {
            position: relative;
            overflow: hidden;
            border: 1px solid var(--border-color, #e2e8f0);
            border-radius: 12px;
            padding: 13px 15px;
            background: var(--surface-50, rgba(128,128,128,0.025));
            display: flex;
            flex-direction: column;
            gap: 4px;
            transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
        }
        .pl-an-kpi::after {
            content: '';
            position: absolute;
            top: 0;
            bottom: 0;
            left: 0;
            width: 48%;
            background: linear-gradient(108deg, transparent 22%, rgba(255, 255, 255, 0.56) 50%, transparent 78%);
            transform: translateX(-160%) skewX(-18deg);
            pointer-events: none;
            opacity: 0;
        }
        .pl-an-kpi:hover {
            border-color: #94a3b8;
            transform: translateY(-1px);
            box-shadow: 0 8px 20px rgba(15, 23, 42, 0.05);
        }
        .pl-an-kpi:hover::after {
            opacity: 1;
            animation: plBladeSweep 1.1s cubic-bezier(0.22, 1, 0.36, 1) forwards;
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
            grid-template-columns: 1.45fr 1fr;
            gap: 16px;
        }
        @media (max-width: 900px) {
            .pl-an-grid-2 { grid-template-columns: 1fr; }
        }
        .pl-an-card {
            border: 1px solid var(--border-color, #e2e8f0);
            border-radius: 12px;
            padding: 15px 17px;
            background: var(--bg-card, #ffffff);
            display: flex;
            flex-direction: column;
            gap: 11px;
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
            height: 11px;
            border-radius: 6px;
            background: var(--surface-secondary, #f1f4f8);
            border: 1px solid var(--border-color, #e5e7eb);
            overflow: hidden;
            display: flex;
        }
        .pl-an-bar-fill {
            height: 100%;
            transform-origin: left center;
            transition: width 0.52s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease;
            animation: plBarGrowX 0.65s cubic-bezier(0.16, 1, 0.3, 1) backwards;
        }
        .pl-an-bar-row {
            display: flex;
            flex-direction: column;
            gap: 6px;
            font-size: 12px;
        }
        .pl-an-vel-svg .pl-an-vel-bar {
            transition: opacity 0.18s ease, transform 0.18s ease;
            cursor: pointer;
            -webkit-tap-highlight-color: transparent;
        }
        .pl-an-vel-svg:hover .pl-an-vel-bar {
            opacity: 0.45;
        }
        .pl-an-vel-svg .pl-an-vel-bar:hover,
        .pl-an-vel-svg .pl-an-vel-bar.is-selected {
            opacity: 1 !important;
        }
        .pl-an-vel-svg .pl-an-vel-bar.is-selected rect {
            stroke: var(--text-primary, #17191d);
            stroke-width: 1.5;
        }
        .pl-an-vel-val {
            font-size: 10.5px;
            font-weight: 700;
            fill: var(--text-primary, #17191d);
            transition: opacity 0.18s ease;
        }
        .pl-an-vel-axis {
            font-size: 10px;
            font-weight: 600;
            fill: var(--text-secondary, #64748b);
        }
        .pl-an-vel-grid {
            stroke: var(--border-color, #e5e7eb);
        }
        .pl-an-vel-base {
            stroke: var(--border-strong, #cbd5e1);
        }
        @media (max-width: 1024px) {
            .pl-an-wrap::after,
            .pl-an-kpi::after { display: none !important; animation: none !important; }
            .pl-an-kpi:hover { transform: none; box-shadow: none; }
            .pl-an-vel-svg:hover .pl-an-vel-bar { opacity: 1; }
            .pl-an-vel-svg.has-selection .pl-an-vel-bar:not(.is-selected) { opacity: 0.42; }
        }
        [data-pl-reduced-motion="true"] .pl-an-wrap::after,
        [data-pl-reduced-motion="true"] .pl-an-kpi::after,
        [data-pl-reduced-motion="true"] .pl-an-bar-fill { animation: none !important; transition: none !important; }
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
        @media (prefers-reduced-motion: reduce) {
            .pl-an-wrap::after,
            .pl-an-kpi::after,
            .pl-an-bar-fill { animation: none !important; }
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
        return `<div style="padding:36px 12px; text-align:center; font-size:12px; color:var(--text-secondary,#64748b);">No invoice activity recorded for this window yet.</div>`;
    }
    const isMobile = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 1024px)').matches;
    const count = trend.length;
    const barW = isMobile ? (count <= 4 ? 38 : (count <= 7 ? 28 : 30)) : 46;
    const barGap = isMobile ? (count <= 4 ? 22 : 12) : 18;
    const padL = isMobile ? 42 : 56;
    const padR = isMobile ? 12 : 24;
    const padTop = isMobile ? 22 : 26;
    const padBot = isMobile ? 26 : 32;
    const minW = isMobile ? Math.min(340, Math.max(280, window.innerWidth - 78)) : 640;
    const contentW = padL + padR + count * barW + Math.max(0, count - 1) * barGap;
    const needsScroll = isMobile && count > 7 && contentW > minW;
    const W = Math.max(minW, contentW);
    const H = isMobile ? 174 : 224;
    const maxVal = Math.max(...trend.map((t) => Number(t.revenue || 0)), 1);
    const plotW = W - padL - padR;
    const plotH = H - padTop - padBot;
    const totalBarsW = count * barW + Math.max(0, count - 1) * barGap;
    const startX = padL + Math.max(0, (plotW - totalBarsW) / 2);
    const labelStep = isMobile && count > 10 ? 2 : 1;
    const fmtCompact = (v) => {
        if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
        if (v >= 1_000) return `${(v / 1_000).toFixed(v >= 10_000 ? 0 : 1)}k`;
        return `${Math.round(v)}`;
    };

    const bars = trend.map((t, i) => {
        const rev = Number(t.revenue || 0);
        const h = Math.max(4, (rev / maxVal) * plotH);
        const x = startX + i * (barW + barGap);
        const y = padTop + plotH - h;
        const isPeak = rev === maxVal && rev > 0;
        const fillColor = isPeak ? 'var(--pl-chart-peak, #17191d)' : 'var(--pl-chart-bar, #64748b)';
        const showAxisLbl = (i % labelStep === 0) || i === count - 1;
        const lbl = showAxisLbl
            ? `<text class="pl-an-vel-axis" x="${(x + barW / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${escapeHtml(t.day || '')}</text>`
            : '';
        const showValLbl = !isMobile || count <= 8 || isPeak;
        const valLbl = showValLbl
            ? `<text class="pl-an-vel-val" x="${(x + barW / 2).toFixed(1)}" y="${Math.max(12, y - 6).toFixed(1)}" text-anchor="middle">${escapeHtml(fmtCompact(rev))}</text>`
            : '';
        return `
            <g class="pl-an-vel-bar" role="button" tabindex="0" aria-label="${escapeHtml(t.day || '')}: ${escapeHtml(formatCurrency(rev))}" data-day="${escapeHtml(t.day || '')}" data-rev="${rev}" data-orders="${Number(t.orders || 0)}">
                <rect x="${(x - 6).toFixed(1)}" y="${padTop}" width="${(barW + 12).toFixed(1)}" height="${plotH + padBot}" fill="transparent"></rect>
                <rect class="dash-bar-rise" style="animation-delay:${Math.min(i * 28, 360)}ms;" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="5" fill="${fillColor}">
                    <title>${escapeHtml(t.day)}: ${escapeHtml(formatCurrency(rev))} (${t.orders || 0} orders)</title>
                </rect>
                ${valLbl}
            </g>
            ${lbl}
        `;
    }).join('');

    const svgStyle = needsScroll
        ? `width:${W}px; height:${H}px; display:block;`
        : `width:100%; height:${H}px; display:block;`;

    return `
        <div class="pl-an-vel-scroll" data-vel-scroll="1" title="${isMobile ? 'Tap a bar to view details' : 'Scroll horizontally or right-click and drag to pan'}">
            <svg class="pl-an-vel-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="${svgStyle}">
                <line class="pl-an-vel-grid" x1="${padL}" y1="${padTop}" x2="${W - padR}" y2="${padTop}" stroke-dasharray="3,3" stroke-width="1"/>
                <line class="pl-an-vel-grid" x1="${padL}" y1="${padTop + plotH / 2}" x2="${W - padR}" y2="${padTop + plotH / 2}" stroke-dasharray="3,3" stroke-width="1"/>
                <line class="pl-an-vel-base" x1="${padL}" y1="${padTop + plotH}" x2="${W - padR}" y2="${padTop + plotH}" stroke-width="1.2"/>
                <text class="pl-an-vel-axis" x="${padL - 7}" y="${padTop + 4}" text-anchor="end">${escapeHtml(fmtCompact(maxVal))}</text>
                <text class="pl-an-vel-axis" x="${padL - 7}" y="${padTop + plotH / 2 + 4}" text-anchor="end">${escapeHtml(fmtCompact(maxVal / 2))}</text>
                <text class="pl-an-vel-axis" x="${padL - 7}" y="${padTop + plotH + 4}" text-anchor="end">0</text>
                ${bars}
            </svg>
        </div>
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
            ? 'Offline'
            : (isLoading ? 'Updating…' : (d.cacheHit ? 'Up to date' : 'Updated'));

        mountEl.innerHTML = `
            <div class="pl-an-wrap">
                <div class="pl-an-head">
                    <div>
                        <div class="pl-an-title">Executive Summary</div>
                        <div class="pl-an-meta">
                            <span class="pl-an-badge ${badgeClass}">${badgeText}</span>
                            <span>Updated ${escapeHtml(timeAgo(d.computedAt))}</span>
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
                    </div>
                </div>

                <div class="pl-an-kpis">
                    <div class="pl-an-kpi is-clickable" data-kpi-key="revenue" role="button" tabindex="0">
                        <div class="pl-an-kpi-lbl">Total Revenue</div>
                        <div class="pl-an-kpi-val">${escapeHtml(formatCurrency(totalRev))}</div>
                        <div class="pl-an-kpi-sub">${Number(d.totalInvoices || 0).toLocaleString()} invoice(s)</div>
                    </div>
                    <div class="pl-an-kpi is-clickable" data-kpi-key="profit" role="button" tabindex="0">
                        <div class="pl-an-kpi-lbl">Net Profit</div>
                        <div class="pl-an-kpi-val">${d.totalProfit === null || d.totalProfit === undefined ? 'Restricted' : escapeHtml(formatCurrency(d.totalProfit))}</div>
                        <div class="pl-an-kpi-sub">${d.grossMarginPct === null || d.grossMarginPct === undefined ? 'Restricted by role' : `${Number(d.grossMarginPct).toFixed(1)}% margin`}</div>
                    </div>
                    <div class="pl-an-kpi is-clickable" data-kpi-key="collected" role="button" tabindex="0">
                        <div class="pl-an-kpi-lbl">Collected</div>
                        <div class="pl-an-kpi-val">${escapeHtml(formatCurrency(d.receivedTotal || 0))}</div>
                        <div class="pl-an-kpi-sub">${Number(d.collectionRatePct || 0).toFixed(1)}% collection rate</div>
                    </div>
                    <div class="pl-an-kpi is-clickable" data-kpi-key="receivables" role="button" tabindex="0">
                        <div class="pl-an-kpi-lbl">Receivables Due</div>
                        <div class="pl-an-kpi-val">${escapeHtml(formatCurrency(d.pendingTotal || 0))}</div>
                        <div class="pl-an-kpi-sub">${Number(d.unpaidInvoices || 0)} unpaid &bull; ${Number(d.partialInvoices || 0)} partial</div>
                    </div>
                    <div class="pl-an-kpi is-clickable" data-kpi-key="aov" role="button" tabindex="0">
                        <div class="pl-an-kpi-lbl">Avg Order Value</div>
                        <div class="pl-an-kpi-val">${escapeHtml(formatCurrency(d.avgOrderValue || 0))}</div>
                        <div class="pl-an-kpi-sub">${Number(d.paidInvoices || 0)} settled</div>
                    </div>
                    <div class="pl-an-kpi is-clickable" data-kpi-key="inventory" role="button" tabindex="0">
                        <div class="pl-an-kpi-lbl">Inventory Value</div>
                        <div class="pl-an-kpi-val">${escapeHtml(formatCurrency(d.retailStockValue || 0))}</div>
                        <div class="pl-an-kpi-sub">${Number(d.totalProducts || 0)} SKUs &bull; ${Number(d.outOfStockCount || 0)} out &bull; ${Number(d.lowStockCount || 0)} low</div>
                    </div>
                </div>

                <div class="pl-an-grid-2">
                    <div class="pl-an-card">
                        <div class="pl-an-card-title">
                            <span>Revenue Velocity (${escapeHtml(activePeriod.toUpperCase())})</span>
                            <span style="text-transform:none; font-weight:600; color:var(--text-secondary, #64748b);">${(() => {
                                const tr = Array.isArray(d.trend) ? d.trend : [];
                                const sum = tr.reduce((s, t) => s + Number(t.revenue || 0), 0);
                                return tr.length === 0 ? 'No activity' : `${tr.length} day${tr.length === 1 ? '' : 's'} &bull; ${escapeHtml(formatCurrency(sum))}`;
                            })()}</span>
                        </div>
                        ${renderTrendSvg(d.trend)}
                    </div>

                    <div class="pl-an-card">
                        <div class="pl-an-card-title">
                            <span>Channel and Top Categories</span>
                            <span>Retail ${retailPct.toFixed(0)}% / B2B ${b2bPct.toFixed(0)}%</span>
                        </div>
                        <div class="pl-an-bar-track" style="height:13px;">
                            <div class="pl-an-bar-fill pl-an-ch-seg" role="button" tabindex="0" data-ch-name="Retail" data-ch-val="${retailRev}" data-ch-pct="${retailPct.toFixed(1)}" style="width:${retailPct.toFixed(1)}%; background:var(--pl-chart-peak, #17191d); cursor:pointer;" title="Retail ${retailPct.toFixed(1)}%"></div>
                            <div class="pl-an-bar-fill pl-an-ch-seg" role="button" tabindex="0" data-ch-name="B2B" data-ch-val="${b2bRev}" data-ch-pct="${b2bPct.toFixed(1)}" style="width:${b2bPct.toFixed(1)}%; background:var(--pl-chart-bar, #64748b); animation-delay:120ms; cursor:pointer;" title="B2B ${b2bPct.toFixed(1)}%"></div>
                        </div>
                        <div style="display:flex; align-items:center; gap:14px; font-size:11px; color:var(--text-secondary, #64748b); font-weight:600; margin-top:-2px;">
                            <span style="display:inline-flex; align-items:center; gap:5px;"><span style="width:9px; height:9px; border-radius:2px; background:var(--pl-chart-peak, #17191d);"></span>Retail ${retailPct.toFixed(0)}%</span>
                            <span style="display:inline-flex; align-items:center; gap:5px;"><span style="width:9px; height:9px; border-radius:2px; background:var(--pl-chart-bar, #64748b);"></span>B2B ${b2bPct.toFixed(0)}%</span>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:12px; margin-top:4px;">
                            ${cats.length === 0
                                ? `<div style="font-size:11px; color:var(--text-secondary,#64748b);">No category valuation available yet.</div>`
                                : cats.slice(0, 5).map((c, idx) => {
                                    const pct = Math.max(4, (Number(c.stockValue || 0) / maxCatVal) * 100);
                                    const greyPalette = ['#27272a', '#52525b', '#71717a', '#94a3b8', '#cbd5e1'];
                                    return `
                                        <div class="pl-an-bar-row pl-an-cat-row" data-cat-name="${escapeHtml(c.category)}" data-cat-val="${Number(c.stockValue || 0)}" data-cat-skus="${Number(c.skuCount || 0)}" style="cursor:pointer;">
                                            <div class="pl-an-bar-labels">
                                                <span>${escapeHtml(c.category)} <span style="opacity:.6; font-weight:500;">(${c.skuCount} SKUs)</span></span>
                                                <span>${escapeHtml(formatCurrency(c.stockValue || 0))}</span>
                                            </div>
                                            <div class="pl-an-bar-track">
                                                <div class="pl-an-bar-fill" style="width:${pct.toFixed(1)}%; background:${greyPalette[idx % greyPalette.length]}; animation-delay:${idx * 80}ms;"></div>
                                            </div>
                                        </div>
                                    `;
                                }).join('')
                            }
                        </div>
                    </div>
                </div>

                <div class="pl-exact-readout" id="pl-an-exact-readout">
                    <div class="pl-exact-lead">
                        <div class="pl-exact-title">Summary Breakdown</div>
                        <div class="pl-exact-sub">Tap a bar or select a metric to view details</div>
                    </div>
                </div>

                <div class="pl-an-foot">
                    <span>Summary updates automatically whenever your workspace changes.</span>
                </div>
            </div>
        `;

        const readoutEl = mountEl.querySelector('#pl-an-exact-readout');
        const setReadout = (modeCls, _tag, title, sub, items) => {
            if (!readoutEl) return;
            readoutEl.className = `pl-exact-readout ${modeCls}`;
            readoutEl.innerHTML = `
                <div class="pl-exact-lead">
                    <div class="pl-exact-title">${escapeHtml(title)}</div>
                    <div class="pl-exact-sub">${escapeHtml(sub)}</div>
                </div>
                <div class="pl-exact-items">
                    ${items.map((it) => `
                        <div class="pl-exact-item">
                            <span class="pl-exact-k">${escapeHtml(it.k)}</span>
                            <span class="pl-exact-v">${escapeHtml(it.v)}</span>
                        </div>
                    `).join('')}
                </div>
            `;
        };

        const trendArr = Array.isArray(d.trend) ? d.trend : [];
        const trendSum = trendArr.reduce((s, t) => s + Number(t.revenue || 0), 0);
        const trendAvg = trendArr.length > 0 ? trendSum / trendArr.length : 0;
        const catTotalVal = cats.reduce((s, c) => s + Number(c.stockValue || 0), 0);

        const velScroller = mountEl.querySelector('[data-vel-scroll]');
        if (velScroller) {
            let isPanning = false;
            let panStartX = 0;
            let panStartScroll = 0;
            let moved = false;
            const onMove = (ev) => {
                if (!isPanning) return;
                const dx = ev.clientX - panStartX;
                if (Math.abs(dx) > 3) moved = true;
                velScroller.scrollLeft = panStartScroll - dx;
            };
            const onUp = () => {
                if (!isPanning) return;
                isPanning = false;
                velScroller.classList.remove('is-panning');
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
            };
            velScroller.addEventListener('mousedown', (ev) => {
                if (ev.button !== 2) return;
                isPanning = true;
                moved = false;
                panStartX = ev.clientX;
                panStartScroll = velScroller.scrollLeft;
                velScroller.classList.add('is-panning');
                window.addEventListener('mousemove', onMove);
                window.addEventListener('mouseup', onUp);
                ev.preventDefault();
            });
            velScroller.addEventListener('contextmenu', (ev) => {
                if (moved || ev.button === 2) ev.preventDefault();
            });
        }

        const velSvg = mountEl.querySelector('.pl-an-vel-svg');
        mountEl.querySelectorAll('.pl-an-vel-bar').forEach((bar) => {
            const showBar = (pin = false) => {
                const day = bar.getAttribute('data-day') || '';
                const rev = Number(bar.getAttribute('data-rev') || 0);
                const orders = Number(bar.getAttribute('data-orders') || 0);
                const share = trendSum > 0 ? (rev / trendSum) * 100 : 0;
                const vsAvg = rev - trendAvg;
                if (pin && velSvg) {
                    mountEl.querySelectorAll('.pl-an-vel-bar').forEach((el) => el.classList.remove('is-selected'));
                    mountEl.querySelectorAll('.pl-an-kpi').forEach((el) => el.classList.remove('pl-exact-selected'));
                    bar.classList.add('is-selected');
                    velSvg.classList.add('has-selection');
                }
                setReadout(pin ? 'is-pinned' : 'is-live', '', day, 'Daily revenue performance', [
                    { k: 'Revenue', v: formatCurrency(rev) },
                    { k: 'Orders', v: orders.toLocaleString() },
                    { k: 'Share', v: `${share.toFixed(2)}%` },
                    { k: 'Vs Average', v: `${vsAvg >= 0 ? '+' : ''}${formatCurrency(vsAvg)}` }
                ]);
            };
            bar.addEventListener('mouseenter', () => showBar(false));
            bar.addEventListener('mousemove', () => showBar(false));
            bar.addEventListener('click', () => showBar(true));
            bar.addEventListener('keydown', (ev) => {
                if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    showBar(true);
                }
            });
        });

        mountEl.querySelectorAll('.pl-an-ch-seg').forEach((seg) => {
            const showCh = (pin = false) => {
                const nm = seg.getAttribute('data-ch-name') || '';
                const val = Number(seg.getAttribute('data-ch-val') || 0);
                const pct = seg.getAttribute('data-ch-pct') || '0.0';
                setReadout(pin ? 'is-pinned' : 'is-live', '', `${nm} Channel`, 'Revenue allocation', [
                    { k: 'Revenue', v: formatCurrency(val) },
                    { k: 'Share', v: `${pct}%` },
                    { k: 'Total Scope', v: formatCurrency(totalRev) }
                ]);
            };
            seg.addEventListener('mouseenter', () => showCh(false));
            seg.addEventListener('mousemove', () => showCh(false));
            seg.addEventListener('click', () => showCh(true));
        });

        mountEl.querySelectorAll('.pl-an-cat-row').forEach((row) => {
            const showCat = (pin = false) => {
                const nm = row.getAttribute('data-cat-name') || '';
                const val = Number(row.getAttribute('data-cat-val') || 0);
                const skus = Number(row.getAttribute('data-cat-skus') || 0);
                const share = catTotalVal > 0 ? (val / catTotalVal) * 100 : 0;
                setReadout(pin ? 'is-pinned' : 'is-live', '', nm, 'Category inventory valuation', [
                    { k: 'Stock Value', v: formatCurrency(val) },
                    { k: 'SKUs', v: skus.toLocaleString() },
                    { k: 'Share', v: `${share.toFixed(2)}%` }
                ]);
            };
            row.addEventListener('mouseenter', () => showCat(false));
            row.addEventListener('mousemove', () => showCat(false));
            row.addEventListener('click', () => showCat(true));
        });

        const kpiDetails = {
            revenue: { title: 'Total Revenue', sub: 'Sum of all invoices in active scope', items: [
                { k: 'Exact Value', v: formatCurrency(totalRev) },
                { k: 'Retail', v: formatCurrency(retailRev) },
                { k: 'B2B', v: formatCurrency(b2bRev) },
                { k: 'Invoices', v: Number(d.totalInvoices || 0).toLocaleString() }
            ]},
            profit: { title: 'Net Profit', sub: 'Revenue minus product cost basis', items: [
                { k: 'Exact Value', v: d.totalProfit === null || d.totalProfit === undefined ? 'Restricted' : formatCurrency(d.totalProfit) },
                { k: 'Margin', v: d.grossMarginPct === null || d.grossMarginPct === undefined ? 'Restricted' : `${Number(d.grossMarginPct).toFixed(2)}%` },
                { k: 'Revenue Base', v: formatCurrency(totalRev) }
            ]},
            collected: { title: 'Collected Payments', sub: 'Paid amount received across invoices', items: [
                { k: 'Collected', v: formatCurrency(d.receivedTotal || 0) },
                { k: 'Collection Rate', v: `${Number(d.collectionRatePct || 0).toFixed(2)}%` },
                { k: 'Settled Invoices', v: Number(d.paidInvoices || 0).toLocaleString() }
            ]},
            receivables: { title: 'Receivables Due', sub: 'Outstanding balance awaiting settlement', items: [
                { k: 'Pending Total', v: formatCurrency(d.pendingTotal || 0) },
                { k: 'Unpaid', v: Number(d.unpaidInvoices || 0).toLocaleString() },
                { k: 'Partial', v: Number(d.partialInvoices || 0).toLocaleString() }
            ]},
            aov: { title: 'Average Order Value', sub: 'Total revenue divided by invoice count', items: [
                { k: 'Exact AOV', v: formatCurrency(d.avgOrderValue || 0) },
                { k: 'Total Revenue', v: formatCurrency(totalRev) },
                { k: 'Invoices', v: Number(d.totalInvoices || 0).toLocaleString() }
            ]},
            inventory: { title: 'Inventory Valuation', sub: 'Retail value of all active stock units', items: [
                { k: 'Stock Value', v: formatCurrency(d.retailStockValue || 0) },
                { k: 'Total SKUs', v: Number(d.totalProducts || 0).toLocaleString() },
                { k: 'Low Stock', v: Number(d.lowStockCount || 0).toLocaleString() },
                { k: 'Out of Stock', v: Number(d.outOfStockCount || 0).toLocaleString() }
            ]}
        };

        mountEl.querySelectorAll('.pl-an-kpi[data-kpi-key]').forEach((box) => {
            box.addEventListener('click', () => {
                mountEl.querySelectorAll('.pl-an-kpi').forEach((el) => el.classList.remove('pl-exact-selected'));
                box.classList.add('pl-exact-selected');
                const key = box.getAttribute('data-kpi-key');
                const info = kpiDetails[key];
                if (info) setReadout('is-pinned', 'Selected Box', info.title, info.sub, info.items);
            });
        });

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
        const badgeEl = mountEl.querySelector('.pl-an-badge');
        if (badgeEl && !currentData?.localFallback) badgeEl.textContent = 'Syncing';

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
        if (!workspaceUuid || e?.detail?.workspaceUuid === workspaceUuid) {
            refresh(false);
        }
    };
    window.addEventListener('pl:supabase-sync-update', onSyncUpdate);
    window.addEventListener('pl:workspace-data-changed', onSyncUpdate);
    return () => {
        window.removeEventListener('pl:supabase-sync-update', onSyncUpdate);
        window.removeEventListener('pl:workspace-data-changed', onSyncUpdate);
    };
}
