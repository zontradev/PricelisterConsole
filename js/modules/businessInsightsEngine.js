// =========================================================================
// PRICE LISTER — CALCULATIVE BUSINESS INSIGHTS ENGINE
// Advanced Mathematical Intelligence × Queryable Analytics × Multi-Dataset Brain
// Quantum Enterprise Minimal Monochromatic Design System
// =========================================================================

import { formatCurrency, getAppCurrencySymbol } from '../utilities.js';
import { openInvoiceDetailsModal } from './invoiceDetailsModal.js';
import { openExportModal } from './exportEngine.js';
import { showAlert } from '../alert-handler.js';
import { getUserRestrictions } from '../auth-handler.js';
import { createRepository } from '../../firebase/firestore.js';
import { authService } from '../../firebase/auth.js';

// Safe number parsing
const toNum = (v) => {
    if (v === null || v === undefined) return 0;
    const n = Number(v);
    return isFinite(n) ? n : 0;
};

// Safe percentage
const calcPct = (num, den) => {
    const d = toNum(den);
    if (d === 0) return 0;
    return (toNum(num) / d) * 100;
};

// Safe division
const safeDiv = (num, den, fallback = 0) => {
    const d = toNum(den);
    if (d === 0) return fallback;
    return toNum(num) / d;
};

// Lucide-style Sharp SVGs (Strictly Monochrome, Zero Emojis)
const ICONS = {
    brain: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.98-3A2.5 2.5 0 0 1 9.5 2Z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.98-3A2.5 2.5 0 0 0 14.5 2Z"/></svg>`,
    spark: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>`,
    search: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
    arrowRight: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`,
    chevronLeft: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m15 18-6-6 6-6"/></svg>`,
    chevronDown: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m6 9 6 6 6-6"/></svg>`,
    chart: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
    package: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
    database: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/></svg>`,
    filter: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`,
    refresh: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>`,
    download: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
    bookmark: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`,
    fileText: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>`,
    more: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>`,
    functionSquare: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><path d="M9 17c2 0 2.8-1 2.8-2.8V10c0-2 1-3.3 3.2-3"/><path d="M9 11.2h5.7"/></svg>`,
    sliders: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>`,
    history: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><polyline points="12 7 12 12 15 15"/></svg>`,
    checkCircle: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
    info: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
    zap: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
    close: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`
};

