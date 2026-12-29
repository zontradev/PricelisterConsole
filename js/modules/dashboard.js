// =========================================================================
// PRICE LISTER — EXECUTIVE GEOGRAPHY & INTELLIGENCE DASHBOARD
// User-Controlled Filters · Geographical Analytics · 4-Form Chart Engine
// =========================================================================

import { getProductService } from '../services/productService.js';
import { getInvoiceService } from '../services/invoiceService.js';
import { getCategoryService } from '../services/categoryService.js';
import { getPeopleService } from '../services/peopleService.js';
import { getRegionService, getWorkspaceGeoContext, findCountryMeta } from '../services/regionService.js';
import { formatCurrency } from '../utilities.js';
import { authService } from '../../firebase/auth.js';
import { getRepoCache } from '../../firebase/firestore.js';
import { openInvoiceDetailsModal } from './invoiceDetailsModal.js';
import { openExportModal } from './exportEngine.js';
import { CalculativeInsightsWorkspace } from './businessInsightsEngine.js';
import { mountExecutiveOverviewAnalyzer } from './executiveOverviewBar.js';
import { serverAnalyticsService, MAX_WINDOW_SIZE } from '../services/serverAnalyticsService.js';
import { showAlert } from '../alert-handler.js';
import { getUserRestrictions } from '../auth-handler.js';

const escapeHtml = (str) => String(str || '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[m]));

const getInvoiceTime = (inv) => {
    if (!inv) return 0;
    const raw = inv.timestamp ?? inv.createdAt;
    if (!raw) return 0;
    if (typeof raw === 'number') return raw;
    if (typeof raw.toDate === 'function') return raw.toDate().getTime();
    if (typeof raw.seconds === 'number') return raw.seconds * 1000;
    const p = new Date(raw).getTime();
    return isNaN(p) ? 0 : p;
};

const getEntityImage = (item) =>
    item ? (item.imageUrl || item.imageUri || item.logoUrl || item.photoUrl || item.logo || item.avatar || '') : '';

const calculateDateRange = (filterKey, customStart = null, customEnd = null) => {
    const cur = new Date();
    const endOfToday = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), 23, 59, 59, 999).getTime();

    if (filterKey === 'CUSTOM' && customStart && customEnd) {
        const s = new Date(customStart + 'T00:00:00').getTime();
        const e = new Date(customEnd + 'T23:59:59.999').getTime();
        if (!isNaN(s) && !isNaN(e)) {
            const fmt = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
            return { start: Math.min(s, e), end: Math.max(s, e), label: `${fmt(Math.min(s, e))} – ${fmt(Math.max(s, e))}`, key: 'CUSTOM' };
        }
    }
    const presets = {
        TODAY: () => {
            const s = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), 0, 0, 0, 0).getTime();
            return { start: s, end: endOfToday, label: 'Today', key: 'TODAY' };
        },
        '7D': () => {
            const s = new Date(cur.getTime() - 7 * 86400000);
            s.setHours(0, 0, 0, 0);
            return { start: s.getTime(), end: endOfToday, label: 'Last 7 Days', key: '7D' };
        },
        '30D': () => {
            const s = new Date(cur.getTime() - 30 * 86400000);
            s.setHours(0, 0, 0, 0);
            return { start: s.getTime(), end: endOfToday, label: 'Last 30 Days', key: '30D' };
        },
        '90D': () => {
            const s = new Date(cur.getTime() - 90 * 86400000);
            s.setHours(0, 0, 0, 0);
            return { start: s.getTime(), end: endOfToday, label: 'Last 90 Days', key: '90D' };
        },
        THIS_YEAR: () => {
            const s = new Date(cur.getFullYear(), 0, 1, 0, 0, 0, 0).getTime();
            return { start: s, end: endOfToday, label: `Year ${cur.getFullYear()}`, key: 'THIS_YEAR' };
        },
        ALL_TIME: () => ({ start: 0, end: Infinity, label: 'All Time', key: 'ALL_TIME' })
    };
    return (presets[filterKey] || presets['30D'])();
};

const calculateComparisonRange = (range, compareMode) => {
    if (!range || compareMode === 'NONE' || range.start === 0 || range.end === Infinity) return null;
    const duration = Math.max(86400000, range.end - range.start);
    if (compareMode === 'PREVIOUS_MONTH') {
        const s = new Date(range.start);
        const e = new Date(range.end);
        s.setMonth(s.getMonth() - 1);
        e.setMonth(e.getMonth() - 1);
        return { start: s.getTime(), end: e.getTime(), label: 'vs prev month' };
    }
    if (compareMode === 'PREVIOUS_YEAR') {
        const s = new Date(range.start);
        const e = new Date(range.end);
        s.setFullYear(s.getFullYear() - 1);
        e.setFullYear(e.getFullYear() - 1);
        return { start: s.getTime(), end: e.getTime(), label: 'vs prev year' };
    }
    return { start: range.start - duration, end: range.start - 1, label: 'vs prev period' };
};

const calcPercentageChange = (current, previous) => {
    const c = Number(current) || 0;
    const p = Number(previous) || 0;
    if (p === 0) return { val: c > 0 ? 100 : 0, text: c > 0 ? '+100%' : '0.0%', isPositive: true };
    const diff = ((c - p) / p) * 100;
    return { val: diff, text: `${diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(1)}%`, isPositive: diff >= 0 };
};

const renderCountryFlag = (countryNameOrCode, size = 16) => {
    const meta = findCountryMeta(countryNameOrCode);
    const code = (meta?.code || '').toLowerCase();
    if (!code || code.length !== 2) return '';
    return `<img src="https://flagcdn.com/w40/${escapeHtml(code)}.png" srcset="https://flagcdn.com/w80/${escapeHtml(code)}.png 2x" alt="${escapeHtml(meta.name || code.toUpperCase())}" width="${size}" height="${Math.round(size * 0.72)}" style="display:inline-block; vertical-align:middle; border-radius:2px; object-fit:cover; box-shadow:0 0 0 1px rgba(15,23,42,0.14); flex-shrink:0;" onerror="this.style.display='none'" />`;
};

