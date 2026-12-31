/**
 * PriceLister — Main Services Enhancers
 * Upgrades Product Catalog (#1), Invoices (#2), and Customer/Business Directory (#3)
 * without duplicating or breaking existing CRUD, Firestore/Supabase, or permission logic.
 */

import { escapeHtml } from '../utils/security.js';
import { formatCurrency } from '../utilities.js';
import {
    UX_ICONS,
    openActionMenu,
    renderDonutSvg,
    renderMicroSparkline,
    isInsightsHidden,
    setInsightsHidden,
    openInsightsSheet,
    syncMultiSelectClass,
    bindLongPressSelector
} from './workspaceUxEngine.js';

const PALETTE = ['#52525b', '#71717a', '#0f766e', '#6366f1', '#d97706', '#94a3b8'];

function getTimeMs(item) {
    const raw = item?.timestamp || item?.createdAt || item?.updatedTimestamp || 0;
    if (!raw) return 0;
    if (typeof raw === 'number') return raw;
    if (typeof raw.toDate === 'function') return raw.toDate().getTime();
    if (typeof raw.seconds === 'number') return raw.seconds * 1000;
    const p = Date.parse(raw);
    return isNaN(p) ? 0 : p;
}

function wireInsightsToggle(toggleBtn, splitEl, moduleKey, title, getHtml, onSheetMount) {
    if (!toggleBtn || !splitEl) return;
    const syncState = () => {
        const isNarrow = window.matchMedia && window.matchMedia('(max-width: 1179px)').matches;
        const hidden = isInsightsHidden(moduleKey);
        splitEl.classList.toggle('ux-insights-hidden', hidden);
        toggleBtn.classList.toggle('is-active', !isNarrow && !hidden);
        toggleBtn.setAttribute('aria-expanded', (!isNarrow && !hidden) ? 'true' : 'false');
        const lbl = toggleBtn.querySelector('.ux-ins-lbl');
        if (lbl) lbl.textContent = isNarrow ? 'Insights' : (hidden ? 'Insights' : 'Hide Panel');
    };
    syncState();

    if (toggleBtn.dataset.uxBound === '1') return;
    toggleBtn.dataset.uxBound = '1';
    toggleBtn.addEventListener('click', () => {
        const isNarrow = window.matchMedia && window.matchMedia('(max-width: 1179px)').matches;
        if (isNarrow) {
            openInsightsSheet(title, getHtml(), onSheetMount);
            return;
        }
        setInsightsHidden(moduleKey, !isInsightsHidden(moduleKey));
        syncState();
    });
}

/* ==========================================================================
   #1 PRODUCT CATALOG — INTENSIVE KPI RIBBON & INVENTORY INSIGHTS RAIL
   ========================================================================== */
export function buildProductsInsightsHtml({ products = [], categories = [], canViewCost = true, canViewProfit = true } = {}) {
    const total = products.length;
    let totalUnits = 0;
    let stockValue = 0;
    let costValue = 0;
    let lowCount = 0;
    let outCount = 0;
    let tierBudget = 0, tierMid = 0, tierPrem = 0;
    const catMap = new Map();

    const resolveCat = (cVal) => {
        const found = categories.find((c) => c.uniqueId === cVal || c.id === cVal || c.name === cVal);
        return found?.name || (cVal ? String(cVal) : 'General');
    };

    for (const p of products) {
        const qty = Math.max(0, Number(p.quantity) || 0);
        const sp = Number(p.salePrice) || 0;
        const cp = Number(p.price) || 0;
        totalUnits += qty;
        stockValue += qty * sp;
        costValue += qty * cp;
        if (qty <= 0) outCount += 1;
        else if (qty <= 5) lowCount += 1;
        if (sp < 100) tierBudget += 1;
        else if (sp <= 500) tierMid += 1;
        else tierPrem += 1;

        const cn = resolveCat(p.category);
        const cur = catMap.get(cn) || { name: cn, value: 0, count: 0 };
        cur.value += qty * sp;
        cur.count += 1;
        catMap.set(cn, cur);
    }

    const catSorted = Array.from(catMap.values()).sort((a, b) => b.value - a.value);
    const donutSegs = catSorted.slice(0, 4).map((c, i) => ({ label: c.name, value: c.value || c.count, color: PALETTE[i % PALETTE.length] }));
    const healthyCount = Math.max(0, total - outCount - lowCount);
    const healthPct = total > 0 ? Math.round((healthyCount / total) * 100) : 100;
    const healthColor = healthPct >= 80 ? '#15803d' : (healthPct >= 55 ? '#d97706' : '#dc2626');
    const maxTier = Math.max(1, tierBudget, tierMid, tierPrem);

    const topContributors = [...products]
        .map((p) => ({ name: p.name || 'Unnamed', val: Math.max(0, Number(p.quantity) || 0) * (Number(p.salePrice) || 0), qty: Math.max(0, Number(p.quantity) || 0) }))
        .sort((a, b) => b.val - a.val)
        .slice(0, 4);

    const lowAlerts = products.filter((p) => (Number(p.quantity) || 0) <= 5).slice(0, 3);
    const marginPct = (canViewCost && canViewProfit && stockValue > 0) ? (((stockValue - costValue) / stockValue) * 100).toFixed(1) : null;

    return `
        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Category Value Distribution</div>
            <div class="ux-donut-row">
                ${renderDonutSvg(donutSegs, { size: 96, stroke: 12, centerTop: `${catSorted.length}`, centerSub: 'groups' })}
                <div class="ux-legend-list">
                    ${catSorted.slice(0, 4).map((c, i) => `
                        <div class="ux-legend-item">
                            <span class="ux-legend-left"><span class="ux-legend-dot" style="background:${PALETTE[i % PALETTE.length]}"></span>${escapeHtml(c.name)}</span>
                            <span class="ux-legend-val">${escapeHtml(formatCurrency(c.value))}</span>
                        </div>
                    `).join('') || `<div class="ux-kpi-sub">No categories yet</div>`}
                </div>
            </div>
        </div>

        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Stock Health Index</div>
            <div class="ux-donut-row">
                ${renderDonutSvg([
                    { value: healthyCount, color: healthColor },
                    { value: lowCount, color: '#d97706' },
                    { value: outCount, color: '#dc2626' }
                ], { size: 82, stroke: 10, centerTop: `${healthPct}%`, centerSub: healthPct >= 80 ? 'Optimal' : 'Alert' })}
                <div class="ux-legend-list">
                    <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#15803d"></span>Healthy</span><span class="ux-legend-val">${healthyCount}</span></div>
                    <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#d97706"></span>Low (&le;5)</span><span class="ux-legend-val">${lowCount}</span></div>
                    <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#dc2626"></span>Out</span><span class="ux-legend-val">${outCount}</span></div>
                </div>
            </div>
        </div>

        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Alerts &amp; Tasks</div>
            ${lowAlerts.length === 0 ? `<div class="ux-kpi-sub">All active SKUs are comfortably stocked.</div>` : lowAlerts.map((p) => `
                <div class="ux-alert-row">
                    <span style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:600; color:var(--pl-plat-text);">${escapeHtml(p.name || 'Item')}</span>
                    <span class="ux-kpi-pill ${(Number(p.quantity) || 0) <= 0 ? 'is-bad' : 'is-warn'}">${(Number(p.quantity) || 0) <= 0 ? 'Out' : `${Number(p.quantity)} left`}</span>
                </div>
            `).join('')}
            <button type="button" class="ux-quick-action-btn" data-prd-qa="low_qty">${UX_ICONS.filter}<span>Sort by lowest stock</span></button>
        </div>

        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Price Tier Distribution</div>
            <div class="ux-tier-bars">
                <div class="ux-tier-col">
                    <div class="ux-tier-bar" style="height:${Math.max(10, Math.round((tierBudget / maxTier) * 100))}%;"></div>
                    <div class="ux-tier-lbl">Budget<br>${tierBudget}</div>
                </div>
                <div class="ux-tier-col">
                    <div class="ux-tier-bar" style="height:${Math.max(10, Math.round((tierMid / maxTier) * 100))}%;"></div>
                    <div class="ux-tier-lbl">Mid<br>${tierMid}</div>
                </div>
                <div class="ux-tier-col">
                    <div class="ux-tier-bar" style="height:${Math.max(10, Math.round((tierPrem / maxTier) * 100))}%;"></div>
                    <div class="ux-tier-lbl">Premium<br>${tierPrem}</div>
                </div>
            </div>
        </div>

        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Top Value Contributors</div>
            <div class="ux-legend-list">
                ${topContributors.map((t) => {
                    const pct = stockValue > 0 ? Math.round((t.val / stockValue) * 100) : 0;
                    return `
                        <div class="ux-legend-item">
                            <span class="ux-legend-left">${escapeHtml(t.name)}</span>
                            <span class="ux-legend-val">${pct}%</span>
                        </div>
                    `;
                }).join('') || `<div class="ux-kpi-sub">No valuation yet</div>`}
            </div>
            ${marginPct !== null ? `<div class="ux-kpi-sub">Estimated catalog margin: <strong>${marginPct}%</strong></div>` : ''}
        </div>
    `;
}