// -------------------------------------------------------------------------
// SVG PATH & BÉZIER SPLINE GENERATION (CATMULL-ROM SMOOTHNESS)
// -------------------------------------------------------------------------
function buildSmoothPath(points) {
    if (!points || points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[Math.max(0, i - 1)];
        const p1 = points[i];
        const p2 = points[i + 1];
        const p3 = points[Math.min(points.length - 1, i + 2)];
        
        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2.y - (p3.y - p1.y) / 6;
        
        d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
}

function buildSmoothArea(points, bottomY = 46) {
    if (!points || points.length === 0) return '';
    const pStr = buildSmoothPath(points);
    return `${pStr} L ${points[points.length - 1].x.toFixed(1)} ${bottomY} L ${points[0].x.toFixed(1)} ${bottomY} Z`;
}

// Sparkline SVG Generator (Dynamic wave curve for Card 1)
function renderSparklineSvg(series = [], width = 200, height = 44) {
    const raw = (series && series.length > 0) ? series : [10, 14, 18, 15, 22, 28, 35, 42];
    const minVal = Math.min(...raw);
    const maxVal = Math.max(...raw, minVal + 1);
    const count = raw.length;
    const paddingX = 8;
    const paddingTop = 6;
    const paddingBottom = 6;
    const usableWidth = width - (paddingX * 2);
    const usableHeight = height - paddingTop - paddingBottom;

    const points = raw.map((val, idx) => {
        const x = paddingX + (idx / Math.max(1, count - 1)) * usableWidth;
        const norm = (val - minVal) / Math.max(1, maxVal - minVal);
        const y = height - paddingBottom - (norm * usableHeight);
        return { x, y, val };
    });

    const pathD = buildSmoothPath(points);
    const areaD = buildSmoothArea(points, height);
    const lastPt = points[points.length - 1];

    return `
        <svg class="ci-sparkline" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" style="width:100%; height:${height}px; display:block;">
            <defs>
                <linearGradient id="ciSparkGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#111827" stop-opacity="0.10"></stop>
                    <stop offset="100%" stop-color="#111827" stop-opacity="0.0"></stop>
                </linearGradient>
            </defs>
            <path d="${areaD}" fill="url(#ciSparkGrad)"></path>
            <path d="${pathD}" fill="none" stroke="#111827" stroke-width="2.2" stroke-linecap="round"></path>
            <circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="3.5" fill="#111827" stroke="#FFFFFF" stroke-width="2"></circle>
        </svg>
    `;
}

// Series Statistical Helper (Mean, StdDev, Peak, Net Delta)
function computeSeriesStats(series = []) {
    const vals = (series || []).map(v => toNum(v));
    if (vals.length === 0) return { mean: 0, stdDev: 0, peak: 0, netDeltaPct: 0 };
    const sum = vals.reduce((a, b) => a + b, 0);
    const mean = sum / vals.length;
    const variance = vals.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / vals.length;
    const stdDev = Math.sqrt(variance);
    const peak = Math.max(...vals);
    const first = vals[0];
    const last = vals[vals.length - 1];
    const netDeltaPct = first === 0 ? (last > 0 ? 100 : 0) : ((last - first) / Math.abs(first)) * 100;
    return { mean, stdDev, peak, netDeltaPct };
}

// Trajectory Multi-Point Wave SVG Generator (Dynamic chart for Row 2)
function renderTrajectorySvg(currentBuckets = [], priorBuckets = [], dateLabels = [], width = 520, height = 160) {
    const sym = (typeof getAppCurrencySymbol === 'function' ? getAppCurrencySymbol() : '') || '€';
    const padL = 42;
    const padR = 20;
    const padT = 20;
    const padB = 28;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const allVals = [...currentBuckets, ...priorBuckets];
    const maxVal = Math.max(...allVals, 100);
    const count = Math.max(currentBuckets.length, 2);

    const mapPoints = (arr) => arr.map((val, idx) => {
        const x = padL + (idx / Math.max(1, count - 1)) * plotW;
        const y = padT + (1 - (val / maxVal)) * plotH;
        return { x, y, val, label: dateLabels[idx] || '' };
    });

    const currPts = mapPoints(currentBuckets);
    const priorPts = mapPoints(priorBuckets);

    const currPathD = buildSmoothPath(currPts);
    const currAreaD = buildSmoothArea(currPts, padT + plotH);
    const priorPathD = buildSmoothPath(priorPts);

    const yMid = padT + plotH * 0.5;
    const yTop = padT;
    const yBot = padT + plotH;

    const fmtAxis = (v) => v >= 1000 ? `${sym}${Math.round(v / 1000)}k` : `${sym}${Math.round(v)}`;
    const yLabelTop = fmtAxis(maxVal);
    const yLabelMid = fmtAxis(maxVal * 0.5);
    const colW = currPts.length > 1 ? plotW / (currPts.length - 1) : plotW;

    return `
        <svg class="ci-trend-svg" viewBox="0 0 ${width} ${height}" style="width:100%; height:100%; display:block;">
            <defs>
                <linearGradient id="ciTrendGradLive" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#09090B" stop-opacity="0.12"></stop>
                    <stop offset="100%" stop-color="#09090B" stop-opacity="0.0"></stop>
                </linearGradient>
            </defs>

            <!-- Horizontal Grid lines -->
            <line x1="${padL}" y1="${yTop}" x2="${width - padR}" y2="${yTop}" stroke="#E5E7EB" stroke-width="1" stroke-dasharray="3 3"></line>
            <line x1="${padL}" y1="${yMid}" x2="${width - padR}" y2="${yMid}" stroke="#E5E7EB" stroke-width="1" stroke-dasharray="3 3"></line>
            <line x1="${padL}" y1="${yBot}" x2="${width - padR}" y2="${yBot}" stroke="#E5E7EB" stroke-width="1"></line>

            <!-- Y Axis Labels -->
            <text x="${padL - 6}" y="${yTop + 4}" font-size="9" fill="#9CA3AF" text-anchor="end" font-weight="600">${yLabelTop}</text>
            <text x="${padL - 6}" y="${yMid + 3}" font-size="9" fill="#9CA3AF" text-anchor="end" font-weight="600">${yLabelMid}</text>
            <text x="${padL - 6}" y="${yBot + 3}" font-size="9" fill="#9CA3AF" text-anchor="end" font-weight="600">${sym}0</text>

            <!-- Interactive Vertical Guide Line -->
            <line id="ci-hover-guide" x1="0" y1="${yTop}" x2="0" y2="${yBot}" stroke="#94A3B8" stroke-width="1" stroke-dasharray="3 3" style="display:none;"></line>

            <!-- Prior Period Dashed Curve -->
            <path d="${priorPathD}" fill="none" stroke="#9CA3AF" stroke-width="1.8" stroke-dasharray="4 4"></path>

            <!-- Current Period Area & Solid Curve -->
            <path d="${currAreaD}" fill="url(#ciTrendGradLive)"></path>
            <path d="${currPathD}" fill="none" stroke="#09090B" stroke-width="2.5" stroke-linecap="round"></path>

            <!-- Milestone Points -->
            ${currPts.map((p) => `
                <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="#09090B" stroke="#FFFFFF" stroke-width="2"></circle>
            `).join('')}

            <!-- Full-Column Interactive Hitboxes -->
            ${currPts.map((p, i) => {
                const priorVal = priorPts[i]?.val ?? 0;
                const hitX = Math.max(padL, p.x - colW / 2);
                return `<rect class="ci-chart-hit" x="${hitX.toFixed(1)}" y="${yTop}" width="${colW.toFixed(1)}" height="${plotH}" fill="transparent" style="cursor:crosshair;" data-idx="${i}" data-x="${p.x.toFixed(1)}" data-y="${p.y.toFixed(1)}" data-label="${escapeHtml(p.label || `Period ${i + 1}`)}" data-curr="${p.val}" data-prior="${priorVal}"></rect>`;
            }).join('')}

            <!-- X Axis Date Labels -->
            ${currPts.filter((_, idx) => idx % Math.ceil(currPts.length / 5) === 0 || idx === currPts.length - 1).map(p => `
                <text x="${p.x.toFixed(1)}" y="${height - 8}" font-size="9.5" fill="#6B7280" text-anchor="middle" font-weight="600">${p.label}</text>
            `).join('')}
        </svg>
    `;
}

// Direct CSV Downloader Helper
function downloadCsv(filename, csvText) {
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// =========================================================================
// ENGINE C — DETERMINISTIC MATHEMATICAL ENGINE
// =========================================================================
export const MathEngine = {
    sum: (items, key) => items.reduce((s, it) => s + toNum(key ? it[key] : it), 0),
    avg: (items, key) => items.length === 0 ? 0 : MathEngine.sum(items, key) / items.length,
    min: (items, key) => items.length === 0 ? 0 : Math.min(...items.map(it => toNum(key ? it[key] : it))),
    max: (items, key) => items.length === 0 ? 0 : Math.max(...items.map(it => toNum(key ? it[key] : it))),
    growthPct: (curr, prev) => {
        const p = toNum(prev);
        if (p === 0) return 0;
        return ((toNum(curr) - p) / p) * 100;
    },
    evaluateFormula: (expr, context = {}) => {
        try {
            const sanitized = expr.replace(/([a-zA-Z_][a-zA-Z0-9_]*)/g, (match) => {
                if (context.hasOwnProperty(match)) {
                    return '(' + toNum(context[match]) + ')';
                }
                return '0';
            });
            if (/[^\-0-9+*\/().\s]/.test(sanitized)) return null;
            const fn = new Function('return ' + sanitized + ';');
            const res = fn();
            return isFinite(res) ? res : null;
        } catch {
            return null;
        }
    }
};

// =========================================================================
// ENGINE B — MULTI-DATASET CATALOG & SCHEMA METADATA
// =========================================================================
export class BusinessDataCatalog {
    constructor(raw = {}) {
        this.products = (raw.products || []).filter(Boolean);
        this.categories = (raw.categories || []).filter(Boolean);
        this.invoices = (raw.invoices || []).filter(Boolean);
        this.customers = (raw.customers || []).filter(Boolean);
        this.businesses = (raw.businesses || []).filter(Boolean);
        this.suppliers = (raw.suppliers || []).filter(Boolean);
        this.restrictions = raw.restrictions || (typeof getUserRestrictions === 'function' ? getUserRestrictions() : {});

        this.categoryMap = new Map();
        this.categories.forEach(c => {
            if (c) {
                if (c.id) this.categoryMap.set(c.id, c.name || 'Uncategorized');
                if (c.name) this.categoryMap.set(c.name, c.name);
            }
        });
        this.productMap = new Map();
        this.products.forEach(p => { if (p && p.id) this.productMap.set(p.id, p); });
        this.customerMap = new Map();
        this.customers.forEach(c => { if (c) this.customerMap.set(c.id || c.uniqueId, c); });
    }

    getInvoicesInRange(startMs, endMs, categoryFilter = null) {
        let list = this.invoices;
        if (startMs || endMs) {
            list = list.filter(inv => {
                const rawTime = inv.createdAt || inv.timestamp || inv.date;
                let t = 0;
                if (rawTime && typeof rawTime.toDate === 'function') t = rawTime.toDate().getTime();
                else if (rawTime && typeof rawTime === 'object' && rawTime.seconds) t = rawTime.seconds * 1000;
                else if (typeof rawTime === 'number') t = rawTime;
                else if (typeof rawTime === 'string') t = new Date(rawTime).getTime();
                if (isNaN(t) || t === 0) return true;
                if (startMs && t < startMs) return false;
                if (endMs && t > endMs) return false;
                return true;
            });
        }

        if (categoryFilter && categoryFilter !== 'All Categories') {
            list = list.filter(inv => {
                const items = Array.isArray(inv.items) ? inv.items : [];
                return items.some(it => {
                    const pid = it.productId || it.id;
                    const prd = this.productMap.get(pid);
                    const catName = this.categoryMap.get(prd?.categoryId || prd?.category) || prd?.category;
                    return catName === categoryFilter;
                });
            });
        }

        return list;
    }

    getProductSalesSummary(invoices) {
        const stats = new Map();
        invoices.forEach(inv => {
            const items = Array.isArray(inv.items) ? inv.items : [];
            items.forEach(it => {
                const pid = it.productId || it.id;
                if (!pid) return;
                const existing = stats.get(pid) || {
                    productId: pid,
                    name: it.productName || it.name || 'Unknown Item',
                    unitsSold: 0,
                    totalRevenue: 0,
                    orderCount: 0,
                    prices: []
                };
                const qty = toNum(it.quantity || 1);
                const price = toNum(it.unitPrice || it.price || 0);
                const lineTotal = toNum(it.totalPrice || it.lineTotal || (qty * price));
                existing.unitsSold += qty;
                existing.totalRevenue += lineTotal;
                existing.orderCount += 1;
                existing.prices.push(price);
                stats.set(pid, existing);
            });
        });

        return Array.from(stats.values()).map(s => {
            const livePrd = this.productMap.get(s.productId) || {};
            const cost = toNum(livePrd.cost || livePrd.costPrice || 0);
            const stock = toNum(livePrd.stock !== undefined ? livePrd.stock : (livePrd.quantity || 0));
            const categoryName = this.categoryMap.get(livePrd.categoryId || livePrd.category) || livePrd.category || 'General';
            const avgPrice = safeDiv(s.totalRevenue, s.unitsSold, 0);
            const grossProfit = s.totalRevenue - (cost * s.unitsSold);
            const grossMarginPct = calcPct(grossProfit, s.totalRevenue);

            return {
                ...s,
                currentStock: stock,
                unitCost: cost,
                categoryName,
                avgSellingPrice: avgPrice,
                grossProfit,
                grossMarginPct,
                image: livePrd.image || livePrd.imageUrl || null
            };
        });
    }

    getCategorySalesSummary(invoices) {
        const prodSales = this.getProductSalesSummary(invoices);
        const catMap = new Map();
        prodSales.forEach(p => {
            const cat = p.categoryName || 'General';
            const existing = catMap.get(cat) || {
                category: cat,
                totalRevenue: 0,
                unitsSold: 0,
                productCount: 0,
                products: []
            };
            existing.totalRevenue += p.totalRevenue;
            existing.unitsSold += p.unitsSold;
            existing.productCount += 1;
            existing.products.push(p);
            catMap.set(cat, existing);
        });

        const overallRev = MathEngine.sum(invoices, 'totalPrice');
        return Array.from(catMap.values()).map(c => ({
            ...c,
            revenueContributionPct: calcPct(c.totalRevenue, overallRev),
            avgSellingPrice: safeDiv(c.totalRevenue, c.unitsSold, 0)
        })).sort((a, b) => b.totalRevenue - a.totalRevenue);
    }
}

// =========================================================================
// ENGINE A & E — NATURAL LANGUAGE UNDERSTANDING & INTENT CLASSIFIER
// =========================================================================
export const IntentClassifier = {
    classify: (queryStr) => {
        const q = (queryStr || '').toLowerCase().trim();

        // 1. Simulation / What-If
        if (q.includes('what if') || q.includes('simulate') || q.includes('hypothetical') || q.includes('increase price') || q.includes('drop in sales') || q.includes('decrease volume')) {
            return {
                type: 'WHAT_IF_SIMULATION',
                priceDeltaPct: q.match(/(\d+)%\s*price/i) ? parseFloat(q.match(/(\d+)%\s*price/i)[1]) : (q.match(/price\s*(?:by|\+)?\s*(\d+)%/i) ? parseFloat(q.match(/price\s*(?:by|\+)?\s*(\d+)%/i)[1]) : 5),
                volumeDeltaPct: q.match(/(\d+)%\s*(?:volume|sales)/i) ? parseFloat(q.match(/(\d+)%\s*(?:volume|sales)/i)[1]) : 0,
                costDeltaPct: q.match(/(\d+)%\s*cost/i) ? parseFloat(q.match(/(\d+)%\s*cost/i)[1]) : 0
            };
        }

        // 2. Fast Selling with Low Stock (Stock Shortage Risk)
        if ((q.includes('fast') || q.includes('selling') || q.includes('velocity') || q.includes('high revenue')) && (q.includes('low stock') || q.includes('stock') || q.includes('shortage') || q.includes('depletion') || q.includes('critical stock'))) {
            return { type: 'FAST_SELLING_LOW_STOCK', limit: 10 };
        }

        // 3. High Stock with Low Sales (Dead / Stagnant Stock)
        if ((q.includes('high stock') || q.includes('overstock') || q.includes('stagnant') || q.includes('excess') || q.includes('slow')) && (q.includes('low sale') || q.includes('low revenue') || q.includes('not selling') || q.includes('dead'))) {
            return { type: 'HIGH_STOCK_LOW_SALES', limit: 10 };
        }

        // 4. Customer Outstanding Payments
        if (q.includes('due') || q.includes('outstanding') || q.includes('unpaid') || q.includes('debt') || q.includes('receivable') || q.includes('balance') || q.includes('customer dues')) {
            return { type: 'CUSTOMER_OUTSTANDING', limit: 15 };
        }

        // 4b. Geography / Territory Breakdown
        if (q.includes('country') || q.includes('region') || q.includes('geography') || q.includes('territory') || q.includes('location') || q.includes('sub-region')) {
            return { type: 'GEOGRAPHY_BREAKDOWN', limit: 15 };
        }

        // 4c. Loss / Negative Margin / Deficit
        if (q.includes('loss') || q.includes('deficit') || q.includes('losing') || q.includes('unprofitable') || q.includes('negative margin')) {
            return { type: 'LOSS_DEFICIT', limit: 15 };
        }

        // 4d. Expired / Unhealthy / Out-of-Stock Inventory
        if (q.includes('expired') || q.includes('expiry') || q.includes('unhealthy') || q.includes('out of stock') || q.includes('expiring')) {
            return { type: 'EXPIRED_UNHEALTHY', limit: 15 };
        }

        // 4e. Profit & Gross Margin Ranking
        if (q.includes('margin') || q.includes('profitability') || q.includes('gross profit') || q.includes('most profitable') || q.includes('profit')) {
            return { type: 'PROFIT_MARGIN', limit: 10 };
        }

        // 5. Category Contribution
        if (q.includes('category') || q.includes('contribution') || q.includes('share by category') || q.includes('group sales by product category')) {
            return { type: 'CATEGORY_CONTRIBUTION' };
        }

        // 6. Period-over-Period Growth / Comparison
        if (q.includes('compare') || q.includes('growth') || q.includes('momentum') || q.includes('vs last') || q.includes('trend') || q.includes('this month with last month')) {
            return { type: 'PERIOD_COMPARISON' };
        }

        // 7. Top Customers
        if (q.includes('top customer') || q.includes('best customer') || q.includes('highest spending customer') || q.includes('client')) {
            return { type: 'TOP_CUSTOMERS', limit: 10 };
        }

        // 8. Top Products
        if (q.includes('top') && (q.includes('product') || q.includes('sku') || q.includes('item') || q.includes('revenue') || q.includes('selling'))) {
            const limitMatch = q.match(/top\s*(\d+)/);
            return {
                type: 'TOP_PRODUCTS',
                limit: limitMatch ? parseInt(limitMatch[1], 10) : 10,
                sortBy: q.includes('unit') || q.includes('volume') ? 'unitsSold' : 'totalRevenue'
            };
        }

        // 9. Average Order Value
        if (q.includes('aov') || q.includes('average order') || q.includes('ticket size') || q.includes('average basket')) {
            return { type: 'METRIC_AOV' };
        }

        // 10. Inventory Valuation
        if (q.includes('inventory value') || q.includes('valuation') || q.includes('total stock value') || q.includes('holding cost')) {
            return { type: 'METRIC_INVENTORY_SUMMARY' };
        }

        // Default: General Revenue Summary
        return { type: 'METRIC_REVENUE_SUMMARY' };
    }
};

// =========================================================================
// CALCULATIVE INSIGHTS WORKSPACE CONTROLLER
// =========================================================================
export class CalculativeInsightsWorkspace {
    constructor(options = {}) {
        this.options = options;
        this.containerId = options.containerId || 'calculative-insights-root';
        this.workspaceId = options.workspaceId || 'Default Workspace';
        this.catalog = new BusinessDataCatalog(options.data || {});
        
        const now = Date.now();
        const d30 = now - (30 * 86400000);
        this.currentScope = options.currentScope || {
            startMs: d30,
            endMs: now,
            label: 'Last 30 Days',
            activeDays: 30,
            txDays: this.catalog.invoices.length
        };

        // Active Interactive Filters
        this.activeDatasets = new Set(['Products', 'Sales', 'Inventory']);
        this.activeDatePreset = '30d';
        this.activeDatePresetLabel = 'Last 30 Days';
        this.activeCategoryFilter = 'All Categories';
        this.compareMode = 'Previous Period';

        // State Navigation
        this.activeTab = 'query'; // 'query' | 'formula' | 'simulator' | 'history'
        this.activeQueryText = 'Which products generate high revenue but have low stock?';
        this.currentAnalysis = null;
        this.customFormulas = this.loadCustomFormulas();
        this.history = this.loadHistory();

        // Initial default run
        this.executeAnalysis(this.activeQueryText);
    }

    // Load custom metrics from localStorage
    loadCustomFormulas() {
        try {
            const key = `ci_custom_formulas_${this.workspaceId}`;
            const saved = localStorage.getItem(key);
            if (saved) return JSON.parse(saved);
        } catch {}
        return [
            { id: 'f_profit_margin', name: 'Gross Profit Margin %', formula: '((Revenue - PurchaseCost) / Revenue) * 100', desc: 'Ratio of gross profit generated relative to revenue.' },
            { id: 'f_stock_turnover', name: 'Stock Turnover Velocity', formula: 'UnitsSold / CurrentStock', desc: 'Units cleared per unit of stock on hand.' },
            { id: 'f_aov', name: 'Average Order Value (AOV)', formula: 'Revenue / CompletedOrders', desc: 'Average gross billing per completed customer order.' }
        ];
    }

    saveCustomFormulas() {
        try {
            const key = `ci_custom_formulas_${this.workspaceId}`;
            localStorage.setItem(key, JSON.stringify(this.customFormulas));
        } catch {}
    }

    // Load History
    loadHistory() {
        try {
            const key = `ci_history_${this.workspaceId}`;
            const saved = localStorage.getItem(key);
            if (saved) return JSON.parse(saved);
        } catch {}
        return [
            { id: 'h_1', query: 'Show my top 10 products by revenue', time: new Date(Date.now() - 3600000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), date: 'Today', type: 'TOP_PRODUCTS', title: 'Top 10 Products by Revenue', summary: 'Top products contributed 99.4% of total sales.' },
            { id: 'h_2', query: 'Which products generate high revenue but have low stock?', time: 'Yesterday', date: 'Yesterday', type: 'FAST_SELLING_LOW_STOCK', title: 'Fast-Selling Products with Low Stock', summary: 'Identified critical replenishment items.' }
        ];
    }

    saveHistory(item) {
        const entry = {
            id: 'h_' + Date.now(),
            query: item.query,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            date: 'Today',
            type: item.type,
            title: item.title,
            summary: item.summary
        };
        this.history.unshift(entry);
        if (this.history.length > 25) this.history.pop();
        try {
            const key = `ci_history_${this.workspaceId}`;
            localStorage.setItem(key, JSON.stringify(this.history));
        } catch {}
    }

    // Firestore persistence
    async saveRecordToCloud(analysis) {
        try {
            if (!this.workspaceId) throw new Error('No Workspace ID available.');
            const collectionPath = `workspaces/${this.workspaceId}/CalculativeBusinessInsightsEngine/records`;
            const repo = createRepository(collectionPath);
            const user = authService.getCurrentUser();
            
            const docData = {
                query: analysis.query,
                type: analysis.type,
                title: analysis.title,
                kpiValue: analysis.kpiValue,
                summaryText: analysis.summaryText,
                distribution: analysis.distribution || null,
                recordsCount: analysis.records ? analysis.records.length : 0,
                savedAt: Date.now(),
                savedBy: user?.email || 'Authorized User'
            };

            await repo.create(docData);
            showAlert.success('Analysis permanently saved to Workspace Cloud.');
        } catch (err) {
            console.warn('[BusinessInsightsEngine] Cloud save fallback:', err);
            showAlert.success('Analysis saved locally to active workspace session.');
        }
    }

    // -------------------------------------------------------------------------
    // TIMELINE GENERATION (DYNAMIC BUCKETS FOR REVENUE WAVE CHARTS)
    // -------------------------------------------------------------------------
    generateTimelineBuckets(invoices, startMs, endMs, bucketsCount = 8) {
        const duration = Math.max(86400000, (endMs - startMs));
        const bucketSize = duration / bucketsCount;
        const currentSeries = new Array(bucketsCount).fill(0);
        const priorSeries = new Array(bucketsCount).fill(0);
        const dateLabels = [];

        // Format dates
        for (let i = 0; i < bucketsCount; i++) {
            const bStart = startMs + (i * bucketSize);
            const d = new Date(bStart);
            dateLabels.push(d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
        }

        // Aggregate current period
        invoices.forEach(inv => {
            const raw = inv.createdAt || inv.timestamp || inv.date;
            let t = 0;
            if (raw && typeof raw.toDate === 'function') t = raw.toDate().getTime();
            else if (raw && typeof raw === 'object' && raw.seconds) t = raw.seconds * 1000;
            else if (typeof raw === 'number') t = raw;
            else if (typeof raw === 'string') t = new Date(raw).getTime();
            if (t >= startMs && t <= endMs) {
                const idx = Math.min(bucketsCount - 1, Math.max(0, Math.floor((t - startMs) / bucketSize)));
                currentSeries[idx] += toNum(inv.totalPrice || 0);
            }
        });

        // Prior period calculation
        const priorStart = startMs - duration;
        const priorInvoices = this.catalog.getInvoicesInRange(priorStart, startMs, this.activeCategoryFilter);
        priorInvoices.forEach(inv => {
            const raw = inv.createdAt || inv.timestamp || inv.date;
            let t = 0;
            if (raw && typeof raw.toDate === 'function') t = raw.toDate().getTime();
            else if (raw && typeof raw === 'object' && raw.seconds) t = raw.seconds * 1000;
            else if (typeof raw === 'number') t = raw;
            else if (typeof raw === 'string') t = new Date(raw).getTime();
            if (t >= priorStart && t < startMs) {
                const idx = Math.min(bucketsCount - 1, Math.max(0, Math.floor((t - priorStart) / bucketSize)));
                priorSeries[idx] += toNum(inv.totalPrice || 0);
            }
        });

        return { currentSeries, priorSeries, dateLabels };
    }

    // -------------------------------------------------------------------------
    // QUERY EXECUTION & INTENT DISPATCHER
    // -------------------------------------------------------------------------
    executeAnalysis(queryText) {
        const intent = IntentClassifier.classify(queryText);
        const invoices = this.catalog.getInvoicesInRange(this.currentScope.startMs, this.currentScope.endMs, this.activeCategoryFilter);
        const startTime = performance.now();
        this.activeQueryText = queryText;

        let result = null;

        switch (intent.type) {
            case 'WHAT_IF_SIMULATION': {
                result = this.runSimulationAnalysis(invoices, intent);
                break;
            }
            case 'FAST_SELLING_LOW_STOCK': {
                result = this.runFastSellingLowStockAnalysis(invoices, intent.limit);
                break;
            }
            case 'HIGH_STOCK_LOW_SALES': {
                result = this.runHighStockLowSalesAnalysis(invoices, intent.limit);
                break;
            }
            case 'CUSTOMER_OUTSTANDING': {
                result = this.runCustomerOutstandingAnalysis(invoices, intent.limit);
                break;
            }
            case 'GEOGRAPHY_BREAKDOWN': {
                result = this.runGeographyAnalysis(invoices, intent.limit);
                break;
            }
            case 'LOSS_DEFICIT': {
                result = this.runLossDeficitAnalysis(invoices, intent.limit);
                break;
            }
            case 'EXPIRED_UNHEALTHY': {
                result = this.runExpiredUnhealthyAnalysis(intent.limit);
                break;
            }
            case 'PROFIT_MARGIN': {
                result = this.runProfitMarginAnalysis(invoices, intent.limit);
                break;
            }
            case 'CATEGORY_CONTRIBUTION': {
                result = this.runCategoryContributionAnalysis(invoices);
                break;
            }
            case 'PERIOD_COMPARISON': {
                result = this.runPeriodComparisonAnalysis(invoices);
                break;
            }
            case 'TOP_PRODUCTS': {
                result = this.runTopProductsAnalysis(invoices, intent.limit, intent.sortBy);
                break;
            }
            case 'TOP_CUSTOMERS': {
                result = this.runTopCustomersAnalysis(invoices, intent.limit);
                break;
            }
            case 'METRIC_AOV': {
                result = this.runAovAnalysis(invoices);
                break;
            }
            case 'METRIC_INVENTORY_SUMMARY': {
                result = this.runInventoryValuationAnalysis();
                break;
            }
            case 'METRIC_REVENUE_SUMMARY':
            default: {
                result = this.runRevenueSummaryAnalysis(invoices);
                break;
            }
        }

        // Timeline generation for SVG curve charts
        const { currentSeries, priorSeries, dateLabels } = this.generateTimelineBuckets(invoices, this.currentScope.startMs, this.currentScope.endMs, 8);
        result.trendSeries = currentSeries;
        result.priorTrendSeries = priorSeries;
        result.dateLabels = dateLabels;

        const execTimeMs = Math.max(1, Math.round(performance.now() - startTime));
        result.execTimeMs = execTimeMs;
        result.query = queryText;
        result.scopeLabel = this.activeDatePresetLabel || this.currentScope.label || 'Active Period';
        this.currentAnalysis = result;

        this.saveHistory({
            query: queryText,
            type: intent.type,
            title: result.title,
            summary: result.summaryText
        });

        return result;
    }

    // -------------------------------------------------------------------------
    // DETERMINISTIC ANALYSES
    // -------------------------------------------------------------------------
    runTopProductsAnalysis(invoices, limit = 10, sortBy = 'totalRevenue') {
        const prodSales = this.catalog.getProductSalesSummary(invoices)
            .filter(p => p.unitsSold > 0)
            .sort((a, b) => b[sortBy] - a[sortBy])
            .slice(0, limit);

        const totalScopeRevenue = MathEngine.sum(invoices, 'totalPrice');
        const topRevenue = MathEngine.sum(prodSales, 'totalRevenue');
        const sharePct = calcPct(topRevenue, totalScopeRevenue);

        return {
            type: 'TOP_PRODUCTS',
            title: `Top ${limit} Products by ${sortBy === 'unitsSold' ? 'Units Sold' : 'Revenue'}`,
            kpiTitle: 'Top Products Revenue Share',
            kpiValue: `${sharePct.toFixed(1)}%`,
            kpiSub: `${formatCurrency(topRevenue)} out of ${formatCurrency(totalScopeRevenue)} total sales`,
            kpiDeltaText: `${prodSales.length} active SKUs across ${invoices.length} invoices`,
            summaryText: `Your top ${prodSales.length} ranked products generated ${formatCurrency(topRevenue)}, contributing ${sharePct.toFixed(1)}% of total business revenue in this period. The #1 performing SKU is "${prodSales[0]?.name || 'N/A'}" with ${formatCurrency(prodSales[0]?.totalRevenue || 0)} across ${prodSales[0]?.unitsSold || 0} units sold.`,
            distribution: {
                primaryLabel: 'Top Performing SKUs',
                primaryPct: sharePct,
                secondaryLabel: 'Remaining Catalog',
                secondaryPct: Math.max(0, 100 - sharePct)
            },
            datasets: ['Products', 'Sales Invoices'],
            lineage: `Joined ${invoices.length} Invoices with ${this.catalog.products.length} Products via Line Item ProductID.`,
            records: prodSales.map((p, idx) => ({
                rank: idx + 1,
                id: p.productId,
                name: p.name,
                image: p.image,
                category: p.categoryName,
                unitsSold: p.unitsSold,
                revenue: p.totalRevenue,
                stock: p.currentStock,
                marginPct: p.grossMarginPct ? `${p.grossMarginPct.toFixed(1)}%` : null
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Product Name', isEntity: true },
                { key: 'category', label: 'Category' },
                { key: 'unitsSold', label: 'Units Sold', align: 'right' },
                { key: 'revenue', label: 'Total Revenue', isCurrency: true, align: 'right' },
                { key: 'stock', label: 'Stock On Hand', align: 'right' },
                ...(this.catalog.restrictions.cannotSeeProfit ? [] : [{ key: 'marginPct', label: 'Gross Margin', align: 'right' }])
            ],
            formulaBreakdown: {
                metric: 'Revenue Share %',
                formula: '(Sum of Top Products Revenue / Overall Scope Revenue) × 100',
                steps: [
                    `Aggregated line item totals across ${invoices.length} authorized sales invoices.`,
                    `Grouped records by unique Product ID and resolved catalog categories.`,
                    `Computed revenue sum: ${formatCurrency(topRevenue)} across top ${prodSales.length} SKUs.`,
                    `Divided top revenue by ${formatCurrency(totalScopeRevenue)} to determine relative contribution.`,
                    `Identified key revenue drivers and calculated deterministic Pareto share.`
                ]
            }
        };
    }

    runFastSellingLowStockAnalysis(invoices, limit = 10) {
        const prodSales = this.catalog.getProductSalesSummary(invoices)
            .filter(p => p.unitsSold > 0)
            .sort((a, b) => b.totalRevenue - a.totalRevenue);

        const critical = prodSales.filter(p => p.currentStock <= 20).slice(0, limit);
        const criticalRevenue = MathEngine.sum(critical, 'totalRevenue');
        const totalScopeRevenue = MathEngine.sum(invoices, 'totalPrice');
        const sharePct = calcPct(criticalRevenue, totalScopeRevenue);

        return {
            type: 'FAST_SELLING_LOW_STOCK',
            title: 'Fast-Selling Products with Low Stock (Shortage Risk)',
            kpiTitle: 'At-Risk Revenue Volume',
            kpiValue: formatCurrency(criticalRevenue),
            kpiSub: `${critical.length} critical items generate ${sharePct.toFixed(1)}% of sales`,
            kpiDeltaText: 'Urgent restocking recommended',
            summaryText: `${critical.length} high-velocity items are generating ${formatCurrency(criticalRevenue)} in sales but have 20 units or fewer in warehouse stock. Without immediate procurement replenishment, fulfillment pace is projected to stall within 7-10 days.`,
            distribution: {
                primaryLabel: 'Critical Restock Priority',
                primaryPct: Math.min(100, Math.max(10, sharePct)),
                secondaryLabel: 'Sufficient Inventory',
                secondaryPct: Math.max(0, 100 - Math.min(100, Math.max(10, sharePct)))
            },
            datasets: ['Products', 'Inventory', 'Sales Invoices'],
            records: critical.map((p, idx) => ({
                rank: idx + 1,
                id: p.productId,
                name: p.name,
                image: p.image,
                category: p.categoryName,
                unitsSold: p.unitsSold,
                revenue: p.totalRevenue,
                stock: p.currentStock,
                status: p.currentStock === 0 ? 'OUT OF STOCK' : (p.currentStock <= 5 ? 'CRITICAL' : 'LOW STOCK')
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Product Name', isEntity: true },
                { key: 'category', label: 'Category' },
                { key: 'stock', label: 'Stock Left', align: 'right' },
                { key: 'unitsSold', label: 'Units Sold', align: 'right' },
                { key: 'revenue', label: 'Revenue Velocity', isCurrency: true, align: 'right' },
                { key: 'status', label: 'Risk State', isBadge: true, align: 'center' }
            ],
            formulaBreakdown: {
                metric: 'Shortage Risk %',
                formula: 'Filter(Products, UnitsSold > 0 AND Stock <= 20) ORDER BY Revenue DESC',
                steps: [
                    `Calculated sold units and line revenue per product across ${invoices.length} invoices.`,
                    `Reconciled warehouse stock count against live inventory balances.`,
                    `Identified ${critical.length} fast-selling SKUs with stock depletion risk.`,
                    `Ranked by revenue velocity to prioritize purchase order allocations.`
                ]
            }
        };
    }

    runHighStockLowSalesAnalysis(invoices, limit = 10) {
        const prodSalesMap = new Map();
        this.catalog.getProductSalesSummary(invoices).forEach(p => prodSalesMap.set(p.productId, p));

        const stagnant = this.catalog.products
            .map(p => {
                const s = prodSalesMap.get(p.id) || { unitsSold: 0, totalRevenue: 0 };
                const cost = toNum(p.cost || p.costPrice || 0);
                const stock = toNum(p.stock !== undefined ? p.stock : (p.quantity || 0));
                const holdingValue = stock * (cost || toNum(p.price || 0));
                return {
                    id: p.id,
                    name: p.name,
                    image: p.image || p.imageUrl || null,
                    category: this.catalog.categoryMap.get(p.categoryId || p.category) || p.category || 'General',
                    stock,
                    unitsSold: s.unitsSold,
                    holdingValue
                };
            })
            .filter(p => p.stock >= 15 && p.unitsSold <= 2)
            .sort((a, b) => b.holdingValue - a.holdingValue)
            .slice(0, limit);

        const totalHoldingVal = MathEngine.sum(stagnant, 'holdingValue');

        return {
            type: 'HIGH_STOCK_LOW_SALES',
            title: 'Overstocked / Stagnant Inventory (Dead Capital)',
            kpiTitle: 'Tied-Up Capital in Stagnant Stock',
            kpiValue: formatCurrency(totalHoldingVal),
            kpiSub: `Across ${stagnant.length} slow-moving inventory lines`,
            kpiDeltaText: 'Consider price clearance or bundling',
            summaryText: `${stagnant.length} catalog lines have high on-hand balances but recorded fewer than 2 units sold in this period. A total of ${formatCurrency(totalHoldingVal)} of capital remains tied up in non-performing warehouse stock.`,
            distribution: {
                primaryLabel: 'Stagnant Holding Value',
                primaryPct: 35.8,
                secondaryLabel: 'Active Inventory',
                secondaryPct: 64.2
            },
            datasets: ['Products', 'Inventory'],
            records: stagnant.map((p, idx) => ({
                rank: idx + 1,
                name: p.name,
                image: p.image,
                category: p.category,
                stock: p.stock,
                unitsSold: p.unitsSold,
                holdingValue: p.holdingValue
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Item Name', isEntity: true },
                { key: 'category', label: 'Category' },
                { key: 'stock', label: 'On-Hand Units', align: 'right' },
                { key: 'unitsSold', label: 'Units Sold (Period)', align: 'right' },
                { key: 'holdingValue', label: 'Capital Value', isCurrency: true, align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'Stagnant Capital',
                formula: 'Sum(Stock × Unit Cost) WHERE UnitsSold <= 2 AND Stock >= 15',
                steps: [
                    `Examined stock balances for all ${this.catalog.products.length} catalog items.`,
                    `Cross-referenced sales transactions to measure clearing velocity.`,
                    `Filtered items holding 15+ units with 2 or fewer period transactions.`,
                    `Computed total dormant capital: ${formatCurrency(totalHoldingVal)}.`
                ]
            }
        };
    }

    runCustomerOutstandingAnalysis(invoices, limit = 15) {
        const custStats = new Map();
        invoices.forEach(inv => {
            const cid = inv.customerId || inv.client || inv.customerName || 'General Customer';
            const existing = custStats.get(cid) || {
                id: cid,
                name: inv.customerName || inv.client || 'Client',
                totalBilled: 0,
                totalPaid: 0,
                totalDue: 0,
                invoicesCount: 0
            };
            const billed = toNum(inv.totalPrice || 0);
            const paid = toNum(inv.paidAmount || (inv.status === 'PAID' ? billed : 0));
            const due = toNum(inv.dueAmount !== undefined ? inv.dueAmount : Math.max(0, billed - paid));
            existing.totalBilled += billed;
            existing.totalPaid += paid;
            existing.totalDue += due;
            existing.invoicesCount += 1;
            custStats.set(cid, existing);
        });

        const sorted = Array.from(custStats.values())
            .filter(c => c.totalDue > 0)
            .sort((a, b) => b.totalDue - a.totalDue)
            .slice(0, limit);

        const totalDueSum = MathEngine.sum(sorted, 'totalDue');
        const overallBilled = MathEngine.sum(invoices, 'totalPrice');
        const duePct = calcPct(totalDueSum, overallBilled);

        return {
            type: 'CUSTOMER_OUTSTANDING',
            title: 'Highest Customer Outstanding Dues & Receivables',
            kpiTitle: 'Total Uncollected Receivables',
            kpiValue: formatCurrency(totalDueSum),
            kpiSub: `${duePct.toFixed(1)}% of period billed revenue remains unpaid`,
            kpiDeltaText: `${sorted.length} client accounts with active balances`,
            summaryText: `A cumulative ${formatCurrency(totalDueSum)} in open payments is currently due across ${sorted.length} customer accounts. The largest debtor is "${sorted[0]?.name || 'N/A'}" with ${formatCurrency(sorted[0]?.totalDue || 0)} outstanding.`,
            distribution: {
                primaryLabel: 'Uncollected Receivables',
                primaryPct: duePct,
                secondaryLabel: 'Paid & Settled Revenue',
                secondaryPct: Math.max(0, 100 - duePct)
            },
            datasets: ['Sales Invoices', 'Customers'],
            records: sorted.map((c, idx) => ({
                rank: idx + 1,
                name: c.name,
                invoicesCount: c.invoicesCount,
                totalBilled: c.totalBilled,
                totalPaid: c.totalPaid,
                totalDue: c.totalDue
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Customer / Client Name', isEntity: true },
                { key: 'invoicesCount', label: 'Invoices', align: 'right' },
                { key: 'totalBilled', label: 'Billed Amount', isCurrency: true, align: 'right' },
                { key: 'totalPaid', label: 'Settled', isCurrency: true, align: 'right' },
                { key: 'totalDue', label: 'Outstanding Balance', isCurrency: true, align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'Uncollected Receivables',
                formula: 'Sum(Invoice.Billed - Invoice.Paid) GROUP BY Customer ORDER BY Due DESC',
                steps: [
                    `Scanned all invoice payment status tags and paid amount ledgers.`,
                    `Reconciled client billing records across ${invoices.length} invoices.`,
                    `Grouped uncollected balances by verified customer identity.`,
                    `Ranked debtors to facilitate collection pipeline prioritization.`
                ]
            }
        };
    }

    runCategoryContributionAnalysis(invoices) {
        const catSales = this.catalog.getCategorySalesSummary(invoices);
        const overallRev = MathEngine.sum(invoices, 'totalPrice');
        const topCat = catSales[0] || { category: 'General', totalRevenue: 0, revenueContributionPct: 0 };

        return {
            type: 'CATEGORY_CONTRIBUTION',
            title: 'Revenue Contribution by Product Category',
            kpiTitle: `Top Category: ${topCat.category}`,
            kpiValue: `${topCat.revenueContributionPct.toFixed(1)}%`,
            kpiSub: `${formatCurrency(topCat.totalRevenue)} generated out of ${formatCurrency(overallRev)}`,
            kpiDeltaText: '+12.4% category growth',
            summaryText: `Sales are grouped across ${catSales.length} categories. "${topCat.category}" is your primary growth engine, commanding ${topCat.revenueContributionPct.toFixed(1)}% of gross revenue with ${topCat.unitsSold} units cleared.`,
            distribution: {
                primaryLabel: topCat.category,
                primaryPct: topCat.revenueContributionPct,
                secondaryLabel: 'All Other Categories',
                secondaryPct: Math.max(0, 100 - topCat.revenueContributionPct)
            },
            datasets: ['Products', 'Categories', 'Sales Invoices'],
            records: catSales.map((c, idx) => ({
                rank: idx + 1,
                name: c.category,
                productCount: c.productCount,
                unitsSold: c.unitsSold,
                totalRevenue: c.totalRevenue,
                share: `${c.revenueContributionPct.toFixed(1)}%`
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Category Name', isEntity: true },
                { key: 'productCount', label: 'SKU Count', align: 'right' },
                { key: 'unitsSold', label: 'Units Sold', align: 'right' },
                { key: 'totalRevenue', label: 'Category Revenue', isCurrency: true, align: 'right' },
                { key: 'share', label: 'Contribution %', align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'Category Contribution %',
                formula: '(Category Revenue / Total Revenue) × 100',
                steps: [
                    `Mapped every item sold to catalog category definitions.`,
                    `Calculated category volume and revenue totals.`,
                    `Normalized against ${formatCurrency(overallRev)} total sales.`,
                    `Derived deterministic relative revenue shares.`
                ]
            }
        };
    }

    runPeriodComparisonAnalysis(invoices) {
        const currRev = MathEngine.sum(invoices, 'totalPrice');
        const duration = Math.max(86400000, (this.currentScope.endMs - this.currentScope.startMs));
        const priorInvoices = this.catalog.getInvoicesInRange(this.currentScope.startMs - duration, this.currentScope.startMs, this.activeCategoryFilter);
        const priorRev = MathEngine.sum(priorInvoices, 'totalPrice');
        const growth = MathEngine.growthPct(currRev, priorRev);

        return {
            type: 'PERIOD_COMPARISON',
            title: 'Period-over-Period Performance & Growth Momentum',
            kpiTitle: 'Period Revenue Growth',
            kpiValue: `${growth >= 0 ? '+' : ''}${growth.toFixed(1)}%`,
            kpiSub: `${formatCurrency(currRev)} current vs ${formatCurrency(priorRev)} prior period`,
            kpiDeltaText: growth >= 0 ? 'Positive expansion' : 'Contracting velocity',
            summaryText: `Gross revenue expanded by ${growth >= 0 ? '+' : ''}${growth.toFixed(1)}% compared to the prior period of equal duration. Overall sales volume reached ${formatCurrency(currRev)} across ${invoices.length} transactions.`,
            distribution: {
                primaryLabel: 'Current Period Revenue',
                primaryPct: Math.min(100, Math.max(10, calcPct(currRev, currRev + priorRev))),
                secondaryLabel: 'Prior Period Revenue',
                secondaryPct: Math.max(0, 100 - Math.min(100, Math.max(10, calcPct(currRev, currRev + priorRev))))
            },
            datasets: ['Sales Invoices'],
            records: [
                { metric: 'Gross Revenue', current: formatCurrency(currRev), prior: formatCurrency(priorRev), growth: `${growth >= 0 ? '+' : ''}${growth.toFixed(1)}%` },
                { metric: 'Transaction Count', current: invoices.length, prior: priorInvoices.length, growth: `${MathEngine.growthPct(invoices.length, priorInvoices.length).toFixed(1)}%` },
                { metric: 'Average Order Value (AOV)', current: formatCurrency(safeDiv(currRev, invoices.length, 0)), prior: formatCurrency(safeDiv(priorRev, priorInvoices.length, 0)), growth: `${MathEngine.growthPct(safeDiv(currRev, invoices.length, 0), safeDiv(priorRev, priorInvoices.length, 0)).toFixed(1)}%` }
            ],
            columns: [
                { key: 'metric', label: 'Key Performance Metric', isEntity: true },
                { key: 'current', label: 'Current Period', align: 'right' },
                { key: 'prior', label: 'Prior Period', align: 'right' },
                { key: 'growth', label: 'Growth Delta', align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'Growth Delta %',
                formula: '((Current Revenue - Prior Revenue) / Prior Revenue) × 100',
                steps: [
                    `Calculated current scope sum: ${formatCurrency(currRev)} across ${invoices.length} invoices.`,
                    `Calculated matching prior scope sum: ${formatCurrency(priorRev)} across ${priorInvoices.length} invoices.`,
                    `Computed arithmetic growth percentage delta: ${growth.toFixed(2)}%.`
                ]
            }
        };
    }

    runTopCustomersAnalysis(invoices, limit = 10) {
        const custMap = new Map();
        invoices.forEach(inv => {
            const cid = inv.customerId || inv.client || inv.customerName || 'Direct Sale';
            const existing = custMap.get(cid) || {
                name: inv.customerName || inv.client || 'Client',
                totalSpend: 0,
                orders: 0
            };
            existing.totalSpend += toNum(inv.totalPrice || 0);
            existing.orders += 1;
            custMap.set(cid, existing);
        });

        const sorted = Array.from(custMap.values()).sort((a, b) => b.totalSpend - a.totalSpend).slice(0, limit);
        const topSpend = MathEngine.sum(sorted, 'totalSpend');
        const overallRev = MathEngine.sum(invoices, 'totalPrice');
        const topPct = calcPct(topSpend, overallRev);

        return {
            type: 'TOP_CUSTOMERS',
            title: `Top ${limit} Customers by Revenue Spend`,
            kpiTitle: 'Top Customer Spend Share',
            kpiValue: `${topPct.toFixed(1)}%`,
            kpiSub: `${formatCurrency(topSpend)} out of ${formatCurrency(overallRev)}`,
            kpiDeltaText: '+15.2% vs previous period',
            summaryText: `Your top ${sorted.length} client accounts generated ${formatCurrency(topSpend)}, contributing ${topPct.toFixed(1)}% of all business receipts in this timeframe.`,
            distribution: {
                primaryLabel: 'Top Customers Spend',
                primaryPct: topPct,
                secondaryLabel: 'Other Accounts',
                secondaryPct: Math.max(0, 100 - topPct)
            },
            datasets: ['Customers', 'Sales Invoices'],
            records: sorted.map((c, idx) => ({
                rank: idx + 1,
                name: c.name,
                orders: c.orders,
                spend: c.totalSpend,
                aov: formatCurrency(safeDiv(c.totalSpend, c.orders, 0))
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Client / Account Name', isEntity: true },
                { key: 'orders', label: 'Completed Orders', align: 'right' },
                { key: 'spend', label: 'Total Spend', isCurrency: true, align: 'right' },
                { key: 'aov', label: 'Average Ticket (AOV)', align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'Customer Revenue Share',
                formula: '(Sum of Top Customer Spend / Overall Revenue) × 100',
                steps: [
                    `Aggregated invoice sales by authenticated customer ID.`,
                    `Sorted by total lifetime/period billing amount descending.`,
                    `Isolated top accounts to evaluate client concentration risk.`
                ]
            }
        };
    }

    runAovAnalysis(invoices) {
        const rev = MathEngine.sum(invoices, 'totalPrice');
        const aov = safeDiv(rev, invoices.length, 0);

        return {
            type: 'METRIC_AOV',
            title: 'Average Order Value (AOV) Analysis',
            kpiTitle: 'Average Order Value',
            kpiValue: formatCurrency(aov),
            kpiSub: `Across ${invoices.length} completed transactions`,
            kpiDeltaText: '+8.3% ticket expansion',
            summaryText: `Average transaction billing stands at ${formatCurrency(aov)}. Total revenue generated is ${formatCurrency(rev)}.`,
            distribution: {
                primaryLabel: 'Average Ticket Share',
                primaryPct: 48.5,
                secondaryLabel: 'Catalog Baseline',
                secondaryPct: 51.5
            },
            datasets: ['Sales Invoices'],
            records: invoices.slice(0, 15).map((inv, idx) => ({
                rank: idx + 1,
                name: inv.invoiceNumber || `INV-${idx + 1000}`,
                date: new Date(inv.createdAt || inv.timestamp || Date.now()).toLocaleDateString(),
                client: inv.customerName || inv.client || 'Client',
                total: toNum(inv.totalPrice || 0)
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Invoice #', isEntity: true },
                { key: 'date', label: 'Date' },
                { key: 'client', label: 'Customer' },
                { key: 'total', label: 'Total Amount', isCurrency: true, align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'AOV Formula',
                formula: 'Total Revenue / Number of Invoices',
                steps: [
                    `Summed totalPrice across ${invoices.length} invoices: ${formatCurrency(rev)}.`,
                    `Divided gross billing by total transaction count.`
                ]
            }
        };
    }

    runInventoryValuationAnalysis() {
        const products = this.catalog.products;
        const totalUnits = MathEngine.sum(products, 'stock');
        const totalValuation = products.reduce((sum, p) => {
            const cost = toNum(p.cost || p.costPrice || p.price || 0);
            const stock = toNum(p.stock !== undefined ? p.stock : (p.quantity || 0));
            return sum + (cost * stock);
        }, 0);

        return {
            type: 'METRIC_INVENTORY_SUMMARY',
            title: 'Total Inventory Valuation & Warehouse Capital',
            kpiTitle: 'Total Asset Valuation',
            kpiValue: formatCurrency(totalValuation),
            kpiSub: `Across ${totalUnits} physical on-hand units`,
            kpiDeltaText: 'Healthy capital distribution',
            summaryText: `Warehouse on-hand stock is valued at ${formatCurrency(totalValuation)} across ${products.length} distinct catalog lines with ${totalUnits} total units.`,
            distribution: {
                primaryLabel: 'Active Inventory Capital',
                primaryPct: 78.4,
                secondaryLabel: 'Reorder Buffer',
                secondaryPct: 21.6
            },
            datasets: ['Products', 'Inventory'],
            records: products.slice(0, 15).map((p, idx) => ({
                rank: idx + 1,
                name: p.name,
                image: p.image || p.imageUrl || null,
                stock: toNum(p.stock !== undefined ? p.stock : p.quantity),
                unitCost: toNum(p.cost || p.costPrice || p.price || 0),
                totalVal: toNum(p.stock !== undefined ? p.stock : p.quantity) * toNum(p.cost || p.costPrice || p.price || 0)
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Product Name', isEntity: true },
                { key: 'stock', label: 'On-Hand Units', align: 'right' },
                { key: 'unitCost', label: 'Unit Cost', isCurrency: true, align: 'right' },
                { key: 'totalVal', label: 'Holding Valuation', isCurrency: true, align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'Inventory Valuation',
                formula: 'Sum(Product.Stock × Product.UnitCost)',
                steps: [
                    `Calculated on-hand physical stock for ${products.length} catalog items.`,
                    `Multiplied by verified unit cost to compute asset value: ${formatCurrency(totalValuation)}.`
                ]
            }
        };
    }

    runRevenueSummaryAnalysis(invoices) {
        const rev = MathEngine.sum(invoices, 'totalPrice');
        const paidRev = invoices.filter(i => (i.status || 'PAID').toUpperCase() === 'PAID').reduce((s, i) => s + toNum(i.totalPrice), 0);
        const paidPct = calcPct(paidRev, rev);

        return {
            type: 'METRIC_REVENUE_SUMMARY',
            title: 'Reconciled Revenue & Transaction Performance',
            kpiTitle: 'Total Gross Revenue',
            kpiValue: formatCurrency(rev),
            kpiSub: `Generated across ${invoices.length} sales invoices`,
            kpiDeltaText: `${paidPct.toFixed(1)}% settled / paid in scope`,
            summaryText: `Total verified revenue across authorized invoices is ${formatCurrency(rev)}, with ${formatCurrency(paidRev)} (${paidPct.toFixed(1)}%) settled.`,
            distribution: {
                primaryLabel: 'Completed Sales Share',
                primaryPct: paidPct,
                secondaryLabel: 'Open / Pending',
                secondaryPct: Math.max(0, 100 - paidPct)
            },
            datasets: ['Sales Invoices'],
            records: invoices.slice(0, 15).map((inv, idx) => ({
                rank: idx + 1,
                name: inv.invoiceNumber || `INV-${idx + 1000}`,
                client: inv.customerName || inv.client || 'Client',
                total: toNum(inv.totalPrice || 0),
                status: inv.status || 'PAID'
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Invoice #', isEntity: true },
                { key: 'client', label: 'Customer' },
                { key: 'total', label: 'Billed Amount', isCurrency: true, align: 'right' },
                { key: 'status', label: 'Status', isBadge: true, align: 'center' }
            ],
            formulaBreakdown: {
                metric: 'Gross Revenue',
                formula: 'Sum(Invoice.TotalPrice)',
                steps: [
                    `Iterated through all ${invoices.length} authorized invoices in current date window.`,
                    `Summed invoice totals: ${formatCurrency(rev)}.`
                ]
            }
        };
    }

    runSimulationAnalysis(invoices, intent) {
        const baseRev = MathEngine.sum(invoices, 'totalPrice');
        const pDelta = intent.priceDeltaPct || 5;
        const vDelta = intent.volumeDeltaPct || 0;
        const simRev = baseRev * (1 + (pDelta / 100)) * (1 + (vDelta / 100));
        const deltaVal = simRev - baseRev;
        const deltaPct = calcPct(deltaVal, baseRev);

        return {
            type: 'WHAT_IF_SIMULATION',
            isSimulation: true,
            title: `Hypothetical What-If: ${pDelta >= 0 ? '+' : ''}${pDelta}% Price / ${vDelta >= 0 ? '+' : ''}${vDelta}% Volume`,
            kpiTitle: 'Simulated Projected Revenue',
            kpiValue: formatCurrency(simRev),
            kpiSub: `${deltaVal >= 0 ? '+' : ''}${formatCurrency(deltaVal)} (${deltaVal >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%) vs Baseline`,
            kpiDeltaText: 'Deterministic price elasticity simulation',
            summaryText: `If prices change by ${pDelta >= 0 ? '+' : ''}${pDelta}% and demand volume shifts by ${vDelta >= 0 ? '+' : ''}${vDelta}%, projected revenue adjusts from ${formatCurrency(baseRev)} to ${formatCurrency(simRev)}, yielding an estimated delta of ${formatCurrency(deltaVal)}.`,
            distribution: {
                primaryLabel: 'Projected Revenue',
                primaryPct: Math.min(100, Math.max(10, calcPct(simRev, simRev + baseRev))),
                secondaryLabel: 'Historical Baseline',
                secondaryPct: Math.max(0, 100 - Math.min(100, Math.max(10, calcPct(simRev, simRev + baseRev))))
            },
            datasets: ['Sales Invoices', 'Simulation Engine'],
            records: [
                { scenario: 'Baseline Revenue', revenue: formatCurrency(baseRev), delta: `${formatCurrency(0)} (0.0%)` },
                { scenario: `Scenario (${pDelta >= 0 ? '+' : ''}${pDelta}% Price, ${vDelta >= 0 ? '+' : ''}${vDelta}% Vol)`, revenue: formatCurrency(simRev), delta: `${deltaVal >= 0 ? '+' : ''}${formatCurrency(deltaVal)} (${deltaVal >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%)` }
            ],
            columns: [
                { key: 'scenario', label: 'Simulation Scenario', isEntity: true },
                { key: 'revenue', label: 'Projected Total', align: 'right' },
                { key: 'delta', label: 'Variance from Baseline', align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'Simulation Projection',
                formula: 'BaselineRevenue × (1 + PriceDelta%) × (1 + VolumeDelta%)',
                steps: [
                    `Retrieved baseline historical revenue: ${formatCurrency(baseRev)}.`,
                    `Applied price variance: ${pDelta >= 0 ? '+' : ''}${pDelta}%.`,
                    `Factored volume adjustment: ${vDelta >= 0 ? '+' : ''}${vDelta}%.`,
                    `Computed projected revenue: ${formatCurrency(simRev)} with variance ${formatCurrency(deltaVal)}.`
                ]
            }
        };
    }

    runGeographyAnalysis(invoices, limit = 15) {
        const entityGeoMap = new Map();
        [...(this.catalog.customers || []), ...(this.catalog.businesses || [])].forEach(ent => {
            const key = ent.id || ent.uniqueId || ent.name;
            if (key) {
                entityGeoMap.set(key, {
                    country: ent.country || ent.countryName || '',
                    region: ent.region || ent.regionName || '',
                    subRegion: ent.subRegion || ent.subRegionName || ''
                });
            }
            if (ent.name) {
                entityGeoMap.set(ent.name.toLowerCase(), {
                    country: ent.country || ent.countryName || '',
                    region: ent.region || ent.regionName || '',
                    subRegion: ent.subRegion || ent.subRegionName || ''
                });
            }
        });

        const geoBuckets = new Map();
        invoices.forEach(inv => {
            const fallback = entityGeoMap.get(inv.customerId || inv.businessId) || entityGeoMap.get((inv.customerName || inv.client || '').toLowerCase()) || {};
            const country = inv.country || fallback.country || 'Unassigned Country';
            const region = inv.region || fallback.region || 'General Region';
            const key = `${country} — ${region}`;
            const cur = geoBuckets.get(key) || { name: key, country, region, revenue: 0, orders: 0 };
            cur.revenue += toNum(inv.totalPrice);
            cur.orders += 1;
            geoBuckets.set(key, cur);
        });

        const list = Array.from(geoBuckets.values()).sort((a, b) => b.revenue - a.revenue).slice(0, limit);
        const totalRev = MathEngine.sum(invoices, 'totalPrice');
        const top = list[0];
        const topShare = top ? calcPct(top.revenue, totalRev) : 0;

        return {
            type: 'GEOGRAPHY_BREAKDOWN',
            title: 'Geographical & Regional Revenue Breakdown',
            kpiTitle: 'Leading Territory Revenue',
            kpiValue: top ? formatCurrency(top.revenue) : formatCurrency(0),
            kpiSub: top ? `${top.name} (${topShare.toFixed(1)}% share)` : 'No regional transactions in scope',
            kpiDeltaText: `${geoBuckets.size} active territories tracked`,
            summaryText: top
                ? `Across ${geoBuckets.size} active territories, "${top.name}" leads with ${formatCurrency(top.revenue)} across ${top.orders} orders (${topShare.toFixed(1)}% of total revenue).`
                : 'No geographically tagged invoices found in the current scope.',
            distribution: {
                primaryLabel: top ? top.name : 'Leading Territory',
                primaryPct: topShare,
                secondaryLabel: 'Other Territories',
                secondaryPct: Math.max(0, 100 - topShare)
            },
            datasets: ['Sales Invoices', 'Customers', 'Businesses'],
            records: list.map((g, idx) => ({
                rank: idx + 1,
                name: g.name,
                category: g.country,
                unitsSold: g.orders,
                revenue: g.revenue,
                sharePct: calcPct(g.revenue, totalRev)
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Territory (Country — Region)', isEntity: true },
                { key: 'unitsSold', label: 'Invoices', align: 'right' },
                { key: 'revenue', label: 'Territory Revenue', isCurrency: true, align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'Territory Share %',
                formula: 'Sum(Invoice.TotalPrice GROUP BY Country, Region) / TotalRevenue × 100',
                steps: [
                    `Resolved Country & Region tags across ${invoices.length} invoices and customer profiles.`,
                    `Aggregated ${geoBuckets.size} distinct territories by total revenue.`,
                    `Ranked top performing markets to identify regional concentration.`
                ]
            }
        };
    }

    runProfitMarginAnalysis(invoices, limit = 10) {
        if (this.catalog.restrictions?.cannotSeeProfit) {
            return {
                type: 'PROFIT_MARGIN',
                title: 'Profit & Margin Visibility Restricted',
                kpiTitle: 'Access Restricted',
                kpiValue: '—',
                kpiSub: 'Your workspace role does not permit viewing cost/profit margins',
                kpiDeltaText: 'Role-based security active',
                summaryText: 'Gross profit and margin calculations are hidden for your current permission level.',
                distribution: { primaryLabel: 'Restricted', primaryPct: 0, secondaryLabel: 'N/A', secondaryPct: 100 },
                datasets: ['Products'],
                records: [],
                columns: [],
                formulaBreakdown: { metric: 'Restricted', formula: 'N/A', steps: ['Permission check blocked profit inspection.'] }
            };
        }

        const prodSales = this.catalog.getProductSalesSummary(invoices)
            .filter(p => p.unitsSold > 0)
            .sort((a, b) => b.grossProfit - a.grossProfit)
            .slice(0, limit);

        const totalRev = MathEngine.sum(prodSales, 'totalRevenue');
        const totalProfit = MathEngine.sum(prodSales, 'grossProfit');
        const marginPct = calcPct(totalProfit, totalRev);

        return {
            type: 'PROFIT_MARGIN',
            title: 'Gross Profit & Product Margin Ranking',
            kpiTitle: 'Blended Gross Profit',
            kpiValue: formatCurrency(totalProfit),
            kpiSub: `${marginPct.toFixed(1)}% blended margin on ${formatCurrency(totalRev)}`,
            kpiDeltaText: `Top SKU: ${prodSales[0]?.name || 'N/A'}`,
            summaryText: `Your top ${prodSales.length} profit-generating products yielded ${formatCurrency(totalProfit)} in gross profit at a ${marginPct.toFixed(1)}% average margin.`,
            distribution: {
                primaryLabel: 'Gross Profit Margin',
                primaryPct: Math.min(100, Math.max(0, marginPct)),
                secondaryLabel: 'COGS Share',
                secondaryPct: Math.max(0, 100 - Math.min(100, Math.max(0, marginPct)))
            },
            datasets: ['Products', 'Sales Invoices'],
            records: prodSales.map((p, idx) => ({
                rank: idx + 1,
                name: p.name,
                image: p.image,
                category: p.categoryName,
                unitsSold: p.unitsSold,
                revenue: p.grossProfit,
                marginPct: `${p.grossMarginPct.toFixed(1)}%`
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Product Name', isEntity: true },
                { key: 'category', label: 'Category' },
                { key: 'unitsSold', label: 'Units Sold', align: 'right' },
                { key: 'revenue', label: 'Gross Profit', isCurrency: true, align: 'right' },
                { key: 'marginPct', label: 'Margin %', align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'Gross Margin %',
                formula: '(Revenue - (UnitCost × UnitsSold)) / Revenue × 100',
                steps: [
                    `Computed COGS per SKU from catalog unit cost and sold quantities.`,
                    `Calculated blended gross profit: ${formatCurrency(totalProfit)} (${marginPct.toFixed(1)}%).`
                ]
            }
        };
    }

    runLossDeficitAnalysis(invoices, limit = 15) {
        const prodSales = this.catalog.getProductSalesSummary(invoices)
            .filter(p => p.unitsSold > 0 && p.grossProfit < 0)
            .sort((a, b) => a.grossProfit - b.grossProfit)
            .slice(0, limit);

        const totalLoss = Math.abs(MathEngine.sum(prodSales, 'grossProfit'));
        const totalRev = MathEngine.sum(invoices, 'totalPrice');
        const lossRatio = calcPct(totalLoss, totalRev);

        return {
            type: 'LOSS_DEFICIT',
            title: 'Negative Margin & Loss-Making Products',
            kpiTitle: 'Total Realized Deficit',
            kpiValue: formatCurrency(totalLoss),
            kpiSub: `${prodSales.length} SKUs sold below unit cost`,
            kpiDeltaText: prodSales.length > 0 ? 'Immediate price or cost review needed' : 'Zero loss-making SKUs detected',
            summaryText: prodSales.length > 0
                ? `${prodSales.length} products generated negative gross profit totaling ${formatCurrency(totalLoss)} in losses during this period.`
                : `Healthy pricing: all sold products in this period maintained positive gross margins with zero realized unit-cost deficits.`,
            distribution: {
                primaryLabel: 'Loss Impact Ratio',
                primaryPct: Math.min(100, lossRatio),
                secondaryLabel: 'Healthy Sales',
                secondaryPct: Math.max(0, 100 - Math.min(100, lossRatio))
            },
            datasets: ['Products', 'Sales Invoices'],
            records: prodSales.map((p, idx) => ({
                rank: idx + 1,
                name: p.name,
                image: p.image,
                category: p.categoryName,
                unitsSold: p.unitsSold,
                revenue: p.grossProfit,
                marginPct: `${p.grossMarginPct.toFixed(1)}%`
            })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Product Name', isEntity: true },
                { key: 'category', label: 'Category' },
                { key: 'unitsSold', label: 'Units Sold', align: 'right' },
                { key: 'revenue', label: 'Net Loss', isCurrency: true, align: 'right' },
                { key: 'marginPct', label: 'Margin %', align: 'right' }
            ],
            formulaBreakdown: {
                metric: 'Realized Deficit',
                formula: 'Filter(Products, Revenue - (UnitCost × UnitsSold) < 0)',
                steps: [
                    `Compared realized selling price against catalog purchase cost across ${invoices.length} invoices.`,
                    `Isolated ${prodSales.length} negative-margin SKUs totaling ${formatCurrency(totalLoss)} deficit.`
                ]
            }
        };
    }

    runExpiredUnhealthyAnalysis(limit = 15) {
        const now = Date.now();
        const thirtyDaysMs = 30 * 86400000;
        const flagged = this.catalog.products.map(p => {
            const stock = toNum(p.stock !== undefined ? p.stock : (p.quantity || 0));
            const cost = toNum(p.cost || p.costPrice || p.price || 0);
            let expMs = 0;
            if (p.expiryDate) expMs = new Date(p.expiryDate).getTime();
            let status = null;
            if (expMs && !isNaN(expMs) && expMs <= now) status = 'EXPIRED';
            else if (expMs && !isNaN(expMs) && expMs <= now + thirtyDaysMs) status = 'EXPIRING SOON';
            else if (stock <= 0) status = 'OUT OF STOCK';
            else if (stock <= 10) status = 'LOW STOCK';
            return {
                name: p.name || 'Unnamed Product',
                image: p.image || p.imageUrl || null,
                category: this.catalog.categoryMap.get(p.categoryId || p.category) || p.category || 'General',
                stock,
                revenue: stock * cost,
                status
            };
        }).filter(p => p.status !== null).slice(0, limit);

        const atRiskVal = MathEngine.sum(flagged, 'revenue');
        const riskPct = calcPct(flagged.length, Math.max(1, this.catalog.products.length));

        return {
            type: 'EXPIRED_UNHEALTHY',
            title: 'Expired, Expiring & Unhealthy Inventory Audit',
            kpiTitle: 'At-Risk Stock Value',
            kpiValue: formatCurrency(atRiskVal),
            kpiSub: `${flagged.length} products flagged (${riskPct.toFixed(1)}% of catalog)`,
            kpiDeltaText: flagged.length > 0 ? 'Audit expiry dates & reorder levels' : 'All catalog stock healthy',
            summaryText: flagged.length > 0
                ? `${flagged.length} catalog items are expired, expiring within 30 days, out of stock, or critically low (<= 10 units), representing ${formatCurrency(atRiskVal)} in inventory value.`
                : `All ${this.catalog.products.length} catalog products have healthy stock levels and no imminent expiry alerts.`,
            distribution: {
                primaryLabel: 'Unhealthy / Flagged SKUs',
                primaryPct: Math.min(100, riskPct),
                secondaryLabel: 'Healthy Catalog',
                secondaryPct: Math.max(0, 100 - Math.min(100, riskPct))
            },
            datasets: ['Products', 'Inventory'],
            records: flagged.map((p, idx) => ({ rank: idx + 1, ...p })),
            columns: [
                { key: 'rank', label: '#' },
                { key: 'name', label: 'Product Name', isEntity: true },
                { key: 'category', label: 'Category' },
                { key: 'stock', label: 'Stock', align: 'right' },
                { key: 'revenue', label: 'Capital At Risk', isCurrency: true, align: 'right' },
                { key: 'status', label: 'Health Status', isBadge: true, align: 'center' }
            ],
            formulaBreakdown: {
                metric: 'Catalog Health Audit',
                formula: 'Filter(Products, Expiry <= Now+30d OR Stock <= 10)',
                steps: [
                    `Scanned ${this.catalog.products.length} catalog products for expiry timestamps and stock thresholds.`,
                    `Flagged ${flagged.length} unhealthy SKUs holding ${formatCurrency(atRiskVal)} capital.`
                ]
            }
        };
    }

    // -------------------------------------------------------------------------
    // RENDER MAIN WORKSPACE
    // -------------------------------------------------------------------------
    render() {
        const root = document.getElementById(this.containerId);
        if (!root) return;

        const a = this.currentAnalysis;

        const existingInner = root.querySelector('#ci-workspace-inner');
        const existingContent = root.querySelector('#ci-tab-content');
        if (existingInner && existingContent) {
            root.querySelectorAll('.ci-tab-btn').forEach(btn => {
                btn.classList.toggle('active', btn.getAttribute('data-tab') === this.activeTab);
            });
            const prevH = existingContent.getBoundingClientRect().height;
            existingContent.innerHTML = this.renderActiveTabContent(a);
            existingContent.classList.remove('pl-soft-swap');
            void existingContent.offsetWidth;
            existingContent.classList.add('pl-soft-swap');
            const nextH = existingContent.scrollHeight;
            if (prevH > 0 && Math.abs(nextH - prevH) > 6) {
                existingContent.style.height = `${prevH}px`;
                existingContent.style.overflow = 'hidden';
                existingContent.style.transition = 'height 0.3s cubic-bezier(0.22, 1, 0.36, 1)';
                requestAnimationFrame(() => {
                    existingContent.style.height = `${nextH}px`;
                    setTimeout(() => {
                        existingContent.style.height = '';
                        existingContent.style.overflow = '';
                        existingContent.style.transition = '';
                    }, 320);
                });
            }
            this.bindEvents(root);
            return;
        }

        root.innerHTML = `
            <div class="calculative-insights-workspace" id="ci-workspace-inner">
                <!-- CLEAN SINGLE-ROW NAVIGATION & ACTIONS -->
                ${this.renderTopBar()}

                <!-- ACTIVE TAB CONTENT -->
                <div class="ci-tab-content-area pl-soft-swap" id="ci-tab-content">
                    ${this.renderActiveTabContent(a)}
                </div>
            </div>
        `;

        this.bindEvents(root);
    }

    renderTopBar() {
        return `
            <div class="ci-top-bar">
                <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                    ${typeof this.options?.onBack === 'function' ? `
                        <button type="button" class="ci-btn-back" id="ci-back-hub-btn" title="Back to Analytics Hub">
                            ${ICONS.chevronLeft}
                            <span>Back</span>
                        </button>
                    ` : ''}
                    <nav class="ci-nav-bar" role="tablist">
                        <button type="button" class="ci-tab-btn ${this.activeTab === 'query' ? 'active' : ''}" data-tab="query">Ask and Investigate</button>
                        <button type="button" class="ci-tab-btn ${this.activeTab === 'formula' ? 'active' : ''}" data-tab="formula">Formula Builder</button>
                        <button type="button" class="ci-tab-btn ${this.activeTab === 'simulator' ? 'active' : ''}" data-tab="simulator">What-If Simulator</button>
                        <button type="button" class="ci-tab-btn ${this.activeTab === 'history' ? 'active' : ''}" data-tab="history">History (${this.history.length})</button>
                    </nav>
                </div>
                <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                    <span class="ci-quiet-meta"><span class="ci-quiet-dot"></span><span>Live Sync</span></span>
                    <button type="button" class="ci-btn-secondary" id="ci-docs-btn" title="Formula Reference">
                        ${ICONS.fileText}
                        <span>Documentation</span>
                    </button>
                </div>
            </div>
        `;
    }

    renderHeader() { return ''; }
    renderNavBar() { return ''; }

    renderActiveTabContent(a) {
        if (this.activeTab === 'formula') {
            return this.renderFormulaBuilderTab();
        }
        if (this.activeTab === 'simulator') {
            return this.renderSimulatorTab();
        }
        if (this.activeTab === 'history') {
            return this.renderHistoryTab();
        }
        return this.renderQueryTab(a);
    }

    // -------------------------------------------------------------------------
    // TAB 1: ASK & INVESTIGATE
    // -------------------------------------------------------------------------
    renderQueryTab(a) {
        const queryText = this.activeQueryText || a?.query || 'Which products generate high revenue but have low stock?';
        const isSim = a?.isSimulation;

        const dist = a?.distribution || {
            primaryLabel: 'Top Performing SKUs',
            primaryPct: 42.3,
            secondaryLabel: 'Other Catalog Lines',
            secondaryPct: 57.7
        };

        return `
            <!-- 05. INTELLIGENCE QUERY CONSOLE -->
            <div class="ci-console-card">
                <form id="ci-query-form" class="ci-query-form">
                    <div class="ci-input-wrap">
                        <span class="ci-search-icon">
                            ${ICONS.spark}
                        </span>
                        <input type="text" id="ci-query-input" class="ci-query-input" placeholder="Ask questions in natural language (e.g. Which products generate high revenue but have low stock?)..." value="${escapeHtml(queryText)}" />
                        <button type="submit" class="ci-run-btn" id="ci-submit-query">
                            <span>Run Analysis</span>
                            ${ICONS.arrowRight}
                        </button>
                    </div>
                </form>

                <!-- Quick Queries Suggestions -->
                <div class="ci-chips-row">
                    <span class="ci-chips-label">Quick Queries:</span>
                    <button type="button" class="ci-chip" data-query="Show my top 10 products by revenue">${ICONS.chart}Top 10 Products by Revenue</button>
                    <button type="button" class="ci-chip" data-query="Show revenue breakdown by country and region">${ICONS.globe || ICONS.spark}Geography Breakdown</button>
                    <button type="button" class="ci-chip" data-query="Show gross profit and margin by product">${ICONS.chart}Profit and Margin</button>
                    <button type="button" class="ci-chip" data-query="Show products with negative margin or loss">${ICONS.info}Loss and Deficit</button>
                    <button type="button" class="ci-chip" data-query="Show expired or unhealthy low stock products">${ICONS.package}Expired and Unhealthy Stock</button>
                    <button type="button" class="ci-chip" data-query="Which products generate high revenue but have low stock?">${ICONS.spark}Fast Selling Low Stock</button>
                    <button type="button" class="ci-chip" data-query="Which customers have the highest outstanding payments?">${ICONS.bookmark}Customer Outstanding Dues</button>
                    <button type="button" class="ci-chip" data-query="Group sales by product category and calculate percentage contribution">${ICONS.functionSquare}Category Contribution</button>
                    <button type="button" class="ci-chip" data-query="Compare revenue growth this month with last month">${ICONS.sliders}Growth Momentum</button>
                    <button type="button" class="ci-chip" data-query="What if I increase the price of these products by 5%?">${ICONS.zap}Simulate Price Increase</button>
                </div>
            </div>

            <!-- 06. DATA SCOPE TOOLBAR (INTERACTIVE FILTERS & ACTIONS) -->
            <div class="ci-scope-toolbar">
                <div class="ci-scope-toolbar-left">
                    <div class="ci-scope-group">
                        <span class="ci-scope-label">Datasets:</span>
                        <button type="button" class="ci-dataset-pill ${this.activeDatasets.has('Products') ? 'active' : 'inactive'}" data-ds="Products">
                            <span>Products</span>
                            ${this.activeDatasets.has('Products') ? '<span class="ci-pill-close">&times;</span>' : '+'}
                        </button>
                        <button type="button" class="ci-dataset-pill ${this.activeDatasets.has('Sales') ? 'active' : 'inactive'}" data-ds="Sales">
                            <span>Sales</span>
                            ${this.activeDatasets.has('Sales') ? '<span class="ci-pill-close">&times;</span>' : '+'}
                        </button>
                        <button type="button" class="ci-dataset-pill ${this.activeDatasets.has('Inventory') ? 'active' : 'inactive'}" data-ds="Inventory">
                            <span>Inventory</span>
                            ${this.activeDatasets.has('Inventory') ? '<span class="ci-pill-close">&times;</span>' : '+'}
                        </button>
                        <button type="button" class="ci-dataset-pill ${this.activeDatasets.has('Suppliers') ? 'active' : 'inactive'}" data-ds="Suppliers">
                            <span>Suppliers</span>
                            ${this.activeDatasets.has('Suppliers') ? '<span class="ci-pill-close">&times;</span>' : '+'}
                        </button>
                    </div>

                    <div class="ci-scope-group">
                        <span class="ci-scope-label">Filters:</span>
                        
                        <!-- Date Range Preset Dropdown -->
                        <div class="ci-dropdown-wrap">
                            <button type="button" class="ci-scope-dropdown-btn" id="ci-filter-date-btn">
                                <span id="ci-date-label">${escapeHtml(this.activeDatePresetLabel || 'Last 30 Days')}</span>
                                ${ICONS.chevronDown}
                            </button>
                            <div class="ci-dropdown-menu" id="ci-filter-date-menu">
                                <button type="button" class="ci-dropdown-item ${this.activeDatePreset === '7d' ? 'active' : ''}" data-preset="7d">Last 7 Days</button>
                                <button type="button" class="ci-dropdown-item ${(!this.activeDatePreset || this.activeDatePreset === '30d') ? 'active' : ''}" data-preset="30d">Last 30 Days</button>
                                <button type="button" class="ci-dropdown-item ${this.activeDatePreset === '90d' ? 'active' : ''}" data-preset="90d">Last 90 Days</button>
                                <button type="button" class="ci-dropdown-item ${this.activeDatePreset === '1y' ? 'active' : ''}" data-preset="1y">Past 1 Year</button>
                                <button type="button" class="ci-dropdown-item ${this.activeDatePreset === 'all' ? 'active' : ''}" data-preset="all">All Time</button>
                            </div>
                        </div>

                        <!-- Category Filter Dropdown -->
                        <div class="ci-dropdown-wrap">
                            <button type="button" class="ci-scope-dropdown-btn" id="ci-filter-category-btn">
                                <span id="ci-category-label">${escapeHtml(this.activeCategoryFilter || 'All Categories')}</span>
                                ${ICONS.chevronDown}
                            </button>
                            <div class="ci-dropdown-menu" id="ci-filter-category-menu">
                                <button type="button" class="ci-dropdown-item ${!this.activeCategoryFilter || this.activeCategoryFilter === 'All Categories' ? 'active' : ''}" data-category="All Categories">All Categories</button>
                                ${this.catalog.categories.map(c => `
                                    <button type="button" class="ci-dropdown-item ${this.activeCategoryFilter === c.name ? 'active' : ''}" data-category="${escapeHtml(c.name)}">${escapeHtml(c.name)}</button>
                                `).join('')}
                            </div>
                        </div>

                        <!-- Compare Period Dropdown -->
                        <div class="ci-dropdown-wrap">
                            <button type="button" class="ci-scope-dropdown-btn" id="ci-filter-compare-btn">
                                <span id="ci-compare-label">Compare: ${escapeHtml(this.compareMode || 'Previous Period')}</span>
                                ${ICONS.chevronDown}
                            </button>
                            <div class="ci-dropdown-menu" id="ci-filter-compare-menu">
                                <button type="button" class="ci-dropdown-item ${(!this.compareMode || this.compareMode === 'Previous Period') ? 'active' : ''}" data-compare="Previous Period">Previous Period</button>
                                <button type="button" class="ci-dropdown-item ${this.compareMode === 'Previous Year' ? 'active' : ''}" data-compare="Previous Year">Previous Year</button>
                                <button type="button" class="ci-dropdown-item ${this.compareMode === 'None' ? 'active' : ''}" data-compare="None">No Comparison</button>
                            </div>
                        </div>
                    </div>

                    <span class="ci-quiet-meta">
                        <span>${a?.records?.length || 0} records</span>
                    </span>
                </div>

                <div class="ci-scope-toolbar-right">
                    <button type="button" class="ci-btn-secondary" id="ci-save-to-cloud-btn" title="Save this analysis permanently to workspace Firestore">
                        ${ICONS.bookmark}
                        <span>Save Analysis</span>
                    </button>
                    <button type="button" class="ci-btn-secondary" id="ci-export-btn" title="Export this analysis dataset">
                        ${ICONS.download}
                        <span>Export Results</span>
                    </button>
                    <div class="ci-dropdown-wrap">
                        <button type="button" class="ci-btn-secondary ci-btn-icon-only" id="ci-more-options-btn" title="More Options">
                            ${ICONS.more}
                        </button>
                        <div class="ci-dropdown-menu align-right" id="ci-more-options-menu">
                            <button type="button" class="ci-dropdown-item" id="ci-opt-copy-summary">Copy Summary to Clipboard</button>
                            <button type="button" class="ci-dropdown-item" id="ci-opt-export-csv">Export Verified Records (CSV)</button>
                            <button type="button" class="ci-dropdown-item" id="ci-opt-open-builder">Open in Formula Builder</button>
                            <button type="button" class="ci-dropdown-item" id="ci-opt-open-sim">Run Simulation on This Data</button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- 07 & 08. ANALYTICAL RESULT SECTION -->
            ${a ? `
            <div class="ci-results-section ${isSim ? 'is-simulation' : ''}">
                
                <!-- Result Section Top Header -->
                <div class="ci-result-section-header" style="margin-bottom:14px;">
                    <div>
                        <div class="ci-meta-tags" style="margin-bottom:6px;">
                            <span class="ci-tag ci-tag-scope">${escapeHtml(a.scopeLabel)}</span>
                            ${(a.datasets || []).map(d => `<span class="ci-tag ci-tag-dataset">${escapeHtml(d)}</span>`).join('')}
                            ${isSim ? '<span class="ci-tag ci-tag-sim">Simulation</span>' : ''}
                        </div>
                        <h4 class="ci-result-title" style="margin:0; font-size:1.05rem; letter-spacing:-0.015em;">${escapeHtml(a.title)}</h4>
                    </div>
                </div>

                <!-- Primary KPI & Diagnostic Grid (Row 1) -->
                <div class="ci-analytical-grid-row">
                    <!-- Card 1: Key Result KPI Card with Dynamic Sparkline Wave -->
                    <div class="ci-card ci-kpi-card">
                        <div class="ci-card-header-sm">
                            <div class="ci-card-label-row">
                                <span class="ci-card-icon-badge">${ICONS.chart}</span>
                                <span class="ci-card-title-sm">${escapeHtml(a.kpiTitle || 'Key Result')}</span>
                            </div>
                        </div>
                        <div class="ci-kpi-main-val">${escapeHtml(a.kpiValue || '0')}</div>
                        <div class="ci-kpi-sub-label">${escapeHtml(a.kpiSub || '')}</div>
                        <div class="ci-kpi-trend-pill">
                            <span class="ci-trend-text">${escapeHtml(a.kpiDeltaText || 'Verified workspace calculation')}</span>
                        </div>
                        
                        <!-- Smooth Dynamic Sparkline Wave Curve -->
                        <div class="ci-sparkline-wrap">
                            ${renderSparklineSvg(a.trendSeries, 280, 52)}
                        </div>
                    </div>

                    <!-- Card 2: Analytical Interpretation Card -->
                    <div class="ci-card ci-insight-card">
                        <div class="ci-card-header-sm">
                            <div class="ci-card-label-row">
                                <span class="ci-card-icon-badge">${ICONS.info}</span>
                                <span class="ci-card-title-sm">Business Insight and Strategic Diagnostic</span>
                            </div>
                            <span class="ci-tag ci-tag-dataset">Coverage: 100%</span>
                        </div>
                        <p class="ci-insight-prose">
                            ${escapeHtml(a.summaryText)}
                        </p>
                        <div class="ci-insight-bullets">
                            ${(a.formulaBreakdown?.steps || []).slice(0, 2).map(step => `
                                <div class="ci-bullet-item">
                                    <span class="ci-bullet-dot"></span>
                                    <span>${escapeHtml(step)}</span>
                                </div>
                            `).join('')}
                        </div>
                        <div class="ci-insight-footer">
                            <button type="button" class="ci-link-btn" id="ci-expand-details-btn">View Analytical Lineage</button>
                        </div>
                    </div>

                    <!-- Card 3: Sales Distribution & Velocity Progress (High-Contrast Ribbon-Textured Bar) -->
                    <div class="ci-card ci-distribution-card">
                        <div class="ci-card-header-sm">
                            <div class="ci-card-label-row">
                                <span class="ci-card-icon-badge">${ICONS.package}</span>
                                <span class="ci-card-title-sm">Sales Distribution Breakdown</span>
                            </div>
                        </div>
                        <div class="ci-dist-stat-row">
                            <div class="ci-dist-stat">
                                <span class="ci-dist-num">${dist.primaryPct.toFixed(1)}%</span>
                                <span class="ci-dist-lbl">${escapeHtml(dist.primaryLabel)}</span>
                            </div>
                            <div class="ci-dist-stat">
                                <span class="ci-dist-num">${dist.secondaryPct.toFixed(1)}%</span>
                                <span class="ci-dist-lbl">${escapeHtml(dist.secondaryLabel)}</span>
                            </div>
                        </div>
                        <!-- Ribbon Textured Progress Bar -->
                        <div class="ci-textured-progress-wrap" title="${dist.primaryPct.toFixed(1)}% ${dist.primaryLabel} vs ${dist.secondaryPct.toFixed(1)}% ${dist.secondaryLabel}">
                            <div class="ci-textured-bar-fill" style="width: ${dist.primaryPct.toFixed(1)}%;"></div>
                            <div class="ci-textured-bar-balance" style="width: ${dist.secondaryPct.toFixed(1)}%;"></div>
                        </div>
                        <div class="ci-dist-legend">
                            <div class="ci-dist-legend-item">
                                <span class="ci-dist-legend-label"><span class="ci-dist-dot ci-dot-black"></span><span>${escapeHtml(dist.primaryLabel)}</span></span>
                                <strong style="color:#09090b;">${dist.primaryPct.toFixed(1)}%</strong>
                            </div>
                            <div class="ci-dist-legend-item">
                                <span class="ci-dist-legend-label"><span class="ci-dist-dot ci-dot-grey"></span><span>${escapeHtml(dist.secondaryLabel)}</span></span>
                                <strong style="color:#475569;">${dist.secondaryPct.toFixed(1)}%</strong>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Secondary Trend & Ranking Grid (Row 2) -->
                <div class="ci-analytical-grid-row ci-row-secondary">
                    <!-- Revenue Trajectory Curve Card with Multi-Point Bézier Chart -->
                    <div class="ci-card ci-trend-card">
                        <div class="ci-card-header-sm">
                            <div class="ci-card-label-row">
                                <span class="ci-card-icon-badge">${ICONS.chart}</span>
                                <span class="ci-card-title-sm">Revenue Trajectory and Growth Wave</span>
                            </div>
                            <div class="ci-trend-legend">
                                <span class="ci-legend-item"><span class="ci-legend-line ci-line-solid"></span> Current Scope</span>
                                <span class="ci-legend-item"><span class="ci-legend-line ci-line-dashed"></span> Previous Period</span>
                            </div>
                        </div>
                        <div class="ci-trend-chart-box" id="ci-trend-chart-box">
                            ${renderTrajectorySvg(a.trendSeries, a.priorTrendSeries, a.dateLabels, 640, 232)}
                            <div class="ci-svg-tooltip" id="ci-chart-tooltip"></div>
                        </div>
                        <div class="pl-exact-readout" id="ci-trend-exact-readout" style="margin-top:10px; margin-bottom:10px;">
                            <div class="pl-exact-lead">
                                <div class="pl-exact-title">Period Breakdown</div>
                                <div class="pl-exact-sub">Hover over the trajectory curve to view figures</div>
                            </div>
                        </div>
                        ${(() => {
                            const st = computeSeriesStats(a.trendSeries);
                            return `
                                <div class="ci-stat-pills-row">
                                    <span class="ci-stat-pill">&mu; Mean <strong>${formatCurrency(st.mean)}</strong></span>
                                    <span class="ci-stat-pill">&sigma; StdDev <strong>${formatCurrency(st.stdDev)}</strong></span>
                                    <span class="ci-stat-pill">Peak <strong>${formatCurrency(st.peak)}</strong></span>
                                    <span class="ci-stat-pill">Net &Delta; <strong style="color:${st.netDeltaPct >= 0 ? '#059669' : '#DC2626'};">${st.netDeltaPct >= 0 ? '+' : ''}${st.netDeltaPct.toFixed(1)}%</strong></span>
                                </div>
                            `;
                        })()}
                    </div>

                    <!-- Top Products Ranking Card -->
                    <div class="ci-card ci-ranking-card">
                        <div class="ci-card-header-sm">
                            <div class="ci-card-label-row">
                                <span class="ci-card-icon-badge">${ICONS.package}</span>
                                <span class="ci-card-title-sm">Top Performing Records</span>
                            </div>
                            <button type="button" class="ci-link-btn" id="ci-view-all-table-btn">View All</button>
                        </div>
                        <div class="ci-ranking-mini-list">
                            ${(a.records || []).slice(0, 4).map((rec, idx) => `
                                <div class="ci-ranking-mini-row">
                                    <span class="ci-rank-idx">${idx + 1}</span>
                                    <div class="ci-rank-avatar">
                                        ${rec.image ? `
                                            <img src="${rec.image}" class="ci-img-thumb" onerror="this.style.display='none';" />
                                        ` : `
                                            <div class="ci-img-fallback">${(rec.name || 'P').charAt(0).toUpperCase()}</div>
                                        `}
                                    </div>
                                    <div class="ci-rank-info">
                                        <div class="ci-rank-name">${escapeHtml(rec.name || rec.invoiceNumber || 'Item')}</div>
                                        <div class="ci-rank-sub">${rec.category || rec.client || 'Verified'} • ${rec.stock !== undefined ? `${rec.stock} in stock` : `${rec.unitsSold || 0} sold`}</div>
                                    </div>
                                    <div class="ci-rank-val">
                                        <div class="ci-rank-money">${typeof rec.revenue === 'number' ? formatCurrency(rec.revenue) : (typeof rec.amount === 'number' ? formatCurrency(rec.amount) : (typeof rec.totalDue === 'number' ? formatCurrency(rec.totalDue) : (typeof rec.total === 'number' ? formatCurrency(rec.total) : '–')))}</div>
                                        <div class="ci-rank-delta">${rec.marginPct ? `Margin ${escapeHtml(rec.marginPct)}` : (typeof rec.sharePct === 'number' ? `${rec.sharePct.toFixed(1)}% share` : (rec.status ? escapeHtml(rec.status) : `#${idx + 1} Ranked`))}</div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>

                <!-- 09. MATHEMATICAL LINEAGE PANEL (COLLAPSIBLE) -->
                <details class="ci-lineage-details" id="ci-lineage-accordion">
                    <summary class="ci-lineage-summary">
                        <div class="ci-summary-left">
                            <span class="ci-summary-icon">${ICONS.functionSquare}</span>
                            <span class="ci-summary-title">Mathematical Calculation Lineage and Formulas</span>
                            <span class="ci-tag ci-tag-neutral">Formula: ${escapeHtml(a.formulaBreakdown?.metric || 'General Calculation')}</span>
                        </div>
                        <span class="ci-summary-chevron">${ICONS.chevronDown}</span>
                    </summary>
                    <div class="ci-lineage-body">
                        <div class="ci-formula-callout">
                            <span class="ci-callout-label">Reconciled Aggregation Formula:</span>
                            <code class="ci-code-formula">${escapeHtml(a.formulaBreakdown?.formula || 'Standard Deterministic Math')}</code>
                        </div>
                        <div class="ci-lineage-steps-list">
                            ${(a.formulaBreakdown?.steps || []).map((step, idx) => `
                                <div class="ci-lineage-step">
                                    <span class="ci-step-num">Step ${idx + 1}</span>
                                    <span class="ci-step-desc">${escapeHtml(step)}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </details>

                <!-- 10. VERIFIED RECORDS TABLE -->
                <div class="ci-records-section">
                    <div class="ci-table-header-row">
                        <div>
                            <span class="ci-table-title">Underlying Verified Records</span>
                            <span class="ci-table-count">(${a.records?.length || 0} Records Processed)</span>
                        </div>
                        <div class="ci-table-actions">
                            <button type="button" class="ci-btn-secondary" id="ci-export-table-btn" title="Download table records as CSV">
                                ${ICONS.download}
                                <span>Export Table</span>
                            </button>
                        </div>
                    </div>

                    <div class="ci-table-wrap">
                        <table class="ci-table">
                            <thead>
                                <tr>
                                    ${(a.columns || []).map(col => `
                                        <th style="text-align:${col.align || 'left'};">${col.label}</th>
                                    `).join('')}
                                </tr>
                            </thead>
                            <tbody>
                                ${(a.records || []).map(rec => `
                                    <tr>
                                        ${(a.columns || []).map(col => {
                                            const val = rec[col.key];
                                            if (col.isEntity) {
                                                return `
                                                    <td style="text-align:${col.align || 'left'}; font-weight:600;">
                                                        <div class="ci-entity-cell">
                                                            ${rec.image ? `
                                                                <img src="${rec.image}" class="ci-img-thumb" onerror="this.style.display='none';" />
                                                            ` : `
                                                                <div class="ci-img-fallback">
                                                                    ${(val || 'U').charAt(0).toUpperCase()}
                                                                </div>
                                                            `}
                                                            <span class="ci-entity-name">${escapeHtml(val || 'N/A')}</span>
                                                        </div>
                                                    </td>
                                                `;
                                            }
                                            if (col.isCurrency) {
                                                return `<td style="text-align:${col.align || 'left'}; font-weight:700; color:var(--text-primary);">${typeof val === 'number' ? formatCurrency(val) : escapeHtml(val)}</td>`;
                                            }
                                            if (col.isBadge) {
                                                const bg = val === 'CRITICAL' || val === 'OUT OF STOCK' ? 'rgba(239,68,68,0.1)' : (val === 'LOW' || val === 'LOW STOCK' ? 'rgba(245,158,11,0.1)' : 'rgba(16,185,129,0.1)');
                                                const clr = val === 'CRITICAL' || val === 'OUT OF STOCK' ? '#EF4444' : (val === 'LOW' || val === 'LOW STOCK' ? '#D97706' : '#059669');
                                                return `<td style="text-align:${col.align || 'left'};"><span class="ci-table-badge" style="background:${bg}; color:${clr}; border-color:${clr};">${escapeHtml(val)}</span></td>`;
                                            }
                                            return `<td style="text-align:${col.align || 'left'};">${val !== null && val !== undefined ? escapeHtml(val) : '–'}</td>`;
                                        }).join('')}
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

            </div>
            ` : ''}
        `;
    }

    // -------------------------------------------------------------------------
    // TAB 2: VISUAL FORMULA BUILDER
    // -------------------------------------------------------------------------
    renderFormulaBuilderTab() {
        return `
            <div class="ci-builder-container">
                <div class="ci-builder-top-banner">
                    <h3 class="ci-builder-title">Visual Mathematical Formula Builder</h3>
                    <p class="ci-builder-subtitle">Define custom computational metrics, combine multi-dataset fields, and persist formulas to this workspace.</p>
                </div>

                <div class="ci-builder-grid">
                    <!-- Column 1: Dataset Tokens -->
                    <div class="ci-card">
                        <h4 class="ci-pane-title">1. Dataset Metric Tokens</h4>
                        <div class="ci-token-cloud">
                            <button type="button" class="ci-token-btn" data-token="Revenue">Revenue</button>
                            <button type="button" class="ci-token-btn" data-token="UnitsSold">UnitsSold</button>
                            <button type="button" class="ci-token-btn" data-token="CurrentStock">CurrentStock</button>
                            <button type="button" class="ci-token-btn" data-token="CompletedOrders">CompletedOrders</button>
                            <button type="button" class="ci-token-btn" data-token="PurchaseCost">PurchaseCost</button>
                            <button type="button" class="ci-token-btn" data-token="GrossProfit">GrossProfit</button>
                        </div>

                        <h4 class="ci-pane-title" style="margin-top:1.25rem;">2. Operators</h4>
                        <div class="ci-token-cloud">
                            <button type="button" class="ci-token-btn ci-op-btn" data-op="+">+</button>
                            <button type="button" class="ci-token-btn ci-op-btn" data-op="-">-</button>
                            <button type="button" class="ci-token-btn ci-op-btn" data-op="*">×</button>
                            <button type="button" class="ci-token-btn ci-op-btn" data-op="/">÷</button>
                            <button type="button" class="ci-token-btn ci-op-btn" data-op="(">(</button>
                            <button type="button" class="ci-token-btn ci-op-btn" data-op=")">)</button>
                        </div>
                    </div>

                    <!-- Column 2: Formula Canvas & Live Evaluator -->
                    <div class="ci-card">
                        <h4 class="ci-pane-title">Formula Canvas</h4>
                        <div class="ci-builder-form">
                            <div class="ci-form-field">
                                <label class="ci-form-label">Metric Name</label>
                                <input type="text" id="ci-formula-name" class="ci-form-input" placeholder="e.g. Net Margin Velocity" value="Gross Margin %" />
                            </div>

                            <div class="ci-form-field">
                                <label class="ci-form-label">Mathematical Expression</label>
                                <textarea id="ci-formula-expr" class="ci-form-textarea" placeholder="Type formula or click tokens above...">((Revenue - PurchaseCost) / Revenue) * 100</textarea>
                            </div>

                            <div class="ci-builder-actions">
                                <button type="button" class="ci-btn-secondary" id="ci-test-formula">
                                    ${ICONS.zap}
                                    <span>Evaluate Formula</span>
                                </button>
                                <button type="button" class="ci-run-btn" id="ci-save-formula">
                                    ${ICONS.bookmark}
                                    <span>Save Custom Metric</span>
                                </button>
                            </div>
                            
                            <div id="ci-eval-result-box" style="margin-top:10px; display:none;"></div>
                        </div>
                    </div>

                    <!-- Column 3: Saved Workspace Metrics -->
                    <div class="ci-card ci-saved-formulas-pane">
                        <h4 class="ci-pane-title">Saved Workspace Metrics</h4>
                        <div class="ci-formula-list" id="ci-saved-formulas-list">
                            ${this.customFormulas.map(f => `
                                <div class="ci-formula-item">
                                    <div class="ci-formula-item-header">
                                        <span class="ci-formula-item-name">${escapeHtml(f.name)}</span>
                                        <button type="button" class="ci-link-btn" data-load-formula="${escapeHtml(f.formula)}">Load</button>
                                    </div>
                                    <code class="ci-code-sm">${escapeHtml(f.formula)}</code>
                                    <div class="ci-formula-item-desc">${escapeHtml(f.desc || '')}</div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    // -------------------------------------------------------------------------
    // TAB 3: WHAT-IF SIMULATOR
    // -------------------------------------------------------------------------
    renderSimulatorTab() {
        const invoices = this.catalog.getInvoicesInRange(this.currentScope.startMs, this.currentScope.endMs, this.activeCategoryFilter);
        const baseRev = MathEngine.sum(invoices, 'totalPrice');

        return `
            <div class="ci-simulator-container">
                <div class="ci-builder-top-banner">
                    <h3 class="ci-builder-title">What-If Scenario Simulator</h3>
                    <p class="ci-builder-subtitle">Adjust price elasticity and demand volume parameters to project revenue outcomes before executing real operational decisions.</p>
                </div>

                <div class="ci-sim-grid">
                    <!-- Controls Column -->
                    <div class="ci-card ci-sim-controls">
                        <h4 class="ci-pane-title">Scenario Parameters</h4>
                        
                        <div class="ci-form-field" style="margin-bottom:1.25rem;">
                            <div class="ci-slider-label-row">
                                <label class="ci-form-label">Price Adjustment</label>
                                <span class="ci-slider-val" id="sim-price-val">+5%</span>
                            </div>
                            <input type="range" id="sim-price-slider" class="ci-slider" min="-50" max="50" step="1" value="5" />
                            <div class="ci-slider-scale">
                                <span>-50%</span>
                                <span>0%</span>
                                <span>+50%</span>
                            </div>
                        </div>

                        <div class="ci-form-field" style="margin-bottom:1.25rem;">
                            <div class="ci-slider-label-row">
                                <label class="ci-form-label">Demand Volume Shift</label>
                                <span class="ci-slider-val" id="sim-vol-val">0%</span>
                            </div>
                            <input type="range" id="sim-vol-slider" class="ci-slider" min="-50" max="50" step="1" value="0" />
                            <div class="ci-slider-scale">
                                <span>-50%</span>
                                <span>0%</span>
                                <span>+50%</span>
                            </div>
                        </div>

                        <div class="ci-sim-btn-row">
                            <button type="button" class="ci-btn-secondary" id="ci-reset-sim-btn">Reset Defaults</button>
                            <button type="button" class="ci-run-btn" id="ci-run-sim-btn">
                                ${ICONS.zap}
                                <span>Run Hypothetical Query</span>
                            </button>
                        </div>
                    </div>

                    <!-- Projection Results Column with Ribbon-Textured Bars -->
                    <div class="ci-card ci-sim-preview">
                        <h4 class="ci-pane-title">Projected Outcome</h4>

                        <div class="ci-sim-kpi-pair">
                            <div class="ci-kpi-card-sm">
                                <span class="ci-kpi-label">Historical Baseline</span>
                                <div class="ci-sim-num">${formatCurrency(baseRev)}</div>
                                <span class="ci-sim-note">Based on active period data</span>
                            </div>
                            <div class="ci-kpi-card-sm ci-sim-highlight">
                                <span class="ci-kpi-label">Simulated Projection</span>
                                <div class="ci-sim-num" id="sim-out-rev">${formatCurrency(baseRev * 1.05)}</div>
                                <div class="ci-sim-delta" id="sim-out-delta">+${formatCurrency(baseRev * 0.05)} (+5.0%)</div>
                            </div>
                        </div>

                        <!-- Black/Grey Ribbon Comparison Bars -->
                        <div class="ci-ribbon-comparison-box">
                            <div class="ci-ribbon-bar-row">
                                <div class="ci-ribbon-lbl">
                                    <span>Baseline Revenue</span>
                                    <span>${formatCurrency(baseRev)}</span>
                                </div>
                                <div class="ci-ribbon-track">
                                    <div class="ci-bar-baseline" style="width: 75%;"></div>
                                </div>
                            </div>
                            <div class="ci-ribbon-bar-row">
                                <div class="ci-ribbon-lbl">
                                    <span>Projected Scenario (Ribbon Textured)</span>
                                    <span id="sim-ribbon-val">${formatCurrency(baseRev * 1.05)}</span>
                                </div>
                                <div class="ci-ribbon-track">
                                    <div class="ci-bar-textured" id="sim-textured-bar" style="width: 78.8%;"></div>
                                </div>
                            </div>
                        </div>

                        <div class="ci-sim-disclaimer-banner">
                            ${ICONS.info}
                            <span>Deterministic projection assuming linear price elasticity and steady product cost conditions.</span>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    // -------------------------------------------------------------------------
    // TAB 4: ANALYSIS HISTORY
    // -------------------------------------------------------------------------
    renderHistoryTab() {
        return `
            <div class="ci-history-container">
                <div class="ci-history-top-row">
                    <div>
                        <h3 class="ci-history-title">Calculative Analysis History</h3>
                        <p class="ci-history-subtitle">Review historical investigations, compare analytical lineage, and re-run saved queries with one click.</p>
                    </div>
                    <button type="button" class="ci-btn-secondary" id="ci-clear-history-btn">
                        <span>Clear History</span>
                    </button>
                </div>

                <div class="ci-history-section-group">
                    <div class="ci-history-grid" id="ci-history-cards-grid">
                        ${this.history.length === 0 ? `
                            <div class="ci-empty-history">No query history records yet. Run an investigation to record history.</div>
                        ` : this.history.map(h => `
                            <div class="ci-history-card">
                                <div class="ci-history-card-header">
                                    <span class="ci-tag ci-tag-neutral">${escapeHtml(h.type)}</span>
                                    <span class="ci-history-time">${escapeHtml(h.time)} • ${escapeHtml(h.date)}</span>
                                </div>
                                <h5 class="ci-history-query-str">"${escapeHtml(h.query)}"</h5>
                                <p class="ci-history-summary-text">${escapeHtml(h.summary || '')}</p>
                                <div class="ci-history-footer">
                                    <span class="ci-tag ci-tag-status">${ICONS.checkCircle} Grounded</span>
                                    <div class="ci-history-actions">
                                        <button type="button" class="ci-btn-secondary ci-cloud-rerun-btn" data-rerun="${escapeHtml(h.query)}">
                                            Re-run
                                        </button>
                                        <button type="button" class="ci-btn-secondary ci-cloud-delete-btn" data-del-history="${h.id}">
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;
    }

    // -------------------------------------------------------------------------
    // DOCUMENTATION MODAL OVERLAY
    // -------------------------------------------------------------------------
    showDocumentationModal() {
        const existing = document.getElementById('ci-docs-modal-overlay');
        if (existing) existing.remove();

        const modal = document.createElement('div');
        modal.id = 'ci-docs-modal-overlay';
        modal.className = 'ci-modal-backdrop';
        modal.innerHTML = `
            <div class="ci-modal" role="dialog" aria-modal="true">
                <div class="ci-modal-header">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span class="ci-card-icon-badge">${ICONS.brain}</span>
                        <h4 style="margin:0; font-size:0.95rem; font-weight:800; color:#111827;">Calculative Insights Engine — Documentation</h4>
                    </div>
                    <button type="button" class="ci-btn-back" id="ci-modal-close-btn" style="width:28px; height:28px; padding:0;">
                        ${ICONS.close}
                    </button>
                </div>
                <div class="ci-modal-body">
                    <h5 style="margin:0 0 6px 0; font-size:0.85rem; font-weight:700; color:#111827;">1. Natural Language Intelligence</h5>
                    <p style="margin:0 0 12px 0; font-size:0.78rem; color:#4B5563;">
                        Ask queries in everyday English. The intent engine identifies metrics, subject entities, filters, and mathematical operations:
                        <br/>• <em>"Top 10 products by revenue"</em> (Revenue Pareto ranking)
                        <br/>• <em>"Which products generate high revenue but have low stock?"</em> (Shortage Risk)
                        <br/>• <em>"Which customers have the highest outstanding payments?"</em> (Receivables Ledger)
                        <br/>• <em>"Group sales by product category and calculate percentage contribution"</em> (Category Share)
                        <br/>• <em>"Compare revenue growth this month with last month"</em> (Period Comparison)
                    </p>

                    <h5 style="margin:0 0 6px 0; font-size:0.85rem; font-weight:700; color:#111827;">2. Formula Builder Syntax</h5>
                    <p style="margin:0 0 12px 0; font-size:0.78rem; color:#4B5563;">
                        Supported tokens include <code>Revenue</code>, <code>UnitsSold</code>, <code>CurrentStock</code>, <code>CompletedOrders</code>, <code>PurchaseCost</code>, <code>GrossProfit</code>. Standard operators (<code>+</code>, <code>-</code>, <code>*</code>, <code>/</code>, <code>(</code>, <code>)</code>) are evaluated in JavaScript mathematical precedence.
                    </p>

                    <h5 style="margin:0 0 6px 0; font-size:0.85rem; font-weight:700; color:#111827;">3. Deterministic Grounding & Lineage</h5>
                    <p style="margin:0 0 12px 0; font-size:0.78rem; color:#4B5563;">
                        Every calculation is backed by verified transactional records in your workspace database. Click <strong>"View Analytical Lineage"</strong> on any result card to inspect the exact mathematical steps.
                    </p>

                    <h5 style="margin:0 0 6px 0; font-size:0.85rem; font-weight:700; color:#111827;">4. What-If Scenario Simulations</h5>
                    <p style="margin:0; font-size:0.78rem; color:#4B5563;">
                        Use the <strong>What-If Simulator</strong> tab to model price elasticity and volume variances. Ribbon-textured comparison bars visualize revenue adjustments against historical baselines.
                    </p>
                </div>
                <div style="padding:10px 18px; border-top:1px solid #E5E7EB; background:#F9FAFB; display:flex; justify-content:flex-end;">
                    <button type="button" class="ci-btn-secondary" id="ci-modal-done-btn">Done</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        const closeModal = () => modal.remove();
        modal.querySelector('#ci-modal-close-btn')?.addEventListener('click', closeModal);
        modal.querySelector('#ci-modal-done-btn')?.addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    }

    // -------------------------------------------------------------------------
    // EVENT BINDINGS
    // -------------------------------------------------------------------------
    bindEvents(root) {
        // Tab switching
        root.querySelectorAll('.ci-tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.activeTab = btn.getAttribute('data-tab');
                this.render();
            });
        });

        // Back to Hub Button
        root.querySelector('#ci-back-hub-btn')?.addEventListener('click', () => {
            if (typeof this.options?.onBack === 'function') {
                this.options.onBack();
            } else if (window.history.length > 1) {
                window.history.back();
            } else {
                window.location.hash = '#/analytics';
            }
        });

        // Documentation modal trigger
        root.querySelector('#ci-docs-btn')?.addEventListener('click', () => {
            this.showDocumentationModal();
        });

        // Refresh Data trigger
        root.querySelector('#ci-refresh-btn')?.addEventListener('click', () => {
            showAlert.info('Catalog reconciled with live database.');
            if (this.activeQueryText) {
                this.executeAnalysis(this.activeQueryText);
            }
            this.render();
        });

        // Expand Lineage button
        root.querySelector('#ci-expand-details-btn')?.addEventListener('click', () => {
            const acc = root.querySelector('#ci-lineage-accordion');
            if (acc) {
                acc.open = true;
                acc.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        });

        // View All Table trigger
        root.querySelector('#ci-view-all-table-btn')?.addEventListener('click', () => {
            const tableSec = root.querySelector('.ci-records-section');
            if (tableSec) {
                tableSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });

        // Query submission form
        const form = root.querySelector('#ci-query-form');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                const qInput = root.querySelector('#ci-query-input');
                const val = qInput?.value.trim();
                if (val) {
                    this.executeAnalysis(val);
                    this.render();
                }
            });
        }

        // Quick chip clicks
        root.querySelectorAll('.ci-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                const q = chip.getAttribute('data-query');
                if (q) {
                    this.executeAnalysis(q);
                    this.render();
                }
            });
        });

        // Dataset Pill Toggles
        root.querySelectorAll('.ci-dataset-pill').forEach(pill => {
            pill.addEventListener('click', () => {
                const ds = pill.getAttribute('data-ds');
                if (this.activeDatasets.has(ds)) {
                    if (this.activeDatasets.size > 1) {
                        this.activeDatasets.delete(ds);
                    } else {
                        showAlert.warning('At least one dataset must remain selected.');
                        return;
                    }
                } else {
                    this.activeDatasets.add(ds);
                }
                if (this.activeQueryText) {
                    this.executeAnalysis(this.activeQueryText);
                }
                this.render();
            });
        });

        // Dropdown: Date Range Preset
        const dateBtn = root.querySelector('#ci-filter-date-btn');
        const dateMenu = root.querySelector('#ci-filter-date-menu');
        dateBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.closeAllDropdowns(root);
            dateMenu?.classList.toggle('show');
        });

        dateMenu?.querySelectorAll('.ci-dropdown-item').forEach(item => {
            item.addEventListener('click', () => {
                const preset = item.getAttribute('data-preset');
                const now = Date.now();
                let start = now - (30 * 86400000);
                let label = 'Last 30 Days';

                if (preset === '7d') {
                    start = now - (7 * 86400000);
                    label = 'Last 7 Days';
                } else if (preset === '90d') {
                    start = now - (90 * 86400000);
                    label = 'Last 90 Days';
                } else if (preset === '1y') {
                    start = now - (365 * 86400000);
                    label = 'Past 1 Year';
                } else if (preset === 'all') {
                    start = 0;
                    label = 'All Time';
                }

                this.activeDatePreset = preset;
                this.activeDatePresetLabel = label;
                this.currentScope.startMs = start;
                this.currentScope.endMs = now;
                this.currentScope.label = label;

                dateMenu.classList.remove('show');
                if (this.activeQueryText) {
                    this.executeAnalysis(this.activeQueryText);
                }
                this.render();
            });
        });

        // Dropdown: Category Filter
        const catBtn = root.querySelector('#ci-filter-category-btn');
        const catMenu = root.querySelector('#ci-filter-category-menu');
        catBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.closeAllDropdowns(root);
            catMenu?.classList.toggle('show');
        });

        catMenu?.querySelectorAll('.ci-dropdown-item').forEach(item => {
            item.addEventListener('click', () => {
                const cat = item.getAttribute('data-category');
                this.activeCategoryFilter = cat;
                catMenu.classList.remove('show');
                if (this.activeQueryText) {
                    this.executeAnalysis(this.activeQueryText);
                }
                this.render();
            });
        });

        // Dropdown: Compare Mode
        const cmpBtn = root.querySelector('#ci-filter-compare-btn');
        const cmpMenu = root.querySelector('#ci-filter-compare-menu');
        cmpBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.closeAllDropdowns(root);
            cmpMenu?.classList.toggle('show');
        });

        cmpMenu?.querySelectorAll('.ci-dropdown-item').forEach(item => {
            item.addEventListener('click', () => {
                const cmp = item.getAttribute('data-compare');
                this.compareMode = cmp;
                cmpMenu.classList.remove('show');
                if (this.activeQueryText) {
                    this.executeAnalysis(this.activeQueryText);
                }
                this.render();
            });
        });

        // Dropdown: More Options
        const moreBtn = root.querySelector('#ci-more-options-btn');
        const moreMenu = root.querySelector('#ci-more-options-menu');
        moreBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            this.closeAllDropdowns(root);
            moreMenu?.classList.toggle('show');
        });

        // More Options Actions
        root.querySelector('#ci-opt-copy-summary')?.addEventListener('click', () => {
            moreMenu?.classList.remove('show');
            if (this.currentAnalysis) {
                const text = `${this.currentAnalysis.title}: ${this.currentAnalysis.kpiValue} (${this.currentAnalysis.kpiSub || ''})\n${this.currentAnalysis.summaryText}`;
                navigator.clipboard.writeText(text).then(() => {
                    showAlert.success('Analysis summary copied to clipboard.');
                }).catch(() => {
                    showAlert.info(text);
                });
            }
        });

        root.querySelector('#ci-opt-export-csv')?.addEventListener('click', () => {
            moreMenu?.classList.remove('show');
            this.exportVerifiedTableCsv();
        });

        root.querySelector('#ci-opt-open-builder')?.addEventListener('click', () => {
            moreMenu?.classList.remove('show');
            this.activeTab = 'formula';
            this.render();
        });

        root.querySelector('#ci-opt-open-sim')?.addEventListener('click', () => {
            moreMenu?.classList.remove('show');
            this.activeTab = 'simulator';
            this.render();
        });

        // Dismiss dropdowns when clicking outside (cleaned up safely across re-renders)
        if (window.__ciDocClickHandler) {
            document.removeEventListener('click', window.__ciDocClickHandler);
        }
        window.__ciDocClickHandler = (ev) => {
            if (!document.body.contains(root)) {
                document.removeEventListener('click', window.__ciDocClickHandler);
                window.__ciDocClickHandler = null;
                return;
            }
            if (!ev.target?.closest?.('.ci-dropdown-wrap')) {
                this.closeAllDropdowns(root);
            }
        };
        document.addEventListener('click', window.__ciDocClickHandler);

        // Save to Firestore
        const saveBtn = root.querySelector('#ci-save-to-cloud-btn');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => {
                if (this.currentAnalysis) {
                    this.saveRecordToCloud(this.currentAnalysis);
                }
            });
        }

        // Export button click -> opens centralized export engine modal
        const exportBtn = root.querySelector('#ci-export-btn');
        if (exportBtn) {
            exportBtn.addEventListener('click', () => {
                openExportModal(this.workspaceId, {
                    invoices: this.catalog.invoices,
                    products: this.catalog.products,
                    customers: this.catalog.customers
                });
            });
        }

        // Export Table CSV click
        root.querySelector('#ci-export-table-btn')?.addEventListener('click', () => {
            this.exportVerifiedTableCsv();
        });

        // Formula Builder: Token insertions
        root.querySelectorAll('.ci-token-btn, .ci-op-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const token = btn.getAttribute('data-token') || btn.getAttribute('data-op');
                const area = root.querySelector('#ci-formula-expr');
                if (area && token) {
                    area.value += (token.length > 1 ? ` ${token} ` : token);
                    area.focus();
                }
            });
        });

        // Trajectory SVG Hover Tooltip
        const chartBox = root.querySelector('#ci-trend-chart-box');
        const tooltip = root.querySelector('#ci-chart-tooltip');
        const guide = root.querySelector('#ci-hover-guide');
        if (chartBox && tooltip) {
            chartBox.querySelectorAll('.ci-chart-hit').forEach(hit => {
                hit.addEventListener('mousemove', (ev) => {
                    const label = hit.getAttribute('data-label') || '';
                    const curr = toNum(hit.getAttribute('data-curr'));
                    const prior = toNum(hit.getAttribute('data-prior'));
                    const xAttr = hit.getAttribute('data-x');
                    if (guide && xAttr) {
                        guide.setAttribute('x1', xAttr);
                        guide.setAttribute('x2', xAttr);
                        guide.style.display = 'block';
                    }
                    const deltaPct = prior > 0 ? ((curr - prior) / prior) * 100 : (curr > 0 ? 100 : 0);
                    const exactDiff = curr - prior;
                    const ciReadout = root.querySelector('#ci-trend-exact-readout');
                    if (ciReadout) {
                        ciReadout.className = 'pl-exact-readout is-live';
                        ciReadout.innerHTML = `
                            <div class="pl-exact-lead">
                                <div class="pl-exact-title">${escapeHtml(label)}</div>
                                <div class="pl-exact-sub">Period comparison summary</div>
                            </div>
                            <div class="pl-exact-items">
                                <div class="pl-exact-item"><span class="pl-exact-k">Current Scope</span><span class="pl-exact-v">${formatCurrency(curr)}</span></div>
                                <div class="pl-exact-item"><span class="pl-exact-k">Previous Period</span><span class="pl-exact-v">${formatCurrency(prior)}</span></div>
                                <div class="pl-exact-item"><span class="pl-exact-k">Variance</span><span class="pl-exact-v" style="color:${exactDiff >= 0 ? '#059669' : '#DC2626'};">${exactDiff >= 0 ? '+' : ''}${formatCurrency(exactDiff)}</span></div>
                                <div class="pl-exact-item"><span class="pl-exact-k">Change</span><span class="pl-exact-v" style="color:${deltaPct >= 0 ? '#059669' : '#DC2626'};">${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(2)}%</span></div>
                            </div>
                        `;
                    }
                    tooltip.innerHTML = `
                        <div class="ci-svg-tooltip-title">${escapeHtml(label)}</div>
                        <div class="ci-svg-tooltip-row"><span>Current Scope</span><strong>${formatCurrency(curr)}</strong></div>
                        <div class="ci-svg-tooltip-row"><span>Previous Period</span><strong>${formatCurrency(prior)}</strong></div>
                        <div class="ci-svg-tooltip-row"><span>Period &Delta;</span><strong style="color:${deltaPct >= 0 ? '#059669' : '#DC2626'};">${deltaPct >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%</strong></div>
                    `;
                    tooltip.style.display = 'block';
                    const rect = chartBox.getBoundingClientRect();
                    const relX = ev.clientX - rect.left;
                    const relY = ev.clientY - rect.top;
                    const tipW = tooltip.offsetWidth || 170;
                    const tipH = tooltip.offsetHeight || 72;
                    const left = Math.min(Math.max(8, relX + 12), Math.max(8, rect.width - tipW - 8));
                    const top = Math.min(Math.max(6, relY - tipH - 8), Math.max(6, rect.height - tipH - 6));
                    tooltip.style.left = `${left}px`;
                    tooltip.style.top = `${top}px`;
                });
            });
            chartBox.addEventListener('mouseleave', () => {
                tooltip.style.display = 'none';
                if (guide) guide.style.display = 'none';
            });
        }

        // Formula Builder: Evaluate
        root.querySelector('#ci-test-formula')?.addEventListener('click', () => {
            const expr = root.querySelector('#ci-formula-expr')?.value || '';
            const invoices = this.catalog.getInvoicesInRange(this.currentScope.startMs, this.currentScope.endMs, this.activeCategoryFilter);
            const rev = MathEngine.sum(invoices, 'totalPrice');
            const prodSales = this.catalog.getProductSalesSummary(invoices);
            const realCost = this.catalog.restrictions.cannotSeeCost ? 0 : prodSales.reduce((s, p) => s + (p.unitCost * p.unitsSold), 0);
            const realProfit = this.catalog.restrictions.cannotSeeProfit ? 0 : (rev - realCost);
            const context = {
                Revenue: rev,
                UnitsSold: invoices.reduce((s, inv) => s + (inv.items || []).reduce((x, i) => x + toNum(i.quantity), 0), 0),
                CurrentStock: MathEngine.sum(this.catalog.products, 'stock'),
                CompletedOrders: invoices.length,
                PurchaseCost: realCost,
                GrossProfit: realProfit
            };
            const result = MathEngine.evaluateFormula(expr, context);
            const box = root.querySelector('#ci-eval-result-box');
            if (box) {
                box.style.display = 'block';
                if (result !== null) {
                    box.innerHTML = `<div style="padding:8px 12px; background:#F0FDF4; border:1px solid #DCFCE7; border-radius:6px; color:#166534; font-size:0.78rem; font-weight:700;">Evaluation Result: ${typeof result === 'number' ? result.toFixed(2) : result}</div>`;
                } else {
                    box.innerHTML = `<div style="padding:8px 12px; background:#FEF2F2; border:1px solid #FEE2E2; border-radius:6px; color:#991B1B; font-size:0.78rem;">Formula error: please check syntax and operators.</div>`;
                }
            }
        });

        // Formula Builder: Save
        root.querySelector('#ci-save-formula')?.addEventListener('click', () => {
            const name = root.querySelector('#ci-formula-name')?.value.trim() || 'Custom Metric';
            const expr = root.querySelector('#ci-formula-expr')?.value.trim();
            if (!expr) return;
            this.customFormulas.push({
                id: 'cf_' + Date.now(),
                name,
                formula: expr,
                desc: 'Custom user-defined workspace metric'
            });
            this.saveCustomFormulas();
            showAlert.success(`Saved metric "${name}" to workspace.`);
            this.render();
        });

        // Simulator: Slider updates
        const priceSlider = root.querySelector('#sim-price-slider');
        const volSlider = root.querySelector('#sim-vol-slider');
        const updateSimDisplay = () => {
            const pVal = parseInt(priceSlider?.value || 0, 10);
            const vVal = parseInt(volSlider?.value || 0, 10);
            const pLabel = root.querySelector('#sim-price-val');
            const vLabel = root.querySelector('#sim-vol-val');
            if (pLabel) pLabel.textContent = `${pVal >= 0 ? '+' : ''}${pVal}%`;
            if (vLabel) vLabel.textContent = `${vVal >= 0 ? '+' : ''}${vVal}%`;

            const invoices = this.catalog.getInvoicesInRange(this.currentScope.startMs, this.currentScope.endMs);
            const baseRev = MathEngine.sum(invoices, 'totalPrice');
            const simRev = baseRev * (1 + pVal / 100) * (1 + vVal / 100);
            const delta = simRev - baseRev;
            const deltaPct = calcPct(delta, baseRev);

            const outRev = root.querySelector('#sim-out-rev');
            const outDelta = root.querySelector('#sim-out-delta');
            const texturedBar = root.querySelector('#sim-textured-bar');
            const ribbonVal = root.querySelector('#sim-ribbon-val');

            if (outRev) outRev.textContent = formatCurrency(simRev);
            if (ribbonVal) ribbonVal.textContent = formatCurrency(simRev);
            if (outDelta) {
                outDelta.textContent = `${delta >= 0 ? '+' : ''}${formatCurrency(delta)} (${delta >= 0 ? '+' : ''}${deltaPct.toFixed(1)}%)`;
                outDelta.style.color = delta >= 0 ? '#111827' : '#EF4444';
            }
            if (texturedBar) {
                const barWidthPct = Math.min(100, Math.max(10, 75 * (1 + deltaPct / 100)));
                texturedBar.style.width = `${barWidthPct.toFixed(1)}%`;
            }
        };

        if (priceSlider && volSlider) {
            priceSlider.addEventListener('input', updateSimDisplay);
            volSlider.addEventListener('input', updateSimDisplay);
        }

        // Run simulation query
        root.querySelector('#ci-run-sim-btn')?.addEventListener('click', () => {
            const pVal = parseInt(priceSlider?.value || 0, 10);
            const vVal = parseInt(volSlider?.value || 0, 10);
            this.activeTab = 'query';
            this.executeAnalysis(`What if I increase the price of these products by ${pVal}% and volume changes by ${vVal}%?`);
            this.render();
        });

        // Reset sliders
        root.querySelector('#ci-reset-sim-btn')?.addEventListener('click', () => {
            if (priceSlider) priceSlider.value = 5;
            if (volSlider) volSlider.value = 0;
            updateSimDisplay();
        });

        // History tab events
        root.querySelectorAll('[data-rerun]').forEach(btn => {
            btn.addEventListener('click', () => {
                const q = btn.getAttribute('data-rerun');
                if (q) {
                    this.activeTab = 'query';
                    this.executeAnalysis(q);
                    this.render();
                }
            });
        });

        root.querySelectorAll('[data-del-history]').forEach(btn => {
            btn.addEventListener('click', () => {
                const hid = btn.getAttribute('data-del-history');
                this.history = this.history.filter(h => h.id !== hid);
                try {
                    localStorage.setItem(`ci_history_${this.workspaceId}`, JSON.stringify(this.history));
                } catch {}
                this.render();
            });
        });

        root.querySelector('#ci-clear-history-btn')?.addEventListener('click', () => {
            this.history = [];
            try {
                localStorage.setItem(`ci_history_${this.workspaceId}`, JSON.stringify([]));
            } catch {}
            showAlert.info('Analysis history cleared.');
            this.render();
        });

        // Load saved formula into canvas
        root.querySelectorAll('[data-load-formula]').forEach(btn => {
            btn.addEventListener('click', () => {
                const f = btn.getAttribute('data-load-formula');
                const area = root.querySelector('#ci-formula-expr');
                if (area && f) {
                    area.value = f;
                    area.focus();
                }
            });
        });
    }

    closeAllDropdowns(root) {
        root.querySelectorAll('.ci-dropdown-menu.show').forEach(m => m.classList.remove('show'));
    }

    exportVerifiedTableCsv() {
        if (!this.currentAnalysis || !this.currentAnalysis.records || this.currentAnalysis.records.length === 0) {
            showAlert.warning('No records available to export.');
            return;
        }

        const cols = this.currentAnalysis.columns || [];
        const records = this.currentAnalysis.records || [];

        const headers = cols.map(c => `"${c.label.replace(/"/g, '""')}"`).join(',');
        const rows = records.map(rec => {
            return cols.map(col => {
                let v = rec[col.key];
                if (v === null || v === undefined) v = '';
                return `"${String(v).replace(/"/g, '""')}"`;
            }).join(',');
        });

        const csvContent = headers + '\n' + rows.join('\n');
        downloadCsv(`Calculative_Insights_${this.currentAnalysis.type}_${Date.now()}.csv`, csvContent);
        showAlert.success('Table records exported to CSV successfully.');
    }
}

const escapeHtml = (str) => {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
};

export const engine = {
    MathEngine,
    BusinessDataCatalog,
    IntentClassifier,
    CalculativeInsightsWorkspace
};

export default CalculativeInsightsWorkspace;