const generateSvgSparkline = (points, color = '#0284c7', gradId = 'grad-spark') => {
    const pts = (points && points.length > 1) ? points : [12, 14, 13, 16, 18, 17, 21];
    const w = 220;
    const h = 34;
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const range = (max - min) || 1;
    const coords = pts.map((v, i) => ({
        x: (i / (pts.length - 1 || 1)) * w,
        y: (h - 4) - ((v - min) / range) * (h - 8)
    }));
    const linePath = coords.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L ${w},${h} L 0,${h} Z`;
    return `
        <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="width:100%; height:30px; display:block; overflow:visible;">
            <defs>
                <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="${color}" stop-opacity="0.22"/>
                    <stop offset="100%" stop-color="${color}" stop-opacity="0.0"/>
                </linearGradient>
            </defs>
            <path d="${areaPath}" fill="url(#${gradId})"/>
            <path d="${linePath}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
    `;
};

// 4-Form Interactive Dashboard Chart Engine (Progressive · Critical Bar · Connector · Geometry)
const renderDashMultiChart = (dataPoints, options = {}) => {
    const height = options.height || 235;
    const padding = { top: 28, right: 14, bottom: 34, left: 44 };
    const strokeColor = options.strokeColor || '#0284c7';
    const uid = Math.random().toString(36).substring(2, 9);
    const wrapId = 'dash_chart_' + uid;
    const initialMode = options.mode || 'progressive';
    const showMeanInit = options.showMean !== false;
    const showDeltaInit = options.showDelta !== false;
    const isCount = Boolean(options.isCount);
    const isPercent = Boolean(options.isPercent);
    const animate = options.animate !== false;
    const fmt = (v) => isPercent ? `${Number(v || 0).toFixed(1)}%` : (isCount ? Number(v || 0).toLocaleString() : formatCurrency(v));
    const cmpMeta = options.compareMeta || null; // { labelA, labelB, colorA, colorB }

    if (!dataPoints || dataPoints.length === 0) {
        return `<div style="text-align:center; padding:2.5rem 1rem; color:#64748b; font-size:0.86rem;">No data points match the active filters or metric criteria.</div>`;
    }

    const pts = dataPoints.map((d, i) => {
        const val = Number(d.value) || 0;
        const valB = cmpMeta ? (Number(d.valueB) || 0) : 0;
        const prev = i > 0 ? (Number(dataPoints[i - 1].value) || 0) : val;
        const delta = i > 0 ? (val - prev) : 0;
        const deltaPct = prev > 0 ? ((delta / prev) * 100) : 0;
        return {
            label: String(d.label || `#${i + 1}`),
            fullLabel: String(d.fullLabel || d.label || `#${i + 1}`),
            value: val,
            valueB: valB,
            meta: d.meta ? String(d.meta) : '',
            isUp: delta >= 0,
            delta,
            deltaPct
        };
    });

    const values = pts.map(p => p.value);
    const valuesB = cmpMeta ? pts.map(p => p.valueB) : [];
    const n = values.length;
    const totalSum = values.reduce((a, b) => a + b, 0);
    const totalSumB = cmpMeta ? valuesB.reduce((a, b) => a + b, 0) : 0;
    const meanVal = n > 0 ? totalSum / n : 0;
    const meanValB = cmpMeta && n > 0 ? totalSumB / n : 0;
    const stdDev = Math.sqrt(n > 0 ? values.reduce((a, v) => a + Math.pow(v - meanVal, 2), 0) / n : 0);
    const cv = meanVal > 0 ? stdDev / meanVal : 0;
    const maxValue = Math.max(...values, ...(cmpMeta ? valuesB : [0]), 10);
    const spreadVal = Math.max(...values) - Math.min(...values);
    const netDeltaPct = values[0] > 0 ? (((values[n - 1] - values[0]) / values[0]) * 100) : 0;

    const buildSvg = (modeName, svgWidth) => {
        const plotWidth = svgWidth - padding.left - padding.right;
        const plotHeight = height - padding.top - padding.bottom;
        const baselineY = padding.top + plotHeight;
        const meanY = padding.top + plotHeight - (meanVal / maxValue) * plotHeight;
        const gradId = `dg_${modeName}_${uid}`;
        const hatchId = `dh_${modeName}_${uid}`;
        const hatchUp = `dhu_${uid}`;
        const hatchDn = `dhd_${uid}`;
        const arrowId = `dar_${uid}`;
        const colorA = cmpMeta ? (cmpMeta.colorA || '#0284c7') : strokeColor;
        const colorB = cmpMeta ? (cmpMeta.colorB || '#10b981') : '#10b981';

        const coords = pts.map((p, i) => ({
            ...p,
            i,
            x: padding.left + (n > 1 ? (i / (n - 1)) * plotWidth : plotWidth / 2),
            y: padding.top + plotHeight - (p.value / maxValue) * plotHeight,
            yB: cmpMeta ? (padding.top + plotHeight - (p.valueB / maxValue) * plotHeight) : baselineY
        }));

        const pathD = coords.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
        const pathDB = cmpMeta ? coords.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.yB.toFixed(1)}`).join(' ') : '';
        const areaD = `${pathD} L ${coords[n - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
        const stepD = coords.reduce((acc, pt, i) => {
            if (i === 0) return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
            const prev = coords[i - 1];
            const midX = ((prev.x + pt.x) / 2).toFixed(1);
            return `${acc} L ${midX} ${prev.y.toFixed(1)} L ${midX} ${pt.y.toFixed(1)} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
        }, '');
        const stepDB = cmpMeta ? coords.reduce((acc, pt, i) => {
            if (i === 0) return `M ${pt.x.toFixed(1)} ${pt.yB.toFixed(1)}`;
            const prev = coords[i - 1];
            const midX = ((prev.x + pt.x) / 2).toFixed(1);
            return `${acc} L ${midX} ${prev.yB.toFixed(1)} L ${midX} ${pt.yB.toFixed(1)} L ${pt.x.toFixed(1)} ${pt.yB.toFixed(1)}`;
        }, '') : '';
        const barW = Math.max(cmpMeta ? 10 : 14, Math.min(cmpMeta ? 20 : 38, (plotWidth / Math.max(n, 1)) * (cmpMeta ? 0.34 : 0.54)));

        let bodyMarkup = '';
        if (modeName === 'progressive') {
            bodyMarkup = `
                <path d="${areaD}" fill="url(#${gradId})" class="${animate ? 'dash-area-fill-up' : ''}"/>
                <path d="${areaD}" fill="url(#${hatchId})" opacity="0.35" class="${animate ? 'dash-area-fill-up' : ''}"/>
                <path d="${pathD}" fill="none" stroke="${colorA}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="${animate ? 'quantum-spark-line' : ''}"/>
                ${cmpMeta ? `<path d="${pathDB}" fill="none" stroke="${colorB}" stroke-width="2.3" stroke-dasharray="5,3" stroke-linecap="round" stroke-linejoin="round" class="${animate ? 'quantum-spark-line' : ''}"/>` : ''}
                ${coords.map(pt => `<line x1="${pt.x.toFixed(1)}" y1="${pt.y.toFixed(1)}" x2="${pt.x.toFixed(1)}" y2="${baselineY.toFixed(1)}" stroke="${colorA}" stroke-dasharray="3,3" stroke-width="1.1" opacity="0.4"/>`).join('')}
            `;
        } else if (modeName === 'bar') {
            bodyMarkup = coords.map(pt => {
                const delayStyle = animate ? `animation-delay:${pt.i * 42}ms;` : '';
                if (cmpMeta) {
                    const rawHA = baselineY - pt.y;
                    const rawHB = baselineY - pt.yB;
                    const bHA = pt.value > 0 ? Math.max(5, rawHA) : 2;
                    const bHB = pt.valueB > 0 ? Math.max(5, rawHB) : 2;
                    const yA = baselineY - bHA;
                    const yB = baselineY - bHB;
                    return `
                        <rect class="chart-bar-rect ${animate ? 'dash-bar-rise' : ''}" style="${delayStyle}" x="${(pt.x - barW - 2).toFixed(1)}" y="${yA.toFixed(1)}" width="${barW.toFixed(1)}" height="${bHA.toFixed(1)}" rx="3.5" fill="${colorA}" fill-opacity="${pt.value > 0 ? '0.9' : '0.35'}" stroke="${colorA}" stroke-width="0.8"/>
                        <rect class="chart-bar-rect ${animate ? 'dash-bar-rise' : ''}" style="${delayStyle}" x="${(pt.x + 2).toFixed(1)}" y="${yB.toFixed(1)}" width="${barW.toFixed(1)}" height="${bHB.toFixed(1)}" rx="3.5" fill="${colorB}" fill-opacity="${pt.valueB > 0 ? '0.88' : '0.35'}" stroke="${colorB}" stroke-width="0.8"/>
                    `;
                }
                const c = pt.isUp ? '#10b981' : '#ef4444';
                const pFill = pt.isUp ? hatchUp : hatchDn;
                const bH = pt.value > 0 ? Math.max(5, baselineY - pt.y) : 2;
                const yTop = baselineY - bH;
                return `
                    ${pt.value > 0 ? `<line x1="${pt.x.toFixed(1)}" y1="${Math.max(padding.top, yTop - 8).toFixed(1)}" x2="${pt.x.toFixed(1)}" y2="${baselineY.toFixed(1)}" stroke="${c}" stroke-width="1.5" opacity="0.75"/>` : ''}
                    <rect class="chart-bar-rect ${animate ? 'dash-bar-rise' : ''}" style="${delayStyle}" x="${(pt.x - barW / 2).toFixed(1)}" y="${yTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${bH.toFixed(1)}" rx="3.5" fill="${c}" fill-opacity="${pt.value > 0 ? '0.88' : '0.35'}" stroke="${c}" stroke-width="0.8"/>
                    ${pt.value > 0 ? `<rect class="${animate ? 'dash-bar-rise' : ''}" style="${delayStyle}" x="${(pt.x - barW / 2).toFixed(1)}" y="${yTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${bH.toFixed(1)}" rx="3.5" fill="url(#${pFill})" pointer-events="none"/>` : ''}
                `;
            }).join('');
        } else if (modeName === 'connector') {
            bodyMarkup = `
                <path d="${stepD}" fill="none" stroke="${colorA}" stroke-width="2.3" stroke-linejoin="round" marker-mid="url(#${arrowId})" class="${animate ? 'quantum-spark-line' : ''}"/>
                ${cmpMeta ? `<path d="${stepDB}" fill="none" stroke="${colorB}" stroke-width="2.1" stroke-dasharray="4,3" stroke-linejoin="round" class="${animate ? 'quantum-spark-line' : ''}"/>` : ''}
                ${coords.map(pt => `<rect class="${animate ? 'dash-bar-rise' : ''}" style="${animate ? `animation-delay:${pt.i * 38}ms;` : ''}" x="${(pt.x - 4).toFixed(1)}" y="${pt.y.toFixed(1)}" width="8" height="${Math.max(2, baselineY - pt.y).toFixed(1)}" rx="2" fill="url(#${hatchId})" stroke="${colorA}" stroke-width="0.8" opacity="0.6"/>`).join('')}
            `;
        }

        const colHitW = Math.max(28, plotWidth / Math.max(n, 1));

        return `
            <svg viewBox="0 0 ${svgWidth} ${height}" preserveAspectRatio="none" style="width:100%; height:${height}px; overflow:visible; display:block;">
                <defs>
                    <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.26"/>
                        <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.02"/>
                    </linearGradient>
                    <pattern id="${hatchId}" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                        <line x1="0" y1="0" x2="0" y2="6" stroke="${strokeColor}" stroke-width="1.4" stroke-opacity="0.22"/>
                    </pattern>
                    <pattern id="${hatchUp}" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                        <line x1="0" y1="0" x2="0" y2="6" stroke="#ffffff" stroke-width="1.5" stroke-opacity="0.32"/>
                    </pattern>
                    <pattern id="${hatchDn}" width="6" height="6" patternTransform="rotate(-45 0 0)" patternUnits="userSpaceOnUse">
                        <line x1="0" y1="0" x2="0" y2="6" stroke="#ffffff" stroke-width="1.5" stroke-opacity="0.32"/>
                    </pattern>
                    <marker id="${arrowId}" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="${strokeColor}"/>
                    </marker>
                </defs>
                <line x1="${padding.left}" y1="${padding.top}" x2="${svgWidth - padding.right}" y2="${padding.top}" stroke="#e2e8f0" stroke-dasharray="3,3"/>
                <line x1="${padding.left}" y1="${(padding.top + plotHeight / 2).toFixed(1)}" x2="${svgWidth - padding.right}" y2="${(padding.top + plotHeight / 2).toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3,3"/>
                <line x1="${padding.left}" y1="${baselineY}" x2="${svgWidth - padding.right}" y2="${baselineY}" stroke="#cbd5e1"/>
                <text x="4" y="${padding.top + 4}" font-size="10" font-weight="600" fill="#64748b">${escapeHtml(fmt(maxValue))}</text>
                <text x="4" y="${baselineY}" font-size="10" font-weight="600" fill="#64748b">0</text>
                ${bodyMarkup}
                <g class="dash-mean-layer" style="display:${showMeanInit ? 'block' : 'none'};">
                    <line x1="${padding.left}" y1="${meanY.toFixed(1)}" x2="${svgWidth - padding.right}" y2="${meanY.toFixed(1)}" stroke="#475569" stroke-dasharray="5,4" stroke-width="1.3" opacity="0.8"/>
                    <rect x="${(svgWidth - padding.right - 64).toFixed(1)}" y="${Math.max(4, meanY - 10).toFixed(1)}" width="62" height="16" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
                    <text x="${(svgWidth - padding.right - 33).toFixed(1)}" y="${Math.max(15, meanY + 1).toFixed(1)}" font-size="9.5" font-weight="800" fill="#09090b" text-anchor="middle">&mu; ${escapeHtml(fmt(meanVal))}</text>
                </g>
                ${coords.map(pt => {
                    const c = cmpMeta ? (cmpMeta.colorA || '#0284c7') : (modeName === 'bar' ? (pt.isUp ? '#10b981' : '#ef4444') : strokeColor);
                    const deltaTxt = pt.i > 0 ? `${pt.delta >= 0 ? '+' : ''}${pt.deltaPct.toFixed(1)}%` : 'Base';
                    const cmpTip = cmpMeta ? `${cmpMeta.labelA}: ${fmt(pt.value)} vs ${cmpMeta.labelB}: ${fmt(pt.valueB)}` : '';
                    const metaStr = [cmpTip, pt.meta, !cmpMeta ? deltaTxt : ''].filter(Boolean).join(' • ');
                    const showDots = modeName !== 'bar';
                    return `
                        <g class="dash-chart-node" data-label="${escapeHtml(pt.fullLabel)}" data-value="${escapeHtml(cmpMeta ? `${fmt(pt.value)} vs ${fmt(pt.valueB)}` : fmt(pt.value))}" data-meta="${escapeHtml(metaStr)}" style="cursor:pointer;">
                            <line class="dash-hover-crosshair" x1="${pt.x.toFixed(1)}" y1="${padding.top}" x2="${pt.x.toFixed(1)}" y2="${baselineY}" stroke="#94a3b8" stroke-dasharray="3,3" stroke-width="1.1" opacity="0"/>
                            ${showDots ? `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.5" fill="#ffffff" stroke="${c}" stroke-width="2.5" class="dash-point-circle ${animate ? 'dash-node-pop' : ''}" style="${animate ? `animation-delay:${pt.i * 35}ms;` : ''}transition:r 0.16s ease;"/>` : ''}
                            ${showDots && cmpMeta ? `<circle cx="${pt.x.toFixed(1)}" cy="${pt.yB.toFixed(1)}" r="4" fill="#ffffff" stroke="${cmpMeta.colorB || '#10b981'}" stroke-width="2.3" class="${animate ? 'dash-node-pop' : ''}" style="${animate ? `animation-delay:${pt.i * 35}ms;` : ''}"/>` : ''}
                            ${pt.i > 0 && !cmpMeta ? `<text class="dash-delta-lbl" x="${pt.x.toFixed(1)}" y="${Math.max(12, pt.y - 10).toFixed(1)}" font-size="9" font-weight="800" fill="${pt.isUp ? '#059669' : '#dc2626'}" text-anchor="middle" style="display:${showDeltaInit ? 'block' : 'none'};">${deltaTxt}</text>` : ''}
                            <rect x="${(pt.x - colHitW / 2).toFixed(1)}" y="${padding.top}" width="${colHitW.toFixed(1)}" height="${(plotHeight + 16).toFixed(1)}" fill="transparent"/>
                        </g>
                        <text x="${pt.x.toFixed(1)}" y="${height - 10}" font-size="10.5" font-weight="600" fill="#64748b" text-anchor="middle">${escapeHtml(pt.label)}</text>
                    `;
                }).join('')}
            </svg>
        `;
    };

    const buildGeoStage = () => {
        const geoPts = pts.slice(0, 10);
        const rSize = 186;
        const cx = rSize / 2;
        const cy = rSize / 2;
        const rMax = 66;
        const cnt = Math.max(3, geoPts.length);
        const polyPts = geoPts.map((p, idx) => {
            const ang = (Math.PI * 2 * idx) / cnt - Math.PI / 2;
            const norm = Math.max(0.16, p.value / maxValue);
            return {
                x: cx + Math.cos(ang) * rMax * norm,
                y: cy + Math.sin(ang) * rMax * norm,
                ax: cx + Math.cos(ang) * rMax,
                ay: cy + Math.sin(ang) * rMax,
                lx: cx + Math.cos(ang) * (rMax + 14),
                ly: cy + Math.sin(ang) * (rMax + 14),
                p
            };
        });
        return `
            <div class="chart-geo-stage">
                <div class="chart-geo-blocks">
                    ${geoPts.map((p, idx) => {
                        const share = totalSum > 0 ? ((p.value / totalSum) * 100) : 0;
                        return `
                            <div class="chart-geo-tile dash-chart-node" data-label="${escapeHtml(p.fullLabel)}" data-value="${escapeHtml(fmt(p.value))}" data-meta="${share.toFixed(1)}% share${p.meta ? ' • ' + escapeHtml(p.meta) : ''}" style="flex:${Math.max(18, Math.round(share))} 1 120px;">
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:4px;">
                                    <span style="font-size:0.72rem; font-weight:800; color:#09090b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(p.label)}</span>
                                    <span style="font-size:0.66rem; font-weight:800; color:${p.isUp ? '#059669' : '#dc2626'};">${share.toFixed(1)}%</span>
                                </div>
                                <div style="font-size:0.86rem; font-weight:800; color:#09090b; margin-bottom:5px;">${escapeHtml(fmt(p.value))}</div>
                                <div style="width:100%; height:4px; background:#f1f5f9; border-radius:999px; overflow:hidden;">
                                    <div class="${animate ? 'dash-geo-bar-fill' : ''}" style="width:${Math.max(8, Math.round((p.value / maxValue) * 100))}%; height:100%; background:${strokeColor}; ${animate ? `animation-delay:${idx * 40}ms;` : ''}"></div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
                <div class="chart-geo-radar">
                    <div style="font-size:10px; font-weight:800; text-transform:uppercase; color:#64748b; margin-bottom:4px;">Geometry Vector (&sigma;/&mu; ${cv.toFixed(2)})</div>
                    <svg width="${rSize}" height="${rSize}" viewBox="0 0 ${rSize} ${rSize}">
                        <defs>
                            <pattern id="dgh_${uid}" width="5" height="5" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                                <line x1="0" y1="0" x2="0" y2="5" stroke="${strokeColor}" stroke-width="1.2" stroke-opacity="0.25"/>
                            </pattern>
                        </defs>
                        ${[0.33, 0.66, 1].map(f => `<circle cx="${cx}" cy="${cy}" r="${(rMax * f).toFixed(1)}" fill="none" stroke="#cbd5e1" stroke-dasharray="2,2"/>`).join('')}
                        ${polyPts.map(pt => `<line x1="${cx}" y1="${cy}" x2="${pt.ax.toFixed(1)}" y2="${pt.ay.toFixed(1)}" stroke="#e2e8f0"/>`).join('')}
                        <polygon class="${animate ? 'dash-radar-poly' : ''}" points="${polyPts.map(pt => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ')}" fill="url(#dgh_${uid})" stroke="${strokeColor}" stroke-width="2" stroke-linejoin="round"/>
                        ${polyPts.map(pt => `
                            <polygon points="${pt.x.toFixed(1)},${(pt.y - 4).toFixed(1)} ${(pt.x + 4).toFixed(1)},${pt.y.toFixed(1)} ${pt.x.toFixed(1)},${(pt.y + 4).toFixed(1)} ${(pt.x - 4).toFixed(1)},${pt.y.toFixed(1)}" fill="#ffffff" stroke="${strokeColor}" stroke-width="2"/>
                            <text x="${pt.lx.toFixed(1)}" y="${pt.ly.toFixed(1)}" font-size="8.5" font-weight="700" fill="#475569" text-anchor="middle">${escapeHtml(pt.p.label.slice(0, 6))}</text>
                        `).join('')}
                    </svg>
                </div>
            </div>
        `;
    };

    const autoWidth = n > 12 ? Math.max(1420, n * 92) : 1420;
    const scrollWidth = Math.max(1680, n * 105);

    return `
        <div id="${wrapId}" class="dash-chart-engine" data-auto-scroll="${n > 12 ? '1' : '0'}" style="position:relative; width:100%;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                <div class="chart-mode-tabs">
                    ${[
                        { id: 'progressive', lbl: 'Progressive' },
                        { id: 'bar', lbl: 'Critical Bar' },
                        { id: 'connector', lbl: 'Connector' },
                        { id: 'geometry', lbl: 'Geometry' }
                    ].map(m => `
                        <button type="button" class="chart-mode-btn dash-chart-mode-btn ${initialMode === m.id ? 'active' : ''}" data-mode="${m.id}">${m.lbl}</button>
                    `).join('')}
                </div>
                <div class="chart-calc-toggles">
                    <button type="button" class="chart-calc-btn dash-mean-toggle ${showMeanInit ? 'active' : ''}" title="Toggle μ Mean Line">&mu; Mean</button>
                    <button type="button" class="chart-calc-btn dash-delta-toggle ${showDeltaInit ? 'active' : ''}" title="Toggle Δ% Labels">&Delta;%</button>
                    <button type="button" class="chart-calc-btn dash-scroll-btn active" data-scroll="auto">Auto</button>
                    <button type="button" class="chart-calc-btn dash-scroll-btn" data-scroll="scroll">Scroll</button>
                    <button type="button" class="chart-calc-btn dash-scroll-btn" data-scroll="fit" title="Fit width">&gt;|&lt;</button>
                </div>
            </div>

            <div class="chart-tooltip-bubble" style="display:none; position:absolute; pointer-events:none; z-index:40; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; padding:6px 10px; box-shadow:0 8px 20px rgba(15,23,42,0.12); min-width:120px;">
                <div class="tip-val" style="font-size:0.9rem; font-weight:800; color:#09090b;">0</div>
                <div class="tip-lbl" style="font-size:0.73rem; color:#475569; font-weight:700; margin-top:2px;">—</div>
                <div class="tip-meta" style="font-size:0.69rem; color:#64748b; font-weight:600; margin-top:2px;"></div>
            </div>

            <div class="chart-scroll-viewport dash-chart-viewport ${n > 12 ? 'is-scrollable' : ''}" style="width:100%; overflow-x:${n > 12 ? 'auto' : 'hidden'};">
                <div class="dash-chart-canvas" data-auto-w="${autoWidth}" data-scroll-w="${scrollWidth}" style="width:${n > 12 ? autoWidth + 'px' : '100%'}; min-width:100%;">
                    <div class="dash-chart-layer" data-mode="progressive" style="display:${initialMode === 'progressive' ? 'block' : 'none'};">${buildSvg('progressive', autoWidth)}</div>
                    <div class="dash-chart-layer" data-mode="bar" style="display:${initialMode === 'bar' ? 'block' : 'none'};">${buildSvg('bar', autoWidth)}</div>
                    <div class="dash-chart-layer" data-mode="connector" style="display:${initialMode === 'connector' ? 'block' : 'none'};">${buildSvg('connector', autoWidth)}</div>
                    <div class="dash-chart-layer" data-mode="geometry" style="display:${initialMode === 'geometry' ? 'block' : 'none'};">${buildGeoStage()}</div>
                </div>
            </div>

            <div class="chart-stats-strip">
                ${cmpMeta ? `
                    <div class="chart-stat-pill"><span style="color:${cmpMeta.colorA};">${escapeHtml(cmpMeta.labelA)}</span><strong>${escapeHtml(fmt(totalSum))}</strong></div>
                    <div class="chart-stat-pill"><span style="color:${cmpMeta.colorB};">${escapeHtml(cmpMeta.labelB)}</span><strong>${escapeHtml(fmt(totalSumB))}</strong></div>
                    <div class="chart-stat-pill"><span>Spread (A−B)</span><strong style="color:${(totalSum - totalSumB) >= 0 ? '#059669' : '#dc2626'};">${escapeHtml(fmt(totalSum - totalSumB))}</strong></div>
                    <div class="chart-stat-pill"><span>Ratio (A/B)</span><strong>${totalSumB > 0 ? ((totalSum / totalSumB) * 100).toFixed(1) : '0.0'}%</strong></div>
                    <div class="chart-stat-pill"><span>&mu; ${escapeHtml(cmpMeta.labelA)}</span><strong>${escapeHtml(fmt(meanVal))}</strong></div>
                    <div class="chart-stat-pill"><span>&mu; ${escapeHtml(cmpMeta.labelB)}</span><strong>${escapeHtml(fmt(meanValB))}</strong></div>
                ` : `
                    <div class="chart-stat-pill"><span>&mu; Mean</span><strong>${escapeHtml(fmt(meanVal))}</strong></div>
                    <div class="chart-stat-pill"><span>&sigma; StdDev</span><strong>${escapeHtml(fmt(stdDev))}</strong></div>
                    <div class="chart-stat-pill"><span>CV (&sigma;/&mu;)</span><strong>${cv.toFixed(2)}</strong></div>
                    <div class="chart-stat-pill"><span>Spread</span><strong>${escapeHtml(fmt(spreadVal))}</strong></div>
                    <div class="chart-stat-pill"><span>Net &Delta;</span><strong style="color:${netDeltaPct >= 0 ? '#059669' : '#dc2626'};">${netDeltaPct >= 0 ? '+' : ''}${netDeltaPct.toFixed(1)}%</strong></div>
                    <div class="chart-stat-pill"><span>&Sigma; Total</span><strong>${escapeHtml(fmt(totalSum))}</strong></div>
                `}
            </div>
        </div>
    `;
};

const bindDashMultiChart = (root, onModeChange) => {
    root.querySelectorAll('.dash-chart-engine').forEach(wrap => {
        wrap.querySelectorAll('.dash-chart-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const mode = btn.getAttribute('data-mode');
                wrap.querySelectorAll('.dash-chart-mode-btn').forEach(b => b.classList.toggle('active', b === btn));
                wrap.querySelectorAll('.dash-chart-layer').forEach(l => {
                    const isTarget = l.getAttribute('data-mode') === mode;
                    l.style.display = isTarget ? 'block' : 'none';
                    if (isTarget) {
                        const animMap = {
                            progressive: [
                                ['.dash-area-fill-up', 'dash-area-fill-up'],
                                ['.quantum-spark-line', 'quantum-spark-line'],
                                ['.dash-point-circle', 'dash-node-pop']
                            ],
                            bar: [['.chart-bar-rect', 'dash-bar-rise']],
                            connector: [
                                ['.quantum-spark-line', 'quantum-spark-line'],
                                ['rect', 'dash-bar-rise'],
                                ['.dash-point-circle', 'dash-node-pop']
                            ],
                            geometry: [
                                ['.chart-geo-tile > div:last-child > div', 'dash-geo-bar-fill'],
                                ['polygon:first-of-type', 'dash-radar-poly']
                            ]
                        };
                        (animMap[mode] || []).forEach(([sel, cls]) => {
                            l.querySelectorAll(sel).forEach(el => {
                                el.classList.remove(cls);
                                void el.offsetWidth;
                                el.classList.add(cls);
                            });
                        });
                    }
                });
                if (typeof onModeChange === 'function') onModeChange(mode);
            });
        });

        wrap.querySelector('.dash-mean-toggle')?.addEventListener('click', (e) => {
            const btn = e.currentTarget;
            const show = !btn.classList.contains('active');
            btn.classList.toggle('active', show);
            wrap.querySelectorAll('.dash-mean-layer').forEach(el => { el.style.display = show ? 'block' : 'none'; });
        });

        wrap.querySelector('.dash-delta-toggle')?.addEventListener('click', (e) => {
            const btn = e.currentTarget;
            const show = !btn.classList.contains('active');
            btn.classList.toggle('active', show);
            wrap.querySelectorAll('.dash-delta-lbl').forEach(el => { el.style.display = show ? 'block' : 'none'; });
        });

        wrap.querySelectorAll('.dash-scroll-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const mode = btn.getAttribute('data-scroll');
                const viewport = wrap.querySelector('.dash-chart-viewport');
                const canvas = wrap.querySelector('.dash-chart-canvas');
                if (!viewport || !canvas) return;
                wrap.querySelectorAll('.dash-scroll-btn').forEach(b => b.classList.toggle('active', b === btn));
                if (mode === 'fit') {
                    viewport.style.overflowX = 'hidden';
                    viewport.classList.remove('is-scrollable');
                    canvas.style.width = '100%';
                    canvas.style.minWidth = '100%';
                } else if (mode === 'scroll') {
                    viewport.style.overflowX = 'auto';
                    viewport.classList.add('is-scrollable');
                    canvas.style.width = (canvas.getAttribute('data-scroll-w') || '1680') + 'px';
                    canvas.style.minWidth = '100%';
                } else {
                    const auto = wrap.getAttribute('data-auto-scroll') === '1';
                    viewport.style.overflowX = auto ? 'auto' : 'hidden';
                    viewport.classList.toggle('is-scrollable', auto);
                    canvas.style.width = auto ? ((canvas.getAttribute('data-auto-w') || '1420') + 'px') : '100%';
                    canvas.style.minWidth = '100%';
                }
            });
        });

        // Right-click & drag horizontal panning across chart viewport
        const viewportEl = wrap.querySelector('.dash-chart-viewport');
        const canvasEl = wrap.querySelector('.dash-chart-canvas');
        if (viewportEl && canvasEl) {
            let isRightPanning = false;
            let panMoved = false;
            let panStartX = 0;
            let panStartScroll = 0;

            viewportEl.addEventListener('mousedown', (e) => {
                if (e.button !== 2) return;
                isRightPanning = true;
                panMoved = false;
                panStartX = e.clientX;
                if (viewportEl.scrollWidth <= viewportEl.clientWidth + 4) {
                    viewportEl.style.overflowX = 'auto';
                    viewportEl.classList.add('is-scrollable');
                    canvasEl.style.width = (canvasEl.getAttribute('data-scroll-w') || '1440') + 'px';
                    wrap.querySelectorAll('.dash-scroll-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-scroll') === 'scroll'));
                }
                panStartScroll = viewportEl.scrollLeft;
                viewportEl.style.cursor = 'grabbing';
                e.preventDefault();
            });

            const onPanMove = (e) => {
                if (!isRightPanning) return;
                const dx = e.clientX - panStartX;
                if (Math.abs(dx) > 3) panMoved = true;
                viewportEl.scrollLeft = panStartScroll - dx;
            };
            const onPanUp = () => {
                if (!isRightPanning) return;
                isRightPanning = false;
                viewportEl.style.cursor = '';
            };
            window.addEventListener('mousemove', onPanMove);
            window.addEventListener('mouseup', onPanUp);
            viewportEl.addEventListener('contextmenu', (e) => {
                if (panMoved || e.button === 2) {
                    e.preventDefault();
                }
            });
        }

        wrap.querySelectorAll('.dash-chart-node').forEach(node => {
            node.addEventListener('mouseenter', (ev) => {
                const bubble = wrap.querySelector('.chart-tooltip-bubble');
                if (!bubble) return;
                bubble.querySelector('.tip-val').textContent = node.getAttribute('data-value') || '';
                bubble.querySelector('.tip-lbl').textContent = node.getAttribute('data-label') || '';
                const meta = node.getAttribute('data-meta') || '';
                const metaEl = bubble.querySelector('.tip-meta');
                metaEl.textContent = meta;
                metaEl.style.display = meta ? 'block' : 'none';

                const cross = node.querySelector('.dash-hover-crosshair');
                if (cross) cross.setAttribute('opacity', '0.9');

                const rect = node.getBoundingClientRect();
                const wrapRect = wrap.getBoundingClientRect();
                bubble.style.display = 'block';
                const bW = bubble.offsetWidth || 135;
                const bH = bubble.offsetHeight || 54;
                const centerX = (rect.left - wrapRect.left) + (rect.width / 2);
                const left = Math.max(8, Math.min(centerX - (bW / 2), wrapRect.width - bW - 8));
                let top = (ev.clientY - wrapRect.top) - bH - 14;
                const flipped = top < 8;
                if (flipped) top = (ev.clientY - wrapRect.top) + 16;
                bubble.classList.toggle('flip-bottom', flipped);
                bubble.style.left = `${left}px`;
                bubble.style.top = `${top}px`;

                const c = node.querySelector('.dash-point-circle');
                if (c) c.setAttribute('r', '6.5');
            });
            node.addEventListener('mouseleave', () => {
                const bubble = wrap.querySelector('.chart-tooltip-bubble');
                if (bubble) bubble.style.display = 'none';
                const cross = node.querySelector('.dash-hover-crosshair');
                if (cross) cross.setAttribute('opacity', '0');
                const c = node.querySelector('.dash-point-circle');
                if (c) c.setAttribute('r', '4.5');
            });
        });
    });
};

// =========================================================================
// MAIN EXPORT: renderDashboard
// =========================================================================
export const renderDashboard = async (container, workspaceId) => {
    if (!container || !workspaceId) return;

    const currentUser = authService?.getCurrentUser();
    const userRestrictions = getUserRestrictions();
    let userName = currentUser?.displayName || currentUser?.email?.split('@')[0] || 'Executive';
    userName = userName.charAt(0).toUpperCase() + userName.slice(1);

    const PREFS_KEY = `pl_dash_prefs_${workspaceId}`;
    const defaultPrefs = {
        filterKey: '30D',
        compareMode: 'PREVIOUS_PERIOD',
        channelFilter: 'ALL',
        chartMetric: 'REVENUE',
        chartMode: 'progressive',
        compareMetricA: 'COSTING',
        compareMetricB: 'REVENUE',
        geoCountry: 'ALL',
        geoRegion: 'ALL',
        geoSubRegion: 'ALL',
        customStart: '',
        customEnd: '',
        exactDay: '',
        activeScopeTab: 'MONTH_RANGE',
        lowStockThreshold: 5,
        visibleSections: { kpis: true, chart: true, geography: true, mixes: true, entities: true, insights: true },
        foldedSections: { kpis: false, chart: false, geography: false, mixes: false, entities: false, insights: false }
    };
    let prefs = { ...defaultPrefs };
    try {
        const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
        if (saved && typeof saved === 'object') {
            prefs = {
                ...defaultPrefs,
                ...saved,
                visibleSections: { ...defaultPrefs.visibleSections, ...(saved.visibleSections || {}) },
                foldedSections: { ...defaultPrefs.foldedSections, ...(saved.foldedSections || {}) }
            };
        }
    } catch (e) {}

    const savePrefs = () => {
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) {}
    };

    let shouldAnimate = true;
    let shouldAnimateChart = true;
    let isCustomDateOpen = false;
    let isCustomizeOpen = false;
    let isMetricDrawerOpen = false;

    let cachedProducts = (getRepoCache(`${workspaceId}:Products`) || []).filter(p => !p.isArchive);
    let cachedCategories = getRepoCache(`${workspaceId}:Categories`) || [];
    let cachedCustInvoices = getRepoCache(`${workspaceId}:Invoices`) || [];
    let cachedBusInvoices = getRepoCache(`${workspaceId}:BusinessInvoices`) || [];
    let cachedCustomers = [
        ...(getRepoCache(`${workspaceId}:ClientProfiles`) || []),
        ...(getRepoCache(`${workspaceId}:CustomerProfiles`) || []),
        ...(getRepoCache(`${workspaceId}:Customers`) || [])
    ];
    let cachedRegions = getRepoCache(`${workspaceId}:Regions`) || [];
    let cachedBusinesses = [
        ...(getRepoCache(`${workspaceId}:BusinessProfiles`) || []),
        ...(getRepoCache(`${workspaceId}:Businesses`) || [])
    ];

    const renderSkeleton = () => {
        container.innerHTML = `
            <div class="quantum-dash-container">
                <div class="skeleton-shimmer" style="height:64px; border-radius:12px;"></div>
                <div class="quantum-kpi-grid-6">${Array(6).fill(0).map(() => `<div class="quantum-card" style="height:105px;"><div class="skeleton-shimmer" style="height:100%; border-radius:8px;"></div></div>`).join('')}</div>
                <div class="skeleton-shimmer" style="height:260px; border-radius:12px;"></div>
            </div>
        `;
    };

    const foldButtonHtml = (secKey, label = '') => {
        const folded = Boolean(prefs.foldedSections[secKey]);
        return `
            <button type="button" class="ah-collapse-btn dash-fold-btn" data-sec="${secKey}" aria-expanded="${folded ? 'false' : 'true'}">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
                <span>${folded ? (label ? `Show ${label}` : 'Unfold') : 'Fold'}</span>
            </button>
        `;
    };

    const computeAndRender = () => {
        const wsGeoCtx = getWorkspaceGeoContext(workspaceId);
        const geoIsMulti = wsGeoCtx.saleGeography === 'MULTI_COUNTRY';
        const nativeCountry = wsGeoCtx.country || 'United Kingdom';

        if (!geoIsMulti) {
            prefs.geoCountry = nativeCountry;
        }

        const allInvoices = [...cachedCustInvoices, ...cachedBusInvoices];

        const resolveCurrentRange = () => {
            if (prefs.filterKey === 'EXACT_DAY' && prefs.exactDay) {
                const [y, m, d] = prefs.exactDay.split('-').map(Number);
                const dt = new Date(y, m - 1, d);
                if (!isNaN(dt.getTime())) {
                    const s = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 0, 0, 0, 0).getTime();
                    const e = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 23, 59, 59, 999).getTime();
                    return { start: s, end: e, label: `Exact: ${dt.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })}`, key: 'EXACT_DAY' };
                }
            }
            if (prefs.filterKey === 'MONTH_RANGE' && prefs.customStart && prefs.customEnd) {
                const s = new Date(prefs.customStart).getTime();
                const e = new Date(prefs.customEnd).getTime();
                if (!isNaN(s) && !isNaN(e)) {
                    const fmtM = (ms) => new Date(ms).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
                    return { start: Math.min(s, e), end: Math.max(s, e), label: `${fmtM(Math.min(s, e))} – ${fmtM(Math.max(s, e))}`, key: 'MONTH_RANGE' };
                }
            }
            return calculateDateRange(prefs.filterKey, prefs.customStart, prefs.customEnd);
        };
        const currentRange = resolveCurrentRange();
        const comparisonRange = calculateComparisonRange(currentRange, prefs.compareMode);

        // Build Y|M|W|D Date Tree data from allInvoices
        const yearsSet = new Set();
        const monthsMap = new Map();
        const weeksMap = new Map();
        const daysMap = new Map();
        allInvoices.forEach(inv => {
            const t = getInvoiceTime(inv);
            if (!t) return;
            const d = new Date(t);
            const yr = d.getFullYear();
            const mo = d.getMonth();
            const moLbl = `${d.toLocaleDateString(undefined, { month: 'short' })} ${yr}`;
            yearsSet.add(yr);
            monthsMap.set(`${yr}-${mo}`, { yr, mo, label: moLbl });
            const jan1 = new Date(yr, 0, 1);
            const wk = Math.ceil((((t - jan1.getTime()) / 86400000) + jan1.getDay() + 1) / 7);
            const wkStart = new Date(t - d.getDay() * 86400000);
            wkStart.setHours(0, 0, 0, 0);
            weeksMap.set(`${yr}-W${String(wk).padStart(2, '0')}`, { key: `${yr}-W${String(wk).padStart(2, '0')}`, start: wkStart.getTime(), end: wkStart.getTime() + 7 * 86400000 - 1 });
            const dIso = `${yr}-${String(mo + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            if (!daysMap.has(dIso)) daysMap.set(dIso, { iso: dIso, ts: t, label: d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) });
        });
        const curYrNow = new Date().getFullYear();
        const treeYears = Array.from(new Set([curYrNow, curYrNow - 1, ...yearsSet])).sort((a, b) => b - a);
        const treeMonths = Array.from(monthsMap.values()).sort((a, b) => b.yr - a.yr || b.mo - a.mo);
        const treeWeeks = Array.from(weeksMap.values()).sort((a, b) => b.key.localeCompare(a.key));
        const treeDays = Array.from(daysMap.values()).sort((a, b) => b.ts - a.ts);

        // Build lookup map to resolve geo & role for every invoice
        const partyLookup = new Map();
        const addToLookup = (list, role) => {
            (list || []).forEach(ent => {
                if (!ent) return;
                const rec = {
                    ...ent,
                    _role: role,
                    _country: String(ent.country || '').trim(),
                    _region: String(ent.region || '').trim(),
                    _subRegion: String(ent.subRegion || '').trim()
                };
                [ent.id, ent.uniqueId].filter(Boolean).forEach(k => partyLookup.set(String(k), rec));
                const nm = (ent.name || ent.businessName || '').trim().toLowerCase();
                if (nm) partyLookup.set('n:' + nm, rec);
            });
        };
        addToLookup(cachedBusinesses, 'BUSINESS');
        addToLookup(cachedCustomers, 'CUSTOMER');

        const resolveInvMeta = (inv) => {
            const isBiz = Boolean(inv.isBusinessInvoice);
            const cands = [inv.businessId, inv.clientId, inv.customerId, inv.recipientId].filter(Boolean).map(String);
            let matched = null;
            for (const id of cands) {
                if (partyLookup.has(id)) { matched = partyLookup.get(id); break; }
            }
            const partyName = isBiz
                ? (inv.businessName || inv.clientName || 'Business Partner')
                : (inv.customerName || inv.clientName || 'Walk-in');
            if (!matched && partyName) matched = partyLookup.get('n:' + partyName.toLowerCase()) || null;

            const role = isBiz ? 'BUSINESS' : (inv.clientId ? 'CLIENT' : 'CUSTOMER');
            const country = String(inv.country || matched?._country || (geoIsMulti ? '' : nativeCountry)).trim() || 'Unassigned';
            const region = String(inv.region || matched?._region || '').trim() || 'Unassigned';
            const subRegion = String(inv.subRegion || matched?._subRegion || '').trim() || 'Unassigned';
            return { isBiz, role, partyName, matched, country, region, subRegion };
        };

        // Available Geography Options from presets + live records
        const countryOptionsMap = new Map();
        const regionOptionsMap = new Map();
        const subRegionOptionsMap = new Map();

        (cachedRegions || []).forEach(cp => {
            const cName = String(cp.country || '').trim();
            if (!cName) return;
            if (!geoIsMulti && cName.toLowerCase() !== nativeCountry.toLowerCase()) return;
            countryOptionsMap.set(cName.toLowerCase(), cName);
            if (prefs.geoCountry === 'ALL' || cName.toLowerCase() === prefs.geoCountry.toLowerCase()) {
                (cp.regions || []).forEach(r => {
                    const rName = String(r.name || '').trim();
                    if (!rName) return;
                    regionOptionsMap.set(rName.toLowerCase(), rName);
                    if (prefs.geoRegion === 'ALL' || rName.toLowerCase() === prefs.geoRegion.toLowerCase()) {
                        (r.subRegions || []).forEach(sr => {
                            const sName = String(sr.name || '').trim();
                            if (sName) subRegionOptionsMap.set(sName.toLowerCase(), sName);
                        });
                    }
                });
            }
        });
        [...cachedBusinesses, ...cachedCustomers].forEach(p => {
            const c = String(p?.country || '').trim();
            const r = String(p?.region || '').trim();
            const sr = String(p?.subRegion || '').trim();
            if (c && (geoIsMulti || c.toLowerCase() === nativeCountry.toLowerCase())) {
                countryOptionsMap.set(c.toLowerCase(), c);
            }
            if (r && (prefs.geoCountry === 'ALL' || c.toLowerCase() === prefs.geoCountry.toLowerCase())) {
                regionOptionsMap.set(r.toLowerCase(), r);
            }
            if (sr && (prefs.geoRegion === 'ALL' || r.toLowerCase() === prefs.geoRegion.toLowerCase())) {
                subRegionOptionsMap.set(sr.toLowerCase(), sr);
            }
        });

        const availCountries = Array.from(countryOptionsMap.values());
        const availRegions = Array.from(regionOptionsMap.values());
        const availSubRegions = Array.from(subRegionOptionsMap.values());

        if (prefs.geoRegion !== 'ALL' && !availRegions.some(r => r.toLowerCase() === prefs.geoRegion.toLowerCase())) {
            prefs.geoRegion = 'ALL';
            prefs.geoSubRegion = 'ALL';
        }
        if (prefs.geoSubRegion !== 'ALL' && !availSubRegions.some(s => s.toLowerCase() === prefs.geoSubRegion.toLowerCase())) {
            prefs.geoSubRegion = 'ALL';
        }

        const matchesFilters = (inv, range) => {
            const t = getInvoiceTime(inv);
            if (range && range.start !== 0 && (t < range.start || t > range.end)) return false;
            const meta = resolveInvMeta(inv);
            if (prefs.channelFilter !== 'ALL' && meta.role !== prefs.channelFilter) return false;
            if (!geoIsMulti && meta.country !== 'Unassigned' && meta.country.toLowerCase() !== nativeCountry.toLowerCase()) return false;
            if (prefs.geoCountry !== 'ALL' && meta.country.toLowerCase() !== prefs.geoCountry.toLowerCase()) return false;
            if (prefs.geoRegion !== 'ALL' && meta.region.toLowerCase() !== prefs.geoRegion.toLowerCase()) return false;
            if (prefs.geoSubRegion !== 'ALL' && meta.subRegion.toLowerCase() !== prefs.geoSubRegion.toLowerCase()) return false;
            return true;
        };

        const filteredInvoices = allInvoices.filter(inv => matchesFilters(inv, currentRange));
        const compInvoices = comparisonRange ? allInvoices.filter(inv => matchesFilters(inv, comparisonRange)) : [];

        // Core Metrics Aggregation
        let currentRevenue = 0;
        let currentProfit = 0;
        let totalUnitsSold = 0;
        let paidRevenue = 0;
        let pendingRevenue = 0;
        let bizOrderCount = 0;
        let custOrderCount = 0;
        let clientOrderCount = 0;

        const productAgg = {};
        const categoryRevMap = {};
        const customerMap = new Map();
        const businessMap = new Map();

        filteredInvoices.forEach(inv => {
            const meta = resolveInvMeta(inv);
            const grandTotal = Number(inv.totalPrice || inv.grandTotal || inv.total || 0);
            currentRevenue += grandTotal;

            const isPaid = String(inv.status || '').toUpperCase() === 'PAID';
            if (isPaid) paidRevenue += grandTotal;
            else pendingRevenue += grandTotal;

            if (meta.role === 'BUSINESS') bizOrderCount++;
            else if (meta.role === 'CLIENT') clientOrderCount++;
            else custOrderCount++;

            let invProfit = 0;
            if (Array.isArray(inv.items)) {
                inv.items.forEach(item => {
                    const qty = Number(item.quantity) || 1;
                    const uPrice = Number(item.unitPrice || item.price || item.sellingPrice || 0);
                    const uCost = Number(item.unitCost || 0);
                    const lineRev = Number(item.totalPrice) || (qty * uPrice);
                    const lineProfit = (item.itemProfit !== undefined && item.itemProfit !== null)
                        ? Number(item.itemProfit) : (lineRev - qty * uCost);
                    invProfit += lineProfit;
                    totalUnitsSold += qty;

                    const catName = item.categoryName || item.category || 'Uncategorized';
                    categoryRevMap[catName] = (categoryRevMap[catName] || 0) + lineRev;

                    const pKey = String(item.productId || item.productName || 'Item');
                    if (!productAgg[pKey]) {
                        productAgg[pKey] = { id: item.productId, name: item.name || item.productName || 'Product', units: 0, revenue: 0 };
                    }
                    productAgg[pKey].units += qty;
                    productAgg[pKey].revenue += lineRev;
                });
            }
            if (inv.totalProfit !== undefined && inv.totalProfit !== null && !isNaN(inv.totalProfit)) {
                invProfit = Number(inv.totalProfit);
            }
            currentProfit += invProfit;

            if (meta.isBiz) {
                const key = inv.businessId || meta.partyName;
                const prev = businessMap.get(key) || {
                    id: key, name: meta.partyName, imageUrl: getEntityImage(meta.matched),
                    geo: `${meta.country} › ${meta.region}`, invoicesCount: 0, revenue: 0
                };
                prev.invoicesCount++;
                prev.revenue += grandTotal;
                businessMap.set(key, prev);
            } else {
                const key = inv.clientId || inv.customerId || meta.partyName;
                const prev = customerMap.get(key) || {
                    id: key, name: meta.partyName, imageUrl: getEntityImage(meta.matched),
                    geo: `${meta.country} › ${meta.region}`, ordersCount: 0, totalSpent: 0
                };
                prev.ordersCount++;
                prev.totalSpent += grandTotal;
                customerMap.set(key, prev);
            }
        });

        let prevRevenue = 0;
        let prevProfit = 0;
        compInvoices.forEach(inv => {
            prevRevenue += Number(inv.totalPrice || inv.grandTotal || inv.total || 0);
            if (inv.totalProfit !== undefined && !isNaN(inv.totalProfit)) prevProfit += Number(inv.totalProfit);
        });

        const revDiff = calcPercentageChange(currentRevenue, prevRevenue);
        const profitDiff = calcPercentageChange(currentProfit, prevProfit);
        const ordersDiff = calcPercentageChange(filteredInvoices.length, compInvoices.length);
        const profitMarginPct = currentRevenue > 0 ? ((currentProfit / currentRevenue) * 100).toFixed(1) : '0.0';
        const collectionPct = currentRevenue > 0 ? Math.round((paidRevenue / currentRevenue) * 100) : 0;

        const totalValuation = cachedProducts.reduce((sum, p) => {
            const q = Number(p.quantity || 0);
            const unitCost = Number(userRestrictions.cannotSeeCost ? (p.salePrice || p.price || 0) : (p.price || p.unitCost || p.salePrice || 0));
            return sum + (q * unitCost);
        }, 0);
        const lowStockCount = cachedProducts.filter(p => Number(p.quantity || 0) <= prefs.lowStockThreshold && Number(p.quantity || 0) > 0).length;
        const outOfStockCount = cachedProducts.filter(p => Number(p.quantity || 0) <= 0).length;

        // Geo Aggregation (Countries, Regions, Sub-Regions)
        const geoBuckets = { countries: new Map(), regions: new Map(), subRegions: new Map() };
        const touchGeoBucket = (map, key, base) => {
            if (!map.has(key)) map.set(key, { ...base, accounts: new Set(), invoices: 0, paidRev: 0, revenue: 0, buyers: new Map() });
            return map.get(key);
        };

        const matchingContacts = [...cachedBusinesses, ...cachedCustomers].filter(ent => {
            if (!ent) return false;
            const c = String(ent.country || (geoIsMulti ? '' : nativeCountry)).trim() || 'Unassigned';
            if (!geoIsMulti && c.toLowerCase() !== nativeCountry.toLowerCase()) return false;
            if (prefs.geoCountry !== 'ALL' && c.toLowerCase() !== prefs.geoCountry.toLowerCase()) return false;
            return true;
        });

        matchingContacts.forEach(ent => {
            const c = String(ent.country || nativeCountry).trim();
            const r = String(ent.region || 'Unassigned').trim();
            const sr = String(ent.subRegion || 'Unassigned').trim();
            const flag = findCountryMeta(c).flag || '';
            const accKey = ent.uniqueId || ent.id || ent.name;
            touchGeoBucket(geoBuckets.countries, c, { name: c, flag }).accounts.add(accKey);
            if (r !== 'Unassigned') touchGeoBucket(geoBuckets.regions, `${c}|${r}`, { name: r, country: c, flag }).accounts.add(accKey);
            if (sr !== 'Unassigned') touchGeoBucket(geoBuckets.subRegions, `${c}|${r}|${sr}`, { name: sr, region: r, country: c, flag }).accounts.add(accKey);
        });

        filteredInvoices.forEach(inv => {
            const meta = resolveInvMeta(inv);
            const amt = Number(inv.totalPrice || inv.grandTotal || 0);
            const isPaid = String(inv.status || '').toUpperCase() === 'PAID';
            const flag = findCountryMeta(meta.country).flag || '';
            const accKey = meta.matched?.uniqueId || meta.matched?.id || meta.partyName;

            const pushTo = (b) => {
                b.accounts.add(accKey);
                b.invoices++;
                b.revenue += amt;
                if (isPaid) b.paidRev += amt;
                b.buyers.set(meta.partyName, (b.buyers.get(meta.partyName) || 0) + amt);
            };
            pushTo(touchGeoBucket(geoBuckets.countries, meta.country, { name: meta.country, flag }));
            pushTo(touchGeoBucket(geoBuckets.regions, `${meta.country}|${meta.region}`, { name: meta.region, country: meta.country, flag }));
            pushTo(touchGeoBucket(geoBuckets.subRegions, `${meta.country}|${meta.region}|${meta.subRegion}`, { name: meta.subRegion, region: meta.region, country: meta.country, flag }));
        });

        const sortBuckets = (m) => Array.from(m.values()).map(b => {
            let topBuyer = '—';
            let topSpend = 0;
            b.buyers.forEach((v, k) => { if (v > topSpend) { topSpend = v; topBuyer = k; } });
            return {
                ...b,
                accountCount: b.accounts.size,
                paidPct: b.revenue > 0 ? Math.round((b.paidRev / b.revenue) * 100) : 0,
                topBuyer
            };
        }).sort((a, b) => b.revenue - a.revenue || b.accountCount - a.accountCount);

        const geoCountries = sortBuckets(geoBuckets.countries);
        const geoRegions = sortBuckets(geoBuckets.regions);
        const geoSubRegions = sortBuckets(geoBuckets.subRegions);
        const mappedAccountsCount = matchingContacts.filter(e => e.country && e.region).length;
        const totalAccountsCount = cachedBusinesses.length + cachedCustomers.length;
        const geoCoveragePct = totalAccountsCount > 0 ? Math.round((mappedAccountsCount / totalAccountsCount) * 100) : 100;

        // Chart Series Builder (All Single Metrics + Product Health/Expiry + Dual Compare System!)
        const METRIC_META = {
            REVENUE: { lbl: 'Revenue', color: '#0284c7', isCount: false, isPercent: false },
            PROFIT: { lbl: 'Profit', color: '#059669', isCount: false, isPercent: false },
            COSTING: { lbl: 'Costing (COGS)', color: '#64748b', isCount: false, isPercent: false },
            LOSS: { lbl: 'Loss / Deficit', color: '#dc2626', isCount: false, isPercent: false },
            MARGIN: { lbl: 'Margin %', color: '#059669', isCount: false, isPercent: true },
            ORDERS: { lbl: 'Orders', color: '#6366f1', isCount: true, isPercent: false },
            UNITS_SOLD: { lbl: 'Units Sold', color: '#0284c7', isCount: true, isPercent: false },
            PAID: { lbl: 'Paid Revenue', color: '#10b981', isCount: false, isPercent: false },
            PENDING: { lbl: 'Pending / Unpaid', color: '#f59e0b', isCount: false, isPercent: false },
            TERRITORY: { lbl: 'By Territory', color: '#0284c7', isCount: false, isPercent: false },
            TOP_PRODUCTS: { lbl: 'Top Products', color: '#0284c7', isCount: false, isPercent: false },
            UNHEALTHY_PRODUCTS: { lbl: 'Unhealthy Products', color: '#f59e0b', isCount: false, isPercent: false },
            EXPIRED_PRODUCTS: { lbl: 'Expired Products', color: '#dc2626', isCount: false, isPercent: false }
        };

        const computeBucketMetric = (invList, metricKey) => {
            let rev = 0, prof = 0, cost = 0, loss = 0, ord = 0, units = 0, paid = 0, pend = 0;
            invList.forEach(inv => {
                const g = Number(inv.totalPrice || inv.grandTotal || 0);
                let iCost = 0, iProf = 0;
                (inv.items || []).forEach(it => {
                    const q = Number(it.quantity) || 1;
                    const uP = Number(it.unitPrice || it.price || it.sellingPrice || 0);
                    const uC = Number(it.unitCost || 0);
                    const lR = Number(it.totalPrice) || (q * uP);
                    iCost += q * uC;
                    iProf += (it.itemProfit !== undefined && it.itemProfit !== null) ? Number(it.itemProfit) : (lR - q * uC);
                    units += q;
                });
                if (inv.totalProfit !== undefined && inv.totalProfit !== null && !isNaN(inv.totalProfit)) iProf = Number(inv.totalProfit);
                rev += g;
                cost += userRestrictions.cannotSeeCost ? 0 : iCost;
                prof += userRestrictions.cannotSeeProfit ? 0 : iProf;
                if (iProf < 0 && !userRestrictions.cannotSeeProfit) loss += Math.abs(iProf);
                if (String(inv.status || '').toUpperCase() === 'PAID') paid += g;
                else pend += g;
                ord++;
            });
            if (metricKey === 'PROFIT') return prof;
            if (metricKey === 'COSTING') return cost;
            if (metricKey === 'LOSS') return loss;
            if (metricKey === 'MARGIN') return rev > 0 ? (prof / rev) * 100 : 0;
            if (metricKey === 'ORDERS') return ord;
            if (metricKey === 'UNITS_SOLD') return units;
            if (metricKey === 'PAID') return paid;
            if (metricKey === 'PENDING') return pend;
            return rev;
        };

        let chartPoints = [];
        let chartStroke = METRIC_META[prefs.chartMetric]?.color || '#0284c7';
        let chartIsCount = Boolean(METRIC_META[prefs.chartMetric]?.isCount);
        let chartIsPercent = Boolean(METRIC_META[prefs.chartMetric]?.isPercent);
        let chartCompareMeta = null;

        if (prefs.chartMetric === 'TERRITORY') {
            const targetList = (prefs.geoRegion !== 'ALL' || !geoIsMulti) ? geoRegions : geoCountries;
            const listToUse = prefs.geoRegion !== 'ALL' ? geoSubRegions : targetList;
            chartPoints = listToUse.slice(0, 14).map(t => ({
                label: t.name.length > 12 ? t.name.slice(0, 11) + '…' : t.name,
                fullLabel: `${t.flag ? t.flag + ' ' : ''}${t.name}`,
                value: t.revenue,
                meta: `${t.invoices} inv • ${t.accountCount} acct • Top: ${t.topBuyer}`
            }));
        } else if (prefs.chartMetric === 'TOP_PRODUCTS') {
            chartPoints = Object.values(productAgg).sort((a, b) => b.revenue - a.revenue).slice(0, 12).map(p => ({
                label: p.name.length > 11 ? p.name.slice(0, 10) + '…' : p.name,
                fullLabel: p.name,
                value: p.revenue,
                meta: `${p.units} units sold`
            }));
        } else if (prefs.chartMetric === 'UNHEALTHY_PRODUCTS') {
            chartPoints = cachedProducts.map(p => {
                const q = Number(p.quantity || 0);
                const sold = productAgg[String(p.id || p.name)]?.units || 0;
                const turn = (q + sold) > 0 ? (sold / (q + sold)) : 0;
                const val = q * Number(userRestrictions.cannotSeeCost ? (p.salePrice || p.price || 0) : (p.price || p.unitCost || p.salePrice || 0));
                return { p, q, sold, turn, val };
            }).filter(x => x.q > 0 && (x.sold === 0 || x.turn < 0.25))
              .sort((a, b) => b.val - a.val)
              .slice(0, 12)
              .map(x => ({
                  label: (x.p.name || 'Item').slice(0, 11),
                  fullLabel: x.p.name || 'Item',
                  value: x.val,
                  meta: `Stock: ${x.q} • Sold: ${x.sold} (${(x.turn * 100).toFixed(0)}% turnover)`
              }));
        } else if (prefs.chartMetric === 'EXPIRED_PRODUCTS') {
            const nowMs = Date.now();
            const soonMs = nowMs + 30 * 86400000;
            chartPoints = cachedProducts.filter(p => {
                if (!p.expDate) return false;
                const d = new Date(p.expDate).getTime();
                return !isNaN(d) && d <= soonMs;
            }).map(p => {
                const q = Number(p.quantity || 0);
                const val = Math.max(1, q) * Number(p.salePrice || p.price || 0);
                const isPast = new Date(p.expDate).getTime() < nowMs;
                return {
                    label: (p.name || 'Item').slice(0, 11),
                    fullLabel: p.name || 'Item',
                    value: val,
                    meta: `${isPast ? 'EXPIRED' : 'Expiring Soon'} (${p.expDate}) • Qty: ${q}`
                };
            }).slice(0, 12);
        } else {
            const bucketCount = prefs.filterKey === '7D' || prefs.filterKey === 'TODAY' ? 7 : 12;
            const effStart = currentRange.start === 0
                ? Math.min(...filteredInvoices.map(i => getInvoiceTime(i)).filter(Boolean), Date.now() - 30 * 86400000)
                : currentRange.start;
            const effEnd = isFinite(currentRange.end) ? currentRange.end : Date.now();
            const stepMs = Math.max(86400000, (effEnd - effStart) / bucketCount);
            const isCmp = prefs.chartMetric === 'COMPARE';
            const mA = prefs.compareMetricA || 'COSTING';
            const mB = prefs.compareMetricB || 'REVENUE';
            if (isCmp) {
                chartCompareMeta = {
                    labelA: METRIC_META[mA]?.lbl || mA,
                    labelB: METRIC_META[mB]?.lbl || mB,
                    colorA: METRIC_META[mA]?.color || '#0284c7',
                    colorB: METRIC_META[mB]?.color || '#10b981'
                };
                chartIsCount = Boolean(METRIC_META[mA]?.isCount && METRIC_META[mB]?.isCount);
                chartIsPercent = Boolean(METRIC_META[mA]?.isPercent && METRIC_META[mB]?.isPercent);
            }

            for (let i = 0; i < bucketCount; i++) {
                const bS = effStart + i * stepMs;
                const bE = bS + stepMs;
                const bInvs = filteredInvoices.filter(inv => {
                    const t = getInvoiceTime(inv);
                    return t >= bS && t <= bE;
                });
                const d = new Date(bS);
                const lbl = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                if (isCmp) {
                    chartPoints.push({
                        label: lbl,
                        fullLabel: lbl,
                        value: computeBucketMetric(bInvs, mA),
                        valueB: computeBucketMetric(bInvs, mB),
                        meta: `${bInvs.length} orders`
                    });
                } else {
                    chartPoints.push({
                        label: lbl,
                        fullLabel: lbl,
                        value: computeBucketMetric(bInvs, prefs.chartMetric),
                        meta: `${bInvs.length} orders`
                    });
                }
            }
        }

        // Sparkline 7-bucket arrays
        const spRev = [], spProf = [], spOrd = [];
        const sStart = currentRange.start === 0 ? Date.now() - 30 * 86400000 : currentRange.start;
        const sDur = Math.max(86400000, ((isFinite(currentRange.end) ? currentRange.end : Date.now()) - sStart) / 7);
        for (let b = 0; b < 7; b++) {
            const bs = sStart + b * sDur, be = bs + sDur;
            let r = 0, p = 0, o = 0;
            filteredInvoices.forEach(i => {
                const t = getInvoiceTime(i);
                if (t >= bs && t <= be) { r += Number(i.totalPrice || 0); p += Number(i.totalProfit || 0); o++; }
            });
            spRev.push(r); spProf.push(p); spOrd.push(o);
        }

        // Real Category Slices (SVG Donut)
        const palette = ['#0284c7', '#10b981', '#6366f1', '#f59e0b', '#94a3b8'];
        const sortedCats = Object.entries(categoryRevMap).sort((a, b) => b[1] - a[1]);
        const catTotalRev = sortedCats.reduce((s, [, v]) => s + v, 0);
        const topCatSlices = sortedCats.slice(0, 4).map(([name, val], idx) => ({
            name,
            val,
            pct: catTotalRev > 0 ? ((val / catTotalRev) * 100) : 0,
            color: palette[idx]
        }));
        if (sortedCats.length > 4) {
            const otherVal = sortedCats.slice(4).reduce((s, [, v]) => s + v, 0);
            topCatSlices.push({ name: 'Others', val: otherVal, pct: catTotalRev > 0 ? (otherVal / catTotalRev) * 100 : 0, color: palette[4] });
        }
        const circ = 2 * Math.PI * 40;
        let offsetAcc = 0;
        const catArcsSvg = topCatSlices.map(s => {
            const len = (s.pct / 100) * circ;
            const seg = `<circle cx="50" cy="50" r="40" fill="none" stroke="${s.color}" stroke-width="12" stroke-dasharray="${len.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${(-offsetAcc).toFixed(1)}"/>`;
            offsetAcc += len;
            return seg;
        }).join('');

        const renderIconBox = (imgUrl, svgMarkup) => `
            <div class="quantum-avatar-sq" style="background:#ffffff; border:1px solid #e2e8f0; color:#09090b; flex-shrink:0;">
                ${imgUrl ? `<img src="${escapeHtml(imgUrl)}" alt="" style="width:100%; height:100%; object-fit:cover; border-radius:7px;" onerror="this.style.display='none';" />` : svgMarkup}
            </div>
        `;
        const PROD_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline></svg>';
        const CUST_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>';
        const BIZ_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"></rect><line x1="9" y1="22" x2="9" y2="22.01"></line><line x1="15" y1="22" x2="15" y2="22.01"></line></svg>';
        const INV_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';

        const topProducts = Object.values(productAgg).sort((a, b) => b.revenue - a.revenue).slice(0, 8).map(p => {
            const matched = cachedProducts.find(cp => (p.id && (String(cp.id) === String(p.id) || String(cp.uniqueId) === String(p.id))) || (cp.name || '').trim().toLowerCase() === (p.name || '').trim().toLowerCase());
            return { ...p, imageUrl: getEntityImage(matched) };
        });
        const topBusinesses = Array.from(businessMap.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 8);
        const topCustomers = Array.from(customerMap.values()).sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 8);
        const topInvoices = [...filteredInvoices].sort((a, b) => Number(b.totalPrice || 0) - Number(a.totalPrice || 0)).slice(0, 8);

        const pillStyle = (active) =>
            `padding:4px 11px; border-radius:8px; font-size:0.75rem; font-weight:700; cursor:pointer; background:#ffffff; color:${active ? '#09090b' : '#64748b'}; border:${active ? '1.5px solid #475569' : '1px solid #e2e8f0'}; transition:border-color 0.15s ease;`;

        const renderGeoList = (rows, type) => {
            if (!rows.length) return `<div style="padding:1rem; text-align:center; color:#64748b; font-size:0.78rem;">No ${type} records match this filter.</div>`;
            const peak = Math.max(1, ...rows.map(r => r.revenue));
            return rows.slice(0, 6).map(r => {
                const wPct = r.revenue > 0 ? Math.max(6, (r.revenue / peak) * 100) : Math.max(8, r.accountCount * 14);
                const isSelected = (type === 'country' && prefs.geoCountry.toLowerCase() === r.name.toLowerCase()) ||
                    (type === 'region' && prefs.geoRegion.toLowerCase() === r.name.toLowerCase()) ||
                    (type === 'subRegion' && prefs.geoSubRegion.toLowerCase() === r.name.toLowerCase());
                return `
                    <div class="dash-geo-row" data-geo-type="${type}" data-geo-val="${escapeHtml(r.name)}" style="padding:0.55rem 0.65rem; border-radius:8px; border:${isSelected ? '1.5px solid #475569' : '1px solid #f1f5f9'}; background:#ffffff; cursor:pointer; margin-bottom:0.4rem; transition:border-color 0.15s ease;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; font-size:0.8rem;">
                            <span style="font-weight:700; color:#09090b; display:inline-flex; align-items:center; gap:5px; min-width:0;">
                                <span>${escapeHtml(r.flag || '')}</span>
                                <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(r.name)}</span>
                            </span>
                            <strong style="color:#09090b; flex-shrink:0;">${formatCurrency(r.revenue)}</strong>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px; margin-top:5px;">
                            <div style="flex:1; height:6px; background:#f1f5f9; border-radius:999px; overflow:hidden;">
                                <div style="height:100%; width:${wPct.toFixed(1)}%; background:#0284c7; border-radius:999px;"></div>
                            </div>
                            <span style="font-size:0.68rem; color:#64748b; white-space:nowrap; font-weight:600;">${r.accountCount} acct &bull; ${r.invoices} inv &bull; ${r.paidPct}% paid</span>
                        </div>
                    </div>
                `;
            }).join('');
        };

        const secHeader = (secKey, title, subtitle, extraRight = '') => `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; flex-wrap:wrap; margin-bottom:${prefs.foldedSections[secKey] ? '0' : '0.85rem'};">
                <div>
                    <h3 style="margin:0; font-size:1rem; font-weight:800; color:#09090b;">${title}</h3>
                    ${subtitle ? `<div style="font-size:0.75rem; color:#64748b; margin-top:2px;">${subtitle}</div>` : ''}
                </div>
                <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                    ${extraRight}
                    ${foldButtonHtml(secKey)}
                </div>
            </div>
        `;

        container.innerHTML = `
            <div class="quantum-dash-container ${shouldAnimate ? 'anim-fade-up' : ''}" id="quantum-dash-root">
                <!-- 1. EXECUTIVE COMMAND HEADER -->
                <div class="quantum-header-bar" style="padding-bottom:0.85rem; border-bottom:1px solid #e2e8f0;">
                    <div class="quantum-brand-meta">
                        <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap;">
                            <h1 class="quantum-brand-title" style="margin:0;">Executive Overview</h1>
                            <button type="button" id="dash-geo-mode-btn" style="display:inline-flex; align-items:center; gap:6px; padding:3px 10px; border-radius:999px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-size:0.72rem; font-weight:700; cursor:pointer;" title="Configure Sale Geography in Settings">
                                ${geoIsMulti ? '<span>&#127760;</span>' : renderCountryFlag(nativeCountry, 16)}
                                <span>${geoIsMulti ?'Global' : `Country · ${escapeHtml(nativeCountry)}`}</span>
                            </button>
                        </div>
                        <p class="quantum-brand-subtitle" style="margin:2px 0 0 0;">
                            Welcome back, ${escapeHtml(userName)} &bull; ${escapeHtml(currentRange.label)} &bull; ${filteredInvoices.length} invoices in view
                        </p>
                    </div>

                    <div class="quantum-toolbar-group" style="position:relative; gap:0.45rem;">
                        <button type="button" class="quantum-btn" id="dash-customize-btn" title="Choose visible dashboard sections">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line></svg>
                            <span>Customize</span>
                        </button>
                        <button type="button" class="quantum-btn" id="q-export-trigger">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                            <span>Export</span>
                        </button>
                        <button type="button" class="quantum-btn quantum-btn-icon" id="q-refresh-btn" title="Refresh live data">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                        </button>

                        <!-- Customize Sections Popover -->
                        <div class="quantum-scope-dialog" id="dash-customize-pop" style="display:${isCustomizeOpen ? 'flex' : 'none'}; width:260px; padding:0.85rem;">
                            <div style="font-size:0.78rem; font-weight:800; color:#09090b; margin-bottom:0.5rem;">Visible Dashboard Modules</div>
                            ${[
                                { k: 'kpis', lbl: 'Executive KPI Strip' },
                                { k: 'chart', lbl: '4-Form Analytics Chart' },
                                { k: 'geography', lbl: 'Geography Flow & Territories' },
                                { k: 'mixes', lbl: 'Category & Settlement Mix' },
                                { k: 'entities', lbl: 'Top Products, Partners & Invoices' },
                                { k: 'insights', lbl: 'Calculative Business Insights' }
                            ].map(s => `
                                <label style="display:flex; align-items:center; justify-content:space-between; padding:0.35rem 0; font-size:0.78rem; font-weight:600; color:#334155; cursor:pointer;">
                                    <span>${s.lbl}</span>
                                    <input type="checkbox" class="dash-vis-chk" data-sec="${s.k}" ${prefs.visibleSections[s.k] ? 'checked' : ''}>
                                </label>
                            `).join('')}
                        </div>
                    </div>
                </div>

                <!-- 1B. SERVER-CALCULATED EXECUTIVE OVERVIEW ANALYZER (YouTube Studio-style cached DB snapshot) -->
                <div id="pl-server-exec-analyzer"></div>

                <!-- 2. UNIFIED USER CONTROL BAR (TIME · CHANNEL · GEOGRAPHY HIERARCHY) -->
                <div class="quantum-card" style="padding:0.9rem 1.15rem; gap:0.7rem;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.65rem;">
                        <!-- Smart 5-Tab Date Scope Selector + Quick Presets -->
                        <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap; position:relative;">
                            <span style="font-size:0.7rem; font-weight:800; color:#64748b; text-transform:uppercase; margin-right:2px;">Scope:</span>
                            ${[
                                { k: 'TODAY', l: 'Today' }, { k: '7D', l: '7D' }, { k: '30D', l: '30D' },
                                { k: '90D', l: '90D' }, { k: 'THIS_YEAR', l: '1Y' }, { k: 'ALL_TIME', l: 'All' }
                            ].map(p => `<button type="button" class="dash-period-btn" data-period="${p.k}" style="${pillStyle(prefs.filterKey === p.k)}">${p.l}</button>`).join('')}
                            <button type="button" id="dash-custom-date-btn" style="${pillStyle(['CUSTOM','EXACT_DAY','MONTH_RANGE'].includes(prefs.filterKey))}">
                                ${['CUSTOM','EXACT_DAY','MONTH_RANGE'].includes(prefs.filterKey) ? escapeHtml(currentRange.label) : 'Smart Date Board ▾'}
                            </button>

                            <div id="dash-custom-date-pop" class="quantum-scope-dialog" style="display:${isCustomDateOpen ? 'flex' : 'none'}; width:min(94vw, 490px); padding:0.9rem; left:0; right:auto; z-index:70;">
                                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #e2e8f0; padding-bottom:0.5rem;">
                                    <span style="font-size:0.8rem; font-weight:800; color:#09090b;">Smart Date Scope &amp; Y|M|W|D Selector</span>
                                    <div style="display:flex; gap:4px;">
                                        <button type="button" id="dash-scope-reset-btn" style="padding:2px 8px; border-radius:6px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-size:0.71rem; font-weight:700; cursor:pointer;">Reset</button>
                                        <button type="button" id="dash-scope-close-btn" style="padding:2px 7px; border-radius:6px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-size:0.71rem; font-weight:700; cursor:pointer;">&times;</button>
                                    </div>
                                </div>

                                <div class="q-scope-nav-tabs" style="margin:0.55rem 0;">
                                    ${[
                                        { id: 'MONTH_RANGE', l: 'Month Range' },
                                        { id: 'CUSTOM_RANGE', l: 'Custom Range' },
                                        { id: 'EXACT_DAY', l: 'Exact Date' },
                                        { id: 'PRESETS', l: 'Presets' },
                                        { id: 'TREE', l: 'Tree (Y|M|W|D)' }
                                    ].map(t => `<button type="button" class="q-scope-tab-btn dash-scope-tab ${prefs.activeScopeTab === t.id ? 'active' : ''}" data-stab="${t.id}">${t.l}</button>`).join('')}
                                </div>

                                <!-- TAB 1: MONTH RANGE -->
                                <div class="dash-scope-panel" data-panel="MONTH_RANGE" style="display:${prefs.activeScopeTab === 'MONTH_RANGE' ? 'block' : 'none'};">
                                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.65rem; margin-bottom:0.65rem;">
                                        <div>
                                            <label style="display:block; font-size:0.69rem; font-weight:700; color:#64748b; margin-bottom:3px;">FROM MONTH</label>
                                            <div style="display:flex; gap:4px;">
                                                <select id="dash-mfrom-mo" style="flex:1.3; padding:4px 6px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.74rem; background:#fff;">
                                                    ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((m,i) => `<option value="${i}">${m}</option>`).join('')}
                                                </select>
                                                <select id="dash-mfrom-yr" style="flex:1; padding:4px 6px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.74rem; background:#fff;">
                                                    ${treeYears.map(y => `<option value="${y}">${y}</option>`).join('')}
                                                </select>
                                            </div>
                                        </div>
                                        <div>
                                            <label style="display:block; font-size:0.69rem; font-weight:700; color:#64748b; margin-bottom:3px;">TO MONTH</label>
                                            <div style="display:flex; gap:4px;">
                                                <select id="dash-mto-mo" style="flex:1.3; padding:4px 6px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.74rem; background:#fff;">
                                                    ${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((m,i) => `<option value="${i}" ${i === new Date().getMonth() ? 'selected' : ''}>${m}</option>`).join('')}
                                                </select>
                                                <select id="dash-mto-yr" style="flex:1; padding:4px 6px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.74rem; background:#fff;">
                                                    ${treeYears.map(y => `<option value="${y}">${y}</option>`).join('')}
                                                </select>
                                            </div>
                                        </div>
                                    </div>
                                    <button type="button" id="dash-apply-month-btn" style="padding:5px 12px; border-radius:6px; border:1.5px solid #475569; background:#ffffff; color:#09090b; font-size:0.74rem; font-weight:700; cursor:pointer;">Apply Month Range</button>
                                </div>

                                <!-- TAB 2: CUSTOM RANGE -->
                                <div class="dash-scope-panel" data-panel="CUSTOM_RANGE" style="display:${prefs.activeScopeTab === 'CUSTOM_RANGE' ? 'block' : 'none'};">
                                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.5rem; margin-bottom:0.6rem;">
                                        <div><label style="display:block; font-size:0.69rem; font-weight:700; color:#64748b; margin-bottom:3px;">START DATE</label><input type="date" id="dash-cstart" value="${escapeHtml(prefs.customStart)}" style="width:100%; padding:4px 6px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.74rem; box-sizing:border-box;"></div>
                                        <div><label style="display:block; font-size:0.69rem; font-weight:700; color:#64748b; margin-bottom:3px;">END DATE</label><input type="date" id="dash-cend" value="${escapeHtml(prefs.customEnd)}" style="width:100%; padding:4px 6px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.74rem; box-sizing:border-box;"></div>
                                    </div>
                                    <select id="dash-cmp-sel" style="width:100%; padding:5px 8px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.75rem; margin-bottom:0.6rem;">
                                        <option value="PREVIOUS_PERIOD" ${prefs.compareMode === 'PREVIOUS_PERIOD' ? 'selected' : ''}>Compare: Previous Period</option>
                                        <option value="PREVIOUS_MONTH" ${prefs.compareMode === 'PREVIOUS_MONTH' ? 'selected' : ''}>Compare: Previous Month</option>
                                        <option value="PREVIOUS_YEAR" ${prefs.compareMode === 'PREVIOUS_YEAR' ? 'selected' : ''}>Compare: Previous Year</option>
                                        <option value="NONE" ${prefs.compareMode === 'NONE' ? 'selected' : ''}>No Comparison</option>
                                    </select>
                                    <button type="button" id="dash-apply-custom-btn" style="padding:5px 12px; border-radius:6px; border:1.5px solid #475569; background:#ffffff; color:#09090b; font-size:0.74rem; font-weight:700; cursor:pointer;">Apply Specified Range</button>
                                </div>

                                <!-- TAB 3: EXACT DATE -->
                                <div class="dash-scope-panel" data-panel="EXACT_DAY" style="display:${prefs.activeScopeTab === 'EXACT_DAY' ? 'block' : 'none'};">
                                    <div style="font-size:0.69rem; font-weight:700; color:#64748b; margin-bottom:4px;">RECORDED ACTIVITY DAYS</div>
                                    <div style="display:flex; flex-wrap:wrap; gap:4px; max-height:75px; overflow-y:auto; margin-bottom:0.6rem;">
                                        ${treeDays.slice(0, 8).map(d => `<button type="button" class="quantum-scope-preset-btn dash-exact-chip" data-iso="${d.iso}">${d.label}</button>`).join('') || '<span style="font-size:0.73rem; color:#64748b;">No recorded days yet.</span>'}
                                    </div>
                                    <div style="display:flex; gap:6px; align-items:center;">
                                        <input type="date" id="dash-exact-input" value="${escapeHtml(prefs.exactDay)}" style="flex:1; padding:4px 7px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.74rem;">
                                        <button type="button" id="dash-apply-exact-btn" style="padding:5px 12px; border-radius:6px; border:1.5px solid #475569; background:#ffffff; color:#09090b; font-size:0.74rem; font-weight:700; cursor:pointer;">View Day</button>
                                    </div>
                                </div>

                                <!-- TAB 4: PRESETS -->
                                <div class="dash-scope-panel" data-panel="PRESETS" style="display:${prefs.activeScopeTab === 'PRESETS' ? 'block' : 'none'};">
                                    <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px;">
                                        ${[
                                            { k: 'TODAY', l: 'Today' }, { k: '7D', l: 'Last 7 Days' }, { k: '30D', l: 'Last 30 Days' },
                                            { k: '90D', l: 'Last 90 Days' }, { k: 'THIS_YEAR', l: 'This Year' }, { k: 'ALL_TIME', l: 'All Time' }
                                        ].map(p => `<button type="button" class="quantum-scope-preset-btn dash-period-btn ${prefs.filterKey === p.k ? 'active' : ''}" data-period="${p.k}">${p.l}</button>`).join('')}
                                    </div>
                                </div>

                                <!-- TAB 5: TREE (Y|M|W|D) -->
                                <div class="dash-scope-panel" data-panel="TREE" style="display:${prefs.activeScopeTab === 'TREE' ? 'block' : 'none'};">
                                    <div class="quantum-scope-grid">
                                        <div class="quantum-scope-col">
                                            <div class="quantum-scope-col-title">YEAR</div>
                                            ${treeYears.map(y => `<button type="button" class="quantum-scope-item dash-tree-btn" data-t="Y" data-v="${y}">${y}</button>`).join('')}
                                        </div>
                                        <div class="quantum-scope-col">
                                            <div class="quantum-scope-col-title">MONTH</div>
                                            ${treeMonths.map(m => `<button type="button" class="quantum-scope-item dash-tree-btn" data-t="M" data-v="${m.yr}-${m.mo}">${m.label}</button>`).join('') || '<span style="font-size:0.7rem; color:#64748b;">—</span>'}
                                        </div>
                                        <div class="quantum-scope-col">
                                            <div class="quantum-scope-col-title">WEEK</div>
                                            ${treeWeeks.map(w => `<button type="button" class="quantum-scope-item dash-tree-btn" data-t="W" data-v="${w.start}|${w.end}">${w.key}</button>`).join('') || '<span style="font-size:0.7rem; color:#64748b;">—</span>'}
                                        </div>
                                        <div class="quantum-scope-col">
                                            <div class="quantum-scope-col-title">DAY</div>
                                            ${treeDays.slice(0, 20).map(d => `<button type="button" class="quantum-scope-item dash-tree-btn" data-t="D" data-v="${d.iso}">${d.label}</button>`).join('') || '<span style="font-size:0.7rem; color:#64748b;">—</span>'}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Channel Selector -->
                        <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;">
                            <span style="font-size:0.7rem; font-weight:800; color:#64748b; text-transform:uppercase; margin-right:2px;">Channel:</span>
                            ${[
                                { k: 'ALL', l: 'All' }, { k: 'BUSINESS', l: 'Business' },
                                { k: 'CUSTOMER', l: 'Customer' }, { k: 'CLIENT', l: 'Client' }
                            ].map(c => `<button type="button" class="dash-channel-btn" data-ch="${c.k}" style="${pillStyle(prefs.channelFilter === c.k)}">${c.l}</button>`).join('')}
                        </div>
                    </div>

                    <!-- Interactive Geography Option Filter Row -->
                    <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap; border-top:1px dashed #e2e8f0; padding-top:0.6rem;">
                        <span style="font-size:0.7rem; font-weight:800; color:#000000; text-transform:uppercase;">Geography:</span>
                        ${geoIsMulti ? `
                            <select id="dash-geo-country-sel" style="padding:4px 9px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-size:0.76rem; font-weight:700;">
                                <option value="ALL">All Countries (${availCountries.length})</option>
                                ${availCountries.map(c => `<option value="${escapeHtml(c)}" ${prefs.geoCountry.toLowerCase() === c.toLowerCase() ? 'selected' : ''}>${escapeHtml(findCountryMeta(c).flag)} ${escapeHtml(c)}</option>`).join('')}
                            </select>
                        ` : `<span style="display:inline-flex; align-items:center; gap:6px; padding:4px 9px; border-radius:8px; border:1.5px solid #475569; background:#ffffff; color:#09090b; font-size:0.75rem; font-weight:700;"><span>${escapeHtml(nativeCountry)}</span></span>`}

                        <select id="dash-geo-region-sel" style="width:auto; min-width:150px; max-width:210px; padding:4px 9px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-size:0.76rem; font-weight:700;">
                            <option value="ALL">All Regions (${availRegions.length})</option>
                            ${availRegions.map(r => `<option value="${escapeHtml(r)}" ${prefs.geoRegion.toLowerCase() === r.toLowerCase() ? 'selected' : ''}>${escapeHtml(r)}</option>`).join('')}
                        </select>

                        <select id="dash-geo-sub-sel" style="width:auto; min-width:165px; max-width:225px; padding:4px 9px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-size:0.76rem; font-weight:700;">
                            <option value="ALL">All Sub-Regions (${availSubRegions.length})</option>
                            ${availSubRegions.map(sr => `<option value="${escapeHtml(sr)}" ${prefs.geoSubRegion.toLowerCase() === sr.toLowerCase() ? 'selected' : ''}>${escapeHtml(sr)}</option>`).join('')}
                        </select>

                        ${(prefs.geoCountry !== 'ALL' && geoIsMulti) || prefs.geoRegion !== 'ALL' || prefs.geoSubRegion !== 'ALL' || prefs.channelFilter !== 'ALL' ? `
                            <button type="button" id="dash-clear-all-filters" style="padding:4px 9px; border-radius:8px; border:1px solid #fecaca; background:#fef2f2; color:#b91c1c; font-size:0.73rem; font-weight:700; cursor:pointer;">Clear Filters</button>
                        ` : ''}

                        <a href="#/country-region" style="margin-left:auto; font-size:0.74rem; font-weight:700; color:#09090b; text-decoration:none;">Manage Regions &gt;</a>
                    </div>
                </div>

                <!-- 3. CONSOLIDATED 6-CARD EXECUTIVE KPI STRIP -->
                ${prefs.visibleSections.kpis ? `
                    <div class="quantum-card" style="padding:1rem 1.15rem;">
                        ${secHeader('kpis', 'Executive KPIs', 'Live totals filtered by your active period, channel, and geography')}
                        <div class="quantum-kpi-grid-6" style="display:${prefs.foldedSections.kpis ? 'none' : 'grid'};">
                            <div class="quantum-card quantum-card-sm">
                                <div class="quantum-card-header"><span class="quantum-card-title">Total Revenue</span></div>
                                <div class="quantum-card-value">${formatCurrency(currentRevenue)}</div>
                                <div class="quantum-card-sub"><span class="quantum-delta-badge ${revDiff.isPositive ? 'quantum-delta-pos' : 'quantum-delta-neg'}">${revDiff.text}</span><span>${comparisonRange?.label || 'in scope'}</span></div>
                                ${generateSvgSparkline(spRev, '#0284c7', 'dk1')}
                            </div>
                            <div class="quantum-card quantum-card-sm">
                                <div class="quantum-card-header"><span class="quantum-card-title">Gross Profit</span></div>
                                <div class="quantum-card-value">${userRestrictions.cannotSeeProfit ? '••••' : formatCurrency(currentProfit)}</div>
                                <div class="quantum-card-sub"><span class="quantum-delta-badge ${profitDiff.isPositive ? 'quantum-delta-pos' : 'quantum-delta-neg'}">${userRestrictions.cannotSeeProfit ? '••••' : `${profitMarginPct}% margin`}</span></div>
                                ${userRestrictions.cannotSeeProfit ? '' : generateSvgSparkline(spProf, '#059669', 'dk2')}
                            </div>
                            <div class="quantum-card quantum-card-sm">
                                <div class="quantum-card-header"><span class="quantum-card-title">Orders &amp; Invoices</span></div>
                                <div class="quantum-card-value">${filteredInvoices.length.toLocaleString()}</div>
                                <div class="quantum-card-sub"><span class="quantum-delta-badge ${ordersDiff.isPositive ? 'quantum-delta-pos' : 'quantum-delta-neg'}">${ordersDiff.text}</span><span>${bizOrderCount} B2B &bull; ${custOrderCount + clientOrderCount} Direct</span></div>
                                ${generateSvgSparkline(spOrd, '#6366f1', 'dk3')}
                            </div>
                            <div class="quantum-card quantum-card-sm">
                                <div class="quantum-card-header"><span class="quantum-card-title">Active Partners</span></div>
                                <div class="quantum-card-value">${(customerMap.size + businessMap.size).toLocaleString()}</div>
                                <div class="quantum-card-sub"><span class="quantum-delta-badge quantum-delta-neu">${geoCoveragePct}% Geo Mapped</span></div>
                                ${generateSvgSparkline([3, 4, 5, 6, 7, 7, customerMap.size + businessMap.size], '#0284c7', 'dk4')}
                            </div>
                            <div class="quantum-card quantum-card-sm">
                                <div class="quantum-card-header"><span class="quantum-card-title">Stock Valuation</span></div>
                                <div class="quantum-card-value">${userRestrictions.cannotSeeCost ? `${cachedProducts.length} SKUs` : formatCurrency(totalValuation)}</div>
                                <div class="quantum-card-sub"><span>${totalUnitsSold.toLocaleString()} units sold</span></div>
                                ${generateSvgSparkline([10, 12, 11, 14, 15, 16, cachedProducts.length || 10], '#10b981', 'dk5')}
                            </div>
                            <div class="quantum-card quantum-card-sm">
                                <div class="quantum-card-header">
                                    <span class="quantum-card-title" style="color:#b45309;">Receivables &amp; Alerts</span>
                                </div>
                                <div class="quantum-card-value" style="color:${pendingRevenue > 0 ? '#b45309' : '#059669'};">${formatCurrency(pendingRevenue)}</div>
                                <div class="quantum-card-sub"><span>${lowStockCount} low stock &bull; ${outOfStockCount} out</span></div>
                                ${generateSvgSparkline([4, 3, 5, 4, 3, 2, lowStockCount], '#f59e0b', 'dk6')}
                            </div>
                        </div>
                    </div>
                ` : ''}

                <!-- 4. INTERACTIVE 4-FORM ANALYTICS CHART + METRICS & COMPARE DRAWER -->
                ${prefs.visibleSections.chart ? `
                    <div class="quantum-card" style="position:relative;">
                        ${secHeader('chart',
                            prefs.chartMetric === 'COMPARE' && chartCompareMeta
                                ? `Compare: ${escapeHtml(chartCompareMeta.labelA)} vs ${escapeHtml(chartCompareMeta.labelB)}`
                                : `Performance: ${escapeHtml(METRIC_META[prefs.chartMetric]?.lbl || 'Revenue')}`,
                            'Switch metric, compare any two metrics [A] vs [B], or open the Metrics Drawer',
                            `
                            <div class="chart-mode-tabs">
                                ${[
                                    { id: 'REVENUE', lbl: 'Revenue' },
                                    { id: 'PROFIT', lbl: 'Profit' },
                                    { id: 'ORDERS', lbl: 'Orders' },
                                    { id: 'TERRITORY', lbl: 'By Territory' }
                                ].map(m => `<button type="button" class="chart-mode-btn dash-metric-btn ${prefs.chartMetric === m.id ? 'active' : ''}" data-metric="${m.id}">${m.lbl}</button>`).join('')}
                            </div>
                            <button type="button" id="dash-metric-drawer-btn" style="display:inline-flex; align-items:center; gap:5px; padding:5px 11px; border-radius:8px; border:${!['REVENUE','PROFIT','ORDERS','TERRITORY'].includes(prefs.chartMetric) ? '1.5px solid #475569' : '1px solid #cbd5e1'}; background:#ffffff; color:#09090b; font-size:0.74rem; font-weight:700; cursor:pointer;">
                                <span>${prefs.chartMetric === 'COMPARE' ? `${escapeHtml(METRIC_META[prefs.compareMetricA]?.lbl || '')} vs ${escapeHtml(METRIC_META[prefs.compareMetricB]?.lbl || '')}` : (!['REVENUE','PROFIT','ORDERS','TERRITORY'].includes(prefs.chartMetric) ? escapeHtml(METRIC_META[prefs.chartMetric]?.lbl || 'More') : 'More & Compare')}</span>
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
                            </button>
                        `)}

                        <!-- METRICS & COMPARE DRAWER -->
                        <div id="dash-metric-drawer" style="display:${isMetricDrawerOpen ? 'block' : 'none'}; position:absolute; right:1.15rem; top:3.4rem; z-index:60; width:min(94vw, 540px); background:#ffffff; border:1px solid #cbd5e1; border-radius:12px; box-shadow:0 16px 36px rgba(15,23,42,0.14); padding:1rem 1.15rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.65rem;">
                                <span style="font-size:0.76rem; font-weight:800; color:#09090b; text-transform:uppercase; letter-spacing:0.04em;">All Analytics Metrics</span>
                                <button type="button" id="dash-metric-drawer-close" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:6px; width:24px; height:24px; cursor:pointer; font-weight:700; color:#09090b;">&times;</button>
                            </div>
                            <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-bottom:0.9rem;">
                                ${[
                                    { id: 'REVENUE', lbl: 'Revenue' },
                                    { id: 'PROFIT', lbl: 'Profit' },
                                    { id: 'COSTING', lbl: 'Costing (COGS)' },
                                    { id: 'LOSS', lbl: 'Loss / Deficit' },
                                    { id: 'MARGIN', lbl: 'Margin %' },
                                    { id: 'ORDERS', lbl: 'Orders' },
                                    { id: 'UNITS_SOLD', lbl: 'Units Sold' },
                                    { id: 'PAID', lbl: 'Paid Revenue' },
                                    { id: 'PENDING', lbl: 'Pending / Unpaid' },
                                    { id: 'TERRITORY', lbl: 'By Territory' },
                                    { id: 'TOP_PRODUCTS', lbl: 'Top Products' },
                                    { id: 'UNHEALTHY_PRODUCTS', lbl: 'Unhealthy Products' },
                                    { id: 'EXPIRED_PRODUCTS', lbl: 'Expired Products' }
                                ].map(m => `<button type="button" class="dash-metric-btn" data-metric="${m.id}" style="${pillStyle(prefs.chartMetric === m.id)}">${m.lbl}</button>`).join('')}
                            </div>

                            <!-- COMPARE SYSTEM: [ A ] vs [ B ] -->
                            <div style="border-top:1px solid #e2e8f0; padding-top:0.8rem;">
                                <div style="font-size:0.76rem; font-weight:800; color:#09090b; text-transform:uppercase; letter-spacing:0.04em; margin-bottom:0.5rem;">Compare System &mdash; [ Metric A ] vs [ Metric B ]</div>
                                <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-bottom:0.65rem;">
                                    ${[
                                        { a: 'COSTING', b: 'REVENUE', lbl: 'Costing vs Revenue' },
                                        { a: 'REVENUE', b: 'PROFIT', lbl: 'Revenue vs Profit' },
                                        { a: 'PAID', b: 'PENDING', lbl: 'Paid vs Pending' },
                                        { a: 'LOSS', b: 'PROFIT', lbl: 'Loss vs Profit' },
                                        { a: 'ORDERS', b: 'UNITS_SOLD', lbl: 'Orders vs Units' }
                                    ].map(p => `<button type="button" class="dash-cmp-preset-btn" data-a="${p.a}" data-b="${p.b}" style="${pillStyle(prefs.chartMetric === 'COMPARE' && prefs.compareMetricA === p.a && prefs.compareMetricB === p.b)}">${p.lbl}</button>`).join('')}
                                </div>
                                <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                                    <select id="dash-cmp-a" style="flex:1; min-width:130px; padding:6px 8px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-size:0.78rem; font-weight:700;">
                                        ${['REVENUE', 'COSTING', 'PROFIT', 'PAID', 'PENDING', 'LOSS', 'ORDERS', 'UNITS_SOLD'].map(k => `<option value="${k}" ${prefs.compareMetricA === k ? 'selected' : ''}>${METRIC_META[k].lbl}</option>`).join('')}
                                    </select>
                                    <span style="font-size:0.78rem; font-weight:800; color:#64748b;">vs</span>
                                    <select id="dash-cmp-b" style="flex:1; min-width:130px; padding:6px 8px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-size:0.78rem; font-weight:700;">
                                        ${['REVENUE', 'COSTING', 'PROFIT', 'PAID', 'PENDING', 'LOSS', 'ORDERS', 'UNITS_SOLD'].map(k => `<option value="${k}" ${prefs.compareMetricB === k ? 'selected' : ''}>${METRIC_META[k].lbl}</option>`).join('')}
                                    </select>
                                    <button type="button" id="dash-run-compare-btn" style="padding:6px 14px; border-radius:8px; border:1.5px solid #475569; background:#ffffff; color:#09090b; font-size:0.78rem; font-weight:800; cursor:pointer;">Compare</button>
                                </div>
                            </div>
                        </div>

                        <div style="display:${prefs.foldedSections.chart ? 'none' : 'block'};">
                            ${renderDashMultiChart(chartPoints, {
                                mode: prefs.chartMode,
                                strokeColor: chartStroke,
                                isCount: chartIsCount,
                                isPercent: chartIsPercent,
                                compareMeta: chartCompareMeta,
                                animate: shouldAnimate || shouldAnimateChart,
                                height: 240
                            })}
                        </div>
                    </div>
                ` : ''}

                <!-- 5. GEOGRAPHICAL OPTION-BASED ANALYTICS -->
                ${prefs.visibleSections.geography ? `
                    <div class="quantum-card">
                        ${secHeader('geography', 'Geographical Analytics & Customer Origin', `${geoIsMulti ? 'Global Mode' : `Single Country (${escapeHtml(nativeCountry)})`} — click any row below to filter dashboard`, `
                            <a href="#/analytics/GEO_BREAKDOWN" style="font-size:0.75rem; font-weight:700; color:#09090b; text-decoration:none;">Full Geo Report &gt;</a>
                        `)}
                        <div style="display:${prefs.foldedSections.geography ? 'none' : 'grid'}; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:1rem;">
                            ${geoIsMulti ? `
                                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:0.85rem;">
                                    <div style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:#64748b; margin-bottom:0.5rem;">Country Breakdown (${geoCountries.length})</div>
                                    ${renderGeoList(geoCountries, 'country')}
                                </div>
                            ` : ''}
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:0.85rem;">
                                <div style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:#64748b; margin-bottom:0.5rem;">Region Performance (${geoRegions.length})</div>
                                ${renderGeoList(geoRegions, 'region')}
                            </div>
                            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:0.85rem;">
                                <div style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:#64748b; margin-bottom:0.5rem;">Sub-Region Origin (${geoSubRegions.length})</div>
                                ${renderGeoList(geoSubRegions, 'subRegion')}
                            </div>
                        </div>
                    </div>
                ` : ''}

                <!-- 6. REAL CATEGORY & SETTLEMENT MIX -->
                ${prefs.visibleSections.mixes ? `
                    <div class="quantum-card">
                        ${secHeader('mixes', 'Category Mix & Settlement Health', 'Live shares derived from your filtered invoices')}
                        <div class="quantum-grid-12" style="display:${prefs.foldedSections.mixes ? 'none' : 'grid'};">
                            <div class="quantum-col-4" style="border:1px solid #e2e8f0; border-radius:10px; padding:1rem; background:#ffffff;">
                                <div style="font-size:0.78rem; font-weight:800; color:#09090b; margin-bottom:0.75rem;">Category Revenue Share</div>
                                ${topCatSlices.length > 0 ? `
                                    <div style="display:flex; align-items:center; gap:1rem; flex-wrap:wrap;">
                                        <div style="position:relative; width:120px; height:120px; flex-shrink:0; display:flex; align-items:center; justify-content:center;">
                                            <svg viewBox="0 0 100 100" style="width:100%; height:100%; transform:rotate(-90deg);">${catArcsSvg}</svg>
                                            <div style="position:absolute; text-align:center;">
                                                <div style="font-size:0.85rem; font-weight:800; color:#09090b;">${topCatSlices.length}</div>
                                                <div style="font-size:0.65rem; color:#64748b;">Cats</div>
                                            </div>
                                        </div>
                                        <div style="flex:1; min-width:140px; display:flex; flex-direction:column; gap:5px; font-size:0.76rem;">
                                            ${topCatSlices.map(s => `
                                                <div style="display:flex; justify-content:space-between; align-items:center;">
                                                    <span style="display:inline-flex; align-items:center; gap:5px;"><span style="width:7px; height:7px; border-radius:50%; background:${s.color};"></span>${escapeHtml(s.name)}</span>
                                                    <strong>${s.pct.toFixed(1)}%</strong>
                                                </div>
                                            `).join('')}
                                        </div>
                                    </div>
                                ` : `<div style="color:#64748b; font-size:0.8rem; padding:1.5rem 0;">No category line items in this filter.</div>`}
                            </div>

                            <div class="quantum-col-4" style="border:1px solid #e2e8f0; border-radius:10px; padding:1rem; background:#ffffff; display:flex; flex-direction:column; justify-content:space-between;">
                                <div style="font-size:0.78rem; font-weight:800; color:#09090b; margin-bottom:0.5rem;">Payment Collection Progress</div>
                                <div>
                                    <div style="display:flex; justify-content:space-between; font-size:0.78rem; font-weight:700; margin-bottom:4px;">
                                        <span style="color:#059669;">Paid: ${formatCurrency(paidRevenue)}</span>
                                        <span style="color:#09090b;">${collectionPct}%</span>
                                    </div>
                                    <div style="width:100%; height:8px; background:#fef3c7; border-radius:999px; overflow:hidden; margin-bottom:0.75rem;">
                                        <div style="width:${collectionPct}%; height:100%; background:#10b981; border-radius:999px;"></div>
                                    </div>
                                    <div style="font-size:0.75rem; color:#64748b; font-weight:600;">Pending Balance: <strong style="color:#b45309;">${formatCurrency(pendingRevenue)}</strong></div>
                                </div>
                                <div style="display:flex; gap:0.5rem; margin-top:0.75rem; font-size:0.72rem; color:#475569; font-weight:700; border-top:1px solid #f1f5f9; padding-top:0.55rem;">
                                    <span>B2B: ${bizOrderCount}</span> &bull; <span>Customer: ${custOrderCount}</span> &bull; <span>Client: ${clientOrderCount}</span>
                                </div>
                            </div>

                            <div class="quantum-col-4" style="border:1px solid #e2e8f0; border-radius:10px; padding:1rem; background:#ffffff; display:flex; flex-direction:column; justify-content:space-between;">
                                <div style="font-size:0.78rem; font-weight:800; color:#09090b;">Period Comparison &amp; Leader</div>
                                <div style="font-size:1.75rem; font-weight:800; color:${revDiff.isPositive ? '#059669' : '#dc2626'}; line-height:1.15;">${revDiff.text}</div>
                                <div style="padding:0.65rem 0.8rem; border-radius:8px; border:1px solid #e2e8f0; background:#f8fafc; font-size:0.74rem; color:#334155; line-height:1.4;">
                                    ${geoRegions[0] ? `Top Region: <strong>${escapeHtml(geoRegions[0].name)}</strong> (${formatCurrency(geoRegions[0].revenue)}, Top: ${escapeHtml(geoRegions[0].topBuyer)})` : 'Assign regions to contacts to unlock regional leader tracking.'}
                                </div>
                            </div>
                        </div>
                    </div>
                ` : ''}

                <!-- 7. TOP PRODUCTS, CLIENTS/CUSTOMERS, BUSINESSES & INVOICES -->
                ${prefs.visibleSections.entities ? `
                    <div class="quantum-card">
                        ${secHeader('entities', 'Top Products, Clients &amp; Businesses', 'Filtered live by active date range, channel, and geography')}
                        <div class="quantum-grid-12" style="display:${prefs.foldedSections.entities ? 'none' : 'grid'};">
                            <!-- 1. Top Products (with product icons/images) -->
                            <div class="quantum-col-6" style="border:1px solid #e2e8f0; border-radius:10px; padding:0.95rem; background:#ffffff;">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem;">
                                    <span style="font-size:0.82rem; font-weight:800; color:#09090b; display:inline-flex; align-items:center; gap:6px;">${PROD_SVG} Top Products</span>
                                    <a href="#/analytics/HIGH_VALUE_PRODUCTS" style="font-size:0.72rem; font-weight:700; color:#09090b; text-decoration:none;">View All &gt;</a>
                                </div>
                                ${topProducts.length === 0 ? '<div style="font-size:0.78rem; color:#64748b; padding:1rem 0;">No product sales in filter.</div>' : topProducts.map((p, idx) => `
                                    <div style="display:flex; justify-content:space-between; align-items:center; padding:0.42rem 0; border-bottom:1px solid #f1f5f9; font-size:0.78rem; gap:8px;">
                                        <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                                            ${renderIconBox(p.imageUrl, PROD_SVG)}
                                            <div style="min-width:0;">
                                                <div style="font-weight:700; color:#09090b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${idx + 1}. ${escapeHtml(p.name)}</div>
                                                <div style="font-size:0.68rem; color:#64748b;">${p.units} units sold</div>
                                            </div>
                                        </div>
                                        <strong style="color:#09090b; flex-shrink:0;">${formatCurrency(p.revenue)}</strong>
                                    </div>
                                `).join('')}
                            </div>

                            <!-- 2. Top Clients & Customers (separate from Business) -->
                            <div class="quantum-col-6" style="border:1px solid #e2e8f0; border-radius:10px; padding:0.95rem; background:#ffffff;">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem;">
                                    <span style="font-size:0.82rem; font-weight:800; color:#09090b; display:inline-flex; align-items:center; gap:6px;">${CUST_SVG} Top Clients &amp; Customers</span>
                                    <a href="#/analytics/HIGH_VALUE_CLIENT" style="font-size:0.72rem; font-weight:700; color:#09090b; text-decoration:none;">View All &gt;</a>
                                </div>
                                ${topCustomers.length === 0 ? '<div style="font-size:0.78rem; color:#64748b; padding:1rem 0;">No client/customer orders in filter.</div>' : topCustomers.map((c, idx) => `
                                    <div style="display:flex; justify-content:space-between; align-items:center; padding:0.42rem 0; border-bottom:1px solid #f1f5f9; font-size:0.78rem; gap:8px;">
                                        <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                                            ${renderIconBox(c.imageUrl, CUST_SVG)}
                                            <div style="min-width:0;">
                                                <div style="font-weight:700; color:#09090b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${idx + 1}. ${escapeHtml(c.name)}</div>
                                                <div style="font-size:0.68rem; color:#64748b;">${escapeHtml(c.geo)} &bull; ${c.ordersCount} orders</div>
                                            </div>
                                        </div>
                                        <strong style="color:#09090b; flex-shrink:0;">${formatCurrency(c.totalSpent)}</strong>
                                    </div>
                                `).join('')}
                            </div>

                            <!-- 3. Top Businesses (B2B - separate card) -->
                            <div class="quantum-col-6" style="border:1px solid #e2e8f0; border-radius:10px; padding:0.95rem; background:#ffffff;">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem;">
                                    <span style="font-size:0.82rem; font-weight:800; color:#09090b; display:inline-flex; align-items:center; gap:6px;">${BIZ_SVG} Top Businesses (B2B)</span>
                                    <a href="#/analytics/HIGH_VALUE_BUSINESS" style="font-size:0.72rem; font-weight:700; color:#09090b; text-decoration:none;">View All &gt;</a>
                                </div>
                                ${topBusinesses.length === 0 ? '<div style="font-size:0.78rem; color:#64748b; padding:1rem 0;">No business invoices in filter.</div>' : topBusinesses.map((b, idx) => `
                                    <div style="display:flex; justify-content:space-between; align-items:center; padding:0.42rem 0; border-bottom:1px solid #f1f5f9; font-size:0.78rem; gap:8px;">
                                        <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                                            ${renderIconBox(b.imageUrl, BIZ_SVG)}
                                            <div style="min-width:0;">
                                                <div style="font-weight:700; color:#09090b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${idx + 1}. ${escapeHtml(b.name)}</div>
                                                <div style="font-size:0.68rem; color:#64748b;">${escapeHtml(b.geo)} &bull; ${b.invoicesCount} inv</div>
                                            </div>
                                        </div>
                                        <strong style="color:#09090b; flex-shrink:0;">${formatCurrency(b.revenue)}</strong>
                                    </div>
                                `).join('')}
                            </div>

                            <!-- 4. Top Recent Invoices -->
                            <div class="quantum-col-6" style="border:1px solid #e2e8f0; border-radius:10px; padding:0.95rem; background:#ffffff;">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem;">
                                    <span style="font-size:0.82rem; font-weight:800; color:#09090b; display:inline-flex; align-items:center; gap:6px;">${INV_SVG} Top Recent Invoices</span>
                                    <a href="#/analytics/HIGH_VALUE_INVOICE" style="font-size:0.72rem; font-weight:700; color:#09090b; text-decoration:none;">View All &gt;</a>
                                </div>
                                ${topInvoices.length === 0 ? '<div style="font-size:0.78rem; color:#64748b; padding:1rem 0;">No invoices in filter.</div>' : topInvoices.map(inv => {
                                    const isPaid = String(inv.status || '').toUpperCase() === 'PAID';
                                    return `
                                        <div class="q-invoice-row" data-id="${escapeHtml(inv.id)}" data-isbus="${inv.isBusinessInvoice ? '1' : '0'}" style="display:flex; justify-content:space-between; align-items:center; padding:0.42rem 0; border-bottom:1px solid #f1f5f9; font-size:0.78rem; cursor:pointer; gap:8px;">
                                            <div style="display:flex; align-items:center; gap:8px; min-width:0;">
                                                ${renderIconBox('', INV_SVG)}
                                                <div style="min-width:0;">
                                                    <div style="font-weight:700; color:#09090b;">#${escapeHtml(inv.busInvNumber || inv.invoiceNumber || inv.uniqueId || 'INV')}</div>
                                                    <div style="font-size:0.68rem; color:#64748b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(inv.customerName || inv.businessName || 'Walk-in')}</div>
                                                </div>
                                            </div>
                                            <div style="text-align:right; flex-shrink:0;">
                                                <strong style="color:#09090b;">${formatCurrency(inv.totalPrice || inv.grandTotal || 0)}</strong>
                                                <div style="font-size:0.65rem; font-weight:700; color:${isPaid ? '#059669' : '#b45309'};">${isPaid ? 'PAID' : 'UNPAID'}</div>
                                            </div>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                    </div>
                ` : ''}

                <!-- 8. CALCULATIVE BUSINESS INSIGHTS ENGINE (COLLAPSIBLE) -->
                ${prefs.visibleSections.insights ? `
                    <div class="quantum-card">
                        ${secHeader('insights', 'Calculative Business Insights & Formulas', 'Interactive simulations, NLU queries, and margin math')}
                        <div id="calculative-insights-root" style="display:${prefs.foldedSections.insights ? 'none' : 'block'};"></div>
                    </div>
                ` : ''}
            </div>
        `;

        wireEventListeners(currentRange, comparisonRange, geoIsMulti, allInvoices, filteredInvoices);
    };

    const wireEventListeners = (currentRange, comparisonRange, geoIsMulti, allInvoices, filteredInvoices) => {
        const root = container.querySelector('#quantum-dash-root');
        if (!root) return;

        bindDashMultiChart(root, (newMode) => {
            prefs.chartMode = newMode;
            savePrefs();
        });

        root.querySelectorAll('.dash-fold-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const sec = btn.getAttribute('data-sec');
                prefs.foldedSections[sec] = !prefs.foldedSections[sec];
                savePrefs();
                computeAndRender();
            });
        });

        root.querySelector('#dash-geo-mode-btn')?.addEventListener('click', () => {
            if (window.navigateToRoute) window.navigateToRoute('/settings?focus=sale-geography');
            else window.location.hash = '#/settings';
        });

        const custBtn = root.querySelector('#dash-customize-btn');
        const custPop = root.querySelector('#dash-customize-pop');
        custBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            isCustomizeOpen = !isCustomizeOpen;
            if (custPop) custPop.style.display = isCustomizeOpen ? 'flex' : 'none';
        });
        root.querySelectorAll('.dash-vis-chk').forEach(chk => {
            chk.addEventListener('change', () => {
                prefs.visibleSections[chk.getAttribute('data-sec')] = chk.checked;
                savePrefs();
                computeAndRender();
            });
        });

        const cDateBtn = root.querySelector('#dash-custom-date-btn');
        const cDatePop = root.querySelector('#dash-custom-date-pop');
        cDateBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            isCustomDateOpen = !isCustomDateOpen;
            if (cDatePop) cDatePop.style.display = isCustomDateOpen ? 'flex' : 'none';
        });
        root.querySelector('#dash-scope-close-btn')?.addEventListener('click', () => {
            isCustomDateOpen = false;
            if (cDatePop) cDatePop.style.display = 'none';
        });
        root.querySelector('#dash-scope-reset-btn')?.addEventListener('click', () => {
            prefs.filterKey = '30D';
            prefs.customStart = '';
            prefs.customEnd = '';
            prefs.exactDay = '';
            isCustomDateOpen = false;
            savePrefs();
            computeAndRender();
        });
        root.querySelectorAll('.dash-scope-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                e.stopPropagation();
                prefs.activeScopeTab = tab.getAttribute('data-stab');
                root.querySelectorAll('.dash-scope-tab').forEach(b => b.classList.toggle('active', b === tab));
                root.querySelectorAll('.dash-scope-panel').forEach(p => {
                    p.style.display = p.getAttribute('data-panel') === prefs.activeScopeTab ? 'block' : 'none';
                });
                savePrefs();
            });
        });
        root.querySelector('#dash-apply-month-btn')?.addEventListener('click', () => {
            const fm = Number(root.querySelector('#dash-mfrom-mo')?.value || 0);
            const fy = Number(root.querySelector('#dash-mfrom-yr')?.value || new Date().getFullYear());
            const tm = Number(root.querySelector('#dash-mto-mo')?.value || 0);
            const ty = Number(root.querySelector('#dash-mto-yr')?.value || fy);
            const sD = new Date(fy, fm, 1, 0, 0, 0, 0);
            const eD = new Date(ty, tm + 1, 0, 23, 59, 59, 999);
            const fmtIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            prefs.customStart = fmtIso(sD <= eD ? sD : new Date(ty, tm, 1));
            prefs.customEnd = fmtIso(sD <= eD ? eD : new Date(fy, fm + 1, 0));
            prefs.filterKey = 'MONTH_RANGE';
            isCustomDateOpen = false;
            savePrefs();
            computeAndRender();
        });
        root.querySelectorAll('.dash-exact-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                prefs.exactDay = btn.getAttribute('data-iso');
                prefs.filterKey = 'EXACT_DAY';
                isCustomDateOpen = false;
                savePrefs();
                computeAndRender();
            });
        });
        root.querySelector('#dash-apply-exact-btn')?.addEventListener('click', () => {
            const val = root.querySelector('#dash-exact-input')?.value;
            if (!val) return;
            prefs.exactDay = val;
            prefs.filterKey = 'EXACT_DAY';
            isCustomDateOpen = false;
            savePrefs();
            computeAndRender();
        });
        root.querySelectorAll('.dash-tree-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const t = btn.getAttribute('data-t');
                const v = btn.getAttribute('data-v');
                const fmtIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                if (t === 'Y') {
                    prefs.customStart = `${v}-01-01`;
                    prefs.customEnd = `${v}-12-31`;
                    prefs.filterKey = 'CUSTOM';
                } else if (t === 'M') {
                    const [yr, mo] = v.split('-').map(Number);
                    prefs.customStart = fmtIso(new Date(yr, mo, 1));
                    prefs.customEnd = fmtIso(new Date(yr, mo + 1, 0));
                    prefs.filterKey = 'MONTH_RANGE';
                } else if (t === 'W') {
                    const [ws, we] = v.split('|').map(Number);
                    prefs.customStart = fmtIso(new Date(ws));
                    prefs.customEnd = fmtIso(new Date(we));
                    prefs.filterKey = 'CUSTOM';
                } else if (t === 'D') {
                    prefs.exactDay = v;
                    prefs.filterKey = 'EXACT_DAY';
                }
                isCustomDateOpen = false;
                savePrefs();
                computeAndRender();
            });
        });
        root.querySelector('#dash-apply-custom-btn')?.addEventListener('click', () => {
            prefs.customStart = root.querySelector('#dash-cstart')?.value || '';
            prefs.customEnd = root.querySelector('#dash-cend')?.value || '';
            prefs.compareMode = root.querySelector('#dash-cmp-sel')?.value || 'PREVIOUS_PERIOD';
            if (prefs.customStart && prefs.customEnd) prefs.filterKey = 'CUSTOM';
            isCustomDateOpen = false;
            savePrefs();
            computeAndRender();
        });

        root.querySelectorAll('.dash-period-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                prefs.filterKey = btn.getAttribute('data-period');
                isCustomDateOpen = false;
                savePrefs();
                computeAndRender();
            });
        });

        root.querySelectorAll('.dash-channel-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                prefs.channelFilter = btn.getAttribute('data-ch');
                savePrefs();
                computeAndRender();
            });
        });

        const metricDrawerBtn = root.querySelector('#dash-metric-drawer-btn');
        const metricDrawer = root.querySelector('#dash-metric-drawer');
        metricDrawerBtn?.addEventListener('click', (e) => {
            e.stopPropagation();
            isMetricDrawerOpen = !isMetricDrawerOpen;
            if (metricDrawer) metricDrawer.style.display = isMetricDrawerOpen ? 'block' : 'none';
        });
        root.querySelector('#dash-metric-drawer-close')?.addEventListener('click', () => {
            isMetricDrawerOpen = false;
            if (metricDrawer) metricDrawer.style.display = 'none';
        });

        root.querySelectorAll('.dash-metric-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                prefs.chartMetric = btn.getAttribute('data-metric');
                isMetricDrawerOpen = false;
                shouldAnimateChart = true;
                savePrefs();
                computeAndRender();
            });
        });

        root.querySelectorAll('.dash-cmp-preset-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                prefs.compareMetricA = btn.getAttribute('data-a');
                prefs.compareMetricB = btn.getAttribute('data-b');
                prefs.chartMetric = 'COMPARE';
                isMetricDrawerOpen = false;
                shouldAnimateChart = true;
                savePrefs();
                computeAndRender();
            });
        });

        root.querySelector('#dash-run-compare-btn')?.addEventListener('click', () => {
            prefs.compareMetricA = root.querySelector('#dash-cmp-a')?.value || 'COSTING';
            prefs.compareMetricB = root.querySelector('#dash-cmp-b')?.value || 'REVENUE';
            prefs.chartMetric = 'COMPARE';
            isMetricDrawerOpen = false;
            shouldAnimateChart = true;
            savePrefs();
            computeAndRender();
        });

        root.querySelector('#dash-geo-country-sel')?.addEventListener('change', (e) => {
            prefs.geoCountry = e.target.value;
            prefs.geoRegion = 'ALL';
            prefs.geoSubRegion = 'ALL';
            savePrefs();
            computeAndRender();
        });
        root.querySelector('#dash-geo-region-sel')?.addEventListener('change', (e) => {
            prefs.geoRegion = e.target.value;
            prefs.geoSubRegion = 'ALL';
            savePrefs();
            computeAndRender();
        });
        root.querySelector('#dash-geo-sub-sel')?.addEventListener('change', (e) => {
            prefs.geoSubRegion = e.target.value;
            savePrefs();
            computeAndRender();
        });

        root.querySelectorAll('.dash-geo-row').forEach(row => {
            row.addEventListener('click', () => {
                const t = row.getAttribute('data-geo-type');
                const v = row.getAttribute('data-geo-val');
                if (t === 'country' && geoIsMulti) {
                    prefs.geoCountry = prefs.geoCountry.toLowerCase() === v.toLowerCase() ? 'ALL' : v;
                    prefs.geoRegion = 'ALL';
                    prefs.geoSubRegion = 'ALL';
                } else if (t === 'region') {
                    prefs.geoRegion = prefs.geoRegion.toLowerCase() === v.toLowerCase() ? 'ALL' : v;
                    prefs.geoSubRegion = 'ALL';
                } else if (t === 'subRegion') {
                    prefs.geoSubRegion = prefs.geoSubRegion.toLowerCase() === v.toLowerCase() ? 'ALL' : v;
                }
                savePrefs();
                computeAndRender();
            });
        });

        root.querySelector('#dash-clear-all-filters')?.addEventListener('click', () => {
            if (geoIsMulti) prefs.geoCountry = 'ALL';
            prefs.geoRegion = 'ALL';
            prefs.geoSubRegion = 'ALL';
            prefs.channelFilter = 'ALL';
            savePrefs();
            computeAndRender();
        });

        root.querySelector('#q-export-trigger')?.addEventListener('click', () => {
            openExportModal(workspaceId, { currentRange, comparisonRange, activeFilterKey: prefs.filterKey });
        });

        root.querySelector('#q-refresh-btn')?.addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            shouldAnimate = true;
            btn.style.animation = 'quantumSpin 0.7s linear infinite';
            await fetchLiveData(false);
            btn.style.animation = 'none';
        });

        root.querySelectorAll('.q-invoice-row').forEach(row => {
            row.addEventListener('click', () => {
                const invId = row.getAttribute('data-id');
                const isBus = row.getAttribute('data-isbus') === '1';
                if (invId) openInvoiceDetailsModal(invId, isBus);
            });
        });

        const analyzerMount = root.querySelector('#pl-server-exec-analyzer');
        if (analyzerMount) {
            if (typeof container._execAnalyzerCleanup === 'function') {
                try { container._execAnalyzerCleanup(); } catch (_) {}
            }
            container._execAnalyzerCleanup = mountExecutiveOverviewAnalyzer(analyzerMount, {
                workspaceUuid: window.__activeWorkspace?.workspaceUuid || null,
                fallbackProducts: cachedProducts,
                fallbackInvoices: allInvoices
            });
        }

        const ciContainer = root.querySelector('#calculative-insights-root');
        if (ciContainer && prefs.visibleSections.insights && !prefs.foldedSections.insights) {
            try {
                const insightsWorkspace = new CalculativeInsightsWorkspace({
                    containerId: 'calculative-insights-root',
                    workspaceId,
                    data: {
                        products: cachedProducts,
                        categories: cachedCategories,
                        invoices: filteredInvoices,
                        customers: cachedCustomers,
                        businesses: cachedBusinesses,
                        restrictions: userRestrictions
                    },
                    currentScope: {
                        startMs: currentRange.start,
                        endMs: currentRange.end,
                        label: currentRange.label
                    }
                });
                insightsWorkspace.render();
            } catch (e) {
                console.error('[Dashboard] Insights mount warning:', e);
            }
        }

        if (container._dashOutsideHandler) {
            document.removeEventListener('click', container._dashOutsideHandler);
        }
        container._dashOutsideHandler = (e) => {
            if (!document.body.contains(root)) {
                document.removeEventListener('click', container._dashOutsideHandler);
                return;
            }
            if (custPop && isCustomizeOpen && !custPop.contains(e.target) && custBtn && !custBtn.contains(e.target)) {
                isCustomizeOpen = false;
                custPop.style.display = 'none';
            }
            if (cDatePop && isCustomDateOpen && !cDatePop.contains(e.target) && cDateBtn && !cDateBtn.contains(e.target)) {
                isCustomDateOpen = false;
                cDatePop.style.display = 'none';
            }
            if (metricDrawer && isMetricDrawerOpen && !metricDrawer.contains(e.target) && metricDrawerBtn && !metricDrawerBtn.contains(e.target)) {
                isMetricDrawerOpen = false;
                metricDrawer.style.display = 'none';
            }
        };
        document.addEventListener('click', container._dashOutsideHandler);
        shouldAnimate = false;
        shouldAnimateChart = false;
    };

    const fetchLiveData = async (showShimmer = false) => {
        if (showShimmer && !cachedProducts.length && !cachedCustInvoices.length) renderSkeleton();
        try {
            const wsUuid = window.__activeWorkspace?.workspaceUuid || null;
            const loadProducts = wsUuid
                ? serverAnalyticsService.loadProductsWindow({ workspaceUuid: wsUuid, limit: MAX_WINDOW_SIZE, offset: 0 })
                    .then(res => (res?.authorized ? res.items : getProductService(workspaceId).getAllActiveProducts()))
                    .catch(() => getProductService(workspaceId).getAllActiveProducts())
                : getProductService(workspaceId).getAllActiveProducts();

            const loadCustInvs = wsUuid
                ? serverAnalyticsService.loadInvoicesWindow({ workspaceUuid: wsUuid, channel: 'retail', limit: MAX_WINDOW_SIZE, offset: 0 })
                    .then(res => (res?.authorized ? res.items : getInvoiceService(workspaceId).getAllInvoices(false)))
                    .catch(() => getInvoiceService(workspaceId).getAllInvoices(false))
                : getInvoiceService(workspaceId).getAllInvoices(false);

            const loadBusInvs = wsUuid
                ? serverAnalyticsService.loadInvoicesWindow({ workspaceUuid: wsUuid, channel: 'b2b', limit: MAX_WINDOW_SIZE, offset: 0 })
                    .then(res => (res?.authorized ? res.items : getInvoiceService(workspaceId).getAllInvoices(true)))
                    .catch(() => getInvoiceService(workspaceId).getAllInvoices(true))
                : getInvoiceService(workspaceId).getAllInvoices(true);

            const [prods, cats, custInvs, busInvs, customers, clients, businesses, regions] = await Promise.all([
                loadProducts.catch(() => []),
                getCategoryService(workspaceId).getAllCategories().catch(() => []),
                loadCustInvs.catch(() => []),
                loadBusInvs.catch(() => []),
                getPeopleService(workspaceId).getAllCustomers().catch(() => []),
                getPeopleService(workspaceId).getAllClients().catch(() => []),
                getPeopleService(workspaceId).getAllBusinesses().catch(() => []),
                getRegionService(workspaceId).getAllRegions().catch(() => [])
            ]);
            cachedProducts = prods || [];
            cachedCategories = cats || [];
            cachedCustInvoices = custInvs || [];
            cachedBusInvoices = busInvs || [];
            cachedCustomers = [...(customers || []), ...(clients || [])];
            cachedBusinesses = businesses || [];
            cachedRegions = regions || [];
            computeAndRender();
        } catch (err) {
            console.error('Dashboard load error:', err);
            showAlert.error('Failed to load dashboard data.');
        }
    };

    computeAndRender();
    await fetchLiveData(false);
};

export const renderOverview = renderDashboard;
export default renderDashboard;