export function renderProductsKpiRibbon(products = [], categories = [], { canViewCost = true, canViewProfit = true } = {}) {
    const total = products.length;
    let units = 0, stockVal = 0, costVal = 0, priceSum = 0, low = 0, out = 0;
    const catSet = new Set();

    for (const p of products) {
        const q = Math.max(0, Number(p.quantity) || 0);
        const sp = Number(p.salePrice) || 0;
        const cp = Number(p.price) || 0;
        units += q;
        stockVal += q * sp;
        costVal += q * cp;
        priceSum += sp;
        if (q <= 0) out++;
        else if (q <= 5) low++;
        if (p.category) catSet.add(p.category);
    }

    const avgPrice = total > 0 ? priceSum / total : 0;
    const healthPct = total > 0 ? Math.round(((total - out - low) / total) * 100) : 100;
    const marginPct = (canViewCost && canViewProfit && stockVal > 0) ? (((stockVal - costVal) / stockVal) * 100).toFixed(1) : null;
    const priceSpark = products.slice(0, 10).map((p) => Number(p.salePrice) || 0).reverse();

    return `
        <div class="ux-kpi-ribbon cols-5" id="prd-ux-kpi-ribbon">
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Total Products</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${total}</span><span class="ux-kpi-pill is-good">Active</span></div>
                <div class="ux-kpi-sub">${units.toLocaleString()} total units in stock</div>
                ${renderMicroSparkline(priceSpark.length >= 2 ? priceSpark : [1, 2, 2, 3, 4], '#52525b', 22)}
            </div>
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Total Stock Value</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${escapeHtml(formatCurrency(stockVal))}</span></div>
                <div class="ux-kpi-sub">${units.toLocaleString()} units valued</div>
                <div class="ux-kpi-track"><div class="ux-kpi-fill" style="width:${total > 0 ? Math.min(100, Math.max(8, healthPct)) : 0}%; background:#0f766e;"></div></div>
            </div>
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Categories</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${categories.length || catSet.size}</span><span class="ux-kpi-pill">Groups</span></div>
                <div class="ux-kpi-sub">${catSet.size} active in catalog</div>
            </div>
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Average Price</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${escapeHtml(formatCurrency(avgPrice))}</span></div>
                <div class="ux-kpi-sub">${marginPct !== null ? `Margin: ${marginPct}%` : 'Catalog unit average'}</div>
                ${renderMicroSparkline(priceSpark.length >= 2 ? priceSpark : [2, 3, 2, 4, 3, 5], '#71717a', 22)}
            </div>
            <div class="ux-kpi-card ${low + out > 0 ? 'is-warn' : ''}">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Stock Health</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${healthPct}%</span><span class="ux-kpi-pill ${healthPct >= 80 ? 'is-good' : 'is-warn'}">${healthPct >= 80 ? 'Optimal' : 'Attention'}</span></div>
                <div class="ux-kpi-sub">${out} out &bull; ${low} low stock</div>
                <div class="ux-kpi-track"><div class="ux-kpi-fill" style="width:${healthPct}%; background:${healthPct >= 80 ? '#15803d' : '#d97706'};"></div></div>
            </div>
        </div>
    `;
}

