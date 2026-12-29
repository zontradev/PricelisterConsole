import { supabaseRepository } from './supabaseRepository.js';

/**
 * YouTube Studio-Style Server Analytics & Windowed Loading Service.
 *
 * Guarantees:
 * - Zero heavy full-table downloads into the user's browser.
 * - Executive Overview calculations run inside PostgreSQL and persist in
 *   `executive_overview_snapshots` keyed by (workspace_uuid, period, channel).
 * - Browser stores lightweight snapshot cache in localStorage for instant first-paint;
 *   if nothing changed on Supabase (`dataVersion` matches), the server returns the
 *   stored snapshot with zero recalculation.
 * - Products & Invoices window fetches are hard-capped at MAX_WINDOW_SIZE = 250 rows
 *   per request while allowing unlimited browsing via Load More / page navigation.
 */

export const MAX_WINDOW_SIZE = 250;
const SNAPSHOT_PREFIX = 'pl_exec_snap_v1:';

function snapKey(workspaceUuid, period, channel) {
    return `${SNAPSHOT_PREFIX}${workspaceUuid || 'default'}:${period || '30d'}:${channel || 'all'}`;
}

export function readCachedOverview(workspaceUuid, period = '30d', channel = 'all') {
    try {
        const raw = localStorage.getItem(snapKey(workspaceUuid, period, channel));
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (_) {
        return null;
    }
}

function writeCachedOverview(workspaceUuid, period, channel, data) {
    try {
        localStorage.setItem(snapKey(workspaceUuid, period, channel), JSON.stringify({
            data,
            savedAt: Date.now()
        }));
    } catch (_) {}
}

/**
 * Build a local fallback Executive Overview only for Demo Sandbox or offline cold starts
 * so the analyzer UI never appears blank.
 */
export function computeLocalFallbackOverview({ products = [], invoices = [], period = '30d', channel = 'all', canViewCost = true, canViewProfit = true } = {}) {
    const now = Date.now();
    const startMs = period === 'today' ? new Date().setHours(0, 0, 0, 0)
        : period === '7d' ? now - 7 * 86400000
        : period === '30d' ? now - 30 * 86400000
        : period === '90d' ? now - 90 * 86400000
        : period === '1y' ? now - 365 * 86400000
        : 0;

    const filtered = invoices.filter((inv) => {
        if (inv.isArchive) return false;
        const ts = Number(inv.timestamp || 0);
        if (startMs > 0 && ts < startMs) return false;
        if (channel === 'b2b' && !inv.isBusinessInvoice) return false;
        if (channel === 'retail' && inv.isBusinessInvoice) return false;
        return true;
    });

    let rev = 0, prof = 0, recv = 0, pend = 0, retailRev = 0, b2bRev = 0;
    let paid = 0, unpaid = 0, partial = 0;
    const dayBuckets = new Map();

    for (const inv of filtered) {
        const tp = Number(inv.totalPrice || 0);
        const pf = Number(inv.totalProfit || 0);
        const st = String(inv.status || '').toLowerCase();
        rev += tp;
        prof += pf;
        if (st === 'paid') { recv += tp; paid++; }
        else if (st === 'partial') { partial++; pend += tp; }
        else { pend += tp; unpaid++; }
        if (inv.isBusinessInvoice) b2bRev += tp;
        else retailRev += tp;

        const ts = Number(inv.timestamp || 0);
        if (ts > 0) {
            const label = new Date(ts).toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
            const cur = dayBuckets.get(label) || { day: label, revenue: 0, profit: 0, orders: 0, ts };
            cur.revenue += tp;
            cur.profit += pf;
            cur.orders += 1;
            dayBuckets.set(label, cur);
        }
    }

    let units = 0, retailStockVal = 0, costStockVal = 0, low = 0, out = 0;
    const catMap = new Map();
    for (const p of products) {
        const q = Math.max(0, Number(p.quantity || 0));
        const sp = Number(p.salePrice || 0);
        const cp = Number(p.price || 0);
        units += q;
        retailStockVal += q * sp;
        costStockVal += q * cp;
        if (q <= 0) out++;
        else if (q <= 5) low++;
        const cn = p.category || 'Uncategorized';
        const c = catMap.get(cn) || { category: cn, skuCount: 0, units: 0, stockValue: 0 };
        c.skuCount += 1; c.units += q; c.stockValue += q * sp;
        catMap.set(cn, c);
    }

    return {
        authorized: true,
        localFallback: true,
        cacheHit: true,
        recalculated: false,
        dataVersion: 0,
        computedAt: now,
        period,
        channel,
        canViewCost,
        canViewProfit,
        totalRevenue: rev,
        totalProfit: canViewProfit ? prof : null,
        receivedTotal: recv,
        pendingTotal: pend,
        retailRevenue: retailRev,
        b2bRevenue: b2bRev,
        totalInvoices: filtered.length,
        paidInvoices: paid,
        unpaidInvoices: unpaid,
        partialInvoices: partial,
        avgOrderValue: filtered.length ? rev / filtered.length : 0,
        collectionRatePct: rev > 0 ? (recv / rev) * 100 : 0,
        grossMarginPct: canViewProfit && rev > 0 ? (prof / rev) * 100 : null,
        totalProducts: products.length,
        totalUnits: units,
        retailStockValue: retailStockVal,
        costStockValue: canViewCost ? costStockVal : null,
        lowStockCount: low,
        outOfStockCount: out,
        trend: Array.from(dayBuckets.values()).sort((a, b) => a.ts - b.ts).slice(-31),
        topCategories: Array.from(catMap.values()).sort((a, b) => b.stockValue - a.stockValue).slice(0, 6),
        recentInvoices: filtered.slice().sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0)).slice(0, 8)
    };
}

