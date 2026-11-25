import { getProductService } from '../services/productService.js';
import { getCategoryService } from '../services/categoryService.js';
import { getInvoiceService } from '../services/invoiceService.js';
import { getPeopleService } from '../services/peopleService.js';
import { getRegionService, getWorkspaceGeoContext, findCountryMeta } from '../services/regionService.js';
import { calculateInvoiceTotal } from '../utils/invoiceCalculator.js';
import { formatCurrency } from '../utilities.js';
import { showAlert } from '../alert-handler.js';
import { getUserRestrictions } from '../auth-handler.js';
import { saveScrollPosition, restoreScrollPosition, getCurrentScrollY, resetScrollToTop } from '../utils/scrollMemory.js';
import { openInvoiceDetailsModal } from './invoiceDetailsModal.js';
import { CalculativeInsightsWorkspace } from './businessInsightsEngine.js';

// Helper for currency and number formatting
const formatCurr = (n) => formatCurrency(n);
const formatNum = (n) => Number(n || 0).toLocaleString();
const escapeHtml = (str) => {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

// Persistent Collapsible Section Card Helpers (remembered across refresh via localStorage)
const AH_COLLAPSE_PREFIX = 'pl_ah_collapse_';
const isSectionCollapsed = (key) => {
    try { return localStorage.getItem(AH_COLLAPSE_PREFIX + key) === '1'; } catch (e) { return false; }
};
const setSectionCollapsed = (key, collapsed) => {
    try { localStorage.setItem(AH_COLLAPSE_PREFIX + key, collapsed ? '1' : '0'); } catch (e) {}
};
const renderCollapsibleBlock = ({ key, eyebrow = '', title = '', rightMetaHtml = '', bodyHtml = '', noBodyPadding = false }) => {
    const collapsed = isSectionCollapsed(key);
    return `
        <div class="analytics-card-elevated ah-collapsible-card" data-section-key="${escapeHtml(key)}" style="width:100%; ${noBodyPadding ? 'padding:0; overflow:hidden;' : ''}">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; flex-wrap:wrap; ${noBodyPadding ? 'padding:1rem 1.25rem; border-bottom:' + (collapsed ? 'none' : '1px solid #e2e8f0') + ';' : (collapsed ? '' : 'margin-bottom:1rem;')}">
                <div>
                    ${eyebrow ? `<span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block;">${eyebrow}</span>` : ''}
                    <h4 style="margin:0.15rem 0 0 0; font-size:1.12rem; font-weight:800; color:var(--text-primary);">${title}</h4>
                </div>
                <div style="display:flex; align-items:center; gap:0.65rem; flex-wrap:wrap;">
                    ${rightMetaHtml}
                    <button type="button" class="ah-collapse-btn" data-collapse-target="${escapeHtml(key)}" aria-expanded="${collapsed ? 'false' : 'true'}" title="${collapsed ? 'Expand section' : 'Collapse section'}">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
                        <span>${collapsed ? 'Unfold' : 'Fold'}</span>
                    </button>
                </div>
            </div>
            <div class="ah-collapse-body" style="display:${collapsed ? 'none' : 'block'};">
                ${bodyHtml}
            </div>
        </div>
    `;
};
const bindCollapsibleSections = (root = document) => {
    root.querySelectorAll('.ah-collapse-btn[data-collapse-target]').forEach(btn => {
        if (btn.dataset.collapseBound === '1') return;
        btn.dataset.collapseBound = '1';
        btn.addEventListener('click', () => {
            const key = btn.getAttribute('data-collapse-target');
            const card = btn.closest('.ah-collapsible-card');
            const body = card?.querySelector('.ah-collapse-body');
            if (!card || !body) return;
            const willCollapse = body.style.display !== 'none';
            body.style.display = willCollapse ? 'none' : 'block';
            btn.setAttribute('aria-expanded', willCollapse ? 'false' : 'true');
            btn.title = willCollapse ? 'Expand section' : 'Collapse section';
            const lbl = btn.querySelector('span');
            if (lbl) lbl.textContent = willCollapse ? 'Unfold' : 'Fold';
            const header = btn.closest('div[style]')?.parentElement;
            if (header && card.style.padding === '0px') {
                header.style.borderBottom = willCollapse ? 'none' : '1px solid #e2e8f0';
            } else if (header) {
                header.style.marginBottom = willCollapse ? '0' : '1rem';
            }
            setSectionCollapsed(key, willCollapse);
        });
    });
};

// Animated Number Counter Helper
const animateCounters = (root = document) => {
    bindCollapsibleSections(root);
    const counters = root.querySelectorAll('.counter-value[data-target]');
    counters.forEach(counter => {
        const target = parseFloat(counter.getAttribute('data-target')) || 0;
        const prefix = counter.getAttribute('data-prefix') || '';
        const suffix = counter.getAttribute('data-suffix') || '';
        const isDecimal = counter.getAttribute('data-decimal') === 'true';
        const isCurr = counter.getAttribute('data-currency') === 'true';
        
        const duration = 1000; // 1s smooth animation
        const startTime = performance.now();

        const updateCount = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            // Ease-out cubic function: 1 - pow(1 - progress, 3)
            const ease = 1 - Math.pow(1 - progress, 3);
            const current = target * ease;

            let formatted = '';
            if (isCurr) {
                formatted = formatCurr(current);
            } else if (isDecimal) {
                formatted = current.toFixed(1);
            } else {
                formatted = Math.round(current).toLocaleString();
            }

            counter.textContent = `${prefix}${formatted}${suffix}`;

            if (progress < 1) {
                requestAnimationFrame(updateCount);
            } else {
                if (isCurr) {
                    counter.textContent = `${prefix}${formatCurr(target)}${suffix}`;
                } else if (isDecimal) {
                    counter.textContent = `${prefix}${target.toFixed(1)}${suffix}`;
                } else {
                    counter.textContent = `${prefix}${Math.round(target).toLocaleString()}${suffix}`;
                }
            }
        };

        requestAnimationFrame(updateCount);
    });
};

// High-Performance 4-Form Complex Chart Engine (Progressive, Critical Bar, Connector, Geometry/Geography) + μ/σ Math + Textures
const renderAnimatedLineChart = (dataPoints, options = {}) => {
    const height = options.height || 205;
    const padding = { top: 28, right: 26, bottom: 34, left: 48 };
    const strokeColor = options.strokeColor || '#2563eb';
    const uid = Math.random().toString(36).substring(2, 9);
    const chartWrapId = 'chart_wrap_' + uid;
    const showDropBars = options.dropBars !== false;
    const isCountChart = Boolean(options.isCount);
    const fmtVal = (v) => isCountChart ? formatNum(Math.round(v)) : formatCurr(v);

    if (!dataPoints || dataPoints.length === 0) {
        return `<div style="text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;">No data available for chart.</div>`;
    }

    const pts = dataPoints.map((d, i) => {
        const val = Number(d.value) || 0;
        const prev = i > 0 ? (Number(dataPoints[i - 1].value) || 0) : val;
        const delta = i > 0 ? (val - prev) : 0;
        const deltaPct = prev > 0 ? ((delta / prev) * 100) : 0;
        return {
            label: String(d.label || `#${i + 1}`),
            fullLabel: String(d.fullLabel || d.label || `#${i + 1}`),
            value: val,
            meta: d.meta ? String(d.meta) : '',
            isUp: delta >= 0,
            delta,
            deltaPct
        };
    });

    const values = pts.map(p => p.value);
    const n = values.length;
    const totalSum = values.reduce((a, b) => a + b, 0);
    const meanVal = n > 0 ? totalSum / n : 0;
    const variance = n > 0 ? values.reduce((a, v) => a + Math.pow(v - meanVal, 2), 0) / n : 0;
    const stdDev = Math.sqrt(variance);
    const cv = meanVal > 0 ? (stdDev / meanVal) : 0;
    const maxValue = Math.max(...values, 10);
    const minValue = Math.min(...values, 0);
    const spreadVal = Math.max(...values) - Math.min(...values);
    const firstVal = values[0] || 0;
    const lastVal = values[n - 1] || 0;
    const netDeltaPct = firstVal > 0 ? (((lastVal - firstVal) / firstVal) * 100) : 0;

    const buildSvgForMode = (modeName, svgWidth) => {
        const plotWidth = svgWidth - padding.left - padding.right;
        const plotHeight = height - padding.top - padding.bottom;
        const baselineY = padding.top + plotHeight;
        const meanY = padding.top + plotHeight - ((meanVal - 0) / (maxValue - 0)) * plotHeight;
        const gradId = `grad_${modeName}_${uid}`;
        const hatchId = `hatch_${modeName}_${uid}`;
        const hatchUpId = `hatch_up_${uid}`;
        const hatchDnId = `hatch_dn_${uid}`;
        const arrowId = `arrow_${uid}`;

        const coords = pts.map((p, i) => {
            const x = padding.left + (pts.length > 1 ? (i / (pts.length - 1)) * plotWidth : plotWidth / 2);
            const y = padding.top + plotHeight - ((p.value - 0) / (maxValue - 0)) * plotHeight;
            return { ...p, x, y, i };
        });

        const pathD = coords.reduce((acc, pt, i) =>
            i === 0 ? `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}` : `${acc} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`, '');
        const areaD = coords.length > 0
            ? `${pathD} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
            : '';

        const stepPathD = coords.reduce((acc, pt, i) => {
            if (i === 0) return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
            const prevPt = coords[i - 1];
            const midX = ((prevPt.x + pt.x) / 2).toFixed(1);
            return `${acc} L ${midX} ${prevPt.y.toFixed(1)} L ${midX} ${pt.y.toFixed(1)} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
        }, '');

        const barW = Math.max(12, Math.min(34, (plotWidth / Math.max(coords.length, 1)) * 0.56));

        let bodyMarkup = '';
        if (modeName === 'progressive') {
            bodyMarkup = `
                <path d="${areaD}" fill="url(#${gradId})"/>
                <path d="${areaD}" fill="url(#${hatchId})" opacity="0.45"/>
                <path d="${pathD}" fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="chart-svg-line"/>
                ${showDropBars ? coords.map(pt => `<line x1="${pt.x.toFixed(1)}" y1="${pt.y.toFixed(1)}" x2="${pt.x.toFixed(1)}" y2="${baselineY.toFixed(1)}" stroke="${strokeColor}" stroke-dasharray="3,3" stroke-width="1.3" opacity="0.48"/>`).join('') : ''}
            `;
        } else if (modeName === 'bar') {
            bodyMarkup = `
                ${coords.map(pt => {
                    const barColor = pt.isUp ? '#10b981' : '#ef4444';
                    const patFill = pt.isUp ? hatchUpId : hatchDnId;
                    const barH = Math.max(4, baselineY - pt.y);
                    const wickTop = Math.max(padding.top, pt.y - 9);
                    return `
                        <line x1="${pt.x.toFixed(1)}" y1="${wickTop.toFixed(1)}" x2="${pt.x.toFixed(1)}" y2="${baselineY.toFixed(1)}" stroke="${barColor}" stroke-width="1.6" opacity="0.8"/>
                        <rect class="chart-bar-rect" x="${(pt.x - barW / 2).toFixed(1)}" y="${pt.y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="3" fill="${barColor}" fill-opacity="0.82" stroke="${barColor}" stroke-width="1"/>
                        <rect x="${(pt.x - barW / 2).toFixed(1)}" y="${pt.y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="3" fill="url(#${patFill})" pointer-events="none"/>
                    `;
                }).join('')}
            `;
        } else if (modeName === 'connector') {
            bodyMarkup = `
                <path d="${stepPathD}" fill="none" stroke="${strokeColor}" stroke-width="2.3" stroke-linejoin="round" marker-mid="url(#${arrowId})"/>
                ${coords.map(pt => `
                    <rect x="${(pt.x - 4).toFixed(1)}" y="${pt.y.toFixed(1)}" width="8" height="${Math.max(2, baselineY - pt.y).toFixed(1)}" rx="2" fill="url(#${hatchId})" stroke="${strokeColor}" stroke-width="0.8" opacity="0.65"/>
                `).join('')}
            `;
        }

        const meanLineMarkup = `
            <g class="ah-chart-mean-layer">
                <line x1="${padding.left}" y1="${meanY.toFixed(1)}" x2="${svgWidth - padding.right}" y2="${meanY.toFixed(1)}" stroke="#475569" stroke-dasharray="5,4" stroke-width="1.3" opacity="0.8"/>
                <rect x="${(svgWidth - padding.right - 56).toFixed(1)}" y="${Math.max(4, meanY - 10).toFixed(1)}" width="54" height="16" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
                <text x="${(svgWidth - padding.right - 29).toFixed(1)}" y="${Math.max(15, meanY + 1).toFixed(1)}" font-size="9.5" font-weight="800" fill="#09090b" text-anchor="middle">&mu; ${escapeHtml(fmtVal(meanVal))}</text>
            </g>
        `;

        const hoverNodes = coords.map(pt => {
            const nodeColor = modeName === 'bar' ? (pt.isUp ? '#10b981' : '#ef4444') : strokeColor;
            const deltaText = pt.i > 0 ? `${pt.delta >= 0 ? '+' : ''}${pt.deltaPct.toFixed(1)}%` : 'Base';
            const metaLine = [pt.meta, deltaText].filter(Boolean).join(' • ');
            return `
                <g class="chart-node-target" data-label="${escapeHtml(pt.fullLabel)}" data-value="${escapeHtml(fmtVal(pt.value))}" data-meta="${escapeHtml(metaLine)}" style="cursor:pointer;">
                    <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.5" fill="#ffffff" stroke="${nodeColor}" stroke-width="2.6" class="chart-point-circle" style="transition:all 0.16s ease;"/>
                    ${pt.i > 0 ? `<text class="ah-chart-delta-lbl" x="${pt.x.toFixed(1)}" y="${Math.max(12, pt.y - 10).toFixed(1)}" font-size="9" font-weight="800" fill="${pt.isUp ? '#059669' : '#dc2626'}" text-anchor="middle">${deltaText}</text>` : ''}
                    <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="15" fill="transparent"/>
                </g>
                <text x="${pt.x.toFixed(1)}" y="${height - 10}" font-size="11" font-weight="600" fill="var(--text-muted)" text-anchor="middle">${escapeHtml(pt.label)}</text>
            `;
        }).join('');

        return `
            <svg viewBox="0 0 ${svgWidth} ${height}" style="width:100%; min-width:${svgWidth}px; height:${height}px; overflow:visible; display:block;">
                <defs>
                    <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.28"/>
                        <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.02"/>
                    </linearGradient>
                    <pattern id="${hatchId}" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                        <line x1="0" y1="0" x2="0" y2="6" stroke="${strokeColor}" stroke-width="1.4" stroke-opacity="0.22"/>
                    </pattern>
                    <pattern id="${hatchUpId}" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                        <line x1="0" y1="0" x2="0" y2="6" stroke="#ffffff" stroke-width="1.5" stroke-opacity="0.32"/>
                    </pattern>
                    <pattern id="${hatchDnId}" width="6" height="6" patternTransform="rotate(-45 0 0)" patternUnits="userSpaceOnUse">
                        <line x1="0" y1="0" x2="0" y2="6" stroke="#ffffff" stroke-width="1.5" stroke-opacity="0.32"/>
                    </pattern>
                    <marker id="${arrowId}" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                        <path d="M 0 1 L 10 5 L 0 9 z" fill="${strokeColor}"/>
                    </marker>
                </defs>
                <line x1="${padding.left}" y1="${padding.top}" x2="${svgWidth - padding.right}" y2="${padding.top}" stroke="var(--border-color)" stroke-dasharray="3,3" opacity="0.6"/>
                <line x1="${padding.left}" y1="${(padding.top + plotHeight / 2).toFixed(1)}" x2="${svgWidth - padding.right}" y2="${(padding.top + plotHeight / 2).toFixed(1)}" stroke="var(--border-color)" stroke-dasharray="3,3" opacity="0.6"/>
                <line x1="${padding.left}" y1="${baselineY}" x2="${svgWidth - padding.right}" y2="${baselineY}" stroke="var(--border-color)" opacity="0.85"/>
                <text x="4" y="${padding.top + 4}" font-size="10" font-weight="600" fill="var(--text-muted)">${escapeHtml(fmtVal(maxValue))}</text>
                <text x="4" y="${baselineY}" font-size="10" font-weight="600" fill="var(--text-muted)">0</text>
                ${bodyMarkup}
                ${meanLineMarkup}
                ${hoverNodes}
            </svg>
        `;
    };

    // Build Geometry / Geography Stage (Proportional Treemap Tiles + Radial Geometry Polygon)
    const buildGeoStage = () => {
        const geoPts = pts.slice(0, 10);
        const rSize = 186;
        const cx = rSize / 2;
        const cy = rSize / 2;
        const rMax = 66;
        const geoCount = Math.max(3, geoPts.length);
        const polyPts = geoPts.map((p, idx) => {
            const ang = (Math.PI * 2 * idx) / geoCount - Math.PI / 2;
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
        const polyStr = polyPts.map(pt => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');

        return `
            <div class="chart-geo-stage">
                <div class="chart-geo-blocks">
                    ${geoPts.map(p => {
                        const share = totalSum > 0 ? ((p.value / totalSum) * 100) : 0;
                        const flexGrow = Math.max(18, Math.round(share));
                        return `
                            <div class="chart-geo-tile chart-node-target" data-label="${escapeHtml(p.fullLabel)}" data-value="${escapeHtml(fmtVal(p.value))}" data-meta="${share.toFixed(1)}% share${p.meta ? ' • ' + escapeHtml(p.meta) : ''}" style="flex: ${flexGrow} 1 115px;">
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:4px;">
                                    <span style="font-size:0.72rem; font-weight:800; color:#09090b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(p.label)}</span>
                                    <span style="font-size:0.66rem; font-weight:800; color:${p.isUp ? '#059669' : '#dc2626'};">${share.toFixed(1)}%</span>
                                </div>
                                <div style="font-size:0.86rem; font-weight:800; color:#09090b; margin-bottom:5px;">${escapeHtml(fmtVal(p.value))}</div>
                                <div style="width:100%; height:4px; background:#f1f5f9; border-radius:999px; overflow:hidden;">
                                    <div style="width:${Math.max(8, Math.round((p.value / maxValue) * 100))}%; height:100%; background:${strokeColor};"></div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
                <div class="chart-geo-radar">
                    <div style="font-size:10px; font-weight:800; text-transform:uppercase; color:#64748b; margin-bottom:4px;">Geometry Vector (&sigma;/${'&mu;'} ${cv.toFixed(2)})</div>
                    <svg width="${rSize}" height="${rSize}" viewBox="0 0 ${rSize} ${rSize}">
                        <defs>
                            <pattern id="geo_hatch_${uid}" width="5" height="5" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                                <line x1="0" y1="0" x2="0" y2="5" stroke="${strokeColor}" stroke-width="1.2" stroke-opacity="0.25"/>
                            </pattern>
                        </defs>
                        ${[0.33, 0.66, 1].map(f => `<circle cx="${cx}" cy="${cy}" r="${(rMax * f).toFixed(1)}" fill="none" stroke="#cbd5e1" stroke-dasharray="2,2"/>`).join('')}
                        ${polyPts.map(pt => `<line x1="${cx}" y1="${cy}" x2="${pt.ax.toFixed(1)}" y2="${pt.ay.toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`).join('')}
                        <polygon points="${polyStr}" fill="url(#geo_hatch_${uid})" stroke="${strokeColor}" stroke-width="2" stroke-linejoin="round"/>
                        ${polyPts.map(pt => `
                            <polygon points="${pt.x.toFixed(1)},${(pt.y - 4).toFixed(1)} ${(pt.x + 4).toFixed(1)},${pt.y.toFixed(1)} ${pt.x.toFixed(1)},${(pt.y + 4).toFixed(1)} ${(pt.x - 4).toFixed(1)},${pt.y.toFixed(1)}" fill="#ffffff" stroke="${strokeColor}" stroke-width="2"/>
                            <text x="${pt.lx.toFixed(1)}" y="${pt.ly.toFixed(1)}" font-size="8.5" font-weight="700" fill="#475569" text-anchor="middle">${escapeHtml(pt.p.label.slice(0, 6))}</text>
                        `).join('')}
                    </svg>
                </div>
            </div>
        `;
    };

    const autoWidth = pts.length > 8 ? Math.max(640, pts.length * 68) : 640;
    const scrollWidth = Math.max(760, pts.length * 76);

    return `
        <div id="${chartWrapId}" class="ah-chart-engine" data-auto-scroll="${pts.length > 8 ? '1' : '0'}" style="position:relative; width:100%;">
            <!-- Toolbar: 4 Chart Forms + μ/Δ% Calculational Toggles + Responsive Scroll Controls -->
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                <div class="chart-mode-tabs">
                    ${[
                        { id: 'progressive', lbl: 'Progressive' },
                        { id: 'bar', lbl: 'Critical Bar' },
                        { id: 'connector', lbl: 'Connector' },
                        { id: 'geometry', lbl: 'Geometry' }
                    ].map((m, i) => `
                        <button type="button" class="chart-mode-btn ah-chart-mode-btn ${i === 0 ? 'active' : ''}" data-mode="${m.id}">${m.lbl}</button>
                    `).join('')}
                </div>
                <div class="chart-calc-toggles">
                    <button type="button" class="chart-calc-btn ah-chart-mean-toggle active" title="Toggle μ Mean Line">&mu; Mean</button>
                    <button type="button" class="chart-calc-btn ah-chart-delta-toggle active" title="Toggle Δ% Labels">&Delta;%</button>
                    <button type="button" class="chart-calc-btn ah-chart-scroll-btn active" data-scroll="auto">Auto</button>
                    <button type="button" class="chart-calc-btn ah-chart-scroll-btn" data-scroll="scroll">Scroll</button>
                    <button type="button" class="chart-calc-btn ah-chart-scroll-btn" data-scroll="fit" title="Fit width">&gt;|&lt;</button>
                </div>
            </div>

            <!-- Floating Smart Tooltip (clamped so never clipped) -->
            <div class="chart-tooltip-bubble" style="display:none; position:absolute; pointer-events:none; z-index:40; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; padding:6px 10px; box-shadow:0 8px 20px rgba(15,23,42,0.12); min-width:120px;">
                <div class="tip-val" style="font-size:0.9rem; font-weight:800; color:#09090b; line-height:1.2;">0</div>
                <div class="tip-lbl" style="font-size:0.73rem; color:#475569; font-weight:700; margin-top:2px;">—</div>
                <div class="tip-meta" style="font-size:0.69rem; color:#64748b; font-weight:600; margin-top:2px;"></div>
            </div>

            <!-- Scrollable Chart Viewport -->
            <div class="chart-scroll-viewport ah-chart-viewport ${pts.length > 8 ? 'is-scrollable' : ''}" style="overflow-x:${pts.length > 8 ? 'auto' : 'hidden'};">
                <div class="ah-chart-canvas" data-fit-w="640" data-auto-w="${autoWidth}" data-scroll-w="${scrollWidth}" style="width:${pts.length > 8 ? autoWidth + 'px' : '100%'};">
                    <div class="ah-chart-layer" data-mode="progressive" style="display:block;">${buildSvgForMode('progressive', autoWidth)}</div>
                    <div class="ah-chart-layer" data-mode="bar" style="display:none;">${buildSvgForMode('bar', autoWidth)}</div>
                    <div class="ah-chart-layer" data-mode="connector" style="display:none;">${buildSvgForMode('connector', autoWidth)}</div>
                    <div class="ah-chart-layer" data-mode="geometry" style="display:none;">${buildGeoStage()}</div>
                </div>
            </div>

            <!-- Calculational Stats Strip (μ, σ, CV, Spread, Net Δ) -->
            <div class="chart-stats-strip">
                <div class="chart-stat-pill"><span>&mu; Mean</span><strong>${escapeHtml(fmtVal(meanVal))}</strong></div>
                <div class="chart-stat-pill"><span>&sigma; StdDev</span><strong>${escapeHtml(fmtVal(stdDev))}</strong></div>
                <div class="chart-stat-pill"><span>CV (&sigma;/&mu;)</span><strong>${cv.toFixed(2)}</strong></div>
                <div class="chart-stat-pill"><span>Spread</span><strong>${escapeHtml(fmtVal(spreadVal))}</strong></div>
                <div class="chart-stat-pill"><span>Net &Delta;</span><strong style="color:${netDeltaPct >= 0 ? '#059669' : '#dc2626'};">${netDeltaPct >= 0 ? '+' : ''}${netDeltaPct.toFixed(1)}%</strong></div>
                <div class="chart-stat-pill"><span>&Sigma; Total</span><strong>${escapeHtml(fmtVal(totalSum))}</strong></div>
            </div>
        </div>
    `;
};

// High-Performance Animated Circle / Donut Chart Generator with Tactile Texture (Image 2)
const renderAnimatedCircleChart = (segments, options = {}) => {
    // segments = [{ label: 'Paid', value: 80, color: '#10b981' }, ...]
    const size = options.size || 165;
    const strokeWidth = options.strokeWidth || 18;
    const centerTitle = options.centerTitle || '';
    const centerSubtitle = options.centerSubtitle || '';
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const patternId = 'ring_hatch_' + Math.random().toString(36).substring(2, 9);

    const total = segments.reduce((sum, s) => sum + (Number(s.value) || 0), 0);
    let cumulativePercent = 0;

    return `
        <div style="display:flex; align-items:center; justify-content:center; gap:1.75rem; flex-wrap:wrap;">
            <div style="position:relative; width:${size}px; height:${size}px; flex-shrink:0;">
                <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
                    <defs>
                        <!-- Tactile Diagonal Micro-Texture Pattern (Image 2) -->
                        <pattern id="${patternId}" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                            <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(255,255,255,0.42)" stroke-width="2.2" />
                        </pattern>
                    </defs>
                    <!-- Background Soft Ring -->
                    <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="rgba(226, 232, 240, 0.7)" stroke-width="${strokeWidth}" />
                    
                    ${segments.map(s => {
                        const val = Number(s.value) || 0;
                        if (val <= 0 || total <= 0) return '';
                        const percent = val / total;
                        const dashOffset = circumference * (1 - percent);
                        const rotation = (cumulativePercent * 360) - 90;
                        cumulativePercent += percent;

                        return `
                            <!-- Base Colored Segment -->
                            <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="${s.color}" stroke-width="${strokeWidth}"
                                stroke-dasharray="${circumference}"
                                stroke-dashoffset="${dashOffset}"
                                transform="rotate(${rotation} ${size / 2} ${size / 2})"
                                stroke-linecap="round"
                                class="chart-circle-ring"
                                style="--target-dashoffset: ${dashOffset};">
                                <title>${s.label}: ${val} (${(percent * 100).toFixed(1)}%)</title>
                            </circle>
                            <!-- Tactile Glass Texture Overlay (Image 2) -->
                            <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="url(#${patternId})" stroke-width="${strokeWidth}"
                                stroke-dasharray="${circumference}"
                                stroke-dashoffset="${dashOffset}"
                                transform="rotate(${rotation} ${size / 2} ${size / 2})"
                                stroke-linecap="round"
                                opacity="0.75"
                                pointer-events="none"
                                class="chart-circle-ring"
                                style="--target-dashoffset: ${dashOffset};">
                            </circle>
                        `;
                    }).join('')}
                </svg>
                <!-- Center Typography -->
                <div style="position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; pointer-events:none;">
                    <span style="font-size:1.55rem; font-weight:800; color:var(--text-primary); line-height:1.1;">${centerTitle}</span>
                    ${centerSubtitle ? `<span style="font-size:0.75rem; color:var(--text-muted); font-weight:700; text-transform:capitalize; margin-top:2px;">${centerSubtitle}</span>` : ''}
                </div>
            </div>

            <!-- Legend Pills with Colored Dots -->
            <div style="display:flex; flex-direction:column; gap:0.65rem; min-width:130px;">
                ${segments.map(s => {
                    const val = Number(s.value) || 0;
                    const pct = total > 0 ? ((val / total) * 100).toFixed(0) : '0';
                    return `
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:1rem; font-size:0.85rem;">
                            <div style="display:flex; align-items:center; gap:0.5rem;">
                                <span style="width:10px; height:10px; border-radius:50%; background:${s.color}; display:inline-block; flex-shrink:0;"></span>
                                <span style="font-weight:600; color:var(--text-secondary);">${s.label}</span>
                            </div>
                            <strong style="color:var(--text-primary);">${pct}%</strong>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    `;
};

// Interactive Chart Tooltips + 4-Mode Switcher + Responsive Scroll Helper
const attachChartTooltips = (root = document) => {
    root.querySelectorAll('.ah-chart-engine').forEach(wrap => {
        if (wrap.dataset.engineBound === '1') return;
        wrap.dataset.engineBound = '1';

        wrap.querySelectorAll('.ah-chart-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetMode = btn.getAttribute('data-mode');
                wrap.querySelectorAll('.ah-chart-mode-btn').forEach(b => {
                    b.classList.toggle('active', b === btn);
                });
                wrap.querySelectorAll('.ah-chart-layer').forEach(layer => {
                    layer.style.display = layer.getAttribute('data-mode') === targetMode ? 'block' : 'none';
                });
            });
        });

        wrap.querySelectorAll('.ah-chart-mean-toggle').forEach(btn => {
            btn.addEventListener('click', () => {
                const show = !btn.classList.contains('active');
                btn.classList.toggle('active', show);
                wrap.querySelectorAll('.ah-chart-mean-layer').forEach(el => {
                    el.style.display = show ? 'block' : 'none';
                });
            });
        });

        wrap.querySelectorAll('.ah-chart-delta-toggle').forEach(btn => {
            btn.addEventListener('click', () => {
                const show = !btn.classList.contains('active');
                btn.classList.toggle('active', show);
                wrap.querySelectorAll('.ah-chart-delta-lbl').forEach(el => {
                    el.style.display = show ? 'block' : 'none';
                });
            });
        });

        wrap.querySelectorAll('.ah-chart-scroll-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const mode = btn.getAttribute('data-scroll');
                const viewport = wrap.querySelector('.ah-chart-viewport');
                const canvas = wrap.querySelector('.ah-chart-canvas');
                if (!viewport || !canvas) return;
                wrap.querySelectorAll('.ah-chart-scroll-btn').forEach(b => {
                    b.classList.toggle('active', b === btn);
                });
                if (mode === 'fit') {
                    viewport.style.overflowX = 'hidden';
                    viewport.classList.remove('is-scrollable');
                    canvas.style.width = '100%';
                } else if (mode === 'scroll') {
                    viewport.style.overflowX = 'auto';
                    viewport.classList.add('is-scrollable');
                    canvas.style.width = (canvas.getAttribute('data-scroll-w') || '760') + 'px';
                } else {
                    const isAutoScroll = wrap.getAttribute('data-auto-scroll') === '1';
                    viewport.style.overflowX = isAutoScroll ? 'auto' : 'hidden';
                    viewport.classList.toggle('is-scrollable', isAutoScroll);
                    canvas.style.width = isAutoScroll ? ((canvas.getAttribute('data-auto-w') || '640') + 'px') : '100%';
                }
            });
        });
    });

    root.querySelectorAll('.chart-node-target').forEach(node => {
        if (node.dataset.tipBound === '1') return;
        node.dataset.tipBound = '1';
        node.addEventListener('mouseenter', () => {
            const wrap = node.closest('[id^="chart_wrap_"]');
            if (!wrap) return;
            const bubble = wrap.querySelector('.chart-tooltip-bubble');
            if (!bubble) return;
            const val = node.getAttribute('data-value') || '';
            const lbl = node.getAttribute('data-label') || '';
            const meta = node.getAttribute('data-meta') || '';
            const rect = node.getBoundingClientRect();
            const wrapRect = wrap.getBoundingClientRect();

            const tipVal = bubble.querySelector('.tip-val');
            const tipLbl = bubble.querySelector('.tip-lbl');
            const tipMeta = bubble.querySelector('.tip-meta');
            if (tipVal) tipVal.textContent = val;
            if (tipLbl) tipLbl.textContent = lbl;
            if (tipMeta) {
                tipMeta.textContent = meta;
                tipMeta.style.display = meta ? 'block' : 'none';
            }

            bubble.style.display = 'block';
            const bW = bubble.offsetWidth || 120;
            const bH = bubble.offsetHeight || 48;
            let left = (rect.left - wrapRect.left) + (rect.width / 2) - (bW / 2);
            left = Math.max(8, Math.min(left, wrapRect.width - bW - 8));
            let top = (rect.top - wrapRect.top) - bH - 8;
            if (top < 6) top = (rect.bottom - wrapRect.top) + 8;

            bubble.style.left = `${left}px`;
            bubble.style.top = `${top}px`;
            bubble.classList.add('visible');

            const circle = node.querySelector('.chart-point-circle');
            if (circle && circle.tagName === 'circle') circle.setAttribute('r', '6.5');
        });

        node.addEventListener('mouseleave', () => {
            const wrap = node.closest('[id^="chart_wrap_"]');
            if (!wrap) return;
            const bubble = wrap.querySelector('.chart-tooltip-bubble');
            if (bubble) {
                bubble.classList.remove('visible');
                bubble.style.display = 'none';
            }
            const circle = node.querySelector('.chart-point-circle');
            if (circle && circle.tagName === 'circle') circle.setAttribute('r', '4.5');
        });
    });
};

// High-Performance Multi-Series Layered Area Chart Generator (Stacked/Layered Area)
const renderLayeredAreaChart = (categories, seriesList, options = {}) => {
    // categories = ['Jan', 'Feb', 'Mar', 'Apr', 'May']
    // seriesList = [{ label: 'Paid', color: '#3b82f6', values: [10, 30, 45, 60] }, ...]
    const width = options.width || 560;
    const height = options.height || 210;
    const padding = { top: 25, right: 25, bottom: 35, left: 45 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;

    if (!categories || categories.length === 0 || !seriesList || seriesList.length === 0) {
        return `<div style="text-align:center; padding:2rem; color:var(--text-muted); font-size:0.85rem;">No multi-series data available.</div>`;
    }

    // Determine max value across all series
    let maxVal = 10;
    seriesList.forEach(s => {
        s.values.forEach(v => {
            if (v > maxVal) maxVal = v;
        });
    });

    const getX = (idx) => padding.left + (categories.length > 1 ? (idx / (categories.length - 1)) * plotWidth : plotWidth / 2);
    const getY = (val) => padding.top + plotHeight - ((val / maxVal) * plotHeight);

    return `
        <div style="position:relative; width:100%; overflow-x:auto;">
            <!-- Legend Bar -->
            <div style="display:flex; justify-content:center; gap:1.25rem; margin-bottom:0.75rem; font-size:0.8rem;">
                ${seriesList.map(s => `
                    <div style="display:flex; align-items:center; gap:0.4rem;">
                        <span style="width:10px; height:10px; border-radius:50%; background:${s.color};"></span>
                        <span style="font-weight:600; color:var(--text-secondary);">${s.label}</span>
                    </div>
                `).join('')}
            </div>
            <svg viewBox="0 0 ${width} ${height}" style="width:100%; max-height:${height}px; overflow:visible; display:block;">
                <defs>
                    ${seriesList.map((s, sIdx) => `
                        <linearGradient id="layer_grad_${sIdx}" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stop-color="${s.color}" stop-opacity="0.38"/>
                            <stop offset="100%" stop-color="${s.color}" stop-opacity="0.04"/>
                        </linearGradient>
                    `).join('')}
                </defs>
                <!-- Horizontal Guide Lines -->
                <line x1="${padding.left}" y1="${padding.top}" x2="${width - padding.right}" y2="${padding.top}" stroke="var(--border-color)" stroke-dasharray="3,3" opacity="0.6"/>
                <line x1="${padding.left}" y1="${padding.top + plotHeight / 2}" x2="${width - padding.right}" y2="${padding.top + plotHeight / 2}" stroke="var(--border-color)" stroke-dasharray="3,3" opacity="0.6"/>
                <line x1="${padding.left}" y1="${padding.top + plotHeight}" x2="${width - padding.right}" y2="${padding.top + plotHeight}" stroke="var(--border-color)" opacity="0.8"/>

                <!-- Y Axis labels -->
                <text x="${padding.left - 8}" y="${padding.top + 4}" font-size="10" font-weight="600" fill="var(--text-muted)" text-anchor="end">${formatNum(maxVal)}</text>
                <text x="${padding.left - 8}" y="${padding.top + plotHeight / 2 + 3}" font-size="10" font-weight="600" fill="var(--text-muted)" text-anchor="end">${formatNum(Math.round(maxVal / 2))}</text>
                <text x="${padding.left - 8}" y="${padding.top + plotHeight + 3}" font-size="10" font-weight="600" fill="var(--text-muted)" text-anchor="end">0</text>

                <!-- Layer Areas and Paths -->
                ${seriesList.slice().reverse().map((s, revIdx) => {
                    const originalIdx = seriesList.length - 1 - revIdx;
                    const pts = s.values.map((v, i) => ({ x: getX(i), y: getY(v) }));
                    const pathD = pts.reduce((acc, pt, i) => i === 0 ? `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}` : `${acc} L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`, '');
                    const areaD = pts.length > 0
                        ? `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padding.top + plotHeight).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padding.top + plotHeight).toFixed(1)} Z`
                        : '';
                    return `
                        <path d="${areaD}" fill="url(#layer_grad_${originalIdx})"/>
                        <path d="${pathD}" fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="chart-svg-line"/>
                        ${pts.map((pt, i) => `
                            <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="#ffffff" stroke="${s.color}" stroke-width="2.5">
                                <title>${s.label} (${categories[i]}): ${formatNum(s.values[i])}</title>
                            </circle>
                        `).join('')}
                    `;
                }).join('')}

                <!-- X Axis Category Labels -->
                ${categories.map((cat, i) => `
                    <text x="${getX(i).toFixed(1)}" y="${height - 10}" font-size="11" font-weight="600" fill="var(--text-muted)" text-anchor="middle">${cat}</text>
                `).join('')}
            </svg>
        </div>
    `;
};

// High-Performance Spider / Radar Multi-Axis Chart Generator
const renderRadarChart = (axes, seriesList, options = {}) => {
    // axes = ['Features', 'Support', 'Performance', 'Usability', 'Value']
    // seriesList = [{ label: 'Performance', color: '#f59e0b', values: [8, 9, 7, 8, 9] }, ...]
    const size = options.size || 260;
    const center = size / 2;
    const radius = (size / 2) - 45;
    const levels = 4;
    const numAxes = axes.length;
    const angleStep = (2 * Math.PI) / numAxes;

    if (!axes || axes.length < 3 || !seriesList || seriesList.length === 0) {
        return `<div style="text-align:center; padding:1.5rem; color:var(--text-muted); font-size:0.85rem;">Radar chart needs at least 3 axes.</div>`;
    }

    const getAxisCoord = (axisIdx, factor = 1) => {
        const angle = (axisIdx * angleStep) - (Math.PI / 2);
        return {
            x: center + radius * factor * Math.cos(angle),
            y: center + radius * factor * Math.sin(angle)
        };
    };

    return `
        <div style="display:flex; flex-direction:column; align-items:center;">
            <!-- Radar Legend -->
            <div style="display:flex; justify-content:center; gap:1.25rem; margin-bottom:0.5rem; font-size:0.8rem;">
                ${seriesList.map(s => `
                    <div style="display:flex; align-items:center; gap:0.4rem;">
                        <span style="width:10px; height:10px; border-radius:50%; background:${s.color};"></span>
                        <span style="font-weight:600; color:var(--text-secondary);">${s.label}</span>
                    </div>
                `).join('')}
            </div>
            <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="overflow:visible;">
                <!-- Web Concentric Polygons -->
                ${Array(levels).fill(0).map((_, lvlIdx) => {
                    const factor = (lvlIdx + 1) / levels;
                    const pts = Array(numAxes).fill(0).map((_, aIdx) => {
                        const pt = getAxisCoord(aIdx, factor);
                        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                    }).join(' ');
                    return `
                        <polygon points="${pts}" fill="none" stroke="var(--border-color)" stroke-dasharray="2,2" opacity="0.75"/>
                        <text x="${center}" y="${(center - radius * factor + 4).toFixed(1)}" font-size="8" fill="var(--text-muted)" text-anchor="middle">${Math.round(factor * 100)}%</text>
                    `;
                }).join('')}

                <!-- Radial Axis Spoke Lines & Labels -->
                ${axes.map((ax, aIdx) => {
                    const spokeEnd = getAxisCoord(aIdx, 1);
                    const labelPos = getAxisCoord(aIdx, 1.25);
                    return `
                        <line x1="${center}" y1="${center}" x2="${spokeEnd.x.toFixed(1)}" y2="${spokeEnd.y.toFixed(1)}" stroke="var(--border-color)" opacity="0.8"/>
                        <text x="${labelPos.x.toFixed(1)}" y="${labelPos.y.toFixed(1) + 4}" font-size="10" font-weight="700" fill="var(--text-secondary)" text-anchor="middle">${ax}</text>
                    `;
                }).join('')}

                <!-- Series Polygons & Area Fills -->
                ${seriesList.map(s => {
                    const pts = s.values.map((val, aIdx) => {
                        const normalized = Math.min(Math.max(val / 100, 0.05), 1);
                        const pt = getAxisCoord(aIdx, normalized);
                        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                    }).join(' ');

                    return `
                        <polygon points="${pts}" fill="${s.color}" fill-opacity="0.22" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round"/>
                        ${s.values.map((val, aIdx) => {
                            const normalized = Math.min(Math.max(val / 100, 0.05), 1);
                            const pt = getAxisCoord(aIdx, normalized);
                            return `
                                <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.5" fill="#ffffff" stroke="${s.color}" stroke-width="2">
                                    <title>${axes[aIdx]}: ${val}%</title>
                                </circle>
                            `;
                        }).join('')}
                    `;
                }).join('')}
            </svg>
        </div>
    `;
};

const getInvoiceTime = (inv) => {
    if (!inv) return 0;
    if (typeof inv.timestamp === 'number') return inv.timestamp;
    if (inv.timestamp && typeof inv.timestamp.toDate === 'function') return inv.timestamp.toDate().getTime();
    if (inv.timestamp && typeof inv.timestamp.seconds === 'number') return inv.timestamp.seconds * 1000;
    if (typeof inv.timestamp === 'string') {
        const p = new Date(inv.timestamp).getTime();
        if (!isNaN(p)) return p;
    }
    if (inv.createdAt) {
        if (typeof inv.createdAt === 'number') return inv.createdAt;
        if (typeof inv.createdAt.toDate === 'function') return inv.createdAt.toDate().getTime();
        const p = new Date(inv.createdAt).getTime();
        if (!isNaN(p)) return p;
    }
    return 0;
};

// Compute net profit and margin for an invoice
const getInvoiceProfit = (inv) => {
    if (inv.totalProfit !== undefined && inv.totalProfit !== null && !isNaN(inv.totalProfit)) {
        const profit = Number(inv.totalProfit) || 0;
        const total = Number(inv.totalPrice) || 0;
        const margin = total > 0 ? (profit / total) * 100 : 0;
        return { profit, margin, total };
    }
    if (inv.items && Array.isArray(inv.items)) {
        const calc = calculateInvoiceTotal(
            inv.items,
            inv.discountPercent || 0,
            inv.additionalCut || 0,
            inv.taxPercent || 0,
            inv.shippingCost || 0
        );
        const profit = calc.totalProfit || 0;
        const total = calc.grandTotal || Number(inv.totalPrice) || 0;
        const margin = total > 0 ? (profit / total) * 100 : 0;
        return { profit, margin, total };
    }
    return { profit: 0, margin: 0, total: Number(inv.totalPrice) || 0 };
};

export const renderAnalyticsHub = async (container, workspaceId, activeFeature = null) => {
    const productService = getProductService(workspaceId);
    const categoryService = getCategoryService(workspaceId);
    const invoiceService = getInvoiceService(workspaceId);
    const peopleService = getPeopleService(workspaceId);
    const userRestrictions = getUserRestrictions();

    // Initial Skeleton Loading State
    container.innerHTML = `
        <div class="module-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 1.5rem; flex-wrap:wrap; gap:1rem;">
            <div>
                <h2 style="margin:0 0 0.35rem 0;">Data Check & Analytics</h2>
                <p style="color:var(--text-secondary); margin:0;">In-depth business intelligence, time-based trends, product performance, and ranking reports.</p>
            </div>
        </div>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1.25rem;">
            ${Array(6).fill(0).map(() => `
                <div class="card" style="padding: 1.5rem; border-radius: var(--radius-card); height: 130px;">
                    <div class="skeleton-shimmer" style="width: 32px; height: 32px; border-radius: 8px; margin-bottom: 12px;"></div>
                    <div class="skeleton-shimmer" style="width: 140px; height: 20px; margin-bottom: 6px;"></div>
                    <div class="skeleton-shimmer" style="width: 90px; height: 14px;"></div>
                </div>
            `).join('')}
        </div>
    `;

    try {
        const regionService = getRegionService(workspaceId);
        // Fetch all datasets in parallel
        const [products, categories, custInvoices, busInvoices, businesses, customers, clients, allRegions] = await Promise.all([
            productService.getAllActiveProducts().catch(() => []),
            categoryService.getAllCategories().catch(() => []),
            invoiceService.getAllInvoices(false).catch(() => []),
            invoiceService.getAllInvoices(true).catch(() => []),
            peopleService.getAllBusinesses().catch(() => []),
            peopleService.getAllCustomers().catch(() => []),
            peopleService.getAllClients().catch(() => []),
            regionService.getAllRegions().catch(() => [])
        ]);

        const allInvoices = [...custInvoices, ...busInvoices];
        const allCustomers = [...(customers || []), ...(clients || [])];

        // State for active feature subview
        let currentFeature = activeFeature;
        if (currentFeature) {
            const upper = String(currentFeature).toUpperCase().replace(/-/g, '_');
            if (upper === 'DAILY' || upper === 'DAILY_REPORT' || upper === 'DAILY_DATA') currentFeature = 'DAILY_DATA';
            else if (upper === 'MONTHLY' || upper === 'MONTHLY_REPORT' || upper === 'MONTHLY_DATA') currentFeature = 'MONTHLY_DATA';
            else if (upper === 'WEEKLY' || upper === 'WEEKLY_REPORT' || upper === 'WEEKLY_DATA') currentFeature = 'WEEKLY_DATA';
            else if (upper === 'YEARLY' || upper === 'YEARLY_REPORT' || upper === 'YEARLY_DATA') currentFeature = 'YEARLY_DATA';
            else if (upper === 'BUSINESS_INSIGHTS' || upper === 'BUSINESS_INSIGHT' || upper === 'INSIGHTS' || upper === 'BUSINESSINSIGHTS') currentFeature = 'BUSINESS_INSIGHTS';
            else currentFeature = upper;
        }

        // Available months & years extraction based on first invoice creation month
        let earliestInvoiceTime = null;
        let latestInvoiceTime = null;

        allInvoices.forEach(inv => {
            const t = getInvoiceTime(inv);
            if (!t) return;
            if (!earliestInvoiceTime || t < earliestInvoiceTime) earliestInvoiceTime = t;
            if (!latestInvoiceTime || t > latestInvoiceTime) latestInvoiceTime = t;
        });

        const curCalDate = new Date();
        const curYear = curCalDate.getFullYear();
        const curMonth = curCalDate.getMonth(); // 0 to 11

        // Start from first invoice creation month, or current month if no invoices
        let startYear = curYear;
        let startMonth = curMonth;
        if (earliestInvoiceTime) {
            const dEarliest = new Date(earliestInvoiceTime);
            startYear = dEarliest.getFullYear();
            startMonth = dEarliest.getMonth();
        }

        // End at max of current calendar date or latest invoice date
        let endYear = curYear;
        let endMonth = curMonth;
        if (latestInvoiceTime) {
            const dLatest = new Date(latestInvoiceTime);
            if (dLatest.getFullYear() > endYear || (dLatest.getFullYear() === endYear && dLatest.getMonth() > endMonth)) {
                endYear = dLatest.getFullYear();
                endMonth = dLatest.getMonth();
            }
        }

        const availableMonths = [];
        const yearsMap = new Map(); // year (number) -> array of month objects

        let yIter = startYear;
        let mIter = startMonth;
        while (yIter < endYear || (yIter === endYear && mIter <= endMonth)) {
            const d = new Date(yIter, mIter, 1);
            const mKey = `${yIter}-${String(mIter + 1).padStart(2, '0')}`;
            const monthName = d.toLocaleDateString(undefined, { month: 'long' });
            const monthObj = {
                key: mKey,
                year: yIter,
                monthIndex: mIter,
                monthName: monthName,
                label: `${monthName} ${yIter}`,
                timestamp: d.getTime()
            };
            availableMonths.push(monthObj);

            if (!yearsMap.has(yIter)) {
                yearsMap.set(yIter, []);
            }
            yearsMap.get(yIter).push(monthObj);

            mIter++;
            if (mIter > 11) {
                mIter = 0;
                yIter++;
            }
        }

        // Sort availableMonths descending (most recent first)
        availableMonths.sort((a, b) => b.key.localeCompare(a.key));

        // Sort months within each year descending (e.g. December down to January)
        yearsMap.forEach(mList => {
            mList.sort((a, b) => b.monthIndex - a.monthIndex);
        });

        // Sorted available years descending (e.g. [2026, 2025, 2024])
        const availableYears = Array.from(yearsMap.keys()).sort((a, b) => b - a);
        const hasMultipleYears = availableYears.length > 1; // 1+ year => 2 grid: Year | Month

        // State for interactive duration selections across reports
        let hubTrajectoryRange = '1Y'; // '7D', '30D', '90D', '1Y'
        let dailyFilterMode = 'MONTH'; // 'MONTH', '7D', '30D', '90D', 'ALL'
        const curMonthKey = `${curYear}-${String(curMonth + 1).padStart(2, '0')}`;
        let dailySelectedMonth = curMonthKey;
        // If current month is not in availableMonths, pick the latest month available
        if (!availableMonths.some(m => m.key === dailySelectedMonth)) {
            dailySelectedMonth = availableMonths[0] ? availableMonths[0].key : curMonthKey;
        }
        let dailySelectedYear = parseInt(dailySelectedMonth.split('-')[0], 10) || curYear;

        // If current month has 0 invoices but other months have invoices, fallback to latest month with data if desired
        const hasCurrentMonthInvoices = allInvoices.some(inv => {
            const t = getInvoiceTime(inv);
            if (!t) return false;
            const d = new Date(t);
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === curMonthKey;
        });
        if (!hasCurrentMonthInvoices && availableMonths.length > 1) {
            const latestDataMonth = availableMonths.find(m => allInvoices.some(inv => {
                const t = getInvoiceTime(inv);
                if (!t) return false;
                const d = new Date(t);
                return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === m.key;
            }));
            if (latestDataMonth) {
                dailySelectedMonth = latestDataMonth.key;
                dailySelectedYear = parseInt(dailySelectedMonth.split('-')[0], 10) || curYear;
            }
        }

        // ---------------------------------------------------------------------
        // SUPER CALCULATIVE UX: HIERARCHICAL TREE GRIDS & PARAMETRIC QUERY STATE
        // ---------------------------------------------------------------------
        // Hierarchy Dialog Open States (1 Dialog Option Popover)
        let isDailyHierarchyOpen = false;
        let isWeeklyHierarchyOpen = false;
        let isMonthlyHierarchyOpen = false;
        let isYearlyHierarchyOpen = false;

        // Daily Report (4 Tree Grid: Year | Month | Week | Day)
        let dailySelectedWeek = 'ALL';
        let dailySelectedDay = 'ALL';

        // Weekly Report (3 Grid: Year | Month | Week)
        let weeklySelectedYear = curYear;
        let weeklySelectedMonth = 'ALL';
        let weeklySelectedWeek = 'ALL';

        // Monthly Report (2 Grid: Year | Month)
        let monthlySelectedYear = curYear;
        let monthlySelectedMonth = 'ALL';

        // Yearly Report (1 Grid: Year list)
        let yearlySelectedYear = 'ALL';

        // Parametric Query Filter States (Invoice, Item, Profit, Revenue, Date Range)
        const createQueryFilterState = () => ({
            isOpen: false,
            minInvoices: '',
            maxInvoices: '',
            minItems: '',
            maxItems: '',
            minRev: '',
            maxRev: '',
            minProfit: '',
            maxProfit: '',
            startDate: '',
            endDate: ''
        });

        const dailyQuery = createQueryFilterState();
        const weeklyQuery = createQueryFilterState();
        const monthlyQuery = createQueryFilterState();
        const yearlyQuery = createQueryFilterState();

        // Unified Invoice Time Hierarchy Helper (Year, Month, Week, Day)
        const getInvoiceHierarchy = (inv) => {
            const t = getInvoiceTime(inv);
            if (!t) return null;
            const d = new Date(t);
            const year = d.getFullYear();
            const month = d.getMonth();
            const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
            const monthName = d.toLocaleDateString(undefined, { month: 'short' });
            const fullMonthName = d.toLocaleDateString(undefined, { month: 'long' });
            const dayOfMonth = d.getDate();
            const dayKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayOfMonth).padStart(2, '0')}`;
            const dayLabel = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

            const dayOfWeek = d.getDay();
            const diff = d.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
            const startOfWeek = new Date(d.getFullYear(), d.getMonth(), diff);
            startOfWeek.setHours(0, 0, 0, 0);
            const endOfWeek = new Date(startOfWeek.getTime() + 6 * 24 * 60 * 60 * 1000);
            const weekNum = Math.ceil((startOfWeek.getTime() - new Date(startOfWeek.getFullYear(), 0, 1).getTime()) / (7 * 24 * 60 * 60 * 1000));
            const weekKey = `${startOfWeek.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
            const weekLabel = `W${weekNum} (${startOfWeek.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${endOfWeek.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})`;

            return {
                timestamp: t,
                year,
                month,
                monthKey,
                monthName,
                fullMonthName,
                dayKey,
                dayLabel,
                weekKey,
                weekLabel
            };
        };

        // ---------------------------------------------------------------------
        // 1 DIALOG OPTION: Horizontal Grid Popover (Year | Month | Week | Day)
        // With vertical scroll on demand for each list column
        // ---------------------------------------------------------------------
        const renderHierarchyDialogHtml = (config) => {
            const { type, selectedYear, selectedMonth, selectedWeek, selectedDay, availableYears, availableMonths, availableWeeks, availableDays, isOpen } = config;
            
            let summaryParts = [];
            if (type !== 'MONTHLY' || (availableYears && availableYears.length > 1)) {
                if (selectedYear !== 'ALL') summaryParts.push(String(selectedYear));
                else summaryParts.push('All Years');
            }

            if (type !== 'YEARLY') {
                if (selectedMonth !== 'ALL') {
                    const mObj = availableMonths.find(m => m.key === selectedMonth);
                    summaryParts.push(mObj ? mObj.monthName : selectedMonth);
                } else {
                    summaryParts.push('All Months');
                }
            }

            if (type === 'DAILY' || type === 'WEEKLY') {
                if (selectedWeek !== 'ALL') {
                    const wObj = availableWeeks.find(w => w.key === selectedWeek);
                    summaryParts.push(wObj ? wObj.label.split(' ')[0] : 'Week');
                } else {
                    summaryParts.push('All Weeks');
                }
            }

            if (type === 'DAILY') {
                if (selectedDay !== 'ALL') {
                    const dObj = availableDays.find(d => d.key === selectedDay);
                    summaryParts.push(dObj ? dObj.label : 'Day');
                } else {
                    summaryParts.push('All Days');
                }
            }

            const summaryText = summaryParts.join(' • ');
            const prefix = type.toLowerCase();
            const gridClass = type === 'DAILY' ? 'hierarchy-grid-4' : (type === 'WEEKLY' ? 'hierarchy-grid-3' : (type === 'MONTHLY' ? (availableYears && availableYears.length > 1 ? 'hierarchy-grid-2' : 'hierarchy-grid-1') : 'hierarchy-grid-1'));

            return `
                <div class="hierarchy-dialog-wrapper" id="${prefix}-hierarchy-wrapper">
                    <button type="button" class="hierarchy-trigger-btn ${isOpen ? 'active' : ''}" id="btn-toggle-${prefix}-hierarchy" title="Select Date Scope">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                        <span id="${prefix}-hierarchy-summary" style="max-width:270px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${summaryText}</span>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
                    </button>

                    <div class="hierarchy-dialog-popover" id="${prefix}-hierarchy-popover" style="display: ${isOpen ? 'block' : 'none'};">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; padding-bottom:0.75rem; border-bottom:1.5px solid #e2e8f0; flex-wrap:wrap; gap:0.5rem;">
                            <div style="display:flex; align-items:center; gap:8px;">
                                <div style="width:28px; height:28px; border-radius:8px; background:#f1f5f9; border:1px solid #cbd5e1; display:flex; align-items:center; justify-content:center; color:#475569;">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                                </div>
                                <div>
                                    <h4 style="margin:0; font-weight:800; font-size:0.92rem; color:#0f172a;">Date Scope Selector</h4>
                                    <span style="font-size:0.74rem; color:#64748b; font-weight:500;">Horizontal Grid • Vertical Scroll</span>
                                </div>
                            </div>
                            <div style="display:flex; align-items:center; gap:8px;">
                                <button type="button" class="hierarchy-reset-all-btn" data-type="${type}" style="font-size:0.75rem; padding:4px 11px; font-weight:700; background:#f8fafc; border:1.5px solid #cbd5e1; color:#334155; border-radius:8px; cursor:pointer; transition:all 0.15s ease;">
                                    Reset to All
                                </button>
                                <button type="button" class="hierarchy-close-btn" data-type="${type}" style="width:26px; height:26px; display:flex; align-items:center; justify-content:center; font-size:0.85rem; font-weight:800; background:#f8fafc; border:1.5px solid #cbd5e1; color:#64748b; border-radius:8px; cursor:pointer; transition:all 0.15s ease;">
                                    ✕
                                </button>
                            </div>
                        </div>

                        <div class="hierarchy-grid ${gridClass}">
                            ${(type !== 'MONTHLY' || (availableYears && availableYears.length > 1)) ? `
                            <!-- Col 1: Year -->
                            <div class="hierarchy-col">
                                <div class="hierarchy-col-header">
                                    <span>Year</span>
                                    <span class="col-count-badge">${availableYears.length}</span>
                                </div>
                                <div class="hierarchy-list">
                                    <button type="button" class="hierarchy-item-btn ${selectedYear === 'ALL' ? 'active' : ''}" data-type="${type}" data-tier="year" data-val="ALL">All Years</button>
                                    ${availableYears.map(yr => `
                                        <button type="button" class="hierarchy-item-btn ${String(yr) === String(selectedYear) ? 'active' : ''}" data-type="${type}" data-tier="year" data-val="${yr}">${yr}</button>
                                    `).join('')}
                                </div>
                            </div>
                            ` : ''}

                            ${type !== 'YEARLY' ? `
                            <!-- Col 2: Month -->
                            <div class="hierarchy-col">
                                <div class="hierarchy-col-header">
                                    <span>Month</span>
                                    <span class="col-count-badge">${availableMonths.length}</span>
                                </div>
                                <div class="hierarchy-list">
                                    <button type="button" class="hierarchy-item-btn ${selectedMonth === 'ALL' ? 'active' : ''}" data-type="${type}" data-tier="month" data-val="ALL">All Months</button>
                                    ${availableMonths.map(m => `
                                        <button type="button" class="hierarchy-item-btn ${m.key === selectedMonth ? 'active' : ''}" data-type="${type}" data-tier="month" data-val="${m.key}">
                                            ${m.monthName}${selectedYear === 'ALL' ? ' ' + m.year : ''}
                                        </button>
                                    `).join('')}
                                </div>
                            </div>
                            ` : ''}

                            ${type === 'DAILY' || type === 'WEEKLY' ? `
                            <!-- Col 3: Week -->
                            <div class="hierarchy-col">
                                <div class="hierarchy-col-header">
                                    <span>Week</span>
                                    <span class="col-count-badge">${availableWeeks.length}</span>
                                </div>
                                <div class="hierarchy-list">
                                    <button type="button" class="hierarchy-item-btn ${selectedWeek === 'ALL' ? 'active' : ''}" data-type="${type}" data-tier="week" data-val="ALL">All Weeks</button>
                                    ${availableWeeks.map(w => `
                                        <button type="button" class="hierarchy-item-btn ${w.key === selectedWeek ? 'active' : ''}" data-type="${type}" data-tier="week" data-val="${w.key}" title="${w.label}">
                                            ${w.label}
                                        </button>
                                    `).join('')}
                                </div>
                            </div>
                            ` : ''}

                            ${type === 'DAILY' ? `
                            <!-- Col 4: Day -->
                            <div class="hierarchy-col">
                                <div class="hierarchy-col-header">
                                    <span>Day</span>
                                    <span class="col-count-badge">${availableDays.length}</span>
                                </div>
                                <div class="hierarchy-list">
                                    <button type="button" class="hierarchy-item-btn ${selectedDay === 'ALL' ? 'active' : ''}" data-type="${type}" data-tier="day" data-val="ALL">All Days</button>
                                    ${availableDays.map(d => `
                                        <button type="button" class="hierarchy-item-btn ${d.key === selectedDay ? 'active' : ''}" data-type="${type}" data-tier="day" data-val="${d.key}" title="${d.label}">
                                            ${d.label}
                                        </button>
                                    `).join('')}
                                </div>
                            </div>
                            ` : ''}
                        </div>
                    </div>
                </div>
            `;
        };

        // ---------------------------------------------------------------------
        // CALCULATIVE QUERY PANEL (In-Place Search - Zero UI Refresh - No Overview Analytics Disruption)
        // ---------------------------------------------------------------------
        const renderQueryPanelHtml = (prefix, q, matchingCount, totalCount) => {
            return `
                <div id="${prefix}-query-panel" class="query-options-panel" style="display: ${q.isOpen ? 'block' : 'none'}; margin-bottom:1.5rem; padding:1.25rem 1.4rem;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; border-bottom:1px solid var(--border-color); padding-bottom:0.65rem;">
                        <div style="display:flex; align-items:center; gap:0.6rem;">
                            <div style="width:28px; height:28px; border-radius:8px; background:rgba(37,99,235,0.1); color:var(--primary); display:flex; align-items:center; justify-content:center;">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
                            </div>
                            <div>
                                <h4 style="margin:0; font-size:0.95rem; font-weight:800; color:var(--text-primary);">Calculative Query Options</h4>
                                <span style="font-size:0.75rem; color:var(--text-muted);">Parametric ranges: Invoices, Items, Profit, Revenue &amp; Date Range</span>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:0.75rem;">
                            <span style="font-size:0.74rem; color:#ef4444; font-weight:700; letter-spacing:0.02em;">No refresh</span>
                            <button id="btn-close-${prefix}-query" class="btn btn-sm btn-secondary" style="border-radius:9999px; padding:3px 10px; font-size:0.75rem; font-weight:700; cursor:pointer;">&times; Close</button>
                        </div>
                    </div>

                    <!-- 5 Parametric Ranges -->
                    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap:1rem; margin-bottom:1.15rem;">
                        
                        <!-- 1. Invoice Range -->
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block; margin-bottom:0.3rem;">
                                Invoice Range
                            </label>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <input type="number" id="${prefix}-q-min-inv" placeholder="Min" value="${q.minInvoices}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                                <span style="color:var(--text-muted); font-size:0.8rem;">–</span>
                                <input type="number" id="${prefix}-q-max-inv" placeholder="Max" value="${q.maxInvoices}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                            </div>
                        </div>

                        <!-- 2. Item Range -->
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block; margin-bottom:0.3rem;">
                                Item Range
                            </label>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <input type="number" id="${prefix}-q-min-items" placeholder="Min" value="${q.minItems}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                                <span style="color:var(--text-muted); font-size:0.8rem;">–</span>
                                <input type="number" id="${prefix}-q-max-items" placeholder="Max" value="${q.maxItems}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                            </div>
                        </div>

                        <!-- 3. Revenue Range -->
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block; margin-bottom:0.3rem;">
                                Revenue Range ($)
                            </label>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <input type="number" id="${prefix}-q-min-rev" placeholder="Min $" value="${q.minRev}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                                <span style="color:var(--text-muted); font-size:0.8rem;">–</span>
                                <input type="number" id="${prefix}-q-max-rev" placeholder="Max $" value="${q.maxRev}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                            </div>
                        </div>

                        <!-- 4. Profit Range -->
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block; margin-bottom:0.3rem;">
                                Profit Range ($)
                            </label>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <input type="number" id="${prefix}-q-min-profit" placeholder="Min $" value="${q.minProfit}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                                <span style="color:var(--text-muted); font-size:0.8rem;">–</span>
                                <input type="number" id="${prefix}-q-max-profit" placeholder="Max $" value="${q.maxProfit}" class="form-control" style="font-size:0.8rem; padding:5px 8px; border-radius:8px; width:100%;" />
                            </div>
                        </div>

                        <!-- 5. Date Range -->
                        <div>
                            <label style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted); display:block; margin-bottom:0.3rem;">
                                Date Range
                            </label>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <input type="date" id="${prefix}-q-start-date" value="${q.startDate}" class="form-control" style="font-size:0.76rem; padding:4px 6px; border-radius:8px; width:100%;" />
                                <span style="color:var(--text-muted); font-size:0.8rem;">–</span>
                                <input type="date" id="${prefix}-q-end-date" value="${q.endDate}" class="form-control" style="font-size:0.76rem; padding:4px 6px; border-radius:8px; width:100%;" />
                            </div>
                        </div>

                    </div>

                    <!-- Query Action Bar -->
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem; padding-top:0.75rem; border-top:1px dashed var(--border-color);">
                        <div style="display:flex; align-items:center; gap:0.6rem; font-size:0.82rem; color:var(--text-secondary);">
                            <span>Matching: <strong id="${prefix}-q-matching-count" style="color:var(--primary); font-size:0.92rem;">${matchingCount}</strong> of ${totalCount} records</span>
                            <span id="${prefix}-q-active-badge" class="badge" style="background:rgba(16,185,129,0.12); color:#059669; font-weight:800; font-size:0.75rem; display:none;">Active Query Filter</span>
                        </div>
                        <div style="display:flex; align-items:center; gap:0.5rem;">
                            <button id="btn-reset-${prefix}-query" class="btn btn-sm btn-secondary" style="font-weight:700; font-size:0.78rem; padding:5px 14px; border-radius:8px; cursor:pointer;">Reset Filters</button>
                            <button id="btn-apply-${prefix}-query" class="btn btn-sm btn-primary" style="font-weight:700; font-size:0.78rem; padding:5px 18px; border-radius:8px; cursor:pointer;">Apply Query</button>
                        </div>
                    </div>
                </div>
            `;
        };

                let weeklyDurationRange = '8W'; // '4W', '8W', '12W', 'ALL'
        let monthlyDurationRange = '1Y'; // '3M', '6M', '1Y', 'ALL'
        let yearlyDurationRange = 'ALL'; // '3Y', '5Y', 'ALL'
        let rankingDurationRange = 'ALL'; // '7D', '30D', '90D', '1Y', 'ALL'

        // =========================================================================
        // REPORT RANKING & FREEDOM DATE RANGE FILTER STATE & HELPERS
        // =========================================================================
        const reportDateState = {
            products: { type: 'ALL', year: new Date().getFullYear(), month: new Date().getMonth(), startDate: '', endDate: '' },
            profitInvoices: { type: 'ALL', year: new Date().getFullYear(), month: new Date().getMonth(), startDate: '', endDate: '' },
            businesses: { type: 'ALL', year: new Date().getFullYear(), month: new Date().getMonth(), startDate: '', endDate: '' },
            clients: { type: 'ALL', year: new Date().getFullYear(), month: new Date().getMonth(), startDate: '', endDate: '' },
            invoices: { type: 'ALL', year: new Date().getFullYear(), month: new Date().getMonth(), startDate: '', endDate: '' }
        };

        const reportRankState = {
            products: 'HIGHEST_REVENUE', // 'HIGHEST_REVENUE', 'HIGHEST_SOLD', 'MOST_INVOICES'
            profitInvoices: 'HIGHEST_PROFIT', // 'HIGHEST_PROFIT', 'HIGHEST_MARGIN'
            businesses: 'HIGHEST_REVENUE', // 'HIGHEST_REVENUE', 'MOST_INVOICES', 'HIGHEST_ITEMS', 'HIGHEST_PROFIT', 'HIGHEST_MARGIN', 'MOST_PAID', 'MOST_UNPAID'
            clients: 'HIGHEST_REVENUE', // 'HIGHEST_REVENUE', 'MOST_INVOICES', 'HIGHEST_ITEMS', 'HIGHEST_PROFIT', 'HIGHEST_MARGIN', 'MOST_PAID', 'MOST_UNPAID'
            invoices: 'HIGHEST_REVENUE' // 'HIGHEST_REVENUE', 'HIGHEST_ITEMS', 'DOWNGRADE_LOSSES'
        };

        const reportFilterTypeState = {
            businesses: 'ALL', // 'ALL', 'BUSINESS', 'CUSTOMER'
            clients: 'ALL', // 'ALL', 'CLIENT', 'CUSTOMER'
            invoices: 'ALL' // 'ALL', 'BUSINESS', 'CUSTOMER'
        };

        const reportInvoiceEntityFilter = {
            selectedClientId: '',
            selectedBusinessId: ''
        };

        const PRODUCT_RANK_OPTIONS = [
            { key: 'HIGHEST_REVENUE', label: 'Highest Revenue', shortLabel: 'High Rev' },
            { key: 'HIGHEST_SOLD', label: 'Highest Sold', shortLabel: 'Most Sold' },
            { key: 'MOST_INVOICES', label: 'Most Invoices', shortLabel: 'Most Inv' }
        ];

        const PROFIT_INVOICE_RANK_OPTIONS = [
            { key: 'HIGHEST_PROFIT', label: 'Highest Profit', shortLabel: 'High Profit' },
            { key: 'HIGHEST_MARGIN', label: 'Highest Margin', shortLabel: 'High Margin' }
        ];

        const BUSINESS_RANK_OPTIONS = [
            { key: 'HIGHEST_REVENUE', label: 'Highest Revenue', shortLabel: 'High Rev' },
            { key: 'MOST_INVOICES', label: 'Most Invoices', shortLabel: 'Most Inv' },
            { key: 'HIGHEST_ITEMS', label: 'Highest Item Dealer', shortLabel: 'Top Dealer' },
            { key: 'HIGHEST_PROFIT', label: 'Highest Profit', shortLabel: 'High Profit' },
            { key: 'HIGHEST_MARGIN', label: 'Highest Margin', shortLabel: 'High Margin' },
            { key: 'MOST_PAID', label: 'Most Paid Invoices', shortLabel: 'Most Paid' },
            { key: 'MOST_UNPAID', label: 'Most Unpaid Invoices', shortLabel: 'Most Unpaid' }
        ];

        const CLIENT_RANK_OPTIONS = [
            { key: 'HIGHEST_REVENUE', label: 'Highest Revenue', shortLabel: 'High Rev' },
            { key: 'MOST_INVOICES', label: 'Most Invoices', shortLabel: 'Most Inv' },
            { key: 'HIGHEST_ITEMS', label: 'Highest Item Buyer', shortLabel: 'Top Buyer' },
            { key: 'HIGHEST_PROFIT', label: 'Highest Profit', shortLabel: 'High Profit' },
            { key: 'HIGHEST_MARGIN', label: 'Highest Margin', shortLabel: 'High Margin' },
            { key: 'MOST_PAID', label: 'Most Paid Invoices', shortLabel: 'Most Paid' },
            { key: 'MOST_UNPAID', label: 'Most Unpaid Invoices', shortLabel: 'Most Unpaid' }
        ];

        const TOP_INVOICE_RANK_OPTIONS = [
            { key: 'HIGHEST_REVENUE', label: 'Highest Revenue', shortLabel: 'High Rev' },
            { key: 'HIGHEST_ITEMS', label: 'Highest Item Sold', shortLabel: 'Most Items' },
            { key: 'DOWNGRADE_LOSSES', label: 'Downgrade Losses', shortLabel: 'Losses Only' }
        ];

        const isInvoiceInReportDateRange = (inv, dateState) => {
            if (!dateState || dateState.type === 'ALL') return true;
            const t = getInvoiceTime(inv);
            if (!t) return false;
            const nowMs = Date.now();

            if (dateState.type === '7D') return (nowMs - t) <= 7 * 86400000;
            if (dateState.type === '30D') return (nowMs - t) <= 30 * 86400000;
            if (dateState.type === '90D') return (nowMs - t) <= 90 * 86400000;
            if (dateState.type === '1Y') return (nowMs - t) <= 365 * 86400000;
            if (dateState.type === 'MONTH') {
                const d = new Date(t);
                return d.getFullYear() === dateState.year && d.getMonth() === dateState.month;
            }
            if (dateState.type === 'CUSTOM') {
                if (!dateState.startDate && !dateState.endDate) return true;
                const startMs = dateState.startDate ? new Date(dateState.startDate + 'T00:00:00').getTime() : 0;
                const endMs = dateState.endDate ? new Date(dateState.endDate + 'T23:59:59.999').getTime() : Infinity;
                return t >= startMs && t <= endMs;
            }
            return true;
        };

        const getDateFilterLabel = (dateState) => {
            if (!dateState || dateState.type === 'ALL') return 'All Time';
            if (dateState.type === '7D') return 'Last 7 Days';
            if (dateState.type === '30D') return 'Last 30 Days';
            if (dateState.type === '90D') return 'Last 90 Days';
            if (dateState.type === '1Y') return 'Last 1 Year';
            if (dateState.type === 'MONTH') {
                const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                return (monthNames[dateState.month] || 'Month') + ' ' + (dateState.year || '');
            }
            if (dateState.type === 'CUSTOM') {
                if (dateState.startDate && dateState.endDate) {
                    const s = new Date(dateState.startDate + 'T00:00:00');
                    const e = new Date(dateState.endDate + 'T00:00:00');
                    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                    return s.getDate() + ' ' + monthNames[s.getMonth()] + ' - ' + e.getDate() + ' ' + monthNames[e.getMonth()];
                }
                if (dateState.startDate) return 'From ' + dateState.startDate;
                if (dateState.endDate) return 'Until ' + dateState.endDate;
                return 'Custom Range';
            }
            return 'All Time';
        };

        const renderDateFilterControlHtml = (dateState, controlIdPrefix) => {
            const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            const activeYear = dateState.year || new Date().getFullYear();
            const activeMonth = dateState.type === 'MONTH' ? dateState.month : -1;
            const label = getDateFilterLabel(dateState);

            return `
                <div class="report-date-filter-wrap" id="${controlIdPrefix}-date-filter-wrap">
                    <button type="button" class="report-date-filter-btn" id="${controlIdPrefix}-date-filter-btn" title="Filter by date range">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                            <line x1="16" y1="2" x2="16" y2="6"></line>
                            <line x1="8" y1="2" x2="8" y2="6"></line>
                            <line x1="3" y1="10" x2="21" y2="10"></line>
                        </svg>
                        <span class="report-date-filter-label">${escapeHtml(label)}</span>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="6 9 12 15 18 9"></polyline>
                        </svg>
                    </button>
                    <div class="report-date-filter-popover" id="${controlIdPrefix}-date-filter-popover" style="width:280px; padding:12px;">
                        <div style="font-size:0.75rem; font-weight:700; color:var(--text-muted); margin-bottom:8px; text-transform:uppercase; letter-spacing:0.5px;">Quick Presets</div>
                        <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:6px; margin-bottom:12px;">
                            <button type="button" class="date-preset-btn ${dateState.type === 'ALL' ? 'active' : ''}" data-type="ALL">All Time</button>
                            <button type="button" class="date-preset-btn ${dateState.type === '7D' ? 'active' : ''}" data-type="7D">7 Days</button>
                            <button type="button" class="date-preset-btn ${dateState.type === '30D' ? 'active' : ''}" data-type="30D">30 Days</button>
                            <button type="button" class="date-preset-btn ${dateState.type === '90D' ? 'active' : ''}" data-type="90D">90 Days</button>
                            <button type="button" class="date-preset-btn ${dateState.type === '1Y' ? 'active' : ''}" data-type="1Y">1 Year</button>
                        </div>

                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                            <span style="font-size:0.75rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.5px;">Specified Month</span>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <button type="button" class="btn btn-sm btn-secondary btn-date-prev-year" data-year="${activeYear - 1}" style="padding:2px 6px; font-size:0.72rem; line-height:1;">&lt;</button>
                                <span style="font-size:0.8rem; font-weight:700; color:var(--text-primary);">${activeYear}</span>
                                <button type="button" class="btn btn-sm btn-secondary btn-date-next-year" data-year="${activeYear + 1}" style="padding:2px 6px; font-size:0.72rem; line-height:1;">&gt;</button>
                            </div>
                        </div>
                        <div style="display:grid; grid-template-columns: repeat(4, 1fr); gap:4px; margin-bottom:14px;">
                            ${monthNames.map((m, mIdx) => `
                                <button type="button" class="month-select-btn ${activeMonth === mIdx && dateState.year === activeYear ? 'active' : ''}" data-month="${mIdx}" data-year="${activeYear}">${m}</button>
                            `).join('')}
                        </div>

                        <div style="font-size:0.75rem; font-weight:700; color:var(--text-muted); margin-bottom:8px; text-transform:uppercase; letter-spacing:0.5px; border-top:1px solid var(--border-color); padding-top:10px;">Date Range</div>
                        <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:10px;">
                            <div style="display:flex; align-items:center; gap:6px;">
                                <span style="font-size:0.74rem; color:var(--text-secondary); width:36px;">From:</span>
                                <input type="date" class="form-control form-control-sm input-date-start" style="font-size:0.76rem; padding:4px 8px; flex:1;" value="${dateState.startDate || ''}">
                            </div>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <span style="font-size:0.74rem; color:var(--text-secondary); width:36px;">To:</span>
                                <input type="date" class="form-control form-control-sm input-date-end" style="font-size:0.76rem; padding:4px 8px; flex:1;" value="${dateState.endDate || ''}">
                            </div>
                        </div>
                        <button type="button" class="btn btn-sm btn-primary btn-apply-custom-date" style="width:100%; font-size:0.78rem; font-weight:700; padding:6px;">Apply Range</button>
                    </div>
                </div>
            `;
        };

        const renderRankFilterControlHtml = (options, currentRankKey, controlIdPrefix) => {
            const currentOpt = options.find(o => o.key === currentRankKey) || options[0];

            return `
                <div class="report-rank-filter-wrap" id="${controlIdPrefix}-rank-filter-wrap">
                    <button type="button" class="report-rank-filter-btn" id="${controlIdPrefix}-rank-filter-btn" title="Change ranking criteria">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <line x1="4" y1="21" x2="4" y2="14"></line>
                            <line x1="4" y1="10" x2="4" y2="3"></line>
                            <line x1="12" y1="21" x2="12" y2="12"></line>
                            <line x1="12" y1="8" x2="12" y2="3"></line>
                            <line x1="20" y1="21" x2="20" y2="16"></line>
                            <line x1="20" y1="12" x2="20" y2="3"></line>
                            <line x1="1" y1="14" x2="7" y2="14"></line>
                            <line x1="9" y1="8" x2="15" y2="8"></line>
                            <line x1="17" y1="16" x2="23" y2="16"></line>
                        </svg>
                        <span>Filter: </span>
                        <span class="rank-full-text" style="font-weight:700;">${escapeHtml(currentOpt.label)}</span>
                        <span class="rank-short-text" style="font-weight:700;">${escapeHtml(currentOpt.shortLabel || currentOpt.label)}</span>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="6 9 12 15 18 9"></polyline>
                        </svg>
                    </button>
                    <div class="report-rank-filter-popover" id="${controlIdPrefix}-rank-filter-popover" style="min-width:210px; padding:6px;">
                        ${options.map(opt => `
                            <button type="button" class="rank-option-btn ${opt.key === currentRankKey ? 'active' : ''}" data-rank="${opt.key}">
                                <span>
                                    <span class="rank-full-text">${escapeHtml(opt.label)}</span>
                                    <span class="rank-short-text">${escapeHtml(opt.shortLabel || opt.label)}</span>
                                </span>
                                ${opt.key === currentRankKey ? `
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                                        <polyline points="20 6 9 17 4 12"></polyline>
                                    </svg>
                                ` : ''}
                            </button>
                        `).join('')}
                    </div>
                </div>
            `;
        };

        const attachReportDateFilterEvents = (scopeElement, dateState, onFilterChange) => {
            const wrap = scopeElement.querySelector('.report-date-filter-wrap');
            if (!wrap) return;
            const btn = wrap.querySelector('.report-date-filter-btn');
            const popover = wrap.querySelector('.report-date-filter-popover');
            if (!btn || !popover) return;

            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                document.querySelectorAll('.report-date-filter-popover.show, .report-rank-filter-popover.show').forEach(p => {
                    if (p !== popover) p.classList.remove('show');
                });
                popover.classList.toggle('show');
            });

            popover.addEventListener('click', (e) => {
                e.stopPropagation();
            });

            popover.querySelectorAll('.date-preset-btn').forEach(pBtn => {
                pBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const type = pBtn.getAttribute('data-type');
                    dateState.type = type;
                    dateState.startDate = '';
                    dateState.endDate = '';
                    popover.classList.remove('show');
                    onFilterChange();
                });
            });

            popover.querySelectorAll('.month-select-btn').forEach(mBtn => {
                mBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const month = parseInt(mBtn.getAttribute('data-month'), 10);
                    const year = parseInt(mBtn.getAttribute('data-year'), 10);
                    dateState.type = 'MONTH';
                    dateState.month = month;
                    dateState.year = year;
                    dateState.startDate = '';
                    dateState.endDate = '';
                    popover.classList.remove('show');
                    onFilterChange();
                });
            });

            const prevYearBtn = popover.querySelector('.btn-date-prev-year');
            const nextYearBtn = popover.querySelector('.btn-date-next-year');
            if (prevYearBtn) {
                prevYearBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    dateState.year = (dateState.year || new Date().getFullYear()) - 1;
                    onFilterChange();
                });
            }
            if (nextYearBtn) {
                nextYearBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    dateState.year = (dateState.year || new Date().getFullYear()) + 1;
                    onFilterChange();
                });
            }

            const applyBtn = popover.querySelector('.btn-apply-custom-date');
            if (applyBtn) {
                applyBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const startInput = popover.querySelector('.input-date-start');
                    const endInput = popover.querySelector('.input-date-end');
                    const sVal = startInput ? startInput.value.trim() : '';
                    const eVal = endInput ? endInput.value.trim() : '';
                    if (sVal || eVal) {
                        dateState.type = 'CUSTOM';
                        dateState.startDate = sVal;
                        dateState.endDate = eVal;
                        popover.classList.remove('show');
                        onFilterChange();
                    } else {
                        dateState.type = 'ALL';
                        dateState.startDate = '';
                        dateState.endDate = '';
                        popover.classList.remove('show');
                        onFilterChange();
                    }
                });
            }
        };

        const attachReportRankFilterEvents = (scopeElement, onRankChange) => {
            const wrap = scopeElement.querySelector('.report-rank-filter-wrap');
            if (!wrap) return;
            const btn = wrap.querySelector('.report-rank-filter-btn');
            const popover = wrap.querySelector('.report-rank-filter-popover');
            if (!btn || !popover) return;

            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                document.querySelectorAll('.report-date-filter-popover.show, .report-rank-filter-popover.show').forEach(p => {
                    if (p !== popover) p.classList.remove('show');
                });
                popover.classList.toggle('show');
            });

            popover.addEventListener('click', (e) => {
                e.stopPropagation();
            });

            popover.querySelectorAll('.rank-option-btn').forEach(optBtn => {
                optBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const rankKey = optBtn.getAttribute('data-rank');
                    popover.classList.remove('show');
                    onRankChange(rankKey);
                });
            });
        };

        if (typeof window !== 'undefined' && !window.__reportFilterDismissAttached) {
            window.__reportFilterDismissAttached = true;
            document.addEventListener('click', () => {
                document.querySelectorAll('.report-date-filter-popover.show, .report-rank-filter-popover.show').forEach(p => {
                    p.classList.remove('show');
                });
            });
        }


        // Check if user navigated to Analytics from Overview
        const prevRoute = sessionStorage.getItem('pricelister_prev_route') || window.__pricelister_prev_route || '';
        const cameFromOverview = prevRoute === '/overview' || prevRoute.startsWith('/overview');

        // Scroll Memory Key for Analytics Hub Main View
        const ANALYTICS_SCROLL_KEY = 'analytics_hub_main_scroll';

        // Detail drilldown state
        let drilldownState = {
            type: null, // 'DAY', 'WEEK', 'MONTH', 'YEAR', 'BUSINESS', 'CLIENT'
            key: null,
            title: '',
            invoices: []
        };

        const renderView = () => {
            if (currentFeature) {
                renderFeatureDetail(currentFeature);
            } else {
                renderHubGrid();
            }
        };

        // =========================================================================
        // 1. HUB GRID VIEW (12 PRO CARDS)
        // =========================================================================
        const renderHubGrid = () => {
            // Calculate Executive Overview Stats
            const totalRevenue = allInvoices.reduce((acc, inv) => acc + (Number(inv.totalPrice) || 0), 0);
            const totalProfit = allInvoices.reduce((acc, inv) => acc + getInvoiceProfit(inv).profit, 0);
            const paidInvoicesCount = allInvoices.filter(i => (i.status || '').toUpperCase() === 'PAID').length;
            const unpaidInvoicesCount = allInvoices.length - paidInvoicesCount;
            const overallMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;
            const totalUnitsSold = allInvoices.reduce((acc, inv) => {
                const items = inv.items || [];
                return acc + items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
            }, 0);

            // Compute dynamic trend points based on hubTrajectoryRange
            const now = new Date();
            const nowMs = now.getTime();
            let hubTrajectoryPoints = [];

            if (hubTrajectoryRange === '7D') {
                for (let i = 6; i >= 0; i--) {
                    const d = new Date(nowMs - i * 86400000);
                    const dKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                    const lbl = d.toLocaleDateString(undefined, { weekday: 'short' });
                    const sales = allInvoices.filter(inv => {
                        const t = getInvoiceTime(inv);
                        if (!t) return false;
                        const invD = new Date(t);
                        return `${invD.getFullYear()}-${String(invD.getMonth() + 1).padStart(2, '0')}-${String(invD.getDate()).padStart(2, '0')}` === dKey;
                    }).reduce((sum, inv) => sum + (Number(inv.totalPrice) || 0), 0);
                    hubTrajectoryPoints.push({ label: lbl, value: sales });
                }
            } else if (hubTrajectoryRange === '30D') {
                for (let i = 5; i >= 0; i--) {
                    const dStart = new Date(nowMs - (i * 5 + 4) * 86400000);
                    const dEnd = new Date(nowMs - (i * 5) * 86400000);
                    const lbl = dEnd.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                    const sales = allInvoices.filter(inv => {
                        const t = getInvoiceTime(inv);
                        return t >= dStart.getTime() && t <= dEnd.getTime();
                    }).reduce((sum, inv) => sum + (Number(inv.totalPrice) || 0), 0);
                    hubTrajectoryPoints.push({ label: lbl, value: sales });
                }
            } else if (hubTrajectoryRange === '90D') {
                for (let i = 5; i >= 0; i--) {
                    const dStart = new Date(nowMs - (i * 15 + 14) * 86400000);
                    const dEnd = new Date(nowMs - (i * 15) * 86400000);
                    const lbl = dEnd.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
                    const sales = allInvoices.filter(inv => {
                        const t = getInvoiceTime(inv);
                        return t >= dStart.getTime() && t <= dEnd.getTime();
                    }).reduce((sum, inv) => sum + (Number(inv.totalPrice) || 0), 0);
                    hubTrajectoryPoints.push({ label: lbl, value: sales });
                }
            } else {
                for (let i = 5; i >= 0; i--) {
                    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                    const mLabel = d.toLocaleDateString(undefined, { month: 'short' });
                    const mSales = allInvoices.filter(inv => {
                        const t = getInvoiceTime(inv);
                        if (!t) return false;
                        const invDate = new Date(t);
                        return invDate.getFullYear() === d.getFullYear() && invDate.getMonth() === d.getMonth();
                    }).reduce((sum, inv) => sum + (Number(inv.totalPrice) || 0), 0);
                    hubTrajectoryPoints.push({ label: mLabel, value: mSales });
                }
            }

            container.innerHTML = `
                <div class="module-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 1.75rem; flex-wrap:wrap; gap:1rem;">
                    <div>
                        <h2 style="font-size: 1.85rem; color: var(--text-primary); margin:0 0 0.35rem 0; font-weight: 800; letter-spacing: -0.02em;">Data Check &amp; Analytics</h2>
                        <p style="color:var(--text-secondary); margin:0; font-size:0.95rem;">High-level business intelligence, custom query manager, animated charts, and ranking reports.</p>
                    </div>
                    <div style="display:flex; gap:0.75rem; align-items:center; flex-wrap:wrap;">
                        ${cameFromOverview ? `
                            <button class="btn btn-secondary" onclick="window.location.hash='#/overview'" style="font-weight:700; display:inline-flex; align-items:center; gap:6px;">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
                                <span>Back to Overview</span>
                            </button>
                        ` : ''}
                    </div>
                </div>

                <!-- 1. HIGH LEVEL EXECUTIVE OVERVIEW (SINGLE FULL-WIDTH COLLAPSIBLE BLOCKS) -->
                <div style="display:flex; flex-direction:column; gap:1.25rem; margin-bottom:1.5rem;">
                    ${renderCollapsibleBlock({
                        key: 'hub_sales_trajectory',
                        eyebrow: 'Trend Analytics',
                        title: 'Sales Trajectory',
                        rightMetaHtml: `
                            <div class="chart-duration-group">
                                <button class="chart-duration-pill hub-dur-btn ${hubTrajectoryRange === '7D' ? 'active' : ''}" data-hubdur="7D">7D</button>
                                <button class="chart-duration-pill hub-dur-btn ${hubTrajectoryRange === '30D' ? 'active' : ''}" data-hubdur="30D">30D</button>
                                <button class="chart-duration-pill hub-dur-btn ${hubTrajectoryRange === '90D' ? 'active' : ''}" data-hubdur="90D">90D</button>
                                <button class="chart-duration-pill hub-dur-btn ${hubTrajectoryRange === '1Y' ? 'active' : ''}" data-hubdur="1Y">1Y</button>
                            </div>
                            <div class="counter-value" data-target="${totalRevenue}" data-currency="true" style="font-size:1.2rem; font-weight:800; color:var(--text-primary); line-height:1.2;">
                                ${formatCurr(totalRevenue)}
                            </div>
                        `,
                        bodyHtml: renderAnimatedLineChart(hubTrajectoryPoints, { strokeColor: '#2563eb', height: 220, dropBars: true })
                    })}

                    ${renderCollapsibleBlock({
                        key: 'hub_payment_dist',
                        eyebrow: 'Collection Ratio',
                        title: 'Payment Distribution',
                        rightMetaHtml: `
                            <span class="badge" style="background:rgba(16,185,129,0.1); color:#059669; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">
                                ${allInvoices.length > 0 ? ((paidInvoicesCount / allInvoices.length) * 100).toFixed(0) : 0}% Settled
                            </span>
                        `,
                        bodyHtml: renderAnimatedCircleChart([
                            { label: 'Paid Invoices', value: paidInvoicesCount, color: '#10b981' },
                            { label: 'Unpaid Invoices', value: unpaidInvoicesCount, color: '#f59e0b' }
                        ], {
                            centerTitle: `${allInvoices.length > 0 ? ((paidInvoicesCount / allInvoices.length) * 100).toFixed(0) : 0}%`,
                            centerSubtitle: 'Collected',
                            size: 165
                        })
                    })}

                    ${renderCollapsibleBlock({
                        key: 'hub_core_vitals',
                        eyebrow: 'Executive Summary',
                        title: 'Core Vital Statistics',
                        rightMetaHtml: `<span style="font-size:0.78rem; color:var(--text-secondary); font-weight:600;">Real-time inventory &amp; team volume</span>`,
                        bodyHtml: `
                            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:0.85rem;">
                                <div style="background:#fafafa; border:1px solid var(--border-color); border-radius:12px; padding:0.9rem 1.05rem;">
                                    <div style="font-size:0.72rem; color:var(--text-muted); font-weight:700; text-transform:uppercase;">Units Sold</div>
                                    <div class="counter-value" data-target="${totalUnitsSold}" style="font-size:1.5rem; font-weight:800; color:var(--text-primary); margin-top:0.2rem;">
                                        ${formatNum(totalUnitsSold)}
                                    </div>
                                </div>
                                <div style="background:#fafafa; border:1px solid var(--border-color); border-radius:12px; padding:0.9rem 1.05rem;">
                                    <div style="font-size:0.72rem; color:var(--text-muted); font-weight:700; text-transform:uppercase;">Active Products</div>
                                    <div class="counter-value" data-target="${products.length}" style="font-size:1.5rem; font-weight:800; color:var(--text-primary); margin-top:0.2rem;">
                                        ${products.length}
                                    </div>
                                </div>
                                <div style="background:#fafafa; border:1px solid var(--border-color); border-radius:12px; padding:0.9rem 1.05rem;">
                                    <div style="font-size:0.72rem; color:var(--text-muted); font-weight:700; text-transform:uppercase;">Partners / Clients</div>
                                    <div class="counter-value" data-target="${businesses.length + allCustomers.length}" style="font-size:1.5rem; font-weight:800; color:var(--text-primary); margin-top:0.2rem;">
                                        ${businesses.length + allCustomers.length}
                                    </div>
                                </div>
                                <div style="background:#fafafa; border:1px solid var(--border-color); border-radius:12px; padding:0.9rem 1.05rem;">
                                    <div style="font-size:0.72rem; color:var(--text-muted); font-weight:700; text-transform:uppercase;">Avg Margin</div>
                                    <div class="counter-value" data-target="${overallMargin}" data-decimal="true" data-suffix="%" style="font-size:1.5rem; font-weight:800; color:#059669; margin-top:0.2rem;">
                                        ${userRestrictions.cannotSeeProfit ? '••••' : `${overallMargin.toFixed(1)}%`}
                                    </div>
                                </div>
                            </div>
                        `
                    })}

                    <!-- 2. CUSTOM QUERY & CUSTOM MANAGER BAR (COLLAPSIBLE) -->
                    ${renderCollapsibleBlock({
                        key: 'hub_custom_query',
                        eyebrow: 'Query Builder',
                        title: 'Custom Query &amp; Manager',
                        rightMetaHtml: `
                            <button class="btn btn-sm btn-secondary" id="btn-custom-query-reset" style="font-weight:700;">Reset Filters</button>
                            <button class="btn btn-sm btn-primary" id="btn-custom-query-run" style="font-weight:700; display:flex; align-items:center; gap:0.35rem;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                                Run Query
                            </button>
                        `,
                        bodyHtml: `
                            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:0.85rem;">
                                <div>
                                    <label style="display:block; font-size:0.72rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; margin-bottom:0.3rem;">Start Date</label>
                                    <input type="text" id="cq-start-date" class="form-control" placeholder="Select start date" style="width:100%; font-size:0.85rem; padding:0.5rem 0.75rem; border-radius:8px; border:1px solid var(--border-color); background:#ffffff;">
                                </div>
                                <div>
                                    <label style="display:block; font-size:0.72rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; margin-bottom:0.3rem;">End Date</label>
                                    <input type="text" id="cq-end-date" class="form-control" placeholder="Select end date" style="width:100%; font-size:0.85rem; padding:0.5rem 0.75rem; border-radius:8px; border:1px solid var(--border-color); background:#ffffff;">
                                </div>
                                <div>
                                    <label style="display:block; font-size:0.72rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; margin-bottom:0.3rem;">Status Filter</label>
                                    <select id="cq-status-filter" class="form-control" style="width:100%; font-size:0.85rem; padding:0.5rem 0.75rem; border-radius:8px; border:1px solid var(--border-color); background:#ffffff;">
                                        <option value="ALL">All Statuses</option>
                                        <option value="PAID">Paid Only</option>
                                        <option value="UNPAID">Unpaid Only</option>
                                    </select>
                                </div>
                                <div>
                                    <label style="display:block; font-size:0.72rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; margin-bottom:0.3rem;">Keyword Search</label>
                                    <input type="text" id="cq-keyword" class="form-control" placeholder="Invoice #, client, business..." style="width:100%; font-size:0.85rem; padding:0.5rem 0.75rem; border-radius:8px; border:1px solid var(--border-color); background:#ffffff;">
                                </div>
                            </div>
                        `
                    })}
                </div>

                <!-- 3. REPORT TILES (PRO BADGES REMOVED) -->
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 1rem;">
                    <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-primary); margin:0;">Specialized Analytics Modules</h3>
                    <span style="font-size:0.82rem; color:var(--text-secondary);">16 Available Modules</span>
                </div>

                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1.25rem; margin-bottom: 2.5rem;">
                    
                    <!-- 1. Data Overview -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-1" data-feature="DATA_VIEW">
                        <div class="pro-card-icon" style="color: #2196F3; background: rgba(33, 150, 243, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Data Overview</h3>
                            <p>Total creations &amp; catalog counts</p>
                        </div>
                        <div class="pro-card-meta">${allInvoices.length} Total Invoices &bull; ${products.length} Products</div>
                    </div>

                    <!-- 2. Analytics & Interactive Charts -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-2" data-feature="CHART_VIEW">
                        <div class="pro-card-icon" style="color: #3F51B5; background: rgba(63, 81, 181, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Analytics &amp; Charts</h3>
                            <p>Interactive revenue trend graphs</p>
                        </div>
                        <div class="pro-card-meta">Weekly, Monthly &amp; Yearly views</div>
                    </div>

                    <!-- 3. Daily Report -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-3" data-feature="DAILY_DATA">
                        <div class="pro-card-icon" style="color: #009688; background: rgba(0, 150, 136, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Daily Report</h3>
                            <p>Day-by-day sales &amp; invoice list</p>
                        </div>
                        <div class="pro-card-meta">Click any day to drill down</div>
                    </div>

                    <!-- 4. Weekly Sales -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-4" data-feature="WEEKLY_DATA">
                        <div class="pro-card-icon" style="color: #4CAF50; background: rgba(76, 175, 80, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Weekly Sales</h3>
                            <p>7-day trend cards &amp; totals</p>
                        </div>
                        <div class="pro-card-meta">Week-over-week comparison</div>
                    </div>

                    <!-- 5. Monthly Sales -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-5" data-feature="MONTHLY_DATA">
                        <div class="pro-card-icon" style="color: #FF9800; background: rgba(255, 152, 0, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Monthly Sales</h3>
                            <p>Month-by-month revenue cards</p>
                        </div>
                        <div class="pro-card-meta">Received vs Pending ratio</div>
                    </div>

                    <!-- 6. Yearly Sales -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-6" data-feature="YEARLY_DATA">
                        <div class="pro-card-icon" style="color: #FF5722; background: rgba(255, 87, 34, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Yearly Sales</h3>
                            <p>Annual historical performance</p>
                        </div>
                        <div class="pro-card-meta">Annual reviews &amp; growth</div>
                    </div>

                    <!-- 7. High Value Items -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-1" data-feature="HIGH_VALUE_PRODUCTS">
                        <div class="pro-card-icon" style="color: #9C27B0; background: rgba(156, 39, 176, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>High Value Items</h3>
                            <p>Top ranked products leaderboard</p>
                        </div>
                        <div class="pro-card-meta">Ranked by revenue &amp; quantity</div>
                    </div>

                    <!-- 8. Top Invoices -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-2" data-feature="HIGH_VALUE_INVOICE">
                        <div class="pro-card-icon" style="color: #E91E63; background: rgba(233, 30, 99, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Top Invoices</h3>
                            <p>Highest sales invoices ranking</p>
                        </div>
                        <div class="pro-card-meta">Sorted highest to lowest</div>
                    </div>

                    <!-- 9. Top Businesses -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-3" data-feature="HIGH_VALUE_BUSINESS">
                        <div class="pro-card-icon" style="color: #673AB7; background: rgba(103, 58, 183, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="22" x2="9" y2="22.01"></line><line x1="15" y1="22" x2="15" y2="22.01"></line></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Top Businesses</h3>
                            <p>Usage &amp; revenue volume rank</p>
                        </div>
                        <div class="pro-card-meta">${businesses.length} Total Partners</div>
                    </div>

                    <!-- 10. Top Clients -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-4" data-feature="HIGH_VALUE_CLIENT">
                        <div class="pro-card-icon" style="color: #00BCD4; background: rgba(0, 188, 212, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Top Clients</h3>
                            <p>Highest lifetime value (LTV)</p>
                        </div>
                        <div class="pro-card-meta">${customers.length} Total Clients &amp; Customers</div>
                    </div>

                    <!-- 11. Top Profit Invoices -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-5" data-feature="PROFITED_INVOICE">
                        <div class="pro-card-icon" style="color: #10B981; background: rgba(16, 185, 129, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Top Profit Invoices</h3>
                            <p>Highest margin transactions</p>
                        </div>
                        <div class="pro-card-meta">Ranked by Net Profit &amp; %</div>
                    </div>

                    <!-- 12. Profit Report -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-6" data-feature="PROFIT_DATA">
                        <div class="pro-card-icon" style="color: #059669; background: rgba(5, 150, 105, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Profit Report</h3>
                            <p>Timeframe margin analysis</p>
                        </div>
                        <div class="pro-card-meta">COGS, Revenue &amp; Net Profit</div>
                    </div>

                    <!-- 14. Business Insights Engine -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-2" data-feature="BUSINESS_INSIGHTS">
                        <div class="pro-card-icon" style="color: #111827; background: #F3F4F6;">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                                <circle cx="12" cy="12" r="10"></circle>
                                <line x1="12" y1="16" x2="12" y2="12"></line>
                                <line x1="12" y1="8" x2="12.01" y2="8"></line>
                            </svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Business Insights</h3>
                            <p>Calculative AI brain &amp; queries</p>
                        </div>
                        <div class="pro-card-meta">Formula Builder &bull; What-If Sim &bull; NLU</div>
                    </div>

                    <!-- 16. Geography Breakdown -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-4" data-feature="GEO_BREAKDOWN">
                        <div class="pro-card-icon" style="color: #0284c7; background: rgba(2, 132, 199, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon><line x1="8" y1="2" x2="8" y2="18"></line><line x1="16" y1="6" x2="16" y2="22"></line></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Geography Breakdown</h3>
                            <p>Country, Region &amp; Sub-Region split</p>
                        </div>
                        <div class="pro-card-meta">${(allRegions || []).length} ${(allRegions || []).length === 1 ? 'Country' : 'Countries'} &bull; Territory Share &amp; Bars</div>
                    </div>

                    <!-- 13. Schema Analyzer -->
                    <div class="pro-grid-card anim-fade-up anim-stagger-1" data-feature="SCHEMA_ANALYZER">
                        <div class="pro-card-icon" style="color: #6366F1; background: rgba(99, 102, 241, 0.1);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="8" height="6" rx="1.5"></rect><rect x="14" y="3" width="8" height="6" rx="1.5"></rect><rect x="8" y="15" width="8" height="6" rx="1.5"></rect><line x1="6" y1="9" x2="6" y2="12"></line><line x1="18" y1="9" x2="18" y2="12"></line><line x1="6" y1="12" x2="18" y2="12"></line><line x1="12" y1="12" x2="12" y2="15"></line></svg>
                        </div>
                        <div class="pro-card-content">
                            <h3>Schema Analyzer</h3>
                            <p>Relational connections &amp; demand</p>
                        </div>
                        <div class="pro-card-meta">Product links &amp; basket affinity</div>
                    </div>

                </div>
            `;

            // Trigger number counter animations on render
            animateCounters(container);

            // Attach Custom Date Pickers to Custom Query inputs
            const cqStart = container.querySelector('#cq-start-date');
            const cqEnd = container.querySelector('#cq-end-date');
            if (window.attachCustomDatePicker) {
                if (cqStart) window.attachCustomDatePicker(cqStart, { mode: 'date' });
                if (cqEnd) window.attachCustomDatePicker(cqEnd, { mode: 'date' });
            }

            // Custom Query Run Handler
            const runQueryBtn = container.querySelector('#btn-custom-query-run');
            const resetQueryBtn = container.querySelector('#btn-custom-query-reset');
            if (runQueryBtn) {
                runQueryBtn.addEventListener('click', () => {
                    const startVal = cqStart ? cqStart.value.trim() : '';
                    const endVal = cqEnd ? cqEnd.value.trim() : '';
                    const statusVal = container.querySelector('#cq-status-filter')?.value || 'ALL';
                    const keywordVal = container.querySelector('#cq-keyword')?.value.trim().toLowerCase() || '';

                    const startMs = startVal ? new Date(startVal).getTime() : 0;
                    const endMs = endVal ? new Date(endVal).setHours(23, 59, 59, 999) : Infinity;

                    const filtered = allInvoices.filter(inv => {
                        const t = getInvoiceTime(inv);
                        if (startMs && t < startMs) return false;
                        if (endMs && t > endMs) return false;

                        const isPaid = (inv.status || '').toUpperCase() === 'PAID';
                        if (statusVal === 'PAID' && !isPaid) return false;
                        if (statusVal === 'UNPAID' && isPaid) return false;

                        if (keywordVal) {
                            const num = String(inv.uniqueId || inv.busInvNumber || inv.id || '').toLowerCase();
                            const party = String(inv.customerName || inv.businessName || inv.clientName || '').toLowerCase();
                            if (!num.includes(keywordVal) && !party.includes(keywordVal)) return false;
                        }
                        return true;
                    });

                    saveScrollPosition(ANALYTICS_SCROLL_KEY);
                    drilldownState = {
                        type: 'CUSTOM_QUERY',
                        key: 'CUSTOM_QUERY',
                        title: `Custom Query Results (${filtered.length} matched)`,
                        invoices: filtered
                    };
                    renderDrilldownInvoices();
                    resetScrollToTop();
                });
            }

            if (resetQueryBtn) {
                resetQueryBtn.addEventListener('click', () => {
                    if (cqStart) cqStart.value = '';
                    if (cqEnd) cqEnd.value = '';
                    const statusEl = container.querySelector('#cq-status-filter');
                    if (statusEl) statusEl.value = 'ALL';
                    const keywordEl = container.querySelector('#cq-keyword');
                    if (keywordEl) keywordEl.value = '';
                });
            }

            // Attach card click handlers with scroll reset to 0
            container.querySelectorAll('.pro-grid-card').forEach(card => {
                card.addEventListener('click', () => {
                    const feat = card.getAttribute('data-feature');
                    if (feat === 'SCHEMA_ANALYZER') {
                        window.location.hash = '#/schema-analyzer';
                        return;
                    }
                    // Save scroll position of main hub before entering report
                    saveScrollPosition(ANALYTICS_SCROLL_KEY);
                    currentFeature = feat;
                    drilldownState.type = null;
                    renderView();
                    resetScrollToTop();
                });
            });

            // Hub trajectory duration selector
            container.querySelectorAll('.hub-dur-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    hubTrajectoryRange = btn.getAttribute('data-hubdur');
                    renderHubGrid();
                });
            });

            animateCounters(container);
            attachChartTooltips(container);

            // Restore scroll position when returning to main hub view
            requestAnimationFrame(() => {
                restoreScrollPosition(ANALYTICS_SCROLL_KEY, 0);
            });
        };

        // =========================================================================
        // CALCULATIVE BUSINESS INSIGHTS ENGINE SUBVIEW
        // =========================================================================
        const renderBusinessInsightsView = () => {
            container.innerHTML = `
                <div id="analytics-business-insights-root"></div>
            `;

            try {
                const now = Date.now();
                const d30 = now - (30 * 86400000);
                const ws = new CalculativeInsightsWorkspace({
                    containerId: 'analytics-business-insights-root',
                    workspaceId: workspaceId,
                    data: {
                        products,
                        categories,
                        invoices: allInvoices,
                        customers: allCustomers,
                        businesses,
                        restrictions: userRestrictions
                    },
                    currentScope: {
                        startMs: d30,
                        endMs: now,
                        label: 'All Authorized Datasets',
                        activeDays: 30,
                        txDays: allInvoices.length
                    },
                    onBack: () => {
                        currentFeature = null;
                        drilldownState.type = null;
                        renderView();
                        resetScrollToTop();
                    }
                });
                ws.render();
            } catch (err) {
                console.error('Error mounting CalculativeInsightsWorkspace in Analytics Hub:', err);
                const root = container.querySelector('#analytics-business-insights-root');
                if (root) {
                    root.innerHTML = `
                        <div style="padding:2.5rem 1.5rem; text-align:center; background:var(--bg-card, #FFFFFF); border:1px solid #E5E7EB; border-radius:12px; margin-top:1rem;">
                            <div style="width:40px; height:40px; border-radius:50%; background:#FEE2E2; color:#EF4444; display:flex; align-items:center; justify-content:center; margin:0 auto 12px auto;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                            </div>
                            <h4 style="margin:0 0 6px 0; font-size:1rem; font-weight:700; color:var(--text-primary);">Calculative Business Insights Engine</h4>
                            <p style="margin:0 0 12px 0; font-size:0.82rem; color:var(--text-secondary); max-width:480px; margin-left:auto; margin-right:auto;">
                                An error occurred while mounting the analytical engine workspace.
                            </p>
                            <code style="display:inline-block; padding:6px 12px; font-size:0.75rem; background:#F3F4F6; color:#DC2626; border-radius:6px; font-family:monospace; margin-bottom:14px;">
                                ${escapeHtml(err.message || String(err))}
                            </code>
                            <div>
                                <button type="button" class="btn btn-secondary back-to-hub-btn" style="padding:6px 14px; font-size:0.78rem; font-weight:700;">
                                    Return to Analytics Hub
                                </button>
                            </div>
                        </div>
                    `;
                    root.querySelector('.back-to-hub-btn')?.addEventListener('click', () => {
                        currentFeature = null;
                        renderView();
                    });
                }
            }
        };

        // =========================================================================
        // 2. FEATURE DETAIL SUBVIEWS
        // =========================================================================
        const renderFeatureDetail = (featureId) => {
            // Check if viewing a drill-down invoice list
            if (drilldownState.type) {
                renderDrilldownInvoices();
                return;
            }

            switch (featureId) {
                case 'DATA_VIEW':
                    renderDataOverview();
                    break;
                case 'CHART_VIEW':
                    renderAnalyticsCharts();
                    break;
                case 'DAILY_DATA':
                    renderDailyReport();
                    break;
                case 'WEEKLY_DATA':
                    renderWeeklyReport();
                    break;
                case 'MONTHLY_DATA':
                    renderMonthlyReport();
                    break;
                case 'YEARLY_DATA':
                    renderYearlyReport();
                    break;
                case 'HIGH_VALUE_PRODUCTS':
                    renderHighValueProducts();
                    break;
                case 'HIGH_VALUE_INVOICE':
                    renderHighValueInvoices();
                    break;
                case 'HIGH_VALUE_BUSINESS':
                    renderHighValueBusinesses();
                    break;
                case 'HIGH_VALUE_CLIENT':
                    renderHighValueClients();
                    break;
                case 'PROFITED_INVOICE':
                    renderProfitedInvoices();
                    break;
                case 'PROFIT_DATA':
                    renderProfitReport();
                    break;
                case 'BUSINESS_INSIGHTS':
                    renderBusinessInsightsView();
                    break;
                case 'GEO_ANALYTICS':
                    renderGeoAnalytics('flow');
                    break;
                case 'GEO_BREAKDOWN':
                    renderGeoAnalytics('breakdown');
                    break;
                default:
                    renderDataOverview();
            }
        };

        // Helper header for subviews
        const getSubHeader = (title, subtitle, rightActionsHtml = '') => `
            <div class="module-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 1.75rem; flex-wrap:wrap; gap:1rem;">
                <div style="display:flex; align-items:center; gap:0.65rem; flex-wrap:wrap;">
                    ${cameFromOverview ? `
                        <button type="button" id="btn-back-overview-from-hub" class="btn btn-secondary" style="font-weight:700; display:inline-flex; align-items:center; gap:6px; font-size:0.84rem; cursor:pointer;" onclick="if(window.navigateToRoute){window.navigateToRoute('/overview')}else{window.location.hash='#/overview'}">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg>
                            <span>Back to Overview</span>
                        </button>
                    ` : ''}
                    <button type="button" id="btn-back-hub" class="btn btn-secondary" style="font-weight:700; display:inline-flex; align-items:center; gap:6px; font-size:0.84rem; cursor:pointer;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                        <span>Back to Reports</span>
                    </button>
                    <div style="margin-left:0.5rem;">
                        <h2 style="font-size: 1.55rem; color: var(--text-primary); margin:0 0 0.2rem 0; font-weight:800; line-height:1.2;">${title}</h2>
                        <p style="color:var(--text-secondary); margin:0; font-size:0.86rem;">${subtitle}</p>
                    </div>
                </div>
                ${rightActionsHtml ? `
                    <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap;">
                        ${rightActionsHtml}
                    </div>
                ` : ''}
            </div>
        `;

        const attachBackToHub = () => {
            const btn = container.querySelector('#btn-back-hub');
            if (btn) {
                btn.addEventListener('click', () => {
                    currentFeature = null;
                    drilldownState.type = null;
                    renderView();
                    restoreScrollPosition(ANALYTICS_SCROLL_KEY, 0);
                });
            }
        };

        // -------------------------------------------------------------------------
        // FEATURE 1: DATA OVERVIEW
        // -------------------------------------------------------------------------
        const renderDataOverview = () => {
            const totalProductsCount = products.length;
            const totalCategoryCount = categories.length;
            const totalInvoicesCount = allInvoices.length;
            const businessInvoicesCount = busInvoices.length;
            const customerInvoicesCount = custInvoices.length;
            const businessProfilesCount = businesses.length;
            const clientProfilesCount = customers.filter(c => c.isClient).length;
            const regularCustomersCount = customers.filter(c => !c.isClient).length;
            
            const totalUnitsSold = allInvoices.reduce((acc, inv) => {
                const items = inv.items || [];
                return acc + items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
            }, 0);

            const grossRevenue = allInvoices.reduce((acc, inv) => acc + (Number(inv.totalPrice) || 0), 0);
            const avgOrderValue = totalInvoicesCount > 0 ? (grossRevenue / totalInvoicesCount) : 0;

            container.innerHTML = `
                ${getSubHeader('Data Overview', 'Catalog inventory, sales breakdown, and partner creation statistics')}

                <!-- Inventory Statistics -->
                <h3 style="font-size:1.1rem; color:var(--text-primary); margin-bottom:1rem; font-weight:700;">Inventory & Catalog</h3>
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:1.25rem; margin-bottom:2rem;">
                    <div class="card" style="padding:1.4rem; border-left:4px solid #009688;">
                        <div style="font-size:0.8rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Active Products</div>
                        <div style="font-size:1.85rem; font-weight:700; color:var(--text-primary); margin-top:0.35rem;">${formatNum(totalProductsCount)}</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #9C27B0;">
                        <div style="font-size:0.8rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Categories</div>
                        <div style="font-size:1.85rem; font-weight:700; color:var(--text-primary); margin-top:0.35rem;">${formatNum(totalCategoryCount)}</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #2196F3;">
                        <div style="font-size:0.8rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Total Items Sold</div>
                        <div style="font-size:1.85rem; font-weight:700; color:var(--text-primary); margin-top:0.35rem;">${formatNum(totalUnitsSold)} units</div>
                    </div>
                </div>

                <!-- Invoice Breakdown -->
                <h3 style="font-size:1.1rem; color:var(--text-primary); margin-bottom:1rem; font-weight:700;">Invoice Distribution</h3>
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:1.25rem; margin-bottom:2rem;">
                    <div class="card" style="padding:1.4rem; border-left:4px solid #2196F3;">
                        <div style="font-size:0.8rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Total Invoices</div>
                        <div style="font-size:1.85rem; font-weight:700; color:var(--text-primary); margin-top:0.35rem;">${formatNum(totalInvoicesCount)}</div>
                        <div style="font-size:0.82rem; color:var(--text-secondary); margin-top:0.35rem;">Gross: ${formatCurr(grossRevenue)}</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #FF9800;">
                        <div style="font-size:0.8rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Business Invoices</div>
                        <div style="font-size:1.85rem; font-weight:700; color:#d97706; margin-top:0.35rem;">${formatNum(businessInvoicesCount)}</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #4CAF50;">
                        <div style="font-size:0.8rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Customer Invoices</div>
                        <div style="font-size:1.85rem; font-weight:700; color:#059669; margin-top:0.35rem;">${formatNum(customerInvoicesCount)}</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #8b5cf6;">
                        <div style="font-size:0.8rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Avg Invoice Value</div>
                        <div style="font-size:1.85rem; font-weight:700; color:#7c3aed; margin-top:0.35rem;">${formatCurr(avgOrderValue)}</div>
                    </div>
                </div>

                <!-- Directory Profiles -->
                <h3 style="font-size:1.1rem; color:var(--text-primary); margin-bottom:1rem; font-weight:700;">Partner & Client Profiles</h3>
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:1.25rem;">
                    <div class="card" style="padding:1.4rem; border-left:4px solid #673AB7;">
                        <div style="font-size:0.8rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Registered Businesses</div>
                        <div style="font-size:1.85rem; font-weight:700; color:var(--text-primary); margin-top:0.35rem;">${formatNum(businessProfilesCount)}</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #E91E63;">
                        <div style="font-size:0.8rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Direct Clients</div>
                        <div style="font-size:1.85rem; font-weight:700; color:var(--text-primary); margin-top:0.35rem;">${formatNum(clientProfilesCount)}</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #00BCD4;">
                        <div style="font-size:0.8rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Customers</div>
                        <div style="font-size:1.85rem; font-weight:700; color:var(--text-primary); margin-top:0.35rem;">${formatNum(regularCustomersCount)}</div>
                    </div>
                </div>
            `;
            attachBackToHub();
        };

        // -------------------------------------------------------------------------
        // FEATURE 2: ANALYTICS & INTERACTIVE CHARTS (CHART_VIEW)
        // -------------------------------------------------------------------------
        let chartTimeframe = 'WEEK'; // 'WEEK', 'MONTH', 'YEAR'
        let chartTimeOffset = 0;

        const renderAnalyticsCharts = () => {
            // Compute range based on chartTimeframe and offset
            const startCal = new Date();
            const endCal = new Date();
            let label = '';
            let buckets = [];

            if (chartTimeframe === 'WEEK') {
                const cur = new Date();
                cur.setDate(cur.getDate() + (chartTimeOffset * 7));
                const day = cur.getDay(); // 0 is Sun
                const diff = cur.getDate() - day + (day === 0 ? -6 : 1); // Monday start
                startCal.setTime(new Date(cur.setDate(diff)).setHours(0, 0, 0, 0));
                endCal.setTime(new Date(startCal.getTime() + (6 * 24 * 60 * 60 * 1000)).setHours(23, 59, 59, 999));
                label = `${startCal.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${endCal.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
                
                const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
                buckets = days.map((d, idx) => {
                    const dayDate = new Date(startCal.getTime() + (idx * 24 * 60 * 60 * 1000));
                    return { key: d, label: d, dateStr: dayDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), sales: 0, profit: 0 };
                });
            } else if (chartTimeframe === 'MONTH') {
                const cur = new Date();
                cur.setMonth(cur.getMonth() + chartTimeOffset);
                startCal.setTime(new Date(cur.getFullYear(), cur.getMonth(), 1, 0, 0, 0, 0).getTime());
                endCal.setTime(new Date(cur.getFullYear(), cur.getMonth() + 1, 0, 23, 59, 59, 999).getTime());
                label = startCal.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

                // 4 Week intervals
                buckets = [
                    { key: 'W1', label: '1 - 7', sales: 0, profit: 0 },
                    { key: 'W2', label: '8 - 14', sales: 0, profit: 0 },
                    { key: 'W3', label: '15 - 21', sales: 0, profit: 0 },
                    { key: 'W4', label: '22 - End', sales: 0, profit: 0 }
                ];
            } else if (chartTimeframe === 'YEAR') {
                const cur = new Date();
                cur.setFullYear(cur.getFullYear() + chartTimeOffset);
                startCal.setTime(new Date(cur.getFullYear(), 0, 1, 0, 0, 0, 0).getTime());
                endCal.setTime(new Date(cur.getFullYear(), 11, 31, 23, 59, 59, 999).getTime());
                label = `${startCal.getFullYear()}`;

                const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                buckets = months.map(m => ({ key: m, label: m, sales: 0, profit: 0 }));
            }

            const periodInvoices = allInvoices.filter(inv => {
                const t = getInvoiceTime(inv);
                return t >= startCal.getTime() && t <= endCal.getTime();
            });

            // Populate buckets
            periodInvoices.forEach(inv => {
                const t = getInvoiceTime(inv);
                const invDate = new Date(t);
                const price = Number(inv.totalPrice) || 0;
                const profitData = getInvoiceProfit(inv);

                if (chartTimeframe === 'WEEK') {
                    const dayIdx = (invDate.getDay() + 6) % 7; // Mon = 0
                    if (buckets[dayIdx]) {
                        buckets[dayIdx].sales += price;
                        buckets[dayIdx].profit += profitData.profit;
                    }
                } else if (chartTimeframe === 'MONTH') {
                    const d = invDate.getDate();
                    const wIdx = d <= 7 ? 0 : d <= 14 ? 1 : d <= 21 ? 2 : 3;
                    if (buckets[wIdx]) {
                        buckets[wIdx].sales += price;
                        buckets[wIdx].profit += profitData.profit;
                    }
                } else if (chartTimeframe === 'YEAR') {
                    const mIdx = invDate.getMonth();
                    if (buckets[mIdx]) {
                        buckets[mIdx].sales += price;
                        buckets[mIdx].profit += profitData.profit;
                    }
                }
            });

            const totalPeriodSales = periodInvoices.reduce((a, b) => a + (Number(b.totalPrice) || 0), 0);
            const totalPeriodProfit = periodInvoices.reduce((a, b) => a + getInvoiceProfit(b).profit, 0);
            const receivedAmount = periodInvoices.filter(i => (i.status || '').toUpperCase() === 'PAID').reduce((a, b) => a + (Number(b.totalPrice) || 0), 0);
            const pendingAmount = periodInvoices.filter(i => (i.status || '').toUpperCase() !== 'PAID').reduce((a, b) => a + (Number(b.totalPrice) || 0), 0);
            const collectionRate = totalPeriodSales > 0 ? (receivedAmount / totalPeriodSales) * 100 : 0;
            const profitMargin = totalPeriodSales > 0 ? (totalPeriodProfit / totalPeriodSales) * 100 : 0;
            const avgOrderVal = periodInvoices.length > 0 ? (totalPeriodSales / periodInvoices.length) : 0;

            const maxBucketValue = Math.max(...buckets.map(b => b.sales), 1);

            container.innerHTML = `
                ${getSubHeader('Analytics & Trends', 'Visual graphs, collection efficiency, and period revenue comparison')}

                <!-- TIMEFRAME CONTROLS -->
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:1rem; margin-bottom:1.5rem; background:var(--bg-card); padding:0.85rem 1.25rem; border-radius:var(--radius-card); border:1px solid var(--border-color);">
                    <div style="display:flex; gap:0.4rem;">
                        <button class="btn btn-sm ${chartTimeframe === 'WEEK' ? 'btn-primary' : 'btn-secondary'}" id="btn-tf-week">Week</button>
                        <button class="btn btn-sm ${chartTimeframe === 'MONTH' ? 'btn-primary' : 'btn-secondary'}" id="btn-tf-month">Month</button>
                        <button class="btn btn-sm ${chartTimeframe === 'YEAR' ? 'btn-primary' : 'btn-secondary'}" id="btn-tf-year">Year</button>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.75rem;">
                        <button class="icon-btn" id="btn-chart-prev" style="width:34px; height:34px; border:1px solid var(--border-color); border-radius:var(--radius-md);"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"></polyline></svg></button>
                        <strong style="font-size:0.95rem; color:var(--text-primary); min-width:180px; text-align:center;">${label}</strong>
                        <button class="icon-btn" id="btn-chart-next" style="width:34px; height:34px; border:1px solid var(--border-color); border-radius:var(--radius-md);"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg></button>
                    </div>
                </div>

                <!-- KPI CARDS WITH NUMBER COUNTER ANIMATIONS -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:1.25rem; margin-bottom:2rem;">
                    <div class="card" style="padding:1.4rem; border-left:4px solid var(--primary);">
                        <div style="font-size:0.78rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Total Sales</div>
                        <div class="counter-value" data-target="${totalPeriodSales}" data-currency="true" style="font-size:1.75rem; font-weight:800; color:var(--text-primary); margin-top:0.35rem;">
                            ${formatCurr(totalPeriodSales)}
                        </div>
                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.25rem;">${periodInvoices.length} invoices</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #10b981;">
                        <div style="font-size:0.78rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Collection Rate</div>
                        <div class="counter-value" data-target="${collectionRate}" data-decimal="true" data-suffix="%" style="font-size:1.75rem; font-weight:800; color:#059669; margin-top:0.35rem;">
                            ${collectionRate.toFixed(1)}%
                        </div>
                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.25rem;">Paid: ${formatCurr(receivedAmount)}</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #8b5cf6;">
                        <div style="font-size:0.78rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Profit Margin</div>
                        <div class="counter-value" data-target="${profitMargin}" data-decimal="true" data-suffix="%" style="font-size:1.75rem; font-weight:800; color:#7c3aed; margin-top:0.35rem;">
                            ${userRestrictions.cannotSeeProfit ? '••••' : `${profitMargin.toFixed(1)}%`}
                        </div>
                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.25rem;">Net: ${userRestrictions.cannotSeeProfit ? '••••' : formatCurr(totalPeriodProfit)}</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #f59e0b;">
                        <div style="font-size:0.78rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Avg Order Value</div>
                        <div class="counter-value" data-target="${avgOrderVal}" data-currency="true" style="font-size:1.75rem; font-weight:800; color:#d97706; margin-top:0.35rem;">
                            ${formatCurr(avgOrderVal)}
                        </div>
                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.25rem;">Pending: ${formatCurr(pendingAmount)}</div>
                    </div>
                </div>

                <!-- DUAL ANIMATED CHARTS: LINE CHART & CIRCLE ALLOCATION -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap:1.25rem; margin-bottom:2rem;">
                    
                    <!-- Line Trend Chart -->
                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Period Trajectory</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Sales Wave Curve</h4>
                            </div>
                            <span style="font-size:0.78rem; font-weight:700; color:#2563eb;">${label}</span>
                        </div>
                        ${renderAnimatedLineChart(buckets.map(b => ({ label: b.label, value: b.sales })), { strokeColor: '#2563eb', height: 165 })}
                    </div>

                    <!-- Circle Ratio Chart -->
                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Settlement Mix</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Paid vs Pending Ring</h4>
                            </div>
                            <span class="badge" style="background:rgba(16,185,129,0.1); color:#059669; font-weight:800; font-size:0.75rem; padding:3px 8px; border-radius:9999px;">
                                ${collectionRate.toFixed(0)}% Settled
                            </span>
                        </div>
                        ${renderAnimatedCircleChart([
                            { label: 'Received Paid', value: receivedAmount, color: '#10b981' },
                            { label: 'Pending Payment', value: pendingAmount, color: '#f59e0b' }
                        ], {
                            centerTitle: `${formatCurr(totalPeriodSales)}`,
                            centerSubtitle: 'Period Total',
                            size: 155
                        })}
                    </div>

                </div>

                <!-- INTERACTIVE BAR CHART -->
                <div class="card" style="padding:1.75rem; border-radius:var(--radius-card); margin-bottom:2rem;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem; flex-wrap:wrap; gap:0.5rem;">
                        <h3 style="margin:0; font-size:1.15rem; font-weight:700;">Revenue Distribution</h3>
                        <div style="display:flex; gap:1rem; font-size:0.82rem;">
                            <span style="display:inline-flex; align-items:center; gap:0.4rem;">
                                <span style="width:10px; height:10px; border-radius:3px; background:var(--primary); display:inline-block;"></span>
                                Sales Revenue
                            </span>
                            <span style="display:inline-flex; align-items:center; gap:0.4rem;">
                                <span style="width:10px; height:10px; border-radius:3px; background:#8b5cf6; display:inline-block;"></span>
                                Net Profit
                            </span>
                        </div>
                    </div>

                    <div style="display:flex; align-items:flex-end; gap:1.25rem; height:220px; padding-top:20px; border-bottom:2px solid var(--border-color); overflow-x:auto;">
                        ${buckets.map(b => {
                            const salesHeight = maxBucketValue > 0 ? ((b.sales / maxBucketValue) * 160).toFixed(0) : 0;
                            const profitHeight = maxBucketValue > 0 ? ((b.profit / maxBucketValue) * 160).toFixed(0) : 0;
                            return `
                                <div style="flex:1; min-width:40px; display:flex; flex-direction:column; align-items:center; gap:0.5rem;">
                                    <div style="display:flex; align-items:flex-end; gap:4px; height:160px;">
                                        <div title="Sales: ${formatCurr(b.sales)}" style="width:16px; height:${Math.max(Number(salesHeight), 4)}px; background:linear-gradient(180deg, #ff3366, #18181B); border-radius:4px 4px 0 0; transition:height 0.3s ease;"></div>
                                        <div title="Profit: ${formatCurr(b.profit)}" style="width:16px; height:${Math.max(Number(profitHeight), 2)}px; background:linear-gradient(180deg, #a78bfa, #7c3aed); border-radius:4px 4px 0 0; transition:height 0.3s ease;"></div>
                                    </div>
                                    <div style="font-size:0.75rem; font-weight:600; color:var(--text-secondary); text-align:center; white-space:nowrap;">
                                        ${b.label}
                                        <div style="font-size:0.7rem; color:var(--text-muted); font-weight:400;">${formatCurr(b.sales)}</div>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;

            animateCounters(container);
            attachBackToHub();

            container.querySelector('#btn-tf-week')?.addEventListener('click', () => { chartTimeframe = 'WEEK'; chartTimeOffset = 0; renderAnalyticsCharts(); });
            container.querySelector('#btn-tf-month')?.addEventListener('click', () => { chartTimeframe = 'MONTH'; chartTimeOffset = 0; renderAnalyticsCharts(); });
            container.querySelector('#btn-tf-year')?.addEventListener('click', () => { chartTimeframe = 'YEAR'; chartTimeOffset = 0; renderAnalyticsCharts(); });
            container.querySelector('#btn-chart-prev')?.addEventListener('click', () => { chartTimeOffset -= 1; renderAnalyticsCharts(); });
            container.querySelector('#btn-chart-next')?.addEventListener('click', () => { chartTimeOffset += 1; renderAnalyticsCharts(); });
        };

        // -------------------------------------------------------------------------
        // FEATURE 3: DAILY BREAKDOWN (DAILY_DATA) - 1 DIALOG OPTION (4 HORIZONTAL GRID)
        // -------------------------------------------------------------------------
        const renderDailyReport = () => {
            const availableMonthsForYear = dailySelectedYear === 'ALL'
                ? availableMonths
                : (yearsMap.get(Number(dailySelectedYear)) || []);

            const weekMapForDaily = new Map();
            const dayMapForDaily = new Map();

            allInvoices.forEach(inv => {
                const h = getInvoiceHierarchy(inv);
                if (!h) return;
                if (dailySelectedYear !== 'ALL' && h.year !== Number(dailySelectedYear)) return;
                if (dailySelectedMonth !== 'ALL' && h.monthKey !== dailySelectedMonth) return;

                if (!weekMapForDaily.has(h.weekKey)) {
                    weekMapForDaily.set(h.weekKey, { key: h.weekKey, label: h.weekLabel });
                }

                if (dailySelectedWeek !== 'ALL' && h.weekKey !== dailySelectedWeek) return;

                if (!dayMapForDaily.has(h.dayKey)) {
                    dayMapForDaily.set(h.dayKey, { key: h.dayKey, label: h.dayLabel });
                }
            });

            const availableWeeksForDaily = Array.from(weekMapForDaily.values());
            const availableDaysForDaily = Array.from(dayMapForDaily.values()).sort((a, b) => b.key.localeCompare(a.key));

            // Filter invoices strictly according to hierarchical tree selections
            const dailyInvoices = allInvoices.filter(inv => {
                const h = getInvoiceHierarchy(inv);
                if (!h) return false;
                if (dailySelectedYear !== 'ALL' && h.year !== Number(dailySelectedYear)) return false;
                if (dailySelectedMonth !== 'ALL' && h.monthKey !== dailySelectedMonth) return false;
                if (dailySelectedWeek !== 'ALL' && h.weekKey !== dailySelectedWeek) return false;
                if (dailySelectedDay !== 'ALL' && h.dayKey !== dailySelectedDay) return false;
                return true;
            });

            const dayMap = new Map();

            dailyInvoices.forEach(inv => {
                const t = getInvoiceTime(inv);
                if (!t) return;
                const d = new Date(t);
                const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                
                if (!dayMap.has(dayKey)) {
                    dayMap.set(dayKey, {
                        key: dayKey,
                        timestamp: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(),
                        dateStr: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
                        shortDate: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
                        totalSales: 0,
                        totalProfit: 0,
                        invoices: [],
                        paidCount: 0,
                        itemsCount: 0
                    });
                }
                const entry = dayMap.get(dayKey);
                entry.totalSales += Number(inv.totalPrice) || 0;
                entry.totalProfit += getInvoiceProfit(inv).profit;
                entry.invoices.push(inv);
                if ((inv.status || '').toUpperCase() === 'PAID') entry.paidCount++;
                const items = inv.items || [];
                entry.itemsCount += items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
            });

            const sortedDays = Array.from(dayMap.values()).sort((a, b) => b.timestamp - a.timestamp);

            // -------------------------------------------------------------
            // OVERVIEW ANALYTICS (KPI TILES & CHARTS)
            // Stays strictly bound to date scope, unaffected by breakdown search query
            // -------------------------------------------------------------
            const totalDailyRev = sortedDays.reduce((s, d) => s + d.totalSales, 0);
            const peakDayRev = sortedDays.length > 0 ? Math.max(...sortedDays.map(d => d.totalSales)) : 0;
            const avgDayRev = sortedDays.length > 0 ? totalDailyRev / sortedDays.length : 0;
            const totalDailyInvoices = sortedDays.reduce((s, d) => s + d.invoices.length, 0);

            // Time trajectory points (chronological)
            const recentDays = sortedDays.slice(0, 10).reverse();
            const dailyTrajectory = recentDays.map(d => ({
                label: d.shortDate,
                value: d.totalSales
            }));

            // Multi-Series Layered Area Chart Data
            const layerCats = recentDays.map(d => d.shortDate);
            const layerPaidValues = recentDays.map(d => d.invoices.filter(i => (i.status || '').toUpperCase() === 'PAID').reduce((sum, inv) => sum + (Number(inv.totalPrice) || 0), 0));
            const layerUnpaidValues = recentDays.map(d => d.invoices.filter(i => (i.status || '').toUpperCase() !== 'PAID').reduce((sum, inv) => sum + (Number(inv.totalPrice) || 0), 0));
            const totalUnpaidRev = layerUnpaidValues.reduce((a, b) => a + b, 0);

            const activeMonthObj = availableMonths.find(m => m.key === dailySelectedMonth);
            const currentScopeLabel = dailySelectedDay !== 'ALL' ? dailySelectedDay : (dailySelectedWeek !== 'ALL' ? dailySelectedWeek : (dailySelectedMonth !== 'ALL' ? (activeMonthObj ? activeMonthObj.monthName : dailySelectedMonth) : (dailySelectedYear !== 'ALL' ? String(dailySelectedYear) : 'All Time')));

            container.innerHTML = `
                ${getSubHeader('Daily Report', 'Super calculative daily sales analytics, trajectory curves & transaction logs', `
                    <!-- 1 Dialog Option = 4 Horizontal Grid (Year | Month | Week | Day) with Vertical Scroll -->
                    ${renderHierarchyDialogHtml({
                        type: 'DAILY',
                        selectedYear: dailySelectedYear,
                        selectedMonth: dailySelectedMonth,
                        selectedWeek: dailySelectedWeek,
                        selectedDay: dailySelectedDay,
                        availableYears,
                        availableMonths: availableMonthsForYear,
                        availableWeeks: availableWeeksForDaily,
                        availableDays: availableDaysForDaily,
                        isOpen: isDailyHierarchyOpen
                    })}

                `)}

                <!-- 1. TOP ANALYTICAL OVERVIEW KPI TILES (UNTOUCHED BY QUERY FILTER) -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:1.25rem; margin-bottom:1.75rem;">
                    <div class="card" style="padding:1.3rem; border-left:4px solid #009688;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Total Daily Revenue</div>
                        <div class="counter-value" data-target="${totalDailyRev}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:var(--text-primary); margin-top:0.3rem;">
                            ${formatCurr(totalDailyRev)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">${totalDailyInvoices} Total Invoices (${currentScopeLabel})</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #10b981;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Peak Day Sales</div>
                        <div class="counter-value" data-target="${peakDayRev}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#059669; margin-top:0.3rem;">
                            ${formatCurr(peakDayRev)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Best Single Day Output</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #3b82f6;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Average Day Run-Rate</div>
                        <div class="counter-value" data-target="${avgDayRev}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#2563eb; margin-top:0.3rem;">
                            ${formatCurr(avgDayRev)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Across ${sortedDays.length} Active Days</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #f59e0b;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Pending Invoices</div>
                        <div class="counter-value" data-target="${totalUnpaidRev}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#d97706; margin-top:0.3rem;">
                            ${formatCurr(totalUnpaidRev)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Outstanding Receivables</div>
                    </div>
                </div>

                <!-- 2. HIGH-PRECISION CHARTS: MULTI-SERIES LAYERED AREA & TRAJECTORY DROP BARS -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap:1.25rem; margin-bottom:2rem;">
                    
                    <!-- Multi-Series Layered Area Chart -->
                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.6rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Stacked Revenue Streams</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Paid vs Pending Layer Wave</h4>
                            </div>
                            <span class="badge" style="background:rgba(0,150,136,0.1); color:#009688; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">
                                ${currentScopeLabel}
                            </span>
                        </div>
                        ${sortedDays.length > 0 ? renderLayeredAreaChart(layerCats, [
                            { label: 'Paid Revenue', color: '#10b981', values: layerPaidValues },
                            { label: 'Pending Balance', color: '#f59e0b', values: layerUnpaidValues }
                        ], { height: 180 }) : `
                            <div style="height:180px; display:flex; flex-direction:column; align-items:center; justify-content:center; color:var(--text-muted); font-size:0.88rem; background:rgba(0,0,0,0.02); border-radius:12px;">
                                <span>No invoice records found in <strong>${currentScopeLabel}</strong></span>
                                <span style="font-size:0.78rem; margin-top:4px;">Select another date scope</span>
                            </div>
                        `}
                    </div>

                    <!-- Precision Drop-Bar Trajectory Chart -->
                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.6rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Daily Trajectory Curve</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Total Daily Volume Output</h4>
                            </div>
                            <span class="badge" style="background:rgba(16,185,129,0.1); color:#059669; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">
                                Peak: ${formatCurr(peakDayRev)}
                            </span>
                        </div>
                        ${sortedDays.length > 0 ? renderAnimatedLineChart(dailyTrajectory, { strokeColor: '#009688', height: 180, dropBars: true }) : `
                            <div style="height:180px; display:flex; flex-direction:column; align-items:center; justify-content:center; color:var(--text-muted); font-size:0.88rem; background:rgba(0,0,0,0.02); border-radius:12px;">
                                <span>No activity recorded for this period</span>
                            </div>
                        `}
                    </div>

                </div>

                <!-- 3. DAILY LOG CARDS & QUERY OPTIONS -->
                <div style="margin-bottom:1rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
                    <div>
                        <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-primary); margin:0 0 0.4rem 0;">Daily Breakdown Records</h3>
                        <p style="font-size:0.85rem; color:var(--text-secondary); margin:0;">Click any card to open dedicated invoices view and deep invoice analysis</p>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.75rem;">
                        <button id="btn-toggle-daily-query" class="query-btn-toggle ${dailyQuery.isOpen ? 'active' : ''}">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
                            <span>Query options</span>
                            <span class="query-badge-counter" style="background:#2563eb; color:#fff; border-radius:9999px; font-size:0.7rem; padding:1px 6px; font-weight:800; display:none;"></span>
                        </button>
                        <span id="daily-active-records-count" style="font-size:0.84rem; color:var(--text-muted); font-weight:600;">${sortedDays.length} Active Days</span>
                    </div>
                </div>

                <!-- Collapsible Query Options Panel (Zero UI Refresh) -->
                ${renderQueryPanelHtml('daily', dailyQuery, sortedDays.length, sortedDays.length)}

                <!-- Daily Breakdown Cards Grid -->
                <div id="daily-cards-container" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1.25rem;">
                    <div id="daily-no-matches-msg" class="card" style="display:none; padding:2rem; text-align:center; color:var(--text-muted); grid-column:1/-1;">
                        No daily records match your query parameters. Try adjusting or resetting your query filters.
                    </div>
                    ${sortedDays.length === 0 ? '<div class="card" style="padding:2rem; text-align:center; color:var(--text-muted); grid-column:1/-1;">No sales activity recorded for this period.</div>' : ''}
                    ${sortedDays.map((day, idx) => `
                        <div class="card daily-card-item" data-day="${day.key}" data-invoices="${day.invoices.length}" data-items="${day.itemsCount}" data-revenue="${day.totalSales}" data-profit="${day.totalProfit}" data-timestamp="${day.timestamp}" style="padding:1.4rem; border-radius:var(--radius-card); cursor:pointer; border-left:4px solid #009688;">
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.75rem;">
                                <div>
                                    <h4 style="margin:0 0 0.25rem 0; font-size:1.15rem; color:var(--text-primary); font-weight:700;">${day.dateStr}</h4>
                                    <span style="font-size:0.8rem; color:var(--text-muted);">${day.invoices.length} Invoices • ${day.itemsCount} Items</span>
                                </div>
                                <span class="badge" style="background:rgba(0,150,136,0.1); color:#009688; font-weight:700; font-size:0.75rem;">Day #${idx + 1}</span>
                            </div>
                            <div style="margin:0.75rem 0;">
                                <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase;">Daily Revenue</div>
                                <strong style="font-size:1.45rem; color:var(--text-primary); font-weight:700;">${formatCurr(day.totalSales)}</strong>
                            </div>
                            <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid var(--border-color); padding-top:0.75rem; font-size:0.82rem;">
                                <span style="color:#059669;">Settled: <strong>${day.paidCount}/${day.invoices.length} Paid</strong></span>
                                <span style="color:var(--primary); font-weight:700; display:inline-flex; align-items:center; gap:4px;">
                                    View Invoices &rarr;
                                </span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;

            animateCounters(container);
            attachBackToHub();
            attachChartTooltips(container);

            // -------------------------------------------------------------
            // HIERARCHY DIALOG ACTIONS (1 Dialog Option Popover)
            // -------------------------------------------------------------
            const hierarchyToggleBtn = container.querySelector('#btn-toggle-daily-hierarchy');
            const hierarchyPopover = container.querySelector('#daily-hierarchy-popover');

            hierarchyToggleBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                const isOpen = hierarchyPopover.style.display !== 'none';
                hierarchyPopover.style.display = isOpen ? 'none' : 'block';
                isDailyHierarchyOpen = !isOpen;
                hierarchyToggleBtn.classList.toggle('active', !isOpen);
            });

            container.querySelector('.hierarchy-close-btn[data-type="DAILY"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                hierarchyPopover.style.display = 'none';
                isDailyHierarchyOpen = false;
                hierarchyToggleBtn?.classList.remove('active');
            });

            container.querySelector('.hierarchy-reset-all-btn[data-type="DAILY"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                dailySelectedYear = 'ALL';
                dailySelectedMonth = 'ALL';
                dailySelectedWeek = 'ALL';
                dailySelectedDay = 'ALL';
                dailyFilterMode = 'ALL';
                renderDailyReport();
            });

            container.querySelectorAll('.hierarchy-item-btn[data-type="DAILY"]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const tier = btn.getAttribute('data-tier');
                    const val = btn.getAttribute('data-val');

                    if (tier === 'year') {
                        dailySelectedYear = val === 'ALL' ? 'ALL' : Number(val);
                        dailySelectedMonth = 'ALL';
                        dailySelectedWeek = 'ALL';
                        dailySelectedDay = 'ALL';
                    } else if (tier === 'month') {
                        dailySelectedMonth = val;
                        dailySelectedWeek = 'ALL';
                        dailySelectedDay = 'ALL';
                    } else if (tier === 'week') {
                        dailySelectedWeek = val;
                        dailySelectedDay = 'ALL';
                    } else if (tier === 'day') {
                        dailySelectedDay = val;
                    }
                    dailyFilterMode = 'ALL';
                    renderDailyReport();
                });
            });



            // -------------------------------------------------------------
            // QUERY OPTIONS PANEL (In-Place Filter - Zero UI Refresh)
            // -------------------------------------------------------------
            const queryToggleBtn = container.querySelector('#btn-toggle-daily-query');
            const queryPanel = container.querySelector('#daily-query-panel');
            const queryCloseBtn = container.querySelector('#btn-close-daily-query');

            queryToggleBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                const isNowOpen = queryPanel.style.display !== 'none';
                queryPanel.style.display = isNowOpen ? 'none' : 'block';
                dailyQuery.isOpen = !isNowOpen;
                queryToggleBtn.classList.toggle('active', !isNowOpen);
            });

            queryCloseBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                queryPanel.style.display = 'none';
                dailyQuery.isOpen = false;
                queryToggleBtn?.classList.remove('active');
            });

            const applyDailyQuery = () => {
                const minInv = container.querySelector('#daily-q-min-inv')?.value.trim() || '';
                const maxInv = container.querySelector('#daily-q-max-inv')?.value.trim() || '';
                const minItems = container.querySelector('#daily-q-min-items')?.value.trim() || '';
                const maxItems = container.querySelector('#daily-q-max-items')?.value.trim() || '';
                const minRev = container.querySelector('#daily-q-min-rev')?.value.trim() || '';
                const maxRev = container.querySelector('#daily-q-max-rev')?.value.trim() || '';
                const minProfit = container.querySelector('#daily-q-min-profit')?.value.trim() || '';
                const maxProfit = container.querySelector('#daily-q-max-profit')?.value.trim() || '';
                const startDate = container.querySelector('#daily-q-start-date')?.value || '';
                const endDate = container.querySelector('#daily-q-end-date')?.value || '';

                Object.assign(dailyQuery, { minInvoices: minInv, maxInvoices: maxInv, minItems, maxItems, minRev, maxRev, minProfit, maxProfit, startDate, endDate });

                const cards = container.querySelectorAll('.daily-card-item');
                let matchCount = 0;
                const startTs = startDate ? new Date(startDate).getTime() : 0;
                const endTs = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : 0;

                cards.forEach(card => {
                    const invCount = Number(card.getAttribute('data-invoices')) || 0;
                    const itemsCount = Number(card.getAttribute('data-items')) || 0;
                    const rev = Number(card.getAttribute('data-revenue')) || 0;
                    const profit = Number(card.getAttribute('data-profit')) || 0;
                    const ts = Number(card.getAttribute('data-timestamp')) || 0;

                    let match = true;
                    if (minInv !== '' && invCount < Number(minInv)) match = false;
                    if (maxInv !== '' && invCount > Number(maxInv)) match = false;
                    if (minItems !== '' && itemsCount < Number(minItems)) match = false;
                    if (maxItems !== '' && itemsCount > Number(maxItems)) match = false;
                    if (minRev !== '' && rev < Number(minRev)) match = false;
                    if (maxRev !== '' && rev > Number(maxRev)) match = false;
                    if (minProfit !== '' && profit < Number(minProfit)) match = false;
                    if (maxProfit !== '' && profit > Number(maxProfit)) match = false;
                    if (startTs > 0 && ts < startTs) match = false;
                    if (endTs > 0 && ts > endTs) match = false;

                    card.style.display = match ? '' : 'none';
                    if (match) matchCount++;
                });

                const activeFilterCount = [minInv || maxInv, minItems || maxItems, minRev || maxRev, minProfit || maxProfit, startDate || endDate].filter(Boolean).length;

                const matchCountEl = container.querySelector('#daily-q-matching-count');
                if (matchCountEl) matchCountEl.textContent = matchCount;

                const badgeEl = container.querySelector('#daily-q-active-badge');
                if (badgeEl) badgeEl.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';

                const recCountEl = container.querySelector('#daily-active-records-count');
                if (recCountEl) recCountEl.textContent = `${matchCount} Active Days`;

                const btnBadge = container.querySelector('#btn-toggle-daily-query .query-badge-counter');
                if (btnBadge) {
                    btnBadge.textContent = activeFilterCount;
                    btnBadge.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';
                }

                const noMatchEl = container.querySelector('#daily-no-matches-msg');
                if (noMatchEl) noMatchEl.style.display = matchCount === 0 ? 'block' : 'none';
            };

            container.querySelector('#btn-apply-daily-query')?.addEventListener('click', (e) => {
                e.stopPropagation();
                applyDailyQuery();
            });

            queryPanel?.querySelectorAll('input').forEach(inp => {
                inp.addEventListener('input', applyDailyQuery);
            });

            container.querySelector('#btn-reset-daily-query')?.addEventListener('click', (e) => {
                e.stopPropagation();
                queryPanel.querySelectorAll('input').forEach(inp => { inp.value = ''; });
                Object.assign(dailyQuery, { minInvoices: '', maxInvoices: '', minItems: '', maxItems: '', minRev: '', maxRev: '', minProfit: '', maxProfit: '', startDate: '', endDate: '' });

                const cards = container.querySelectorAll('.daily-card-item');
                cards.forEach(card => card.style.display = '');

                const matchCountEl = container.querySelector('#daily-q-matching-count');
                if (matchCountEl) matchCountEl.textContent = cards.length;

                const badgeEl = container.querySelector('#daily-q-active-badge');
                if (badgeEl) badgeEl.style.display = 'none';

                const recCountEl = container.querySelector('#daily-active-records-count');
                if (recCountEl) recCountEl.textContent = `${cards.length} Active Days`;

                const btnBadge = container.querySelector('#btn-toggle-daily-query .query-badge-counter');
                if (btnBadge) btnBadge.style.display = 'none';

                const noMatchEl = container.querySelector('#daily-no-matches-msg');
                if (noMatchEl) noMatchEl.style.display = 'none';
            });

            // Initial query filter sync without UI refresh
            const hasPreExistingDailyQuery = Boolean(dailyQuery.minInvoices || dailyQuery.maxInvoices || dailyQuery.minItems || dailyQuery.maxItems || dailyQuery.minRev || dailyQuery.maxRev || dailyQuery.minProfit || dailyQuery.maxProfit || dailyQuery.startDate || dailyQuery.endDate);
            if (hasPreExistingDailyQuery) {
                applyDailyQuery();
            }

            // Day card click -> Save scroll & reset scroll to top 0 for drilldown
            container.querySelectorAll('.daily-card-item').forEach(el => {
                el.addEventListener('click', () => {
                    const key = el.getAttribute('data-day');
                    const day = dayMap.get(key);
                    if (day) {
                        saveScrollPosition('analytics_report_DAILY_DATA');
                        drilldownState = {
                            type: 'DAY',
                            key: key,
                            title: `Daily Invoices: ${day.dateStr}`,
                            invoices: day.invoices
                        };
                        renderDrilldownInvoices();
                        resetScrollToTop();
                    }
                });
            });

            requestAnimationFrame(() => {
                restoreScrollPosition('analytics_report_DAILY_DATA', 0);
            });
        };


        // FEATURE 4: WEEKLY SALES (WEEKLY_DATA) - 1 DIALOG OPTION (3 HORIZONTAL GRID)
        // -------------------------------------------------------------------------
        const renderWeeklyReport = () => {
            const weekMap = new Map();

            // 3-Grid Hierarchy Options
            const availableMonthsForWeekly = weeklySelectedYear === 'ALL'
                ? availableMonths
                : (yearsMap.get(Number(weeklySelectedYear)) || []);

            const weekMapForWeekly = new Map();
            allInvoices.forEach(inv => {
                const h = getInvoiceHierarchy(inv);
                if (!h) return;
                if (weeklySelectedYear !== 'ALL' && h.year !== Number(weeklySelectedYear)) return;
                if (weeklySelectedMonth !== 'ALL' && h.monthKey !== weeklySelectedMonth) return;
                if (!weekMapForWeekly.has(h.weekKey)) {
                    weekMapForWeekly.set(h.weekKey, { key: h.weekKey, label: h.weekLabel });
                }
            });
            const availableWeeksForWeekly = Array.from(weekMapForWeekly.values());

            allInvoices.forEach(inv => {
                const h = getInvoiceHierarchy(inv);
                if (!h) return;

                if (weeklySelectedYear !== 'ALL' && h.year !== Number(weeklySelectedYear)) return;
                if (weeklySelectedMonth !== 'ALL' && h.monthKey !== weeklySelectedMonth) return;
                if (weeklySelectedWeek !== 'ALL' && h.weekKey !== weeklySelectedWeek) return;

                if (!weekMap.has(h.weekKey)) {
                    weekMap.set(h.weekKey, {
                        key: h.weekKey,
                        timestamp: h.timestamp,
                        label: h.weekLabel,
                        shortLabel: h.weekLabel.split(' ')[0],
                        totalSales: 0,
                        totalProfit: 0,
                        itemsCount: 0,
                        invoices: []
                    });
                }
                const entry = weekMap.get(h.weekKey);
                entry.totalSales += Number(inv.totalPrice) || 0;
                entry.totalProfit += getInvoiceProfit(inv).profit;
                entry.invoices.push(inv);
                const items = inv.items || [];
                entry.itemsCount += items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
            });

            const sortedWeeks = Array.from(weekMap.values()).sort((a, b) => b.timestamp - a.timestamp);

            // -------------------------------------------------------------
            // OVERVIEW ANALYTICS (UNTOUCHED BY QUERY FILTER)
            // -------------------------------------------------------------
            const totalWeeklyRev = sortedWeeks.reduce((s, w) => s + w.totalSales, 0);
            const peakWeekRev = sortedWeeks.length > 0 ? Math.max(...sortedWeeks.map(w => w.totalSales)) : 0;
            const avgWeekRev = sortedWeeks.length > 0 ? totalWeeklyRev / sortedWeeks.length : 0;
            const totalWeeklyInvoices = sortedWeeks.reduce((s, w) => s + w.invoices.length, 0);

            let chartWeekCount = 8;
            if (weeklyDurationRange === '4W') chartWeekCount = 4;
            else if (weeklyDurationRange === '8W') chartWeekCount = 8;
            else if (weeklyDurationRange === '12W') chartWeekCount = 12;
            else if (weeklyDurationRange === 'ALL') chartWeekCount = sortedWeeks.length || 8;

            const recentWeeks = sortedWeeks.slice(0, chartWeekCount).reverse();
            const weeklyTrajectory = recentWeeks.map(w => ({
                label: w.shortLabel,
                value: w.totalSales
            }));

            const weekLayerCats = recentWeeks.map(w => w.shortLabel);
            const weekPaidValues = recentWeeks.map(w => w.invoices.filter(i => (i.status || '').toUpperCase() === 'PAID').reduce((sum, inv) => sum + (Number(inv.totalPrice) || 0), 0));
            const weekUnpaidValues = recentWeeks.map(w => w.invoices.filter(i => (i.status || '').toUpperCase() !== 'PAID').reduce((sum, inv) => sum + (Number(inv.totalPrice) || 0), 0));

            container.innerHTML = `
                ${getSubHeader('Weekly Sales', 'Super calculative weekly revenue cadence, trajectory waves & individual weekly logs', `
                    <!-- 1 Dialog Option = 3 Horizontal Grid (Year | Month | Week) with Vertical Scroll -->
                    ${renderHierarchyDialogHtml({
                        type: 'WEEKLY',
                        selectedYear: weeklySelectedYear,
                        selectedMonth: weeklySelectedMonth,
                        selectedWeek: weeklySelectedWeek,
                        availableYears,
                        availableMonths: availableMonthsForWeekly,
                        availableWeeks: availableWeeksForWeekly,
                        isOpen: isWeeklyHierarchyOpen
                    })}

                `)}

                <!-- 1. TOP ANALYTICAL OVERVIEW KPI TILES -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:1.25rem; margin-bottom:1.75rem;">
                    <div class="card" style="padding:1.3rem; border-left:4px solid #3b82f6;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Total Weekly Revenue</div>
                        <div class="counter-value" data-target="${totalWeeklyRev}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:var(--text-primary); margin-top:0.3rem;">
                            ${formatCurr(totalWeeklyRev)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">${totalWeeklyInvoices} Invoices Total</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #10b981;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Peak Week Output</div>
                        <div class="counter-value" data-target="${peakWeekRev}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#059669; margin-top:0.3rem;">
                            ${formatCurr(peakWeekRev)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Highest Single Week Gross</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #8b5cf6;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Weekly Average</div>
                        <div class="counter-value" data-target="${avgWeekRev}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#7c3aed; margin-top:0.3rem;">
                            ${formatCurr(avgWeekRev)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Across ${sortedWeeks.length} Active Weeks</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #f59e0b;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Receivables Cadence</div>
                        <div class="counter-value" data-target="${sortedWeeks.reduce((s, w) => s + w.invoices.filter(i => (i.status || '').toUpperCase() !== 'PAID').reduce((sum, inv) => sum + (Number(inv.totalPrice) || 0), 0), 0)}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#d97706; margin-top:0.3rem;">
                            ${formatCurr(sortedWeeks.reduce((s, w) => s + w.invoices.filter(i => (i.status || '').toUpperCase() !== 'PAID').reduce((sum, inv) => sum + (Number(inv.totalPrice) || 0), 0), 0))}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Pending Week Settlements</div>
                    </div>
                </div>

                <!-- 2. CHARTS -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap:1.25rem; margin-bottom:2rem;">
                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Weekly Flow Cadence</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Settled vs Pending Wave</h4>
                            </div>
                            <span class="badge" style="background:rgba(59,130,246,0.1); color:#3b82f6; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">
                                Cadence Window
                            </span>
                        </div>
                        ${sortedWeeks.length > 0 ? renderLayeredAreaChart(weekLayerCats, [
                            { label: 'Settled Paid', color: '#10b981', values: weekPaidValues },
                            { label: 'Pending Balance', color: '#f59e0b', values: weekUnpaidValues }
                        ], { height: 180 }) : '<div style="height:180px; display:flex; align-items:center; justify-content:center; color:var(--text-muted);">No records in period</div>'}
                    </div>

                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Weekly Trend Line</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Total Weekly Volume Output</h4>
                            </div>
                            <span class="badge" style="background:rgba(16,185,129,0.1); color:#059669; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">
                                Peak: ${formatCurr(peakWeekRev)}
                            </span>
                        </div>
                        ${sortedWeeks.length > 0 ? renderAnimatedLineChart(weeklyTrajectory, { strokeColor: '#3b82f6', height: 180, dropBars: true }) : '<div style="height:180px; display:flex; align-items:center; justify-content:center; color:var(--text-muted);">No records in period</div>'}
                    </div>
                </div>

                <!-- 3. WEEKLY BREAKDOWN CARDS & QUERY OPTIONS -->
                <div style="margin-bottom:1rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
                    <div>
                        <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-primary); margin:0 0 0.4rem 0;">Weekly Breakdown Records</h3>
                        <p style="font-size:0.85rem; color:var(--text-secondary); margin:0;">Click any card to inspect all individual invoices in that calendar week</p>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.75rem;">
                        <button id="btn-toggle-weekly-query" class="query-btn-toggle ${weeklyQuery.isOpen ? 'active' : ''}">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
                            <span>Query options</span>
                            <span class="query-badge-counter" style="background:#2563eb; color:#fff; border-radius:9999px; font-size:0.7rem; padding:1px 6px; font-weight:800; display:none;"></span>
                        </button>
                        <span id="weekly-active-records-count" style="font-size:0.84rem; color:var(--text-muted); font-weight:600;">${sortedWeeks.length} Active Weeks</span>
                    </div>
                </div>

                <!-- Collapsible Query Options Panel (Zero UI Refresh) -->
                ${renderQueryPanelHtml('weekly', weeklyQuery, sortedWeeks.length, sortedWeeks.length)}

                <!-- Cards Grid -->
                <div id="weekly-cards-container" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1.25rem;">
                    <div id="weekly-no-matches-msg" class="card" style="display:none; padding:2rem; text-align:center; color:var(--text-muted); grid-column:1/-1;">
                        No weekly records match your query parameters. Try adjusting or resetting your query filters.
                    </div>
                    ${sortedWeeks.length === 0 ? '<div class="card" style="padding:2rem; text-align:center; color:var(--text-muted); grid-column:1/-1;">No sales activity recorded for this period.</div>' : ''}
                    ${sortedWeeks.map((week, idx) => `
                        <div class="card weekly-card-item" data-week="${week.key}" data-invoices="${week.invoices.length}" data-items="${week.itemsCount}" data-revenue="${week.totalSales}" data-profit="${week.totalProfit}" data-timestamp="${week.timestamp}" style="padding:1.4rem; border-radius:var(--radius-card); cursor:pointer; border-left:4px solid #3b82f6;">
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.75rem;">
                                <div>
                                    <h4 style="margin:0 0 0.25rem 0; font-size:1.15rem; color:var(--text-primary); font-weight:700;">${week.label}</h4>
                                    <span style="font-size:0.8rem; color:var(--text-muted);">${week.invoices.length} Invoices • ${week.itemsCount} Items</span>
                                </div>
                                <span class="badge" style="background:rgba(59,130,246,0.1); color:#3b82f6; font-weight:700; font-size:0.75rem;">Week #${idx + 1}</span>
                            </div>
                            <div style="margin:0.75rem 0;">
                                <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase;">Weekly Revenue</div>
                                <strong style="font-size:1.45rem; color:var(--text-primary); font-weight:700;">${formatCurr(week.totalSales)}</strong>
                            </div>
                            <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid var(--border-color); padding-top:0.75rem; font-size:0.82rem;">
                                <span style="color:#059669;">Settled: <strong>${week.invoices.filter(i => (i.status || '').toUpperCase() === 'PAID').length}/${week.invoices.length} Paid</strong></span>
                                <span style="color:var(--primary); font-weight:700; display:inline-flex; align-items:center; gap:4px;">
                                    View Invoices &rarr;
                                </span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;

            animateCounters(container);
            attachBackToHub();
            attachChartTooltips(container);

            // Hierarchy Dialog actions
            const hierarchyToggleBtn = container.querySelector('#btn-toggle-weekly-hierarchy');
            const hierarchyPopover = container.querySelector('#weekly-hierarchy-popover');

            hierarchyToggleBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                const isOpen = hierarchyPopover.style.display !== 'none';
                hierarchyPopover.style.display = isOpen ? 'none' : 'block';
                isWeeklyHierarchyOpen = !isOpen;
                hierarchyToggleBtn.classList.toggle('active', !isOpen);
            });

            container.querySelector('.hierarchy-close-btn[data-type="WEEKLY"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                hierarchyPopover.style.display = 'none';
                isWeeklyHierarchyOpen = false;
                hierarchyToggleBtn?.classList.remove('active');
            });

            container.querySelector('.hierarchy-reset-all-btn[data-type="WEEKLY"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                weeklySelectedYear = 'ALL';
                weeklySelectedMonth = 'ALL';
                weeklySelectedWeek = 'ALL';
                weeklyDurationRange = 'ALL';
                renderWeeklyReport();
            });

            container.querySelectorAll('.hierarchy-item-btn[data-type="WEEKLY"]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const tier = btn.getAttribute('data-tier');
                    const val = btn.getAttribute('data-val');

                    if (tier === 'year') {
                        weeklySelectedYear = val === 'ALL' ? 'ALL' : Number(val);
                        weeklySelectedMonth = 'ALL';
                        weeklySelectedWeek = 'ALL';
                    } else if (tier === 'month') {
                        weeklySelectedMonth = val;
                        weeklySelectedWeek = 'ALL';
                    } else if (tier === 'week') {
                        weeklySelectedWeek = val;
                    }
                    weeklyDurationRange = 'ALL';
                    renderWeeklyReport();
                });
            });



            // Query options in-place filter
            const queryToggleBtn = container.querySelector('#btn-toggle-weekly-query');
            const queryPanel = container.querySelector('#weekly-query-panel');
            const queryCloseBtn = container.querySelector('#btn-close-weekly-query');

            queryToggleBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                const isNowOpen = queryPanel.style.display !== 'none';
                queryPanel.style.display = isNowOpen ? 'none' : 'block';
                weeklyQuery.isOpen = !isNowOpen;
                queryToggleBtn.classList.toggle('active', !isNowOpen);
            });

            queryCloseBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                queryPanel.style.display = 'none';
                weeklyQuery.isOpen = false;
                queryToggleBtn?.classList.remove('active');
            });

            const applyWeeklyQuery = () => {
                const minInv = container.querySelector('#weekly-q-min-inv')?.value.trim() || '';
                const maxInv = container.querySelector('#weekly-q-max-inv')?.value.trim() || '';
                const minItems = container.querySelector('#weekly-q-min-items')?.value.trim() || '';
                const maxItems = container.querySelector('#weekly-q-max-items')?.value.trim() || '';
                const minRev = container.querySelector('#weekly-q-min-rev')?.value.trim() || '';
                const maxRev = container.querySelector('#weekly-q-max-rev')?.value.trim() || '';
                const minProfit = container.querySelector('#weekly-q-min-profit')?.value.trim() || '';
                const maxProfit = container.querySelector('#weekly-q-max-profit')?.value.trim() || '';
                const startDate = container.querySelector('#weekly-q-start-date')?.value || '';
                const endDate = container.querySelector('#weekly-q-end-date')?.value || '';

                Object.assign(weeklyQuery, { minInvoices: minInv, maxInvoices: maxInv, minItems, maxItems, minRev, maxRev, minProfit, maxProfit, startDate, endDate });

                const cards = container.querySelectorAll('.weekly-card-item');
                let matchCount = 0;
                const startTs = startDate ? new Date(startDate).getTime() : 0;
                const endTs = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : 0;

                cards.forEach(card => {
                    const invCount = Number(card.getAttribute('data-invoices')) || 0;
                    const itemsCount = Number(card.getAttribute('data-items')) || 0;
                    const rev = Number(card.getAttribute('data-revenue')) || 0;
                    const profit = Number(card.getAttribute('data-profit')) || 0;
                    const ts = Number(card.getAttribute('data-timestamp')) || 0;

                    let match = true;
                    if (minInv !== '' && invCount < Number(minInv)) match = false;
                    if (maxInv !== '' && invCount > Number(maxInv)) match = false;
                    if (minItems !== '' && itemsCount < Number(minItems)) match = false;
                    if (maxItems !== '' && itemsCount > Number(maxItems)) match = false;
                    if (minRev !== '' && rev < Number(minRev)) match = false;
                    if (maxRev !== '' && rev > Number(maxRev)) match = false;
                    if (minProfit !== '' && profit < Number(minProfit)) match = false;
                    if (maxProfit !== '' && profit > Number(maxProfit)) match = false;
                    if (startTs > 0 && ts < startTs) match = false;
                    if (endTs > 0 && ts > endTs) match = false;

                    card.style.display = match ? '' : 'none';
                    if (match) matchCount++;
                });

                const activeFilterCount = [minInv || maxInv, minItems || maxItems, minRev || maxRev, minProfit || maxProfit, startDate || endDate].filter(Boolean).length;

                const matchCountEl = container.querySelector('#weekly-q-matching-count');
                if (matchCountEl) matchCountEl.textContent = matchCount;

                const badgeEl = container.querySelector('#weekly-q-active-badge');
                if (badgeEl) badgeEl.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';

                const recCountEl = container.querySelector('#weekly-active-records-count');
                if (recCountEl) recCountEl.textContent = `${matchCount} Active Weeks`;

                const btnBadge = container.querySelector('#btn-toggle-weekly-query .query-badge-counter');
                if (btnBadge) {
                    btnBadge.textContent = activeFilterCount;
                    btnBadge.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';
                }

                const noMatchEl = container.querySelector('#weekly-no-matches-msg');
                if (noMatchEl) noMatchEl.style.display = matchCount === 0 ? 'block' : 'none';
            };

            container.querySelector('#btn-apply-weekly-query')?.addEventListener('click', (e) => {
                e.stopPropagation();
                applyWeeklyQuery();
            });

            queryPanel?.querySelectorAll('input').forEach(inp => {
                inp.addEventListener('input', applyWeeklyQuery);
            });

            container.querySelector('#btn-reset-weekly-query')?.addEventListener('click', (e) => {
                e.stopPropagation();
                queryPanel.querySelectorAll('input').forEach(inp => { inp.value = ''; });
                Object.assign(weeklyQuery, { minInvoices: '', maxInvoices: '', minItems: '', maxItems: '', minRev: '', maxRev: '', minProfit: '', maxProfit: '', startDate: '', endDate: '' });

                const cards = container.querySelectorAll('.weekly-card-item');
                cards.forEach(card => card.style.display = '');

                const matchCountEl = container.querySelector('#weekly-q-matching-count');
                if (matchCountEl) matchCountEl.textContent = cards.length;

                const badgeEl = container.querySelector('#weekly-q-active-badge');
                if (badgeEl) badgeEl.style.display = 'none';

                const recCountEl = container.querySelector('#weekly-active-records-count');
                if (recCountEl) recCountEl.textContent = `${cards.length} Active Weeks`;

                const btnBadge = container.querySelector('#btn-toggle-weekly-query .query-badge-counter');
                if (btnBadge) btnBadge.style.display = 'none';

                const noMatchEl = container.querySelector('#weekly-no-matches-msg');
                if (noMatchEl) noMatchEl.style.display = 'none';
            });

            const hasPreExistingWeeklyQuery = Boolean(weeklyQuery.minInvoices || weeklyQuery.maxInvoices || weeklyQuery.minItems || weeklyQuery.maxItems || weeklyQuery.minRev || weeklyQuery.maxRev || weeklyQuery.minProfit || weeklyQuery.maxProfit || weeklyQuery.startDate || weeklyQuery.endDate);
            if (hasPreExistingWeeklyQuery) {
                applyWeeklyQuery();
            }

            container.querySelectorAll('.weekly-card-item').forEach(el => {
                el.addEventListener('click', () => {
                    const key = el.getAttribute('data-week');
                    const week = weekMap.get(key);
                    if (week) {
                        saveScrollPosition('analytics_report_WEEKLY_DATA');
                        drilldownState = {
                            type: 'WEEK',
                            key: key,
                            title: `Weekly Invoices: ${week.label}`,
                            invoices: week.invoices
                        };
                        renderDrilldownInvoices();
                        resetScrollToTop();
                    }
                });
            });

            requestAnimationFrame(() => {
                restoreScrollPosition('analytics_report_WEEKLY_DATA', 0);
            });
        };


        // FEATURE 5: MONTHLY SALES (MONTHLY_DATA) - 1 DIALOG OPTION (2 HORIZONTAL GRID)
        // -------------------------------------------------------------------------
        const renderMonthlyReport = () => {
            const monthMap = new Map();

            // 2-Grid Hierarchy Options
            const availableMonthsForMonthly = monthlySelectedYear === 'ALL'
                ? availableMonths
                : (yearsMap.get(Number(monthlySelectedYear)) || []);

            allInvoices.forEach(inv => {
                const h = getInvoiceHierarchy(inv);
                if (!h) return;

                if (monthlySelectedYear !== 'ALL' && h.year !== Number(monthlySelectedYear)) return;
                if (monthlySelectedMonth !== 'ALL' && h.monthKey !== monthlySelectedMonth) return;

                if (!monthMap.has(h.monthKey)) {
                    monthMap.set(h.monthKey, {
                        key: h.monthKey,
                        timestamp: new Date(h.year, h.month, 1).getTime(),
                        label: `${h.fullMonthName} ${h.year}`,
                        shortLabel: `${h.monthName} '${String(h.year).slice(-2)}`,
                        totalSales: 0,
                        totalProfit: 0,
                        itemsCount: 0,
                        received: 0,
                        pending: 0,
                        invoices: []
                    });
                }
                const entry = monthMap.get(h.monthKey);
                const price = Number(inv.totalPrice) || 0;
                entry.totalSales += price;
                entry.totalProfit += getInvoiceProfit(inv).profit;
                const items = inv.items || [];
                entry.itemsCount += items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
                if ((inv.status || '').toUpperCase() === 'PAID') entry.received += price;
                else entry.pending += price;
                entry.invoices.push(inv);
            });

            const sortedMonths = Array.from(monthMap.values()).sort((a, b) => b.timestamp - a.timestamp);

            // -------------------------------------------------------------
            // OVERVIEW ANALYTICS (UNTOUCHED BY QUERY FILTER)
            // -------------------------------------------------------------
            const totalMonthlyRev = sortedMonths.reduce((s, m) => s + m.totalSales, 0);
            const peakMonthRev = sortedMonths.length > 0 ? Math.max(...sortedMonths.map(m => m.totalSales)) : 0;
            const avgMonthRev = sortedMonths.length > 0 ? totalMonthlyRev / sortedMonths.length : 0;
            const totalMonthlyInvoices = sortedMonths.reduce((s, m) => s + m.invoices.length, 0);
            const totalMonthlyReceived = sortedMonths.reduce((s, m) => s + m.received, 0);
            const settlementRatio = totalMonthlyRev > 0 ? (totalMonthlyReceived / totalMonthlyRev) * 100 : 0;

            let chartMonthCount = 6;
            if (monthlyDurationRange === '3M') chartMonthCount = 3;
            else if (monthlyDurationRange === '6M') chartMonthCount = 6;
            else if (monthlyDurationRange === '1Y') chartMonthCount = 12;
            else if (monthlyDurationRange === 'ALL') chartMonthCount = sortedMonths.length || 6;

            const recentMonths = sortedMonths.slice(0, chartMonthCount).reverse();
            const monthlyTrajectory = recentMonths.map(m => ({
                label: m.shortLabel,
                value: m.totalSales
            }));

            const monthLayerCats = recentMonths.map(m => m.shortLabel);
            const monthPaidValues = recentMonths.map(m => m.received);
            const monthPendingValues = recentMonths.map(m => m.pending);

            container.innerHTML = `
                ${getSubHeader('Monthly Sales', 'Super calculative monthly financial performance, settlement ratios & detailed month logs', `
                    <!-- 1 Dialog Option = 2 Horizontal Grid (Year | Month) with Vertical Scroll -->
                    ${renderHierarchyDialogHtml({
                        type: 'MONTHLY',
                        selectedYear: monthlySelectedYear,
                        selectedMonth: monthlySelectedMonth,
                        availableYears,
                        availableMonths: availableMonthsForMonthly,
                        isOpen: isMonthlyHierarchyOpen
                    })}

                `)}

                <!-- 1. TOP ANALYTICAL OVERVIEW KPI TILES -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:1.25rem; margin-bottom:1.75rem;">
                    <div class="card" style="padding:1.3rem; border-left:4px solid #FF9800;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Total Invoiced</div>
                        <div class="counter-value" data-target="${totalMonthlyRev}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:var(--text-primary); margin-top:0.3rem;">
                            ${formatCurr(totalMonthlyRev)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">${totalMonthlyInvoices} Invoices Total</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #10b981;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Peak Month Output</div>
                        <div class="counter-value" data-target="${peakMonthRev}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#059669; margin-top:0.3rem;">
                            ${formatCurr(peakMonthRev)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Highest Gross Month</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #3b82f6;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Monthly Average</div>
                        <div class="counter-value" data-target="${avgMonthRev}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#2563eb; margin-top:0.3rem;">
                            ${formatCurr(avgMonthRev)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Across ${sortedMonths.length} Active Months</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #8b5cf6;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Settlement Mix</div>
                        <div class="counter-value" data-target="${settlementRatio}" data-decimal="true" data-suffix="%" style="font-size:1.65rem; font-weight:800; color:#7c3aed; margin-top:0.3rem;">
                            ${settlementRatio.toFixed(1)}%
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Cumulative Paid Ratio</div>
                    </div>
                </div>

                <!-- 2. CHARTS -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap:1.25rem; margin-bottom:2rem;">
                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Monthly Inflow Streams</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Settled vs Pending Wave</h4>
                            </div>
                            <span class="badge" style="background:rgba(255,152,0,0.1); color:#FF9800; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">
                                Macro Window
                            </span>
                        </div>
                        ${sortedMonths.length > 0 ? renderLayeredAreaChart(monthLayerCats, [
                            { label: 'Settled Paid', color: '#10b981', values: monthPaidValues },
                            { label: 'Pending Receivables', color: '#f59e0b', values: monthPendingValues }
                        ], { height: 180 }) : '<div style="height:180px; display:flex; align-items:center; justify-content:center; color:var(--text-muted);">No records in period</div>'}
                    </div>

                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Macro Trajectory</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Gross Sales Movement</h4>
                            </div>
                            <span class="badge" style="background:rgba(16,185,129,0.1); color:#059669; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">
                                Peak: ${formatCurr(peakMonthRev)}
                            </span>
                        </div>
                        ${sortedMonths.length > 0 ? renderAnimatedLineChart(monthlyTrajectory, { strokeColor: '#FF9800', height: 180, dropBars: true }) : '<div style="height:180px; display:flex; align-items:center; justify-content:center; color:var(--text-muted);">No records in period</div>'}
                    </div>
                </div>

                <!-- 3. MONTHLY BREAKDOWN CARDS & QUERY OPTIONS -->
                <div style="margin-bottom:1rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
                    <div>
                        <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-primary); margin:0 0 0.4rem 0;">Monthly Performance Cards</h3>
                        <p style="font-size:0.85rem; color:var(--text-secondary); margin:0;">Click any month to inspect all individual invoices and customer records</p>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.75rem;">
                        <button id="btn-toggle-monthly-query" class="query-btn-toggle ${monthlyQuery.isOpen ? 'active' : ''}">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
                            <span>Query options</span>
                            <span class="query-badge-counter" style="background:#2563eb; color:#fff; border-radius:9999px; font-size:0.7rem; padding:1px 6px; font-weight:800; display:none;"></span>
                        </button>
                        <span id="monthly-active-records-count" style="font-size:0.84rem; color:var(--text-muted); font-weight:600;">${sortedMonths.length} Active Months</span>
                    </div>
                </div>

                <!-- Collapsible Query Options Panel (Zero UI Refresh) -->
                ${renderQueryPanelHtml('monthly', monthlyQuery, sortedMonths.length, sortedMonths.length)}

                <!-- Cards Grid -->
                <div id="monthly-cards-container" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1.25rem;">
                    <div id="monthly-no-matches-msg" class="card" style="display:none; padding:2rem; text-align:center; color:var(--text-muted); grid-column:1/-1;">
                        No monthly records match your query parameters. Try adjusting or resetting your query filters.
                    </div>
                    ${sortedMonths.length === 0 ? '<div class="card" style="padding:2rem; text-align:center; color:var(--text-muted); grid-column:1/-1;">No sales data available.</div>' : ''}
                    ${sortedMonths.map((month) => `
                        <div class="card monthly-card-item" data-month="${month.key}" data-invoices="${month.invoices.length}" data-items="${month.itemsCount}" data-revenue="${month.totalSales}" data-profit="${month.totalProfit}" data-timestamp="${month.timestamp}" style="padding:1.4rem; border-radius:var(--radius-card); cursor:pointer; border-left:4px solid #FF9800;">
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.75rem;">
                                <div>
                                    <h4 style="margin:0 0 0.25rem 0; font-size:1.15rem; color:var(--text-primary); font-weight:700;">${month.label}</h4>
                                    <span style="font-size:0.8rem; color:var(--text-muted);">${month.invoices.length} Invoices • ${month.itemsCount} Items</span>
                                </div>
                            </div>
                            <div style="margin:0.75rem 0;">
                                <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase;">Total Invoiced</div>
                                <strong style="font-size:1.45rem; color:var(--text-primary); font-weight:700;">${formatCurr(month.totalSales)}</strong>
                            </div>
                            <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid var(--border-color); padding-top:0.75rem; font-size:0.82rem;">
                                <span style="color:#059669;">Paid: <strong>${formatCurr(month.received)}</strong></span>
                                <span style="color:#d97706;">Pending: <strong>${formatCurr(month.pending)}</strong></span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;

            animateCounters(container);
            attachBackToHub();
            attachChartTooltips(container);

            // Hierarchy Dialog actions
            const hierarchyToggleBtn = container.querySelector('#btn-toggle-monthly-hierarchy');
            const hierarchyPopover = container.querySelector('#monthly-hierarchy-popover');

            hierarchyToggleBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                const isOpen = hierarchyPopover.style.display !== 'none';
                hierarchyPopover.style.display = isOpen ? 'none' : 'block';
                isMonthlyHierarchyOpen = !isOpen;
                hierarchyToggleBtn.classList.toggle('active', !isOpen);
            });

            container.querySelector('.hierarchy-close-btn[data-type="MONTHLY"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                hierarchyPopover.style.display = 'none';
                isMonthlyHierarchyOpen = false;
                hierarchyToggleBtn?.classList.remove('active');
            });

            container.querySelector('.hierarchy-reset-all-btn[data-type="MONTHLY"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                monthlySelectedYear = 'ALL';
                monthlySelectedMonth = 'ALL';
                monthlyDurationRange = 'ALL';
                renderMonthlyReport();
            });

            container.querySelectorAll('.hierarchy-item-btn[data-type="MONTHLY"]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const tier = btn.getAttribute('data-tier');
                    const val = btn.getAttribute('data-val');

                    if (tier === 'year') {
                        monthlySelectedYear = val === 'ALL' ? 'ALL' : Number(val);
                        monthlySelectedMonth = 'ALL';
                    } else if (tier === 'month') {
                        monthlySelectedMonth = val;
                    }
                    monthlyDurationRange = 'ALL';
                    renderMonthlyReport();
                });
            });



            // Query options in-place filter
            const queryToggleBtn = container.querySelector('#btn-toggle-monthly-query');
            const queryPanel = container.querySelector('#monthly-query-panel');
            const queryCloseBtn = container.querySelector('#btn-close-monthly-query');

            queryToggleBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                const isNowOpen = queryPanel.style.display !== 'none';
                queryPanel.style.display = isNowOpen ? 'none' : 'block';
                monthlyQuery.isOpen = !isNowOpen;
                queryToggleBtn.classList.toggle('active', !isNowOpen);
            });

            queryCloseBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                queryPanel.style.display = 'none';
                monthlyQuery.isOpen = false;
                queryToggleBtn?.classList.remove('active');
            });

            const applyMonthlyQuery = () => {
                const minInv = container.querySelector('#monthly-q-min-inv')?.value.trim() || '';
                const maxInv = container.querySelector('#monthly-q-max-inv')?.value.trim() || '';
                const minItems = container.querySelector('#monthly-q-min-items')?.value.trim() || '';
                const maxItems = container.querySelector('#monthly-q-max-items')?.value.trim() || '';
                const minRev = container.querySelector('#monthly-q-min-rev')?.value.trim() || '';
                const maxRev = container.querySelector('#monthly-q-max-rev')?.value.trim() || '';
                const minProfit = container.querySelector('#monthly-q-min-profit')?.value.trim() || '';
                const maxProfit = container.querySelector('#monthly-q-max-profit')?.value.trim() || '';
                const startDate = container.querySelector('#monthly-q-start-date')?.value || '';
                const endDate = container.querySelector('#monthly-q-end-date')?.value || '';

                Object.assign(monthlyQuery, { minInvoices: minInv, maxInvoices: maxInv, minItems, maxItems, minRev, maxRev, minProfit, maxProfit, startDate, endDate });

                const cards = container.querySelectorAll('.monthly-card-item');
                let matchCount = 0;
                const startTs = startDate ? new Date(startDate).getTime() : 0;
                const endTs = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : 0;

                cards.forEach(card => {
                    const invCount = Number(card.getAttribute('data-invoices')) || 0;
                    const itemsCount = Number(card.getAttribute('data-items')) || 0;
                    const rev = Number(card.getAttribute('data-revenue')) || 0;
                    const profit = Number(card.getAttribute('data-profit')) || 0;
                    const ts = Number(card.getAttribute('data-timestamp')) || 0;

                    let match = true;
                    if (minInv !== '' && invCount < Number(minInv)) match = false;
                    if (maxInv !== '' && invCount > Number(maxInv)) match = false;
                    if (minItems !== '' && itemsCount < Number(minItems)) match = false;
                    if (maxItems !== '' && itemsCount > Number(maxItems)) match = false;
                    if (minRev !== '' && rev < Number(minRev)) match = false;
                    if (maxRev !== '' && rev > Number(maxRev)) match = false;
                    if (minProfit !== '' && profit < Number(minProfit)) match = false;
                    if (maxProfit !== '' && profit > Number(maxProfit)) match = false;
                    if (startTs > 0 && ts < startTs) match = false;
                    if (endTs > 0 && ts > endTs) match = false;

                    card.style.display = match ? '' : 'none';
                    if (match) matchCount++;
                });

                const activeFilterCount = [minInv || maxInv, minItems || maxItems, minRev || maxRev, minProfit || maxProfit, startDate || endDate].filter(Boolean).length;

                const matchCountEl = container.querySelector('#monthly-q-matching-count');
                if (matchCountEl) matchCountEl.textContent = matchCount;

                const badgeEl = container.querySelector('#monthly-q-active-badge');
                if (badgeEl) badgeEl.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';

                const recCountEl = container.querySelector('#monthly-active-records-count');
                if (recCountEl) recCountEl.textContent = `${matchCount} Active Months`;

                const btnBadge = container.querySelector('#btn-toggle-monthly-query .query-badge-counter');
                if (btnBadge) {
                    btnBadge.textContent = activeFilterCount;
                    btnBadge.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';
                }

                const noMatchEl = container.querySelector('#monthly-no-matches-msg');
                if (noMatchEl) noMatchEl.style.display = matchCount === 0 ? 'block' : 'none';
            };

            container.querySelector('#btn-apply-monthly-query')?.addEventListener('click', (e) => {
                e.stopPropagation();
                applyMonthlyQuery();
            });

            queryPanel?.querySelectorAll('input').forEach(inp => {
                inp.addEventListener('input', applyMonthlyQuery);
            });

            container.querySelector('#btn-reset-monthly-query')?.addEventListener('click', (e) => {
                e.stopPropagation();
                queryPanel.querySelectorAll('input').forEach(inp => { inp.value = ''; });
                Object.assign(monthlyQuery, { minInvoices: '', maxInvoices: '', minItems: '', maxItems: '', minRev: '', maxRev: '', minProfit: '', maxProfit: '', startDate: '', endDate: '' });

                const cards = container.querySelectorAll('.monthly-card-item');
                cards.forEach(card => card.style.display = '');

                const matchCountEl = container.querySelector('#monthly-q-matching-count');
                if (matchCountEl) matchCountEl.textContent = cards.length;

                const badgeEl = container.querySelector('#monthly-q-active-badge');
                if (badgeEl) badgeEl.style.display = 'none';

                const recCountEl = container.querySelector('#monthly-active-records-count');
                if (recCountEl) recCountEl.textContent = `${cards.length} Active Months`;

                const btnBadge = container.querySelector('#btn-toggle-monthly-query .query-badge-counter');
                if (btnBadge) btnBadge.style.display = 'none';

                const noMatchEl = container.querySelector('#monthly-no-matches-msg');
                if (noMatchEl) noMatchEl.style.display = 'none';
            });

            const hasPreExistingMonthlyQuery = Boolean(monthlyQuery.minInvoices || monthlyQuery.maxInvoices || monthlyQuery.minItems || monthlyQuery.maxItems || monthlyQuery.minRev || monthlyQuery.maxRev || monthlyQuery.minProfit || monthlyQuery.maxProfit || monthlyQuery.startDate || monthlyQuery.endDate);
            if (hasPreExistingMonthlyQuery) {
                applyMonthlyQuery();
            }

            container.querySelectorAll('.monthly-card-item').forEach(el => {
                el.addEventListener('click', () => {
                    const key = el.getAttribute('data-month');
                    const month = monthMap.get(key);
                    if (month) {
                        saveScrollPosition('analytics_report_MONTHLY_DATA');
                        drilldownState = {
                            type: 'MONTH',
                            key: key,
                            title: `Monthly Invoices: ${month.label}`,
                            invoices: month.invoices
                        };
                        renderDrilldownInvoices();
                        resetScrollToTop();
                    }
                });
            });

            requestAnimationFrame(() => {
                restoreScrollPosition('analytics_report_MONTHLY_DATA', 0);
            });
        };


        // FEATURE 6: YEARLY SALES (YEARLY_DATA) - 1 DIALOG OPTION (1 HORIZONTAL GRID)
        // -------------------------------------------------------------------------
        const renderYearlyReport = () => {
            const yearMap = new Map();

            allInvoices.forEach(inv => {
                const h = getInvoiceHierarchy(inv);
                if (!h) return;

                if (yearlySelectedYear !== 'ALL' && h.year !== Number(yearlySelectedYear)) return;

                const yearKey = `${h.year}`;
                if (!yearMap.has(yearKey)) {
                    yearMap.set(yearKey, {
                        key: yearKey,
                        year: h.year,
                        timestamp: new Date(h.year, 0, 1).getTime(),
                        totalSales: 0,
                        totalProfit: 0,
                        itemsCount: 0,
                        invoices: []
                    });
                }
                const entry = yearMap.get(yearKey);
                entry.totalSales += Number(inv.totalPrice) || 0;
                entry.totalProfit += getInvoiceProfit(inv).profit;
                const items = inv.items || [];
                entry.itemsCount += items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
                entry.invoices.push(inv);
            });

            const sortedYears = Array.from(yearMap.values()).sort((a, b) => b.year - a.year);

            // -------------------------------------------------------------
            // OVERVIEW ANALYTICS (UNTOUCHED BY QUERY FILTER)
            // -------------------------------------------------------------
            const totalAnnualSales = sortedYears.reduce((s, y) => s + y.totalSales, 0);
            const totalAnnualProfit = sortedYears.reduce((s, y) => s + y.totalProfit, 0);
            const peakYearSales = sortedYears.length > 0 ? Math.max(...sortedYears.map(y => y.totalSales)) : 0;
            const totalAnnualInvoices = sortedYears.reduce((s, y) => s + y.invoices.length, 0);

            let chartYearCount = 5;
            if (yearlyDurationRange === '3Y') chartYearCount = 3;
            else if (yearlyDurationRange === '5Y') chartYearCount = 5;
            else if (yearlyDurationRange === 'ALL') chartYearCount = sortedYears.length || 5;

            const recentYears = sortedYears.slice(0, chartYearCount).reverse();
            const yearCats = recentYears.map(y => `${y.year}`);
            const yearSalesValues = recentYears.map(y => y.totalSales);
            const yearProfitValues = recentYears.map(y => y.totalProfit);

            container.innerHTML = `
                ${getSubHeader('Yearly Sales', 'Super calculative annual financial overview, profit margins, long-term trends & yearly invoice logs', `
                    <!-- 1 Dialog Option = 1 Horizontal Grid (Year) with Vertical Scroll -->
                    ${renderHierarchyDialogHtml({
                        type: 'YEARLY',
                        selectedYear: yearlySelectedYear,
                        availableYears,
                        isOpen: isYearlyHierarchyOpen
                    })}

                `)}

                <!-- 1. TOP ANALYTICAL OVERVIEW KPI TILES -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:1.25rem; margin-bottom:1.75rem;">
                    <div class="card" style="padding:1.3rem; border-left:4px solid #FF5722;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Total Gross Sales</div>
                        <div class="counter-value" data-target="${totalAnnualSales}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:var(--text-primary); margin-top:0.3rem;">
                            ${formatCurr(totalAnnualSales)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">${totalAnnualInvoices} Invoices Logged</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #7c3aed;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Total Net Profit</div>
                        <div class="counter-value" data-target="${totalAnnualProfit}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#7c3aed; margin-top:0.3rem;">
                            ${userRestrictions.cannotSeeProfit ? '••••' : formatCurr(totalAnnualProfit)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Across All Operating Years</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #10b981;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Peak Year Volume</div>
                        <div class="counter-value" data-target="${peakYearSales}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#059669; margin-top:0.3rem;">
                            ${formatCurr(peakYearSales)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Highest Single Year Gross</div>
                    </div>
                    <div class="card" style="padding:1.3rem; border-left:4px solid #3b82f6;">
                        <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Annual Average</div>
                        <div class="counter-value" data-target="${sortedYears.length > 0 ? totalAnnualSales / sortedYears.length : 0}" data-currency="true" style="font-size:1.65rem; font-weight:800; color:#2563eb; margin-top:0.3rem;">
                            ${formatCurr(sortedYears.length > 0 ? totalAnnualSales / sortedYears.length : 0)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Average Annual Revenue</div>
                    </div>
                </div>

                <!-- 2. CHARTS -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap:1.25rem; margin-bottom:2rem;">
                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Multi-Year Evolution</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Gross Revenue vs Net Profit</h4>
                            </div>
                            <span class="badge" style="background:rgba(255,87,34,0.1); color:#FF5722; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">
                                Annual Window
                            </span>
                        </div>
                        ${sortedYears.length > 0 ? renderLayeredAreaChart(yearCats, [
                            { label: 'Gross Sales', color: '#FF5722', values: yearSalesValues },
                            { label: 'Net Profit', color: '#7c3aed', values: yearProfitValues }
                        ], { height: 180 }) : '<div style="height:180px; display:flex; align-items:center; justify-content:center; color:var(--text-muted);">No records in period</div>'}
                    </div>

                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Growth Curve</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Annual Invoicing Trend</h4>
                            </div>
                            <span class="badge" style="background:rgba(16,185,129,0.1); color:#059669; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">
                                Peak: ${formatCurr(peakYearSales)}
                            </span>
                        </div>
                        ${sortedYears.length > 0 ? renderAnimatedLineChart(recentYears.map(y => ({ label: `${y.year}`, value: y.totalSales })), { strokeColor: '#FF5722', height: 180, dropBars: true }) : '<div style="height:180px; display:flex; align-items:center; justify-content:center; color:var(--text-muted);">No records in period</div>'}
                    </div>
                </div>

                <!-- 3. YEARLY BREAKDOWN CARDS & QUERY OPTIONS -->
                <div style="margin-bottom:1rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
                    <div>
                        <h3 style="font-size:1.2rem; font-weight:800; color:var(--text-primary); margin:0 0 0.4rem 0;">Annual Records</h3>
                        <p style="font-size:0.85rem; color:var(--text-secondary); margin:0;">Select any year to explore all associated transactions</p>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.75rem;">
                        <button id="btn-toggle-yearly-query" class="query-btn-toggle ${yearlyQuery.isOpen ? 'active' : ''}">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
                            <span>Query options</span>
                            <span class="query-badge-counter" style="background:#2563eb; color:#fff; border-radius:9999px; font-size:0.7rem; padding:1px 6px; font-weight:800; display:none;"></span>
                        </button>
                        <span id="yearly-active-records-count" style="font-size:0.84rem; color:var(--text-muted); font-weight:600;">${sortedYears.length} Operating Years</span>
                    </div>
                </div>

                <!-- Collapsible Query Options Panel (Zero UI Refresh) -->
                ${renderQueryPanelHtml('yearly', yearlyQuery, sortedYears.length, sortedYears.length)}

                <!-- Cards Grid -->
                <div id="yearly-cards-container" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1.25rem;">
                    <div id="yearly-no-matches-msg" class="card" style="display:none; padding:2rem; text-align:center; color:var(--text-muted); grid-column:1/-1;">
                        No annual records match your query parameters. Try adjusting or resetting your query filters.
                    </div>
                    ${sortedYears.length === 0 ? '<div class="card" style="padding:2rem; text-align:center; color:var(--text-muted); grid-column:1/-1;">No sales data available.</div>' : ''}
                    ${sortedYears.map((year) => `
                        <div class="card yearly-card-item" data-year="${year.key}" data-invoices="${year.invoices.length}" data-items="${year.itemsCount}" data-revenue="${year.totalSales}" data-profit="${year.totalProfit}" data-timestamp="${year.timestamp}" style="padding:1.6rem; border-radius:var(--radius-card); cursor:pointer; border-left:4px solid #FF5722;">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                                <h3 style="margin:0; font-size:1.5rem; color:var(--text-primary); font-weight:700;">Year ${year.year}</h3>
                                <span class="badge" style="background:rgba(255,87,34,0.1); color:#FF5722; font-weight:700; font-size:0.8rem;">${year.invoices.length} Invoices</span>
                            </div>
                            <div style="display:grid; grid-template-columns: 1fr 1fr; gap:1rem; margin-bottom:1rem;">
                                <div>
                                    <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase;">Annual Gross Sales</div>
                                    <strong style="font-size:1.35rem; color:var(--text-primary); font-weight:700;">${formatCurr(year.totalSales)}</strong>
                                </div>
                                <div>
                                    <div style="font-size:0.75rem; color:var(--text-muted); text-transform:uppercase;">Annual Net Profit</div>
                                    <strong style="font-size:1.35rem; color:#7c3aed; font-weight:700;">${userRestrictions.cannotSeeProfit ? '••••' : formatCurr(year.totalProfit)}</strong>
                                </div>
                            </div>
                            <div style="border-top:1px solid var(--border-color); padding-top:0.75rem; text-align:right;">
                                <button class="btn btn-sm btn-secondary">Explore Invoices &rarr;</button>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;

            animateCounters(container);
            attachBackToHub();
            attachChartTooltips(container);

            // Hierarchy Dialog actions
            const hierarchyToggleBtn = container.querySelector('#btn-toggle-yearly-hierarchy');
            const hierarchyPopover = container.querySelector('#yearly-hierarchy-popover');

            hierarchyToggleBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                const isOpen = hierarchyPopover.style.display !== 'none';
                hierarchyPopover.style.display = isOpen ? 'none' : 'block';
                isYearlyHierarchyOpen = !isOpen;
                hierarchyToggleBtn.classList.toggle('active', !isOpen);
            });

            container.querySelector('.hierarchy-close-btn[data-type="YEARLY"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                hierarchyPopover.style.display = 'none';
                isYearlyHierarchyOpen = false;
                hierarchyToggleBtn?.classList.remove('active');
            });

            container.querySelector('.hierarchy-reset-all-btn[data-type="YEARLY"]')?.addEventListener('click', (e) => {
                e.stopPropagation();
                yearlySelectedYear = 'ALL';
                yearlyDurationRange = 'ALL';
                renderYearlyReport();
            });

            container.querySelectorAll('.hierarchy-item-btn[data-type="YEARLY"]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const val = btn.getAttribute('data-val');
                    yearlySelectedYear = val === 'ALL' ? 'ALL' : Number(val);
                    yearlyDurationRange = 'ALL';
                    renderYearlyReport();
                });
            });



            // Query options in-place filter
            const queryToggleBtn = container.querySelector('#btn-toggle-yearly-query');
            const queryPanel = container.querySelector('#yearly-query-panel');
            const queryCloseBtn = container.querySelector('#btn-close-yearly-query');

            queryToggleBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                const isNowOpen = queryPanel.style.display !== 'none';
                queryPanel.style.display = isNowOpen ? 'none' : 'block';
                yearlyQuery.isOpen = !isNowOpen;
                queryToggleBtn.classList.toggle('active', !isNowOpen);
            });

            queryCloseBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                queryPanel.style.display = 'none';
                yearlyQuery.isOpen = false;
                queryToggleBtn?.classList.remove('active');
            });

            const applyYearlyQuery = () => {
                const minInv = container.querySelector('#yearly-q-min-inv')?.value.trim() || '';
                const maxInv = container.querySelector('#yearly-q-max-inv')?.value.trim() || '';
                const minItems = container.querySelector('#yearly-q-min-items')?.value.trim() || '';
                const maxItems = container.querySelector('#yearly-q-max-items')?.value.trim() || '';
                const minRev = container.querySelector('#yearly-q-min-rev')?.value.trim() || '';
                const maxRev = container.querySelector('#yearly-q-max-rev')?.value.trim() || '';
                const minProfit = container.querySelector('#yearly-q-min-profit')?.value.trim() || '';
                const maxProfit = container.querySelector('#yearly-q-max-profit')?.value.trim() || '';
                const startDate = container.querySelector('#yearly-q-start-date')?.value || '';
                const endDate = container.querySelector('#yearly-q-end-date')?.value || '';

                Object.assign(yearlyQuery, { minInvoices: minInv, maxInvoices: maxInv, minItems, maxItems, minRev, maxRev, minProfit, maxProfit, startDate, endDate });

                const cards = container.querySelectorAll('.yearly-card-item');
                let matchCount = 0;
                const startTs = startDate ? new Date(startDate).getTime() : 0;
                const endTs = endDate ? new Date(endDate).setHours(23, 59, 59, 999) : 0;

                cards.forEach(card => {
                    const invCount = Number(card.getAttribute('data-invoices')) || 0;
                    const itemsCount = Number(card.getAttribute('data-items')) || 0;
                    const rev = Number(card.getAttribute('data-revenue')) || 0;
                    const profit = Number(card.getAttribute('data-profit')) || 0;
                    const ts = Number(card.getAttribute('data-timestamp')) || 0;

                    let match = true;
                    if (minInv !== '' && invCount < Number(minInv)) match = false;
                    if (maxInv !== '' && invCount > Number(maxInv)) match = false;
                    if (minItems !== '' && itemsCount < Number(minItems)) match = false;
                    if (maxItems !== '' && itemsCount > Number(maxItems)) match = false;
                    if (minRev !== '' && rev < Number(minRev)) match = false;
                    if (maxRev !== '' && rev > Number(maxRev)) match = false;
                    if (minProfit !== '' && profit < Number(minProfit)) match = false;
                    if (maxProfit !== '' && profit > Number(maxProfit)) match = false;
                    if (startTs > 0 && ts < startTs) match = false;
                    if (endTs > 0 && ts > endTs) match = false;

                    card.style.display = match ? '' : 'none';
                    if (match) matchCount++;
                });

                const activeFilterCount = [minInv || maxInv, minItems || maxItems, minRev || maxRev, minProfit || maxProfit, startDate || endDate].filter(Boolean).length;

                const matchCountEl = container.querySelector('#yearly-q-matching-count');
                if (matchCountEl) matchCountEl.textContent = matchCount;

                const badgeEl = container.querySelector('#yearly-q-active-badge');
                if (badgeEl) badgeEl.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';

                const recCountEl = container.querySelector('#yearly-active-records-count');
                if (recCountEl) recCountEl.textContent = `${matchCount} Operating Years`;

                const btnBadge = container.querySelector('#btn-toggle-yearly-query .query-badge-counter');
                if (btnBadge) {
                    btnBadge.textContent = activeFilterCount;
                    btnBadge.style.display = activeFilterCount > 0 ? 'inline-block' : 'none';
                }

                const noMatchEl = container.querySelector('#yearly-no-matches-msg');
                if (noMatchEl) noMatchEl.style.display = matchCount === 0 ? 'block' : 'none';
            };

            container.querySelector('#btn-apply-yearly-query')?.addEventListener('click', (e) => {
                e.stopPropagation();
                applyYearlyQuery();
            });

            queryPanel?.querySelectorAll('input').forEach(inp => {
                inp.addEventListener('input', applyYearlyQuery);
            });

            container.querySelector('#btn-reset-yearly-query')?.addEventListener('click', (e) => {
                e.stopPropagation();
                queryPanel.querySelectorAll('input').forEach(inp => { inp.value = ''; });
                Object.assign(yearlyQuery, { minInvoices: '', maxInvoices: '', minItems: '', maxItems: '', minRev: '', maxRev: '', minProfit: '', maxProfit: '', startDate: '', endDate: '' });

                const cards = container.querySelectorAll('.yearly-card-item');
                cards.forEach(card => card.style.display = '');

                const matchCountEl = container.querySelector('#yearly-q-matching-count');
                if (matchCountEl) matchCountEl.textContent = cards.length;

                const badgeEl = container.querySelector('#yearly-q-active-badge');
                if (badgeEl) badgeEl.style.display = 'none';

                const recCountEl = container.querySelector('#yearly-active-records-count');
                if (recCountEl) recCountEl.textContent = `${cards.length} Operating Years`;

                const btnBadge = container.querySelector('#btn-toggle-yearly-query .query-badge-counter');
                if (btnBadge) btnBadge.style.display = 'none';

                const noMatchEl = container.querySelector('#yearly-no-matches-msg');
                if (noMatchEl) noMatchEl.style.display = 'none';
            });

            const hasPreExistingYearlyQuery = Boolean(yearlyQuery.minInvoices || yearlyQuery.maxInvoices || yearlyQuery.minItems || yearlyQuery.maxItems || yearlyQuery.minRev || yearlyQuery.maxRev || yearlyQuery.minProfit || yearlyQuery.maxProfit || yearlyQuery.startDate || yearlyQuery.endDate);
            if (hasPreExistingYearlyQuery) {
                applyYearlyQuery();
            }

            container.querySelectorAll('.yearly-card-item').forEach(el => {
                el.addEventListener('click', () => {
                    const key = el.getAttribute('data-year');
                    const year = yearMap.get(key);
                    if (year) {
                        saveScrollPosition('analytics_report_YEARLY_DATA');
                        drilldownState = {
                            type: 'YEAR',
                            key: key,
                            title: `Yearly Invoices: ${year.year}`,
                            invoices: year.invoices
                        };
                        renderDrilldownInvoices();
                        resetScrollToTop();
                    }
                });
            });

            requestAnimationFrame(() => {
                restoreScrollPosition('analytics_report_YEARLY_DATA', 0);
            });
        };


        // FEATURE 7: HIGH VALUE ITEMS (HIGH_VALUE_PRODUCTS)
        // -------------------------------------------------------------------------
        const renderHighValueProducts = () => {
            const dateState = reportDateState.products;
            const currentRank = reportRankState.products;

            const filteredInvoices = allInvoices.filter(inv => isInvoiceInReportDateRange(inv, dateState));
            const productStatsMap = new Map();

            filteredInvoices.forEach(inv => {
                const items = inv.items || [];
                items.forEach(item => {
                    const pId = item.productId || item.name || item.productName || 'unknown';
                    if (!productStatsMap.has(pId)) {
                        const itemName = item.name || item.productName || 'Unnamed Product';
                        const matchedProd = (products || []).find(pr =>
                            (item.productId && (String(pr.id) === String(item.productId) || String(pr.uniqueId) === String(item.productId))) ||
                            (itemName && (pr.name || '').trim().toLowerCase() === itemName.trim().toLowerCase())
                        );
                        const resolvedImg = item.imageUri || item.imageUrl || item.image || matchedProd?.imageUri || matchedProd?.imageUrl || matchedProd?.image || matchedProd?.photoUrl || '';
                        productStatsMap.set(pId, {
                            id: pId,
                            name: itemName,
                            image: resolvedImg,
                            salePrice: Number(item.salePrice || item.price || item.unitPrice || matchedProd?.salePrice || matchedProd?.price) || 0,
                            unitsSold: 0,
                            totalRevenue: 0,
                            invoiceCount: 0,
                            invoices: []
                        });
                    }
                    const stat = productStatsMap.get(pId);
                    const qty = Number(item.quantity) || 1;
                    const price = Number(item.salePrice || item.price) || 0;
                    stat.unitsSold += qty;
                    stat.totalRevenue += (qty * price);
                    stat.invoiceCount += 1;
                    if (!stat.invoices.includes(inv)) {
                        stat.invoices.push(inv);
                    }
                });
            });

            // Match images with existing product catalog if missing
            productStatsMap.forEach(stat => {
                const found = products.find(p => p.id === stat.id || p.name === stat.name);
                if (found && found.image) stat.image = found.image;
            });

            let rankedProducts = Array.from(productStatsMap.values());
            if (currentRank === 'HIGHEST_SOLD') {
                rankedProducts.sort((a, b) => b.unitsSold - a.unitsSold);
            } else if (currentRank === 'MOST_INVOICES') {
                rankedProducts.sort((a, b) => b.invoiceCount - a.invoiceCount);
            } else {
                rankedProducts.sort((a, b) => b.totalRevenue - a.totalRevenue);
            }

            const totalProdRev = rankedProducts.reduce((s, p) => s + p.totalRevenue, 0);
            const totalUnits = rankedProducts.reduce((s, p) => s + p.unitsSold, 0);
            const totalInvs = rankedProducts.reduce((s, p) => s + p.invoiceCount, 0);

            let chartTitle = 'Top 5 Products Revenue';
            let chartSubtitle = 'Catalog Volume Curve';
            let chartBadgeText = `${rankedProducts.length} Items Sold`;
            let chartValues = rankedProducts.slice(0, 5).map(p => ({
                label: p.name.length > 9 ? p.name.substring(0, 8) + '…' : p.name,
                value: p.totalRevenue
            }));

            if (currentRank === 'HIGHEST_SOLD') {
                chartTitle = 'Top 5 Products by Units Sold';
                chartSubtitle = 'Volume Velocity';
                chartBadgeText = `${totalUnits} Units Total`;
                chartValues = rankedProducts.slice(0, 5).map(p => ({
                    label: p.name.length > 9 ? p.name.substring(0, 8) + '…' : p.name,
                    value: p.unitsSold
                }));
            } else if (currentRank === 'MOST_INVOICES') {
                chartTitle = 'Top 5 Products by Invoices';
                chartSubtitle = 'Order Frequency';
                chartBadgeText = `${totalInvs} Invoices`;
                chartValues = rankedProducts.slice(0, 5).map(p => ({
                    label: p.name.length > 9 ? p.name.substring(0, 8) + '…' : p.name,
                    value: p.invoiceCount
                }));
            }

            const rightActionsHtml = `
                <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap;">
                    ${renderRankFilterControlHtml(PRODUCT_RANK_OPTIONS, currentRank, 'prod')}
                    ${renderDateFilterControlHtml(dateState, 'prod')}
                </div>
            `;

            container.innerHTML = `
                ${getSubHeader('High Value Products', 'Top products ranked by gross revenue, units sold, and invoice occurrence', rightActionsHtml)}

                <!-- ANALYTIC OVERVIEW & MULTI-SERIES CHARTS FOR HIGH VALUE PRODUCTS (SINGLE FULL-WIDTH COLLAPSIBLE BLOCKS) -->
                <div style="display:flex; flex-direction:column; gap:1.25rem; margin-bottom:1.5rem;">
                    ${renderCollapsibleBlock({
                        key: 'hvp_chart',
                        eyebrow: chartSubtitle,
                        title: chartTitle,
                        rightMetaHtml: `<span class="badge" style="background:rgba(156,39,176,0.1); color:#9C27B0; font-weight:800; font-size:0.75rem; padding:3px 10px; border-radius:9999px;">${chartBadgeText}</span>`,
                        bodyHtml: renderAnimatedLineChart(chartValues, { strokeColor: '#9C27B0', height: 220 })
                    })}
                    ${renderCollapsibleBlock({
                        key: 'hvp_mix',
                        eyebrow: 'Catalog Share',
                        title: 'Product Revenue Mix',
                        rightMetaHtml: `<div class="counter-value" data-target="${totalProdRev}" data-currency="true" style="font-size:1.15rem; font-weight:800; color:var(--text-primary);">${formatCurr(totalProdRev)}</div>`,
                        bodyHtml: renderAnimatedCircleChart(
                            rankedProducts.slice(0, 4).map((p, idx) => ({
                                label: p.name.length > 12 ? p.name.substring(0, 11) + '…' : p.name,
                                value: p.totalRevenue,
                                color: ['#9C27B0', '#2563eb', '#10b981', '#f59e0b'][idx] || '#7c3aed'
                            })).concat(rankedProducts.length > 4 ? [{
                                label: 'Others',
                                value: rankedProducts.slice(4).reduce((s, p) => s + p.totalRevenue, 0),
                                color: '#94a3b8'
                            }] : []),
                            { centerTitle: `${totalUnits}`, centerSubtitle: 'Units Sold', size: 165 }
                        )
                    })}
                </div>

                ${renderCollapsibleBlock({
                    key: 'hvp_table',
                    eyebrow: 'Product Leaderboard',
                    title: 'Ranked Products',
                    rightMetaHtml: `<span style="font-size:0.8rem; color:var(--text-secondary); font-weight:600;">${rankedProducts.length} Products &bull; ${formatNum(totalUnits)} Units</span>`,
                    noBodyPadding: true,
                    bodyHtml: `
                        <div class="table-container">
                            <table style="width:100%; border-collapse:collapse; text-align:left;">
                            <thead>
                                <tr style="border-bottom:2px solid var(--border-color); color:var(--text-muted); background:rgba(248,250,252,0.7); font-size:0.85rem;">
                                    <th style="padding:1rem 1.25rem; width:70px;">Rank</th>
                                    <th style="padding:1rem;">Product</th>
                                    <th style="padding:1rem;">Price</th>
                                    <th style="padding:1rem; ${currentRank === 'HIGHEST_SOLD' ? 'background:rgba(37,99,235,0.06); font-weight:800; color:var(--text-primary);' : ''}">Units Sold</th>
                                    <th style="padding:1rem; ${currentRank === 'MOST_INVOICES' ? 'background:rgba(37,99,235,0.06); font-weight:800; color:var(--text-primary);' : ''}">Invoices</th>
                                    <th style="padding:1rem 1.25rem; ${currentRank === 'HIGHEST_REVENUE' ? 'background:rgba(37,99,235,0.06); font-weight:800; color:var(--text-primary);' : ''}">Total Revenue</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${rankedProducts.length === 0 ? '<tr><td colspan="6" style="padding:2rem; text-align:center; color:var(--text-muted);">No product sales recorded in this period.</td></tr>' : ''}
                                ${rankedProducts.map((p, idx) => {
                                    const rankBadge = idx === 0 
                                        ? '<span style="background:#FFD700; color:#000; font-weight:800; padding:2px 8px; border-radius:12px; font-size:0.75rem;">#1</span>'
                                        : idx === 1 
                                        ? '<span style="background:#E0E0E0; color:#000; font-weight:800; padding:2px 8px; border-radius:12px; font-size:0.75rem;">#2</span>'
                                        : idx === 2 
                                        ? '<span style="background:#CD7F32; color:#fff; font-weight:800; padding:2px 8px; border-radius:12px; font-size:0.75rem;">#3</span>'
                                        : `<span style="color:var(--text-muted); font-weight:600; font-size:0.85rem;">#${idx + 1}</span>`;
                                    
                                    const unitsStyle = currentRank === 'HIGHEST_SOLD' ? 'background:rgba(37,99,235,0.12); color:#2563eb; font-weight:800;' : 'background:rgba(33,150,243,0.1); color:#2196F3; font-weight:700;';
                                    const invStyle = currentRank === 'MOST_INVOICES' ? 'font-weight:800; color:var(--text-primary);' : 'color:var(--text-secondary);';
                                    const revStyle = currentRank === 'HIGHEST_REVENUE' ? 'font-weight:800; color:var(--primary); font-size:1rem;' : 'font-weight:700; color:var(--text-primary); font-size:0.95rem;';

                                    return `
                                        <tr class="product-rank-row" data-id="${escapeHtml(p.id)}" style="border-bottom:1px solid var(--border-color); cursor:pointer; transition:background 0.15s ease;">
                                            <td style="padding:1rem 1.25rem; text-align:center;">${rankBadge}</td>
                                            <td style="padding:1rem;">
                                                <div style="display:flex; align-items:center; gap:0.75rem;">
                                                    ${p.image ? `<img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" style="width:36px; height:36px; border-radius:8px; object-fit:cover; border:1px solid #e2e8f0;" onerror="this.style.display='none';">` : `<div style="width:36px; height:36px; border-radius:8px; background:#ffffff; border:1px solid #e2e8f0; display:flex; align-items:center; justify-content:center; color:#64748b;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg></div>`}
                                                    <strong style="color:var(--text-primary); font-size:0.92rem;">${escapeHtml(p.name)}</strong>
                                                </div>
                                            </td>
                                            <td style="padding:1rem; font-size:0.88rem; color:var(--text-secondary);">${formatCurr(p.salePrice)}</td>
                                            <td style="padding:1rem;"><span class="badge" style="${unitsStyle}">${formatNum(p.unitsSold)} units</span></td>
                                            <td style="padding:1rem; font-size:0.88rem; ${invStyle}">${p.invoiceCount} Invoices</td>
                                            <td style="padding:1rem 1.25rem; ${revStyle}">${formatCurr(p.totalRevenue)}</td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                `})}
            `;
            animateCounters(container);
            attachBackToHub();
            attachChartTooltips(container);

            attachReportDateFilterEvents(container, dateState, () => {
                renderHighValueProducts();
            });

            attachReportRankFilterEvents(container, (newRank) => {
                reportRankState.products = newRank;
                renderHighValueProducts();
            });

            container.querySelectorAll('.product-rank-row').forEach(row => {
                row.addEventListener('click', () => {
                    const id = row.getAttribute('data-id');
                    const p = rankedProducts.find(item => item.id === id);
                    if (p && p.invoices.length > 0) {
                        saveScrollPosition('analytics_report_HIGH_VALUE_PRODUCTS');
                        drilldownState = {
                            type: 'PRODUCT',
                            key: id,
                            title: `Product Invoices: ${p.name}`,
                            invoices: p.invoices
                        };
                        renderDrilldownInvoices();
                        resetScrollToTop();
                    } else {
                        showAlert('No invoice records found for this product.', 'info');
                    }
                });
            });

            requestAnimationFrame(() => {
                restoreScrollPosition('analytics_report_HIGH_VALUE_PRODUCTS', 0);
            });
        };

        // -------------------------------------------------------------------------
        // FEATURE 8: TOP INVOICES (HIGH_VALUE_INVOICE)
        // -------------------------------------------------------------------------
        const renderHighValueInvoices = () => {
            const activeType = reportFilterTypeState.invoices; // 'ALL', 'BUSINESS', 'CUSTOMER'
            const dateState = reportDateState.invoices;
            const currentRank = reportRankState.invoices;
            const selectedCli = reportInvoiceEntityFilter.selectedClientId;
            const selectedBus = reportInvoiceEntityFilter.selectedBusinessId;

            let baseList = allInvoices.filter(inv => isInvoiceInReportDateRange(inv, dateState));

            if (activeType === 'BUSINESS') {
                baseList = baseList.filter(i => i.isBusinessInvoice);
            } else if (activeType === 'CUSTOMER') {
                baseList = baseList.filter(i => !i.isBusinessInvoice);
            }

            if (selectedCli) {
                baseList = baseList.filter(i => {
                    const cId = String(i.clientId || i.customerId || '').trim();
                    const cName = String(i.clientName || i.customerName || i.recipientName || '').trim();
                    return cId === selectedCli || cName.toLowerCase() === selectedCli.toLowerCase();
                });
            }

            if (selectedBus) {
                baseList = baseList.filter(i => {
                    const bId = String(i.businessId || '').trim();
                    const bName = String(i.businessName || i.issuerName || '').trim();
                    return bId === selectedBus || bName.toLowerCase() === selectedBus.toLowerCase();
                });
            }

            let analyzedInvoices = baseList.map(inv => {
                const prof = getInvoiceProfit(inv);
                const items = inv.items || [];
                const itemsCount = items.reduce((s, it) => s + (Number(it.quantity) || 1), 0);
                return {
                    ...inv,
                    ...prof,
                    itemsCount
                };
            });

            const isLossMode = currentRank === 'DOWNGRADE_LOSSES';

            if (isLossMode) {
                analyzedInvoices = analyzedInvoices.filter(i => i.profit < 0);
                analyzedInvoices.sort((a, b) => a.profit - b.profit); // Largest loss first
            } else if (currentRank === 'HIGHEST_ITEMS') {
                analyzedInvoices.sort((a, b) => b.itemsCount - a.itemsCount);
            } else {
                analyzedInvoices.sort((a, b) => (Number(b.totalPrice) || 0) - (Number(a.totalPrice) || 0));
            }

            const totalRankedRev = analyzedInvoices.reduce((s, i) => s + (Number(i.totalPrice) || 0), 0);
            const peakTicket = analyzedInvoices.length > 0 ? (isLossMode ? Math.abs(analyzedInvoices[0].profit) : Number(analyzedInvoices[0].totalPrice) || 0) : 0;
            const paidCount = analyzedInvoices.filter(i => (i.status || '').toUpperCase() === 'PAID').length;

            // Generate Client and Business select options
            const uniqueClients = new Map();
            allInvoices.forEach(inv => {
                const cId = String(inv.clientId || inv.customerId || '').trim();
                const cName = String(inv.clientName || inv.customerName || inv.recipientName || '').trim();
                if (cId || cName) {
                    const key = cId || cName;
                    if (!uniqueClients.has(key)) uniqueClients.set(key, cName || cId);
                }
            });
            allCustomers.forEach(c => {
                const cId = String(c.id || c.uniqueId || '').trim();
                const cName = String(c.name || '').trim();
                if (cId || cName) {
                    const key = cId || cName;
                    if (!uniqueClients.has(key)) uniqueClients.set(key, cName || cId);
                }
            });
            const clientOpts = Array.from(uniqueClients.entries()).map(([k, name]) => ({ key: k, name })).sort((a, b) => a.name.localeCompare(b.name));

            const uniqueBusinesses = new Map();
            allInvoices.forEach(inv => {
                const bId = String(inv.businessId || '').trim();
                const bName = String(inv.businessName || inv.issuerName || (inv.isBusinessInvoice ? inv.clientName : '') || '').trim();
                if (bId || bName) {
                    const key = bId || bName;
                    if (!uniqueBusinesses.has(key)) uniqueBusinesses.set(key, bName || bId);
                }
            });
            businesses.forEach(b => {
                const bId = String(b.id || b.uniqueId || '').trim();
                const bName = String(b.businessName || b.name || '').trim();
                if (bId || bName) {
                    const key = bId || bName;
                    if (!uniqueBusinesses.has(key)) uniqueBusinesses.set(key, bName || bId);
                }
            });
            const businessOpts = Array.from(uniqueBusinesses.entries()).map(([k, name]) => ({ key: k, name })).sort((a, b) => a.name.localeCompare(b.name));

            const rightActionsHtml = `
                <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap;">
                    <div class="chart-duration-group" style="display:inline-flex; background:var(--surface-100, #F3F4F6); padding:3px; border-radius:8px; border:1px solid var(--border-color, #E5E7EB);">
                        <button type="button" class="inv-type-pill ${activeType === 'ALL' ? 'active' : ''}" data-type="ALL" style="padding:4px 10px; font-size:0.75rem; font-weight:700; border-radius:6px; border:none; background:transparent; cursor:pointer;">All</button>
                        <button type="button" class="inv-type-pill ${activeType === 'BUSINESS' ? 'active' : ''}" data-type="BUSINESS" style="padding:4px 10px; font-size:0.75rem; font-weight:700; border-radius:6px; border:none; background:transparent; cursor:pointer;">Business</button>
                        <button type="button" class="inv-type-pill ${activeType === 'CUSTOMER' ? 'active' : ''}" data-type="CUSTOMER" style="padding:4px 10px; font-size:0.75rem; font-weight:700; border-radius:6px; border:none; background:transparent; cursor:pointer;">Customer</button>
                    </div>
                    ${renderDateFilterControlHtml(dateState, 'inv')}
                </div>
            `;

            container.innerHTML = `
                ${getSubHeader('Top Invoices', 'Sales transactions ranked by total value, items count, or loss partiality', rightActionsHtml)}

                <!-- SELECT CLIENT / SELECT BUSINESS SUB-BAR -->
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem; flex-wrap:wrap; gap:0.75rem; background:var(--surface-50, #F9FAFB); padding:10px 14px; border-radius:10px; border:1px solid var(--border-color, #E5E7EB);">
                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        <span style="font-size:0.78rem; font-weight:700; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.5px;">Scoped Entity:</span>
                        <select id="top-inv-client-select" class="form-control form-control-sm" style="font-size:0.78rem; font-weight:600; padding:4px 8px; border-radius:6px; min-width:160px; max-width:210px;">
                            <option value="">Select Client (All)</option>
                            ${clientOpts.map(c => `<option value="${escapeHtml(c.key)}" ${selectedCli === c.key ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
                        </select>
                        <select id="top-inv-business-select" class="form-control form-control-sm" style="font-size:0.78rem; font-weight:600; padding:4px 8px; border-radius:6px; min-width:160px; max-width:210px;">
                            <option value="">Select Business (All)</option>
                            ${businessOpts.map(b => `<option value="${escapeHtml(b.key)}" ${selectedBus === b.key ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}
                        </select>
                        ${(selectedCli || selectedBus) ? `
                            <button type="button" id="btn-clear-entity-scope" class="btn btn-sm btn-secondary" style="font-size:0.74rem; font-weight:700; padding:4px 8px;">Reset Entity</button>
                        ` : ''}
                    </div>
                    <div>
                        ${renderRankFilterControlHtml(TOP_INVOICE_RANK_OPTIONS, currentRank, 'inv')}
                    </div>
                </div>

                <!-- ANALYTIC OVERVIEW & CHARTS FOR TOP INVOICES (SINGLE FULL-WIDTH COLLAPSIBLE BLOCKS) -->
                <div style="display:flex; flex-direction:column; gap:1.25rem; margin-bottom:1.5rem;">
                    ${renderCollapsibleBlock({
                        key: 'top_inv_chart',
                        eyebrow: isLossMode ? 'Loss Trajectory' : (currentRank === 'HIGHEST_ITEMS' ? 'Volume Distribution' : 'Ticket Distribution Curve'),
                        title: isLossMode ? 'Top Deficit Invoices' : (currentRank === 'HIGHEST_ITEMS' ? 'Top 10 Item Invoices' : 'Top 10 Ticket Sizes'),
                        rightMetaHtml: `<span class="badge" style="background:${isLossMode ? 'rgba(239,68,68,0.1)' : 'rgba(233,30,99,0.1)'}; color:${isLossMode ? '#ef4444' : '#E91E63'}; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">${isLossMode ? `Max Loss: -${formatCurr(peakTicket)}` : (currentRank === 'HIGHEST_ITEMS' ? `Peak: ${peakTicket} items` : `Peak: ${formatCurr(peakTicket)}`)}</span>`,
                        bodyHtml: renderAnimatedLineChart(analyzedInvoices.slice(0, 10).map((inv, idx) => ({
                            label: `#${idx + 1}`,
                            value: isLossMode ? Math.abs(inv.profit) : (currentRank === 'HIGHEST_ITEMS' ? inv.itemsCount : Number(inv.totalPrice) || 0)
                        })), { strokeColor: isLossMode ? '#ef4444' : '#E91E63', height: 220, dropBars: true })
                    })}
                    ${renderCollapsibleBlock({
                        key: 'top_inv_mix',
                        eyebrow: 'Settlement Breakdown',
                        title: 'Paid vs Outstanding',
                        rightMetaHtml: `<div class="counter-value" data-target="${totalRankedRev}" data-currency="true" style="font-size:1.15rem; font-weight:800; color:var(--text-primary);">${formatCurr(totalRankedRev)}</div>`,
                        bodyHtml: renderAnimatedCircleChart([
                            { label: 'Paid', value: paidCount, color: '#10b981' },
                            { label: 'Unpaid', value: Math.max(0, analyzedInvoices.length - paidCount), color: '#f59e0b' }
                        ], { centerTitle: `${analyzedInvoices.length}`, centerSubtitle: 'Invoices', size: 165 })
                    })}
                </div>

                ${renderCollapsibleBlock({
                    key: 'top_inv_table',
                    eyebrow: 'Invoice Leaderboard',
                    title: 'Ranked Invoices',
                    rightMetaHtml: `<span style="font-size:0.8rem; color:var(--text-secondary); font-weight:600;">${analyzedInvoices.length} Invoices &bull; ${formatCurr(totalRankedRev)}</span>`,
                    noBodyPadding: true,
                    bodyHtml: `
                        <div class="table-container">
                            <table style="width:100%; border-collapse:collapse; text-align:left;">
                            <thead>
                                <tr style="border-bottom:2px solid var(--border-color); color:var(--text-muted); background:rgba(248,250,252,0.7); font-size:0.85rem;">
                                    <th style="padding:1rem 1.25rem; width:70px;">Rank</th>
                                    <th style="padding:1rem;">Invoice #</th>
                                    <th style="padding:1rem;">Customer / Business</th>
                                    <th style="padding:1rem; ${currentRank === 'HIGHEST_ITEMS' ? 'background:rgba(233,30,99,0.06); font-weight:800;' : ''}">Items</th>
                                    <th style="padding:1rem;">Date</th>
                                    <th style="padding:1rem;">Status</th>
                                    <th style="padding:1rem 1.25rem; ${currentRank === 'HIGHEST_REVENUE' ? 'background:rgba(233,30,99,0.06); font-weight:800;' : ''}">Total Value</th>
                                    ${isLossMode || !userRestrictions.cannotSeeProfit ? `<th style="padding:1rem 1.25rem; ${isLossMode ? 'background:rgba(239,68,68,0.06); font-weight:800;' : ''}">Profit / Loss</th>` : ''}
                                    <th style="padding:1rem; text-align:center; width:90px;">View</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${analyzedInvoices.length === 0 ? `
                                    <tr>
                                        <td colspan="9" style="padding:3.5rem 1.5rem; text-align:center;">
                                            <div style="width:48px; height:48px; border-radius:50%; background:${isLossMode ? 'rgba(16,185,129,0.1)' : 'var(--surface-100)'}; color:${isLossMode ? '#10b981' : 'var(--text-muted)'}; display:inline-flex; align-items:center; justify-content:center; margin-bottom:0.75rem;">
                                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                            </div>
                                            <div style="font-size:1.15rem; font-weight:800; color:var(--text-primary); margin-bottom:0.35rem;">
                                                ${isLossMode ? '0 Loss Invoices Found' : 'No Invoices Found'}
                                            </div>
                                            <div style="color:var(--text-muted); font-size:0.88rem;">
                                                ${isLossMode ? 'There are no invoices containing loss partiality' : 'No invoices recorded matching this filter criteria.'}
                                            </div>
                                        </td>
                                    </tr>
                                ` : ''}
                                ${analyzedInvoices.map((inv, idx) => {
                                    const isPaid = (inv.status || '').toUpperCase() === 'PAID';
                                    const badgeClass = isPaid ? 'badge-paid' : 'badge-unpaid';
                                    const partyName = inv.isBusinessInvoice ? (inv.businessName || inv.clientName || 'Business Partner') : (inv.customerName || 'Customer');
                                    const invTime = getInvoiceTime(inv);
                                    const dateStr = invTime > 0 ? new Date(invTime).toLocaleDateString() : '—';
                                    const isLoss = inv.profit < 0;
                                    const profitColor = isLoss ? '#ef4444' : '#059669';
                                    const profitPrefix = isLoss ? '' : '+';

                                    return `
                                        <tr class="top-invoice-row" data-id="${escapeHtml(inv.id || inv.uniqueId)}" style="border-bottom:1px solid var(--border-color); cursor:pointer; transition:background 0.15s ease;">
                                            <td style="padding:1rem 1.25rem; text-align:center;"><span style="font-weight:700; color:var(--text-muted);">#${idx + 1}</span></td>
                                            <td style="padding:1rem;"><code style="font-family:monospace; background:rgba(0,0,0,0.04); padding:0.2rem 0.4rem; border-radius:4px;">${escapeHtml(inv.uniqueId || inv.busInvNumber || inv.id)}</code></td>
                                            <td style="padding:1rem;">
                                                <strong style="color:var(--text-primary); font-size:0.88rem;">${escapeHtml(partyName)}</strong>
                                                <div style="font-size:0.75rem; color:var(--text-muted);">${inv.isBusinessInvoice ? 'Business Invoice' : 'Customer Invoice'}</div>
                                            </td>
                                            <td style="padding:1rem; font-size:0.88rem; font-weight:600; color:var(--text-primary);">${inv.itemsCount} items</td>
                                            <td style="padding:1rem; font-size:0.85rem; color:var(--text-secondary);">${dateStr}</td>
                                            <td style="padding:1rem;"><span class="${badgeClass}">${escapeHtml(inv.status || 'UNPAID')}</span></td>
                                            <td style="padding:1rem 1.25rem; font-weight:700; color:var(--primary); font-size:1.05rem;">${formatCurr(inv.totalPrice)}</td>
                                            ${isLossMode || !userRestrictions.cannotSeeProfit ? `
                                                <td style="padding:1rem 1.25rem; font-weight:800; color:${profitColor}; font-size:0.95rem;">
                                                    ${userRestrictions.cannotSeeProfit ? '••••' : `${profitPrefix}${formatCurr(inv.profit)}`}
                                                </td>
                                            ` : ''}
                                            <td style="padding:1rem; text-align:center;">
                                                <button class="btn btn-sm btn-secondary btn-open-single-invoice" data-id="${escapeHtml(inv.id || inv.uniqueId)}" style="font-size:0.76rem; font-weight:700; padding:0.35rem 0.65rem;">
                                                    View
                                                </button>
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                `})}
            `;
            animateCounters(container);
            attachBackToHub();
            attachChartTooltips(container);

            container.querySelectorAll('.inv-type-pill').forEach(pill => {
                pill.addEventListener('click', (e) => {
                    e.stopPropagation();
                    reportFilterTypeState.invoices = pill.getAttribute('data-type');
                    renderHighValueInvoices();
                });
            });

            const clientSelect = container.querySelector('#top-inv-client-select');
            if (clientSelect) {
                clientSelect.addEventListener('change', () => {
                    reportInvoiceEntityFilter.selectedClientId = clientSelect.value;
                    renderHighValueInvoices();
                });
            }

            const busSelect = container.querySelector('#top-inv-business-select');
            if (busSelect) {
                busSelect.addEventListener('change', () => {
                    reportInvoiceEntityFilter.selectedBusinessId = busSelect.value;
                    renderHighValueInvoices();
                });
            }

            const clearEntityBtn = container.querySelector('#btn-clear-entity-scope');
            if (clearEntityBtn) {
                clearEntityBtn.addEventListener('click', () => {
                    reportInvoiceEntityFilter.selectedClientId = '';
                    reportInvoiceEntityFilter.selectedBusinessId = '';
                    renderHighValueInvoices();
                });
            }

            attachReportDateFilterEvents(container, dateState, () => {
                renderHighValueInvoices();
            });

            attachReportRankFilterEvents(container, (newRank) => {
                reportRankState.invoices = newRank;
                renderHighValueInvoices();
            });

            container.querySelectorAll('.top-invoice-row, .btn-open-single-invoice').forEach(el => {
                el.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const id = el.getAttribute('data-id');
                    const inv = analyzedInvoices.find(i => String(i.id) === id || String(i.uniqueId) === id);
                    if (inv) {
                        openInvoiceDetailsModal(inv);
                    }
                });
            });

            requestAnimationFrame(() => {
                restoreScrollPosition('analytics_report_HIGH_VALUE_INVOICE', 0);
            });
        };

        // -------------------------------------------------------------------------
        // FEATURE 9: TOP BUSINESSES (HIGH_VALUE_BUSINESS)
        // -------------------------------------------------------------------------
        const renderHighValueBusinesses = () => {
            const activeType = reportFilterTypeState.businesses; // 'ALL', 'BUSINESS', 'CUSTOMER'
            const dateState = reportDateState.businesses;
            const currentRank = reportRankState.businesses;

            let filteredInvoices = allInvoices.filter(inv => isInvoiceInReportDateRange(inv, dateState));
            if (activeType === 'BUSINESS') {
                filteredInvoices = filteredInvoices.filter(inv => inv.isBusinessInvoice);
            } else if (activeType === 'CUSTOMER') {
                filteredInvoices = filteredInvoices.filter(inv => !inv.isBusinessInvoice);
            }

            const busStatsMap = new Map();

            businesses.forEach(b => {
                const bId = String(b.id || b.uniqueId || '').trim();
                const bName = String(b.businessName || b.name || '').trim();
                const key = (bId || bName).toLowerCase();
                if (key) {
                    busStatsMap.set(key, {
                        ...b,
                        id: bId || key,
                        uniqueId: b.uniqueId || bId || key,
                        name: bName || 'Unnamed Business',
                        phone: b.phone || b.contactPhone || b.email || '—',
                        address: b.address || b.businessAddress || 'Commercial Partner',
                        imageUrl: b.imageUrl || b.imageUri || b.logoUrl || b.photoUrl || '',
                        invoices: [],
                        totalRevenue: 0,
                        totalItemsDealer: 0,
                        totalProfit: 0,
                        paidCount: 0,
                        unpaidCount: 0,
                        unpaidBalance: 0
                    });
                }
            });

            filteredInvoices.forEach(inv => {
                if (!inv) return;
                const invBusId = String(inv.businessId || '').trim();
                const invBusName = String(inv.businessName || inv.issuerName || (inv.isBusinessInvoice ? inv.clientName : '') || '').trim();
                if (!invBusId && !invBusName && !inv.isBusinessInvoice) return;

                const primaryKey = (invBusId || invBusName).toLowerCase();
                let match = busStatsMap.get(primaryKey);

                if (!match) {
                    for (const [k, b] of busStatsMap.entries()) {
                        const bNameLower = b.name.toLowerCase();
                        if (invBusId && (b.id.toLowerCase() === invBusId.toLowerCase() || b.uniqueId.toLowerCase() === invBusId.toLowerCase())) {
                            match = b;
                            break;
                        }
                        if (invBusName && (bNameLower === invBusName.toLowerCase() || bNameLower.includes(invBusName.toLowerCase()) || invBusName.toLowerCase().includes(bNameLower))) {
                            match = b;
                            break;
                        }
                    }
                }

                if (!match && (invBusName || invBusId)) {
                    const fallbackName = invBusName || `Business (${invBusId})`;
                    const newKey = primaryKey || fallbackName.toLowerCase();
                    match = {
                        id: invBusId || newKey,
                        uniqueId: invBusId || newKey,
                        name: fallbackName,
                        phone: inv.businessPhone || inv.phone || '—',
                        address: inv.businessAddress || inv.address || 'Commercial Partner',
                        imageUrl: '',
                        invoices: [],
                        totalRevenue: 0,
                        totalItemsDealer: 0,
                        totalProfit: 0,
                        paidCount: 0,
                        unpaidCount: 0,
                        unpaidBalance: 0
                    };
                    busStatsMap.set(newKey, match);
                }

                if (match) {
                    match.invoices.push(inv);
                    const val = Number(inv.totalPrice || inv.total || inv.amount) || 0;
                    match.totalRevenue += val;
                    const items = inv.items || [];
                    const itemsQty = items.reduce((s, it) => s + (Number(it.quantity) || 1), 0);
                    match.totalItemsDealer += itemsQty;
                    const prof = getInvoiceProfit(inv).profit;
                    match.totalProfit += prof;
                    if ((inv.status || '').toUpperCase() === 'PAID') {
                        match.paidCount++;
                    } else {
                        match.unpaidCount++;
                        match.unpaidBalance += val;
                    }
                }
            });

            let busStats = Array.from(busStatsMap.values()).map(b => ({
                ...b,
                invoiceCount: b.invoices.length,
                avgMargin: b.totalRevenue > 0 ? (b.totalProfit / b.totalRevenue) * 100 : 0
            }));

            if (activeType !== 'ALL' || dateState.type !== 'ALL') {
                busStats = busStats.filter(b => b.invoiceCount > 0);
            }

            if (currentRank === 'MOST_INVOICES') {
                busStats.sort((a, b) => b.invoiceCount - a.invoiceCount);
            } else if (currentRank === 'HIGHEST_ITEMS') {
                busStats.sort((a, b) => b.totalItemsDealer - a.totalItemsDealer);
            } else if (currentRank === 'HIGHEST_PROFIT') {
                busStats.sort((a, b) => b.totalProfit - a.totalProfit);
            } else if (currentRank === 'HIGHEST_MARGIN') {
                busStats.sort((a, b) => b.avgMargin - a.avgMargin);
            } else if (currentRank === 'MOST_PAID') {
                busStats.sort((a, b) => b.paidCount - a.paidCount);
            } else if (currentRank === 'MOST_UNPAID') {
                busStats.sort((a, b) => b.unpaidCount - a.unpaidCount || b.unpaidBalance - a.unpaidBalance);
            } else {
                busStats.sort((a, b) => b.totalRevenue - a.totalRevenue);
            }

            const totalBusRevenue = busStats.reduce((s, b) => s + b.totalRevenue, 0);
            const totalBusInvoices = busStats.reduce((s, b) => s + b.invoiceCount, 0);

            const rightActionsHtml = `
                <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap;">
                    <div class="chart-duration-group" style="display:inline-flex; background:var(--surface-100, #F3F4F6); padding:3px; border-radius:8px; border:1px solid var(--border-color, #E5E7EB);">
                        <button type="button" class="bus-type-pill ${activeType === 'ALL' ? 'active' : ''}" data-type="ALL" style="padding:4px 10px; font-size:0.75rem; font-weight:700; border-radius:6px; border:none; background:transparent; cursor:pointer;">All</button>
                        <button type="button" class="bus-type-pill ${activeType === 'BUSINESS' ? 'active' : ''}" data-type="BUSINESS" style="padding:4px 10px; font-size:0.75rem; font-weight:700; border-radius:6px; border:none; background:transparent; cursor:pointer;">Business Invoice</button>
                        <button type="button" class="bus-type-pill ${activeType === 'CUSTOMER' ? 'active' : ''}" data-type="CUSTOMER" style="padding:4px 10px; font-size:0.75rem; font-weight:700; border-radius:6px; border:none; background:transparent; cursor:pointer;">Customer Invoice</button>
                    </div>
                    ${renderDateFilterControlHtml(dateState, 'bus')}
                </div>
            `;

            container.innerHTML = `
                ${getSubHeader('Top Businesses', 'Commercial business partners ranked by transaction volume, activity, and profitability', rightActionsHtml)}

                <!-- ANALYTIC OVERVIEW CARDS & CHARTS FOR TOP BUSINESSES (SINGLE FULL-WIDTH COLLAPSIBLE BLOCKS) -->
                <div style="display:flex; flex-direction:column; gap:1.25rem; margin-bottom:1.5rem;">
                    ${renderCollapsibleBlock({
                        key: 'top_bus_chart',
                        eyebrow: 'Partner Concentration',
                        title: 'Partner Volume Trajectory',
                        rightMetaHtml: `<span class="badge" style="background:rgba(103,58,183,0.1); color:#673AB7; font-weight:800; font-size:0.75rem; padding:3px 10px; border-radius:9999px;">${busStats.length} Total Partners</span>`,
                        bodyHtml: renderAnimatedLineChart(busStats.slice(0, 15).map(b => ({
                            label: b.name.length > 10 ? b.name.substring(0, 9) + '…' : b.name,
                            fullLabel: b.name,
                            value: b.totalRevenue,
                            meta: `${b.invoiceCount} invoices • ${b.itemsCount} units`
                        })), { strokeColor: '#673AB7', height: 220 })
                    })}
                    ${renderCollapsibleBlock({
                        key: 'top_bus_mix',
                        eyebrow: 'Revenue Share',
                        title: 'Commercial Volume Mix',
                        rightMetaHtml: `<div class="counter-value" data-target="${totalBusRevenue}" data-currency="true" style="font-size:1.15rem; font-weight:800; color:var(--text-primary);">${formatCurr(totalBusRevenue)}</div>`,
                        bodyHtml: renderAnimatedCircleChart(
                            busStats.slice(0, 4).map((b, idx) => ({
                                label: b.name.length > 12 ? b.name.substring(0, 11) + '…' : b.name,
                                value: b.totalRevenue,
                                color: ['#673AB7', '#2563eb', '#10b981', '#f59e0b'][idx] || '#8b5cf6'
                            })).concat(busStats.length > 4 ? [{
                                label: 'Others',
                                value: busStats.slice(4).reduce((s, b) => s + b.totalRevenue, 0),
                                color: '#94a3b8'
                            }] : []),
                            { centerTitle: `${totalBusInvoices}`, centerSubtitle: 'Invoices', size: 165 }
                        )
                    })}
                </div>

                <!-- RANK FILTER BAR -->
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.75rem;">
                    <div>
                        ${renderRankFilterControlHtml(BUSINESS_RANK_OPTIONS, currentRank, 'bus')}
                    </div>
                    <div style="font-size:0.8rem; color:var(--text-secondary); font-weight:600;">
                        Showing <strong style="color:var(--text-primary);">${busStats.length}</strong> partners &bull; <strong style="color:var(--text-primary);">${formatNum(totalBusInvoices)}</strong> invoices
                    </div>
                </div>

                ${renderCollapsibleBlock({
                    key: 'top_bus_table',
                    eyebrow: 'Business Leaderboard',
                    title: 'Ranked Commercial Partners',
                    rightMetaHtml: `<span style="font-size:0.8rem; color:var(--text-secondary); font-weight:600;">${busStats.length} Partners</span>`,
                    noBodyPadding: true,
                    bodyHtml: `
                        <div class="table-container">
                            <table style="width:100%; border-collapse:collapse; text-align:left;">
                            <thead>
                                <tr style="border-bottom:2px solid var(--border-color); color:var(--text-muted); background:rgba(248,250,252,0.7); font-size:0.85rem;">
                                    <th style="padding:1rem 1.25rem; width:70px;">Rank</th>
                                    <th style="padding:1rem;">Business Name</th>
                                    <th style="padding:1rem;">Contact &amp; Phone</th>
                                    <th style="padding:1rem; ${currentRank === 'MOST_INVOICES' || currentRank === 'MOST_PAID' || currentRank === 'MOST_UNPAID' ? 'background:rgba(103,58,183,0.06); font-weight:800;' : ''}">Invoices</th>
                                    <th style="padding:1rem; ${currentRank === 'HIGHEST_ITEMS' ? 'background:rgba(103,58,183,0.06); font-weight:800;' : ''}">Items Dealt</th>
                                    ${userRestrictions.cannotSeeProfit ? '' : `<th style="padding:1rem; ${currentRank === 'HIGHEST_PROFIT' || currentRank === 'HIGHEST_MARGIN' ? 'background:rgba(103,58,183,0.06); font-weight:800;' : ''}">Profit (Margin)</th>`}
                                    <th style="padding:1rem 1.25rem; ${currentRank === 'HIGHEST_REVENUE' ? 'background:rgba(103,58,183,0.06); font-weight:800;' : ''}">Total Volume</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${busStats.length === 0 ? '<tr><td colspan="7" style="padding:2rem; text-align:center; color:var(--text-muted);">No businesses found for selected filter.</td></tr>' : ''}
                                ${busStats.map((b, idx) => {
                                    const bImg = b.imageUrl || b.imageUri || b.logoUrl || b.photoUrl || '';
                                    const bInitials = (b.name || 'B').trim().substring(0, 2).toUpperCase();
                                    const avatarHtml = bImg ? `
                                        <img src="${escapeHtml(bImg)}" alt="" style="width:34px; height:34px; border-radius:8px; object-fit:cover; border:1px solid var(--border-color); flex-shrink:0; background:var(--surface-100);" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                                        <div style="display:none; width:34px; height:34px; border-radius:8px; background:var(--surface-100); align-items:center; justify-content:center; font-weight:700; font-size:0.75rem; border:1px solid var(--border-color); flex-shrink:0; color:var(--text-primary);">${bInitials}</div>
                                    ` : `
                                        <div style="width:34px; height:34px; border-radius:8px; background:var(--surface-100); display:flex; align-items:center; justify-content:center; font-weight:700; font-size:0.75rem; border:1px solid var(--border-color); flex-shrink:0; color:var(--text-primary);">${bInitials}</div>
                                    `;

                                    let invoicePill = `<span class="badge" style="background:rgba(103,58,183,0.1); color:#673AB7; font-weight:700;">${b.invoiceCount} Invoices</span>`;
                                    if (currentRank === 'MOST_UNPAID') {
                                        invoicePill = `<span class="badge" style="background:rgba(239,68,68,0.12); color:#dc2626; font-weight:800; font-size:0.78rem; padding:4px 8px; border-radius:6px;">${b.unpaidCount} Unpaid &bull; ${formatCurr(b.unpaidBalance)}</span>`;
                                    } else if (currentRank === 'MOST_PAID') {
                                        invoicePill = `<span class="badge" style="background:rgba(16,185,129,0.12); color:#059669; font-weight:800; font-size:0.78rem; padding:4px 8px; border-radius:6px;">${b.paidCount} Paid</span>`;
                                    }

                                    return `
                                        <tr class="business-rank-row" data-id="${escapeHtml(b.id || b.uniqueId)}" style="border-bottom:1px solid var(--border-color); cursor:pointer;">
                                            <td style="padding:1rem 1.25rem; text-align:center;"><span style="font-weight:700; color:var(--text-muted);">#${idx + 1}</span></td>
                                            <td style="padding:1rem;">
                                                <div style="display:flex; align-items:center; gap:0.75rem;">
                                                    ${avatarHtml}
                                                    <div>
                                                        <strong style="color:var(--text-primary); font-size:0.92rem;">${escapeHtml(b.name)}</strong>
                                                        <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(b.address || 'Commercial Partner')}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td style="padding:1rem; font-size:0.85rem; color:var(--text-secondary);">${escapeHtml(b.phone || b.email || '—')}</td>
                                            <td style="padding:1rem;">${invoicePill}</td>
                                            <td style="padding:1rem; font-size:0.88rem; font-weight:600; color:var(--text-primary);">${formatNum(b.totalItemsDealer)} units</td>
                                            ${userRestrictions.cannotSeeProfit ? '' : `
                                                <td style="padding:1rem; font-size:0.88rem; font-weight:700; color:#059669;">
                                                    +${formatCurr(b.totalProfit)}
                                                    <span style="font-size:0.75rem; font-weight:600; color:var(--text-muted); margin-left:4px;">(${b.avgMargin.toFixed(1)}%)</span>
                                                </td>
                                            `}
                                            <td style="padding:1rem 1.25rem; font-weight:700; color:var(--primary); font-size:1.05rem;">${formatCurr(b.totalRevenue)}</td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                `})}
            `;
            animateCounters(container);
            attachBackToHub();
            attachChartTooltips(container);

            // 3-way toggle events
            container.querySelectorAll('.bus-type-pill').forEach(pill => {
                pill.addEventListener('click', (e) => {
                    e.stopPropagation();
                    reportFilterTypeState.businesses = pill.getAttribute('data-type');
                    renderHighValueBusinesses();
                });
            });

            attachReportDateFilterEvents(container, dateState, () => {
                renderHighValueBusinesses();
            });

            attachReportRankFilterEvents(container, (newRank) => {
                reportRankState.businesses = newRank;
                renderHighValueBusinesses();
            });

            container.querySelectorAll('.business-rank-row').forEach(row => {
                row.addEventListener('click', () => {
                    const id = row.getAttribute('data-id');
                    const found = busStats.find(b => String(b.id) === id || String(b.uniqueId) === id);
                    if (found && found.invoices.length > 0) {
                        saveScrollPosition('analytics_report_HIGH_VALUE_BUSINESS');
                        drilldownState = {
                            type: 'BUSINESS',
                            key: id,
                            title: `Business Invoices: ${found.name}`,
                            invoices: found.invoices
                        };
                        renderDrilldownInvoices();
                        resetScrollToTop();
                    } else {
                        showAlert('No invoices found for this business yet.', 'info');
                    }
                });
            });

            requestAnimationFrame(() => {
                restoreScrollPosition('analytics_report_HIGH_VALUE_BUSINESS', 0);
            });
        };

        // -------------------------------------------------------------------------
        // FEATURE 10: TOP CLIENTS (HIGH_VALUE_CLIENT)
        // -------------------------------------------------------------------------
        const renderHighValueClients = () => {
            const activeType = reportFilterTypeState.clients; // 'ALL', 'CLIENT', 'CUSTOMER'
            const dateState = reportDateState.clients;
            const currentRank = reportRankState.clients;

            let filteredInvoices = allInvoices.filter(inv => isInvoiceInReportDateRange(inv, dateState));
            if (activeType === 'CLIENT') {
                filteredInvoices = filteredInvoices.filter(inv => inv.isBusinessInvoice || inv.clientId);
            } else if (activeType === 'CUSTOMER') {
                filteredInvoices = filteredInvoices.filter(inv => !inv.isBusinessInvoice && !inv.clientId);
            }

            const clientStatsMap = new Map();

            allCustomers.forEach(c => {
                const cId = String(c.id || c.uniqueId || '').trim();
                const cName = String(c.name || '').trim();
                const key = (cId || cName).toLowerCase();
                if (key) {
                    clientStatsMap.set(key, {
                        ...c,
                        id: cId || key,
                        uniqueId: c.uniqueId || cId || key,
                        name: cName || 'Unnamed Client',
                        phone: c.phone || c.contactPhone || c.email || '—',
                        address: c.address || 'Direct Customer',
                        imageUrl: c.imageUrl || c.imageUri || c.photoUrl || '',
                        invoices: [],
                        totalRevenue: 0,
                        totalItemsBought: 0,
                        totalProfit: 0,
                        paidCount: 0,
                        unpaidCount: 0,
                        unpaidBalance: 0
                    });
                }
            });

            filteredInvoices.forEach(inv => {
                if (!inv) return;
                const invCliId = String(inv.clientId || inv.customerId || '').trim();
                const invCliName = String(inv.clientName || inv.customerName || inv.recipientName || (inv.isBusinessInvoice ? '' : inv.name) || '').trim();
                if (!invCliId && !invCliName) return;

                const primaryKey = (invCliId || invCliName).toLowerCase();
                let match = clientStatsMap.get(primaryKey);

                if (!match) {
                    for (const [k, c] of clientStatsMap.entries()) {
                        const cNameLower = c.name.toLowerCase();
                        if (invCliId && (c.id.toLowerCase() === invCliId.toLowerCase() || c.uniqueId.toLowerCase() === invCliId.toLowerCase())) {
                            match = c;
                            break;
                        }
                        if (invCliName && (cNameLower === invCliName.toLowerCase() || cNameLower.includes(invCliName.toLowerCase()) || invCliName.toLowerCase().includes(cNameLower))) {
                            match = c;
                            break;
                        }
                    }
                }

                if (!match && (invCliName || invCliId)) {
                    const fallbackName = invCliName || `Client (${invCliId})`;
                    const newKey = primaryKey || fallbackName.toLowerCase();
                    match = {
                        id: invCliId || newKey,
                        uniqueId: invCliId || newKey,
                        name: fallbackName,
                        phone: inv.customerPhone || inv.phone || '—',
                        address: inv.customerAddress || 'Direct Customer',
                        imageUrl: '',
                        invoices: [],
                        totalRevenue: 0,
                        totalItemsBought: 0,
                        totalProfit: 0,
                        paidCount: 0,
                        unpaidCount: 0,
                        unpaidBalance: 0
                    };
                    clientStatsMap.set(newKey, match);
                }

                if (match) {
                    match.invoices.push(inv);
                    const val = Number(inv.totalPrice || inv.total || inv.amount) || 0;
                    match.totalRevenue += val;
                    const items = inv.items || [];
                    const itemsQty = items.reduce((s, it) => s + (Number(it.quantity) || 1), 0);
                    match.totalItemsBought += itemsQty;
                    const prof = getInvoiceProfit(inv).profit;
                    match.totalProfit += prof;
                    if ((inv.status || '').toUpperCase() === 'PAID') {
                        match.paidCount++;
                    } else {
                        match.unpaidCount++;
                        match.unpaidBalance += val;
                    }
                }
            });

            let clientStats = Array.from(clientStatsMap.values()).map(c => ({
                ...c,
                invoiceCount: c.invoices.length,
                avgMargin: c.totalRevenue > 0 ? (c.totalProfit / c.totalRevenue) * 100 : 0
            }));

            if (activeType !== 'ALL' || dateState.type !== 'ALL') {
                clientStats = clientStats.filter(c => c.invoiceCount > 0);
            }

            if (currentRank === 'MOST_INVOICES') {
                clientStats.sort((a, b) => b.invoiceCount - a.invoiceCount);
            } else if (currentRank === 'HIGHEST_ITEMS') {
                clientStats.sort((a, b) => b.totalItemsBought - a.totalItemsBought);
            } else if (currentRank === 'HIGHEST_PROFIT') {
                clientStats.sort((a, b) => b.totalProfit - a.totalProfit);
            } else if (currentRank === 'HIGHEST_MARGIN') {
                clientStats.sort((a, b) => b.avgMargin - a.avgMargin);
            } else if (currentRank === 'MOST_PAID') {
                clientStats.sort((a, b) => b.paidCount - a.paidCount);
            } else if (currentRank === 'MOST_UNPAID') {
                clientStats.sort((a, b) => b.unpaidCount - a.unpaidCount || b.unpaidBalance - a.unpaidBalance);
            } else {
                clientStats.sort((a, b) => b.totalRevenue - a.totalRevenue);
            }

            const totalClientRevenue = clientStats.reduce((s, c) => s + c.totalRevenue, 0);
            const totalClientInvoices = clientStats.reduce((s, c) => s + c.invoiceCount, 0);

            const rightActionsHtml = `
                <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap;">
                    <div class="chart-duration-group" style="display:inline-flex; background:var(--surface-100, #F3F4F6); padding:3px; border-radius:8px; border:1px solid var(--border-color, #E5E7EB);">
                        <button type="button" class="cli-type-pill ${activeType === 'ALL' ? 'active' : ''}" data-type="ALL" style="padding:4px 10px; font-size:0.75rem; font-weight:700; border-radius:6px; border:none; background:transparent; cursor:pointer;">All</button>
                        <button type="button" class="cli-type-pill ${activeType === 'CLIENT' ? 'active' : ''}" data-type="CLIENT" style="padding:4px 10px; font-size:0.75rem; font-weight:700; border-radius:6px; border:none; background:transparent; cursor:pointer;">Client</button>
                        <button type="button" class="cli-type-pill ${activeType === 'CUSTOMER' ? 'active' : ''}" data-type="CUSTOMER" style="padding:4px 10px; font-size:0.75rem; font-weight:700; border-radius:6px; border:none; background:transparent; cursor:pointer;">Customer</button>
                    </div>
                    ${renderDateFilterControlHtml(dateState, 'cli')}
                </div>
            `;

            container.innerHTML = `
                ${getSubHeader('Top Clients & Customers', 'Highest lifetime value (LTV) clients ranked by spending, volume, and payment fulfillment', rightActionsHtml)}

                <!-- ANALYTIC OVERVIEW CARDS & CHARTS FOR TOP CLIENTS (SINGLE FULL-WIDTH COLLAPSIBLE BLOCKS) -->
                <div style="display:flex; flex-direction:column; gap:1.25rem; margin-bottom:1.5rem;">
                    ${renderCollapsibleBlock({
                        key: 'top_cli_chart',
                        eyebrow: 'Client Concentration',
                        title: 'Client Spending Trajectory',
                        rightMetaHtml: `<span class="badge" style="background:rgba(0,188,212,0.1); color:#00BCD4; font-weight:800; font-size:0.75rem; padding:3px 10px; border-radius:9999px;">${clientStats.length} Total Accounts</span>`,
                        bodyHtml: renderAnimatedLineChart(clientStats.slice(0, 15).map(c => ({
                            label: c.name.length > 10 ? c.name.substring(0, 9) + '…' : c.name,
                            fullLabel: c.name,
                            value: c.totalRevenue,
                            meta: `${c.invoiceCount} invoices • ${c.itemsCount} units${c.unpaidCount > 0 ? ` • ${c.unpaidCount} unpaid` : ''}`
                        })), { strokeColor: '#00BCD4', height: 220 })
                    })}
                    ${renderCollapsibleBlock({
                        key: 'top_cli_mix',
                        eyebrow: 'Spend Share',
                        title: 'Customer Spend Share',
                        rightMetaHtml: `<div class="counter-value" data-target="${totalClientRevenue}" data-currency="true" style="font-size:1.15rem; font-weight:800; color:var(--text-primary);">${formatCurr(totalClientRevenue)}</div>`,
                        bodyHtml: renderAnimatedCircleChart(
                            clientStats.slice(0, 4).map((c, idx) => ({
                                label: c.name.length > 12 ? c.name.substring(0, 11) + '…' : c.name,
                                value: c.totalRevenue,
                                color: ['#00BCD4', '#059669', '#3b82f6', '#f59e0b'][idx] || '#06b6d4'
                            })).concat(clientStats.length > 4 ? [{
                                label: 'Others',
                                value: clientStats.slice(4).reduce((s, c) => s + c.totalRevenue, 0),
                                color: '#94a3b8'
                            }] : []),
                            { centerTitle: `${totalClientInvoices}`, centerSubtitle: 'Invoices', size: 165 }
                        )
                    })}
                </div>

                <!-- RANK FILTER BAR -->
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.75rem;">
                    <div>
                        ${renderRankFilterControlHtml(CLIENT_RANK_OPTIONS, currentRank, 'cli')}
                    </div>
                    <div style="font-size:0.8rem; color:var(--text-secondary); font-weight:600;">
                        Showing <strong style="color:var(--text-primary);">${clientStats.length}</strong> accounts &bull; <strong style="color:var(--text-primary);">${formatNum(totalClientInvoices)}</strong> invoices
                    </div>
                </div>

                ${renderCollapsibleBlock({
                    key: 'top_cli_table',
                    eyebrow: 'Client Leaderboard',
                    title: 'Ranked Clients & Customers',
                    rightMetaHtml: `<span style="font-size:0.8rem; color:var(--text-secondary); font-weight:600;">${clientStats.length} Accounts</span>`,
                    noBodyPadding: true,
                    bodyHtml: `
                        <div class="table-container">
                            <table style="width:100%; border-collapse:collapse; text-align:left;">
                            <thead>
                                <tr style="border-bottom:2px solid var(--border-color); color:var(--text-muted); background:rgba(248,250,252,0.7); font-size:0.85rem;">
                                    <th style="padding:1rem 1.25rem; width:70px;">Rank</th>
                                    <th style="padding:1rem;">Client Name</th>
                                    <th style="padding:1rem;">Contact Info</th>
                                    <th style="padding:1rem; ${currentRank === 'MOST_INVOICES' || currentRank === 'MOST_PAID' || currentRank === 'MOST_UNPAID' ? 'background:rgba(0,188,212,0.06); font-weight:800;' : ''}">Invoices</th>
                                    <th style="padding:1rem; ${currentRank === 'HIGHEST_ITEMS' ? 'background:rgba(0,188,212,0.06); font-weight:800;' : ''}">Items Bought</th>
                                    ${userRestrictions.cannotSeeProfit ? '' : `<th style="padding:1rem; ${currentRank === 'HIGHEST_PROFIT' || currentRank === 'HIGHEST_MARGIN' ? 'background:rgba(0,188,212,0.06); font-weight:800;' : ''}">Profit (Margin)</th>`}
                                    <th style="padding:1rem 1.25rem; ${currentRank === 'HIGHEST_REVENUE' ? 'background:rgba(0,188,212,0.06); font-weight:800;' : ''}">Lifetime Spend</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${clientStats.length === 0 ? '<tr><td colspan="7" style="padding:2rem; text-align:center; color:var(--text-muted);">No clients found for selected filter.</td></tr>' : ''}
                                ${clientStats.map((c, idx) => {
                                    const cImg = c.imageUrl || c.imageUri || c.photoUrl || '';
                                    const cInitials = (c.name || 'C').trim().substring(0, 2).toUpperCase();
                                    const avatarHtml = cImg ? `
                                        <img src="${escapeHtml(cImg)}" alt="" style="width:34px; height:34px; border-radius:8px; object-fit:cover; border:1px solid var(--border-color); flex-shrink:0; background:var(--surface-100);" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';" />
                                        <div style="display:none; width:34px; height:34px; border-radius:8px; background:var(--surface-100); align-items:center; justify-content:center; font-weight:700; font-size:0.75rem; border:1px solid var(--border-color); flex-shrink:0; color:var(--text-primary);">${cInitials}</div>
                                    ` : `
                                        <div style="width:34px; height:34px; border-radius:8px; background:var(--surface-100); display:flex; align-items:center; justify-content:center; font-weight:700; font-size:0.75rem; border:1px solid var(--border-color); flex-shrink:0; color:var(--text-primary);">${cInitials}</div>
                                    `;

                                    let invoicePill = `<span class="badge" style="background:rgba(0,188,212,0.1); color:#00BCD4; font-weight:700;">${c.invoiceCount} Invoices</span>`;
                                    if (currentRank === 'MOST_UNPAID') {
                                        invoicePill = `<span class="badge" style="background:rgba(239,68,68,0.12); color:#dc2626; font-weight:800; font-size:0.78rem; padding:4px 8px; border-radius:6px;">${c.unpaidCount} Unpaid &bull; ${formatCurr(c.unpaidBalance)} Due</span>`;
                                    } else if (currentRank === 'MOST_PAID') {
                                        invoicePill = `<span class="badge" style="background:rgba(16,185,129,0.12); color:#059669; font-weight:800; font-size:0.78rem; padding:4px 8px; border-radius:6px;">${c.paidCount} Paid</span>`;
                                    }

                                    return `
                                        <tr class="client-rank-row" data-id="${escapeHtml(c.id || c.uniqueId)}" style="border-bottom:1px solid var(--border-color); cursor:pointer;">
                                            <td style="padding:1rem 1.25rem; text-align:center;"><span style="font-weight:700; color:var(--text-muted);">#${idx + 1}</span></td>
                                            <td style="padding:1rem;">
                                                <div style="display:flex; align-items:center; gap:0.75rem;">
                                                    ${avatarHtml}
                                                    <div>
                                                        <strong style="color:var(--text-primary); font-size:0.92rem;">${escapeHtml(c.name)}</strong>
                                                        <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(c.address || 'Direct Customer')}</div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td style="padding:1rem; font-size:0.85rem; color:var(--text-secondary);">${escapeHtml(c.phone || c.email || '—')}</td>
                                            <td style="padding:1rem;">${invoicePill}</td>
                                            <td style="padding:1rem; font-size:0.88rem; font-weight:600; color:var(--text-primary);">${formatNum(c.totalItemsBought)} units</td>
                                            ${userRestrictions.cannotSeeProfit ? '' : `
                                                <td style="padding:1rem; font-size:0.88rem; font-weight:700; color:#059669;">
                                                    +${formatCurr(c.totalProfit)}
                                                    <span style="font-size:0.75rem; font-weight:600; color:var(--text-muted); margin-left:4px;">(${c.avgMargin.toFixed(1)}%)</span>
                                                </td>
                                            `}
                                            <td style="padding:1rem 1.25rem; font-weight:700; color:var(--primary); font-size:1.05rem;">${formatCurr(c.totalRevenue)}</td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                `})}
            `;
            animateCounters(container);
            attachBackToHub();
            attachChartTooltips(container);

            container.querySelectorAll('.cli-type-pill').forEach(pill => {
                pill.addEventListener('click', (e) => {
                    e.stopPropagation();
                    reportFilterTypeState.clients = pill.getAttribute('data-type');
                    renderHighValueClients();
                });
            });

            attachReportDateFilterEvents(container, dateState, () => {
                renderHighValueClients();
            });

            attachReportRankFilterEvents(container, (newRank) => {
                reportRankState.clients = newRank;
                renderHighValueClients();
            });

            container.querySelectorAll('.client-rank-row').forEach(row => {
                row.addEventListener('click', () => {
                    const id = row.getAttribute('data-id');
                    const found = clientStats.find(c => String(c.id) === id || String(c.uniqueId) === id);
                    if (found && found.invoices.length > 0) {
                        saveScrollPosition('analytics_report_HIGH_VALUE_CLIENT');
                        drilldownState = {
                            type: 'CLIENT',
                            key: id,
                            title: `Client Invoices: ${found.name}`,
                            invoices: found.invoices
                        };
                        renderDrilldownInvoices();
                        resetScrollToTop();
                    } else {
                        showAlert('No invoices recorded for this client yet.', 'info');
                    }
                });
            });

            requestAnimationFrame(() => {
                restoreScrollPosition('analytics_report_HIGH_VALUE_CLIENT', 0);
            });
        };

        // -------------------------------------------------------------------------
        // FEATURE 11: TOP PROFIT INVOICES (PROFITED_INVOICE)
        // -------------------------------------------------------------------------
        const renderProfitedInvoices = () => {
            const dateState = reportDateState.profitInvoices;
            const currentRank = reportRankState.profitInvoices;

            const filteredInvoices = allInvoices.filter(inv => isInvoiceInReportDateRange(inv, dateState));
            const sortedByProfit = filteredInvoices.map(inv => ({
                ...inv,
                ...getInvoiceProfit(inv)
            }));

            if (currentRank === 'HIGHEST_MARGIN') {
                sortedByProfit.sort((a, b) => b.margin - a.margin);
            } else {
                sortedByProfit.sort((a, b) => b.profit - a.profit);
            }

            const totalGrossRev = sortedByProfit.reduce((s, i) => s + (Number(i.total) || Number(i.totalPrice) || 0), 0);
            const totalNetProfit = sortedByProfit.reduce((s, i) => s + (Number(i.profit) || 0), 0);
            const avgMargin = totalGrossRev > 0 ? (totalNetProfit / totalGrossRev) * 100 : 0;
            const peakProfit = sortedByProfit.length > 0 ? Math.max(0, sortedByProfit[0].profit) : 0;

            const highMargin = sortedByProfit.filter(i => i.margin >= 30);
            const midMargin = sortedByProfit.filter(i => i.margin >= 15 && i.margin < 30);
            const lowMargin = sortedByProfit.filter(i => i.margin >= 0 && i.margin < 15);
            const lossMargin = sortedByProfit.filter(i => i.margin < 0);

            const marginMixData = [
                { label: 'High (≥30%)', value: highMargin.length, color: '#10b981' },
                { label: 'Mid (15-30%)', value: midMargin.length, color: '#3b82f6' },
                { label: 'Slim (0-15%)', value: lowMargin.length, color: '#f59e0b' }
            ];
            if (lossMargin.length > 0) {
                marginMixData.push({ label: 'Deficit (<0%)', value: lossMargin.length, color: '#ef4444' });
            }

            const rightActionsHtml = `
                <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap;">
                    ${renderRankFilterControlHtml(PROFIT_INVOICE_RANK_OPTIONS, currentRank, 'prof')}
                    ${renderDateFilterControlHtml(dateState, 'prof')}
                </div>
            `;

            container.innerHTML = `
                ${getSubHeader('Top Profit Invoices', 'Sales transactions ranked by net profit margin and total earnings', rightActionsHtml)}

                <!-- ANALYTIC OVERVIEW & CHARTS FOR PROFITED INVOICES (SINGLE FULL-WIDTH COLLAPSIBLE BLOCKS) -->
                <div style="display:flex; flex-direction:column; gap:1.25rem; margin-bottom:1.5rem;">
                    ${renderCollapsibleBlock({
                        key: 'top_prof_chart',
                        eyebrow: 'Profit Trajectory Curve',
                        title: currentRank === 'HIGHEST_MARGIN' ? 'Top Margin Rates' : 'Top 10 Profit Yields',
                        rightMetaHtml: `<span class="badge" style="background:rgba(16,185,129,0.1); color:#059669; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">${currentRank === 'HIGHEST_MARGIN' ? `Peak: ${sortedByProfit.length > 0 ? sortedByProfit[0].margin.toFixed(1) : 0}%` : `Peak: ${formatCurr(peakProfit)}`}</span>`,
                        bodyHtml: renderAnimatedLineChart(sortedByProfit.slice(0, 10).map((inv, idx) => ({
                            label: `#${idx + 1}`,
                            value: currentRank === 'HIGHEST_MARGIN' ? Math.max(0, inv.margin) : Math.max(0, inv.profit)
                        })), { strokeColor: '#10b981', height: 220, dropBars: true })
                    })}
                    ${renderCollapsibleBlock({
                        key: 'top_prof_mix',
                        eyebrow: 'Margin Concentration',
                        title: 'Total Net Profit',
                        rightMetaHtml: `<div class="counter-value" data-target="${userRestrictions.cannotSeeProfit ? 0 : totalNetProfit}" data-currency="true" style="font-size:1.15rem; font-weight:800; color:#059669;">${userRestrictions.cannotSeeProfit ? '••••' : formatCurr(totalNetProfit)}</div>`,
                        bodyHtml: renderAnimatedCircleChart(marginMixData, { centerTitle: `${sortedByProfit.length}`, centerSubtitle: 'Invoices', size: 165 })
                    })}
                </div>

                ${renderCollapsibleBlock({
                    key: 'top_prof_table',
                    eyebrow: 'Profit Leaderboard',
                    title: 'Ranked Profit Invoices',
                    rightMetaHtml: `<span style="font-size:0.8rem; color:var(--text-secondary); font-weight:600;">${sortedByProfit.length} Invoices</span>`,
                    noBodyPadding: true,
                    bodyHtml: `
                        <div class="table-container">
                            <table style="width:100%; border-collapse:collapse; text-align:left;">
                            <thead>
                                <tr style="border-bottom:2px solid var(--border-color); color:var(--text-muted); background:rgba(248,250,252,0.7); font-size:0.85rem;">
                                    <th style="padding:1rem 1.25rem; width:70px;">Rank</th>
                                    <th style="padding:1rem;">Invoice #</th>
                                    <th style="padding:1rem;">Gross Revenue</th>
                                    <th style="padding:1rem; ${currentRank === 'HIGHEST_MARGIN' ? 'background:rgba(16,185,129,0.06); font-weight:800;' : ''}">Profit Margin</th>
                                    <th style="padding:1rem 1.25rem; ${currentRank === 'HIGHEST_PROFIT' ? 'background:rgba(16,185,129,0.06); font-weight:800;' : ''}">Net Profit</th>
                                    <th style="padding:1rem; text-align:center; width:90px;">View</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${sortedByProfit.length === 0 ? '<tr><td colspan="6" style="padding:2rem; text-align:center; color:var(--text-muted);">No invoices available in this period.</td></tr>' : ''}
                                ${sortedByProfit.map((inv, idx) => {
                                    const marginStyle = currentRank === 'HIGHEST_MARGIN' ? 'background:rgba(16,185,129,0.18); color:#047857; font-weight:800; font-size:0.82rem;' : 'background:rgba(16,185,129,0.1); color:#059669; font-weight:700;';
                                    const profitStyle = currentRank === 'HIGHEST_PROFIT' ? 'font-weight:800; color:#047857; font-size:1.15rem;' : 'font-weight:700; color:#059669; font-size:1.05rem;';
                                    return `
                                        <tr class="profited-invoice-row" data-id="${escapeHtml(inv.id || inv.uniqueId)}" style="border-bottom:1px solid var(--border-color); cursor:pointer; transition:background 0.15s ease;">
                                            <td style="padding:1rem 1.25rem; text-align:center;"><span style="font-weight:700; color:var(--text-muted);">#${idx + 1}</span></td>
                                            <td style="padding:1rem;">
                                                <code style="font-family:monospace; background:rgba(0,0,0,0.04); padding:0.2rem 0.4rem; border-radius:4px;">${escapeHtml(inv.uniqueId || inv.busInvNumber || inv.id)}</code>
                                                <div style="font-size:0.75rem; color:var(--text-muted); margin-top:2px;">${inv.isBusinessInvoice ? 'Business Invoice' : 'Customer Invoice'}</div>
                                            </td>
                                            <td style="padding:1rem; font-weight:600; color:var(--text-primary); font-size:0.92rem;">${formatCurr(inv.total)}</td>
                                            <td style="padding:1rem;"><span class="badge" style="${marginStyle}">${userRestrictions.cannotSeeProfit ? '••••' : `+${inv.margin.toFixed(1)}% Margin`}</span></td>
                                            <td style="padding:1rem 1.25rem; ${profitStyle}">${userRestrictions.cannotSeeProfit ? '••••' : `+${formatCurr(inv.profit)}`}</td>
                                            <td style="padding:1rem; text-align:center;">
                                                <button type="button" class="btn btn-sm btn-secondary btn-open-profit-invoice" data-id="${escapeHtml(inv.id || inv.uniqueId)}" style="font-size:0.76rem; font-weight:700; padding:0.35rem 0.65rem;">
                                                    View
                                                </button>
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                `})}
            `;
            animateCounters(container);
            attachBackToHub();
            attachChartTooltips(container);

            attachReportDateFilterEvents(container, dateState, () => {
                renderProfitedInvoices();
            });

            attachReportRankFilterEvents(container, (newRank) => {
                reportRankState.profitInvoices = newRank;
                renderProfitedInvoices();
            });

            container.querySelectorAll('.profited-invoice-row, .btn-open-profit-invoice').forEach(el => {
                el.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const id = el.getAttribute('data-id');
                    const inv = sortedByProfit.find(i => String(i.id) === id || String(i.uniqueId) === id);
                    if (inv) {
                        openInvoiceDetailsModal(inv);
                    }
                });
            });

            requestAnimationFrame(() => {
                restoreScrollPosition('analytics_report_PROFITED_INVOICE', 0);
            });
        };

        // -------------------------------------------------------------------------
        // FEATURE 12: PROFIT REPORT (PROFIT_DATA)
        // -------------------------------------------------------------------------
        let profitTimeframe = 'MONTH'; // 'WEEK', 'MONTH', 'YEAR'

        const renderProfitReport = () => {
            const now = new Date();
            let startMs = 0;
            let label = '';

            if (profitTimeframe === 'WEEK') {
                const cur = new Date();
                const day = cur.getDay();
                const diff = cur.getDate() - day + (day === 0 ? -6 : 1);
                const startOfWeek = new Date(cur.setDate(diff));
                startOfWeek.setHours(0, 0, 0, 0);
                startMs = startOfWeek.getTime();
                label = 'This Current Week';
            } else if (profitTimeframe === 'MONTH') {
                startMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
                label = `${now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`;
            } else if (profitTimeframe === 'YEAR') {
                startMs = new Date(now.getFullYear(), 0, 1).getTime();
                label = `Year ${now.getFullYear()}`;
            }

            const periodInvoices = allInvoices.filter(inv => getInvoiceTime(inv) >= startMs);
            const grossRev = periodInvoices.reduce((a, b) => a + (Number(b.totalPrice) || 0), 0);
            const netProfit = periodInvoices.reduce((a, b) => a + getInvoiceProfit(b).profit, 0);
            const cogs = grossRev - netProfit;
            const margin = grossRev > 0 ? (netProfit / grossRev) * 100 : 0;

            // Radar Quality Assessment for Profit Dimensions (Image 6 style)
            const marginScore = Math.min(Math.round(margin * 2), 100);
            const profitVolScore = Math.min(periodInvoices.length * 15, 100);
            const cogsScore = Math.max(0, 100 - Math.min(Math.round((cogs / (grossRev || 1)) * 100), 100));
            const settlementRate = periodInvoices.length > 0 ? (periodInvoices.filter(i => (i.status || '').toUpperCase() === 'PAID').length / periodInvoices.length) * 100 : 0;
            const radarAxes = ['Margin %', 'Profit Vol', 'COGS Cont.', 'Settlement', 'Yield'];
            const radarSeries = [
                { label: 'Profit Health', color: '#10b981', values: [marginScore, profitVolScore, cogsScore, Math.round(settlementRate), 85] }
            ];

            container.innerHTML = `
                ${getSubHeader('Profit Report', `Timeframe profitability analysis for ${label}`)}

                <!-- TIMEFRAME SWITCHER -->
                <div style="display:flex; gap:0.5rem; margin-bottom:1.5rem;">
                    <button class="btn btn-sm ${profitTimeframe === 'WEEK' ? 'btn-primary' : 'btn-secondary'}" id="btn-ptf-week">This Week</button>
                    <button class="btn btn-sm ${profitTimeframe === 'MONTH' ? 'btn-primary' : 'btn-secondary'}" id="btn-ptf-month">This Month</button>
                    <button class="btn btn-sm ${profitTimeframe === 'YEAR' ? 'btn-primary' : 'btn-secondary'}" id="btn-ptf-year">This Year</button>
                </div>

                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:1.25rem; margin-bottom:1.75rem;">
                    <div class="card" style="padding:1.4rem; border-left:4px solid #10b981;">
                        <div style="font-size:0.78rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Net Profit</div>
                        <div style="font-size:1.85rem; font-weight:700; color:#059669; margin-top:0.35rem;">${userRestrictions.cannotSeeProfit ? '••••' : `+${formatCurr(netProfit)}`}</div>
                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.25rem;">Margin: ${userRestrictions.cannotSeeProfit ? '••••' : `${margin.toFixed(1)}%`}</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid var(--primary);">
                        <div style="font-size:0.78rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Gross Revenue</div>
                        <div style="font-size:1.85rem; font-weight:700; color:var(--text-primary); margin-top:0.35rem;">${formatCurr(grossRev)}</div>
                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.25rem;">${periodInvoices.length} invoices</div>
                    </div>
                    <div class="card" style="padding:1.4rem; border-left:4px solid #f59e0b;">
                        <div style="font-size:0.78rem; text-transform:uppercase; color:var(--text-muted); font-weight:600;">Est. Cost of Goods (COGS)</div>
                        <div style="font-size:1.85rem; font-weight:700; color:#d97706; margin-top:0.35rem;">${userRestrictions.cannotSeeCost ? '••••' : formatCurr(cogs)}</div>
                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.25rem;">Direct Cost Allocations</div>
                    </div>
                </div>

                <!-- PROFIT QUALITY RADAR & RATIO CARDS -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap:1.25rem; margin-bottom:2rem;">
                    <!-- Spider / Radar Quality Chart (Image 6 style) -->
                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Margin Evaluation</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Profitability Matrix Radar</h4>
                            </div>
                            <span class="badge" style="background:rgba(16,185,129,0.1); color:#059669; font-weight:800; font-size:0.75rem; padding:3px 8px; border-radius:9999px;">
                                Efficiency
                            </span>
                        </div>
                        ${renderRadarChart(radarAxes, radarSeries, { size: 210 })}
                    </div>

                    <!-- Gross vs Net Margin Ring Chart -->
                    <div class="analytics-card-elevated">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                            <div>
                                <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Yield Distribution</span>
                                <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Net Retention vs Cost</h4>
                            </div>
                            <span class="badge" style="background:rgba(139,92,246,0.1); color:#7c3aed; font-weight:800; font-size:0.75rem; padding:3px 8px; border-radius:9999px;">
                                ${margin.toFixed(1)}% Margin
                            </span>
                        </div>
                        ${renderAnimatedCircleChart([
                            { label: 'Net Profit', value: netProfit, color: '#10b981' },
                            { label: 'COGS', value: cogs, color: '#f59e0b' }
                        ], {
                            centerTitle: `${margin.toFixed(0)}%`,
                            centerSubtitle: 'Margin',
                            size: 155
                        })}
                    </div>
                </div>

                <!-- DETAILED INVOICE PROFIT LIST -->
                <div class="card" style="padding:0; overflow:hidden; border-radius:var(--radius-card); box-shadow:var(--shadow-float);">
                    <div style="padding:1rem 1.25rem; border-bottom:1px solid var(--border-color); display:flex; justify-content:space-between; align-items:center;">
                        <h4 style="margin:0; font-size:1rem; font-weight:700; color:var(--text-primary);">Period Invoices &amp; Margin Breakdown</h4>
                        <span style="font-size:0.78rem; color:var(--text-muted);">Click any row or 'View' to open dedicated single invoice</span>
                    </div>
                    <div class="table-container">
                        <table style="width:100%; border-collapse:collapse; text-align:left;">
                            <thead>
                                <tr style="border-bottom:2px solid var(--border-color); color:var(--text-muted); background:rgba(248,250,252,0.7); font-size:0.85rem;">
                                    <th style="padding:1rem 1.25rem;">Invoice #</th>
                                    <th style="padding:1rem;">Date</th>
                                    <th style="padding:1rem;">Revenue</th>
                                    <th style="padding:1rem;">Estimated Profit</th>
                                    <th style="padding:1rem 1.25rem;">Margin</th>
                                    <th style="padding:1rem; text-align:center; width:100px;">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${periodInvoices.length === 0 ? '<tr><td colspan="6" style="padding:2rem; text-align:center; color:var(--text-muted);">No invoices recorded in this period.</td></tr>' : ''}
                                ${periodInvoices.map(inv => {
                                    const p = getInvoiceProfit(inv);
                                    const invTime = getInvoiceTime(inv);
                                    const dateStr = invTime > 0 ? new Date(invTime).toLocaleDateString() : '—';
                                    const invKey = escapeHtml(inv.id || inv.uniqueId || '');
                                    return `
                                        <tr class="profit-inv-row" data-id="${invKey}" style="border-bottom:1px solid var(--border-color); cursor:pointer; transition:background 0.15s ease;">
                                            <td style="padding:1rem 1.25rem;"><code style="font-family:monospace; background:rgba(0,0,0,0.04); padding:0.2rem 0.4rem; border-radius:4px;">${escapeHtml(inv.uniqueId || inv.busInvNumber || inv.id)}</code></td>
                                            <td style="padding:1rem; font-size:0.85rem; color:var(--text-secondary);">${dateStr}</td>
                                            <td style="padding:1rem; font-weight:600; color:var(--text-primary); font-size:0.9rem;">${formatCurr(inv.totalPrice)}</td>
                                            <td style="padding:1rem; font-weight:700; color:#059669; font-size:0.95rem;">${userRestrictions.cannotSeeProfit ? '••••' : `+${formatCurr(p.profit)}`}</td>
                                            <td style="padding:1rem 1.25rem;"><span class="badge" style="background:rgba(16,185,129,0.1); color:#059669; font-weight:700;">${userRestrictions.cannotSeeProfit ? '••••' : `+${p.margin.toFixed(1)}%`}</span></td>
                                            <td style="padding:1rem; text-align:center;">
                                                <button class="btn btn-sm btn-secondary btn-profit-view-inv" data-id="${invKey}" style="font-size:0.76rem; font-weight:700; padding:0.35rem 0.65rem;">
                                                    View;
                                                </button>
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;
            attachBackToHub();

            container.querySelector('#btn-ptf-week')?.addEventListener('click', () => { profitTimeframe = 'WEEK'; renderProfitReport(); });
            container.querySelector('#btn-ptf-month')?.addEventListener('click', () => { profitTimeframe = 'MONTH'; renderProfitReport(); });
            container.querySelector('#btn-ptf-year')?.addEventListener('click', () => { profitTimeframe = 'YEAR'; renderProfitReport(); });

            container.querySelectorAll('.profit-inv-row, .btn-profit-view-inv').forEach(el => {
                el.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const id = el.getAttribute('data-id');
                    const inv = periodInvoices.find(i => String(i.id) === id || String(i.uniqueId) === id);
                    if (inv) {
                        openInvoiceDetailsModal(inv);
                    }
                });
            });
        };

        // -------------------------------------------------------------------------
        // FEATURE 15 & 16: COUNTRY & REGION FLOW / GEOGRAPHY BREAKDOWN
        // -------------------------------------------------------------------------
        let geoGranularity = null;
        let geoAccountFilter = 'ALL'; // 'ALL' | 'CLIENT' | 'CUSTOMER' | 'BUSINESS'

        const renderGeoAnalytics = (mode = 'breakdown') => {
            const geoCtx = getWorkspaceGeoContext(workspaceId);
            const isMulti = geoCtx.saleGeography === 'MULTI_COUNTRY';
            if (!geoGranularity) {
                geoGranularity = isMulti ? 'COUNTRY' : 'REGION';
            }
            if (!isMulti && geoGranularity === 'COUNTRY') {
                geoGranularity = 'REGION';
            }

            // Build fast party lookup maps to attribute invoices to Country / Region / Sub-Region
            const partyGeoMap = new Map();
            const registerParty = (p, roleType) => {
                if (!p) return;
                const rec = {
                    name: p.name || p.businessName || 'Unnamed',
                    role: roleType,
                    country: String(p.country || '').trim(),
                    region: String(p.region || '').trim(),
                    subRegion: String(p.subRegion || '').trim()
                };
                if (p.id) partyGeoMap.set(String(p.id), rec);
                if (p.uniqueId) partyGeoMap.set(String(p.uniqueId), rec);
                if (rec.name) partyGeoMap.set('name:' + rec.name.toLowerCase(), rec);
            };
            (businesses || []).forEach(b => registerParty(b, 'BUSINESS'));
            (clients || []).forEach(c => registerParty(c, 'CLIENT'));
            (customers || []).forEach(c => registerParty(c, 'CUSTOMER'));

            const resolveInvGeo = (inv) => {
                const isBiz = Boolean(inv.isBusinessInvoice);
                let matched = null;
                if (isBiz && inv.businessId) matched = partyGeoMap.get(String(inv.businessId));
                if (!matched && inv.clientId) matched = partyGeoMap.get(String(inv.clientId));
                if (!matched && inv.customerId) matched = partyGeoMap.get(String(inv.customerId));
                const partyName = isBiz
                    ? (inv.businessName || inv.clientName || 'Business Partner')
                    : (inv.customerName || inv.clientName || 'Customer');
                if (!matched && partyName) matched = partyGeoMap.get('name:' + partyName.toLowerCase());

                const country = String(inv.country || matched?.country || geoCtx.country || 'Unassigned').trim();
                const region = String(inv.region || matched?.region || 'Unassigned').trim();
                const subRegion = String(inv.subRegion || matched?.subRegion || 'Unassigned').trim();
                const role = isBiz ? 'BUSINESS' : (inv.clientId ? 'CLIENT' : (matched?.role || 'CUSTOMER'));
                return { country, region, subRegion, role, partyName };
            };

            const scopedInvoices = allInvoices.filter(inv => {
                const g = resolveInvGeo(inv);
                if (!isMulti && g.country.toLowerCase() !== (geoCtx.country || '').toLowerCase() && g.country !== 'Unassigned') {
                    return false;
                }
                if (geoAccountFilter !== 'ALL' && g.role !== geoAccountFilter) return false;
                return true;
            });

            // Aggregate territories dynamically by selected granularity
            const buckets = new Map();
            const ensureBucket = (key, label, parentCountry, regionName, subRegionName) => {
                if (!buckets.has(key)) {
                    const meta = findCountryMeta(parentCountry);
                    buckets.set(key, {
                        key,
                        label,
                        country: parentCountry,
                        flag: meta.flag || '',
                        region: regionName,
                        subRegion: subRegionName,
                        revenue: 0,
                        paidRevenue: 0,
                        invoiceCount: 0,
                        paidCount: 0,
                        invoices: [],
                        accountSet: new Set(),
                        buyerTotals: new Map()
                    });
                }
                return buckets.get(key);
            };

            // Seed configured presets so empty regions also show up clearly
            (allRegions || []).forEach(cp => {
                if (!isMulti && (cp.country || '').toLowerCase() !== (geoCtx.country || '').toLowerCase()) return;
                if (geoGranularity === 'COUNTRY') {
                    ensureBucket(cp.country, cp.country, cp.country, '', '');
                } else {
                    (cp.regions || []).forEach(r => {
                        if (geoGranularity === 'REGION') {
                            const lbl = isMulti ? `${r.name} (${cp.country})` : r.name;
                            ensureBucket(`${cp.country}::${r.name}`, lbl, cp.country, r.name, '');
                        } else {
                            (r.subRegions || []).forEach(sr => {
                                const lbl = isMulti ? `${sr.name} · ${r.name} (${cp.country})` : `${sr.name} (${r.name})`;
                                ensureBucket(`${cp.country}::${r.name}::${sr.name}`, lbl, cp.country, r.name, sr.name);
                            });
                        }
                    });
                }
            });

            // Count accounts mapped per bucket
            [...businesses.map(b => ({ ...b, _role: 'BUSINESS' })), ...clients.map(c => ({ ...c, _role: 'CLIENT' })), ...customers.map(c => ({ ...c, _role: 'CUSTOMER' }))].forEach(p => {
                if (geoAccountFilter !== 'ALL' && p._role !== geoAccountFilter) return;
                const c = String(p.country || geoCtx.country || 'Unassigned').trim();
                const r = String(p.region || 'Unassigned').trim();
                const sr = String(p.subRegion || 'Unassigned').trim();
                if (!isMulti && c.toLowerCase() !== (geoCtx.country || '').toLowerCase()) return;
                let key = c;
                let lbl = c;
                if (geoGranularity === 'REGION') {
                    key = `${c}::${r}`;
                    lbl = isMulti ? `${r} (${c})` : r;
                } else if (geoGranularity === 'SUBREGION') {
                    key = `${c}::${r}::${sr}`;
                    lbl = isMulti ? `${sr} · ${r} (${c})` : `${sr} (${r})`;
                }
                const b = ensureBucket(key, lbl, c, r, sr);
                b.accountSet.add(p.id || p.uniqueId || p.name);
            });

            scopedInvoices.forEach(inv => {
                const g = resolveInvGeo(inv);
                let key = g.country;
                let lbl = g.country;
                if (geoGranularity === 'REGION') {
                    key = `${g.country}::${g.region}`;
                    lbl = isMulti ? `${g.region} (${g.country})` : g.region;
                } else if (geoGranularity === 'SUBREGION') {
                    key = `${g.country}::${g.region}::${g.subRegion}`;
                    lbl = isMulti ? `${g.subRegion} · ${g.region} (${g.country})` : `${g.subRegion} (${g.region})`;
                }
                const b = ensureBucket(key, lbl, g.country, g.region, g.subRegion);
                const amt = Number(inv.totalPrice) || 0;
                const isPaid = (inv.status || '').toUpperCase() === 'PAID';
                b.revenue += amt;
                if (isPaid) {
                    b.paidRevenue += amt;
                    b.paidCount += 1;
                }
                b.invoiceCount += 1;
                b.invoices.push(inv);
                b.buyerTotals.set(g.partyName, (b.buyerTotals.get(g.partyName) || 0) + amt);
            });

            const rows = Array.from(buckets.values()).map(b => {
                let topBuyer = '—';
                let topBuyerVal = 0;
                b.buyerTotals.forEach((v, k) => {
                    if (v > topBuyerVal) { topBuyerVal = v; topBuyer = k; }
                });
                const collectionPct = b.revenue > 0 ? Math.round((b.paidRevenue / b.revenue) * 100) : 0;
                return { ...b, accountCount: b.accountSet.size, topBuyer, topBuyerVal, collectionPct };
            }).sort((a, b) => b.revenue - a.revenue || b.invoiceCount - a.invoiceCount);

            const totalGeoRev = rows.reduce((s, r) => s + r.revenue, 0);
            const totalGeoInv = rows.reduce((s, r) => s + r.invoiceCount, 0);
            const totalRegionsCfg = (allRegions || []).reduce((s, cp) => s + (cp.regions?.length || 0), 0);
            const totalSubsCfg = (allRegions || []).reduce((s, cp) => s + (cp.regions || []).reduce((sr, r) => sr + (r.subRegions?.length || 0), 0), 0);
            const maxRowRev = Math.max(1, ...rows.map(r => r.revenue));
            const topRow = rows[0];

            const modeBadge = `
                <button type="button" id="btn-geo-settings-jump" style="display:inline-flex; align-items:center; gap:6px; padding:6px 12px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-size:0.78rem; font-weight:700; cursor:pointer;" title="Change Sale Geography in Workspace Settings">
                    <span>${escapeHtml(geoCtx.flag)}</span>
                    <span>${isMulti ? 'Multi Country Mode' : `Single Country (${escapeHtml(geoCtx.country)})`}</span>
                    <span style="color:#09090b;">&bull; Settings &gt;</span>
                </button>
            `;

            const segColors = ['#0284c7', '#10b981', '#6366f1', '#f59e0b', '#ec4899'];

            container.innerHTML = `
                ${getSubHeader(
                    mode === 'flow' ? 'Country & Region Flow' : 'Geography Breakdown',
                    'Full country, region & sub-region revenue distribution, collection health, and top buyer intelligence',
                    modeBadge
                )}

                <!-- CONTROLS: GRANULARITY + ACCOUNT SCOPE -->
                <div class="analytics-card-elevated" style="padding:0.9rem 1.15rem; margin-bottom:1.25rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem;">
                    <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
                        <span style="font-size:0.74rem; font-weight:800; color:#64748b; text-transform:uppercase; margin-right:0.25rem;">View Level:</span>
                        ${isMulti ? `<button type="button" class="btn btn-sm geo-gran-btn" data-gran="COUNTRY" style="padding:5px 12px; border-radius:8px; background:#ffffff; color:#09090b; font-weight:700; font-size:0.78rem; border:${geoGranularity === 'COUNTRY' ? '1.5px solid #475569' : '1px solid #e2e8f0'}; cursor:pointer;">By Country</button>` : ''}
                        <button type="button" class="btn btn-sm geo-gran-btn" data-gran="REGION" style="padding:5px 12px; border-radius:8px; background:#ffffff; color:#09090b; font-weight:700; font-size:0.78rem; border:${geoGranularity === 'REGION' ? '1.5px solid #475569' : '1px solid #e2e8f0'}; cursor:pointer;">By Region</button>
                        <button type="button" class="btn btn-sm geo-gran-btn" data-gran="SUBREGION" style="padding:5px 12px; border-radius:8px; background:#ffffff; color:#09090b; font-weight:700; font-size:0.78rem; border:${geoGranularity === 'SUBREGION' ? '1.5px solid #475569' : '1px solid #e2e8f0'}; cursor:pointer;">By Sub-Region</button>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;">
                        <span style="font-size:0.74rem; font-weight:800; color:#64748b; text-transform:uppercase; margin-right:0.25rem;">Scope:</span>
                        ${[
                            { id: 'ALL', lbl: 'All Accounts' },
                            { id: 'CUSTOMER', lbl: 'Customer' },
                            { id: 'CLIENT', lbl: 'Client' },
                            { id: 'BUSINESS', lbl: 'Business' }
                        ].map(s => `
                            <button type="button" class="btn btn-sm geo-scope-btn" data-scope="${s.id}" style="padding:5px 11px; border-radius:8px; background:#ffffff; color:#09090b; font-weight:700; font-size:0.76rem; border:${geoAccountFilter === s.id ? '1.5px solid #475569' : '1px solid #e2e8f0'}; cursor:pointer;">${s.lbl}</button>
                        `).join('')}
                    </div>
                </div>

                <!-- 4 KPI SUMMARY CARDS -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap:1rem; margin-bottom:1.25rem;">
                    <div class="analytics-card-elevated" style="padding:1.1rem 1.25rem;">
                        <div style="font-size:0.72rem; font-weight:800; color:var(--text-muted); text-transform:uppercase;">Active Territories</div>
                        <div style="font-size:1.6rem; font-weight:800; color:#09090b; margin-top:0.25rem;">${rows.length}</div>
                        <div style="font-size:0.76rem; color:#64748b; margin-top:0.2rem;">${(allRegions || []).length} Countries &bull; ${totalRegionsCfg} Regions &bull; ${totalSubsCfg} Sub</div>
                    </div>
                    <div class="analytics-card-elevated" style="padding:1.1rem 1.25rem;">
                        <div style="font-size:0.72rem; font-weight:800; color:var(--text-muted); text-transform:uppercase;">Geo-Attributed Revenue</div>
                        <div class="counter-value" data-target="${totalGeoRev}" data-currency="true" style="font-size:1.6rem; font-weight:800; color:#09090b; margin-top:0.25rem;">${formatCurr(totalGeoRev)}</div>
                        <div style="font-size:0.76rem; color:#64748b; margin-top:0.2rem;">Across ${formatNum(totalGeoInv)} invoices</div>
                    </div>
                    <div class="analytics-card-elevated" style="padding:1.1rem 1.25rem;">
                        <div style="font-size:0.72rem; font-weight:800; color:var(--text-muted); text-transform:uppercase;">Leading Territory</div>
                        <div style="font-size:1.25rem; font-weight:800; color:#059669; margin-top:0.35rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${topRow ? `${escapeHtml(topRow.flag)} ${escapeHtml(topRow.label)}` : '—'}</div>
                        <div style="font-size:0.76rem; color:#64748b; margin-top:0.25rem;">${topRow ? formatCurr(topRow.revenue) : formatCurr(0)}</div>
                    </div>
                    <div class="analytics-card-elevated" style="padding:1.1rem 1.25rem;">
                        <div style="font-size:0.72rem; font-weight:800; color:var(--text-muted); text-transform:uppercase;">Top Territory Buyer</div>
                        <div style="font-size:1.25rem; font-weight:800; color:#09090b; margin-top:0.35rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${topRow ? escapeHtml(topRow.topBuyer) : '—'}</div>
                        <div style="font-size:0.76rem; color:#64748b; margin-top:0.25rem;">${topRow && topRow.topBuyerVal > 0 ? formatCurr(topRow.topBuyerVal) : 'No spend recorded'}</div>
                    </div>
                </div>

                <!-- SINGLE FULL-WIDTH COLLAPSIBLE BLOCKS -->
                <div style="display:flex; flex-direction:column; gap:1.25rem; margin-bottom:1.5rem;">
                    ${renderCollapsibleBlock({
                        key: 'geo_hub_chart',
                        eyebrow: `${geoGranularity} Performance Chart`,
                        title: `Territory Revenue Trajectory (${rows.length})`,
                        rightMetaHtml: `<span class="badge" style="background:rgba(2,132,199,0.1); color:#0284c7; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">${formatCurr(totalGeoRev)} Total</span>`,
                        bodyHtml: rows.length > 0
                            ? renderAnimatedLineChart(rows.slice(0, 18).map(r => ({
                                label: r.label.length > 13 ? r.label.substring(0, 12) + '…' : r.label,
                                fullLabel: `${r.flag ? r.flag + ' ' : ''}${r.label}`,
                                value: r.revenue,
                                meta: `${r.invoiceCount} invoices • ${r.accountCount} accounts • Top: ${r.topBuyer}`
                            })), { strokeColor: '#0284c7', height: 225, dropBars: true })
                            : '<div style="padding:2rem; text-align:center; color:#64748b;">No territory revenue recorded yet.</div>'
                    })}

                    ${renderCollapsibleBlock({
                        key: 'geo_hub_mix',
                        eyebrow: 'Territory Share & Bars',
                        title: 'Regional Share & Collection Progress',
                        rightMetaHtml: `<span style="font-size:0.78rem; color:#64748b; font-weight:600;">Click Country &amp; Region to manage territories</span>`,
                        bodyHtml: `
                            <div style="display:flex; flex-direction:column; gap:1.25rem;">
                                ${renderAnimatedCircleChart(
                                    rows.slice(0, 4).map((r, i) => ({
                                        label: r.label.length > 16 ? r.label.substring(0, 15) + '…' : r.label,
                                        value: r.revenue,
                                        color: segColors[i % segColors.length]
                                    })).concat(rows.length > 4 ? [{
                                        label: 'Other Territories',
                                        value: rows.slice(4).reduce((s, r) => s + r.revenue, 0),
                                        color: '#94a3b8'
                                    }] : []),
                                    { centerTitle: `${rows.length}`, centerSubtitle: geoGranularity, size: 165 }
                                )}
                                <div style="display:flex; flex-direction:column; gap:0.6rem; border-top:1px solid #f1f5f9; padding-top:1rem;">
                                    ${rows.slice(0, 12).map(r => {
                                        const widthPct = Math.round((r.revenue / maxRowRev) * 100);
                                        const sharePct = totalGeoRev > 0 ? ((r.revenue / totalGeoRev) * 100).toFixed(1) : '0.0';
                                        return `
                                            <div style="padding:0.65rem 0.85rem; border:1px solid #e2e8f0; border-radius:10px; background:#ffffff;">
                                                <div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.35rem; flex-wrap:wrap;">
                                                    <div style="font-weight:800; font-size:0.86rem; color:#09090b;">
                                                        ${escapeHtml(r.flag)} ${escapeHtml(r.label)}
                                                        <span style="font-size:0.74rem; color:#64748b; font-weight:600; margin-left:6px;">${r.accountCount} accounts &bull; ${r.invoiceCount} inv &bull; Top: ${escapeHtml(r.topBuyer)}</span>
                                                    </div>
                                                    <div style="font-weight:800; font-size:0.86rem; color:#09090b;">
                                                        ${formatCurr(r.revenue)} <span style="font-size:0.74rem; color:#64748b; font-weight:600;">(${sharePct}% &bull; ${r.collectionPct}% paid)</span>
                                                    </div>
                                                </div>
                                                <div style="width:100%; height:7px; background:#f1f5f9; border-radius:999px; overflow:hidden;">
                                                    <div style="width:${Math.max(widthPct, r.revenue > 0 ? 4 : 0)}%; height:100%; background:#0284c7; border-radius:999px;"></div>
                                                </div>
                                            </div>
                                        `;
                                    }).join('')}
                                </div>
                            </div>
                        `
                    })}

                    ${renderCollapsibleBlock({
                        key: 'geo_hub_table',
                        eyebrow: 'Territory Ledger',
                        title: 'Detailed Geography Breakdown Table',
                        rightMetaHtml: `<button type="button" id="btn-geo-manage-territories" style="padding:4px 10px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-size:0.74rem; font-weight:700; cursor:pointer;">Manage Country &amp; Region &gt;</button>`,
                        noBodyPadding: true,
                        bodyHtml: `
                            <div class="table-container">
                                <table style="width:100%; border-collapse:collapse; text-align:left;">
                                    <thead>
                                        <tr style="border-bottom:2px solid var(--border-color); color:var(--text-muted); background:rgba(248,250,252,0.7); font-size:0.82rem;">
                                            <th style="padding:0.9rem 1.15rem;">Territory</th>
                                            <th style="padding:0.9rem;">Accounts</th>
                                            <th style="padding:0.9rem;">Invoices</th>
                                            <th style="padding:0.9rem;">Paid Rate</th>
                                            <th style="padding:0.9rem;">Highest Buyer</th>
                                            <th style="padding:0.9rem 1.15rem; text-align:right;">Revenue</th>
                                            <th style="padding:0.9rem; text-align:center;">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${rows.length === 0 ? '<tr><td colspan="7" style="padding:2rem; text-align:center; color:#64748b;">No territories configured yet.</td></tr>' : rows.map(r => `
                                            <tr style="border-bottom:1px solid var(--border-color);">
                                                <td style="padding:0.85rem 1.15rem; font-weight:700; color:#09090b;">${escapeHtml(r.flag)} ${escapeHtml(r.label)}</td>
                                                <td style="padding:0.85rem; color:#475569; font-weight:600;">${r.accountCount}</td>
                                                <td style="padding:0.85rem; color:#475569; font-weight:600;">${r.invoiceCount}</td>
                                                <td style="padding:0.85rem;"><span style="font-size:0.74rem; font-weight:700; padding:2px 8px; border-radius:999px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b;">${r.collectionPct}% Paid</span></td>
                                                <td style="padding:0.85rem; font-size:0.84rem; color:#09090b; font-weight:600;">${escapeHtml(r.topBuyer)}</td>
                                                <td style="padding:0.85rem 1.15rem; text-align:right; font-weight:800; color:#09090b;">${formatCurr(r.revenue)}</td>
                                                <td style="padding:0.85rem; text-align:center;">
                                                    <button type="button" class="btn btn-sm btn-secondary btn-geo-drill-invs" data-gkey="${escapeHtml(r.key)}" ${r.invoiceCount === 0 ? 'disabled style="opacity:0.45; padding:4px 10px; font-size:0.75rem; background:#ffffff; border:1px solid #e2e8f0; color:#94a3b8; border-radius:6px; cursor:not-allowed;"' : 'style="padding:4px 10px; font-size:0.75rem; font-weight:700; background:#ffffff; border:1px solid #cbd5e1; color:#09090b; border-radius:6px; cursor:pointer;"'}>
                                                        Invoices &gt;
                                                    </button>
                                                </td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        `
                    })}
                </div>
            `;

            animateCounters(container);
            attachBackToHub();
            attachChartTooltips(container);

            container.querySelector('#btn-geo-settings-jump')?.addEventListener('click', () => {
                if (window.navigateToRoute) window.navigateToRoute('/settings?focus=sale-geography');
                else window.location.hash = '#/settings';
            });
            container.querySelector('#btn-geo-manage-territories')?.addEventListener('click', () => {
                if (window.navigateToRoute) window.navigateToRoute('/country-region');
                else window.location.hash = '#/country-region';
            });
            container.querySelectorAll('.geo-gran-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    geoGranularity = btn.getAttribute('data-gran');
                    renderGeoAnalytics(mode);
                });
            });
            container.querySelectorAll('.geo-scope-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    geoAccountFilter = btn.getAttribute('data-scope');
                    renderGeoAnalytics(mode);
                });
            });
            container.querySelectorAll('.btn-geo-drill-invs').forEach(btn => {
                btn.addEventListener('click', () => {
                    const key = btn.getAttribute('data-gkey');
                    const row = rows.find(r => r.key === key);
                    if (!row || row.invoices.length === 0) return;
                    saveScrollPosition('analytics_report_' + (mode === 'flow' ? 'GEO_ANALYTICS' : 'GEO_BREAKDOWN'));
                    drilldownState = {
                        type: 'CUSTOM_QUERY',
                        key,
                        title: `${row.label} — Invoices (${row.invoices.length})`,
                        invoices: row.invoices
                    };
                    renderDrilldownInvoices();
                    resetScrollToTop();
                });
            });
        };

        // -------------------------------------------------------------------------
        // DRILL-DOWN INVOICE LIST WITH ANALYTIC OVERVIEW & CHARTS
        // -------------------------------------------------------------------------
        const renderDrilldownInvoices = () => {
            const list = drilldownState.invoices || [];

            // Compute deep drill-down analytics metrics
            const totalVal = list.reduce((s, i) => s + (Number(i.totalPrice) || 0), 0);
            const paidInvoices = list.filter(i => (i.status || '').toUpperCase() === 'PAID');
            const unpaidInvoices = list.filter(i => (i.status || '').toUpperCase() !== 'PAID');
            const paidVal = paidInvoices.reduce((s, i) => s + (Number(i.totalPrice) || 0), 0);
            const unpaidVal = unpaidInvoices.reduce((s, i) => s + (Number(i.totalPrice) || 0), 0);
            const collectionPct = totalVal > 0 ? (paidVal / totalVal) * 100 : 0;
            const avgVal = list.length > 0 ? totalVal / list.length : 0;
            const highestInvoice = list.length > 0 ? Math.max(...list.map(i => Number(i.totalPrice) || 0)) : 0;

            // Generate time / item trajectory points for line chart with precision drop bars (Image 7)
            const chartPoints = list.slice(0, 10).map((inv, idx) => {
                const num = String(inv.uniqueId || inv.busInvNumber || inv.id || `#${idx + 1}`);
                const shortLabel = num.length > 8 ? num.substring(num.length - 7) : num;
                return {
                    label: shortLabel,
                    value: Number(inv.totalPrice) || 0
                };
            });

            // 5-Axis Radar Quality Assessment (Image 6 style)
            const settlementScore = Math.min(Math.round(collectionPct), 100);
            const ticketScore = highestInvoice > 0 ? Math.min(Math.round((avgVal / highestInvoice) * 100), 100) : 50;
            const volumeScore = Math.min(list.length * 20, 100);
            const totalItemsCount = list.reduce((s, inv) => s + ((inv.items || []).reduce((iq, item) => iq + (Number(item.quantity) || 1), 0)), 0);
            const depthScore = Math.min(Math.round((totalItemsCount / (list.length || 1)) * 25), 100);
            const partyCount = new Set(list.map(i => i.isBusinessInvoice ? (i.businessName || i.businessId) : (i.customerName || i.customerId))).size;
            const diversityScore = Math.min(Math.round((partyCount / (list.length || 1)) * 100), 100);

            const radarAxes = ['Settlement', 'Avg Ticket', 'Volume', 'Item Depth', 'Retention'];
            const radarSeries = [
                { label: 'Batch Score', color: '#8b5cf6', values: [settlementScore, ticketScore, volumeScore, depthScore, diversityScore] }
            ];

            container.innerHTML = `
                <div class="module-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 1.5rem; flex-wrap:wrap; gap:1rem;">
                    <div style="display:flex; align-items:center; gap:0.85rem; flex-wrap:wrap;">
                        <button id="btn-back-drilldown" class="btn btn-secondary" style="font-weight:700; display:inline-flex; align-items:center; gap:6px; font-size:0.84rem; cursor:pointer;">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                            <span>Back to Report</span>
                        </button>
                        <div>
                            <h2 style="font-size: 1.6rem; color: var(--text-primary); margin:0 0 0.2rem 0; font-weight:800; line-height:1.2;">${drilldownState.title}</h2>
                            <p style="color:var(--text-secondary); margin:0; font-size:0.86rem;">Detailed transactions breakdown, collection ratio &amp; value distributions</p>
                        </div>
                    </div>
                </div>

                <!-- 1. DEEP ANALYTIC OVERVIEW KPI TILES -->
                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:1rem; margin-bottom:1.5rem;">
                    <div class="card" style="padding:1.25rem; border-left:4px solid var(--primary); background:#ffffff;">
                        <div style="font-size:0.74rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Total Invoiced</div>
                        <div class="counter-value" data-target="${totalVal}" data-currency="true" style="font-size:1.55rem; font-weight:800; color:var(--text-primary); margin-top:0.25rem;">
                            ${formatCurr(totalVal)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">${list.length} Total Invoices</div>
                    </div>
                    <div class="card" style="padding:1.25rem; border-left:4px solid #10b981; background:#ffffff;">
                        <div style="font-size:0.74rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Paid Settled</div>
                        <div class="counter-value" data-target="${paidVal}" data-currency="true" style="font-size:1.55rem; font-weight:800; color:#059669; margin-top:0.25rem;">
                            ${formatCurr(paidVal)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">${paidInvoices.length} Paid (${collectionPct.toFixed(0)}%)</div>
                    </div>
                    <div class="card" style="padding:1.25rem; border-left:4px solid #f59e0b; background:#ffffff;">
                        <div style="font-size:0.74rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Unpaid Balance</div>
                        <div class="counter-value" data-target="${unpaidVal}" data-currency="true" style="font-size:1.55rem; font-weight:800; color:#d97706; margin-top:0.25rem;">
                            ${formatCurr(unpaidVal)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">${unpaidInvoices.length} Unpaid</div>
                    </div>
                    <div class="card" style="padding:1.25rem; border-left:4px solid #8b5cf6; background:#ffffff;">
                        <div style="font-size:0.74rem; text-transform:uppercase; color:var(--text-muted); font-weight:700;">Highest Invoice</div>
                        <div class="counter-value" data-target="${highestInvoice}" data-currency="true" style="font-size:1.55rem; font-weight:800; color:#7c3aed; margin-top:0.25rem;">
                            ${formatCurr(highestInvoice)}
                        </div>
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:0.2rem;">Avg: ${formatCurr(avgVal)}</div>
                    </div>
                </div>

                <!-- 2. MASTER SALES OVERVIEW CARD (IMAGE 7 & 8: COMBINED VELOCITY CURVE + TEXTURED DONUT) -->
                <div class="analytics-card-elevated" style="margin-bottom:1.75rem; padding:1.5rem;">
                    <!-- Header with Icon & Scope -->
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem; flex-wrap:wrap; gap:0.75rem;">
                        <div style="display:flex; align-items:center; gap:0.6rem;">
                            <div style="width:34px; height:34px; border-radius:10px; background:rgba(16,185,129,0.12); display:flex; align-items:center; justify-content:center; color:#10b981;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>
                            </div>
                            <div>
                                <h3 style="margin:0; font-size:1.25rem; font-weight:800; color:var(--text-primary); letter-spacing:-0.01em;">Sales &amp; Settlement Overview</h3>
                                <span style="font-size:0.78rem; color:var(--text-muted); font-weight:600;">High-precision transaction velocity curve &amp; tactile collection distribution</span>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                            <span class="badge" style="background:rgba(16,185,129,0.1); color:#059669; font-weight:800; font-size:0.78rem; padding:4px 10px; border-radius:9999px;">
                                ${collectionPct.toFixed(0)}% Collected
                            </span>
                            <span class="badge" style="background:rgba(37,99,235,0.1); color:#2563eb; font-weight:800; font-size:0.78rem; padding:4px 10px; border-radius:9999px;">
                                Peak: ${formatCurr(highestInvoice)}
                            </span>
                        </div>
                    </div>

                    <!-- Split Grid: Left = Spline Velocity Line with Drop Bars (Image 5 & 7), Right = Textured Donut Ring (Image 7 & 8) -->
                    <div style="display:grid; grid-template-columns: minmax(0, 1.8fr) minmax(280px, 1fr); gap:1.75rem; align-items:center;">
                        <div>
                            <div style="margin-bottom:0.5rem; font-size:0.8rem; font-weight:700; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.04em;">
                                Order Value Progression
                            </div>
                            ${renderAnimatedLineChart(chartPoints, { strokeColor: '#10b981', height: 185, dropBars: true })}
                        </div>
                        <div style="border-left:1px solid var(--border-color); padding-left:1.75rem; display:flex; flex-direction:column; align-items:center; justify-content:center;">
                            <div style="margin-bottom:0.85rem; font-size:0.8rem; font-weight:700; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.04em; align-self:flex-start;">
                                Collection Breakdown
                            </div>
                            ${renderAnimatedCircleChart([
                                { label: 'Paid Invoices', value: paidVal, color: '#10b981' },
                                { label: 'Unpaid Invoices', value: unpaidVal, color: '#94a3b8' }
                            ], {
                                centerTitle: `${collectionPct.toFixed(0)}%`,
                                centerSubtitle: 'Collected',
                                size: 165
                            })}
                        </div>
                    </div>
                </div>

                <!-- 3. MULTI-AXIS TRANSACTION QUALITY RADAR (IMAGE 4) -->
                <div class="analytics-card-elevated" style="margin-bottom:1.75rem; padding:1.4rem;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; flex-wrap:wrap; gap:0.5rem;">
                        <div>
                            <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:var(--text-muted);">Quality Rating</span>
                            <h4 style="margin:0.2rem 0 0 0; font-size:1.15rem; font-weight:800; color:var(--text-primary);">Transaction Quality Radar Assessment</h4>
                        </div>
                        <span class="badge" style="background:rgba(139,92,246,0.1); color:#8b5cf6; font-weight:800; font-size:0.75rem; padding:4px 10px; border-radius:9999px;">
                            Multi-Axis Quality
                        </span>
                    </div>
                    ${renderRadarChart(radarAxes, radarSeries, { size: 210 })}
                </div>

                <!-- 4. INVOICE TABLE WITH DEDICATED INVOICE VIEW BUTTON & ROW INSPECT -->
                <div class="card" style="padding:0; overflow:hidden; border-radius:var(--radius-card); box-shadow:var(--shadow-float);">
                    <div style="padding:1rem 1.25rem; border-bottom:1px solid var(--border-color); display:flex; justify-content:space-between; align-items:center;">
                        <h4 style="margin:0; font-size:1rem; font-weight:700; color:var(--text-primary);">Detailed Invoices Log</h4>
                        <span style="font-size:0.78rem; color:var(--text-muted);">Click any row or 'View' button to open dedicated invoice review</span>
                    </div>
                    <div class="table-container">
                        <table style="width:100%; border-collapse:collapse; text-align:left;">
                            <thead>
                                <tr style="border-bottom:2px solid var(--border-color); color:var(--text-muted); background:rgba(248,250,252,0.7); font-size:0.85rem;">
                                    <th style="padding:1rem 1.25rem;">Invoice #</th>
                                    <th style="padding:1rem;">Date</th>
                                    <th style="padding:1rem;">Customer / Business</th>
                                    <th style="padding:1rem;">Status</th>
                                    <th style="padding:1rem 1.25rem;">Total</th>
                                    <th style="padding:1rem; text-align:center; width:110px;">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${list.length === 0 ? '<tr><td colspan="6" style="padding:2rem; text-align:center; color:var(--text-muted);">No invoices in this group.</td></tr>' : ''}
                                ${list.map(inv => {
                                    const isPaid = (inv.status || '').toUpperCase() === 'PAID';
                                    const badgeClass = isPaid ? 'badge-paid' : 'badge-unpaid';
                                    const party = inv.isBusinessInvoice ? (inv.businessName || inv.clientName || 'Business Partner') : (inv.customerName || 'Customer');
                                    const invTime = getInvoiceTime(inv);
                                    const dateStr = invTime > 0 ? new Date(invTime).toLocaleDateString() : '—';
                                    const invKey = escapeHtml(inv.id || inv.uniqueId || '');
                                    return `
                                        <tr class="drilldown-inv-row" data-id="${invKey}" style="border-bottom:1px solid var(--border-color); cursor:pointer; transition:background 0.15s ease;">
                                            <td style="padding:1rem 1.25rem;"><code style="font-family:monospace; background:rgba(0,0,0,0.04); padding:0.2rem 0.4rem; border-radius:4px;">${escapeHtml(inv.uniqueId || inv.busInvNumber || inv.id)}</code></td>
                                            <td style="padding:1rem; font-size:0.85rem; color:var(--text-secondary);">${dateStr}</td>
                                            <td style="padding:1rem;">
                                                <strong style="color:var(--text-primary); font-size:0.88rem;">${escapeHtml(party)}</strong>
                                                <div style="font-size:0.75rem; color:var(--text-muted);">${inv.isBusinessInvoice ? 'Business Invoice' : 'Customer Invoice'}</div>
                                            </td>
                                            <td style="padding:1rem;"><span class="${badgeClass}">${escapeHtml(inv.status || 'UNPAID')}</span></td>
                                            <td style="padding:1rem 1.25rem; font-weight:700; color:var(--primary); font-size:0.95rem;">${formatCurr(inv.totalPrice)}</td>
                                            <td style="padding:1rem; text-align:center;">
                                                <button class="btn btn-sm btn-secondary btn-drilldown-view-inv" data-id="${invKey}" style="font-size:0.76rem; font-weight:700; padding:0.35rem 0.65rem;">
                                                    View &rarr;
                                                </button>
                                            </td>
                                        </tr>
                                    `;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            `;

            animateCounters(container);
            attachChartTooltips(container);

            container.querySelector('#btn-back-drilldown')?.addEventListener('click', () => {
                const returnKey = currentFeature ? ('analytics_report_' + currentFeature) : ANALYTICS_SCROLL_KEY;
                drilldownState.type = null;
                renderView();
                restoreScrollPosition(returnKey, 0);
            });

            container.querySelectorAll('.drilldown-inv-row, .btn-drilldown-view-inv').forEach(el => {
                el.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const id = el.getAttribute('data-id');
                    const inv = list.find(i => String(i.id) === id || String(i.uniqueId) === id);
                    if (inv) {
                        openInvoiceDetailsModal(inv);
                    }
                });
            });
        };


        // Click-outside listener to dismiss any active hierarchy dialog popovers
        document.addEventListener('click', (e) => {
            ['daily', 'weekly', 'monthly', 'yearly'].forEach(prefix => {
                const wrapper = container.querySelector(`#${prefix}-hierarchy-wrapper`);
                const popover = container.querySelector(`#${prefix}-hierarchy-popover`);
                const btn = container.querySelector(`#btn-toggle-${prefix}-hierarchy`);
                if (wrapper && popover && !wrapper.contains(e.target)) {
                    popover.style.display = 'none';
                    btn?.classList.remove('active');
                    if (prefix === 'daily') isDailyHierarchyOpen = false;
                    if (prefix === 'weekly') isWeeklyHierarchyOpen = false;
                    if (prefix === 'monthly') isMonthlyHierarchyOpen = false;
                    if (prefix === 'yearly') isYearlyHierarchyOpen = false;
                }
            });
        });

        // Render initially
        renderView();

    } catch (e) {
        console.error("Failed to load Analytics Hub", e);
        if (typeof showAlert?.error === 'function') showAlert.error("Failed to load analytics: " + e.message);
        container.innerHTML = `
            <div style="padding:2rem; max-width:680px; margin:2rem auto; background:#ffffff; border:1px solid #fecaca; border-radius:12px;">
                <h3 style="margin:0 0 0.5rem 0; color:#b91c1c; font-weight:800;">Analytics View Error</h3>
                <p style="margin:0 0 1rem 0; color:#475569; font-size:0.9rem;">${escapeHtml(e?.message || 'Unexpected error rendering Analytics Hub.')}</p>
                <button type="button" onclick="window.location.reload()" style="padding:0.5rem 1rem; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-weight:700; cursor:pointer;">Reload View</button>
            </div>
        `;
    }
};