export function enhanceProductsModule({ container, products, categories, selectedIds, onToggleSelect, onClearSelect, userRestrictions }) {
    const listWrap = container.querySelector('#product-list-container');
    if (!listWrap) return;

    // 1. Replace old 2-card KPI grid with Intensive 5-card KPI ribbon
    const kpiHtml = renderProductsKpiRibbon(products, categories, {
        canViewCost: !userRestrictions?.cannotSeeCost,
        canViewProfit: !userRestrictions?.cannotSeeProfit
    });
    const oldKpi = container.querySelector('.prd-kpi-grid');
    const existingRibbon = container.querySelector('#prd-ux-kpi-ribbon');
    if (existingRibbon) existingRibbon.outerHTML = kpiHtml;
    else if (oldKpi) oldKpi.outerHTML = kpiHtml;

    // 2. Ensure hideable right Insights rail & toolbar toggle
    const toolbar = listWrap.querySelector('.prd-toolbar');
    let split = listWrap.querySelector('#prd-ux-split');
    const tableCard = listWrap.querySelector('#prd-table-card-container');
    const gridCard = listWrap.querySelector('#prd-grid-card-container');
    const loaderBar = listWrap.querySelector('#prd-window-loader-bar');

    if (!split && tableCard) {
        split = document.createElement('div');
        split.id = 'prd-ux-split';
        split.className = 'ux-split-layout';
        const mainCol = document.createElement('div');
        mainCol.className = 'ux-split-main';
        const rail = document.createElement('aside');
        rail.id = 'prd-ux-insights-rail';
        rail.className = 'ux-insights-rail';
        tableCard.parentNode.insertBefore(split, tableCard);
        mainCol.appendChild(tableCard);
        if (gridCard) mainCol.appendChild(gridCard);
        if (loaderBar) mainCol.appendChild(loaderBar);
        split.appendChild(mainCol);
        split.appendChild(rail);
    }

    const railEl = listWrap.querySelector('#prd-ux-insights-rail');
    const buildRailBody = () => buildProductsInsightsHtml({
        products,
        categories,
        canViewCost: !userRestrictions?.cannotSeeCost,
        canViewProfit: !userRestrictions?.cannotSeeProfit
    });

    const wireQuickActions = (scopeEl) => {
        scopeEl?.querySelectorAll('[data-prd-qa="low_qty"]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const sortEl = container.querySelector('#filter-sort');
                if (sortEl) {
                    sortEl.value = 'low_qty';
                    sortEl.dispatchEvent(new Event('change'));
                }
            });
        });
    };

    if (railEl) {
        railEl.innerHTML = `
            <div class="ux-insights-rail-head">
                <h3 class="ux-insights-rail-title">Inventory Insights</h3>
                <button type="button" class="ux-icon-btn" id="prd-ux-rail-close" title="Hide panel">${UX_ICONS.close}</button>
            </div>
            ${buildRailBody()}
        `;
        railEl.querySelector('#prd-ux-rail-close')?.addEventListener('click', () => {
            setInsightsHidden('products', true);
            split?.classList.add('ux-insights-hidden');
            const tg = container.querySelector('#prd-ux-insights-toggle');
            if (tg) {
                tg.classList.remove('is-active');
                const lbl = tg.querySelector('.ux-ins-lbl');
                if (lbl) lbl.textContent = 'Insights';
            }
        });
        wireQuickActions(railEl);
    }

    if (toolbar && !toolbar.querySelector('#prd-ux-insights-toggle')) {
        const tg = document.createElement('button');
        tg.type = 'button';
        tg.id = 'prd-ux-insights-toggle';
        tg.className = 'ux-insights-toggle-btn';
        tg.innerHTML = `${UX_ICONS.panel}<span class="ux-ins-lbl">Hide Panel</span>`;
        toolbar.appendChild(tg);
    }
    wireInsightsToggle(
        toolbar?.querySelector('#prd-ux-insights-toggle'),
        split,
        'products',
        'Inventory Insights & Health',
        buildRailBody,
        (sheet) => wireQuickActions(sheet.bodyEl)
    );

    // 3. Enforce NO checkboxes by default + Press-and-Hold multi-select
    syncMultiSelectClass(listWrap, selectedIds?.size || 0);
    bindLongPressSelector({
        rootEl: listWrap,
        rowSelector: '.prd-item-row, .prd-large-list-card, .prd-find-card',
        onLongPress: (id) => {
            if (typeof onToggleSelect === 'function') onToggleSelect(id);
        }
    });

    // 4. Convert row action buttons into borderless icons + 3-dot overflow menu
    listWrap.querySelectorAll('.prd-item-row').forEach((row) => {
        const id = row.getAttribute('data-id');
        if (!id) return;
        row.classList.toggle('ux-selected', Boolean(selectedIds?.has(id)));
        const actionsWrap = row.querySelector('td:last-child > div');
        if (!actionsWrap || actionsWrap.dataset.uxEnhanced === '1') return;

        const viewBtn = actionsWrap.querySelector('.view-prd');
        const editBtn = actionsWrap.querySelector('.edit-prd');
        const dupBtn = actionsWrap.querySelector('.dup-prd');
        const delBtn = actionsWrap.querySelector('.del-prd');
        actionsWrap.dataset.uxEnhanced = '1';
        actionsWrap.className = 'ux-row-actions';

        // Keep original buttons hidden so existing listeners stay intact, and drive them from crisp borderless icons & 3-dot menu!
        Array.from(actionsWrap.children).forEach((el) => { el.style.display = 'none'; });

        if (viewBtn) {
            const vb = document.createElement('button');
            vb.type = 'button';
            vb.className = 'ux-icon-btn ux-q-view';
            vb.title = 'View details';
            vb.innerHTML = UX_ICONS.eye;
            vb.addEventListener('click', (e) => { e.stopPropagation(); viewBtn.click(); });
            actionsWrap.appendChild(vb);
        }
        if (editBtn) {
            const eb = document.createElement('button');
            eb.type = 'button';
            eb.className = 'ux-icon-btn ux-q-edit';
            eb.title = 'Edit product';
            eb.innerHTML = UX_ICONS.edit;
            eb.addEventListener('click', (e) => { e.stopPropagation(); editBtn.click(); });
            actionsWrap.appendChild(eb);
        }

        const mb = document.createElement('button');
        mb.type = 'button';
        mb.className = 'ux-icon-btn ux-q-more';
        mb.title = 'More actions';
        mb.setAttribute('aria-label', 'More actions');
        mb.innerHTML = UX_ICONS.more;
        mb.addEventListener('click', (e) => {
            e.stopPropagation();
            const isSel = Boolean(selectedIds?.has(id));
            openActionMenu({
                anchorEl: mb,
                title: 'Product Actions',
                items: [
                    { label: isSel ? 'Deselect item' : 'Select (multi-select)', icon: UX_ICONS.select, onClick: () => onToggleSelect?.(id) },
                    viewBtn ? { label: 'View analytics & details', icon: UX_ICONS.eye, onClick: () => viewBtn.click() } : null,
                    editBtn ? { label: 'Edit product', icon: UX_ICONS.edit, onClick: () => editBtn.click() } : null,
                    dupBtn ? { label: 'Duplicate', icon: UX_ICONS.copy, onClick: () => dupBtn.click() } : null,
                    delBtn ? { divider: true } : null,
                    delBtn ? { label: 'Delete product', icon: UX_ICONS.trash, danger: true, onClick: () => delBtn.click() } : null
                ]
            });
        });
        actionsWrap.appendChild(mb);
    });
}