export const serverAnalyticsService = {
    MAX_WINDOW_SIZE,

    getCachedOverview: readCachedOverview,

    async fetchExecutiveOverview({ workspaceUuid, period = '30d', channel = 'all', forceRefresh = false } = {}) {
        const cached = readCachedOverview(workspaceUuid, period, channel);
        if (!workspaceUuid) {
            return { data: cached?.data || null, fromBrowserCache: !!cached, error: null };
        }
        try {
            const data = await supabaseRepository.getExecutiveOverview({
                workspaceUuid,
                period,
                channel,
                forceRefresh
            });
            if (data && data.authorized !== false) {
                writeCachedOverview(workspaceUuid, period, channel, data);
                return { data, fromBrowserCache: false, error: null };
            }
            return { data: cached?.data || null, fromBrowserCache: !!cached, error: data?.reason || 'Unauthorized' };
        } catch (err) {
            return { data: cached?.data || null, fromBrowserCache: !!cached, error: err?.message || 'Offline' };
        }
    },

    async loadProductsWindow({ workspaceUuid, offset = 0, limit = MAX_WINDOW_SIZE, search = '', category = '', stockFilter = 'all', sort = 'newest' } = {}) {
        const safeLimit = Math.min(MAX_WINDOW_SIZE, Math.max(1, Number(limit) || MAX_WINDOW_SIZE));
        return supabaseRepository.fetchProductsWindow({
            workspaceUuid,
            limit: safeLimit,
            offset,
            search,
            category,
            stockFilter,
            sort
        });
    },

    async loadInvoicesWindow({ workspaceUuid, offset = 0, limit = MAX_WINDOW_SIZE, channel = 'all', status = 'all', search = '', sort = 'newest', dateFromMs = 0, dateToMs = 0 } = {}) {
        const safeLimit = Math.min(MAX_WINDOW_SIZE, Math.max(1, Number(limit) || MAX_WINDOW_SIZE));
        return supabaseRepository.fetchInvoicesWindow({
            workspaceUuid,
            limit: safeLimit,
            offset,
            channel,
            status,
            search,
            sort,
            dateFromMs,
            dateToMs
        });
    }
};
