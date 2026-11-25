import {
    getRegionService,
    getWorkspaceGeoContext,
    findCountryMeta,
    flattenRegionsHierarchy
} from '../services/regionService.js';
import { getPeopleService } from '../services/peopleService.js';
import { getInvoiceService } from '../services/invoiceService.js';
import { authService } from '../../firebase/auth.js';
import { showAlert } from '../alert-handler.js';
import { getUserRestrictions } from '../auth-handler.js';
import { escapeHtml, formatCurrency, getAppCurrencySymbol } from '../utilities.js';
import { COUNTRIES_LIST } from '../../DataModel.js';

export const renderCountryRegion = async (container, workspaceId) => {
    const regionService = getRegionService(workspaceId);
    const peopleService = getPeopleService(workspaceId);
    const invoiceService = getInvoiceService(workspaceId);
    const currentUser = authService.getCurrentUser();
    const userRestrictions = getUserRestrictions();

    let countryPresets = [];
    let allContacts = [];
    let allInvoices = [];

    // 3-Tier Chain Selection State (1 Card -> Country -> Region -> Sub-Region)
    let selectedCountryId = null;
    let selectedRegionId = null;

    // Analytics Inspector State
    let analyticsCountryScope = '__AUTO__'; // '__ALL__' or country name
    let leaderTier = 'REGION'; // 'REGION' | 'SUBREGION'
    let searchQuery = '';

    const fmtCurr = (v) => formatCurrency(Number(v) || 0, getAppCurrencySymbol());

    const buildAnalyticsEngine = () => {
        const geoCtx = getWorkspaceGeoContext(workspaceId);
        const isMulti = geoCtx.saleGeography === 'MULTI_COUNTRY';

        // Resolve analytics country scope
        if (analyticsCountryScope === '__AUTO__') {
            analyticsCountryScope = isMulti ? '__ALL__' : geoCtx.country;
        } else if (!isMulti) {
            analyticsCountryScope = geoCtx.country;
        }

        // Lookup maps for contacts
        const contactById = new Map();
        allContacts.forEach(c => {
            if (!c) return;
            [c.id, c.uniqueId].filter(Boolean).forEach(k => contactById.set(String(k), c));
        });

        const resolveContactFromInv = (inv) => {
            const cands = [
                inv.clientId, inv.clientUniqueId, inv.clientDocId,
                inv.customerId, inv.customerUniqueId, inv.customerDocId,
                inv.businessId, inv.businessUniqueId, inv.businessDocId,
                inv.recipientId
            ].filter(Boolean).map(String);
            for (const cid of cands) {
                if (contactById.has(cid)) return contactById.get(cid);
            }
            const nm = (inv.customerName || inv.businessName || '').trim().toLowerCase();
            if (nm) {
                return allContacts.find(c => (c.name || c.businessName || '').trim().toLowerCase() === nm) || null;
            }
            return null;
        };

        // Per-country, per-region, per-subregion invoice & spend rollups
        const countryStats = new Map();
        const regionStats = new Map();
        const subRegionStats = new Map();

        const initStat = (label, meta = {}) => ({
            label,
            ...meta,
            accounts: new Set(),
            invoices: 0,
            revenue: 0,
            customerRev: 0, customerInv: 0,
            clientRev: 0, clientInv: 0,
            businessRev: 0, businessInv: 0,
            buyerSpend: new Map(), // accountKey -> { name, type, invoices, revenue }
            businessSpend: new Map()
        });

        // Pre-seed contacts so accounts without invoices also appear
        allContacts.forEach(c => {
            if (!c || (!c.country && !c.region)) return;
            const cName = c.country || geoCtx.country;
            const cKey = cName.toLowerCase();
            const flag = findCountryMeta(cName).flag || '';
            const accKey = c.uniqueId || c.id || c.name;

            if (!countryStats.has(cKey)) countryStats.set(cKey, initStat(cName, { flag }));
            countryStats.get(cKey).accounts.add(accKey);

            if (c.region) {
                const rKey = `${cKey}|${c.region.toLowerCase()}`;
                if (!regionStats.has(rKey)) regionStats.set(rKey, initStat(c.region, { country: cName, flag }));
                regionStats.get(rKey).accounts.add(accKey);

                if (c.subRegion) {
                    const sKey = `${rKey}|${c.subRegion.toLowerCase()}`;
                    if (!subRegionStats.has(sKey)) subRegionStats.set(sKey, initStat(c.subRegion, { country: cName, region: c.region, flag }));
                    subRegionStats.get(sKey).accounts.add(accKey);
                }
            }
        });

        // Aggregate invoices onto country, region, subregion
        const pushInvoiceToBucket = (bucket, contact, amt, inv) => {
            if (!bucket) return;
            const accKey = contact.uniqueId || contact.id || contact.name;
            bucket.accounts.add(accKey);
            bucket.invoices += 1;
            bucket.revenue += amt;

            const isBusInv = Boolean(inv.isBusinessInvoice) || contact._entityType === 'business';
            const isCli = contact._entityType === 'client' || contact.isClient === true;

            if (isBusInv && contact._entityType === 'business') {
                bucket.businessRev += amt;
                bucket.businessInv += 1;
                const prev = bucket.businessSpend.get(accKey) || { name: contact.name || contact.businessName || 'Business', invoices: 0, revenue: 0 };
                prev.invoices += 1;
                prev.revenue += amt;
                bucket.businessSpend.set(accKey, prev);
            } else if (isCli) {
                bucket.clientRev += amt;
                bucket.clientInv += 1;
                const prev = bucket.buyerSpend.get(accKey) || { name: contact.name || 'Client', type: 'Client', invoices: 0, revenue: 0 };
                prev.invoices += 1;
                prev.revenue += amt;
                bucket.buyerSpend.set(accKey, prev);
            } else {
                bucket.customerRev += amt;
                bucket.customerInv += 1;
                const prev = bucket.buyerSpend.get(accKey) || { name: contact.name || 'Customer', type: 'Customer', invoices: 0, revenue: 0 };
                prev.invoices += 1;
                prev.revenue += amt;
                bucket.buyerSpend.set(accKey, prev);
            }
        };

        allInvoices.forEach(inv => {
            const contact = resolveContactFromInv(inv);
            if (!contact || (!contact.country && !contact.region)) return;
            const cName = contact.country || geoCtx.country;
            const cKey = cName.toLowerCase();
            const flag = findCountryMeta(cName).flag || '';
            const amt = Number(inv.totalPrice || inv.grandTotal || inv.total || 0);

            if (!countryStats.has(cKey)) countryStats.set(cKey, initStat(cName, { flag }));
            pushInvoiceToBucket(countryStats.get(cKey), contact, amt, inv);

            if (contact.region) {
                const rKey = `${cKey}|${contact.region.toLowerCase()}`;
                if (!regionStats.has(rKey)) regionStats.set(rKey, initStat(contact.region, { country: cName, flag }));
                pushInvoiceToBucket(regionStats.get(rKey), contact, amt, inv);

                if (contact.subRegion) {
                    const sKey = `${rKey}|${contact.subRegion.toLowerCase()}`;
                    if (!subRegionStats.has(sKey)) subRegionStats.set(sKey, initStat(contact.subRegion, { country: cName, region: contact.region, flag }));
                    pushInvoiceToBucket(subRegionStats.get(sKey), contact, amt, inv);
                }
            }
        });

        return { geoCtx, isMulti, countryStats, regionStats, subRegionStats };
    };

    const renderGeometrySvg = (nodes = [], accentColor = '#0f172a') => {
        if (!nodes || nodes.length === 0) {
            return `<div style="padding:2rem; text-align:center; color:#64748b; font-size:0.84rem; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:10px;">No territory geometry data yet.</div>`;
        }
        const slice = nodes.slice(0, 8);
        const maxVal = Math.max(...slice.map(n => n.revenue), 1);
        const totalRev = nodes.reduce((s, n) => s + n.revenue, 0);

        // Radar Polygon SVG
        const size = 230;
        const cx = size / 2;
        const cy = size / 2;
        const maxR = 76;
        const count = Math.max(slice.length, 3);
        const step = (Math.PI * 2) / count;
        const radarPts = slice.map((n, idx) => {
            const norm = n.revenue > 0 ? Math.max(0.16, n.revenue / maxVal) : 0.16;
            const ang = idx * step - Math.PI / 2;
            return {
                x: cx + Math.cos(ang) * maxR * norm,
                y: cy + Math.sin(ang) * maxR * norm,
                lx: cx + Math.cos(ang) * (maxR + 20),
                ly: cy + Math.sin(ang) * (maxR + 20),
                n
            };
        });
        const polyStr = radarPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

        return `
            <div style="display:grid; grid-template-columns: minmax(220px, 260px) 1fr; gap:1rem; align-items:stretch;">
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:0.75rem; display:flex; flex-direction:column; align-items:center; justify-content:center;">
                    <div style="font-size:10.5px; font-weight:800; text-transform:uppercase; letter-spacing:0.05em; color:#64748b; margin-bottom:0.25rem;">Polar Territory Geometry</div>
                    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="overflow:visible;">
                        ${[0.25, 0.5, 0.75, 1].map(r => `
                            <circle cx="${cx}" cy="${cy}" r="${(maxR * r).toFixed(1)}" fill="none" stroke="#e2e8f0" stroke-dasharray="3,3" stroke-width="1"/>
                        `).join('')}
                        ${Array.from({ length: count }).map((_, i) => {
                            const ang = i * step - Math.PI / 2;
                            return `<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(ang) * maxR).toFixed(1)}" y2="${(cy + Math.sin(ang) * maxR).toFixed(1)}" stroke="#e2e8f0" stroke-width="1"/>`;
                        }).join('')}
                        ${radarPts.length >= 3 ? `
                            <polygon points="${polyStr}" fill="${accentColor}" fill-opacity="0.14" stroke="${accentColor}" stroke-width="2.2" stroke-linejoin="round"/>
                        ` : ''}
                        ${radarPts.map(p => `
                            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#ffffff" stroke="${accentColor}" stroke-width="2.2"><title>${escapeHtml(p.n.label)}: ${fmtCurr(p.n.revenue)}</title></circle>
                            <text x="${p.lx.toFixed(1)}" y="${p.ly.toFixed(1)}" font-size="9.5" font-weight="700" fill="#475569" text-anchor="middle" dominant-baseline="middle">${escapeHtml(p.n.label.slice(0, 10))}</text>
                        `).join('')}
                    </svg>
                </div>

                <!-- Proportional Geometric Blocks -->
                <div style="display:flex; flex-wrap:wrap; gap:0.65rem; align-content:flex-start;">
                    ${slice.map((n, idx) => {
                        const pct = totalRev > 0 ? ((n.revenue / totalRev) * 100) : 0;
                        const flexBasis = Math.max(135, Math.min(280, Math.round(pct * 3.8)));
                        return `
                            <div style="flex:${Math.max(12, Math.round(pct))} 1 ${flexBasis}px; background:#ffffff; border:1px solid #cbd5e1; border-left:3.5px solid ${idx === 0 ? '#0f172a' : '#64748b'}; border-radius:10px; padding:0.75rem 0.9rem; display:flex; flex-direction:column; justify-content:space-between;">
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                                    <span style="font-size:10.5px; font-weight:800; color:#64748b;">#${idx + 1} ${escapeHtml(n.flag || '')}</span>
                                    <span style="font-size:10.5px; font-weight:800; color:#09090b; background:#f1f5f9; border:1px solid #e2e8f0; padding:1px 6px; border-radius:5px;">${pct.toFixed(1)}%</span>
                                </div>
                                <div style="font-size:0.9rem; font-weight:800; color:#09090b; margin-top:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(n.label)}</div>
                                ${n.country ? `<div style="font-size:0.71rem; color:#64748b;">${n.region ? escapeHtml(n.region) + ' • ' : ''}${escapeHtml(n.country)}</div>` : ''}
                                <div style="display:flex; justify-content:space-between; align-items:baseline; margin-top:6px;">
                                    <strong style="font-size:0.95rem; color:#09090b;">${fmtCurr(n.revenue)}</strong>
                                    <span style="font-size:0.72rem; color:#64748b; font-weight:600;">${n.invoices} inv &bull; ${n.accounts.size} acct</span>
                                </div>
                                <div style="height:5px; width:100%; background:#f1f5f9; border-radius:999px; margin-top:6px; overflow:hidden;">
                                    <div style="height:100%; width:${maxVal > 0 ? Math.max(5, (n.revenue / maxVal) * 100).toFixed(1) : 5}%; background:repeating-linear-gradient(45deg, #0f172a, #0f172a 5px, #475569 5px, #475569 10px);"></div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    };

    const renderView = () => {
        const { geoCtx, isMulti, countryStats, regionStats, subRegionStats } = buildAnalyticsEngine();

        // Ensure valid selectedCountryId & selectedRegionId in Chain Builder
        if (!isMulti) {
            const nativePreset = countryPresets.find(p => p.isNative || p.country.toLowerCase() === geoCtx.country.toLowerCase());
            selectedCountryId = nativePreset ? nativePreset.id : (countryPresets[0]?.id || null);
        } else {
            if (!selectedCountryId || !countryPresets.some(p => p.id === selectedCountryId)) {
                selectedCountryId = countryPresets[0]?.id || null;
            }
        }
        const activeCountryPreset = countryPresets.find(p => p.id === selectedCountryId) || null;
        const activeCountryRegions = activeCountryPreset?.regions || [];
        if (!selectedRegionId || !activeCountryRegions.some(r => r.regionId === selectedRegionId)) {
            selectedRegionId = activeCountryRegions[0]?.regionId || null;
        }
        const activeRegionObj = activeCountryRegions.find(r => r.regionId === selectedRegionId) || null;

        // Visible Country Presets list (Single Country strictly shows native country; Multi Country shows all added)
        const visiblePresets = (isMulti
            ? countryPresets
            : countryPresets.filter(p => p.isNative || p.country.toLowerCase() === geoCtx.country.toLowerCase())
        ).filter(p => {
            if (!searchQuery) return true;
            const q = searchQuery.toLowerCase();
            if ((p.country || '').toLowerCase().includes(q) || (p.uniqueId || '').toLowerCase().includes(q)) return true;
            return (p.regions || []).some(r =>
                r.name.toLowerCase().includes(q) ||
                (r.subRegions || []).some(sr => sr.name.toLowerCase().includes(q))
            );
        });

        // Analytics Scope filtering
        const scopeIsAll = isMulti && analyticsCountryScope === '__ALL__';
        const scopeCountryLower = scopeIsAll ? '' : String(analyticsCountryScope).toLowerCase();
        const scopeCountries = Array.from(countryStats.values()).filter(c => scopeIsAll || c.label.toLowerCase() === scopeCountryLower);
        const scopeRegions = Array.from(regionStats.values())
            .filter(r => scopeIsAll || r.country.toLowerCase() === scopeCountryLower)
            .sort((a, b) => b.revenue - a.revenue || b.accounts.size - a.accounts.size);
        const scopeSubRegions = Array.from(subRegionStats.values())
            .filter(sr => scopeIsAll || sr.country.toLowerCase() === scopeCountryLower)
            .sort((a, b) => b.revenue - a.revenue || b.accounts.size - a.accounts.size);

        const chStats = scopeCountries.reduce((acc, c) => {
            acc.custRev += c.customerRev; acc.custInv += c.customerInv;
            acc.cliRev += c.clientRev; acc.cliInv += c.clientInv;
            acc.busRev += c.businessRev; acc.busInv += c.businessInv;
            acc.totRev += c.revenue; acc.totInv += c.invoices;
            acc.accounts += c.accounts.size;
            return acc;
        }, { custRev: 0, custInv: 0, cliRev: 0, cliInv: 0, busRev: 0, busInv: 0, totRev: 0, totInv: 0, accounts: 0 });

        const geoChartNodes = scopeIsAll
            ? Array.from(countryStats.values()).sort((a, b) => b.revenue - a.revenue)
            : (leaderTier === 'SUBREGION' && scopeSubRegions.length > 0 ? scopeSubRegions : scopeRegions);

        const activeLeaderList = leaderTier === 'SUBREGION' ? scopeSubRegions : scopeRegions;
        const availableToAddCountries = COUNTRIES_LIST.filter(c =>
            !countryPresets.some(p => p.country.toLowerCase() === c.name.toLowerCase())
        );

        const totalRegionsCount = visiblePresets.reduce((s, p) => s + (p.regions || []).length, 0);
        const totalSubRegionsCount = visiblePresets.reduce((s, p) => s + (p.regions || []).reduce((ss, r) => ss + (r.subRegions || []).length, 0), 0);

        container.innerHTML = `
            <div style="max-width:1400px; margin:0 auto; width:100%; display:flex; flex-direction:column; gap:1.35rem;">

                <!-- MODULE HEADER -->
                <div class="module-header" style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:1rem;">
                    <div>
                        <div style="display:flex; align-items:center; gap:0.65rem; flex-wrap:wrap; margin-bottom:0.35rem;">
                            <h2 style="margin:0; font-size:1.75rem; font-weight:800; color:#09090b; letter-spacing:-0.02em;">Country &amp; Region</h2>
                            <span style="display:inline-flex; align-items:center; gap:5px; font-size:0.75rem; font-weight:700; padding:3px 10px; border-radius:999px; background:#ffffff; border:1px solid #cbd5e1; color:#09090b;">
                                ${isMulti
                                    ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:middle; flex-shrink:0;"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg> Multi Country Mode (Custom Countries + Regions + Sub-Regions)'
                                    : `${escapeHtml(geoCtx.flag)} Single Country Mode (Native: ${escapeHtml(geoCtx.country)})`}
                            </span>
                        </div>
                        <div style="font-size:0.86rem; color:#64748b;">
                            ${visiblePresets.length} ${visiblePresets.length === 1 ? 'Country' : 'Countries'} &bull; ${totalRegionsCount} Regions &bull; ${totalSubRegionsCount} Sub-Regions &bull; Chained 1-Card Hierarchy Builder
                        </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap;">
                        <button type="button" id="btn-switch-sale-geo" class="btn btn-secondary" style="display:inline-flex; align-items:center; gap:6px; background:#ffffff; border:1px solid #cbd5e1; color:#09090b; font-size:0.82rem; font-weight:700; cursor:pointer;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                            Switch Single / Multi Country
                        </button>
                    </div>
                </div>

                <!-- 1. ONE-CARD MULTI-OPERATION CHAIN BUILDER: COUNTRY -> REGIONS -> SUB-REGIONS -->
                <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:16px; padding:1.25rem 1.4rem;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.65rem; border-bottom:1px solid #e2e8f0; padding-bottom:0.85rem; margin-bottom:1rem;">
                        <div>
                            <div style="font-size:0.72rem; font-weight:800; text-transform:uppercase; letter-spacing:0.05em; color:#64748b;">Chained Territory Preset Studio &bull; 1 Card Multiple Operations</div>
                            <h3 style="margin:0.15rem 0 0 0; font-size:1.1rem; font-weight:800; color:#09090b;">
                                ${isMulti ? '1. Country &gt; 2. Regions &gt; 3. Sub-Regions' : `1. ${escapeHtml(geoCtx.flag)} ${escapeHtml(geoCtx.country)} (Native) &gt; 2. Regions &gt; 3. Sub-Regions`}
                            </h3>
                        </div>
                        <span style="font-size:0.74rem; color:#475569; background:#f8fafc; border:1px solid #e2e8f0; padding:4px 10px; border-radius:8px; font-weight:600;">
                            Tip: Add comma-separated sub-regions (e.g. <code>North, Central, South</code>) to add multiple at once
                        </span>
                    </div>

                    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap:1rem; align-items:stretch;">
                        <!-- COLUMN 1: COUNTRY (ON for Multi Country, Locked/Native for Single Country) -->
                        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:0.95rem; display:flex; flex-direction:column; gap:0.7rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center;">
                                <span style="font-size:0.76rem; font-weight:800; text-transform:uppercase; color:#09090b;">1. Country ${!isMulti ? '(Native Locked)' : ''}</span>
                                <span style="font-size:0.71rem; font-weight:700; color:#64748b;">${visiblePresets.length} Active</span>
                            </div>

                            ${isMulti && !userRestrictions.disableAdd ? `
                            <div style="display:flex; gap:0.4rem;">
                                <select id="chain-add-country-select" class="form-control" style="flex:1; font-size:0.8rem; padding:0.42rem 0.6rem; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; font-weight:600;">
                                    <option value="">+ Select country to add...</option>
                                    ${availableToAddCountries.map(c => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.flag)} ${escapeHtml(c.name)}</option>`).join('')}
                                </select>
                                <button type="button" id="btn-chain-add-country" class="btn btn-sm btn-primary" style="background:#ffffff; border:1px solid #cbd5e1; color:#09090b; font-weight:700; white-space:nowrap;">Add</button>
                            </div>
                            ` : `
                            <div style="font-size:0.74rem; color:#475569; background:#ffffff; border:1px solid #e2e8f0; border-radius:8px; padding:0.45rem 0.65rem;">
                                <strong>Single Country Mode:</strong> Country creation is disabled. Only add Regions &amp; Sub-Regions below.
                            </div>
                            `}

                            <div style="display:flex; flex-direction:column; gap:0.45rem; max-height:240px; overflow-y:auto;">
                                ${visiblePresets.map(cp => {
                                    const meta = findCountryMeta(cp.country);
                                    const active = cp.id === selectedCountryId;
                                    const cInvCount = (countryStats.get(cp.country.toLowerCase())?.invoices) || 0;
                                    return `
                                        <div class="chain-country-item cr-hover-card" data-cid="${cp.id}" style="display:flex; align-items:center; justify-content:space-between; gap:0.4rem; padding:0.5rem 0.65rem; border-radius:8px; cursor:pointer; background:#ffffff; border:1.5px solid ${active ? '#09090b' : '#e2e8f0'};">
                                            <div style="display:flex; align-items:center; gap:6px; min-width:0;">
                                                <span style="font-size:1.1rem;">${escapeHtml(meta.flag || '')}</span>
                                                <div style="min-width:0;">
                                                    <div style="font-size:0.83rem; font-weight:800; color:#09090b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                                        ${escapeHtml(cp.country)}
                                                        ${cp.isNative ? `<span style="font-size:0.65rem; background:#f1f5f9; border:1px solid #cbd5e1; color:#09090b; padding:1px 5px; border-radius:4px; margin-left:4px;">NATIVE</span>` : ''}
                                                    </div>
                                                    <div style="font-size:0.7rem; color:#64748b;">${(cp.regions || []).length} regions &bull; ${cInvCount} inv</div>
                                                </div>
                                            </div>
                                            ${(!cp.isNative && isMulti && !userRestrictions.disableDelete) ? `
                                                <span class="cr-hover-actions" style="display:inline-flex; align-items:center;"><button type="button" class="btn-del-country" data-cid="${cp.id}" title="${cInvCount > 0 ? 'Blocked: Invoices exist' : 'Delete Country'}" style="border:1px solid #e2e8f0; background:#ffffff; color:${cInvCount > 0 ? '#94a3b8' : '#dc2626'}; border-radius:6px; padding:4px 6px; display:inline-flex; align-items:center; cursor:pointer;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:middle; flex-shrink:0;"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button></span>
                                            ` : `<span style="font-size:0.68rem; color:#64748b; font-weight:700;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:middle; flex-shrink:0;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></span>`}
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </div>

                        <!-- COLUMN 2: REGIONS INSIDE SELECTED COUNTRY -->
                        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:0.95rem; display:flex; flex-direction:column; gap:0.7rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center;">
                                <span style="font-size:0.76rem; font-weight:800; text-transform:uppercase; color:#09090b;">2. Regions ${activeCountryPreset ? `in ${escapeHtml(activeCountryPreset.country)}` : ''}</span>
                                <span style="font-size:0.71rem; font-weight:700; color:#64748b;">${activeCountryRegions.length} Regions</span>
                            </div>

                            ${!userRestrictions.disableAdd && activeCountryPreset ? `
                            <div>
                                <div style="display:flex; gap:0.4rem;">
                                    <input type="text" id="chain-add-region-input" placeholder="+ New region (e.g. Dhaka, Texas)..." class="form-control" style="flex:1; font-size:0.8rem; padding:0.42rem 0.65rem; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; transition: border-color 0.15s ease, box-shadow 0.15s ease;">
                                    <button type="button" id="btn-chain-add-region" class="btn btn-sm btn-primary" style="background:#ffffff; border:1px solid #cbd5e1; color:#09090b; font-weight:700; white-space:nowrap;">+ Region</button>
                                </div>
                                <div id="chain-region-feedback" style="display:none; margin-top:5px; font-size:0.73rem; line-height:1.35; padding:5px 8px; border-radius:6px; background:#fef2f2; border:1px solid #fecaca; color:#b91c1c;"></div>
                            </div>
                            ` : ''}

                            <div style="display:flex; flex-direction:column; gap:0.45rem; max-height:240px; overflow-y:auto;">
                                ${activeCountryRegions.length === 0 ? `
                                    <div style="padding:1.5rem; text-align:center; color:#64748b; font-size:0.8rem; background:#ffffff; border:1px dashed #cbd5e1; border-radius:8px;">
                                        No regions yet in ${escapeHtml(activeCountryPreset?.country || '')}. Add your first Region above.
                                    </div>
                                ` : activeCountryRegions.map(reg => {
                                    const active = reg.regionId === selectedRegionId;
                                    const rKey = `${(activeCountryPreset?.country || '').toLowerCase()}|${reg.name.toLowerCase()}`;
                                    const rInvCount = regionStats.get(rKey)?.invoices || 0;
                                    return `
                                        <div class="chain-region-item cr-hover-card" data-rid="${reg.regionId}" style="display:flex; align-items:center; justify-content:space-between; gap:0.4rem; padding:0.5rem 0.65rem; border-radius:8px; cursor:pointer; background:#ffffff; border:1.5px solid ${active ? '#09090b' : '#e2e8f0'};">
                                            <div style="min-width:0;">
                                                <div style="font-size:0.83rem; font-weight:800; color:#09090b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(reg.name)}</div>
                                                <div style="font-size:0.7rem; color:#64748b;">${(reg.subRegions || []).length} sub-regions &bull; ${rInvCount} inv</div>
                                            </div>
                                            <div class="cr-hover-actions" style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
                                                ${!userRestrictions.disableUpdate ? `<button type="button" class="btn-edit-region" data-rid="${reg.regionId}" data-name="${escapeHtml(reg.name)}" title="Rename Region" style="border:1px solid #e2e8f0; background:#ffffff; color:#09090b; border-radius:6px; padding:4px 6px; display:inline-flex; align-items:center; cursor:pointer;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:middle; flex-shrink:0;"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>` : ''}
                                                ${!userRestrictions.disableDelete ? `<button type="button" class="btn-del-region" data-rid="${reg.regionId}" title="${rInvCount > 0 ? 'Blocked: Invoices exist' : 'Delete Region'}" style="border:1px solid #e2e8f0; background:#ffffff; color:${rInvCount > 0 ? '#94a3b8' : '#dc2626'}; border-radius:6px; padding:4px 6px; display:inline-flex; align-items:center; cursor:pointer;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:middle; flex-shrink:0;"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>` : ''}
                                            </div>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </div>

                        <!-- COLUMN 3: MULTIPLE SUB-REGIONS INSIDE SELECTED REGION -->
                        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:0.95rem; display:flex; flex-direction:column; gap:0.7rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center;">
                                <span style="font-size:0.76rem; font-weight:800; text-transform:uppercase; color:#09090b;">3. Sub-Regions ${activeRegionObj ? `in ${escapeHtml(activeRegionObj.name)}` : ''}</span>
                                <span style="font-size:0.71rem; font-weight:700; color:#64748b;">${activeRegionObj ? (activeRegionObj.subRegions || []).length : 0} Sub-Regions</span>
                            </div>

                            ${!userRestrictions.disableAdd && activeRegionObj ? `
                            <div>
                                <div style="display:flex; gap:0.4rem;">
                                    <input type="text" id="chain-add-subregion-input" placeholder="+ Add sub-region(s), comma-separated..." class="form-control" style="flex:1; font-size:0.8rem; padding:0.42rem 0.65rem; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b; transition: border-color 0.15s ease, box-shadow 0.15s ease;">
                                    <button type="button" id="btn-chain-add-subregion" class="btn btn-sm btn-primary" style="background:#ffffff; border:1px solid #cbd5e1; color:#09090b; font-weight:700; white-space:nowrap;">+ Sub</button>
                                </div>
                                <div id="chain-subregion-feedback" style="display:none; margin-top:5px; font-size:0.73rem; line-height:1.35; padding:5px 8px; border-radius:6px; background:#fef2f2; border:1px solid #fecaca; color:#b91c1c;"></div>
                            </div>
                            ` : ''}

                            <div style="display:flex; flex-direction:column; gap:0.45rem; max-height:240px; overflow-y:auto;">
                                ${!activeRegionObj ? `
                                    <div style="padding:1.5rem; text-align:center; color:#64748b; font-size:0.8rem; background:#ffffff; border:1px dashed #cbd5e1; border-radius:8px;">
                                        Select or add a Region in column 2 to attach Sub-Regions.
                                    </div>
                                ` : ((activeRegionObj.subRegions || []).length === 0 ? `
                                    <div style="padding:1.5rem; text-align:center; color:#64748b; font-size:0.8rem; background:#ffffff; border:1px dashed #cbd5e1; border-radius:8px;">
                                        No sub-regions inside <strong>${escapeHtml(activeRegionObj.name)}</strong> yet. Add multiple above!
                                    </div>
                                ` : activeRegionObj.subRegions.map(sr => {
                                    const sKey = `${(activeCountryPreset?.country || '').toLowerCase()}|${activeRegionObj.name.toLowerCase()}|${sr.name.toLowerCase()}`;
                                    const srSt = subRegionStats.get(sKey);
                                    const sInv = srSt?.invoices || 0;
                                    const sAcc = srSt?.accounts?.size || 0;
                                    return `
                                        <div class="cr-hover-card" style="display:flex; align-items:center; justify-content:space-between; gap:0.4rem; padding:0.45rem 0.65rem; border-radius:8px; background:#ffffff; border:1px solid #e2e8f0;">
                                            <div style="min-width:0;">
                                                <div style="font-size:0.82rem; font-weight:700; color:#09090b;">${escapeHtml(sr.name)}</div>
                                                <div style="font-size:0.69rem; color:#64748b;">${sAcc} accounts &bull; ${sInv} invoices</div>
                                            </div>
                                            <div class="cr-hover-actions" style="display:flex; align-items:center; gap:4px;">
                                                ${!userRestrictions.disableUpdate ? `<button type="button" class="btn-edit-subregion" data-srid="${sr.subRegionId}" data-name="${escapeHtml(sr.name)}" title="Rename Sub-Region" style="border:1px solid #e2e8f0; background:#ffffff; color:#09090b; border-radius:6px; padding:4px 6px; display:inline-flex; align-items:center; cursor:pointer;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:middle; flex-shrink:0;"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg></button>` : ''}
                                                ${!userRestrictions.disableDelete ? `<button type="button" class="btn-del-subregion" data-srid="${sr.subRegionId}" title="${sInv > 0 ? 'Blocked: Invoices exist' : 'Delete Sub-Region'}" style="border:1px solid #e2e8f0; background:#ffffff; color:${sInv > 0 ? '#94a3b8' : '#dc2626'}; border-radius:6px; padding:4px 6px; display:inline-flex; align-items:center; cursor:pointer;"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:middle; flex-shrink:0;"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>` : ''}
                                            </div>
                                        </div>
                                    `;
                                }).join(''))}
                            </div>
                        </div>
                    </div>
                </div>

                <!-- 2. CUSTOM COUNTRY GEOMETRICAL & CHANNEL ANALYTICS VIEW -->
                <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:16px; padding:1.25rem 1.4rem; display:flex; flex-direction:column; gap:1.1rem;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; border-bottom:1px solid #e2e8f0; padding-bottom:0.85rem;">
                        <div>
                            <div style="font-size:0.72rem; font-weight:800; text-transform:uppercase; color:#64748b;">Geometrical Territory Intelligence</div>
                            <h3 style="margin:0.15rem 0 0 0; font-size:1.15rem; font-weight:800; color:#09090b;">
                                ${scopeIsAll ? 'All Countries — Custom Country &amp; Regional View' : `${escapeHtml(findCountryMeta(analyticsCountryScope).flag)} ${escapeHtml(analyticsCountryScope)} — Territory Analytics`}
                            </h3>
                        </div>

                        <div style="display:flex; align-items:center; gap:0.6rem; flex-wrap:wrap;">
                            ${isMulti ? `
                            <select id="cr-analytics-country-scope" class="form-control" style="font-size:0.8rem; font-weight:700; padding:0.38rem 0.75rem; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#09090b;">
                                <option value="__ALL__" ${scopeIsAll ? 'selected' : ''}>All Countries Overview</option>
                                ${visiblePresets.map(cp => `
                                    <option value="${escapeHtml(cp.country)}" ${analyticsCountryScope === cp.country ? 'selected' : ''}>${escapeHtml(findCountryMeta(cp.country).flag)} ${escapeHtml(cp.country)}</option>
                                `).join('')}
                            </select>
                            ` : ''}
                            <div style="display:inline-flex; background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:2px; gap:2px;">
                                <button type="button" class="btn-leader-tier" data-tier="REGION" style="padding:4px 10px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer; border:${leaderTier === 'REGION' ? '1px solid #cbd5e1' : 'none'}; background:${leaderTier === 'REGION' ? '#ffffff' : 'transparent'}; color:${leaderTier === 'REGION' ? '#09090b' : '#64748b'};">By Region</button>
                                <button type="button" class="btn-leader-tier" data-tier="SUBREGION" style="padding:4px 10px; border-radius:6px; font-size:11px; font-weight:700; cursor:pointer; border:${leaderTier === 'SUBREGION' ? '1px solid #cbd5e1' : 'none'}; background:${leaderTier === 'SUBREGION' ? '#ffffff' : 'transparent'}; color:${leaderTier === 'SUBREGION' ? '#09090b' : '#64748b'};">By Sub-Region</button>
                            </div>
                        </div>
                    </div>

                    <!-- Client vs Customer vs Business Channel Split -->
                    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap:0.85rem;">
                        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:0.85rem 1rem;">
                            <div style="font-size:0.7rem; font-weight:800; text-transform:uppercase; color:#64748b;">Client (B2B) Sales</div>
                            <div style="font-size:1.35rem; font-weight:800; color:#09090b; margin-top:2px;">${fmtCurr(chStats.cliRev)}</div>
                            <div style="font-size:0.74rem; color:#475569; margin-top:2px;">${chStats.cliInv} Invoices &bull; ${chStats.totRev > 0 ? ((chStats.cliRev / chStats.totRev) * 100).toFixed(1) : 0}% share</div>
                        </div>
                        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:0.85rem 1rem;">
                            <div style="font-size:0.7rem; font-weight:800; text-transform:uppercase; color:#64748b;">Customer (Retail) Sales</div>
                            <div style="font-size:1.35rem; font-weight:800; color:#09090b; margin-top:2px;">${fmtCurr(chStats.custRev)}</div>
                            <div style="font-size:0.74rem; color:#475569; margin-top:2px;">${chStats.custInv} Invoices &bull; ${chStats.totRev > 0 ? ((chStats.custRev / chStats.totRev) * 100).toFixed(1) : 0}% share</div>
                        </div>
                        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:0.85rem 1rem;">
                            <div style="font-size:0.7rem; font-weight:800; text-transform:uppercase; color:#64748b;">Business Partner Volume</div>
                            <div style="font-size:1.35rem; font-weight:800; color:#09090b; margin-top:2px;">${fmtCurr(chStats.busRev)}</div>
                            <div style="font-size:0.74rem; color:#475569; margin-top:2px;">${chStats.busInv} Invoices &bull; ${chStats.totRev > 0 ? ((chStats.busRev / chStats.totRev) * 100).toFixed(1) : 0}% share</div>
                        </div>
                        <div style="background:#ffffff; border:1.5px solid #cbd5e1; border-radius:10px; padding:0.85rem 1rem;">
                            <div style="font-size:0.7rem; font-weight:800; text-transform:uppercase; color:#64748b;">Total Geo Attributed</div>
                            <div style="font-size:1.35rem; font-weight:800; color:#09090b; margin-top:2px;">${fmtCurr(chStats.totRev)}</div>
                            <div style="font-size:0.74rem; color:#059669; font-weight:700; margin-top:2px;">${chStats.totInv} Invoices &bull; ${chStats.accounts} Accounts</div>
                        </div>
                    </div>

                    <!-- Geometrical Map + Polar Radar -->
                    ${renderGeometrySvg(geoChartNodes, '#0f172a')}

                    <!-- Highest Buyer & Highest Business by Region / Sub-Region Table -->
                    <div style="border:1px solid #e2e8f0; border-radius:12px; overflow:hidden;">
                        <div style="background:#f8fafc; padding:0.75rem 1rem; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center;">
                            <strong style="font-size:0.86rem; color:#09090b;">Highest Buyers &amp; Highest Businesses by ${leaderTier === 'SUBREGION' ? 'Sub-Region' : 'Region'}</strong>
                            <span style="font-size:0.74rem; color:#64748b;">Showing ${activeLeaderList.length} territories</span>
                        </div>
                        <div style="overflow-x:auto;">
                            <table style="width:100%; border-collapse:collapse; text-align:left;">
                                <thead>
                                    <tr style="border-bottom:1px solid #e2e8f0; font-size:0.74rem; text-transform:uppercase; color:#64748b; background:#ffffff;">
                                        <th style="padding:0.75rem 1rem;">${leaderTier === 'SUBREGION' ? 'Sub-Region (Region)' : 'Region'}</th>
                                        <th style="padding:0.75rem 1rem;">Highest Buyer (Client/Customer)</th>
                                        <th style="padding:0.75rem 1rem;">Highest Business</th>
                                        <th style="padding:0.75rem 1rem;">Client / Cust / Bus Split</th>
                                        <th style="padding:0.75rem 1rem; text-align:right;">Total Sales (Inv)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${activeLeaderList.length === 0 ? `
                                        <tr><td colspan="5" style="padding:1.75rem; text-align:center; color:#64748b; font-size:0.84rem;">No sales recorded for territories in this scope yet.</td></tr>
                                    ` : activeLeaderList.map(row => {
                                        const topBuyer = Array.from(row.buyerSpend.values()).sort((a, b) => b.revenue - a.revenue)[0] || null;
                                        const topBus = Array.from(row.businessSpend.values()).sort((a, b) => b.revenue - a.revenue)[0] || null;
                                        return `
                                            <tr style="border-bottom:1px solid #f1f5f9; font-size:0.83rem;">
                                                <td style="padding:0.75rem 1rem;">
                                                    <div style="font-weight:800; color:#09090b;">${escapeHtml(row.flag || '')} ${escapeHtml(row.label)}</div>
                                                    <div style="font-size:0.72rem; color:#64748b;">${row.region ? escapeHtml(row.region) + ' • ' : ''}${escapeHtml(row.country)}</div>
                                                </td>
                                                <td style="padding:0.75rem 1rem;">
                                                    ${topBuyer ? `
                                                        <div style="font-weight:700; color:#09090b;">${escapeHtml(topBuyer.name)}</div>
                                                        <div style="font-size:0.72rem; color:#059669; font-weight:700;">${fmtCurr(topBuyer.revenue)} &bull; ${topBuyer.invoices} inv (${topBuyer.type})</div>
                                                    ` : '<span style="color:#94a3b8;">—</span>'}
                                                </td>
                                                <td style="padding:0.75rem 1rem;">
                                                    ${topBus ? `
                                                        <div style="font-weight:700; color:#09090b;">${escapeHtml(topBus.name)}</div>
                                                        <div style="font-size:0.72rem; color:#2563eb; font-weight:700;">${fmtCurr(topBus.revenue)} &bull; ${topBus.invoices} inv</div>
                                                    ` : '<span style="color:#94a3b8;">—</span>'}
                                                </td>
                                                <td style="padding:0.75rem 1rem; font-size:0.74rem; color:#475569;">
                                                    Cli: <strong>${fmtCurr(row.clientRev)}</strong> &bull; Cust: <strong>${fmtCurr(row.customerRev)}</strong> &bull; Bus: <strong>${fmtCurr(row.businessRev)}</strong>
                                                </td>
                                                <td style="padding:0.75rem 1rem; text-align:right;">
                                                    <div style="font-weight:800; color:#09090b;">${fmtCurr(row.revenue)}</div>
                                                    <div style="font-size:0.72rem; color:#64748b;">${row.invoices} invoices</div>
                                                </td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <!-- 3. PRESET COUNTRY DIRECTORY CARDS -->
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem;">
                    <h3 style="margin:0; font-size:1.1rem; font-weight:800; color:#09090b;">Configured Country Presets</h3>
                    <div class="search-input-wrap" style="min-width:250px;">
                        <span class="search-icon"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></span>
                        <input type="text" id="cr-search-input" value="${escapeHtml(searchQuery)}" placeholder="Search countries, regions, sub-regions..." style="border:1px solid #cbd5e1; border-radius:8px; background:#ffffff; color:#09090b;">
                    </div>
                </div>

                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr)); gap:1rem;">
                    ${visiblePresets.map(cp => {
                        const cMeta = findCountryMeta(cp.country);
                        const cSt = countryStats.get(cp.country.toLowerCase());
                        const regCount = (cp.regions || []).length;
                        const subCount = (cp.regions || []).reduce((s, r) => s + (r.subRegions || []).length, 0);
                        return `
                            <div class="cr-hover-card" style="background:#ffffff; border:1px solid ${cp.id === selectedCountryId ? '#09090b' : '#e2e8f0'}; border-radius:14px; padding:1.15rem; display:flex; flex-direction:column; gap:0.75rem;">
                                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem;">
                                    <div style="display:flex; align-items:center; gap:8px;">
                                        <span style="font-size:1.45rem;">${escapeHtml(cMeta.flag || '')}</span>
                                        <div>
                                            <div style="font-size:1rem; font-weight:800; color:#09090b;">
                                                ${escapeHtml(cp.country)}
                                                ${cp.isNative ? `<span style="font-size:0.65rem; background:#f1f5f9; border:1px solid #cbd5e1; padding:1px 6px; border-radius:4px; margin-left:4px;">NATIVE</span>` : ''}
                                            </div>
                                            <div style="font-size:0.73rem; color:#64748b;">${regCount} Regions &bull; ${subCount} Sub-Regions &bull; ${(cSt?.accounts?.size) || 0} Accounts</div>
                                        </div>
                                    </div>
                                    <div style="text-align:right;">
                                        <div style="font-weight:800; font-size:0.95rem; color:#09090b;">${fmtCurr(cSt?.revenue || 0)}</div>
                                        <div style="font-size:0.71rem; color:#64748b;">${cSt?.invoices || 0} invoices</div>
                                    </div>
                                </div>

                                <div style="display:flex; flex-direction:column; gap:0.4rem;">
                                    ${(cp.regions || []).length === 0 ? `<span style="font-size:0.76rem; color:#94a3b8;">No regions added yet.</span>` : (cp.regions || []).map(r => `
                                        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:0.45rem 0.65rem;">
                                            <div style="font-size:0.8rem; font-weight:700; color:#09090b;">${escapeHtml(r.name)}</div>
                                            <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:4px;">
                                                ${(r.subRegions || []).length === 0 ? `<span style="font-size:0.7rem; color:#94a3b8;">No sub-regions</span>` : r.subRegions.map(sr => `
                                                    <span style="background:#ffffff; border:1px solid #cbd5e1; color:#09090b; padding:1px 7px; border-radius:5px; font-size:0.71rem; font-weight:600;">${escapeHtml(sr.name)}</span>
                                                `).join('')}
                                            </div>
                                        </div>
                                    `).join('')}
                                </div>

                                <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid #f1f5f9; padding-top:0.65rem; font-size:0.72rem; color:#64748b;">
                                    <span>ID: <code>${escapeHtml(cp.uniqueId || cp.id)}</code></span>
                                    <div class="cr-hover-actions" style="display:flex; gap:0.4rem;">
                                        <button type="button" class="btn btn-sm btn-secondary btn-focus-country" data-cid="${cp.id}" data-cname="${escapeHtml(cp.country)}" style="font-size:0.74rem; padding:3px 9px; background:#ffffff; border:1px solid #cbd5e1; color:#09090b; font-weight:700;">Edit &amp; Inspect</button>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;

        wireHandlers();
    };

    const wireHandlers = () => {
        // Select Country in Chain
        container.querySelectorAll('.chain-country-item').forEach(el => {
            el.addEventListener('click', (e) => {
                if (e.target.closest('button')) return;
                selectedCountryId = el.getAttribute('data-cid');
                const cp = countryPresets.find(p => p.id === selectedCountryId);
                if (cp && getWorkspaceGeoContext(workspaceId).saleGeography === 'MULTI_COUNTRY') {
                    analyticsCountryScope = cp.country;
                }
                selectedRegionId = null;
                renderView();
            });
        });

        // Select Region in Chain
        container.querySelectorAll('.chain-region-item').forEach(el => {
            el.addEventListener('click', (e) => {
                if (e.target.closest('button')) return;
                selectedRegionId = el.getAttribute('data-rid');
                renderView();
            });
        });

        // Add Country (Multi Country only)
        container.querySelector('#btn-chain-add-country')?.addEventListener('click', async () => {
            const cName = container.querySelector('#chain-add-country-select')?.value;
            if (!cName) {
                showAlert.warning('Select a country from the list first.');
                return;
            }
            try {
                const created = await regionService.addCountryPreset(cName, '', [], currentUser?.uid);
                selectedCountryId = created.id;
                analyticsCountryScope = created.country;
                showAlert.success(`Country "${cName}" added! Now add Regions & Sub-Regions inside it.`);
                await loadAll();
            } catch (err) {
                showAlert.error(err.message);
            }
        });

        const clearFieldFeedback = (inputEl, fbEl) => {
            if (inputEl) {
                inputEl.style.borderColor = '#cbd5e1';
                inputEl.style.background = '#ffffff';
                inputEl.style.boxShadow = 'none';
            }
            if (fbEl) {
                fbEl.style.display = 'none';
                fbEl.innerHTML = '';
            }
        };

        const showFieldFeedback = (inputEl, fbEl, mistakeText, fixText, suggestion = '') => {
            if (inputEl) {
                inputEl.style.borderColor = '#dc2626';
                inputEl.style.background = '#fef2f2';
                inputEl.style.boxShadow = '0 0 0 3px rgba(220, 38, 38, 0.12)';
                inputEl.focus();
            }
            if (fbEl) {
                fbEl.style.display = 'block';
                fbEl.innerHTML = `
                    <div style="font-weight:700; color:#991b1b;">${escapeHtml(mistakeText)}</div>
                    <div style="margin-top:2px; color:#b91c1c; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span>${escapeHtml(fixText)}</span>
                        ${suggestion ? `<button type="button" class="btn-apply-geo-suggestion" data-sug="${escapeHtml(suggestion)}" style="padding:1px 7px; font-size:0.7rem; font-weight:800; border-radius:5px; border:1px solid #dc2626; background:#ffffff; color:#991b1b; cursor:pointer;">Use &ldquo;${escapeHtml(suggestion)}&rdquo;</button>` : ''}
                    </div>
                `;
                fbEl.querySelector('.btn-apply-geo-suggestion')?.addEventListener('click', () => {
                    if (inputEl) {
                        inputEl.value = suggestion;
                        clearFieldFeedback(inputEl, fbEl);
                        inputEl.focus();
                    }
                });
            }
        };

        // Add Region to active Country
        const regInputEl = container.querySelector('#chain-add-region-input');
        const regFbEl = container.querySelector('#chain-region-feedback');
        regInputEl?.addEventListener('input', () => clearFieldFeedback(regInputEl, regFbEl));

        const addRegAction = async () => {
            const val = regInputEl?.value?.trim();
            const cp = countryPresets.find(p => p.id === selectedCountryId);
            if (!cp || !val) {
                showFieldFeedback(
                    regInputEl,
                    regFbEl,
                    'Region name is empty.',
                    'Type a unique region name (e.g. Dhaka, California) and click + Region.'
                );
                showAlert.warning('Enter a unique Region name before adding.');
                return;
            }
            try {
                const updated = await regionService.addRegionToCountry(cp.id, cp.country, val, [], currentUser?.uid);
                const newReg = (updated.regions || []).find(r => r.name.toLowerCase() === val.toLowerCase());
                if (newReg) selectedRegionId = newReg.regionId;
                showAlert.success(`Region "${val}" added under ${cp.country}.`);
                await loadAll();
            } catch (err) {
                if (err.code === 'DUPLICATE_GEO_NAME') {
                    showFieldFeedback(
                        regInputEl,
                        regFbEl,
                        `Error: "${err.inputName}" already exists (matches "${err.existingMatch}", case-insensitive).`,
                        `Fix: Choose a unique name such as "${err.suggestion}".`,
                        err.suggestion
                    );
                    showAlert.warning(`"${err.inputName}" already exists — try "${err.suggestion}" instead.`);
                } else {
                    showFieldFeedback(regInputEl, regFbEl, 'Could not add region.', err.message);
                    showAlert.error(err.message);
                }
            }
        };
        container.querySelector('#btn-chain-add-region')?.addEventListener('click', addRegAction);
        regInputEl?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); addRegAction(); }
        });

        // Add Multiple Sub-Regions inside active Region (comma-separated!)
        const subInputEl = container.querySelector('#chain-add-subregion-input');
        const subFbEl = container.querySelector('#chain-subregion-feedback');
        subInputEl?.addEventListener('input', () => clearFieldFeedback(subInputEl, subFbEl));

        const addSubAction = async () => {
            const raw = subInputEl?.value?.trim() || '';
            const subs = raw.split(',').map(s => s.trim()).filter(Boolean);
            if (!selectedCountryId || !selectedRegionId || subs.length === 0) {
                showFieldFeedback(
                    subInputEl,
                    subFbEl,
                    'Sub-Region name is empty.',
                    'Enter one or more unique sub-regions separated by commas (e.g. North, Central).'
                );
                showAlert.warning('Enter one or more unique sub-region names.');
                return;
            }
            try {
                await regionService.addSubRegionsToRegion(selectedCountryId, selectedRegionId, subs);
                showAlert.success(`Added ${subs.length} sub-region${subs.length > 1 ? 's' : ''}.`);
                await loadAll();
            } catch (err) {
                if (err.code === 'DUPLICATE_GEO_NAME') {
                    showFieldFeedback(
                        subInputEl,
                        subFbEl,
                        `Error: "${err.inputName}" already exists (matches "${err.existingMatch}", case-insensitive).`,
                        `Fix: Choose a unique name such as "${err.suggestion}".`,
                        err.suggestion
                    );
                    showAlert.warning(`"${err.inputName}" already exists — try "${err.suggestion}" instead.`);
                } else {
                    showFieldFeedback(subInputEl, subFbEl, 'Could not add sub-region.', err.message);
                    showAlert.error(err.message);
                }
            }
        };
        container.querySelector('#btn-chain-add-subregion')?.addEventListener('click', addSubAction);
        subInputEl?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); addSubAction(); }
        });

        // Switch Single / Multi Country deep-link to Settings -> Country & Currency -> Sale Geography
        container.querySelector('#btn-switch-sale-geo')?.addEventListener('click', () => {
            try {
                sessionStorage.setItem('pricelister_settings_focus', JSON.stringify({
                    tab: 'tab-currency',
                    targetId: 'set-sale-geography-card'
                }));
            } catch (e) {}
            if (window.navigateToRoute) {
                window.navigateToRoute('/settings');
            } else {
                window.location.hash = '#/settings';
            }
        });

        // Edit Region / Sub-Region using custom alert prompt modal
        container.querySelectorAll('.btn-edit-region').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const rid = btn.getAttribute('data-rid');
                const oldName = btn.getAttribute('data-name') || '';
                const nextName = await showAlert.prompt({
                    title: 'Rename Region',
                    message: 'Update the region name across this country preset:',
                    defaultValue: oldName,
                    inputType: 'text',
                    confirmText: 'Save Region',
                    cancelText: 'Cancel'
                });
                if (nextName === null || String(nextName).trim() === '' || String(nextName).trim() === oldName.trim()) return;
                try {
                    await regionService.updateRegionInCountry(selectedCountryId, rid, String(nextName).trim(), userRestrictions);
                    showAlert.success('Region renamed.');
                    await loadAll();
                } catch (err) { showAlert.error(err.message); }
            });
        });

        container.querySelectorAll('.btn-edit-subregion').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const srid = btn.getAttribute('data-srid');
                const oldName = btn.getAttribute('data-name') || '';
                const nextName = await showAlert.prompt({
                    title: 'Rename Sub-Region',
                    message: 'Update the sub-region name inside this region:',
                    defaultValue: oldName,
                    inputType: 'text',
                    confirmText: 'Save Sub-Region',
                    cancelText: 'Cancel'
                });
                if (nextName === null || String(nextName).trim() === '' || String(nextName).trim() === oldName.trim()) return;
                try {
                    await regionService.updateSubRegionInRegion(selectedCountryId, selectedRegionId, srid, String(nextName).trim(), userRestrictions);
                    showAlert.success('Sub-Region renamed.');
                    await loadAll();
                } catch (err) { showAlert.error(err.message); }
            });
        });

        // Delete Country / Region / Sub-Region (Enforcing Native + Invoice Restrictions)
        container.querySelectorAll('.btn-del-country').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const cid = btn.getAttribute('data-cid');
                if (await showAlert.confirm('Delete this Country preset and all its Regions?')) {
                    try {
                        await regionService.deleteCountryPreset(cid, userRestrictions);
                        showAlert.success('Country deleted.');
                        await loadAll();
                    } catch (err) { showAlert.error(err.message); }
                }
            });
        });

        container.querySelectorAll('.btn-del-region').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const rid = btn.getAttribute('data-rid');
                if (await showAlert.confirm('Delete this Region and its Sub-Regions?')) {
                    try {
                        await regionService.deleteRegionFromCountry(selectedCountryId, rid, userRestrictions);
                        showAlert.success('Region deleted.');
                        await loadAll();
                    } catch (err) { showAlert.error(err.message); }
                }
            });
        });

        container.querySelectorAll('.btn-del-subregion').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const srid = btn.getAttribute('data-srid');
                try {
                    await regionService.deleteSubRegionFromRegion(selectedCountryId, selectedRegionId, srid, userRestrictions);
                    showAlert.success('Sub-Region deleted.');
                    await loadAll();
                } catch (err) { showAlert.error(err.message); }
            });
        });

        // Analytics Controls
        container.querySelector('#cr-analytics-country-scope')?.addEventListener('change', (e) => {
            analyticsCountryScope = e.target.value;
            renderView();
        });
        container.querySelectorAll('.btn-leader-tier').forEach(btn => {
            btn.addEventListener('click', () => {
                leaderTier = btn.getAttribute('data-tier');
                renderView();
            });
        });
        container.querySelectorAll('.btn-focus-country').forEach(btn => {
            btn.addEventListener('click', () => {
                selectedCountryId = btn.getAttribute('data-cid');
                if (getWorkspaceGeoContext(workspaceId).saleGeography === 'MULTI_COUNTRY') {
                    analyticsCountryScope = btn.getAttribute('data-cname');
                }
                selectedRegionId = null;
                renderView();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        });
        container.querySelector('#cr-search-input')?.addEventListener('input', (e) => {
            searchQuery = e.target.value.trim();
            renderView();
        });
    };

    const loadAll = async () => {
        await regionService.ensureNativeCountryPreset(currentUser?.uid).catch(() => {});
        const [presets, customers, clients, businesses, custInvs, busInvs] = await Promise.all([
            regionService.getAllRegions().catch(() => []),
            peopleService.getAllCustomers().catch(() => []),
            peopleService.getAllClients().catch(() => []),
            peopleService.getAllBusinesses().catch(() => []),
            invoiceService.getAllInvoices(false).catch(() => []),
            invoiceService.getAllInvoices(true).catch(() => [])
        ]);
        countryPresets = presets || [];
        allContacts = [
            ...(customers || []).map(c => ({ ...c, _entityType: 'customer' })),
            ...(clients || []).map(c => ({ ...c, _entityType: 'client', isClient: true })),
            ...(businesses || []).map(b => ({ ...b, _entityType: 'business' }))
        ];
        allInvoices = [...(custInvs || []), ...(busInvs || [])];
        renderView();
    };

    await loadAll();
};