/* ==========================================================================
   #2 INVOICES — LOGICAL BILLING TRILOGY & COLLECTION INSIGHTS RAIL
   ========================================================================== */
export function buildInvoicesTrilogyHtml(invoices = []) {
    const total = invoices.length;
    let totalInvoiced = 0, collected = 0, outstanding = 0;
    let paidCount = 0, unpaidCount = 0, overdueCount = 0;
    let oldestUnpaid = null;
    const now = Date.now();
    const DAY = 86400000;

    for (const inv of invoices) {
        const amt = Number(inv.totalPrice) || 0;
        const st = String(inv.status || '').toLowerCase();
        totalInvoiced += amt;
        if (st === 'paid') {
            collected += amt;
            paidCount += 1;
        } else {
            outstanding += amt;
            unpaidCount += 1;
            const ts = getTimeMs(inv);
            if (ts > 0 && now - ts > 14 * DAY) overdueCount += 1;
            if (!oldestUnpaid || (ts > 0 && ts < getTimeMs(oldestUnpaid))) oldestUnpaid = inv;
        }
    }

    const rate = totalInvoiced > 0 ? Math.round((collected / totalInvoiced) * 100) : 0;
    const aov = total > 0 ? totalInvoiced / total : 0;
    const spark = invoices.slice(0, 10).map((i) => Number(i.totalPrice) || 0).reverse();

    return `
        <div class="ux-kpi-ribbon" id="inv-ux-trilogy-ribbon">
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Total Invoiced</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${escapeHtml(formatCurrency(totalInvoiced))}</span></div>
                <div class="ux-kpi-sub">${total} invoice${total === 1 ? '' : 's'} total</div>
                ${renderMicroSparkline(spark.length >= 2 ? spark : [1, 2, 2, 3, 2, 4], '#52525b', 22)}
            </div>
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Collected (Paid)</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${escapeHtml(formatCurrency(collected))}</span><span class="ux-kpi-pill is-good">${rate}%</span></div>
                <div class="ux-kpi-sub">${paidCount} of ${total} settled</div>
                <div class="ux-kpi-track"><div class="ux-kpi-fill" style="width:${rate}%; background:#15803d;"></div></div>
            </div>
            <div class="ux-kpi-card ${outstanding > 0 ? 'is-warn' : ''}">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Outstanding / Unpaid</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${escapeHtml(formatCurrency(outstanding))}</span><span class="ux-kpi-pill ${unpaidCount > 0 ? 'is-warn' : 'is-good'}">${unpaidCount} due</span></div>
                ${oldestUnpaid
                    ? `<div class="ux-kpi-callout">${escapeHtml(oldestUnpaid.invoiceNumber || oldestUnpaid.busInvNumber || 'Pending')} &bull; ${escapeHtml(oldestUnpaid.customerName || oldestUnpaid.businessName || 'Client')}</div>`
                    : `<div class="ux-kpi-sub">${overdueCount > 0 ? `${overdueCount} overdue` : 'All invoices settled'}</div>`}
            </div>
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Average Invoice</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${escapeHtml(formatCurrency(aov))}</span></div>
                <div class="ux-kpi-sub">${paidCount} paid &bull; ${unpaidCount} pending</div>
                ${renderMicroSparkline(spark.length >= 2 ? spark : [2, 2, 3, 3, 4], '#0f766e', 22)}
            </div>
        </div>
    `;
}

export function buildInvoicesInsightsHtml(invoices = []) {
    let paid = 0, unpaid = 0, aged0 = 0, aged30 = 0, agedPlus = 0, aged0C = 0, aged30C = 0, agedPlusC = 0;
    const now = Date.now();
    const DAY = 86400000;
    const clientMap = new Map();

    for (const inv of invoices) {
        const amt = Number(inv.totalPrice) || 0;
        const st = String(inv.status || '').toLowerCase();
        const ts = getTimeMs(inv);
        const days = ts > 0 ? Math.max(0, Math.floor((now - ts) / DAY)) : 0;
        if (st === 'paid') paid += amt;
        else {
            unpaid += amt;
            if (days <= 14) { aged0 += amt; aged0C += 1; }
            else if (days <= 30) { aged30 += amt; aged30C += 1; }
            else { agedPlus += amt; agedPlusC += 1; }
        }
        const cn = inv.customerName || inv.businessName || inv.clientName || 'Walk-in';
        const cur = clientMap.get(cn) || { name: cn, total: 0, count: 0 };
        cur.total += amt;
        cur.count += 1;
        clientMap.set(cn, cur);
    }

    const total = paid + unpaid;
    const paidPct = total > 0 ? Math.round((paid / total) * 100) : 0;
    const topClient = Array.from(clientMap.values()).sort((a, b) => b.total - a.total)[0];

    return `
        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Collection Progress</div>
            <div class="ux-donut-row">
                ${renderDonutSvg([
                    { value: paid, color: '#15803d' },
                    { value: unpaid, color: '#d97706' }
                ], { size: 96, stroke: 12, centerTop: `${paidPct}%`, centerSub: 'Paid' })}
                <div class="ux-legend-list">
                    <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#15803d"></span>Paid</span><span class="ux-legend-val">${escapeHtml(formatCurrency(paid))}</span></div>
                    <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#d97706"></span>Due</span><span class="ux-legend-val">${escapeHtml(formatCurrency(unpaid))}</span></div>
                </div>
            </div>
        </div>

        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Aging Summary</div>
            <div class="ux-legend-list">
                <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#64748b"></span>0–14 days (${aged0C})</span><span class="ux-legend-val">${escapeHtml(formatCurrency(aged0))}</span></div>
                <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#d97706"></span>15–30 days (${aged30C})</span><span class="ux-legend-val">${escapeHtml(formatCurrency(aged30))}</span></div>
                <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#dc2626"></span>30+ days (${agedPlusC})</span><span class="ux-legend-val">${escapeHtml(formatCurrency(agedPlus))}</span></div>
                <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#15803d"></span>Settled</span><span class="ux-legend-val">${escapeHtml(formatCurrency(paid))}</span></div>
            </div>
        </div>

        ${topClient ? `
            <div class="ux-insight-section">
                <div class="ux-insight-sec-lbl">Top Billing Account</div>
                <div class="ux-alert-row" style="flex-direction:column; align-items:flex-start; gap:2px;">
                    <strong style="font-size:0.82rem; color:var(--pl-plat-text);">${escapeHtml(topClient.name)}</strong>
                    <span class="ux-kpi-sub">${escapeHtml(formatCurrency(topClient.total))} &bull; ${topClient.count} invoice${topClient.count === 1 ? '' : 's'}</span>
                </div>
            </div>
        ` : ''}

        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Quick Options</div>
            <div class="ux-quick-action-list">
                <button type="button" class="ux-quick-action-btn" data-inv-qa="filter-unpaid">${UX_ICONS.unpaid}<span>Show Unpaid Only</span></button>
                <button type="button" class="ux-quick-action-btn" data-inv-qa="filter-paid">${UX_ICONS.paid}<span>Show Paid Only</span></button>
                <button type="button" class="ux-quick-action-btn" data-inv-qa="filter-all">${UX_ICONS.filter}<span>Show All Invoices</span></button>
                <button type="button" class="ux-quick-action-btn" data-inv-qa="export">${UX_ICONS.download}<span>Export Excel</span></button>
            </div>
        </div>
    `;
}

export function enhanceInvoicesModule({ container, invoices, selectedIds, onToggleSelect, onStatusChange, onShare }) {
    const listView = container.querySelector('#invoice-list-view');
    if (!listView) return;

    // 1. Mount / update Logical Billing Trilogy KPI strip
    const toolbar = listView.querySelector('.filter-toolbar');
    const trilogyHtml = buildInvoicesTrilogyHtml(invoices);
    const existingTrilogy = listView.querySelector('#inv-ux-trilogy-ribbon');
    if (existingTrilogy) existingTrilogy.outerHTML = trilogyHtml;
    else if (toolbar) toolbar.insertAdjacentHTML('beforebegin', trilogyHtml);

    // 2. Wrap table card in hideable split layout
    const tableCard = listView.querySelector('.card');
    const loaderBar = listView.querySelector('#inv-window-loader-bar');
    let split = listView.querySelector('#inv-ux-split');
    if (!split && tableCard) {
        split = document.createElement('div');
        split.id = 'inv-ux-split';
        split.className = 'ux-split-layout';
        const mainCol = document.createElement('div');
        mainCol.className = 'ux-split-main';
        const rail = document.createElement('aside');
        rail.id = 'inv-ux-insights-rail';
        rail.className = 'ux-insights-rail';
        tableCard.parentNode.insertBefore(split, tableCard);
        mainCol.appendChild(tableCard);
        if (loaderBar) mainCol.appendChild(loaderBar);
        split.appendChild(mainCol);
        split.appendChild(rail);
    }

    const railEl = listView.querySelector('#inv-ux-insights-rail');
    const wireQa = (scopeEl) => {
        scopeEl?.querySelectorAll('[data-inv-qa]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const act = btn.getAttribute('data-inv-qa');
                if (act === 'filter-unpaid') listView.querySelector('.filter-pill[data-status="UNPAID"]')?.click();
                else if (act === 'filter-paid') listView.querySelector('.filter-pill[data-status="PAID"]')?.click();
                else if (act === 'filter-all') listView.querySelector('.filter-pill[data-status="ALL"]')?.click();
                else if (act === 'export') listView.querySelector('#btn-export-invoices-excel')?.click();
            });
        });
    };

    if (railEl) {
        railEl.innerHTML = `
            <div class="ux-insights-rail-head">
                <h3 class="ux-insights-rail-title">Billing Insights</h3>
                <button type="button" class="ux-icon-btn" id="inv-ux-rail-close" title="Hide panel">${UX_ICONS.close}</button>
            </div>
            ${buildInvoicesInsightsHtml(invoices)}
        `;
        railEl.querySelector('#inv-ux-rail-close')?.addEventListener('click', () => {
            setInsightsHidden('invoices', true);
            split?.classList.add('ux-insights-hidden');
            const tg = listView.querySelector('#inv-ux-insights-toggle');
            if (tg) {
                tg.classList.remove('is-active');
                const lbl = tg.querySelector('.ux-ins-lbl');
                if (lbl) lbl.textContent = 'Insights';
            }
        });
        wireQa(railEl);
    }

    const headerRight = listView.querySelector('.module-header > div:last-child');
    if (headerRight && !headerRight.querySelector('#inv-ux-insights-toggle')) {
        const tg = document.createElement('button');
        tg.type = 'button';
        tg.id = 'inv-ux-insights-toggle';
        tg.className = 'ux-insights-toggle-btn';
        tg.innerHTML = `${UX_ICONS.panel}<span class="ux-ins-lbl">Hide Panel</span>`;
        headerRight.prepend(tg);
    }
    wireInsightsToggle(
        listView.querySelector('#inv-ux-insights-toggle'),
        split,
        'invoices',
        'Billing & Collection Insights',
        () => buildInvoicesInsightsHtml(invoices),
        (sheet) => wireQa(sheet.bodyEl)
    );

    // 3. Enforce NO checkboxes by default + Press-and-Hold selection
    syncMultiSelectClass(listView, selectedIds?.size || 0);

    // 4. Convert row action buttons into borderless icons + 3-dot overflow menu
    listView.querySelectorAll('.inv-table-row').forEach((row) => {
        const id = row.getAttribute('data-id');
        if (!id) return;
        const inv = invoices.find((x) => x.id === id);
        row.classList.toggle('ux-selected', Boolean(selectedIds?.has(id)));
        const actionsCell = row.querySelector('td:last-child');
        const actionsWrap = actionsCell?.querySelector('div') || actionsCell;
        if (!actionsWrap || actionsWrap.dataset.uxEnhanced === '1') return;

        const viewBtn = actionsWrap.querySelector('.view-inv');
        const pdfBtn = actionsWrap.querySelector('.export-pdf-inv');
        const editBtn = actionsWrap.querySelector('.edit-inv');
        const delBtn = actionsWrap.querySelector('.del-inv');
        if (!viewBtn && !editBtn && !delBtn) return;

        actionsWrap.dataset.uxEnhanced = '1';
        actionsWrap.classList.add('ux-row-actions');
        Array.from(actionsWrap.children).forEach((el) => { el.style.display = 'none'; });

        if (viewBtn) {
            const vb = document.createElement('button');
            vb.type = 'button';
            vb.className = 'ux-icon-btn';
            vb.title = 'View invoice';
            vb.innerHTML = UX_ICONS.eye;
            vb.addEventListener('click', (e) => { e.stopPropagation(); viewBtn.click(); });
            actionsWrap.appendChild(vb);
        }
        if (editBtn) {
            const eb = document.createElement('button');
            eb.type = 'button';
            eb.className = 'ux-icon-btn';
            eb.title = 'Edit invoice';
            eb.innerHTML = UX_ICONS.edit;
            eb.addEventListener('click', (e) => { e.stopPropagation(); editBtn.click(); });
            actionsWrap.appendChild(eb);
        }

        const mb = document.createElement('button');
        mb.type = 'button';
        mb.className = 'ux-icon-btn';
        mb.title = 'More actions';
        mb.setAttribute('aria-label', 'More actions');
        mb.innerHTML = UX_ICONS.more;
        mb.addEventListener('click', (e) => {
            e.stopPropagation();
            const isSel = Boolean(selectedIds?.has(id));
            const isPaid = String(inv?.status || '').toLowerCase() === 'paid';
            openActionMenu({
                anchorEl: mb,
                title: inv?.invoiceNumber || inv?.busInvNumber || 'Invoice Actions',
                items: [
                    { label: isSel ? 'Deselect invoice' : 'Select (multi-select)', icon: UX_ICONS.select, onClick: () => onToggleSelect?.(id) },
                    viewBtn ? { label: 'View details', icon: UX_ICONS.eye, onClick: () => viewBtn.click() } : null,
                    pdfBtn ? { label: 'Preview / Download PDF', icon: UX_ICONS.pdf, onClick: () => pdfBtn.click() } : null,
                    editBtn ? { label: 'Edit invoice', icon: UX_ICONS.edit, onClick: () => editBtn.click() } : null,
                    inv && onStatusChange ? { divider: true } : null,
                    inv && onStatusChange && !isPaid ? { label: 'Mark as Paid', icon: UX_ICONS.paid, onClick: () => onStatusChange(inv, 'Paid') } : null,
                    inv && onStatusChange && isPaid ? { label: 'Mark as Unpaid', icon: UX_ICONS.unpaid, onClick: () => onStatusChange(inv, 'Unpaid') } : null,
                    inv && onShare ? { label: 'Share / Copy Summary', icon: UX_ICONS.share, onClick: () => onShare(inv) } : null,
                    delBtn ? { divider: true } : null,
                    delBtn ? { label: 'Delete invoice', icon: UX_ICONS.trash, danger: true, onClick: () => delBtn.click() } : null
                ]
            });
        });
        actionsWrap.appendChild(mb);
    });
}

/* ==========================================================================
   #3 PEOPLE / BUSINESS DIRECTORY — LIST / COMPACT / CARD + INSIGHTS RAIL
   ========================================================================== */
export function getPeopleViewMode() {
    try {
        const m = localStorage.getItem('pl_people_view_mode') || 'list';
        return (m === 'list' || m === 'compact' || m === 'card') ? m : 'list';
    } catch {
        return 'list';
    }
}

export function setPeopleViewMode(mode) {
    const valid = (mode === 'list' || mode === 'compact' || mode === 'card') ? mode : 'list';
    try {
        localStorage.setItem('pl_people_view_mode', valid);
    } catch {}
    return valid;
}

export function buildPeopleKpiHtml(list = [], getStats) {
    let totalSpent = 0, totalInv = 0, withInv = 0;
    const regionMap = new Map();

    for (const p of list) {
        const st = typeof getStats === 'function' ? getStats(p) : { count: 0, totalSpent: 0 };
        totalSpent += Number(st.totalSpent) || 0;
        totalInv += Number(st.count) || 0;
        if ((Number(st.count) || 0) > 0) withInv += 1;
        const r = p.region || p.country || 'Unspecified';
        regionMap.set(r, (regionMap.get(r) || 0) + 1);
    }

    const avgLtv = list.length > 0 ? totalSpent / list.length : 0;
    const spark = list.slice(0, 10).map((p) => (typeof getStats === 'function' ? getStats(p).totalSpent : 0)).reverse();

    return `
        <div class="ux-kpi-ribbon" id="people-ux-kpi-ribbon">
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Total Profiles</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${list.length}</span><span class="ux-kpi-pill is-good">Active</span></div>
                <div class="ux-kpi-sub">${withInv} with issued invoices</div>
                ${renderMicroSparkline(spark.length >= 2 ? spark : [1, 2, 2, 3, 4], '#52525b', 22)}
            </div>
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Total Revenue / Spent</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${escapeHtml(formatCurrency(totalSpent))}</span></div>
                <div class="ux-kpi-sub">${escapeHtml(formatCurrency(avgLtv))} avg lifetime value</div>
                <div class="ux-kpi-track"><div class="ux-kpi-fill" style="width:${list.length > 0 ? Math.round((withInv / list.length) * 100) : 0}%; background:#0f766e;"></div></div>
            </div>
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Regions Covered</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${regionMap.size}</span></div>
                <div class="ux-kpi-sub">${Array.from(regionMap.keys()).slice(0, 3).map(escapeHtml).join(' &bull; ') || 'No regions yet'}</div>
            </div>
            <div class="ux-kpi-card">
                <div class="ux-kpi-head"><span class="ux-kpi-label">Total Invoices</span></div>
                <div class="ux-kpi-val-row"><span class="ux-kpi-val">${totalInv}</span></div>
                <div class="ux-kpi-sub">${withInv} active billing accounts</div>
            </div>
        </div>
    `;
}

export function buildPeopleInsightsHtml(list = [], getStats) {
    const regionMap = new Map();
    let billed = 0, unbilled = 0;
    for (const p of list) {
        const st = typeof getStats === 'function' ? getStats(p) : { count: 0, totalSpent: 0 };
        if (st.count > 0) billed += 1;
        else unbilled += 1;
        const r = p.region || p.country || 'Unspecified';
        regionMap.set(r, (regionMap.get(r) || 0) + 1);
    }
    const regions = Array.from(regionMap.entries()).sort((a, b) => b[1] - a[1]);
    const total = Math.max(1, list.length);

    return `
        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Regional Distribution</div>
            <div class="ux-donut-row">
                ${renderDonutSvg(regions.slice(0, 4).map(([name, val], i) => ({ label: name, value: val, color: PALETTE[i % PALETTE.length] })), {
                    size: 92, stroke: 12, centerTop: `${regions.length}`, centerSub: 'regions'
                })}
                <div class="ux-legend-list">
                    ${regions.slice(0, 4).map(([name, val], i) => `
                        <div class="ux-legend-item">
                            <span class="ux-legend-left"><span class="ux-legend-dot" style="background:${PALETTE[i % PALETTE.length]}"></span>${escapeHtml(name)}</span>
                            <span class="ux-legend-val">${Math.round((val / total) * 100)}%</span>
                        </div>
                    `).join('') || `<div class="ux-kpi-sub">No region data</div>`}
                </div>
            </div>
        </div>

        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Directory Segments</div>
            <div class="ux-legend-list">
                <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#15803d"></span>Billed Accounts</span><span class="ux-legend-val">${billed}</span></div>
                <div class="ux-legend-item"><span class="ux-legend-left"><span class="ux-legend-dot" style="background:#94a3b8"></span>No Invoices Yet</span><span class="ux-legend-val">${unbilled}</span></div>
            </div>
        </div>

        <div class="ux-insight-section">
            <div class="ux-insight-sec-lbl">Quick Actions</div>
            <div class="ux-quick-action-list">
                <button type="button" class="ux-quick-action-btn" data-ppl-qa="add">${UX_ICONS.invoicePlus}<span>Add New Profile</span></button>
                <button type="button" class="ux-quick-action-btn" data-ppl-qa="filter-active">${UX_ICONS.filter}<span>Show With Invoices</span></button>
                <button type="button" class="ux-quick-action-btn" data-ppl-qa="filter-all">${UX_ICONS.select}<span>Show All Profiles</span></button>
            </div>
        </div>
    `;
}

export function enhancePeopleModule({ container, list, selectedIds, getStats, onToggleSelect, onCopy }) {
    const view = container.querySelector('#people-list-view');
    if (!view) return;

    // 1. Mount / update KPI ribbon
    const toolbar = view.querySelector('#people-search-toolbar');
    const kpiHtml = buildPeopleKpiHtml(list, getStats);
    const existingKpi = view.querySelector('#people-ux-kpi-ribbon');
    if (existingKpi) existingKpi.outerHTML = kpiHtml;
    else if (toolbar) toolbar.insertAdjacentHTML('beforebegin', kpiHtml);

    // 2. Mount List / Compact / Card switcher + Insights toggle
    const tableCard = view.querySelector('#people-table-card');
    const applyMode = (mode) => {
        setPeopleViewMode(mode);
        if (!tableCard) return;
        tableCard.classList.remove('people-mode-list', 'people-mode-compact', 'people-mode-card');
        tableCard.classList.add(`people-mode-${mode}`);
        view.querySelectorAll('.ux-view-btn[data-ppl-mode]').forEach((b) => {
            b.classList.toggle('active', b.getAttribute('data-ppl-mode') === mode);
        });
    };

    const toolbarRight = toolbar?.querySelector('div:last-child');
    if (toolbarRight && !toolbarRight.querySelector('#people-ux-view-switcher')) {
        const sw = document.createElement('div');
        sw.id = 'people-ux-view-switcher';
        sw.className = 'ux-view-switcher';
        sw.innerHTML = `
            <button type="button" class="ux-view-btn" data-ppl-mode="list" title="List view">${UX_ICONS.list}<span>List</span></button>
            <button type="button" class="ux-view-btn" data-ppl-mode="compact" title="Compact view">${UX_ICONS.compact}<span>Compact</span></button>
            <button type="button" class="ux-view-btn" data-ppl-mode="card" title="Card view">${UX_ICONS.cards}<span>Cards</span></button>
        `;
        toolbarRight.appendChild(sw);
        sw.querySelectorAll('[data-ppl-mode]').forEach((btn) => {
            btn.addEventListener('click', () => applyMode(btn.getAttribute('data-ppl-mode')));
        });
    }
    applyMode(getPeopleViewMode());

    // 3. Wrap table card in hideable right Insights rail
    let split = view.querySelector('#people-ux-split');
    if (!split && tableCard) {
        split = document.createElement('div');
        split.id = 'people-ux-split';
        split.className = 'ux-split-layout';
        const mainCol = document.createElement('div');
        mainCol.className = 'ux-split-main';
        const rail = document.createElement('aside');
        rail.id = 'people-ux-insights-rail';
        rail.className = 'ux-insights-rail';
        tableCard.parentNode.insertBefore(split, tableCard);
        mainCol.appendChild(tableCard);
        split.appendChild(mainCol);
        split.appendChild(rail);
    }

    const wireQa = (scopeEl) => {
        scopeEl?.querySelectorAll('[data-ppl-qa]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const act = btn.getAttribute('data-ppl-qa');
                const sel = view.querySelector('#people-filter-query');
                if (act === 'add') view.querySelector('#btn-add-person')?.click();
                else if (act === 'filter-active' && sel) { sel.value = 'has_invoices'; sel.dispatchEvent(new Event('change')); }
                else if (act === 'filter-all' && sel) { sel.value = 'all'; sel.dispatchEvent(new Event('change')); }
            });
        });
    };

    const railEl = view.querySelector('#people-ux-insights-rail');
    if (railEl) {
        railEl.innerHTML = `
            <div class="ux-insights-rail-head">
                <h3 class="ux-insights-rail-title">Directory Insights</h3>
                <button type="button" class="ux-icon-btn" id="people-ux-rail-close" title="Hide panel">${UX_ICONS.close}</button>
            </div>
            ${buildPeopleInsightsHtml(list, getStats)}
        `;
        railEl.querySelector('#people-ux-rail-close')?.addEventListener('click', () => {
            setInsightsHidden('people', true);
            split?.classList.add('ux-insights-hidden');
            const tg = view.querySelector('#people-ux-insights-toggle');
            if (tg) {
                tg.classList.remove('is-active');
                const lbl = tg.querySelector('.ux-ins-lbl');
                if (lbl) lbl.textContent = 'Insights';
            }
        });
        wireQa(railEl);
    }

    const headerActions = view.querySelector('.module-header > div:last-child');
    if (headerActions && !headerActions.querySelector('#people-ux-insights-toggle')) {
        const tg = document.createElement('button');
        tg.type = 'button';
        tg.id = 'people-ux-insights-toggle';
        tg.className = 'ux-insights-toggle-btn';
        tg.innerHTML = `${UX_ICONS.panel}<span class="ux-ins-lbl">Hide Panel</span>`;
        headerActions.prepend(tg);
    }
    wireInsightsToggle(
        view.querySelector('#people-ux-insights-toggle'),
        split,
        'people',
        'Directory Insights & Segments',
        () => buildPeopleInsightsHtml(list, getStats),
        (sheet) => wireQa(sheet.bodyEl)
    );

    // 4. Enforce NO checkboxes by default + Press-and-Hold selection
    syncMultiSelectClass(view, selectedIds?.size || 0);
    bindLongPressSelector({
        rootEl: view,
        rowSelector: '.people-table-row',
        onLongPress: (id) => {
            if (typeof onToggleSelect === 'function') onToggleSelect(id);
        }
    });

    // 5. Convert ALL 5 inline text buttons on each row/card into borderless icons + 3-dot overflow menu!
    view.querySelectorAll('.people-table-row').forEach((row) => {
        const id = row.getAttribute('data-id');
        if (!id) return;
        const person = list.find((p) => p.id === id);
        row.classList.toggle('ux-selected', Boolean(selectedIds?.has(id)));

        // Mark avatar for compact scaling
        const avatar = row.querySelector('td:nth-child(2) > div > div:first-child');
        if (avatar) avatar.classList.add('people-row-avatar');

        const actionsWrap = row.querySelector('td:last-child > div');
        if (!actionsWrap || actionsWrap.dataset.uxEnhanced === '1') return;

        const addInvBtn = actionsWrap.querySelector('.add-invoice-for-person');
        const viewBtn = actionsWrap.querySelector('.view-person-detail');
        const editBtn = actionsWrap.querySelector('.edit-person');
        const delBtn = actionsWrap.querySelector('.del-person');
        const primBtn = actionsWrap.querySelector('.set-primary-business-btn');

        actionsWrap.dataset.uxEnhanced = '1';
        actionsWrap.classList.add('ux-row-actions');
        Array.from(actionsWrap.children).forEach((el) => { el.style.display = 'none'; });

        if (viewBtn) {
            const vb = document.createElement('button');
            vb.type = 'button';
            vb.className = 'ux-icon-btn';
            vb.title = 'View profile';
            vb.innerHTML = UX_ICONS.eye;
            vb.addEventListener('click', (e) => { e.stopPropagation(); viewBtn.click(); });
            actionsWrap.appendChild(vb);
        }
        if (editBtn) {
            const eb = document.createElement('button');
            eb.type = 'button';
            eb.className = 'ux-icon-btn';
            eb.title = 'Edit profile';
            eb.innerHTML = UX_ICONS.edit;
            eb.addEventListener('click', (e) => { e.stopPropagation(); editBtn.click(); });
            actionsWrap.appendChild(eb);
        }

        const mb = document.createElement('button');
        mb.type = 'button';
        mb.className = 'ux-icon-btn';
        mb.title = 'More actions';
        mb.setAttribute('aria-label', 'More actions');
        mb.innerHTML = UX_ICONS.more;
        mb.addEventListener('click', (e) => {
            e.stopPropagation();
            const isSel = Boolean(selectedIds?.has(id));
            openActionMenu({
                anchorEl: mb,
                title: person?.name || 'Profile Actions',
                items: [
                    { label: isSel ? 'Deselect profile' : 'Select (multi-select)', icon: UX_ICONS.select, onClick: () => onToggleSelect?.(id) },
                    addInvBtn ? { label: 'Create Invoice', icon: UX_ICONS.invoicePlus, onClick: () => addInvBtn.click() } : null,
                    primBtn ? { label: 'Make Primary Business', icon: UX_ICONS.star, onClick: () => primBtn.click() } : null,
                    viewBtn ? { label: 'View profile', icon: UX_ICONS.eye, onClick: () => viewBtn.click() } : null,
                    editBtn ? { label: 'Edit profile', icon: UX_ICONS.edit, onClick: () => editBtn.click() } : null,
                    (person?.phone || person?.email) ? { divider: true } : null,
                    person?.phone ? { label: 'Copy phone', icon: UX_ICONS.copy, onClick: () => onCopy?.(person.phone, 'Phone copied') } : null,
                    person?.email ? { label: 'Copy email', icon: UX_ICONS.copy, onClick: () => onCopy?.(person.email, 'Email copied') } : null,
                    delBtn ? { divider: true } : null,
                    delBtn ? { label: 'Delete profile', icon: UX_ICONS.trash, danger: true, onClick: () => delBtn.click() } : null
                ]
            });
        });
        actionsWrap.appendChild(mb);
    });
}
