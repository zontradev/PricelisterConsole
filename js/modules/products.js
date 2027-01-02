import { getProductService } from '../services/productService.js';
import { renderNestedCubesCatalog } from './nestedCubesView.js';
import { getCategoryService } from '../services/categoryService.js';
import { getInvoiceService } from '../services/invoiceService.js';
import { getPeopleService } from '../services/peopleService.js';
import { serverAnalyticsService, MAX_WINDOW_SIZE } from '../services/serverAnalyticsService.js';
import { authService } from '../../firebase/auth.js';
import { getRepoCache } from '../../firebase/firestore.js';
import { getUserRestrictions } from '../auth-handler.js';
import { showAlert } from '../alert-handler.js';
import { confirmItemDeletion, recordAuditLog } from '../services/securityGuardService.js';
import { storageService } from '../../supabase/storage.js';
import { openExcelImportModal, openExportModal } from './importExportModal.js';
import { formatCurrency, getAppCurrencySymbol, formatExactTimestamp, escapeHtml, normalizeProductDate, parseProductDate, formatDateByPattern } from '../utilities.js';
import { openInvoiceViewerModal } from './invoiceViewer.js';
import { draftManager } from '../services/draftManager.js';
import { getCodeStudioService } from '../services/codeStudioService.js';
import { enhanceProductsModule } from '../services/mainServicesEnhancer.js';
import { syncMultiSelectClass } from '../services/workspaceUxEngine.js';
import { saveScrollPosition, restoreScrollPosition, resetScrollToTop } from '../utils/scrollMemory.js';
import {
    renderProductsInitialEmptyState,
    renderProductsSearchEmptyState,
    renderProductsCategoryEmptyState
} from '../utils/emptyStateHelper.js';

export const renderProducts = async (container, workspaceId) => {
    const effectiveWsId = workspaceId || window.__activeWorkspace?.workspaceId || window.__activeWorkspace?.id || localStorage.getItem('pricelister_active_ws') || 'default';
    const productService = getProductService(effectiveWsId);
    const categoryService = getCategoryService(effectiveWsId);
    const invoiceService = getInvoiceService(effectiveWsId);
    const peopleService = getPeopleService(effectiveWsId);
    const currentUser = authService.getCurrentUser();

    // Pre-populate with cached items for instant first-paint
    const cachedProds = (getRepoCache(`${effectiveWsId}:Products`) || []).filter(p => !p.isArchive);
    const cachedCats = getRepoCache(`${effectiveWsId}:Categories`) || [];
    const cachedClientProfiles = getRepoCache(`${effectiveWsId}:ClientProfiles`) || [];
    const cachedBusinessProfiles = getRepoCache(`${effectiveWsId}:BusinessProfiles`) || [];
    let categoriesList = cachedCats;
    let activeProducts = cachedProds;
    let prdWindowState = { active: false, offset: 0, totalCount: cachedProds.length, hasMore: false, loading: false };
    let allInvoices = [];
    let peopleProfilesList = [...cachedClientProfiles, ...cachedBusinessProfiles];
    let activeProductDetail = null; // When set, renders dedicated analytical Product Detail View
    let trendCustomStart = '';
    let trendCustomEnd = '';
    let trendSeries = { revenue: true, profit: true, units: true };
    let favCustomerFilter = 'ALL'; // 'ALL' | 'CUSTOMER' | 'CLIENT'
    let activeDetailTrendRange = '6_MONTHS';
    let currentLayout = localStorage.getItem('pricelister_product_layout') || 'list';
    let currentPage = 1;
    const pageSize = 15;
    let selectedProductIds = new Set();
    const layoutDisplayNames = {
        'list': 'List',
        'large_list': 'Large List',
        'nested_cubes': 'Nested Cubes',
        'grid_4': 'Grid (4x4)',
        'hexa': 'Hexa (6x6)',
        'octa': 'Octa (8x8)',
        'hexadecagon': '16x16 Cube',
        'hexa_octa': '32x32 Cube'
    };

    // Fetch all historical invoices & buyer profiles to power real product sales analytics
    async function fetchAllInvoices() {
        try {
            const [custInvs, busInvs, custList, clientList, bizList] = await Promise.all([
                invoiceService.getAllInvoices(false).catch(() => []),
                invoiceService.getAllInvoices(true).catch(() => []),
                peopleService.getAllCustomers().catch(() => []),
                peopleService.getAllClients().catch(() => []),
                peopleService.getAllBusinesses().catch(() => [])
            ]);
            allInvoices = [...custInvs, ...busInvs];
            const merged = [
                ...(Array.isArray(custList) ? custList.map(p => ({ ...p, __profileType: 'CUSTOMER' })) : []),
                ...(Array.isArray(clientList) ? clientList.map(p => ({ ...p, __profileType: 'CLIENT' })) : []),
                ...(Array.isArray(bizList) ? bizList.map(p => ({ ...p, __profileType: 'CLIENT' })) : [])
            ];
            if (merged.length > 0) peopleProfilesList = merged;
        } catch (e) {
            console.warn("Could not fetch invoices for product analytics:", e);
            allInvoices = [];
        }
    }

    function resolveBuyerProfile(inv) {
        if (!inv || !Array.isArray(peopleProfilesList) || peopleProfilesList.length === 0) return null;
        const candidateIds = [
            inv.clientId, inv.clientUniqueId, inv.clientDocId,
            inv.customerId, inv.customerUniqueId, inv.customerDocId,
            inv.businessId, inv.businessUniqueId, inv.businessDocId,
            inv.recipientId
        ].filter(Boolean).map(v => String(v).trim());

        if (candidateIds.length > 0) {
            const byId = peopleProfilesList.find(p => {
                if (!p) return false;
                const pIds = [p.id, p.uniqueId, p.docId].filter(Boolean).map(v => String(v).trim());
                return candidateIds.some(cid => pIds.includes(cid));
            });
            if (byId) return byId;
        }

        const targetName = String(inv.customerName || inv.clientName || inv.businessName || '').trim().toLowerCase();
        const targetContact = String(inv.customerNumber || inv.clientPhone || inv.clientEmail || inv.customerEmail || '').trim().toLowerCase();
        if (targetName || targetContact) {
            const byMeta = peopleProfilesList.find(p => {
                if (!p) return false;
                const pn = String(p.name || p.businessName || p.companyName || '').trim().toLowerCase();
                const ph = String(p.phone || p.number || p.mobile || p.email || '').trim().toLowerCase();
                return (targetName && pn && pn === targetName) || (targetContact && ph && ph === targetContact);
            });
            if (byMeta) return byMeta;
        }
        return null;
    }

    function getBuyerImageUrl(profile, inv) {
        return (
            profile?.imageUrl ||
            profile?.imageUri ||
            profile?.photoURL ||
            profile?.avatar ||
            profile?.logoUrl ||
            profile?.logoUri ||
            inv?.clientImageUrl ||
            inv?.customerImageUrl ||
            inv?.clientImage ||
            inv?.customerImage ||
            ''
        );
    }

    function getBuyerInitials(name) {
        const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) return '?';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    // Calculate detailed real-time analytics for a specific product
    function calculateProductAnalytics(product, timeRange = '6_MONTHS') {
        if (!product) return null;

        const pId = String(product.id || '');
        const pUniqueId = String(product.uniqueId || '');
        const pName = String(product.name || '').trim().toLowerCase();

        // Find all invoices and line items matching this product
        const matchedInvoicesWithItems = [];
        let totalUnitsSold = 0;
        let totalRevenue = 0;
        let totalProfit = 0;
        const customerPurchases = {}; // customerKey -> { name, contact, totalUnits, totalSpent, lastTimestamp }

        allInvoices.forEach(inv => {
            const items = inv.items || [];
            const matchingItems = items.filter(item => {
                const itemId = String(item.productId || '');
                const itemName = String(item.productName || '').trim().toLowerCase();
                return (pId && itemId === pId) || (pUniqueId && itemId === pUniqueId) || (itemName && itemName === pName);
            });

            if (matchingItems.length > 0) {
                let invUnitsForProd = 0;
                let invRevForProd = 0;
                let invProfitForProd = 0;

                matchingItems.forEach(item => {
                    const qty = Number(item.quantity) || 1;
                    const unitPrice = Number(item.unitPrice) || Number(product.salePrice) || 0;
                    const unitCost = Number(item.unitCost) || Number(product.price) || 0;
                    const lineTotal = Number(item.totalPrice) || (qty * unitPrice);
                    const lineProfit = (item.itemProfit !== undefined && item.itemProfit !== null)
                        ? Number(item.itemProfit)
                        : (lineTotal - (qty * unitCost));

                    invUnitsForProd += qty;
                    invRevForProd += lineTotal;
                    invProfitForProd += lineProfit;

                    totalUnitsSold += qty;
                    totalRevenue += lineTotal;
                    totalProfit += lineProfit;
                });

                const custName = inv.customerName || inv.clientName || inv.businessName || 'Walk-in Customer';
                const custContact = inv.customerNumber || inv.clientPhone || inv.clientEmail || '';
                const matchedProfile = resolveBuyerProfile(inv);
                const buyerImg = getBuyerImageUrl(matchedProfile, inv);
                const isClientInv = Boolean(
                    inv.isBusinessInvoice ||
                    inv.busInvNumber ||
                    inv.clientId ||
                    inv.clientUniqueId ||
                    inv.clientDocId ||
                    inv.clientName ||
                    inv.businessName ||
                    matchedProfile?.isClient === true ||
                    matchedProfile?.__profileType === 'CLIENT'
                );
                const custType = isClientInv ? 'CLIENT' : 'CUSTOMER';
                const custKey = (custName + '_' + custContact).toLowerCase();

                if (!customerPurchases[custKey]) {
                    customerPurchases[custKey] = {
                        name: custName,
                        contact: custContact,
                        imageUrl: buyerImg || '',
                        type: custType,
                        hasClient: isClientInv,
                        hasCustomer: !isClientInv,
                        profileId: matchedProfile?.id || '',
                        totalUnits: 0,
                        totalSpent: 0,
                        lastTimestamp: inv.timestamp || Date.now(),
                        invoicesCount: 0
                    };
                } else {
                    if (!customerPurchases[custKey].imageUrl && buyerImg) {
                        customerPurchases[custKey].imageUrl = buyerImg;
                    }
                    if (isClientInv) customerPurchases[custKey].hasClient = true;
                    else customerPurchases[custKey].hasCustomer = true;
                    if (customerPurchases[custKey].hasClient) customerPurchases[custKey].type = 'CLIENT';
                }
                customerPurchases[custKey].totalUnits += invUnitsForProd;
                customerPurchases[custKey].totalSpent += invRevForProd;
                customerPurchases[custKey].invoicesCount += 1;
                if ((inv.timestamp || 0) > customerPurchases[custKey].lastTimestamp) {
                    customerPurchases[custKey].lastTimestamp = inv.timestamp;
                }

                matchedInvoicesWithItems.push({
                    invoice: inv,
                    unitsSold: invUnitsForProd,
                    revenue: invRevForProd,
                    profit: invProfitForProd,
                    unitPrice: matchingItems[0]?.unitPrice || product.salePrice || 0,
                    timestamp: inv.timestamp || (inv.createdAt ? new Date(inv.createdAt).getTime() : Date.now())
                });
            }
        });

        // Sort matched invoices newest first
        matchedInvoicesWithItems.sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));

        // Favorite / Top Customers ranking (which customer likes it more)
        const topCustomers = Object.values(customerPurchases)
            .sort((a, b) => b.totalUnits - a.totalUnits || b.totalSpent - a.totalSpent);

        // Last sale report
        const lastSale = matchedInvoicesWithItems[0] || null;

        // Time-based Trend Data Calculation
        const now = new Date();
        let monthlyTrend = [];

        if (timeRange === 'CUSTOM' && trendCustomStart && trendCustomEnd) {
            let startD = new Date(trendCustomStart + 'T00:00:00');
            let endD = new Date(trendCustomEnd + 'T23:59:59.999');
            if (!isNaN(startD.getTime()) && !isNaN(endD.getTime())) {
                if (startD > endD) {
                    const tmp = startD;
                    startD = new Date(trendCustomEnd + 'T00:00:00');
                    endD = new Date(trendCustomStart + 'T23:59:59.999');
                }
                const spanDays = Math.max(1, Math.ceil((endD.getTime() - startD.getTime()) / (1000 * 60 * 60 * 24)));
                if (spanDays <= 1) {
                    for (let h = 0; h < 24; h += 4) {
                        const slotStart = new Date(startD);
                        slotStart.setHours(h, 0, 0, 0);
                        const slotEnd = new Date(startD);
                        slotEnd.setHours(h + 3, 59, 59, 999);
                        monthlyTrend.push({
                            label: `${h.toString().padStart(2, '0')}:00`,
                            startMs: slotStart.getTime(),
                            endMs: slotEnd.getTime(),
                            units: 0, revenue: 0, profit: 0, orders: 0
                        });
                    }
                } else if (spanDays <= 14) {
                    for (let i = 0; i < spanDays; i++) {
                        const dayStart = new Date(startD.getTime() + i * 86400000);
                        dayStart.setHours(0, 0, 0, 0);
                        const dayEnd = new Date(dayStart);
                        dayEnd.setHours(23, 59, 59, 999);
                        monthlyTrend.push({
                            label: dayStart.toLocaleDateString('default', { month: 'short', day: 'numeric' }),
                            startMs: dayStart.getTime(),
                            endMs: dayEnd.getTime(),
                            units: 0, revenue: 0, profit: 0, orders: 0
                        });
                    }
                } else if (spanDays <= 95) {
                    const bucketCount = Math.min(12, Math.max(6, Math.ceil(spanDays / 7)));
                    const stepMs = (endD.getTime() - startD.getTime()) / bucketCount;
                    for (let i = 0; i < bucketCount; i++) {
                        const bStart = startD.getTime() + i * stepMs;
                        const bEnd = (i === bucketCount - 1) ? endD.getTime() : (bStart + stepMs - 1);
                        const lbl = new Date(bStart).toLocaleDateString('default', { month: 'short', day: 'numeric' });
                        monthlyTrend.push({
                            label: lbl,
                            startMs: bStart,
                            endMs: bEnd,
                            units: 0, revenue: 0, profit: 0, orders: 0
                        });
                    }
                } else {
                    const cursor = new Date(startD.getFullYear(), startD.getMonth(), 1);
                    const lastMonth = new Date(endD.getFullYear(), endD.getMonth(), 1);
                    while (cursor <= lastMonth && monthlyTrend.length < 24) {
                        const bStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1).getTime();
                        const bEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
                        monthlyTrend.push({
                            label: cursor.toLocaleDateString('default', { month: 'short', year: '2-digit' }),
                            startMs: Math.max(bStart, startD.getTime()),
                            endMs: Math.min(bEnd, endD.getTime()),
                            units: 0, revenue: 0, profit: 0, orders: 0
                        });
                        cursor.setMonth(cursor.getMonth() + 1);
                    }
                }
                matchedInvoicesWithItems.forEach(entry => {
                    const ts = Number(entry.timestamp) || 0;
                    if (ts < startD.getTime() || ts > endD.getTime()) return;
                    const slot = monthlyTrend.find(s => ts >= s.startMs && ts <= s.endMs);
                    if (slot) {
                        slot.units += entry.unitsSold;
                        slot.revenue += entry.revenue;
                        slot.profit += entry.profit;
                        slot.orders = (slot.orders || 0) + 1;
                    }
                });
            }
        } else if (timeRange === 'TODAY') {
            // Hourly breakdown for today
            for (let h = 0; h < 24; h += 4) {
                const label = `${h.toString().padStart(2, '0')}:00`;
                monthlyTrend.push({ label, hour: h, units: 0, revenue: 0, profit: 0, orders: 0 });
            }
            const todayStr = now.toDateString();
            matchedInvoicesWithItems.forEach(entry => {
                const d = new Date(entry.timestamp);
                if (d.toDateString() === todayStr) {
                    const h = d.getHours();
                    const slot = monthlyTrend.find(s => h >= s.hour && h < s.hour + 4) || monthlyTrend[monthlyTrend.length - 1];
                    if (slot) {
                        slot.units += entry.unitsSold;
                        slot.revenue += entry.revenue;
                        slot.profit += entry.profit;
                        slot.orders = (slot.orders || 0) + 1;
                    }
                }
            });
        } else if (timeRange === 'THIS_WEEK') {
            // Last 7 days
            for (let i = 6; i >= 0; i--) {
                const d = new Date();
                d.setDate(now.getDate() - i);
                monthlyTrend.push({
                    label: d.toLocaleDateString('default', { weekday: 'short' }),
                    dateStr: d.toDateString(),
                    units: 0,
                    revenue: 0,
                    profit: 0,
                    orders: 0
                });
            }
            matchedInvoicesWithItems.forEach(entry => {
                const entryDateStr = new Date(entry.timestamp).toDateString();
                const slot = monthlyTrend.find(s => s.dateStr === entryDateStr);
                if (slot) {
                    slot.units += entry.unitsSold;
                    slot.revenue += entry.revenue;
                    slot.profit += entry.profit;
                    slot.orders = (slot.orders || 0) + 1;
                }
            });
        } else if (timeRange === '1_YEAR') {
            // 12 months
            for (let i = 11; i >= 0; i--) {
                const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                monthlyTrend.push({
                    label: d.toLocaleString('default', { month: 'short' }),
                    year: d.getFullYear(),
                    month: d.getMonth(),
                    units: 0,
                    revenue: 0,
                    profit: 0,
                    orders: 0
                });
            }
            matchedInvoicesWithItems.forEach(entry => {
                const d = new Date(entry.timestamp);
                const m = d.getMonth();
                const y = d.getFullYear();
                const slot = monthlyTrend.find(s => s.month === m && s.year === y);
                if (slot) {
                    slot.units += entry.unitsSold;
                    slot.revenue += entry.revenue;
                    slot.profit += entry.profit;
                    slot.orders = (slot.orders || 0) + 1;
                }
            });
        } else {
            // Default: 6 Months
            for (let i = 5; i >= 0; i--) {
                const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
                monthlyTrend.push({
                    label: d.toLocaleString('default', { month: 'short' }),
                    year: d.getFullYear(),
                    month: d.getMonth(),
                    units: 0,
                    revenue: 0,
                    profit: 0,
                    orders: 0
                });
            }
            matchedInvoicesWithItems.forEach(entry => {
                const d = new Date(entry.timestamp);
                const m = d.getMonth();
                const y = d.getFullYear();
                const slot = monthlyTrend.find(s => s.month === m && s.year === y);
                if (slot) {
                    slot.units += entry.unitsSold;
                    slot.revenue += entry.revenue;
                    slot.profit += entry.profit;
                    slot.orders = (slot.orders || 0) + 1;
                }
            });
        }

        // Broad range summary metrics for the Sales & Revenue Trend header strip
        const rangeRevenue = monthlyTrend.reduce((acc, s) => acc + (s.revenue || 0), 0);
        const rangeProfit = monthlyTrend.reduce((acc, s) => acc + (s.profit || 0), 0);
        const rangeUnits = monthlyTrend.reduce((acc, s) => acc + (s.units || 0), 0);
        const rangeOrders = monthlyTrend.reduce((acc, s) => acc + (s.orders || 0), 0);
        const rangeMargin = rangeRevenue > 0 ? ((rangeProfit / rangeRevenue) * 100) : 0;
        const avgPeriodRevenue = monthlyTrend.length > 0 ? (rangeRevenue / monthlyTrend.length) : 0;
        const peakSlot = monthlyTrend.reduce((best, s) => (!best || (s.revenue || 0) > (best.revenue || 0)) ? s : best, null);
        const halfIdx = Math.floor(monthlyTrend.length / 2);
        const firstHalfRev = monthlyTrend.slice(0, halfIdx).reduce((a, b) => a + (b.revenue || 0), 0);
        const secondHalfRev = monthlyTrend.slice(halfIdx).reduce((a, b) => a + (b.revenue || 0), 0);
        const revGrowthPct = firstHalfRev > 0
            ? Math.round(((secondHalfRev - firstHalfRev) / firstHalfRev) * 100)
            : (secondHalfRev > 0 ? 100 : 0);

        const rangeSummary = {
            rangeRevenue,
            rangeProfit,
            rangeUnits,
            rangeOrders,
            rangeMargin: Math.round(rangeMargin * 10) / 10,
            avgPeriodRevenue,
            peakLabel: peakSlot && peakSlot.revenue > 0 ? peakSlot.label : '—',
            peakRevenue: peakSlot ? (peakSlot.revenue || 0) : 0,
            revGrowthPct
        };

        // Market Demand & Inventory Velocity Analysis
        // Average units sold per month over recent window
        const totalRecentUnits = monthlyTrend.reduce((acc, curr) => acc + curr.units, 0);
        const monthlyVelocity = totalRecentUnits > 0 ? (totalRecentUnits / (monthlyTrend.length || 1)) : (totalUnitsSold > 0 ? totalUnitsSold : 0);
        const currentStock = Number(product.quantity) || 0;

        let demandRating = 'Stable';
        let demandBadgeClass = 'demand-badge-stable';
        if (monthlyVelocity >= 25 || totalUnitsSold >= 50) {
            demandRating = 'High Demand';
            demandBadgeClass = 'demand-badge-high';
        } else if (monthlyVelocity >= 10 || totalUnitsSold >= 20) {
            demandRating = 'Moderate Demand';
            demandBadgeClass = 'demand-badge-moderate';
        } else if (totalUnitsSold === 0) {
            demandRating = 'No Sales Yet';
            demandBadgeClass = 'demand-badge-slow';
        }

        // Days of stock remaining calculation
        let stockRunoutDays = 'N/A';
        let stockRunoutMsg = 'Sufficient stock level';
        if (monthlyVelocity > 0) {
            const dailyBurn = monthlyVelocity / 30;
            const days = Math.round(currentStock / dailyBurn);
            stockRunoutDays = `~${days} Days`;
            if (days <= 7) {
                stockRunoutMsg = 'Critical: Stock runout imminent';
            } else if (days <= 21) {
                stockRunoutMsg = 'Restock recommended soon';
            } else {
                stockRunoutMsg = 'Healthy inventory buffer';
            }
        } else if (currentStock === 0) {
            stockRunoutDays = '0 Days';
            stockRunoutMsg = 'Out of stock';
        }

        // Recommended reorder quantity
        const recommendedReorder = Math.max(15, Math.ceil(monthlyVelocity * 1.5));

        // Margin & Profitability %
        const unitCost = Number(product.price) || 0;
        const unitSalePrice = Number(product.salePrice) || 0;
        const unitGrossProfit = unitSalePrice - unitCost;
        const unitMarginPercent = unitSalePrice > 0 ? ((unitGrossProfit / unitSalePrice) * 100) : 0;
        const overallMarginPercent = totalRevenue > 0 ? ((totalProfit / totalRevenue) * 100) : unitMarginPercent;

        return {
            invoiceCount: matchedInvoicesWithItems.length,
            totalUnitsSold,
            totalRevenue,
            totalProfit,
            overallMarginPercent,
            unitGrossProfit,
            unitMarginPercent,
            lastSale,
            topCustomers,
            monthlyTrend,
            rangeSummary,
            demandRating,
            demandBadgeClass,
            monthlyVelocity: Math.round(monthlyVelocity * 10) / 10,
            stockRunoutDays,
            stockRunoutMsg,
            recommendedReorder,
            invoicesList: matchedInvoicesWithItems
        };
    };

    // Helper: Compute Product Health (Lifecycle longevity index between MFG and EXP)
    const calculateProductHealth = (prd) => {
        let mfgStr = prd.mfgDate || '';
        let expStr = prd.expDate || '';

        // Robust parsing of DD-MM-YYYY, MM-DD-YYYY or legacy YYYY-MM-DD
        let mfgTime = null;
        if (mfgStr) {
            const mDate = parseProductDate(mfgStr);
            if (mDate && !isNaN(mDate.getTime())) mfgTime = mDate.getTime();
        }
        if (!mfgTime && (prd.createdAt || prd.timestamp)) {
            const num = Number(prd.createdAt || prd.timestamp);
            if (!isNaN(num) && num > 0) mfgTime = num;
            else {
                const parsed = new Date(prd.createdAt || prd.timestamp).getTime();
                if (!isNaN(parsed)) mfgTime = parsed;
            }
        }

        let expTime = null;
        if (expStr) {
            const eDate = parseProductDate(expStr);
            if (eDate && !isNaN(eDate.getTime())) expTime = eDate.getTime();
        }

        if (!mfgTime && !expTime) {
            return {
                hasDates: false,
                ratio: 0,
                clampedRatio: 0,
                statusLabel: 'Not Set',
                statusDesc: 'Manufacturing (MFG) and Expiry (EXP) dates have not been recorded for this product. Edit the product to enable live shelf-life tracking.',
                mfgFormatted: 'Not Set',
                expFormatted: 'Not Set',
                totalDays: 'N/A',
                daysRemaining: 'N/A',
                badgeStyle: 'background:#F4F4F5; color:#71717A; border:1px solid #E4E4E7;'
            };
        }

        const now = Date.now();

        // If only EXP date is provided, assume standard 365-day shelf life backwards
        if (!mfgTime && expTime) {
            mfgTime = expTime - (365 * 24 * 60 * 60 * 1000);
        }
        // If only MFG date is provided, assume standard 365-day shelf life forwards
        if (mfgTime && !expTime) {
            expTime = mfgTime + (365 * 24 * 60 * 60 * 1000);
        }

        const totalDuration = Math.max(1, expTime - mfgTime);
        const elapsedDuration = now - mfgTime;
        let ratio = Math.round((elapsedDuration / totalDuration) * 100);

        if (isNaN(ratio) || ratio < 0) ratio = 0;
        const clampedRatio = Math.min(100, Math.max(0, ratio));

        const totalDays = Math.max(1, Math.round(totalDuration / (1000 * 60 * 60 * 24)));
        const daysRemaining = Math.round((expTime - now) / (1000 * 60 * 60 * 24));

        // Health status, color & assessment:
        // 0 - 30% = Excellent (Green)
        // 30% - 50% = Good (Light Green / Emerald-Lime)
        // 50% - 70% = Fair (Yellow / Amber)
        // 70% - 90% = Poor (Orange)
        // 90% - 95% = Unusable (Deep Orange / Red-Orange)
        // 95% - 100% = Expired (Red)
        let statusLabel = 'Excellent';
        let statusDesc = 'Freshly manufactured with peak shelf-life vitality.';
        let barColor = '#10B981'; // Green
        let badgeStyle = 'background:#ECFDF5; color:#047857; border:1.5px solid #10B981;';

        if (ratio >= 95 || daysRemaining <= 0) {
            statusLabel = 'Expired';
            statusDesc = daysRemaining < 0
                ? `Product expired ${Math.abs(daysRemaining)} day(s) ago. Discontinue sale and remove from active shelves.`
                : 'Product has reached terminal shelf life. Discontinue sale.';
            barColor = '#EF4444'; // Red
            badgeStyle = 'background:#FEF2F2; color:#B91C1C; border:1.5px solid #EF4444;';
        } else if (ratio >= 90) {
            statusLabel = 'Unusable';
            statusDesc = `Critical shelf life alert: Only ${Math.max(0, daysRemaining)} day(s) remaining before expiration. Immediate removal recommended.`;
            barColor = '#F97316'; // Deep Orange / Red-Orange
            badgeStyle = 'background:#FFF7ED; color:#C2410C; border:1.5px solid #F97316;';
        } else if (ratio >= 70) {
            statusLabel = 'Poor';
            statusDesc = `Late shelf life stage (${daysRemaining} day(s) remaining). Prioritize dispatch, inventory clearance, or discount.`;
            barColor = '#FB923C'; // Orange
            badgeStyle = 'background:#FFF7ED; color:#EA580C; border:1.5px solid #FB923C;';
        } else if (ratio >= 50) {
            statusLabel = 'Fair';
            statusDesc = `Mid-lifecycle stage with ${daysRemaining} day(s) remaining of stable shelf life.`;
            barColor = '#EAB308'; // Yellow / Amber
            badgeStyle = 'background:#FEFCE8; color:#A16207; border:1.5px solid #EAB308;';
        } else if (ratio >= 30) {
            statusLabel = 'Good';
            statusDesc = `Optimal commercial window with ${daysRemaining} day(s) remaining in prime condition.`;
            barColor = '#22C55E'; // Light Green
            badgeStyle = 'background:#F0FDF4; color:#15803D; border:1.5px solid #22C55E;';
        } else {
            statusLabel = 'Excellent';
            statusDesc = `Peak product vitality with ${daysRemaining} day(s) remaining (${100 - clampedRatio}% shelf life remaining).`;
            barColor = '#10B981'; // Green
            badgeStyle = 'background:#ECFDF5; color:#047857; border:1.5px solid #10B981;';
        }

        const mfgFormatted = mfgTime ? formatDateByPattern(mfgTime) : 'Not Set';
        const expFormatted = expTime ? formatDateByPattern(expTime) : 'Not Set';

        return {
            hasDates: true,
            ratio: ratio > 100 ? 100 : ratio,
            clampedRatio,
            statusLabel,
            statusDesc,
            barColor,
            mfgFormatted,
            expFormatted,
            totalDays: `${totalDays} Days`,
            daysRemaining: daysRemaining < 0 ? `Expired ${Math.abs(daysRemaining)}d ago` : `${daysRemaining} Days`,
            badgeStyle
        };
    };

    // Helper: Generate Broad Multi-Series Blue Analytics SVG Chart with Grey Dotted Reference Margins
    const generateProductTrendSvg = (monthlyTrend, options = {}) => {
        const {
            showRevenue = true,
            showProfit = true,
            showUnits = true,
            hideProfit = false
        } = options;
        const canShowProfit = showProfit && !hideProfit;
        const safeTrend = (Array.isArray(monthlyTrend) && monthlyTrend.length > 0)
            ? monthlyTrend
            : [{ label: 'Now', revenue: 0, profit: 0, units: 0, orders: 0 }];

        const width = Math.max(760, safeTrend.length * 92 + 120);
        const height = 250;
        const padding = { top: 24, right: 54, bottom: 38, left: 66 };

        const maxRevVal = Math.max(
            ...safeTrend.map(m => Math.max(showRevenue ? (m.revenue || 0) : 0, canShowProfit ? (m.profit || 0) : 0)),
            100
        );
        const maxRev = maxRevVal * 1.12; // Headroom so peaks don't touch top border
        const maxUnits = Math.max(...safeTrend.map(m => m.units || 0), 4) * 1.25;
        const chartW = width - padding.left - padding.right;
        const chartH = height - padding.top - padding.bottom;
        const avgRev = safeTrend.reduce((a, b) => a + (b.revenue || 0), 0) / (safeTrend.length || 1);
        const avgY = padding.top + chartH - ((avgRev / maxRev) * chartH);

        const stepX = safeTrend.length > 1 ? (chartW / (safeTrend.length - 1)) : 0;
        const barW = Math.min(28, Math.max(10, (chartW / Math.max(safeTrend.length, 1)) * 0.42));

        const points = safeTrend.map((d, i) => {
            const x = safeTrend.length > 1
                ? padding.left + (i * stepX)
                : padding.left + chartW / 2;
            const yRev = padding.top + chartH - (((d.revenue || 0) / maxRev) * chartH);
            const yProf = padding.top + chartH - ((Math.max(0, d.profit || 0) / maxRev) * chartH);
            const barH = ((d.units || 0) / maxUnits) * chartH;
            const yBar = padding.top + chartH - barH;
            const marginPct = (d.revenue || 0) > 0 ? Math.round(((d.profit || 0) / d.revenue) * 100) : 0;
            return { x, yRev, yProf, barH, yBar, marginPct, ...d };
        });

        const buildSmoothPath = (pts, yKey) => pts.reduce((acc, p, i, arr) => {
            if (i === 0) return `M ${p.x.toFixed(1)} ${p[yKey].toFixed(1)}`;
            const prev = arr[i - 1];
            const cx1 = (prev.x + (p.x - prev.x) / 2).toFixed(1);
            const cy1 = prev[yKey].toFixed(1);
            const cx2 = (prev.x + (p.x - prev.x) / 2).toFixed(1);
            const cy2 = p[yKey].toFixed(1);
            return `${acc} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${p.x.toFixed(1)} ${p[yKey].toFixed(1)}`;
        }, '');

        const revLineD = buildSmoothPath(points, 'yRev');
        const revAreaD = `${revLineD} L ${points[points.length - 1].x.toFixed(1)} ${(height - padding.bottom).toFixed(1)} L ${points[0].x.toFixed(1)} ${(height - padding.bottom).toFixed(1)} Z`;
        const profLineD = buildSmoothPath(points, 'yProf');

        const yTicks = [0, 0.25, 0.5, 0.75, 1];
        const compactMoney = (val) => {
            if (val >= 1000000) return `${getAppCurrencySymbol()}${(val / 1000000).toFixed(1)}M`;
            if (val >= 1000) return `${getAppCurrencySymbol()}${(val / 1000).toFixed(1)}k`;
            return formatCurrency(val);
        };

        return `
            <div class="prd-trend-scroll-viewport" title="Right-click and drag to move horizontally" style="position:relative; width:100%; overflow-x:auto; overflow-y:hidden; -webkit-overflow-scrolling:touch; user-select:none; padding-bottom:6px; scrollbar-width:thin; scrollbar-color:#CBD5E1 transparent;">
                <div class="prd-trend-svg-wrap" style="position:relative; width:${width}px; min-width:100%;">
                    <svg viewBox="0 0 ${width} ${height}" class="prd-trend-svg" style="width:${width}px; min-width:100%; height:auto; overflow:visible; display:block;">
                    <defs>
                        <linearGradient id="prdRevBlueGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stop-color="#2563EB" stop-opacity="0.22" />
                            <stop offset="65%" stop-color="#3B82F6" stop-opacity="0.06" />
                            <stop offset="100%" stop-color="#3B82F6" stop-opacity="0.0" />
                        </linearGradient>
                        <linearGradient id="prdBarBlueGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stop-color="#60A5FA" stop-opacity="0.38" />
                            <stop offset="100%" stop-color="#93C5FD" stop-opacity="0.10" />
                        </linearGradient>
                    </defs>

                    <!-- Grey Dotted Reference Plot Margin Border -->
                    <rect x="${padding.left}" y="${padding.top}" width="${chartW}" height="${chartH}" rx="8"
                        fill="rgba(241, 245, 249, 0.35)"
                        stroke="#94A3B8" stroke-width="1" stroke-dasharray="3 4" stroke-opacity="0.65" />

                    <!-- Horizontal Grey Dotted Reference Grid Lines & Left Y-Axis Labels -->
                    ${yTicks.map(t => {
                        const y = padding.top + chartH - (t * chartH);
                        const val = t * maxRev;
                        return `
                            <line x1="${padding.left}" y1="${y.toFixed(1)}" x2="${width - padding.right}" y2="${y.toFixed(1)}"
                                stroke="#CBD5E1" stroke-width="${t === 0 ? '1.1' : '0.9'}" stroke-dasharray="${t === 0 ? 'none' : '3 4'}" stroke-opacity="0.8" />
                            <text x="${padding.left - 10}" y="${(y + 3.5).toFixed(1)}" font-size="10" fill="#64748B" text-anchor="end" font-weight="${t === 1 || t === 0.5 ? '700' : '500'}">
                                ${t === 0 ? '0' : compactMoney(val)}
                            </text>
                        `;
                    }).join('')}

                    <!-- Right Y-Axis (Units Sold) -->
                    ${showUnits ? `
                        <text x="${width - padding.right + 10}" y="${padding.top + 4}" font-size="10" fill="#3B82F6" text-anchor="start" font-weight="700">${Math.round(maxUnits)}u</text>
                        <text x="${width - padding.right + 10}" y="${padding.top + chartH / 2 + 4}" font-size="10" fill="#60A5FA" text-anchor="start">${Math.round(maxUnits / 2)}u</text>
                        <text x="${width - padding.right + 10}" y="${height - padding.bottom + 4}" font-size="10" fill="#94A3B8" text-anchor="start">0u</text>
                    ` : ''}

                    <!-- Vertical Grey Dotted Reference Guides -->
                    ${points.map(p => `
                        <line x1="${p.x.toFixed(1)}" y1="${padding.top}" x2="${p.x.toFixed(1)}" y2="${height - padding.bottom}"
                            stroke="#CBD5E1" stroke-width="0.8" stroke-dasharray="2 5" stroke-opacity="0.55" />
                    `).join('')}

                    <!-- Units Sold Bars (Soft Translucent Blue) -->
                    ${showUnits ? points.map(p => p.barH > 0.5 ? `
                        <rect x="${(p.x - barW / 2).toFixed(1)}" y="${p.yBar.toFixed(1)}" width="${barW.toFixed(1)}" height="${p.barH.toFixed(1)}" rx="4"
                            fill="url(#prdBarBlueGrad)" stroke="#60A5FA" stroke-width="0.75" stroke-opacity="0.55" />
                    ` : '').join('') : ''}

                    <!-- Average Revenue Reference Dotted Line -->
                    ${showRevenue && avgRev > 0 ? `
                        <line x1="${padding.left}" y1="${avgY.toFixed(1)}" x2="${width - padding.right}" y2="${avgY.toFixed(1)}"
                            stroke="#2563EB" stroke-width="1" stroke-dasharray="5 4" stroke-opacity="0.5" />
                        <g transform="translate(${padding.left + 8}, ${Math.max(padding.top + 4, avgY - 17).toFixed(1)})">
                            <rect x="0" y="0" width="76" height="15" rx="4" fill="#EFF6FF" stroke="#BFDBFE" stroke-width="0.8" />
                            <text x="38" y="10.5" font-size="8.8" fill="#1D4ED8" text-anchor="middle" font-weight="700">AVG ${compactMoney(avgRev)}</text>
                        </g>
                    ` : ''}

                    <!-- Revenue Area Fill & Curve (Primary Blue) -->
                    ${showRevenue ? `
                        <path d="${revAreaD}" fill="url(#prdRevBlueGrad)" />
                        <path d="${revLineD}" fill="none" stroke="#2563EB" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
                    ` : ''}

                    <!-- Gross Profit Dashed Curve (Sky / Cyan Blue) -->
                    ${canShowProfit ? `
                        <path d="${profLineD}" fill="none" stroke="#0284C7" stroke-width="2" stroke-dasharray="5 3" stroke-linecap="round" stroke-linejoin="round" />
                    ` : ''}

                    <!-- Interactive Data Points & X-Axis Labels -->
                    ${points.map((p, idx) => `
                        <g class="prd-chart-pt"
                           data-idx="${idx}"
                           data-label="${escapeHtml(p.label)}"
                           data-rev="${escapeHtml(formatCurrency(p.revenue || 0))}"
                           data-profit="${hideProfit ? 'Hidden' : escapeHtml(formatCurrency(p.profit || 0))}"
                           data-margin="${hideProfit ? '••' : p.marginPct + '%'}"
                           data-units="${p.units || 0}"
                           data-orders="${p.orders || 0}"
                           data-x="${p.x.toFixed(1)}"
                           data-y="${p.yRev.toFixed(1)}"
                           style="cursor:pointer;">
                            <rect x="${(p.x - Math.max(16, stepX / 2 || 24)).toFixed(1)}" y="${padding.top}" width="${Math.max(32, stepX || 48).toFixed(1)}" height="${chartH}" fill="transparent" />
                            ${showRevenue ? `<circle cx="${p.x.toFixed(1)}" cy="${p.yRev.toFixed(1)}" r="4.5" fill="#FFFFFF" stroke="#2563EB" stroke-width="2.4" />` : ''}
                            ${canShowProfit ? `<circle cx="${p.x.toFixed(1)}" cy="${p.yProf.toFixed(1)}" r="3.4" fill="#FFFFFF" stroke="#0284C7" stroke-width="2" />` : ''}
                            <text x="${p.x.toFixed(1)}" y="${height - 14}" font-size="10.5" fill="#64748B" text-anchor="middle" font-weight="600">${escapeHtml(p.label)}</text>
                            <title>${escapeHtml(p.label)}: ${formatCurrency(p.revenue || 0)} rev · ${hideProfit ? '' : formatCurrency(p.profit || 0) + ' profit · '}${p.units || 0} units</title>
                        </g>
                    `).join('')}
                </svg>

                    <!-- Floating Hover Tooltip -->
                    <div class="prd-trend-tooltip" style="display:none; position:absolute; pointer-events:none; z-index:10; min-width:168px; background:rgba(255,255,255,0.97); border:1px solid #BFDBFE; border-radius:10px; padding:0.55rem 0.75rem; box-shadow:0 8px 24px rgba(15,23,42,0.12); font-size:0.76rem; color:#17191D; backdrop-filter:blur(6px);"></div>
                </div>
            </div>
        `;
    };

    // Render inner content for Sales & Revenue Trend card (enables in-place updates with zero scroll reset)
    function renderTrendCardBodyHtml(analytics, activeRange, userRestrictions) {
        const rs = analytics.rangeSummary || {
            rangeRevenue: 0, rangeProfit: 0, rangeUnits: 0, rangeOrders: 0,
            rangeMargin: 0, avgPeriodRevenue: 0, peakLabel: '—', peakRevenue: 0, revGrowthPct: 0
        };
        const growthUp = rs.revGrowthPct >= 0;
        const hideProfit = Boolean(userRestrictions?.cannotSeeProfit);

        return `
            <!-- Broad High-Level Analytics Summary Strip -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(125px, 1fr)); gap:0.65rem; margin-bottom:0.9rem;">
                <div style="padding:0.65rem 0.85rem; border-radius:10px; background:#F8FAFC; border:1px dashed #CBD5E1;">
                    <div style="font-size:0.68rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:#64748B;">Period Revenue</div>
                    <div style="font-size:1.05rem; font-weight:800; color:#1D4ED8; margin-top:2px;">${formatCurrency(rs.rangeRevenue)}</div>
                    <div style="font-size:0.7rem; font-weight:600; color:${growthUp ? '#0284C7' : '#64748B'}; margin-top:2px;">
                        ${growthUp ? '▲' : '▼'} ${Math.abs(rs.revGrowthPct)}% half-over-half
                    </div>
                </div>
                <div style="padding:0.65rem 0.85rem; border-radius:10px; background:#F8FAFC; border:1px dashed #CBD5E1;">
                    <div style="font-size:0.68rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:#64748B;">Gross Profit</div>
                    <div style="font-size:1.05rem; font-weight:800; color:#0284C7; margin-top:2px;">${hideProfit ? '••••' : formatCurrency(rs.rangeProfit)}</div>
                    <div style="font-size:0.7rem; font-weight:600; color:#64748B; margin-top:2px;">${hideProfit ? 'Restricted' : `${rs.rangeMargin}% margin`}</div>
                </div>
                <div style="padding:0.65rem 0.85rem; border-radius:10px; background:#F8FAFC; border:1px dashed #CBD5E1;">
                    <div style="font-size:0.68rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:#64748B;">Units Sold</div>
                    <div style="font-size:1.05rem; font-weight:800; color:#17191D; margin-top:2px;">${rs.rangeUnits} <span style="font-size:0.74rem; font-weight:600; color:#64748B;">pcs</span></div>
                    <div style="font-size:0.7rem; font-weight:600; color:#64748B; margin-top:2px;">${rs.rangeOrders} order${rs.rangeOrders === 1 ? '' : 's'} in range</div>
                </div>
                <div style="padding:0.65rem 0.85rem; border-radius:10px; background:#F8FAFC; border:1px dashed #CBD5E1;">
                    <div style="font-size:0.68rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:#64748B;">Peak Period</div>
                    <div style="font-size:1.05rem; font-weight:800; color:#17191D; margin-top:2px;">${escapeHtml(rs.peakLabel)}</div>
                    <div style="font-size:0.7rem; font-weight:600; color:#64748B; margin-top:2px;">${rs.peakRevenue > 0 ? formatCurrency(rs.peakRevenue) : 'No sales yet'}</div>
                </div>
            </div>

            <!-- Interactive Series Legend / Toggles -->
            <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.75rem;">
                <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
                    <button type="button" class="prd-series-toggle" data-series="revenue"
                        style="display:inline-flex; align-items:center; gap:6px; padding:0.28rem 0.65rem; border-radius:999px; font-size:0.74rem; font-weight:700; cursor:pointer; border:1px solid ${trendSeries.revenue ? '#93C5FD' : '#CBD5E1'}; background:${trendSeries.revenue ? '#EFF6FF' : '#FFFFFF'}; color:${trendSeries.revenue ? '#1D4ED8' : '#64748B'};">
                        <span style="width:9px; height:3px; border-radius:2px; background:#2563EB;"></span> Revenue
                    </button>
                    ${!hideProfit ? `
                        <button type="button" class="prd-series-toggle" data-series="profit"
                            style="display:inline-flex; align-items:center; gap:6px; padding:0.28rem 0.65rem; border-radius:999px; font-size:0.74rem; font-weight:700; cursor:pointer; border:1px solid ${trendSeries.profit ? '#7DD3FC' : '#CBD5E1'}; background:${trendSeries.profit ? '#F0F9FF' : '#FFFFFF'}; color:${trendSeries.profit ? '#0369A1' : '#64748B'};">
                            <span style="width:9px; height:0; border-top:2px dashed #0284C7;"></span> Gross Profit
                        </button>
                    ` : ''}
                    <button type="button" class="prd-series-toggle" data-series="units"
                        style="display:inline-flex; align-items:center; gap:6px; padding:0.28rem 0.65rem; border-radius:999px; font-size:0.74rem; font-weight:700; cursor:pointer; border:1px solid ${trendSeries.units ? '#BFDBFE' : '#CBD5E1'}; background:${trendSeries.units ? '#EFF6FF' : '#FFFFFF'}; color:${trendSeries.units ? '#2563EB' : '#64748B'};">
                        <span style="width:7px; height:9px; border-radius:2px; background:#60A5FA; opacity:0.7;"></span> Units Sold
                    </button>
                </div>
                <span style="font-size:0.72rem; color:#64748B; font-weight:600; display:inline-flex; align-items:center; gap:0.4rem;">
                    <span>Right-click drag to pan</span>
                    <span style="color:#CBD5E1;">&bull;</span>
                    <span>Hover points to inspect</span>
                </span>
            </div>

            <!-- Dynamic Multi-Analysis SVG Chart (Blue + Grey Dotted Reference Margin) -->
            <div style="background:#FFFFFF; padding:0.85rem 0.75rem 0.5rem 0.5rem; border-radius:12px; border:1px dashed #CBD5E1;">
                ${generateProductTrendSvg(analytics.monthlyTrend, {
                    showRevenue: trendSeries.revenue,
                    showProfit: trendSeries.profit,
                    showUnits: trendSeries.units,
                    hideProfit
                })}
            </div>
        `;
    }

    // Render Favorite Customers List HTML with Images & Type Badges
    function renderFavoriteCustomersListHtml(topCustomers, filterMode = 'ALL') {
        const list = (Array.isArray(topCustomers) ? topCustomers : []).filter(c => {
            if (filterMode === 'CLIENT') return Boolean(c.hasClient || c.type === 'CLIENT');
            if (filterMode === 'CUSTOMER') return Boolean(c.hasCustomer || c.type === 'CUSTOMER');
            return true;
        });

        if (list.length === 0) {
            const label = filterMode === 'CLIENT' ? 'client' : (filterMode === 'CUSTOMER' ? 'customer' : 'buyer');
            return `
                <div style="padding:1.5rem; text-align:center; color:#64748B; font-size:0.84rem; background:#F8FAFC; border-radius:10px; border:1px dashed #CBD5E1;">
                    No ${label} purchase history available for this product.
                </div>
            `;
        }

        return list.slice(0, 8).map((cust, idx) => {
            const safeName = escapeHtml(cust.name || 'Buyer');
            const initials = escapeHtml(getBuyerInitials(cust.name));
            const isClient = Boolean(cust.hasClient || cust.type === 'CLIENT');
            const avatarBg = isClient ? '#EFF6FF' : '#F1F4F8';
            const avatarColor = isClient ? '#1D4ED8' : '#334155';
            const rankBadgeBg = idx === 0 ? '#2563EB' : '#FFFFFF';
            const rankBadgeColor = idx === 0 ? '#FFFFFF' : '#475569';
            const typeBadgeStyle = isClient
                ? 'background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE;'
                : 'background:#F1F4F8; color:#475569; border:1px solid #CBD5E1;';

            return `
                <div class="fav-customer-item" style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; padding:0.7rem 0.9rem; background:#F8FAFC; border-radius:10px; border:1px solid #E5E7EB;">
                    <div style="display:flex; align-items:center; gap:0.75rem; min-width:0; flex:1;">
                        <div style="position:relative; width:40px; height:40px; flex-shrink:0;">
                            ${cust.imageUrl
                                ? `<img src="${escapeHtml(cust.imageUrl)}" alt="${safeName}" style="width:40px; height:40px; border-radius:50%; object-fit:cover; border:1.5px solid #CBD5E1; background:${avatarBg}; display:block;" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" />
                                   <div style="display:none; width:40px; height:40px; border-radius:50%; background:${avatarBg}; color:${avatarColor}; border:1.5px solid #CBD5E1; align-items:center; justify-content:center; font-weight:800; font-size:0.8rem;">${initials}</div>`
                                : `<div style="width:40px; height:40px; border-radius:50%; background:${avatarBg}; color:${avatarColor}; border:1.5px solid #CBD5E1; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:0.8rem;">${initials}</div>`
                            }
                            <span style="position:absolute; right:-3px; bottom:-2px; min-width:16px; height:16px; padding:0 3px; border-radius:999px; background:${rankBadgeBg}; color:${rankBadgeColor}; border:1px solid #CBD5E1; font-size:0.62rem; font-weight:800; display:flex; align-items:center; justify-content:center; line-height:1;">
                                ${idx === 0 ? '★' : (idx + 1)}
                            </span>
                        </div>
                        <div style="min-width:0; flex:1;">
                            <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;">
                                <span style="font-weight:800; font-size:0.89rem; color:#17191D; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${safeName}</span>
                                <span style="font-size:0.64rem; font-weight:700; padding:0.1rem 0.42rem; border-radius:999px; ${typeBadgeStyle}">${isClient ? 'Client' : 'Customer'}</span>
                            </div>
                            <div style="font-size:0.74rem; color:#64748B; margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(cust.contact || `${cust.invoicesCount} order${cust.invoicesCount === 1 ? '' : 's'}`)} &bull; Last: ${formatDateByPattern(cust.lastTimestamp)}</div>
                        </div>
                    </div>
                    <div style="text-align:right; flex-shrink:0;">
                        <div style="font-weight:800; color:#17191D; font-size:0.92rem;">${cust.totalUnits} Units</div>
                        <div style="font-size:0.76rem; font-weight:700; color:#2563EB;">${formatCurrency(cust.totalSpent)}</div>
                    </div>
                </div>
            `;
        }).join('');
    }

    // Bind hover tooltip & series toggles inside Sales & Revenue Trend card
    function bindTrendBodyInteractions(prd, userRestrictions) {
        const bodyEl = container.querySelector('#prd-trend-card-body');
        if (!bodyEl) return;

        // Series toggle buttons (Revenue / Gross Profit / Units)
        bodyEl.querySelectorAll('.prd-series-toggle').forEach(btn => {
            btn.addEventListener('click', () => {
                const key = btn.dataset.series;
                if (!key) return;
                const next = { ...trendSeries, [key]: !trendSeries[key] };
                // Ensure at least one series stays visible
                if (!next.revenue && !next.profit && !next.units) return;
                trendSeries = next;
                const updatedAnalytics = calculateProductAnalytics(prd, activeDetailTrendRange);
                bodyEl.innerHTML = renderTrendCardBodyHtml(updatedAnalytics, activeDetailTrendRange, userRestrictions);
                bindTrendBodyInteractions(prd, userRestrictions);
            });
        });

        // Interactive right-click drag to pan horizontally inside scrollable analytics chart
        const scrollViewport = bodyEl.querySelector('.prd-trend-scroll-viewport');
        const wrap = bodyEl.querySelector('.prd-trend-svg-wrap');
        const tooltip = bodyEl.querySelector('.prd-trend-tooltip');

        if (scrollViewport) {
            let isRightPanning = false;
            let panStartX = 0;
            let panStartScroll = 0;
            let didPan = false;

            const stopPan = () => {
                if (!isRightPanning) return;
                isRightPanning = false;
                scrollViewport.style.cursor = 'default';
                document.removeEventListener('mousemove', onPanMove);
                document.removeEventListener('mouseup', stopPan);
            };

            const onPanMove = (e) => {
                if (!isRightPanning) return;
                const dx = e.clientX - panStartX;
                if (Math.abs(dx) > 2) didPan = true;
                scrollViewport.scrollLeft = panStartScroll - dx;
                if (tooltip) tooltip.style.display = 'none';
            };

            scrollViewport.addEventListener('mousedown', (e) => {
                if (e.button !== 2) return;
                e.preventDefault();
                isRightPanning = true;
                didPan = false;
                panStartX = e.clientX;
                panStartScroll = scrollViewport.scrollLeft;
                scrollViewport.style.cursor = 'grabbing';
                if (tooltip) tooltip.style.display = 'none';
                document.addEventListener('mousemove', onPanMove);
                document.addEventListener('mouseup', stopPan);
            });

            scrollViewport.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                if (didPan) {
                    didPan = false;
                }
            });
        }

        // Interactive hover tooltip
        if (!wrap || !tooltip) return;

        bodyEl.querySelectorAll('.prd-chart-pt').forEach(pt => {
            pt.addEventListener('mouseenter', () => {
                const label = pt.dataset.label || '';
                const rev = pt.dataset.rev || '';
                const profit = pt.dataset.profit || '';
                const margin = pt.dataset.margin || '';
                const units = pt.dataset.units || '0';
                const orders = pt.dataset.orders || '0';

                tooltip.innerHTML = `
                    <div style="font-weight:800; color:#17191D; margin-bottom:0.3rem; border-bottom:1px dashed #CBD5E1; padding-bottom:0.2rem;">${escapeHtml(label)}</div>
                    <div style="display:flex; justify-content:space-between; gap:0.75rem; margin-bottom:2px;">
                        <span style="color:#64748B;">Revenue</span>
                        <strong style="color:#1D4ED8;">${rev}</strong>
                    </div>
                    ${profit !== 'Hidden' ? `
                        <div style="display:flex; justify-content:space-between; gap:0.75rem; margin-bottom:2px;">
                            <span style="color:#64748B;">Profit (${margin})</span>
                            <strong style="color:#0284C7;">${profit}</strong>
                        </div>
                    ` : ''}
                    <div style="display:flex; justify-content:space-between; gap:0.75rem;">
                        <span style="color:#64748B;">Volume</span>
                        <strong style="color:#17191D;">${units} pcs &bull; ${orders} ord</strong>
                    </div>
                `;
                tooltip.style.display = 'block';

                const wrapRect = wrap.getBoundingClientRect();
                const svgEl = wrap.querySelector('svg');
                const svgW = svgEl ? svgEl.viewBox.baseVal.width : 760;
                const svgH = svgEl ? svgEl.viewBox.baseVal.height : 250;
                const px = (Number(pt.dataset.x) / svgW) * wrapRect.width;
                const py = (Number(pt.dataset.y) / svgH) * wrapRect.height;

                const tipW = tooltip.offsetWidth || 168;
                const visibleLeft = scrollViewport ? scrollViewport.scrollLeft : 0;
                const visibleRight = scrollViewport ? (visibleLeft + scrollViewport.clientWidth) : wrapRect.width;
                let left = px - tipW / 2;
                if (left < visibleLeft + 6) left = visibleLeft + 6;
                if (left + tipW > visibleRight - 6) left = Math.max(visibleLeft + 6, visibleRight - tipW - 6);
                let top = py - (tooltip.offsetHeight || 86) - 12;
                if (top < 0) top = py + 14;
                tooltip.style.left = `${left}px`;
                tooltip.style.top = `${top}px`;
            });
            pt.addEventListener('mouseleave', () => {
                tooltip.style.display = 'none';
            });
        });
    }

    // Render Dedicated Product Detail View
    function renderProductDetailView(prd, activeTrendRange = '6_MONTHS') {
        activeProductDetail = prd;
        activeDetailTrendRange = activeTrendRange;
        const userRestrictions = getUserRestrictions();
        const analytics = calculateProductAnalytics(prd, activeTrendRange);
        const health = calculateProductHealth(prd);
        const catName = categoriesList.find(c => c.uniqueId === prd.category || c.id === prd.category || c.name === prd.category)?.name || prd.category || 'General';

        container.innerHTML = `
            <div class="detail-view-container">
                <!-- Top Navigation & Action Bar -->
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.75rem; margin-bottom: 0.75rem;">
                    <button type="button" id="btn-back-to-products" class="btn btn-secondary" style="display:inline-flex; align-items:center; gap:0.4rem; font-weight:600; font-size:0.82rem; padding:0.48rem 0.9rem; border:1px solid #E5E7EB; border-radius:8px; background:#FFFFFF; color:#111827;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
                        Back
                    </button>
                    <div style="display:flex; gap:0.45rem; align-items:center; flex-wrap:wrap;">
                        <button type="button" id="btn-detail-adjust-stock" class="btn btn-secondary" style="font-weight:600; font-size:0.82rem; padding:0.48rem 0.85rem; display:inline-flex; align-items:center; gap:0.35rem; border:1px solid #E5E7EB; border-radius:8px; background:#FFFFFF; color:#111827;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>
                            Stock
                        </button>
                        <button type="button" id="btn-detail-duplicate" class="btn btn-secondary" style="font-weight:600; font-size:0.82rem; padding:0.48rem 0.85rem; display:inline-flex; align-items:center; gap:0.35rem; border:1px solid #E5E7EB; border-radius:8px; background:#FFFFFF; color:#111827;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                            Duplicate
                        </button>
                        <button type="button" id="btn-detail-schema-analyze" class="btn btn-secondary" style="font-weight:600; font-size:0.82rem; padding:0.48rem 0.85rem; display:inline-flex; align-items:center; gap:0.35rem; border:1px solid #E5E7EB; color:#111827; background:#FFFFFF; border-radius:8px;" title="Open in Schema Analyzer">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
                            Schema
                        </button>
                        <button type="button" id="btn-detail-edit" class="btn btn-primary" style="font-weight:600; font-size:0.82rem; padding:0.48rem 0.95rem; display:inline-flex; align-items:center; gap:0.35rem; background:#FFFFFF; color:#111827; border:1px solid #52525B; border-radius:8px;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                            Edit
                        </button>
                    </div>
                </div>

                <!-- PRODUCT OVERVIEW CARD (Minimal Black Theme) -->
                <div class="detail-hero-card" style="border:1px solid #E5E7EB; border-radius:14px; background:#FFFFFF; padding:1.35rem; margin-bottom:1.25rem;">
                    <div style="display:flex; gap:1.25rem; align-items:flex-start; flex-wrap:wrap;">
                        <!-- Product Image + Upload -->
                        <div style="position:relative; width:96px; height:96px; flex-shrink:0;">
                            ${prd.imageUri
                ? `<img id="detail-prd-avatar" src="${prd.imageUri}" style="width:100%; height:100%; object-fit:cover; border-radius:12px; border:1px solid #E5E7EB;">`
                : `<div id="detail-prd-avatar-placeholder" style="width:100%; height:100%; border-radius:12px; background:#F8FAFC; color:#111827; display:flex; align-items:center; justify-content:center; border:1px solid #E5E7EB;">
                                    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                                   </div>`
            }
                            <label for="detail-img-file-input" style="position:absolute; bottom:-5px; right:-5px; width:28px; height:28px; border-radius:50%; background:#111827; color:#FFFFFF; display:flex; align-items:center; justify-content:center; cursor:pointer; border:2px solid #FFFFFF;" title="Change photo">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>
                                <input type="file" id="detail-img-file-input" accept="image/*" style="display:none;">
                            </label>
                        </div>

                        <!-- Identity & Metadata -->
                        <div style="flex:1; min-width:240px;">
                            <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap; margin-bottom:0.4rem;">
                                <h1 style="margin:0; font-size:1.45rem; font-weight:700; color:#111827; letter-spacing:-0.025em; line-height:1.2;">${prd.name}</h1>
                                <span class="badge" style="background:#F3F4F6; color:#111827; font-weight:600; font-size:0.72rem; padding:0.2rem 0.55rem; border-radius:6px; border:1px solid #E5E7EB;">${catName}</span>
                                <span class="${analytics.demandBadgeClass}" style="font-size:0.7rem; font-weight:600; padding:0.18rem 0.55rem; border-radius:999px; background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE;">${analytics.demandRating}</span>
                            </div>

                            <div style="display:flex; gap:0.45rem; align-items:center; flex-wrap:wrap; margin-bottom:0.55rem; font-size:0.76rem; color:#64748B;">
                                ${prd.sizeWeight ? `<span style="background:#F8FAFC; color:#334155; border:1px solid #E5E7EB; padding:0.15rem 0.45rem; border-radius:5px; font-weight:600;">${prd.sizeWeight}</span>` : ''}
                                ${prd.upcCode ? `<span style="background:#F8FAFC; color:#334155; border:1px solid #E5E7EB; padding:0.15rem 0.45rem; border-radius:5px; font-family:monospace; font-weight:600;">${prd.upcCode}</span>` : ''}
                                <span style="background:#F8FAFC; color:#475569; border:1px solid #E5E7EB; padding:0.15rem 0.45rem; border-radius:5px;">ID <code style="font-family:monospace; font-size:0.74rem; color:#111827;">${prd.uniqueId || prd.id}</code></span>
                                ${prd.expDate ? `<span style="background:#F8FAFC; color:#334155; border:1px solid #E5E7EB; padding:0.15rem 0.45rem; border-radius:5px; font-weight:600;">Exp ${escapeHtml(formatDateByPattern(prd.expDate))}</span>` : ''}
                            </div>

                            <p style="margin:0; font-size:0.82rem; color:#64748B; max-width:720px; line-height:1.45;">
                                ${prd.note ? `${prd.note}` : '<span style="color:#94A3B8;">No notes.</span>'}
                            </p>
                        </div>

                        <!-- Unit Price Summary -->
                        <div style="text-align:right; min-width:168px; padding:0.8rem 1rem; background:#F8FAFC; border-radius:10px; border:1px solid #E5E7EB;">
                            <div style="font-size:0.68rem; font-weight:700; color:#64748B; text-transform:uppercase; letter-spacing:0.05em;">Unit Price</div>
                            <div style="font-size:1.5rem; font-weight:800; color:#111827; line-height:1.15; letter-spacing:-0.02em; margin-top:2px;">${formatCurrency(prd.salePrice)}</div>
                            <div style="font-size:0.74rem; color:#64748B; margin-top:0.2rem;">
                                Cost <strong style="color:#111827;">${userRestrictions.cannotSeeCost ? '••••' : formatCurrency(prd.price || 0)}</strong> &bull; <strong style="color:#2563EB;">${userRestrictions.cannotSeeProfit ? '••••' : '+' + formatCurrency(analytics.unitGrossProfit)}</strong>
                            </div>
                            <div style="margin-top:0.45rem; padding-top:0.45rem; border-top:1px dashed #CBD5E1; font-size:0.76rem; font-weight:700; color:#111827;">
                                ${(prd.quantity || 0) > 0 ? `${prd.quantity} in stock` : 'Out of stock'}
                            </div>
                        </div>
                    </div>

                    <!-- 6 KPI METRICS (Black Theme Structure, Blue Analytics Values) -->
                    <div class="detail-kpi-grid" style="margin-top:1.25rem; display:grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap:0.7rem;">
                        <div class="detail-kpi-card" style="background:#FFFFFF; border:1px solid #E5E7EB; border-radius:10px; padding:0.85rem 0.95rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center; color:#64748B; font-size:0.72rem; font-weight:600; text-transform:uppercase; letter-spacing:0.03em;">
                                <span>Invoices</span>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                            </div>
                            <div style="color:#111827; font-size:1.3rem; font-weight:800; margin:0.3rem 0 0.1rem 0; letter-spacing:-0.02em;">${analytics.invoiceCount}</div>
                            <div style="font-size:0.71rem; color:#64748B;">Issued orders</div>
                        </div>

                        <div class="detail-kpi-card" style="background:#FFFFFF; border:1px solid #E5E7EB; border-radius:10px; padding:0.85rem 0.95rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center; color:#64748B; font-size:0.72rem; font-weight:600; text-transform:uppercase; letter-spacing:0.03em;">
                                <span>Revenue</span>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                            </div>
                            <div style="color:#1D4ED8; font-size:1.3rem; font-weight:800; margin:0.3rem 0 0.1rem 0; letter-spacing:-0.02em;">${formatCurrency(analytics.totalRevenue)}</div>
                            <div style="font-size:0.71rem; color:#64748B;">Gross sales</div>
                        </div>

                        <div class="detail-kpi-card" style="background:#FFFFFF; border:1px solid #E5E7EB; border-radius:10px; padding:0.85rem 0.95rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center; color:#64748B; font-size:0.72rem; font-weight:600; text-transform:uppercase; letter-spacing:0.03em;">
                                <span>Gross Profit</span>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>
                            </div>
                            <div style="color:#0284C7; font-size:1.3rem; font-weight:800; margin:0.3rem 0 0.1rem 0; letter-spacing:-0.02em;">${userRestrictions.cannotSeeProfit ? '••••' : formatCurrency(analytics.totalProfit)}</div>
                            <div style="font-size:0.71rem; color:#64748B;">${userRestrictions.cannotSeeProfit ? 'Restricted' : `${Math.round(analytics.overallMarginPercent)}% margin`}</div>
                        </div>

                        <div class="detail-kpi-card" style="background:#FFFFFF; border:1px solid #E5E7EB; border-radius:10px; padding:0.85rem 0.95rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center; color:#64748B; font-size:0.72rem; font-weight:600; text-transform:uppercase; letter-spacing:0.03em;">
                                <span>Units Sold</span>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2563EB" stroke-width="2"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>
                            </div>
                            <div style="color:#111827; font-size:1.3rem; font-weight:800; margin:0.3rem 0 0.1rem 0; letter-spacing:-0.02em;">${analytics.totalUnitsSold}</div>
                            <div style="font-size:0.71rem; color:#2563EB; font-weight:600;">${analytics.monthlyVelocity} / mo</div>
                        </div>

                        <div class="detail-kpi-card" style="background:#FFFFFF; border:1px solid #E5E7EB; border-radius:10px; padding:0.85rem 0.95rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center; color:#64748B; font-size:0.72rem; font-weight:600; text-transform:uppercase; letter-spacing:0.03em;">
                                <span>Last Sale</span>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                            </div>
                            <div style="color:#111827; font-size:1.08rem; font-weight:800; margin:0.36rem 0 0.15rem 0;">
                                ${analytics.lastSale ? (analytics.lastSale.timestamp ? formatDateByPattern(analytics.lastSale.timestamp) : 'Recent') : '—'}
                            </div>
                            <div style="font-size:0.71rem; color:#64748B; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                ${analytics.lastSale ? `${analytics.lastSale.invoice.customerName || 'Buyer'} · ${analytics.lastSale.unitsSold} pcs` : 'No orders yet'}
                            </div>
                        </div>

                        <div class="detail-kpi-card" style="background:#FFFFFF; border:1px solid #E5E7EB; border-radius:10px; padding:0.85rem 0.95rem;">
                            <div style="display:flex; justify-content:space-between; align-items:center; color:#64748B; font-size:0.72rem; font-weight:600; text-transform:uppercase; letter-spacing:0.03em;">
                                <span>Runout</span>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                            </div>
                            <div style="color:#111827; font-size:1.3rem; font-weight:800; margin:0.3rem 0 0.1rem 0; letter-spacing:-0.02em;">${analytics.stockRunoutDays}</div>
                            <div style="font-size:0.71rem; color:#64748B;">${analytics.stockRunoutMsg}</div>
                        </div>
                    </div>
                </div>

                <!-- 2-COLUMN DEEP ANALYTICAL SECTION -->
                <div style="display:grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap:1.5rem; align-items:start;">
                    
                    <!-- LEFT COLUMN: TREND & INVOICE HISTORY -->
                    <div style="display:flex; flex-direction:column; gap:1.5rem;">
                        
                        <!-- Sales Trend Chart (Blue Analytics inside Black Main Theme) -->
                        <div class="card" id="prd-trend-card" style="padding:1.35rem; border-radius:14px; background:#FFFFFF; border:1px solid #E5E7EB;">
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:1rem; flex-wrap:wrap; gap:0.75rem;">
                                <div>
                                    <div style="display:flex; align-items:center; gap:0.45rem;">
                                        <span style="width:7px; height:7px; border-radius:50%; background:#2563EB; display:inline-block;"></span>
                                        <h3 style="margin:0; font-size:1.05rem; font-weight:700; color:#111827; letter-spacing:-0.015em;">Sales Trend</h3>
                                        <span style="font-size:0.65rem; font-weight:600; padding:0.12rem 0.42rem; border-radius:999px; background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE;">Analytics</span>
                                    </div>
                                    <p style="margin:0.18rem 0 0 0; font-size:0.76rem; color:#64748B;">Revenue, profit & volume</p>
                                </div>
                                <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                                    <select id="prd-detail-trend-range" class="form-control" style="width:auto; padding:0.3rem 0.65rem; border-radius:8px; font-size:0.78rem; height:32px; font-weight:600; border:1px solid #E5E7EB; background:#FFFFFF; color:#111827;">
                                        <option value="6_MONTHS" ${activeTrendRange === '6_MONTHS' ? 'selected' : ''}>6 Months</option>
                                        <option value="1_YEAR" ${activeTrendRange === '1_YEAR' ? 'selected' : ''}>1 Year</option>
                                        <option value="THIS_WEEK" ${activeTrendRange === 'THIS_WEEK' ? 'selected' : ''}>7 Days</option>
                                        <option value="TODAY" ${activeTrendRange === 'TODAY' ? 'selected' : ''}>Today</option>
                                        <option value="CUSTOM" ${activeTrendRange === 'CUSTOM' ? 'selected' : ''}>Custom...</option>
                                    </select>
                                </div>
                            </div>

                            <!-- Inline Custom Date Range Picker -->
                            <div id="prd-trend-custom-bar" style="display:${activeTrendRange === 'CUSTOM' ? 'flex' : 'none'}; align-items:center; flex-wrap:wrap; gap:0.5rem; margin-bottom:0.9rem; padding:0.55rem 0.7rem; border-radius:9px; background:#F8FAFC; border:1px dashed #CBD5E1;">
                                <label style="font-size:0.72rem; font-weight:600; color:#64748B; display:flex; align-items:center; gap:0.35rem;">
                                    From
                                    <input type="date" id="prd-trend-custom-start" value="${escapeHtml(trendCustomStart || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10))}" style="height:28px; padding:0 0.45rem; border-radius:6px; border:1px solid #E5E7EB; background:#FFFFFF; color:#111827; font-size:0.76rem; font-weight:600;" />
                                </label>
                                <label style="font-size:0.72rem; font-weight:600; color:#64748B; display:flex; align-items:center; gap:0.35rem;">
                                    To
                                    <input type="date" id="prd-trend-custom-end" value="${escapeHtml(trendCustomEnd || new Date().toISOString().slice(0, 10))}" style="height:28px; padding:0 0.45rem; border-radius:6px; border:1px solid #E5E7EB; background:#FFFFFF; color:#111827; font-size:0.76rem; font-weight:600;" />
                                </label>
                                <button type="button" id="prd-trend-custom-apply" style="height:28px; padding:0 0.8rem; border-radius:6px; border:1px solid #52525B; background:#FFFFFF; color:#111827; font-size:0.74rem; font-weight:600; cursor:pointer;">
                                    Apply
                                </button>
                            </div>

                            <div id="prd-trend-card-body">
                                ${renderTrendCardBodyHtml(analytics, activeTrendRange, userRestrictions)}
                            </div>
                        </div>

                        <!-- Invoices Table -->
                        <div class="card" style="padding:0; overflow:hidden; border-radius:14px; background:#FFFFFF; border:1px solid #E5E7EB;">
                            <div style="padding:1.1rem 1.35rem; border-bottom:1px solid #E5E7EB; display:flex; justify-content:space-between; align-items:center;">
                                <div>
                                    <h3 style="margin:0; font-size:1.05rem; font-weight:700; color:#111827; letter-spacing:-0.015em;">Invoices</h3>
                                    <p style="margin:0.15rem 0 0 0; font-size:0.76rem; color:#64748B;">Orders including ${prd.name}</p>
                                </div>
                                <span class="badge" style="background:#F3F4F6; color:#111827; border:1px solid #E5E7EB; font-weight:700; font-size:0.72rem; padding:0.2rem 0.55rem; border-radius:999px;">
                                    ${analytics.invoicesList.length}
                                </span>
                            </div>

                            <div class="table-container">
                                <table style="width:100%; border-collapse:collapse; text-align:left;">
                                    <thead>
                                        <tr style="background:#F8FAFC; border-bottom:1px solid #E5E7EB; color:#64748B; font-size:0.7rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em;">
                                            <th style="padding:0.7rem 1.25rem;">Invoice</th>
                                            <th style="padding:0.7rem;">Date</th>
                                            <th style="padding:0.7rem;">Buyer</th>
                                            <th style="padding:0.7rem; text-align:center;">Qty</th>
                                            <th style="padding:0.7rem;">Total</th>
                                            <th style="padding:0.7rem 1.25rem; text-align:right;"></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${analytics.invoicesList.length === 0 ? `
                                            <tr>
                                                <td colspan="6" style="padding:2rem; text-align:center; color:#64748B; font-size:0.82rem;">
                                                    No invoices yet.
                                                </td>
                                            </tr>
                                        ` : analytics.invoicesList.slice(0, 15).map(item => `
                                            <tr style="border-bottom:1px solid #F1F5F9; font-size:0.84rem;">
                                                <td style="padding:0.75rem 1.25rem;">
                                                    <code style="font-weight:700; color:#111827; font-size:0.8rem; font-family:monospace;">${item.invoice.invoiceNumber || item.invoice.busInvNumber || item.invoice.uniqueId || 'INV'}</code>
                                                </td>
                                                <td style="padding:0.75rem; color:#64748B; font-size:0.8rem;">
                                                    ${item.timestamp ? formatDateByPattern(item.timestamp) : '—'}
                                                </td>
                                                <td style="padding:0.75rem;">
                                                    <span style="font-weight:600; color:#111827;">${item.invoice.customerName || item.invoice.clientName || item.invoice.businessName || 'Buyer'}</span>
                                                </td>
                                                <td style="padding:0.75rem; text-align:center; font-weight:700; color:#111827;">
                                                    ${item.unitsSold}
                                                </td>
                                                <td style="padding:0.75rem; font-weight:700; color:#1D4ED8;">
                                                    ${formatCurrency(item.revenue)}
                                                </td>
                                                <td style="padding:0.75rem 1.25rem; text-align:right;">
                                                    <button type="button" class="btn btn-sm btn-secondary view-inv-from-prd" data-invid="${item.invoice.id}" style="padding:0.22rem 0.6rem; font-size:0.74rem; font-weight:600; border:1px solid #E5E7EB; border-radius:6px; background:#FFFFFF; color:#111827;">
                                                        View
                                                    </button>
                                                </td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                    </div>

                    <!-- RIGHT COLUMN: FAVORITE CUSTOMERS & MARKET DEMAND -->
                    <div style="display:flex; flex-direction:column; gap:1.5rem;">
                        
                        <!-- TOP BUYERS (Black Main Theme, Blue Spend Accent) -->
                        <div class="card" id="prd-favorite-customers-card" style="padding:1.35rem; border-radius:14px; background:#FFFFFF; border:1px solid #E5E7EB;">
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.6rem; margin-bottom:0.8rem; flex-wrap:wrap;">
                                <div>
                                    <h3 style="margin:0; font-size:1.05rem; font-weight:700; color:#111827; letter-spacing:-0.015em; display:flex; align-items:center; gap:6px;">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                                        Top Buyers
                                    </h3>
                                    <p style="margin:0.15rem 0 0 0; font-size:0.76rem; color:#64748B;">Ranked by volume & spend</p>
                                </div>
                                <span id="prd-fav-buyers-count" class="badge" style="background:#F3F4F6; color:#111827; border:1px solid #E5E7EB; font-weight:700; padding:0.2rem 0.55rem; border-radius:999px; font-size:0.72rem;">
                                    ${analytics.topCustomers.filter(c => favCustomerFilter === 'ALL' ? true : (favCustomerFilter === 'CLIENT' ? (c.hasClient || c.type === 'CLIENT') : (c.hasCustomer || c.type === 'CUSTOMER'))).length}
                                </span>
                            </div>

                            <!-- All / Client / Customer Shift Tabs -->
                            <div id="prd-fav-filter-tabs" style="display:inline-flex; align-items:center; gap:3px; padding:3px; margin-bottom:0.85rem; border-radius:9px; background:#F3F4F6; border:1px solid #E5E7EB;">
                                ${[
                                    { id: 'ALL', label: 'All' },
                                    { id: 'CLIENT', label: 'Client' },
                                    { id: 'CUSTOMER', label: 'Customer' }
                                ].map(tab => {
                                    const active = favCustomerFilter === tab.id;
                                    return `
                                        <button type="button" class="prd-fav-filter-btn" data-fav-filter="${tab.id}"
                                            style="padding:0.26rem 0.72rem; border-radius:6px; font-size:0.74rem; font-weight:600; cursor:pointer; border:${active ? '1px solid #52525B' : '1px solid transparent'}; background:${active ? '#FFFFFF' : 'transparent'}; color:${active ? '#111827' : '#64748B'}; box-shadow:${active ? '0 1px 2px rgba(15,23,42,0.05)' : 'none'}; transition:all 140ms ease;">
                                            ${tab.label}
                                        </button>
                                    `;
                                }).join('')}
                            </div>

                            <div id="prd-favorite-customers-list" style="display:flex; flex-direction:column; gap:0.6rem;">
                                ${renderFavoriteCustomersListHtml(analytics.topCustomers, favCustomerFilter)}
                            </div>
                        </div>

                        <!-- MARKET DEMAND & PRICING INTELLIGENCE -->
                        ${(() => {
                            const unitCostVal = Number(prd.price) || 0;
                            const unitSaleVal = Number(prd.salePrice) || 0;
                            const unitMrpVal = Number(prd.mrp) || 0;
                            const unitProfitVal = analytics.unitGrossProfit || 0;
                            const marginPct = Math.round(analytics.unitMarginPercent || 0);
                            const markupPct = unitCostVal > 0 ? Math.round((unitProfitVal / unitCostVal) * 100) : 0;
                            const costSharePct = unitSaleVal > 0 ? Math.max(0, Math.min(100, (unitCostVal / unitSaleVal) * 100)) : 0;
                            const profitSharePct = unitSaleVal > 0 ? Math.max(0, 100 - costSharePct) : 0;
                            const dailyBurn = Math.round(((analytics.monthlyVelocity || 0) / 30) * 100) / 100;
                            const velPct = Math.min(100, Math.round(((analytics.monthlyVelocity || 0) / 30) * 100));
                            const stockDaysNum = String(analytics.stockRunoutDays || '').replace(/[^0-9]/g, '');
                            const parsedDays = stockDaysNum ? Number(stockDaysNum) : null;
                            const coveragePct = parsedDays !== null ? Math.min(100, Math.round((parsedDays / 60) * 100)) : (Number(prd.quantity) > 0 ? 100 : 0);
                            const coverageColor = parsedDays !== null
                                ? (parsedDays <= 7 ? '#DC2626' : (parsedDays <= 21 ? '#D97706' : '#2563EB'))
                                : '#2563EB';
                            const restockCost = analytics.recommendedReorder * unitCostVal;
                            const restockProfit = analytics.recommendedReorder * unitProfitVal;
                            const mrpDiscountPct = (unitMrpVal > unitSaleVal && unitMrpVal > 0)
                                ? Math.round(((unitMrpVal - unitSaleVal) / unitMrpVal) * 100)
                                : 0;
                            const hideCost = Boolean(userRestrictions.cannotSeeCost);
                            const hideProfit = Boolean(userRestrictions.cannotSeeProfit);

                            return `
                        <div class="card" id="prd-market-demand-card" style="padding:1.35rem; border-radius:14px; background:#FFFFFF; border:1px solid #E5E7EB;">
                            <!-- Header -->
                            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.65rem; margin-bottom:0.95rem; flex-wrap:wrap;">
                                <div style="display:flex; align-items:center; gap:0.55rem;">
                                    <div style="width:30px; height:30px; border-radius:8px; background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
                                    </div>
                                    <div>
                                        <h3 style="margin:0; font-size:1.05rem; font-weight:700; color:#111827; letter-spacing:-0.015em;">Demand & Pricing</h3>
                                        <p style="margin:0.1rem 0 0 0; font-size:0.74rem; color:#64748B;">Velocity, coverage & margin</p>
                                    </div>
                                </div>
                                <span class="${analytics.demandBadgeClass}" style="font-size:0.68rem; font-weight:600; padding:0.18rem 0.52rem; border-radius:999px; background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE;">${analytics.demandRating}</span>
                            </div>

                            <div style="display:flex; flex-direction:column; gap:0.85rem;">
                                <!-- 2-Column Velocity & Supply Coverage Gauges -->
                                <div style="display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:0.65rem;">
                                    <!-- Sales Velocity -->
                                    <div style="background:#F8FAFC; padding:0.8rem 0.85rem; border-radius:10px; border:1px dashed #CBD5E1;">
                                        <div style="font-size:0.68rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:#64748B;">Sales Velocity</div>
                                        <div style="font-size:1.15rem; font-weight:800; color:#1D4ED8; margin-top:2px;">
                                            ${analytics.monthlyVelocity} <span style="font-size:0.72rem; font-weight:600; color:#64748B;">u/mo</span>
                                        </div>
                                        <div style="position:relative; height:7px; background:#E2E8F0; border-radius:999px; overflow:hidden; margin-top:0.45rem;">
                                            <div style="width:${velPct}%; height:100%; background:linear-gradient(90deg, #60A5FA 0%, #2563EB 100%); border-radius:999px; transition:width 240ms ease;"></div>
                                        </div>
                                        <div style="display:flex; justify-content:space-between; font-size:0.66rem; color:#64748B; margin-top:0.3rem; font-weight:600;">
                                            <span>~${dailyBurn} u/day</span>
                                            <span>Goal 30u</span>
                                        </div>
                                    </div>

                                    <!-- Supply Coverage -->
                                    <div style="background:#F8FAFC; padding:0.8rem 0.85rem; border-radius:10px; border:1px dashed #CBD5E1;">
                                        <div style="font-size:0.68rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em; color:#64748B;">Supply Coverage</div>
                                        <div style="font-size:1.15rem; font-weight:800; color:${coverageColor}; margin-top:2px;">
                                            ${analytics.stockRunoutDays}
                                        </div>
                                        <div style="position:relative; height:7px; background:#E2E8F0; border-radius:999px; overflow:hidden; margin-top:0.45rem;">
                                            <div style="width:${coveragePct}%; height:100%; background:${coverageColor}; border-radius:999px; transition:width 240ms ease;"></div>
                                        </div>
                                        <div style="display:flex; justify-content:space-between; font-size:0.66rem; color:#64748B; margin-top:0.3rem; font-weight:600;">
                                            <span>${prd.quantity || 0} in stock</span>
                                            <span>60d target</span>
                                        </div>
                                    </div>
                                </div>

                                <!-- Smart Restock Plan -->
                                <div style="background:linear-gradient(135deg, #EFF6FF 0%, #F8FAFC 100%); padding:0.9rem 1rem; border-radius:11px; border:1px dashed #93C5FD;">
                                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem;">
                                        <div>
                                            <div style="font-size:0.68rem; font-weight:800; text-transform:uppercase; letter-spacing:0.04em; color:#1D4ED8;">Smart Restock Plan</div>
                                            <div style="font-size:1.15rem; font-weight:800; color:#17191D; margin-top:2px;">Order +${analytics.recommendedReorder} Units</div>
                                        </div>
                                        <button type="button" id="btn-market-adjust-stock" style="padding:0.28rem 0.65rem; border-radius:7px; border:1px solid #52525B; background:#FFFFFF; color:#111827; font-size:0.72rem; font-weight:600; cursor:pointer; white-space:nowrap;">
                                            Adjust
                                        </button>
                                    </div>
                                    <div style="font-size:0.74rem; color:#475569; margin-top:0.2rem;">Maintains a healthy 45-day supply buffer at current burn rate.</div>
                                    ${(!hideCost || !hideProfit) ? `
                                        <div style="display:flex; gap:0.75rem; flex-wrap:wrap; margin-top:0.6rem; padding-top:0.55rem; border-top:1px dashed #BFDBFE; font-size:0.74rem;">
                                            ${!hideCost ? `<span style="color:#475569;">Est. Cost: <strong style="color:#17191D;">${formatCurrency(restockCost)}</strong></span>` : ''}
                                            ${!hideProfit ? `<span style="color:#475569;">Projected Profit: <strong style="color:#0284C7;">+${formatCurrency(restockProfit)}</strong></span>` : ''}
                                        </div>
                                    ` : ''}
                                </div>

                                <!-- Unit Economics & Margin Split Bar -->
                                <div style="background:#F8FAFC; padding:0.95rem 1rem; border-radius:11px; border:1px dashed #CBD5E1;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.55rem;">
                                        <span style="font-size:0.72rem; font-weight:800; text-transform:uppercase; letter-spacing:0.04em; color:#64748B;">Unit Economics</span>
                                        ${!hideProfit ? `<span style="font-size:0.68rem; font-weight:700; padding:0.12rem 0.45rem; border-radius:999px; background:#EFF6FF; color:#1D4ED8; border:1px solid #BFDBFE;">${marginPct}% margin</span>` : ''}
                                    </div>

                                    ${(!hideCost && !hideProfit && unitSaleVal > 0) ? `
                                        <!-- Stacked Cost vs Profit Visual Bar -->
                                        <div style="display:flex; height:9px; border-radius:999px; overflow:hidden; background:#E2E8F0; margin-bottom:0.35rem;">
                                            <div style="width:${costSharePct.toFixed(1)}%; background:#94A3B8;" title="Cost share: ${Math.round(costSharePct)}%"></div>
                                            <div style="width:${profitSharePct.toFixed(1)}%; background:#2563EB;" title="Margin share: ${Math.round(profitSharePct)}%"></div>
                                        </div>
                                        <div style="display:flex; justify-content:space-between; font-size:0.66rem; font-weight:600; color:#64748B; margin-bottom:0.7rem;">
                                            <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:7px; height:7px; border-radius:50%; background:#94A3B8;"></span>Cost ${Math.round(costSharePct)}%</span>
                                            <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:7px; height:7px; border-radius:50%; background:#2563EB;"></span>Profit ${Math.round(profitSharePct)}%</span>
                                        </div>
                                    ` : ''}

                                    <div style="display:flex; flex-direction:column; gap:0.38rem; font-size:0.82rem;">
                                        <div style="display:flex; justify-content:space-between;">
                                            <span style="color:#64748B;">Unit Cost Price</span>
                                            <strong style="color:#17191D;">${hideCost ? '••••' : formatCurrency(unitCostVal)}</strong>
                                        </div>
                                        <div style="display:flex; justify-content:space-between;">
                                            <span style="color:#64748B;">Unit Selling Price</span>
                                            <strong style="color:#17191D;">${formatCurrency(unitSaleVal)}</strong>
                                        </div>
                                        ${unitMrpVal > 0 ? `
                                            <div style="display:flex; justify-content:space-between; align-items:center;">
                                                <span style="color:#64748B;">MRP (Max Retail)</span>
                                                <span style="display:inline-flex; align-items:center; gap:0.35rem;">
                                                    <strong style="color:#17191D;">${formatCurrency(unitMrpVal)}</strong>
                                                    ${mrpDiscountPct > 0 ? `<span style="font-size:0.64rem; font-weight:700; padding:0.06rem 0.35rem; border-radius:999px; background:#F1F4F8; color:#475569; border:1px solid #CBD5E1;">-${mrpDiscountPct}%</span>` : ''}
                                                </span>
                                            </div>
                                        ` : ''}
                                        <div style="display:flex; justify-content:space-between; align-items:center; padding-top:0.5rem; margin-top:0.2rem; border-top:1px dashed #CBD5E1; font-size:0.86rem;">
                                            <span style="font-weight:800; color:#17191D;">Net Unit Profit</span>
                                            <strong style="color:#1D4ED8;">${hideProfit ? '••••' : `+${formatCurrency(unitProfitVal)} (${markupPct}% markup)`}</strong>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                            `;
                        })()}

                    </div>

                </div>

                <!-- Shelf Life (Product Health) -->
                <div class="card origin-divider-card" style="margin-top:1.25rem; padding:1.35rem; border-radius:14px; background:#FFFFFF; border:1px solid #E5E7EB;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem; padding-bottom:0.65rem; border-bottom:1px solid #E5E7EB; flex-wrap:wrap; gap:0.75rem;">
                        <div style="display:flex; align-items:center; gap:0.55rem;">
                            <div style="width:28px; height:28px; border-radius:7px; background:#F3F4F6; color:#111827; display:flex; align-items:center; justify-content:center; border:1px solid #E5E7EB;">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg>
                            </div>
                            <div>
                                <h3 style="margin:0; font-size:1.05rem; font-weight:700; color:#111827; letter-spacing:-0.015em;">Shelf Life</h3>
                                <p style="margin:0.1rem 0 0 0; font-size:0.75rem; color:#64748B;">MFG to EXP lifecycle</p>
                            </div>
                        </div>
                        <span style="font-size:0.74rem; font-weight:700; padding:0.2rem 0.65rem; border-radius:999px; ${health.badgeStyle}">
                            ${health.statusLabel} (${health.clampedRatio}%)
                        </span>
                    </div>

                    <!-- Progress Bar & Ratio Visualization -->
                    <div style="margin-bottom:1.25rem; background:#FAFAFA; padding:1.15rem; border-radius:12px; border:1px solid #E4E4E7;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem; font-size:0.82rem; font-weight:700;">
                            <span style="color:#71717A;">Shelf Life Consumed</span>
                            <div style="display:flex; align-items:center; gap:0.5rem;">
                                <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${health.barColor || '#10B981'};"></span>
                                <span style="color:#18181B; font-family:monospace; font-size:0.9rem;">${health.clampedRatio}% Ratio</span>
                            </div>
                        </div>
                        
                        <!-- 100% Progress Track with Dynamic Health Color -->
                        <div style="position:relative; width:100%; height:12px; background:#E4E4E7; border-radius:999px; overflow:hidden;">
                            <div style="position:absolute; left:0; top:0; bottom:0; width:${health.clampedRatio}%; background:${health.barColor || '#10B981'}; border-radius:999px; transition:width 0.4s ease, background 0.3s ease;"></div>
                            
                            <!-- Current ratio indicator pin if between 0 and 100 -->
                            <div style="position:absolute; left:${health.clampedRatio}%; top:0; bottom:0; width:2px; background:#FFFFFF; box-shadow:0 0 3px rgba(0,0,0,0.5); transform:translateX(-50%);"></div>
                        </div>

                        <!-- Milestone Scale Legend with Dynamic Indicator -->
                        <div style="display:flex; justify-content:space-between; margin-top:0.6rem; font-size:0.72rem; color:#71717A; font-weight:600; flex-wrap:wrap; gap:0.35rem; position:relative;">
                            <span style="${health.clampedRatio < 30 ? 'color:#047857; font-weight:800;' : ''}">0% (MFG)</span>
                            <span style="${health.clampedRatio >= 30 && health.clampedRatio < 50 ? 'color:#15803D; font-weight:800;' : ''}">30% Excellent</span>
                            <span style="${health.clampedRatio >= 50 && health.clampedRatio < 70 ? 'color:#A16207; font-weight:800;' : ''}">50% Good</span>
                            <span style="${health.clampedRatio >= 70 && health.clampedRatio < 90 ? 'color:#EA580C; font-weight:800;' : ''}">70% Fair</span>
                            <span style="${health.clampedRatio >= 90 && health.clampedRatio < 95 ? 'color:#C2410C; font-weight:800;' : ''}">90% Poor</span>
                            <span style="${health.clampedRatio >= 95 && health.clampedRatio < 100 ? 'color:#B91C1C; font-weight:800;' : ''}">95% Unusable</span>
                            <span style="${health.clampedRatio >= 100 ? 'color:#B91C1C; font-weight:800;' : ''}">100% Expired</span>
                        </div>
                    </div>

                    <!-- 4 Metadata Boxes (MFG, EXP, Total Span, Days Remaining) -->
                    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:0.85rem;">
                        <div style="background:#FAFAFA; padding:0.85rem 1rem; border-radius:10px; border:1px solid #E4E4E7;">
                            <span style="font-size:0.72rem; text-transform:uppercase; font-weight:700; color:#71717A; display:block; margin-bottom:0.25rem;">Manufacturing (MFG):</span>
                            <code style="font-family:monospace; font-size:0.88rem; font-weight:800; color:#18181B;">${health.mfgFormatted}</code>
                        </div>
                        <div style="background:#FAFAFA; padding:0.85rem 1rem; border-radius:10px; border:1px solid #E4E4E7;">
                            <span style="font-size:0.72rem; text-transform:uppercase; font-weight:700; color:#71717A; display:block; margin-bottom:0.25rem;">Expiration (EXP):</span>
                            <code style="font-family:monospace; font-size:0.88rem; font-weight:800; color:#18181B;">${health.expFormatted}</code>
                        </div>
                        <div style="background:#FAFAFA; padding:0.85rem 1rem; border-radius:10px; border:1px solid #E4E4E7;">
                            <span style="font-size:0.72rem; text-transform:uppercase; font-weight:700; color:#71717A; display:block; margin-bottom:0.25rem;">Total Shelf Span:</span>
                            <span style="font-size:0.88rem; font-weight:800; color:#18181B;">${health.totalDays}</span>
                        </div>
                        <div style="background:#FAFAFA; padding:0.85rem 1rem; border-radius:10px; border:1px solid #E4E4E7;">
                            <span style="font-size:0.72rem; text-transform:uppercase; font-weight:700; color:#71717A; display:block; margin-bottom:0.25rem;">Remaining Buffer:</span>
                            <span style="font-size:0.88rem; font-weight:800; color:#18181B;">${health.daysRemaining}</span>
                        </div>
                    </div>

                    <div style="margin-top:0.85rem; padding:0.75rem 1rem; background:#FAFAFA; border-radius:8px; border:1px solid #E4E4E7; font-size:0.82rem; color:#71717A;">
                        <strong style="color:#18181B;">Health Assessment:</strong> ${health.statusDesc}
                    </div>
                </div>

                <!-- Alternative Products -->
                <div class="card" id="prd-alternatives-card" style="margin-top:1.25rem; padding:1.35rem; border-radius:14px; background:#FFFFFF; border:1px solid #E5E7EB;">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:0.75rem; flex-wrap:wrap; margin-bottom:0.9rem; padding-bottom:0.6rem; border-bottom:1px solid #E5E7EB;">
                        <div style="display:flex; align-items:center; gap:0.55rem;">
                            <div style="width:28px; height:28px; border-radius:7px; background:#F3F4F6; color:#111827; display:flex; align-items:center; justify-content:center; border:1px solid #E5E7EB;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>
                            </div>
                            <div>
                                <h3 style="margin:0; font-size:1.05rem; font-weight:700; color:#111827; letter-spacing:-0.015em;">Alternatives</h3>
                                <div style="font-size:0.74rem; color:#64748B;">Linked substitutes</div>
                            </div>
                        </div>
                        <button type="button" id="btn-add-alternative" style="height:31px; padding:0 0.85rem; border-radius:8px; border:1px solid #52525B; background:#FFFFFF; color:#111827; font-size:0.76rem; font-weight:600; cursor:pointer;">
                            + Link
                        </button>
                    </div>
                    <div id="prd-alternatives-list" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(250px, 1fr)); gap:0.75rem;">
                        ${(() => {
                            const rawAlts = Array.isArray(prd.alternative) ? prd.alternative : [];
                            if (rawAlts.length === 0) {
                                return `<div style="grid-column:1 / -1; padding:1.25rem; text-align:center; background:#F4F5F6; border:1px dashed #cbd5e1; border-radius:10px; font-size:0.84rem; color:#64748b;">No alternative products linked yet. Click <strong>Link Alternative</strong> to connect substitutes.</div>`;
                            }
                            return rawAlts.map((alt) => {
                                const altUid = String(alt?.uniqueId || '').trim();
                                if (!altUid) return '';
                                const colorMark = String(alt?.colorMark || '').trim();
                                const tempRange = Number(alt?.temporaryRange || 0);
                                const partner = activeProducts.find((p) => String(p.uniqueId || p.id) === altUid);
                                const pName = partner ? partner.name : `Unlinked ID: ${altUid}`;
                                const pPrice = partner ? formatCurrency(Number(partner.salePrice || partner.price || 0)) : '—';
                                const pStock = partner ? `${Number(partner.quantity || 0)} in stock` : 'Not in current list';
                                const pImg = partner?.imageUri || partner?.image || '';
                                const hasTemp = tempRange > 0;
                                const tempLabel = hasTemp ? formatDateByPattern(tempRange) : 'Permanent';
                                return `
                                    <div class="prd-alt-item" data-alt-uid="${altUid}" style="background:#ffffff; border:1px solid #e4e6e9; border-radius:12px; padding:0.85rem; display:flex; flex-direction:column; gap:0.65rem;">
                                        <div style="display:flex; align-items:center; gap:0.65rem; min-width:0;">
                                            <div style="width:42px; height:42px; border-radius:10px; border:1px solid #e4e6e9; overflow:hidden; flex-shrink:0; background:#F4F5F6; display:flex; align-items:center; justify-content:center; font-weight:800; color:#64748b;">
                                                ${pImg ? `<img src="${pImg}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;">` : (pName.charAt(0) || 'A').toUpperCase()}
                                            </div>
                                            <div style="flex:1; min-width:0;">
                                                <div style="display:flex; align-items:center; gap:0.35rem;">
                                                    ${colorMark ? `<span title="Color mark" style="width:9px; height:9px; border-radius:50%; background:${colorMark}; flex-shrink:0;"></span>` : ''}
                                                    <div style="font-size:0.84rem; font-weight:800; color:#09090b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${pName}</div>
                                                </div>
                                                <div style="font-size:0.74rem; color:#64748b;">${pPrice} · ${pStock}</div>
                                            </div>
                                        </div>
                                        <div style="display:flex; align-items:center; justify-content:space-between; gap:0.4rem; padding-top:0.5rem; border-top:1px solid #eef0f3; flex-wrap:wrap;">
                                            <span style="font-size:0.68rem; font-weight:700; padding:2px 7px; border-radius:999px; background:#F4F5F6; border:1px solid #e4e6e9; color:#334155;">${tempLabel}</span>
                                            <div style="display:flex; gap:0.35rem;">
                                                ${partner ? `<button type="button" class="btn-open-alt" data-alt-uid="${altUid}" style="height:26px; padding:0 0.55rem; border-radius:7px; border:1px solid #e4e6e9; background:#ffffff; color:#09090b; font-size:0.72rem; font-weight:700; cursor:pointer;">Open</button>` : ''}
                                                <button type="button" class="btn-edit-alt-meta" data-alt-uid="${altUid}" style="height:26px; padding:0 0.55rem; border-radius:7px; border:1px solid #e4e6e9; background:#F4F5F6; color:#09090b; font-size:0.72rem; font-weight:700; cursor:pointer;">Mark</button>
                                                <button type="button" class="btn-unlink-alt" data-alt-uid="${altUid}" style="height:26px; padding:0 0.55rem; border-radius:7px; border:1px solid #fecaca; background:#fef2f2; color:#991b1b; font-size:0.72rem; font-weight:700; cursor:pointer;">Unlink</button>
                                            </div>
                                        </div>
                                    </div>
                                `;
                            }).join('');
                        })()}
                    </div>
                </div>

                <!-- Origin Metadata -->
                <div class="card origin-divider-card" style="margin-top:1.25rem; padding:1.35rem; border-radius:14px; background:#FFFFFF; border:1px solid #E5E7EB;">
                    <div style="display:flex; align-items:center; gap:0.55rem; margin-bottom:0.9rem; padding-bottom:0.6rem; border-bottom:1px solid #E5E7EB;">
                        <div style="width:28px; height:28px; border-radius:7px; background:#F3F4F6; color:#111827; display:flex; align-items:center; justify-content:center; border:1px solid #E5E7EB;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                        </div>
                        <h3 style="margin:0; font-size:1.05rem; font-weight:700; color:#111827; letter-spacing:-0.015em;">Origin</h3>
                    </div>
                    <div class="origin-grid" style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:1rem;">
                        <div class="origin-field-box">
                            <span class="origin-label" style="font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#71717A; display:block; margin-bottom:0.25rem;">Product ID:</span>
                            <code class="origin-value" style="font-family:monospace; font-size:0.88rem; font-weight:800; color:#18181B;">${prd.uniqueId || prd.id || 'N/A'}</code>
                        </div>
                        <div class="origin-field-box">
                            <span class="origin-label" style="font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#71717A; display:block; margin-bottom:0.25rem;">Creator ID:</span>
                            <code class="origin-value" style="font-family:monospace; font-size:0.88rem; font-weight:800; color:#18181B;">${prd.creatorId || prd.createdBy || 'System / Admin'}</code>
                        </div>
                        <div class="origin-field-box">
                            <span class="origin-label" style="font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#71717A; display:block; margin-bottom:0.25rem;">Workspace ID:</span>
                            <code class="origin-value" style="font-family:monospace; font-size:0.88rem; font-weight:800; color:#18181B;">${workspaceId || 'Default Workspace'}</code>
                        </div>
                        <div class="origin-field-box">
                            <span class="origin-label" style="font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#71717A; display:block; margin-bottom:0.25rem;">Created at:</span>
                            <span class="origin-value" style="font-size:0.88rem; font-weight:600; color:#18181B;">${formatExactTimestamp(prd.createdAt || prd.timestamp)}</span>
                        </div>
                        ${(prd.updatedAt || prd.updatedTimestamp) && (prd.updatedAt !== prd.createdAt) ? `
                        <div class="origin-field-box">
                            <span class="origin-label" style="font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#71717A; display:block; margin-bottom:0.25rem;">Updated at:</span>
                            <span class="origin-value" style="font-size:0.88rem; font-weight:600; color:#18181B;">${formatExactTimestamp(prd.updatedAt || prd.updatedTimestamp)}</span>
                        </div>
                        ` : ''}
                    </div>
                </div>
            </div>
        `;

        // Attach Detail View Events
        const btnBack = container.querySelector('#btn-back-to-products');

        // Alternative Products Event Handlers (Exact Android AlternativeProduct parity)
        const baseUniqueId = String(prd.uniqueId || prd.id || '').trim();
        const ALT_COLORS = [
            { hex: '', label: 'None' },
            { hex: '#3b82f6', label: 'Blue' },
            { hex: '#10b981', label: 'Green' },
            { hex: '#f59e0b', label: 'Amber' },
            { hex: '#ef4444', label: 'Red' },
            { hex: '#8b5cf6', label: 'Violet' }
        ];

        const persistAlternativeList = async (targetPrd, nextList) => {
            const cleaned = (Array.isArray(nextList) ? nextList : [])
                .filter((a) => a && String(a.uniqueId || '').trim() !== '')
                .map((a) => ({
                    uniqueId: String(a.uniqueId).trim(),
                    colorMark: String(a.colorMark || ''),
                    temporaryRange: Math.max(0, Number(a.temporaryRange || 0))
                }));
            targetPrd.alternative = cleaned;
            const targetId = targetPrd.uniqueId || targetPrd.id;
            await productService.updateProduct(targetId, { alternative: cleaned, updatedTimestamp: Date.now() }).catch(() => null);
        };

        container.querySelectorAll('.btn-open-alt').forEach((b) => {
            b.addEventListener('click', () => {
                const uid = b.getAttribute('data-alt-uid');
                const target = activeProducts.find((p) => String(p.uniqueId || p.id) === uid);
                if (target) renderProductDetailView(target, activeTrendRange);
            });
        });

        const renderAlternativeCardsHtml = () => {
            const rawAlts = Array.isArray(prd.alternative) ? prd.alternative : [];
            if (rawAlts.length === 0) {
                return `<div style="grid-column:1 / -1; padding:1.25rem; text-align:center; background:#F4F5F6; border:1px dashed #cbd5e1; border-radius:10px; font-size:0.84rem; color:#64748b;">No alternative products linked yet. Click <strong>Link Alternative</strong> to connect substitutes.</div>`;
            }
            return rawAlts.map((alt) => {
                const altUid = String(alt?.uniqueId || '').trim();
                if (!altUid) return '';
                const colorMark = String(alt?.colorMark || '').trim();
                const tempRange = Number(alt?.temporaryRange || 0);
                const partner = activeProducts.find((p) => String(p.uniqueId || p.id) === altUid);
                const pName = partner ? partner.name : `Unlinked ID: ${altUid}`;
                const pPrice = partner ? formatCurrency(Number(partner.salePrice || partner.price || 0)) : '—';
                const pStock = partner ? `${Number(partner.quantity || 0)} in stock` : 'Not in current list';
                const pImg = partner?.imageUri || partner?.imageUrl || partner?.image || '';
                const hasTemp = tempRange > 0;
                const tempLabel = hasTemp ? new Date(tempRange).toLocaleDateString() : 'Permanent';
                return `
                    <div class="prd-alt-item" data-alt-uid="${altUid}" style="background:#ffffff; border:1px solid #e4e6e9; border-radius:12px; padding:0.85rem; display:flex; flex-direction:column; gap:0.65rem;">
                        <div style="display:flex; align-items:center; gap:0.65rem; min-width:0;">
                            <div style="width:42px; height:42px; border-radius:10px; border:1px solid #e4e6e9; overflow:hidden; flex-shrink:0; background:#F4F5F6; display:flex; align-items:center; justify-content:center; font-weight:800; color:#64748b;">
                                ${pImg ? `<img src="${escapeHtml(pImg)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;">` : escapeHtml((pName.charAt(0) || 'A').toUpperCase())}
                            </div>
                            <div style="flex:1; min-width:0;">
                                <div style="display:flex; align-items:center; gap:0.35rem;">
                                    ${colorMark ? `<span title="Color mark" style="width:9px; height:9px; border-radius:50%; background:${colorMark}; flex-shrink:0;"></span>` : ''}
                                    <div style="font-size:0.84rem; font-weight:800; color:#09090b; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(pName)}</div>
                                </div>
                                <div style="font-size:0.74rem; color:#64748b;">${pPrice} · ${pStock}</div>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:0.4rem; padding-top:0.5rem; border-top:1px solid #eef0f3; flex-wrap:wrap;">
                            <span style="font-size:0.68rem; font-weight:700; padding:2px 7px; border-radius:999px; background:#F4F5F6; border:1px solid #e4e6e9; color:#334155;">${tempLabel}</span>
                            <div style="display:flex; gap:0.35rem;">
                                ${partner ? `<button type="button" class="btn-open-alt" data-alt-uid="${altUid}" style="height:26px; padding:0 0.55rem; border-radius:7px; border:1px solid #e4e6e9; background:#ffffff; color:#09090b; font-size:0.72rem; font-weight:700; cursor:pointer;">Open</button>` : ''}
                                <button type="button" class="btn-edit-alt-meta" data-alt-uid="${altUid}" style="height:26px; padding:0 0.55rem; border-radius:7px; border:1px solid #e4e6e9; background:#F4F5F6; color:#09090b; font-size:0.72rem; font-weight:700; cursor:pointer;">Mark</button>
                                <button type="button" class="btn-unlink-alt" data-alt-uid="${altUid}" style="height:26px; padding:0 0.55rem; border-radius:7px; border:1px solid #fecaca; background:#fef2f2; color:#991b1b; font-size:0.72rem; font-weight:700; cursor:pointer;">Unlink</button>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');
        };

        const bindAlternativeCardEvents = (scopeEl) => {
            if (!scopeEl) return;
            scopeEl.querySelectorAll('.btn-open-alt').forEach((b) => {
                b.addEventListener('click', () => {
                    const altUid = b.getAttribute('data-alt-uid');
                    const partner = activeProducts.find((p) => String(p.uniqueId || p.id) === altUid);
                    if (partner) renderProductDetailView(partner, activeTrendRange);
                });
            });

            scopeEl.querySelectorAll('.btn-unlink-alt').forEach((b) => {
                b.addEventListener('click', async () => {
                    const altUid = b.getAttribute('data-alt-uid');
                    if (!altUid) return;
                    const partner = activeProducts.find((p) => String(p.uniqueId || p.id) === altUid);
                    const unlinkConfirmed = await confirmItemDeletion({
                        workspaceId: effectiveWsId,
                        currentUser,
                        itemType: 'Linked Product',
                        itemName: partner?.name || altUid,
                        fallbackConfirmMsg: `Unlink alternative product "${partner?.name || altUid}" from "${prd.name}"?`
                    });
                    if (!unlinkConfirmed) return;
                    const nextBase = (Array.isArray(prd.alternative) ? prd.alternative : []).filter((a) => String(a?.uniqueId) !== altUid);
                    await persistAlternativeList(prd, nextBase);
                    if (partner && Array.isArray(partner.alternative)) {
                        const nextPartner = partner.alternative.filter((a) => String(a?.uniqueId) !== baseUniqueId);
                        await persistAlternativeList(partner, nextPartner);
                    }
                    recordAuditLog(effectiveWsId, {
                        action: 'Unlinked alternative product',
                        category: 'Catalog',
                        target: partner?.name || altUid,
                        details: `Removed link from "${prd.name}"`,
                        currentUser
                    }).catch(() => {});
                    showAlert.success('Alternative product unlinked.');
                    rerenderDetailKeepingScroll();
                });
            });

            scopeEl.querySelectorAll('.btn-edit-alt-meta').forEach((b) => {
                b.addEventListener('click', () => {
                    const altUid = b.getAttribute('data-alt-uid');
                    const curList = Array.isArray(prd.alternative) ? prd.alternative : [];
                    const curEntry = curList.find((a) => String(a?.uniqueId) === altUid);
                    if (!curEntry) return;
                    let chosenColor = String(curEntry.colorMark || '');
                    const hasCustomRange = Number(curEntry.temporaryRange || 0) > 0;
                    const existingDateIso = hasCustomRange
                        ? new Date(Number(curEntry.temporaryRange)).toISOString().slice(0, 10)
                        : new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
                    let chosenDays = hasCustomRange ? 'custom' : '0';

                    const modal = document.createElement('div');
                    modal.style.cssText = 'position:fixed; inset:0; z-index:100060; background:rgba(15,23,42,0.42); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:1rem;';
                    modal.innerHTML = `
                        <div style="width:min(400px, 95vw); background:#ffffff; border:1px solid #e4e6e9; border-radius:16px; padding:1.25rem; box-shadow:0 24px 64px rgba(15,23,42,0.22); color:#09090b;">
                            <h4 style="margin:0 0 0.75rem; font-size:1rem; font-weight:800;">Alternative Link Mark</h4>
                            <div style="font-size:0.74rem; font-weight:700; color:#64748b; text-transform:uppercase; margin-bottom:0.4rem;">Color Mark</div>
                            <div style="display:flex; gap:0.45rem; flex-wrap:wrap; margin-bottom:1rem;">
                                ${ALT_COLORS.map((c) => `
                                    <button type="button" class="pl-alt-clr-btn" data-hex="${c.hex}" style="height:30px; padding:0 0.65rem; border-radius:999px; border:1.5px solid ${chosenColor === c.hex ? '#52525b' : '#e4e6e9'}; background:#F1F4F8; font-size:0.72rem; font-weight:700; display:inline-flex; align-items:center; gap:0.35rem; cursor:pointer;">
                                        ${c.hex ? `<span style="width:9px; height:9px; border-radius:50%; background:${c.hex};"></span>` : ''}
                                        ${c.label}
                                    </button>
                                `).join('')}
                            </div>
                            <div style="font-size:0.74rem; font-weight:700; color:#64748b; text-transform:uppercase; margin-bottom:0.35rem;">Link Duration</div>
                            <select id="pl-alt-dur-sel" class="form-control" style="width:100%; height:38px; border-radius:9px; border:1px solid #cbd5e1; margin-bottom:0.75rem;">
                                <option value="0" ${chosenDays === '0' ? 'selected' : ''}>Permanent</option>
                                <option value="7">7 Days</option>
                                <option value="30">30 Days</option>
                                <option value="90">90 Days</option>
                                <option value="custom" ${chosenDays === 'custom' ? 'selected' : ''}>Custom Date...</option>
                            </select>
                            <div id="pl-alt-custom-date-wrap" style="display:${chosenDays === 'custom' ? 'block' : 'none'}; margin-bottom:1rem;">
                                <label for="pl-alt-custom-date" style="display:block; font-size:0.72rem; font-weight:700; color:#64748b; margin-bottom:0.3rem;">Expires On</label>
                                <input type="date" id="pl-alt-custom-date" class="form-control" value="${existingDateIso}" style="width:100%; height:38px; border-radius:9px; border:1px solid #cbd5e1; padding:0 0.65rem; box-sizing:border-box;">
                            </div>
                            <div style="display:flex; justify-content:flex-end; gap:0.5rem;">
                                <button type="button" id="pl-alt-meta-cancel" style="height:36px; padding:0 0.9rem; border-radius:9px; border:1px solid #e4e6e9; background:#ffffff; font-weight:700; cursor:pointer;">Cancel</button>
                                <button type="button" id="pl-alt-meta-save" style="height:36px; padding:0 1rem; border-radius:9px; border:1.5px solid #52525b; background:#F1F4F8; color:#17191d; font-weight:800; cursor:pointer;">Save Mark</button>
                            </div>
                        </div>
                    `;
                    document.body.appendChild(modal);
                    const durSel = modal.querySelector('#pl-alt-dur-sel');
                    const customWrap = modal.querySelector('#pl-alt-custom-date-wrap');
                    const customDateInput = modal.querySelector('#pl-alt-custom-date');
                    durSel?.addEventListener('change', () => {
                        if (customWrap) customWrap.style.display = durSel.value === 'custom' ? 'block' : 'none';
                    });
                    modal.querySelectorAll('.pl-alt-clr-btn').forEach((cb) => {
                        cb.addEventListener('click', () => {
                            chosenColor = cb.getAttribute('data-hex') || '';
                            modal.querySelectorAll('.pl-alt-clr-btn').forEach((x) => x.style.borderColor = (x === cb ? '#52525b' : '#e4e6e9'));
                        });
                    });
                    modal.querySelector('#pl-alt-meta-cancel')?.addEventListener('click', () => modal.remove());
                    modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
                    modal.querySelector('#pl-alt-meta-save')?.addEventListener('click', async () => {
                        let temporaryRange = 0;
                        const durVal = durSel?.value || '0';
                        if (durVal === 'custom') {
                            const rawDate = customDateInput?.value || '';
                            if (!rawDate) {
                                showAlert.warning('Please select a custom expiration date.');
                                return;
                            }
                            const parsed = new Date(rawDate + 'T23:59:59.999').getTime();
                            if (Number.isNaN(parsed)) {
                                showAlert.warning('Invalid custom date selected.');
                                return;
                            }
                            temporaryRange = parsed;
                        } else {
                            const days = Number(durVal || 0);
                            temporaryRange = days > 0 ? Date.now() + days * 86400000 : 0;
                        }
                        const updated = curList.map((a) => String(a?.uniqueId) === altUid ? { ...a, colorMark: chosenColor, temporaryRange } : a);
                        await persistAlternativeList(prd, updated);
                        modal.remove();
                        showAlert.success('Alternative mark updated.');
                        rerenderDetailKeepingScroll();
                    });
                });
            });
        };

        // In-place update: NEVER wipes the detail page DOM or resets scroll position!
        const rerenderDetailKeepingScroll = () => {
            const altListEl = container.querySelector('#prd-alternatives-list');
            if (!altListEl) return;
            altListEl.innerHTML = renderAlternativeCardsHtml();
            bindAlternativeCardEvents(altListEl);
        };

        bindAlternativeCardEvents(container.querySelector('#prd-alternatives-list'));

        container.querySelector('#btn-add-alternative')?.addEventListener('click', () => {
            const linkedSet = new Set((Array.isArray(prd.alternative) ? prd.alternative : []).map((a) => String(a?.uniqueId || '')));
            linkedSet.add(baseUniqueId);

            const modal = document.createElement('div');
            modal.style.cssText = 'position:fixed; inset:0; z-index:100060; background:rgba(15,23,42,0.42); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:1rem;';
            modal.innerHTML = `
                <div style="width:min(520px, 96vw); max-height:86dvh; display:flex; flex-direction:column; background:#ffffff; border:1px solid #e4e6e9; border-radius:16px; box-shadow:0 24px 64px rgba(15,23,42,0.22); overflow:hidden; color:#09090b;">
                    <div style="padding:1rem 1.25rem; border-bottom:1px solid #e4e6e9; display:flex; align-items:center; justify-content:space-between; background:#F4F5F6;">
                        <div>
                            <h4 style="margin:0; font-size:1rem; font-weight:800;">Link Alternative Product</h4>
                            <p style="margin:2px 0 0; font-size:0.76rem; color:#64748b;">Select a substitute for ${prd.name}</p>
                        </div>
                        <button type="button" id="pl-alt-pick-close" style="width:32px; height:32px; border-radius:9px; border:1px solid #cbd5e1; background:#ffffff; font-size:1.1rem; cursor:pointer;">&times;</button>
                    </div>
                    <div style="padding:0.9rem 1.25rem; border-bottom:1px solid #eef0f3;">
                        <input type="text" id="pl-alt-search" placeholder="Search products by name, SKU, or barcode..." style="width:100%; height:40px; padding:0 0.85rem; border-radius:10px; border:1px solid #cbd5e1; font-size:0.86rem; box-sizing:border-box;">
                    </div>
                    <div id="pl-alt-candidates" style="padding:0.75rem 1.25rem; overflow-y:auto; display:flex; flex-direction:column; gap:0.5rem; flex:1;"></div>
                </div>
            `;
            document.body.appendChild(modal);

            const listEl = modal.querySelector('#pl-alt-candidates');
            const searchEl = modal.querySelector('#pl-alt-search');
            const renderCandidates = () => {
                const q = (searchEl?.value || '').trim().toLowerCase();
                const items = activeProducts.filter((p) => {
                    const pid = String(p.uniqueId || p.id || '');
                    if (!pid || linkedSet.has(pid)) return false;
                    if (!q) return true;
                    return String(p.name || '').toLowerCase().includes(q) || String(p.upcCode || '').toLowerCase().includes(q);
                }).slice(0, 40);

                if (items.length === 0) {
                    listEl.innerHTML = `<div style="padding:1.5rem; text-align:center; color:#64748b; font-size:0.84rem;">No matching unlinked products found.</div>`;
                    return;
                }
                listEl.innerHTML = items.map((p) => {
                    const pid = String(p.uniqueId || p.id);
                    const imgSrc = String(p.imageUri || p.imageUrl || p.image || '').trim();
                    const fallbackSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>`;
                    return `
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:0.75rem; padding:0.6rem 0.75rem; border:1px solid #e4e6e9; border-radius:10px;">
                            <div style="display:flex; align-items:center; gap:0.7rem; min-width:0; flex:1;">
                                <div style="width:42px; height:42px; border-radius:9px; background:#F1F4F8; border:1px solid #e5e7eb; overflow:hidden; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                                    ${imgSrc
                                        ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(p.name || 'Product')}" style="width:100%; height:100%; object-fit:cover; display:block;" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';"><span style="display:none; align-items:center; justify-content:center;">${fallbackSvg}</span>`
                                        : fallbackSvg}
                                </div>
                                <div style="min-width:0; flex:1;">
                                    <div style="font-size:0.85rem; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(p.name || 'Unnamed Product')}</div>
                                    <div style="font-size:0.74rem; color:#64748b;">${formatCurrency(Number(p.salePrice || p.price || 0))} · ${Number(p.quantity || 0)} in stock</div>
                                </div>
                            </div>
                            <button type="button" class="btn-pick-alt-now" data-pid="${pid}" style="height:32px; padding:0 0.8rem; border-radius:8px; border:1px solid #cbd5e1; background:#F1F4F8; color:#17191d; font-size:0.76rem; font-weight:700; cursor:pointer; flex-shrink:0;">Link</button>
                        </div>
                    `;
                }).join('');

                listEl.querySelectorAll('.btn-pick-alt-now').forEach((btnPick) => {
                    btnPick.addEventListener('click', async () => {
                        const targetUid = btnPick.getAttribute('data-pid');
                        const partner = activeProducts.find((p) => String(p.uniqueId || p.id) === targetUid);
                        if (!partner) return;
                        btnPick.disabled = true;
                        btnPick.textContent = 'Linking...';

                        const baseList = Array.isArray(prd.alternative) ? [...prd.alternative] : [];
                        if (!baseList.some((a) => String(a?.uniqueId) === targetUid)) {
                            baseList.push({ uniqueId: targetUid, colorMark: '', temporaryRange: 0 });
                        }
                        await persistAlternativeList(prd, baseList);

                        const partnerList = Array.isArray(partner.alternative) ? [...partner.alternative] : [];
                        if (!partnerList.some((a) => String(a?.uniqueId) === baseUniqueId)) {
                            partnerList.push({ uniqueId: baseUniqueId, colorMark: '', temporaryRange: 0 });
                        }
                        await persistAlternativeList(partner, partnerList);

                        modal.remove();
                        showAlert.success(`Linked "${partner.name}" as an alternative.`);
                        rerenderDetailKeepingScroll();
                    });
                });
            };

            searchEl?.addEventListener('input', renderCandidates);
            modal.querySelector('#pl-alt-pick-close')?.addEventListener('click', () => modal.remove());
            modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
            renderCandidates();
        });
        if (btnBack) {
            btnBack.addEventListener('click', () => {
                if (activeProductDetail) {
                    saveScrollPosition('subview:products:detail:' + activeProductDetail.id);
                }
                activeProductDetail = null;
                renderProductMainView();
                restoreScrollPosition('subview:products:list');
            });
        }

        // Keyboard Back Key Handler (Escape, Backspace outside input fields, Alt+ArrowLeft)
        const handleProductDetailBackKey = (e) => {
            if (!container || !container.isConnected || !activeProductDetail) return;
            const tag = document.activeElement?.tagName;
            const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable;
            const isBackKey = e.key === 'Escape' || ((e.key === 'Backspace' || (e.altKey && e.key === 'ArrowLeft')) && !isTyping);
            if (isBackKey) {
                e.preventDefault();
                const backBtn = container.querySelector('#btn-back-to-products');
                if (backBtn) backBtn.click();
            }
        };
        window.removeEventListener('keydown', container.__prdDetailKeyHandler);
        container.__prdDetailKeyHandler = handleProductDetailBackKey;
        window.addEventListener('keydown', handleProductDetailBackKey);

        // Trend range change (in-place update, zero scroll reset!)
        const trendSelect = container.querySelector('#prd-detail-trend-range');
        const customBar = container.querySelector('#prd-trend-custom-bar');
        const customStartInput = container.querySelector('#prd-trend-custom-start');
        const customEndInput = container.querySelector('#prd-trend-custom-end');
        const customApplyBtn = container.querySelector('#prd-trend-custom-apply');
        const trendBodyEl = container.querySelector('#prd-trend-card-body');

        const refreshTrendInPlace = (nextRange) => {
            activeDetailTrendRange = nextRange;
            if (!trendBodyEl) return;
            const updatedAnalytics = calculateProductAnalytics(prd, nextRange);
            trendBodyEl.innerHTML = renderTrendCardBodyHtml(updatedAnalytics, nextRange, userRestrictions);
            bindTrendBodyInteractions(prd, userRestrictions);
        };

        if (trendSelect) {
            trendSelect.addEventListener('change', (e) => {
                const val = e.target.value;
                if (val === 'CUSTOM') {
                    if (customBar) customBar.style.display = 'flex';
                    if (customStartInput && !trendCustomStart) trendCustomStart = customStartInput.value;
                    if (customEndInput && !trendCustomEnd) trendCustomEnd = customEndInput.value;
                    refreshTrendInPlace('CUSTOM');
                } else {
                    if (customBar) customBar.style.display = 'none';
                    refreshTrendInPlace(val);
                }
            });
        }

        if (customApplyBtn) {
            customApplyBtn.addEventListener('click', () => {
                const s = customStartInput?.value || '';
                const e = customEndInput?.value || '';
                if (!s || !e) {
                    showAlert.error('Please select both start and end dates.');
                    return;
                }
                trendCustomStart = s;
                trendCustomEnd = e;
                if (trendSelect) trendSelect.value = 'CUSTOM';
                refreshTrendInPlace('CUSTOM');
            });
        }

        // Market Demand & Pricing quick Adjust Stock button -> reuse existing header handler
        const btnMarketAdjustStock = container.querySelector('#btn-market-adjust-stock');
        if (btnMarketAdjustStock) {
            btnMarketAdjustStock.addEventListener('click', () => {
                const headerAdjust = container.querySelector('#btn-detail-adjust-stock');
                if (headerAdjust) headerAdjust.click();
            });
        }

        // Initial binding for series toggles & hover tooltip
        bindTrendBodyInteractions(prd, userRestrictions);

        // Favorite Customers All / Client / Customer in-place shift
        const favListEl = container.querySelector('#prd-favorite-customers-list');
        const favCountEl = container.querySelector('#prd-fav-buyers-count');
        const favFilterBtns = container.querySelectorAll('.prd-fav-filter-btn');
        favFilterBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const nextFilter = btn.dataset.favFilter || 'ALL';
                favCustomerFilter = nextFilter;
                favFilterBtns.forEach(b => {
                    const isActive = (b.dataset.favFilter || 'ALL') === nextFilter;
                    b.style.border = isActive ? '1px solid #52525B' : '1px solid transparent';
                    b.style.background = isActive ? '#FFFFFF' : 'transparent';
                    b.style.color = isActive ? '#111827' : '#64748B';
                    b.style.boxShadow = isActive ? '0 1px 2px rgba(15,23,42,0.05)' : 'none';
                });
                const filteredList = (analytics.topCustomers || []).filter(c => {
                    if (nextFilter === 'CLIENT') return Boolean(c.hasClient || c.type === 'CLIENT');
                    if (nextFilter === 'CUSTOMER') return Boolean(c.hasCustomer || c.type === 'CUSTOMER');
                    return true;
                });
                if (favCountEl) favCountEl.textContent = `${filteredList.length}`;
                if (favListEl) favListEl.innerHTML = renderFavoriteCustomersListHtml(analytics.topCustomers, nextFilter);
            });
        });

        // Edit Product from Detail View
        const btnEditDetail = container.querySelector('#btn-detail-edit');
        if (btnEditDetail) {
            btnEditDetail.addEventListener('click', () => {
                activeProductDetail = null;
                renderProductMainView();
                // Trigger edit form
                setTimeout(() => {
                    const editBtn = container.querySelector(`.edit-prd[data-id="${prd.id}"]`);
                    if (editBtn) editBtn.click();
                }, 50);
            });
        }

        // Schema Analyze from Detail View
        const btnSchemaAnalyze = container.querySelector('#btn-detail-schema-analyze');
        if (btnSchemaAnalyze) {
            btnSchemaAnalyze.addEventListener('click', () => {
                window.location.hash = `#/schema-analyzer/products?id=${prd.id || prd.uniqueId}`;
            });
        }

        // Duplicate Product from Detail View
        const btnDupDetail = container.querySelector('#btn-detail-duplicate');
        if (btnDupDetail) {
            btnDupDetail.addEventListener('click', async () => {
                if (await showAlert.confirm(`Duplicate ${prd.name}?`)) {
                    try {
                        await productService.duplicateProduct(prd, currentUser.uid);
                        showAlert.success('Product duplicated');
                        await loadData();
                        activeProductDetail = null;
                        renderProductMainView();
                    } catch (err) {
                        showAlert.error(err.message);
                    }
                }
            });
        }

        // Adjust Stock (Interactive modal prompt)
        const btnAdjustStock = container.querySelector('#btn-detail-adjust-stock');
        if (btnAdjustStock) {
            btnAdjustStock.addEventListener('click', async () => {
                const inputVal = await showAlert.prompt({
                    title: 'Adjust Stock Quantity',
                    message: `Set total inventory stock for <strong>${prd.name}</strong>:`,
                    defaultValue: prd.quantity || 0,
                    inputType: 'number',
                    confirmText: 'Update Stock',
                    min: 0
                });
                if (inputVal !== null && inputVal.trim() !== '') {
                    const newQty = parseInt(inputVal, 10);
                    if (!isNaN(newQty) && newQty >= 0) {
                        try {
                            await productService.updateProduct(prd.id, { quantity: newQty });
                            prd.quantity = newQty;
                            showAlert.success(`Stock updated to ${newQty} units`);
                            renderProductDetailView(prd, activeTrendRange);
                        } catch (err) {
                            showAlert.error(err.message || 'Failed to update stock');
                        }
                    } else {
                        showAlert.error('Please enter a valid positive integer.');
                    }
                }
            });
        }

        // 1-Click Photo Upload directly from detail hero + Drag & Drop
        const imgInput = container.querySelector('#detail-img-file-input');
        const detailAvatarWrap = container.querySelector('#detail-prd-avatar')?.parentElement || container.querySelector('#detail-prd-avatar-placeholder')?.parentElement;

        const handleDetailImageUpload = async (file) => {
            if (!file || !file.type.startsWith('image/')) {
                showAlert.error('Please drop or select a valid image file (PNG, JPG, WEBP).');
                return;
            }
            try {
                showAlert.info('Uploading product photo...');
                const url = await storageService.uploadImage(file, workspaceId);
                await productService.updateProduct(prd.id, { imageUri: url });
                prd.imageUri = url;
                showAlert.success('Photo updated successfully!');
                renderProductDetailView(prd);
            } catch (err) {
                showAlert.error('Image upload failed: ' + err.message);
            }
        };

        if (imgInput) {
            imgInput.addEventListener('change', async (e) => {
                const file = e.target.files && e.target.files[0];
                if (file) {
                    await handleDetailImageUpload(file);
                }
            });
        }

        if (detailAvatarWrap) {
            detailAvatarWrap.style.cursor = 'pointer';
            detailAvatarWrap.setAttribute('title', 'Click or Drag & Drop to update photo');

            ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(evtName => {
                detailAvatarWrap.addEventListener(evtName, (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                });
            });

            ['dragenter', 'dragover'].forEach(evtName => {
                detailAvatarWrap.addEventListener(evtName, () => {
                    detailAvatarWrap.style.transform = 'scale(1.04)';
                    detailAvatarWrap.style.outline = '3px dashed #18181B';
                    detailAvatarWrap.style.outlineOffset = '2px';
                });
            });

            ['dragleave', 'drop'].forEach(evtName => {
                detailAvatarWrap.addEventListener(evtName, () => {
                    detailAvatarWrap.style.transform = 'scale(1)';
                    detailAvatarWrap.style.outline = 'none';
                });
            });

            detailAvatarWrap.addEventListener('drop', async (e) => {
                const dt = e.dataTransfer;
                if (dt && dt.files && dt.files.length > 0) {
                    await handleDetailImageUpload(dt.files[0]);
                }
            });
        }

        // View Invoice from product history
        container.querySelectorAll('.view-inv-from-prd').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const invId = e.target.getAttribute('data-invid');
                const matchedInv = allInvoices.find(i => i.id === invId);
                if (matchedInv) {
                    openInvoiceViewerModal(matchedInv);
                }
            });
        });

        // Sectional Scroll: restore or reset detail view scroll
        restoreScrollPosition('subview:products:detail:' + prd.id, 0);
    };

    // Dedicated Product Editor Screen Controls (Totally custom alone screen)
    const showProductEditorView = () => {
        saveScrollPosition('subview:products:list');
        const formContainer = container.querySelector('#product-form-container');
        const headerContainer = container.querySelector('.prd-header-container');
        const kpiGrid = container.querySelector('.prd-kpi-grid');
        const uxKpiRibbon = container.querySelector('#prd-ux-kpi-ribbon');
        const listContainer = container.querySelector('#product-list-container');
        if (headerContainer) headerContainer.style.display = 'none';
        if (kpiGrid) kpiGrid.style.display = 'none';
        if (uxKpiRibbon) uxKpiRibbon.style.display = 'none';
        if (listContainer) listContainer.style.display = 'none';
        if (formContainer) {
            formContainer.style.display = 'block';
            resetScrollToTop();
        }
    };

    const hideProductEditorView = () => {
        const formContainer = container.querySelector('#product-form-container');
        const headerContainer = container.querySelector('.prd-header-container');
        const kpiGrid = container.querySelector('.prd-kpi-grid');
        const uxKpiRibbon = container.querySelector('#prd-ux-kpi-ribbon');
        const listContainer = container.querySelector('#product-list-container');
        if (formContainer) formContainer.style.display = 'none';
        if (headerContainer) headerContainer.style.display = 'flex';
        if (kpiGrid) kpiGrid.style.display = 'grid';
        if (uxKpiRibbon) uxKpiRibbon.style.display = '';
        if (listContainer) listContainer.style.display = 'block';
        restoreScrollPosition('subview:products:list');
    };

    // Main Product View Layout (List + Form + Modals)
    function renderProductMainView() {
        const userRestrictions = getUserRestrictions();
        container.innerHTML = `
            <!-- Image 3: Modern Products Header -->
            <div class="prd-header-container">
                <div style="display:flex; align-items:center; gap:1rem;">
                    <div>
                        <h1 style="margin:0 0 0.2rem 0; font-size:1.6rem; font-weight:800; color:var(--text-primary); letter-spacing:-0.02em;">Products</h1>
                        <p style="margin:0; font-size:0.86rem; color:var(--text-secondary);">Manage, organize, and track your workspace product catalog.</p>
                    </div>
                </div>

                <div style="display:flex; gap:0.65rem; align-items:center; flex-wrap:wrap;">
                    ${userRestrictions.disableAdd ? '' : `
                    <button id="btn-market-inserter" class="btn btn-secondary" style="display:flex; align-items:center; gap:0.45rem; font-weight:700; font-size:0.85rem; padding:0.6rem 1rem; border-radius:10px; border:1px solid var(--border-color); background:var(--surface-50); color:var(--text-primary);" title="Open Market Inserter spreadsheet grid">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 3h18v18H3z"></path><path d="M3 9h18"></path><path d="M3 15h18"></path><path d="M9 3v18"></path><path d="M15 3v18"></path></svg>
                        Market Inserter
                    </button>
                    <button id="btn-import-excel" class="btn btn-secondary" style="display:flex; align-items:center; gap:0.45rem; font-weight:700; font-size:0.85rem; padding:0.6rem 1rem; border-radius:10px; border:1px solid var(--border-color); background:var(--surface-50); color:var(--text-primary);">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="8" y1="13" x2="16" y2="13"></line><line x1="8" y1="17" x2="16" y2="17"></line></svg>
                        Import Excel
                    </button>
                    `}
                    <button id="btn-export-products" class="btn btn-secondary" style="display:flex; align-items:center; gap:0.45rem; font-weight:700; font-size:0.85rem; padding:0.6rem 1rem; border-radius:10px; border:1px solid var(--border-color); background:var(--surface-50); color:var(--text-primary);">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                        Export
                    </button>
                    ${userRestrictions.disableAdd ? '' : `
                    <button id="btn-add-product" class="btn btn-primary" style="display:flex; align-items:center; gap:0.45rem; font-weight:700; font-size:0.88rem; padding:0.6rem 1.25rem; border-radius:10px; white-space:nowrap;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                        Add Product
                    </button>
                    `}
                </div>
            </div>

            <!-- Image 3: 2 KPI Cards Row (Total Products & Categories) -->
            <div class="prd-kpi-grid">
                <!-- Card 1: Total Products -->
                <div class="prd-kpi-card">
                    <div>
                        <div style="font-size:0.78rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.04em;">Total Products</div>
                        <div style="font-size:1.85rem; font-weight:800; color:var(--text-primary); margin-top:0.15rem; line-height:1.15;" id="kpi-total-products">${activeProducts.length}</div>
                        <div style="font-size:0.75rem; color:var(--text-primary); font-weight:700; margin-top:0.35rem; display:flex; align-items:center; gap:4px;">
                            <span style="width:6px; height:6px; border-radius:50%; background:#10b981;"></span> Active in catalog
                        </div>
                    </div>
                    <div class="prd-kpi-icon" style="background:var(--surface-100); color:var(--text-primary); border:1px solid var(--border-color);">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                    </div>
                </div>

                <!-- Card 2: Categories -->
                <div class="prd-kpi-card" onclick="if(window.navigateToRoute){window.navigateToRoute('/categories')}else{window.location.hash='#/categories'}" style="cursor:pointer;">
                    <div>
                        <div style="font-size:0.78rem; font-weight:700; color:var(--text-muted); text-transform:uppercase; letter-spacing:0.04em;">Categories</div>
                        <div style="font-size:1.85rem; font-weight:800; color:var(--text-primary); margin-top:0.15rem; line-height:1.15;" id="kpi-total-categories">${categoriesList.length}</div>
                        <div style="font-size:0.75rem; color:var(--text-secondary); font-weight:700; margin-top:0.35rem; display:flex; align-items:center; gap:4px;">
                            <span style="width:6px; height:6px; border-radius:50%; background:currentColor;"></span> Organized groups
                        </div>
                    </div>
                    <div class="prd-kpi-icon" style="background:var(--surface-100); color:var(--text-primary); border:1px solid var(--border-color);">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
                    </div>
                </div>
            </div>

            <!-- CUSTOM CATEGORY MODAL -->
            <div id="quick-category-modal" style="display:none; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(15,23,42,0.6); backdrop-filter:blur(4px); z-index:9999; align-items:center; justify-content:center; padding:1rem;">
                <div class="card" style="background:var(--bg-card); width:100%; max-width:420px; padding:1.75rem; border-radius:var(--radius-card); border:1px solid var(--border-color); box-shadow:var(--shadow-elevated);">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem;">
                        <div style="display:flex; align-items:center; gap:0.5rem;">
                            <div style="width:32px; height:32px; border-radius:8px; background:var(--primary-subtle); display:flex; align-items:center; justify-content:center; color:var(--primary);">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M4 9h16"></path><path d="M4 15h16"></path><path d="M10 3L8 21"></path><path d="M16 3l-2 18"></path></svg>
                            </div>
                            <h3 style="margin:0; font-size:1.1rem; font-weight:700; color:var(--text-primary);">New Category</h3>
                        </div>
                        <button type="button" id="quick-cat-close-btn" style="background:none; border:none; color:var(--text-muted); cursor:pointer; font-size:1.3rem; line-height:1;">&times;</button>
                    </div>

                    <div style="display:flex; flex-direction:column; gap:1.1rem;">
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Category Name <span style="color:var(--danger)">*</span></label>
                            <input type="text" id="quick-cat-name" class="form-control" style="width:100%; padding:0.6rem 0.75rem;" placeholder="e.g. Beverages, Bakery, Electronics">
                        </div>
                        <div>
                            <label style="display:block; font-size:0.82rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Category Tag Color</label>
                            <div style="display:flex; gap:0.6rem; align-items:center;">
                                <input type="color" id="quick-cat-color" value="#18181B" class="form-control" style="width:48px; height:38px; padding:2px; border-radius:6px; cursor:pointer;">
                                <div style="display:flex; gap:0.3rem; flex-wrap:wrap;">
                                    <span class="quick-color-preset" data-color="#18181B" style="width:22px; height:22px; border-radius:50%; background:#18181B; cursor:pointer; display:inline-block; border:1px solid rgba(0,0,0,0.1);"></span>
                                    <span class="quick-color-preset" data-color="#10b981" style="width:22px; height:22px; border-radius:50%; background:#10b981; cursor:pointer; display:inline-block; border:1px solid rgba(0,0,0,0.1);"></span>
                                    <span class="quick-color-preset" data-color="#3b82f6" style="width:22px; height:22px; border-radius:50%; background:#3b82f6; cursor:pointer; display:inline-block; border:1px solid rgba(0,0,0,0.1);"></span>
                                    <span class="quick-color-preset" data-color="#f59e0b" style="width:22px; height:22px; border-radius:50%; background:#f59e0b; cursor:pointer; display:inline-block; border:1px solid rgba(0,0,0,0.1);"></span>
                                    <span class="quick-color-preset" data-color="#8b5cf6" style="width:22px; height:22px; border-radius:50%; background:#8b5cf6; cursor:pointer; display:inline-block; border:1px solid rgba(0,0,0,0.1);"></span>
                                    <span class="quick-color-preset" data-color="#06b6d4" style="width:22px; height:22px; border-radius:50%; background:#06b6d4; cursor:pointer; display:inline-block; border:1px solid rgba(0,0,0,0.1);"></span>
                                </div>
                            </div>
                        </div>
                        <div style="display:flex; gap:0.75rem; margin-top:0.5rem;">
                            <button type="button" id="quick-cat-cancel-btn" class="btn btn-secondary" style="flex:1; padding:0.55rem;">Cancel</button>
                            <button type="button" id="quick-cat-save-btn" class="btn btn-primary" style="flex:1; padding:0.55rem; font-weight:700;">Save Category</button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- PRODUCT FORM CONTAINER -->
            <div id="product-form-container" class="prd-form-wrapper" style="display:none;">
                <!-- Form Top Header Bar -->
                <div class="prd-form-header-bar">
                    <div style="display:flex; align-items:center; gap:0.75rem;">
                        <div id="prd-form-header-logo-box" class="prd-header-logo-box" title="Product Photo / Icon">
                            <img id="prd-header-logo-img" src="" alt="Product Logo" style="display:none; width:100%; height:100%; object-fit:cover;">
                            <svg id="prd-header-logo-svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" style="color:#fff;">
                                <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
                                <polyline points="2 17 12 22 22 17"></polyline>
                                <polyline points="2 12 12 17 22 12"></polyline>
                            </svg>
                        </div>
                        <div>
                            <div style="display:flex; align-items:center; gap:0.5rem;">
                                <span class="badge" id="prd-form-badge" style="background:#F4F4F5; color:#18181B; border:1px solid #E4E4E7; font-size:0.72rem; font-weight:700; text-transform:uppercase; letter-spacing:0.04em;">New Catalog Entry</span>
                                <h3 id="prd-form-title" style="margin:0; font-size:1.25rem; font-weight:700; color:var(--text-primary);">Add New Product</h3>
                            </div>
                            <p style="margin:0; font-size:0.83rem; color:var(--text-secondary);">Configure pricing parameters, live profit margins, barcode & inventory stock</p>
                        </div>
                    </div>
                    <div style="display:flex; gap:0.6rem; align-items:center;">
                        <button type="button" class="btn btn-secondary prd-cancel-trigger" style="display:inline-flex; align-items:center; gap:0.45rem; font-weight:700; font-size:0.88rem; padding:0.5rem 1.1rem; border-radius:10px; border:1.5px solid #cbd5e1; background:#ffffff; color:#0f172a;">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
                            Back to Products
                        </button>
                    </div>
                </div>

                <form id="product-form" novalidate>
                    <input type="hidden" id="prd-id">
                    
                    <div class="prd-form-grid">
                        <!-- Left Column: Core Product Info, Pricing & Inventory -->
                        <div class="prd-form-main-col">
                            <!-- Card 1: Basic Info -->
                            <div class="prd-card-section">
                                <div class="prd-card-title">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
                                    <span>Product Information</span>
                                </div>
                                
                                <div style="display:grid; grid-template-columns: 2fr 1fr; gap:1rem; margin-bottom: 1rem;">
                                    <div>
                                        <label style="display:block; font-size:0.82rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Product Name <span style="color:var(--danger)">*</span></label>
                                        <input type="text" id="prd-name" required class="form-control" style="width:100%; padding:0.6rem 0.75rem; font-weight:500;" placeholder="e.g. Arabica Dark Roast Coffee Beans">
                                    </div>
                                    <div>
                                        <label style="display:block; font-size:0.82rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Size / Packaging</label>
                                        <input type="text" id="prd-size" class="form-control" style="width:100%; padding:0.6rem 0.75rem;" placeholder="e.g. 500g, 1L, 12-Pack">
                                    </div>
                                </div>

                                <!-- Row 2: Category (Dedicated Individual Row) -->
                                <div style="margin-bottom: 1rem;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.35rem;">
                                        <label style="font-size:0.82rem; font-weight:600; color:var(--text-primary); margin:0;">Category <span style="color:var(--danger)">*</span></label>
                                        <div id="prd-cat-chip-preview" style="display:none; align-items:center; gap:5px; font-size:0.75rem; font-weight:700; padding:0.15rem 0.6rem; border-radius:999px; background:#ECFDF5; border:1px solid #A7F3D0;">
                                            <span id="prd-cat-chip-dot" style="width:8px; height:8px; border-radius:50%; background:#10B981; display:inline-block;"></span>
                                            <span id="prd-cat-chip-name" style="color:#065F46;">Category</span>
                                        </div>
                                    </div>
                                    <div style="display:flex; gap:0.4rem;">
                                        <select id="prd-category" required class="form-control" style="flex:1; padding:0.6rem 0.75rem;">
                                            <option value="">Select Category</option>
                                        </select>
                                        <button type="button" id="btn-quick-cat" class="btn btn-secondary" style="padding:0.6rem 0.85rem; font-weight:700;" title="Create New Category">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                                        </button>
                                    </div>
                                </div>

                                <!-- Row 3: UPC / Product Code (Dedicated Individual Row with Full Action Suite) -->
                                <div style="margin-bottom: 1rem;">
                                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.35rem; flex-wrap:wrap; gap:4px;">
                                        <div style="display:flex; align-items:center; gap:6px;">
                                            <label style="font-size:0.82rem; font-weight:600; color:var(--text-primary); margin:0;">UPC / Product Code</label>
                                            <span id="prd-generator-name-tag" style="font-size:0.68rem; font-weight:700; color:#71717A; background:#FAFAFA; border:1px solid #E4E4E7; border-radius:4px; padding:0.1rem 0.4rem; display:inline-flex; align-items:center; gap:3px;">
                                                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                                                <span id="prd-current-tmpl-label">Standard Product Code</span>
                                            </span>
                                        </div>
                                        <span id="prd-code-status-pill" style="font-size:0.7rem; font-weight:700; padding:0.1rem 0.45rem; border-radius:999px; background:#F4F4F5; color:#18181B; border:1px solid #E4E4E7;">Unique Code</span>
                                    </div>
                                    <div style="display:flex; gap:0.4rem; flex-wrap:nowrap;">
                                        <input type="text" id="prd-upc" class="form-control" style="flex:1; padding:0.6rem 0.75rem; font-family:monospace; font-weight:700;" placeholder="e.g. 8908796598438">
                                        <button type="button" id="btn-scan-main-upc" class="btn btn-secondary" style="padding:0.6rem 0.75rem; font-size:0.75rem; font-weight:700; white-space:nowrap; display:flex; align-items:center; gap:4px;" title="Scan Barcode with Camera or Handheld Laser">
                                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 7V5a2 2 0 0 1 2-2h2"></path><path d="M17 3h2a2 2 0 0 1 2 2v2"></path><path d="M21 17v2a2 2 0 0 1-2 2h-2"></path><path d="M7 21H5a2 2 0 0 1-2-2v-2"></path><line x1="7" y1="12" x2="17" y2="12"></line></svg>
                                            Scan
                                        </button>
                                        <button type="button" id="btn-generate-upc" class="btn btn-secondary" style="padding:0.6rem 0.75rem; font-size:0.75rem; font-weight:700; white-space:nowrap; display:flex; align-items:center; gap:4px;" title="Auto-Generate Using Workspace Template">
                                            <svg class="gen-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 5v14"></path><path d="M8 5v14"></path><path d="M12 5v14"></path><path d="M17 5v14"></path><path d="M21 5v14"></path></svg>
                                            <span class="gen-text">Auto Gen</span>
                                        </button>
                                        <button type="button" id="btn-code-assistant" class="btn btn-secondary" style="padding:0.6rem 0.75rem; font-size:0.75rem; font-weight:700; white-space:nowrap; display:flex; align-items:center; gap:3px;" title="Choose Code Template or Configure Options">
                                            Templates &darr;
                                        </button>
                                    </div>
                                </div>

                                <div>
                                    <label style="display:block; font-size:0.82rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Internal Notes / Description</label>
                                    <textarea id="prd-note" rows="2" class="form-control" style="width:100%; padding:0.55rem 0.75rem; font-size:0.85rem; resize:vertical;" placeholder="Optional supplier notes, SKU identifiers, shelf location, or batch notes..."></textarea>
                                </div>
                            </div>

                            <!-- Card 2: Pricing, Cost & Margins -->
                            <div class="prd-card-section">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 1rem; padding-bottom: 0.5rem; border-bottom: 1px solid var(--border-color); flex-wrap:wrap; gap:0.5rem;">
                                    <div class="prd-card-title" style="margin:0; padding:0; border:none;">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                                        <span>Pricing & Profit Margins</span>
                                    </div>
                                    <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;">
                                        <span style="font-size:0.72rem; color:var(--text-muted); font-weight:600;">Markup Presets:</span>
                                        <span class="prd-quick-chip" data-markup="15">+15%</span>
                                        <span class="prd-quick-chip" data-markup="25">+25%</span>
                                        <span class="prd-quick-chip" data-markup="35">+35%</span>
                                        <span class="prd-quick-chip" data-markup="50">+50%</span>
                                        <span class="prd-quick-chip" data-markup="100">2x (100%)</span>
                                    </div>
                                </div>

                                <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap:1rem;">
                                    <div>
                                        <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Cost Price (COGS)</label>
                                        <div style="position:relative;">
                                            <input type="number" id="prd-cost-price" step="0.01" min="0" class="form-control prd-calc-trigger" style="width:100%; padding:0.6rem 0.75rem; font-weight:600;" placeholder="0.00">
                                        </div>
                                        <small style="color:var(--text-muted); font-size:0.72rem;">Unit purchase cost</small>
                                    </div>
                                    <div>
                                        <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Sale Price <span style="color:var(--danger)">*</span></label>
                                        <div style="position:relative;">
                                            <input type="number" id="prd-sale-price" step="0.01" min="0" required class="form-control prd-calc-trigger" style="width:100%; padding:0.6rem 0.75rem; font-weight:700; color:var(--primary); border-color:rgba(225,29,72,0.4);" placeholder="0.00">
                                        </div>
                                        <small style="color:var(--text-muted); font-size:0.72rem;">Customer retail price</small>
                                    </div>
                                    <div>
                                        <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Base / Floor Price</label>
                                        <input type="number" id="prd-base-price" step="0.01" min="0" class="form-control" style="width:100%; padding:0.6rem 0.75rem;" placeholder="0.00">
                                        <small style="color:var(--text-muted); font-size:0.72rem;">Minimum wholesale</small>
                                    </div>
                                    <div>
                                        <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">MRP (Max Retail)</label>
                                        <input type="number" id="prd-mrp" step="0.01" min="0" class="form-control prd-calc-trigger" style="width:100%; padding:0.6rem 0.75rem;" placeholder="0.00">
                                        <small style="color:var(--text-muted); font-size:0.72rem;">Printed box MRP</small>
                                    </div>
                                </div>
                            </div>

                            <!-- Card 3: Inventory & Dates -->
                            <div class="prd-card-section">
                                <div class="prd-card-title">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>
                                    <span>Inventory & Stock Life</span>
                                </div>

                                <div style="display:grid; grid-template-columns: 1.3fr 1fr 1fr; gap:1rem; align-items:start;">
                                    <div>
                                        <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Stock On Hand <span style="color:var(--danger)">*</span></label>
                                        <div style="display:flex; gap:0.4rem; align-items:center;">
                                            <input type="number" id="prd-qty" value="0" min="0" required class="form-control prd-calc-trigger" style="width:100%; padding:0.6rem 0.75rem; font-weight:700;">
                                        </div>
                                        <div style="display:flex; gap:0.25rem; margin-top:0.4rem; flex-wrap:wrap;">
                                            <button type="button" class="prd-stepper-btn" data-step="-5">-5</button>
                                            <button type="button" class="prd-stepper-btn" data-step="-1">-1</button>
                                            <button type="button" class="prd-stepper-btn" data-step="1">+1</button>
                                            <button type="button" class="prd-stepper-btn" data-step="5">+5</button>
                                            <button type="button" class="prd-stepper-btn" data-step="10">+10</button>
                                            <button type="button" class="prd-stepper-btn" data-step="50">+50</button>
                                        </div>
                                    </div>
                                    <div>
                                        <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Mfg Date</label>
                                        <div style="position:relative; display:flex; align-items:center;">
                                            <input type="text" id="prd-mfg-date" class="form-control" placeholder="DD-MM-YYYY" style="width:100%; padding:0.55rem 2.2rem 0.55rem 0.65rem; font-size:0.82rem; font-family:monospace;">
                                            <input type="date" id="prd-mfg-picker" tabindex="-1" aria-label="Pick Mfg Date" style="position:absolute; right:0.5rem; width:22px; height:22px; opacity:0; cursor:pointer; z-index:3;">
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="position:absolute; right:0.65rem; pointer-events:none; color:var(--text-muted);"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                        </div>
                                        <small style="color:var(--text-muted); font-size:0.72rem;">Type DD-MM-YYYY or pick date</small>
                                    </div>
                                    <div>
                                        <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:0.35rem; color:var(--text-primary);">Exp Date</label>
                                        <div style="position:relative; display:flex; align-items:center;">
                                            <input type="text" id="prd-exp-date" class="form-control" placeholder="DD-MM-YYYY" style="width:100%; padding:0.55rem 2.2rem 0.55rem 0.65rem; font-size:0.82rem; font-family:monospace;">
                                            <input type="date" id="prd-exp-picker" tabindex="-1" aria-label="Pick Exp Date" style="position:absolute; right:0.5rem; width:22px; height:22px; opacity:0; cursor:pointer; z-index:3;">
                                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="position:absolute; right:0.65rem; pointer-events:none; color:var(--text-muted);"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                        </div>
                                        <small style="color:var(--text-muted); font-size:0.72rem;">Type DD-MM-YYYY or pick date</small>
                                    </div>
                                </div>
                            </div>

                            <!-- Card 4: Variations -->
                            <div class="prd-card-section" style="margin-bottom:0;">
                                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom: 0.75rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.5rem; flex-wrap:wrap; gap:0.5rem;">
                                    <div class="prd-card-title" style="margin:0; padding:0; border:none;">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                        <span>Product Variations & Barcodes</span>
                                    </div>
                                    <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap;">
                                        <!-- Realtime Batch Generator Toggle Button -->
                                        <button type="button" id="btn-toggle-var-batch" class="btn btn-secondary" style="font-size:0.75rem; padding:0.35rem 0.65rem; display:flex; align-items:center; gap:4px; font-weight:700; background:#FAFAFA;" title="When enabled, any added variation block gets automatically barcoded using the selected template">
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                            <span id="var-batch-label">Batch Auto-Barcode: OFF</span>
                                        </button>
                                        <!-- Template Dialog Button -->
                                        <button type="button" id="btn-var-template-dialog" class="btn btn-secondary" style="font-size:0.75rem; padding:0.35rem 0.65rem; display:flex; align-items:center; gap:4px; font-weight:700;" title="Select Generator Template for Variations">
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                                            <span id="var-current-tmpl-label">Template &darr;</span>
                                        </button>
                                        <!-- Add Variant Button -->
                                        <button type="button" id="btn-add-variation-row" class="btn btn-primary" style="font-size:0.75rem; padding:0.35rem 0.75rem; display:flex; align-items:center; gap:4px; font-weight:700; background:#18181B; color:#FFFFFF;">
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                                            Add Variant
                                        </button>
                                    </div>
                                </div>
                                <div id="prd-variations-list" style="display:flex; flex-direction:column; gap:0.75rem;">
                                    <!-- Dynamic 2-row variation blocks -->
                                </div>
                                <div id="prd-no-variations-msg" style="color:var(--text-muted); font-size:0.82rem; font-style:italic; padding:0.4rem 0;">
                                    No custom variations configured. Click "Add Variant" to create flavor, size, or secondary UPC mappings.
                                </div>
                            </div>
                        </div>

                        <!-- Right Column: Media Hub & Real-Time Margin Engine -->
                        <div class="prd-form-side-col" style="display:flex; flex-direction:column; gap:1.25rem;">
                            <!-- Media Card -->
                            <div class="prd-card-section" style="margin-bottom:0;">
                                <div class="prd-card-title">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                    <span>Product Media</span>
                                </div>

                                <div class="prd-media-box" id="prd-media-dropzone" style="margin-bottom:0.9rem;">
                                    <img id="prd-image-preview" class="prd-media-img" src="" style="display:none;">
                                    <div id="prd-media-empty-state" style="text-align:center; padding:1.5rem; color:var(--text-muted);">
                                        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="margin-bottom:0.4rem; opacity:0.5;"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                        <div style="font-size:0.82rem; font-weight:600; color:var(--text-primary);">No Image Selected</div>
                                        <div style="font-size:0.75rem; color:var(--text-muted);">Upload photo or paste direct image URL below</div>
                                    </div>
                                </div>

                                <div style="display:flex; gap:0.5rem; margin-bottom:0.75rem;">
                                    <label class="btn btn-secondary" style="cursor:pointer; flex:1; justify-content:center; padding:0.5rem; font-size:0.8rem; font-weight:600; display:flex; align-items:center; gap:0.4rem;">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                                        <span id="prd-upload-label-text">Upload Image</span>
                                        <input type="file" id="prd-image-file" accept="image/*" style="display:none;">
                                    </label>
                                    <button type="button" id="btn-clear-img" class="btn btn-outline" style="padding:0.5rem 0.75rem; font-size:0.8rem; color:var(--danger);" title="Clear Image">
                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                                    </button>
                                </div>

                                <div>
                                    <label style="display:block; font-size:0.76rem; font-weight:600; margin-bottom:0.25rem; color:var(--text-muted);">Direct Image URL</label>
                                    <input type="text" id="prd-image" class="form-control" style="width:100%; padding:0.45rem 0.65rem; font-size:0.82rem;" placeholder="https://example.com/photo.jpg">
                                </div>
                            </div>

                            <!-- Live Margin & Financial Calculator Card (Bright Blue-Grey Stripe Surface) -->
                            <div class="prd-calc-card">
                                <div class="prd-calc-header">
                                    <div>
                                        <div style="font-size:0.7rem; text-transform:uppercase; letter-spacing:0.06em; color:#2563eb; font-weight:700;">Live Financials</div>
                                        <div style="font-size:1.05rem; font-weight:800; color:#111827; letter-spacing:-0.015em;">Profit & Margin Engine</div>
                                    </div>
                                    <div id="calc-profit-pill" class="margin-pill" style="background:#ffffff; color:#475569; border:1px solid #cbd5e1; font-size:0.72rem; font-weight:700; padding:0.25rem 0.65rem; border-radius:999px;">
                                        Awaiting Price
                                    </div>
                                </div>

                                <div style="display:grid; grid-template-columns: 1fr 1fr; gap:0.75rem; margin-bottom:0.95rem;">
                                    <div class="prd-metric-box">
                                        <div class="prd-metric-label">Unit Profit</div>
                                        <div class="prd-metric-value" id="calc-unit-profit" style="color:#1d4ed8;">$0.00</div>
                                    </div>
                                    <div class="prd-metric-box">
                                        <div class="prd-metric-label">Markup %</div>
                                        <div class="prd-metric-value" id="calc-markup" style="color:#111827;">0.0%</div>
                                    </div>
                                    <div class="prd-metric-box">
                                        <div class="prd-metric-label">Profit Margin</div>
                                        <div class="prd-metric-value" id="calc-margin" style="color:#0284c7;">0.0%</div>
                                    </div>
                                    <div class="prd-metric-box">
                                        <div class="prd-metric-label">MRP Discount</div>
                                        <div class="prd-metric-value" id="calc-mrp-discount" style="color:#111827;">0%</div>
                                    </div>
                                </div>

                                <div style="background:rgba(255, 255, 255, 0.9); border-radius:var(--radius-md); padding:0.8rem 0.95rem; border:1px dashed #cbd5e1;">
                                    <div style="font-size:0.69rem; text-transform:uppercase; letter-spacing:0.06em; color:#64748b; font-weight:700; margin-bottom:0.45rem;">Batch Inventory Valuation</div>
                                    <div style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:0.28rem;">
                                        <span style="color:#475569;">Total Cost Investment</span>
                                        <strong id="calc-total-cost" style="color:#111827;">$0.00</strong>
                                    </div>
                                    <div style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:0.28rem;">
                                        <span style="color:#475569;">Total Retail Value</span>
                                        <strong id="calc-total-sale" style="color:#111827;">$0.00</strong>
                                    </div>
                                    <div style="display:flex; justify-content:space-between; font-size:0.86rem; padding-top:0.4rem; border-top:1px dashed #cbd5e1; margin-top:0.4rem;">
                                        <span style="color:#111827; font-weight:700;">Expected Batch Profit</span>
                                        <strong id="calc-total-profit" style="color:#1d4ed8;">$0.00</strong>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- Bottom Action Bar -->
                    <div style="display:flex; justify-content:space-between; align-items:center; padding:1.25rem 1.75rem; background:var(--surface-50); border-top:1px solid var(--border-color); flex-wrap:wrap; gap:1rem;">
                        <div style="font-size:0.8rem; color:var(--text-muted); display:flex; align-items:center; gap:0.4rem;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 14 14"></polyline></svg>
                            <span>Changes are saved immediately to your workspace catalog</span>
                        </div>
                        <div style="display:flex; gap:0.75rem; align-items:center;">
                            <button type="button" class="btn btn-secondary prd-cancel-trigger" id="prd-cancel-btn" style="padding:0.6rem 1.25rem; font-weight:600;">Cancel</button>
                            <button type="submit" class="btn btn-primary" id="prd-submit-btn" style="padding:0.6rem 1.75rem; font-weight:700; display:flex; align-items:center; gap:0.5rem; border-radius:10px;">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
                                <span>Save Product</span>
                            </button>
                        </div>
                    </div>
                </form>
            </div>
            
            <!-- PRODUCT LIST CONTAINER (Image 3 Modern Elevated Catalog) -->
            <!-- PRODUCT LIST CONTAINER -->
            <div id="product-list-container" style="display:block;">
                <!-- Straight Toolbar (Image 2: Search -> Category -> Filter -> Layouts -> Product Count) -->
                <div class="prd-toolbar prd-toolbar-straight" style="display:flex; align-items:center; gap:0.55rem; margin-bottom:1.25rem; flex-wrap:wrap; background:#ffffff; padding:0.65rem 0.9rem; border-radius:12px; border:1px solid var(--border-color); box-shadow:0 1px 3px rgba(0,0,0,0.03);">
                    <!-- Smart Search Input -->
                    <div style="display:flex; align-items:center; gap:0.5rem; flex:1; min-width:210px; position:relative;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2.2" style="position:absolute; left:0.75rem; top:50%; transform:translateY(-50%); pointer-events:none;"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        <input type="text" id="filter-search" class="form-control" style="width:100%; padding-left:2.2rem; font-size:0.85rem;" placeholder="Search by name, SKU, UPC, variant UPC...">
                    </div>
                    <!-- Category Dropdown -->
                    <select id="filter-category" class="form-control" style="width:auto; min-width:130px; font-size:0.83rem; font-weight:500;">
                        <option value="all">All Categories</option>
                    </select>
                    <!-- Sort / Filter Dropdown -->
                    <select id="filter-sort" class="form-control" style="width:auto; min-width:145px; font-size:0.83rem; font-weight:500;">
                        <option value="recent_created">Recently Created</option>
                        <option value="recent_updated">Recently Updated</option>
                        <option value="az">A to Z</option>
                        <option value="expire">Close to Expire</option>
                        <option value="low_qty">Low Quantity</option>
                        <option value="high_price">Highest Price</option>
                        <option value="oldest">Oldest</option>
                    </select>
                    <!-- Layout & Theme Drawer Trigger per User Requirement (Clean List > trigger) -->
                    <button type="button" id="btn-open-layout-drawer" class="btn btn-secondary prd-layout-trigger-btn" style="height:38px; padding:0 0.85rem; font-size:0.83rem; font-weight:600; display:inline-flex; align-items:center; gap:0.45rem; border-radius:10px; border:1px solid var(--border-color); background:var(--surface-50); color:var(--text-primary); cursor:pointer;" title="Choose Layout & Theme">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                        <span>Layout:</span> <strong id="current-layout-label">${layoutDisplayNames[currentLayout] || 'List'}</strong>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </button>
                    <!-- Product Count Badge -->
                    <div id="product-count" style="font-size:0.8rem; font-weight:700; color:var(--text-secondary); background:var(--surface-100); padding:0.45rem 0.85rem; border-radius:8px; border:1px solid var(--border-color); white-space:nowrap;">
                        0 Products
                    </div>
                </div>

                <!-- TABLE VIEW (for Default List layout) -->
                <div id="prd-table-card-container" class="prd-table-card" style="${currentLayout === 'list' ? 'display:block;' : 'display:none;'}">
                    <div class="table-container" style="overflow-x:auto;">
                        <table class="prd-table-modern">
                            <thead>
                                <tr>
                                    <th style="width:40px; text-align:center;">
                                        <input type="checkbox" id="prd-select-all" style="cursor:pointer; width:16px; height:16px; accent-color:var(--text-primary); border-radius:4px;">
                                    </th>
                                    <th style="min-width:240px;">Product</th>
                                    <th style="min-width:130px;">Category</th>
                                    <th style="min-width:120px;">Brand / Size</th>
                                    <th style="min-width:140px;">Price</th>
                                    <th style="min-width:130px;">Stock</th>
                                    <th style="min-width:120px; text-align:right; padding-right:1.5rem;">Actions</th>
                                </tr>
                            </thead>
                            <tbody id="product-list-body">
                                <!-- Injected dynamically -->
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- GRID / LARGE-LIST CARDS VIEW (for all 6 finding layouts) -->
                <div id="prd-grid-card-container" style="${currentLayout !== 'list' ? (currentLayout === 'large_list' ? 'display:flex; flex-direction:column;' : 'display:grid;') : 'display:none;'} overflow-x:auto; max-width:100%; padding-bottom:1rem;">
                    <!-- Injected dynamically -->
                </div>

                <!-- 250-ROW WINDOWED LOADER BAR (Fast initial load, unlimited browsing) -->
                <div id="prd-window-loader-bar" style="display:none; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-top:12px; padding:10px 14px; border:1px solid var(--border-color, #e2e8f0); border-radius:10px; background:var(--bg-card, #ffffff); font-size:12px; color:var(--text-secondary, #64748b);"></div>
            </div>

            <!-- FLOATING BATCH ACTION BAR (Multi-selection for category change, delete, or transfer to Market Updator) -->
            <div id="prd-batch-action-bar" class="prd-batch-action-bar" style="display:none;">
                <div style="display:flex; align-items:center; gap:0.65rem;">
                    <span id="prd-batch-count" class="prd-batch-badge">0 selected</span>
                    <button type="button" id="btn-batch-select-all" class="btn btn-secondary btn-sm" style="height:30px; font-size:0.75rem; font-weight:700; border:1px solid #E4E4E7; background:#FFFFFF; color:#18181B; border-radius:8px; padding:0 0.65rem;" title="Select all active products or deselect all">
                        Select All
                    </button>
                    <button type="button" id="btn-batch-invert" class="btn btn-secondary btn-sm" style="height:30px; font-size:0.75rem; font-weight:700; border:1px solid #E4E4E7; background:#FFFFFF; color:#18181B; border-radius:8px; padding:0 0.65rem; display:none;" title="Invert selection">
                        Invert
                    </button>
                </div>
                <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                    <button type="button" id="btn-batch-category" class="btn btn-secondary btn-sm" style="height:32px; font-size:0.8rem; font-weight:700; border:1px solid #E4E4E7; background:#FFFFFF; color:#18181B; border-radius:8px; display:inline-flex; align-items:center; gap:0.4rem;" title="Change category for all selected products">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg>
                        <span>Change Category</span>
                    </button>

                    <button type="button" id="btn-batch-transfer-market" class="btn btn-primary btn-sm" style="height:32px; font-size:0.8rem; font-weight:700; border:1px solid var(--btn-primary-border); background:var(--btn-primary-bg); color:var(--btn-primary-text); border-radius:8px; display:inline-flex; align-items:center; gap:0.4rem;" title="Transfer selected products to Market Updator for mass editing">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                        <span>Transfer to Market Updator</span>
                    </button>

                    <button type="button" id="btn-batch-delete" class="btn btn-danger btn-sm" style="height:32px; font-size:0.8rem; font-weight:700; border:1.5px solid #fca5a5; background:var(--surface-100); color:#dc2626; border-radius:8px; display:inline-flex; align-items:center; gap:0.4rem;" title="Delete all selected products">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                        <span>Delete Selected</span>
                    </button>

                    <button type="button" id="btn-batch-clear" class="btn btn-secondary btn-sm" style="height:32px; font-size:0.8rem; font-weight:700; border:1px solid #E4E4E7; background:#FFFFFF; color:#18181B; border-radius:8px; padding:0 0.85rem;" title="Clear selection">
                        Cancel
                    </button>
                </div>
            </div>

            <!-- BATCH CHANGE CATEGORY MODAL (Mounted top-level when opened) -->
            <div id="batch-category-modal" class="modal-overlay" style="display:none; position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(15, 23, 42, 0.65); backdrop-filter:blur(8px); -webkit-backdrop-filter:blur(8px); z-index:9999999; align-items:center; justify-content:center;">
                <div class="modal-box" style="background:#FFFFFF; border-radius:16px; width:92%; max-width:440px; padding:1.5rem; box-shadow:0 20px 48px rgba(0,0,0,0.22), 0 4px 12px rgba(0,0,0,0.08); border:1px solid #E4E4E7; color:#18181B;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                        <h3 style="margin:0; font-size:1.1rem; font-weight:800; color:#18181B;">Batch Change Category</h3>
                        <button type="button" id="batch-cat-close" class="btn btn-secondary btn-sm" style="width:28px; height:28px; padding:0; border-radius:6px; border:1px solid #E4E4E7; background:#FFFFFF; color:#71717A; cursor:pointer;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                    </div>
                    <p style="font-size:0.84rem; color:#71717A; margin-top:0; margin-bottom:1.25rem;">
                        Select the new category to apply to all <strong id="batch-cat-count" style="color:#18181B;">0</strong> selected products:
                    </p>
                    <div style="margin-bottom:1.5rem;">
                        <label style="display:block; font-size:0.8rem; font-weight:700; color:#18181B; margin-bottom:0.4rem;">Target Category</label>
                        <select id="batch-cat-dropdown" class="form-control" style="width:100%; height:40px; font-size:0.85rem; border-radius:8px; border:1px solid #E4E4E7; background:#FAFAFA; color:#18181B;">
                            <!-- Injected dynamically -->
                        </select>
                    </div>
                    <div style="display:flex; justify-content:flex-end; gap:0.65rem;">
                        <button type="button" id="batch-cat-cancel" class="btn btn-secondary" style="height:36px; padding:0 1rem; border-radius:8px; font-weight:600; border:1px solid #E4E4E7; background:#FFFFFF; color:#18181B;">Cancel</button>
                        <button type="button" id="batch-cat-confirm" class="btn btn-primary" style="height:36px; padding:0 1.25rem; border-radius:8px; font-weight:700; border:1px solid #18181B; background:#18181B; color:#FFFFFF;">Apply Category</button>
                    </div>
                </div>
            </div>

            <!-- SLIDE-OVER LAYOUT DRAWER (Portaled to document.body above sidebar) -->
            <div id="prd-layout-drawer-overlay" class="app-drawer-overlay" style="display:none;"></div>
            <div id="prd-layout-drawer" class="app-drawer" style="display:none;">
                <style id="prd-layout-drawer-grid-styles">
                    #prd-layout-drawer-overlay {
                        position: fixed !important;
                        inset: 0 !important;
                        width: 100vw !important;
                        height: 100dvh !important;
                        z-index: 100020 !important;
                        background: rgba(15, 23, 42, 0.28) !important;
                        backdrop-filter: blur(8px) !important;
                        -webkit-backdrop-filter: blur(8px) !important;
                    }
                    #prd-layout-drawer {
                        position: fixed !important;
                        top: 0 !important;
                        right: 0 !important;
                        bottom: 0 !important;
                        height: 100dvh !important;
                        width: min(400px, 94vw) !important;
                        max-width: 94vw !important;
                        z-index: 100030 !important;
                        flex-direction: column !important;
                        background: #ffffff !important;
                        border-left: 1px solid #e4e6e9 !important;
                        box-shadow: -18px 0 48px rgba(15, 23, 42, 0.14) !important;
                    }
                    #prd-layout-drawer .app-drawer-header {
                        flex: 0 0 auto !important;
                        position: relative !important;
                        z-index: 2 !important;
                        background: #ffffff !important;
                        border-bottom: 1px solid #e4e6e9 !important;
                    }
                    #prd-layout-drawer .app-drawer-body {
                        flex: 1 1 auto !important;
                        min-height: 0 !important;
                        overflow-y: auto !important;
                        overflow-x: hidden !important;
                        display: block !important;
                        padding: 1.15rem 1.25rem 2rem !important;
                    }
                    #prd-layout-selector.nc-drawer-grid {
                        display: grid !important;
                        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
                        grid-auto-rows: max-content !important;
                        align-items: start !important;
                        gap: 0.7rem !important;
                        width: 100% !important;
                        flex: none !important;
                    }
                    #prd-layout-selector.nc-drawer-grid .layout-drawer-card.prd-layout-pill-btn {
                        width: 100% !important;
                        height: auto !important;
                        min-height: fit-content !important;
                        max-height: none !important;
                        padding: 0.78rem 0.8rem !important;
                        border-radius: 13px !important;
                        border: 1px solid #e4e6e9 !important;
                        background: #ffffff !important;
                        outline: none !important;
                        box-shadow: none !important;
                        display: flex !important;
                        flex-direction: column !important;
                        align-items: stretch !important;
                        justify-content: flex-start !important;
                        gap: 0.55rem !important;
                        text-align: left !important;
                        white-space: normal !important;
                        flex-shrink: 0 !important;
                        align-self: start !important;
                        overflow: visible !important;
                        cursor: pointer;
                        transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.14s ease;
                        box-sizing: border-box !important;
                    }
                    #prd-layout-selector.nc-drawer-grid .layout-drawer-card.prd-layout-pill-btn:hover {
                        background: #fafafa !important;
                        border-color: #cbd5e1 !important;
                        transform: none !important;
                    }
                    #prd-layout-selector.nc-drawer-grid .layout-drawer-card.prd-layout-pill-btn.active {
                        background: #F4F5F6 !important;
                        border-color: #94a3b8 !important;
                        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.85) !important;
                    }
                    #prd-layout-selector.nc-drawer-grid .layout-drawer-card.prd-layout-pill-btn.nc-mode-hero {
                        grid-column: 1 / -1 !important;
                        padding: 0.95rem 1rem !important;
                        gap: 0.7rem !important;
                    }
                    #prd-layout-selector.nc-drawer-grid .layout-drawer-card.prd-layout-pill-btn.nc-mode-compact-row {
                        grid-column: 1 / -1 !important;
                        flex-direction: row !important;
                        align-items: center !important;
                        justify-content: space-between !important;
                        padding: 0.8rem 0.95rem !important;
                    }
                    #prd-layout-selector.nc-drawer-grid .nc-mode-wire {
                        flex: 0 0 auto !important;
                        height: 36px;
                        border-radius: 8px;
                        background: #F4F5F6;
                        border: 1px solid #e6e8ec;
                        padding: 5px;
                        box-sizing: border-box;
                        display: grid;
                        gap: 3px;
                    }
                    #prd-layout-selector.nc-drawer-grid .layout-drawer-card.active .nc-mode-wire {
                        background: #ffffff;
                        border-color: #cbd5e1;
                    }
                    #prd-layout-selector.nc-drawer-grid .nc-mode-hero .nc-mode-wire {
                        height: 70px;
                        padding: 6px;
                        gap: 4px;
                        grid-template-columns: 1.25fr 1fr 1fr 1fr;
                        grid-template-rows: repeat(2, 1fr);
                    }
                    #prd-layout-selector.nc-drawer-grid .nc-wire-blk {
                        border-radius: 3px;
                        background: #cbd5e1;
                    }
                    #prd-layout-selector.nc-drawer-grid .nc-wire-blk.dark {
                        background: #64748b;
                    }
                    #prd-layout-selector.nc-drawer-grid .nc-wire-mosaic {
                        display: grid;
                        grid-template-columns: repeat(2, 1fr);
                        grid-template-rows: repeat(2, 1fr);
                        gap: 2px;
                    }
                    #prd-layout-selector.nc-drawer-grid .nc-wire-mosaic > span {
                        border-radius: 2px;
                        background: #94a3b8;
                    }
                    #prd-layout-selector.nc-drawer-grid .nc-mode-name {
                        font-size: 0.82rem;
                        font-weight: 700;
                        color: #09090b;
                        line-height: 1.25;
                    }
                    #prd-layout-selector.nc-drawer-grid .nc-mode-meta {
                        font-size: 0.68rem;
                        font-weight: 600;
                        color: #64748b;
                        line-height: 1.3;
                        margin-top: 2px;
                    }
                    #prd-layout-selector.nc-drawer-grid .nc-mode-chip {
                        font-size: 0.65rem;
                        font-weight: 700;
                        padding: 2px 7px;
                        border-radius: 999px;
                        background: #F4F5F6;
                        border: 1px solid #d4d6d9;
                        color: #334155;
                        white-space: nowrap;
                        flex-shrink: 0;
                    }
                    #prd-layout-selector.nc-drawer-grid .layout-drawer-card.active .nc-mode-chip {
                        background: #ffffff;
                        border-color: #94a3b8;
                        color: #09090b;
                    }
                </style>
                <div class="app-drawer-header">
                    <div>
                        <h3 class="app-drawer-title">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                            <span>Product Display Layout</span>
                        </h3>
                        <p style="margin:2px 0 0; font-size:0.78rem; color:var(--text-secondary);">Choose your preferred density and finding layout</p>
                    </div>
                    <button type="button" id="prd-layout-drawer-close" class="app-drawer-close" title="Close Drawer"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>
                </div>
                <div class="app-drawer-body">
                    
                    <!-- PRODUCT CATALOG LAYOUT SYSTEM (8 Layout Modes) -->
                    <div>
                        <div class="app-drawer-section-title" style="justify-content:space-between; margin-bottom: 0.85rem;">
                            <div style="display:flex; align-items:center; gap:0.4rem;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                <span>Catalog Finding Modes</span>
                            </div>
                            <span style="font-size:0.72rem; color:var(--text-muted); font-weight:700;">8 Modes</span>
                        </div>

                        <div class="prd-layout-selector layout-drawer-options nc-drawer-grid" id="prd-layout-selector">
                            <!-- Featured 4x4 Area: Nested Cubes -->
                            <button type="button" class="layout-drawer-card prd-layout-pill-btn nc-mode-hero ${currentLayout === 'nested_cubes' ? 'active' : ''}" data-layout="nested_cubes">
                                <div class="nc-mode-wire" aria-hidden="true">
                                    <div class="nc-wire-blk dark" style="grid-row: span 2;"></div>
                                    <div class="nc-wire-mosaic"><span></span><span></span><span></span><span></span></div>
                                    <div class="nc-wire-blk"></div>
                                    <div class="nc-wire-blk"></div>
                                    <div class="nc-wire-blk"></div>
                                    <div class="nc-wire-mosaic"><span></span><span></span><span></span><span></span></div>
                                    <div class="nc-wire-blk"></div>
                                </div>
                                <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem;">
                                    <div>
                                        <div class="nc-mode-name" style="font-size:0.9rem;">Nested Cubes</div>
                                        <div class="nc-mode-meta">Hero bento, 2x2 groups, and drag-to-move</div>
                                    </div>
                                    <span class="nc-mode-chip">4x4 Area</span>
                                </div>
                            </button>

                            <!-- 1/2: List -->
                            <button type="button" class="layout-drawer-card prd-layout-pill-btn ${currentLayout === 'list' ? 'active' : ''}" data-layout="list">
                                <div class="nc-mode-wire" aria-hidden="true" style="grid-template-rows:repeat(3,1fr);">
                                    <div class="nc-wire-blk dark"></div>
                                    <div class="nc-wire-blk"></div>
                                    <div class="nc-wire-blk"></div>
                                </div>
                                <div>
                                    <div class="nc-mode-name">List</div>
                                    <div class="nc-mode-meta">Default table</div>
                                </div>
                            </button>

                            <!-- 1/2: Large List -->
                            <button type="button" class="layout-drawer-card prd-layout-pill-btn ${currentLayout === 'large_list' ? 'active' : ''}" data-layout="large_list">
                                <div class="nc-mode-wire" aria-hidden="true" style="grid-template-rows:repeat(2,1fr);">
                                    <div class="nc-wire-blk dark"></div>
                                    <div class="nc-wire-blk"></div>
                                </div>
                                <div>
                                    <div class="nc-mode-name">Large List</div>
                                    <div class="nc-mode-meta">Expanded rows</div>
                                </div>
                            </button>

                            <!-- 1/2: Grid 4x4 -->
                            <button type="button" class="layout-drawer-card prd-layout-pill-btn ${currentLayout === 'grid_4' ? 'active' : ''}" data-layout="grid_4">
                                <div class="nc-mode-wire" aria-hidden="true" style="grid-template-columns:repeat(4,1fr);">
                                    <div class="nc-wire-blk dark"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div>
                                </div>
                                <div>
                                    <div class="nc-mode-name">Grid 4x4</div>
                                    <div class="nc-mode-meta">4 cubes / row</div>
                                </div>
                            </button>

                            <!-- 1/2: Hexa -->
                            <button type="button" class="layout-drawer-card prd-layout-pill-btn ${currentLayout === 'hexa' ? 'active' : ''}" data-layout="hexa">
                                <div class="nc-mode-wire" aria-hidden="true" style="grid-template-columns:repeat(6,1fr);">
                                    <div class="nc-wire-blk dark"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div>
                                </div>
                                <div>
                                    <div class="nc-mode-name">Hexa</div>
                                    <div class="nc-mode-meta">6 cubes / row</div>
                                </div>
                            </button>

                            <!-- 1/2: Octa -->
                            <button type="button" class="layout-drawer-card prd-layout-pill-btn ${currentLayout === 'octa' ? 'active' : ''}" data-layout="octa">
                                <div class="nc-mode-wire" aria-hidden="true" style="grid-template-columns:repeat(8,1fr); gap:2px;">
                                    <div class="nc-wire-blk dark"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div><div class="nc-wire-blk"></div>
                                </div>
                                <div>
                                    <div class="nc-mode-name">Octa</div>
                                    <div class="nc-mode-meta">8 cubes / row</div>
                                </div>
                            </button>

                            <!-- 1/2: 16x16 Cube -->
                            <button type="button" class="layout-drawer-card prd-layout-pill-btn ${currentLayout === 'hexadecagon' ? 'active' : ''}" data-layout="hexadecagon">
                                <div class="nc-mode-wire" aria-hidden="true" style="grid-template-columns:repeat(8,1fr); grid-template-rows:repeat(2,1fr); gap:2px;">
                                    ${Array(16).fill('<div class="nc-wire-blk"></div>').join('')}
                                </div>
                                <div>
                                    <div class="nc-mode-name">16x16 Cube</div>
                                    <div class="nc-mode-meta">16 cubes / row</div>
                                </div>
                            </button>

                            <!-- 32x32 Cube -->
                            <button type="button" class="layout-drawer-card prd-layout-pill-btn nc-mode-compact-row ${currentLayout === 'hexa_octa' ? 'active' : ''}" data-layout="hexa_octa">
                                <div>
                                    <div class="nc-mode-name">32x32 Cube</div>
                                    <div class="nc-mode-meta">Ultra-dense 32 cubes / row</div>
                                </div>
                                <span class="nc-mode-chip">Compact</span>
                            </button>
                        </div>
                    </div>

                </div>
            </div>
        `;

        setupMainViewEvents();
        renderProductList();
    };

    function renderProductList() {
        const userRestrictions = getUserRestrictions();
        const tbody = container.querySelector('#product-list-body');
        const tableCardContainer = container.querySelector('#prd-table-card-container');
        const gridCardContainer = container.querySelector('#prd-grid-card-container');
        if (!tbody) return;

        const searchVal = (container.querySelector('#filter-search')?.value || '').trim().toLowerCase();
        const sortVal = container.querySelector('#filter-sort')?.value || 'recent_created';
        const catVal = container.querySelector('#filter-category')?.value || 'all';

        let filtered = activeProducts.slice();

        if (catVal !== 'all') {
            filtered = filtered.filter(p => {
                const uId = categoriesList.find(c => c.uniqueId === p.category || c.id === p.category || c.name === p.category)?.uniqueId || p.category;
                return uId === catVal || p.category === catVal;
            });
        }

        // SMART SEARCH: Searching by Name, SKU, Barcode / UPC, Brand, Size, Note & Variant UPCs
        if (searchVal) {
            filtered = filtered.filter(p => {
                const name = (p.name || '').toLowerCase();
                const sku = (p.sku || p.upcCode || p.barcode || p.uniqueId || p.id || '').toLowerCase();
                const size = (p.sizeWeight || '').toLowerCase();
                const note = (p.note || '').toLowerCase();
                const brand = (p.brand || '').toLowerCase();

                if (name.includes(searchVal) || sku.includes(searchVal) || size.includes(searchVal) || note.includes(searchVal) || brand.includes(searchVal)) {
                    return true;
                }

                // Check variant UPC codes & variant titles
                if (Array.isArray(p.variations) && p.variations.length > 0) {
                    return p.variations.some(v => {
                        const vUpc = (v.upcCode || v.barcode || v.sku || '').toLowerCase();
                        const vName = (v.sizeFlavor || v.name || v.title || '').toLowerCase();
                        return vUpc.includes(searchVal) || vName.includes(searchVal);
                    });
                } else if (typeof p.variations === 'string' && p.variations.toLowerCase().includes(searchVal)) {
                    return true;
                }

                return false;
            });
        }

        filtered.sort((a, b) => {
            switch (sortVal) {
                case 'recent_created':
                    return (b.timestamp || 0) - (a.timestamp || 0);
                case 'recent_updated':
                    return (b.updatedTimestamp || b.timestamp || 0) - (a.updatedTimestamp || a.timestamp || 0);
                case 'expire':
                    const dA = a.expDate ? new Date(a.expDate).getTime() : Infinity;
                    const dB = b.expDate ? new Date(b.expDate).getTime() : Infinity;
                    return dA - dB;
                case 'az':
                    return (a.name || '').localeCompare(b.name || '');
                case 'oldest':
                    return (a.timestamp || 0) - (b.timestamp || 0);
                case 'low_qty':
                    return (a.quantity || 0) - (b.quantity || 0);
                case 'high_price':
                    return (b.salePrice || 0) - (a.salePrice || 0);
                default:
                    return (b.timestamp || 0) - (a.timestamp || 0);
            }
        });

        // Full product display (no page limits / infinite by number of products)
        const totalItems = filtered.length;
        const pageItems = filtered;

        const countEl = container.querySelector('#product-count');
        if (countEl) countEl.textContent = `${totalItems} Product${totalItems === 1 ? '' : 's'}`;

        // Toggle Table vs Grid Container cleanly
        if (currentLayout === 'list') {
            if (tableCardContainer) tableCardContainer.style.setProperty('display', 'block', 'important');
            if (gridCardContainer) {
                gridCardContainer.style.setProperty('display', 'none', 'important');
                gridCardContainer.className = '';
                gridCardContainer.innerHTML = '';
            }
        } else {
            if (tableCardContainer) tableCardContainer.style.setProperty('display', 'none', 'important');
            if (gridCardContainer) {
                const gridClassMap = {
                    'large_list': 'prd-large-list-container',
                    'nested_cubes': 'prd-nested-cubes-host',
                    'grid_4': 'prd-grid prd-grid-4',
                    'hexa': 'prd-grid prd-grid-hexa',
                    'octa': 'prd-grid prd-grid-octa',
                    'hexadecagon': 'prd-grid prd-grid-hexadecagon',
                    'hexa_octa': 'prd-grid prd-grid-hexa-octa'
                };
                gridCardContainer.className = gridClassMap[currentLayout] || 'prd-grid prd-grid-4';
                if (currentLayout === 'large_list') {
                    gridCardContainer.style.setProperty('display', 'flex', 'important');
                    gridCardContainer.style.setProperty('flex-direction', 'column', 'important');
                } else if (currentLayout === 'nested_cubes') {
                    gridCardContainer.style.setProperty('display', 'block', 'important');
                } else {
                    gridCardContainer.style.setProperty('display', 'grid', 'important');
                }
            }
        }

        if (totalItems === 0) {
            const ws = window.__activeWorkspace || {};
            const canCreate = !userRestrictions.disableAdd && !userRestrictions.isRestricted && ws.workspaceRole !== 4;
            let emptyHtml = '';

            if (activeProducts.length === 0) {
                // 1. Initial Empty State: No Product Added yet
                emptyHtml = renderProductsInitialEmptyState({ canCreate });
            } else if (searchVal) {
                // 2. Search query yielded no results
                emptyHtml = renderProductsSearchEmptyState({ searchVal });
            } else if (catVal !== 'all') {
                // 3. Category filter empty
                const catObj = categoriesList.find(c => c.uniqueId === catVal || c.id === catVal || c.name === catVal);
                const catName = catObj?.name || catVal;
                emptyHtml = renderProductsCategoryEmptyState({ catName, canCreate });
            } else {
                emptyHtml = renderProductsSearchEmptyState({ searchVal: '' });
            }

            tbody.innerHTML = `<tr><td colspan="7" style="padding:0; border:none;">${emptyHtml}</td></tr>`;
            if (gridCardContainer) {
                gridCardContainer.innerHTML = `<div style="grid-column: 1 / -1; width: 100%;">${emptyHtml}</div>`;
            }

            // Wire action buttons inside empty state
            const wireEmptyButtons = (rootEl) => {
                if (!rootEl) return;
                rootEl.querySelector('#btn-empty-add-product')?.addEventListener('click', () => {
                    container.querySelector('#btn-add-product')?.click();
                });
                rootEl.querySelector('#btn-empty-market-inserter')?.addEventListener('click', () => {
                    window.location.hash = '#/market-inserter';
                });
                rootEl.querySelector('#btn-empty-clear-search')?.addEventListener('click', () => {
                    const searchInput = container.querySelector('#filter-search');
                    if (searchInput) searchInput.value = '';
                    renderProductList();
                });
                rootEl.querySelector('#btn-empty-clear-cat')?.addEventListener('click', () => {
                    const catSelect = container.querySelector('#filter-category');
                    if (catSelect) catSelect.value = 'all';
                    renderProductList();
                });
                rootEl.querySelector('#btn-empty-add-cat-prod')?.addEventListener('click', () => {
                    container.querySelector('#btn-add-product')?.click();
                    setTimeout(() => {
                        const formCat = container.querySelector('#product-category');
                        if (formCat && catVal !== 'all') formCat.value = catVal;
                    }, 50);
                });
            };

            wireEmptyButtons(tbody);
            if (gridCardContainer) wireEmptyButtons(gridCardContainer);
            return;
        }

        // 1. Render Table Rows for List Layout
        tbody.innerHTML = pageItems.map(prd => {
            const catObj = categoriesList.find(c => c.uniqueId === prd.category || c.id === prd.category || c.name === prd.category);
            const catName = catObj?.name || prd.category || 'General';
            const catColor = catObj?.color || '#18181B';

            const isCreatorSelf = (prd.creatorId && (
                prd.creatorId === currentUser.uid ||
                (currentUser.email && prd.creatorId.toLowerCase() === (currentUser.email || '').toLowerCase())
            )) || (prd.createdBy && (
                prd.createdBy === currentUser.uid ||
                (currentUser.email && prd.createdBy.toLowerCase() === (currentUser.email || '').toLowerCase())
            ));

            const canEdit = !userRestrictions.disableUpdate && (!userRestrictions.disableUpdateOthers || isCreatorSelf);
            const canDelete = !userRestrictions.disableDelete && (!userRestrictions.disableDeleteOthers || isCreatorSelf);
            const canDuplicate = !userRestrictions.disableAdd;

            const skuCode = prd.upcCode ? `UPC: ${prd.upcCode}` : (prd.uniqueId ? `#${prd.uniqueId.substring(0, 8)}` : `#${prd.id.substring(0, 8)}`);

            const salePriceFormatted = formatCurrency(prd.salePrice || 0);
            let mrpMarkup = '';
            if (prd.mrp && Number(prd.mrp) > Number(prd.salePrice)) {
                const discountPct = Math.round((1 - (Number(prd.salePrice) / Number(prd.mrp))) * 100);
                mrpMarkup = `
                    <div style="display:flex; align-items:center; gap:4px; margin-top:2px;">
                        <span style="font-size:0.75rem; text-decoration:line-through; color:#94a3b8;">${formatCurrency(prd.mrp)}</span>
                        <span style="background:var(--surface-100); border:1px solid var(--border-color); color:var(--text-primary); font-size:0.7rem; font-weight:700; padding:1px 5px; border-radius:4px;">-${discountPct}%</span>
                    </div>
                `;
            }

            const qty = Number(prd.quantity) || 0;
            let stockStatusDot = '#10b981';
            let stockStatusText = `${qty} in stock`;
            let stockColor = '#059669';

            if (qty <= 0) {
                stockStatusDot = '#ef4444';
                stockStatusText = 'Out of stock';
                stockColor = '#dc2626';
            } else if (qty <= 5) {
                stockStatusDot = '#f59e0b';
                stockStatusText = `${qty} low stock`;
                stockColor = '#d97706';
            }

            const creatorBadge = prd.creatorId
                ? (isCreatorSelf
                    ? `<span class="badge" style="background:#F4F4F5; border:1px solid #E4E4E7; color:var(--text-primary); font-size:0.7rem; padding:1px 5px; border-radius:4px; font-weight:700;" title="Created by you">By You</span>`
                    : `<span class="badge" style="background:rgba(100,116,139,0.1); color:#64748b; font-size:0.7rem; padding:1px 5px; border-radius:4px;" title="Created by member ${prd.creatorId}">Member</span>`)
                : '';

            return `
                <tr class="prd-item-row" data-id="${prd.id}" style="border-bottom: 1px solid var(--border-color); transition: background 0.15s ease; cursor:pointer; ${selectedProductIds.has(prd.id) ? 'background: rgba(0,0,0,0.035);' : ''}">
                    <td style="width:40px; text-align:center; padding:0.95rem 0.5rem 0.95rem 1.15rem;">
                        <input type="checkbox" class="prd-select-chk" data-id="${prd.id}" ${selectedProductIds.has(prd.id) ? 'checked' : ''} style="cursor:pointer; width:16px; height:16px; accent-color:var(--text-primary); border-radius:4px;">
                    </td>
                    <td style="padding:0.95rem 1.15rem;">
                        <div style="display:flex; align-items:center; gap:0.85rem;">
                            <div class="prd-thumb-box view-prd-img" data-id="${prd.id}" style="cursor:pointer;" title="Click to view details">
                                ${prd.imageUri
                    ? `<img src="${prd.imageUri}" alt="${prd.name}">`
                    : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>`
                }
                            </div>
                            <div>
                                <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
                                    <strong class="view-prd-title" data-id="${prd.id}" style="cursor:pointer; color:var(--text-primary); font-size:0.9rem; font-weight:700;">${prd.name}</strong>
                                    ${creatorBadge}
                                </div>
                                <div style="font-size:0.75rem; color:var(--text-muted); font-family:monospace; margin-top:2px;">
                                    ${skuCode}
                                </div>
                            </div>
                        </div>
                    </td>
                    <td style="padding:0.95rem 1.15rem;">
                        <span class="prd-cat-tag" style="background:var(--surface-100); color:var(--text-primary); border:1px solid var(--border-color);">
                            ${catName}
                        </span>
                    </td>
                    <td style="padding:0.95rem 1.15rem; font-size:0.85rem; color:var(--text-secondary);">
                        ${prd.sizeWeight || '<span style="color:var(--text-muted);">Standard</span>'}
                    </td>
                    <td style="padding:0.95rem 1.15rem;">
                        <div style="font-weight:800; color:var(--text-primary); font-size:0.92rem;">${salePriceFormatted}</div>
                        ${mrpMarkup}
                    </td>
                    <td style="padding:0.95rem 1.15rem;">
                        <div class="prd-stock-indicator" style="color:${stockColor};">
                            <span class="prd-stock-dot" style="background:${stockStatusDot};"></span>
                            <span>${stockStatusText}</span>
                        </div>
                    </td>
                    <td style="padding:0.95rem 1.5rem 0.95rem 1.15rem; text-align:right;">
                        <div style="display:inline-flex; gap:0.35rem; align-items:center; justify-content:flex-end;">
                            <button class="btn btn-sm view-prd" data-id="${prd.id}" style="padding:0.32rem 0.65rem; font-size:0.8rem; font-weight:700; ${selectedProductIds.size > 0 ? 'display:none;' : 'background:var(--surface-50); color:var(--text-primary); border:1px solid var(--border-color);'} border-radius:8px;" title="View Product Analytics">
                                View &rsaquo;
                            </button>
                            ${canEdit ? `
                                <button class="btn btn-sm btn-secondary edit-prd" data-id="${prd.id}" style="padding:0.32rem 0.55rem; font-size:0.8rem; border-radius:8px; ${selectedProductIds.size > 0 ? 'display:none;' : ''}" title="Edit Product">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                                </button>
                            ` : (userRestrictions.disableUpdateOthers && !isCreatorSelf ? `
                                <button class="btn btn-sm btn-secondary restricted-action" disabled style="opacity:0.4; cursor:not-allowed; padding:0.32rem 0.55rem; border-radius:8px; ${selectedProductIds.size > 0 ? 'display:none;' : ''}" title="Restricted: Cannot edit data created by others">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                </button>
                            ` : '')}
                            ${canDuplicate ? `
                                <button class="btn btn-sm btn-secondary dup-prd" data-id="${prd.id}" style="padding:0.32rem 0.55rem; font-size:0.8rem; border-radius:8px; ${selectedProductIds.size > 0 ? 'display:none;' : ''}" title="Duplicate Product">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                                </button>
                            ` : ''}
                            ${canDelete ? `
                                <button class="btn btn-sm btn-outline del-prd" data-id="${prd.id}" style="padding:0.32rem 0.55rem; font-size:0.8rem; border-radius:8px; color:var(--danger); border-color:rgba(239,68,68,0.3); ${selectedProductIds.size > 0 ? 'display:none;' : ''}" title="Delete Product">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                                </button>
                            ` : (userRestrictions.disableDeleteOthers && !isCreatorSelf ? `
                                <button class="btn btn-sm btn-secondary restricted-action" disabled style="opacity:0.4; cursor:not-allowed; padding:0.32rem 0.55rem; border-radius:8px; color:var(--text-muted); ${selectedProductIds.size > 0 ? 'display:none;' : ''}" title="Restricted: Cannot delete data created by others">
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                </button>
                            ` : '')}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        // 2. Render Cards for Large List, Nested Cubes & Finding Grids
        if (gridCardContainer) {
            if (currentLayout === 'nested_cubes') {
                renderNestedCubesCatalog(gridCardContainer, {
                    products: pageItems,
                    categoriesList,
                    selectedProductIds,
                    formatCurrency,
                    onOpenProduct: (prdId) => {
                        const target = activeProducts.find((p) => String(p.id) === String(prdId));
                        if (target) renderProductDetailView(target);
                    },
                    onToggleSelect: (prdId, checked) => {
                        if (checked) selectedProductIds.add(prdId);
                        else selectedProductIds.delete(prdId);
                        updateBatchBar();
                    }
                });
            } else if (currentLayout === 'large_list') {
                gridCardContainer.innerHTML = pageItems.map(prd => {
                    const catObj = categoriesList.find(c => c.uniqueId === prd.category || c.id === prd.category || c.name === prd.category);
                    const catName = catObj?.name || prd.category || 'General';
                    const salePriceFormatted = formatCurrency(prd.salePrice || 0);
                    const qty = Number(prd.quantity) || 0;
                    const skuCode = prd.upcCode ? `UPC: ${prd.upcCode}` : (prd.uniqueId ? `#${prd.uniqueId.substring(0, 8)}` : `#${prd.id.substring(0, 8)}`);

                    return `
                        <div class="prd-large-list-card prd-item-row" data-id="${prd.id}" style="cursor:pointer; ${selectedProductIds.has(prd.id) ? 'border-color:#18181B; background:rgba(0,0,0,0.02);' : ''}">
                            <div style="display:flex; align-items:center; padding-right:0.65rem;" onclick="event.stopPropagation();">
                                <input type="checkbox" class="prd-select-chk" data-id="${prd.id}" ${selectedProductIds.has(prd.id) ? 'checked' : ''} style="cursor:pointer; width:16px; height:16px; accent-color:#0f172a; border-radius:4px;">
                            </div>
                            <div style="display:flex; align-items:center; gap:1.15rem; flex:1; min-width:240px;">
                                <div class="prd-thumb-box view-prd-img" data-id="${prd.id}" style="width:68px; height:68px; border-radius:12px; cursor:pointer; flex-shrink:0;">
                                    ${prd.imageUri ? `<img src="${prd.imageUri}" alt="${prd.name}">` : `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>`}
                                </div>
                                <div>
                                    <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                                        <strong class="view-prd-title" data-id="${prd.id}" style="cursor:pointer; color:var(--text-primary); font-size:1rem; font-weight:700;">${prd.name}</strong>
                                        <span class="badge" style="background:var(--surface-100); color:var(--text-primary); font-size:0.72rem; font-weight:700; padding:2px 7px; border-radius:5px; border:1px solid var(--border-color);">${catName}</span>
                                    </div>
                                    <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:3px; display:flex; gap:0.65rem; align-items:center;">
                                        <span>${prd.sizeWeight || 'Standard'}</span>
                                        <span>&bull;</span>
                                        <code style="font-family:monospace; color:var(--text-muted);">${skuCode}</code>
                                    </div>
                                </div>
                            </div>
                            <div style="display:flex; align-items:center; gap:1.5rem;">
                                <div style="text-align:right;">
                                    <div style="font-weight:800; font-size:1.25rem; color:var(--text-primary);">${salePriceFormatted}</div>
                                    <div style="font-size:0.8rem; font-weight:700; color:${qty > 0 ? '#059669' : '#dc2626'};">${qty > 0 ? `${qty} in stock` : 'Out of stock'}</div>
                                </div>
                                <button type="button" class="btn btn-sm view-prd" data-id="${prd.id}" style="padding:0.4rem 0.85rem; font-size:0.85rem; font-weight:700; ${selectedProductIds.size > 0 ? 'display:none;' : 'background:var(--surface-50); color:var(--text-primary); border:1px solid var(--border-color);'} border-radius:8px;">
                                    View &rsaquo;
                                </button>
                            </div>
                        </div>
                    `;
                }).join('');
            } else if (currentLayout === 'hexa_octa') {
                // 32x32 Cube: Photo square 1:1, followed by price only (no name)
                gridCardContainer.innerHTML = pageItems.map(prd => {
                    const salePriceFormatted = formatCurrency(prd.salePrice || 0);
                    const qty = Number(prd.quantity) || 0;
                    return `
                        <div class="prd-find-card prd-find-cube-32 view-prd" data-id="${prd.id}" title="${prd.name} - ${salePriceFormatted} (${qty} in stock)">
                            <label class="prd-find-chk-wrap" onclick="event.stopPropagation();" title="Select product">
                                <input type="checkbox" class="prd-select-chk" data-id="${prd.id}" ${selectedProductIds.has(prd.id) ? 'checked' : ''} style="cursor:pointer; width:11px; height:11px; accent-color:#0f172a; border-radius:3px;">
                            </label>
                            <div class="prd-find-card-thumb prd-find-img-wrap" style="aspect-ratio:1/1; width:100%; border-radius:4px; overflow:hidden; margin-bottom:2px;">
                                ${prd.imageUri ? `<img src="${prd.imageUri}" alt="${prd.name}" style="aspect-ratio:1/1; width:100%; height:100%; object-fit:cover; display:block;">` : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>`}
                            </div>
                            <div class="prd-find-info" style="text-align:center; width:100%; padding:0;">
                                <span class="prd-find-card-price prd-find-price" style="font-size:0.62rem; font-weight:800; line-height:1; display:block; color:var(--text-primary);">${salePriceFormatted}</span>
                            </div>
                        </div>
                    `;
                }).join('');
            } else {
                // Finding Grids & Cube Views: Photo & name stock & price with selection checkboxes
                gridCardContainer.innerHTML = pageItems.map(prd => {
                    const salePriceFormatted = formatCurrency(prd.salePrice || 0);
                    const qty = Number(prd.quantity) || 0;
                    const isMicro = currentLayout === 'hexadecagon';
                    return `
                        <div class="prd-find-card view-prd" data-id="${prd.id}" title="${prd.name} - ${salePriceFormatted} (${qty} in stock)">
                            <label class="prd-find-chk-wrap" onclick="event.stopPropagation();" title="Select product">
                                <input type="checkbox" class="prd-select-chk" data-id="${prd.id}" ${selectedProductIds.has(prd.id) ? 'checked' : ''} style="cursor:pointer; width:${isMicro ? '12px' : '15px'}; height:${isMicro ? '12px' : '15px'}; accent-color:#0f172a; border-radius:3px;">
                            </label>
                            <div class="prd-find-card-thumb prd-find-img-wrap">
                                ${prd.imageUri ? `<img src="${prd.imageUri}" alt="${prd.name}">` : `<svg width="${isMicro ? '14' : '22'}" height="${isMicro ? '14' : '22'}" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>`}
                            </div>
                            <div class="prd-find-info">
                                <div class="prd-find-card-name prd-find-name">${prd.name}</div>
                                <div class="prd-find-card-meta prd-find-meta">
                                    <span class="prd-find-card-price prd-find-price">${salePriceFormatted}</span>
                                    <span class="prd-find-card-stock prd-find-stock ${qty <= 0 ? 'stock-out' : (qty <= 5 ? 'stock-low' : 'stock-ok')}">${qty}</span>
                                </div>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        attachListEvents();
        enhanceProductsModule({
            container,
            products: filtered,
            categories: categoriesList,
            selectedIds: selectedProductIds,
            userRestrictions,
            onToggleSelect: (id) => {
                if (selectedProductIds.has(id)) selectedProductIds.delete(id);
                else selectedProductIds.add(id);
                updateBatchBar();
            },
            onClearSelect: () => {
                selectedProductIds.clear();
                updateBatchBar();
            }
        });
    };

    function updateBatchBar() {
        if (!container || !container.isConnected) return;
        let bar = document.getElementById('prd-batch-action-bar');
        if (!bar) bar = container.querySelector('#prd-batch-action-bar');
        if (bar && bar.parentElement !== document.body) {
            document.body.appendChild(bar);
        }
        const countEl = bar ? bar.querySelector('#prd-batch-count') : null;
        const catCountEl = bar ? bar.querySelector('#batch-cat-count') : null;
        const invertBtn = bar ? bar.querySelector('#btn-batch-invert') : null;
        const selectAllBtn = bar ? bar.querySelector('#btn-batch-select-all') : null;
        const count = selectedProductIds.size;
        const isMulti = count > 0;

        if (bar) {
            if (isMulti) {
                bar.style.display = 'flex';
                setTimeout(() => bar.classList.add('visible'), 10);
                if (countEl) countEl.textContent = `${count} selected`;
                if (catCountEl) catCountEl.textContent = `${count}`;
                if (invertBtn) invertBtn.style.display = count >= 2 ? 'inline-flex' : 'none';
                if (selectAllBtn) {
                    const allActiveIds = activeProducts.map(p => p.id);
                    const allSelected = allActiveIds.length > 0 && allActiveIds.every(id => selectedProductIds.has(id));
                    selectAllBtn.textContent = allSelected ? 'Deselect All' : 'Select All';
                }
            } else {
                bar.classList.remove('visible');
                setTimeout(() => { bar.style.display = 'none'; }, 260);
            }
        }
        const selectAll = container.querySelector('#prd-select-all');
        if (selectAll) {
            const pageChk = container.querySelectorAll('.prd-select-chk');
            if (pageChk.length > 0) {
                selectAll.checked = Array.from(pageChk).every(c => c.checked);
            } else {
                selectAll.checked = false;
            }
        }

        // Real-time synchronization of rows and action buttons across all layouts
        const listWrapUx = container.querySelector('#product-list-container');
        if (listWrapUx) syncMultiSelectClass(listWrapUx, count);
        container.querySelectorAll('.prd-item-row, .prd-large-list-card, .prd-find-card').forEach(row => {
            const rowId = row.getAttribute('data-id');
            const isSel = rowId && selectedProductIds.has(rowId);
            row.classList.toggle('ux-selected', Boolean(isSel));
            if (row.tagName === 'TR') {
                row.style.background = isSel ? 'var(--pl-plat-bg, #F1F4F8)' : '';
            } else {
                row.style.borderColor = isSel ? 'var(--pl-plat-border, #52525B)' : '';
                row.style.background = isSel ? 'var(--pl-plat-bg, #F1F4F8)' : '';
            }
        });

        // During multi-select mode: Hide borderless quick icons so user focuses on batch bar
        container.querySelectorAll('.ux-row-actions').forEach(wrap => {
            if (wrap.dataset.uxEnhanced === '1') {
                wrap.style.visibility = isMulti ? 'hidden' : 'visible';
                return;
            }
        });
    }

    function attachListEvents() {
        const userRestrictions = getUserRestrictions();

        // Checkbox change listener
        container.querySelectorAll('.prd-select-chk').forEach(chk => {
            chk.addEventListener('change', (e) => {
                const id = e.target.getAttribute('data-id');
                if (id) {
                    if (e.target.checked) selectedProductIds.add(id);
                    else selectedProductIds.delete(id);
                    updateBatchBar();
                }
            });
        });
        updateBatchBar();

        // Dedicated View Panel Trigger
        const openDetail = (id) => {
            const prd = activeProducts.find(p => p.id === id);
            if (prd) {
                saveScrollPosition('subview:products:list');
                renderProductDetailView(prd);
                if (prd._windowSummary) {
                    productService.getProductById(id).then(fullPrd => {
                        if (!fullPrd) return;
                        const idx = activeProducts.findIndex(p => p.id === id);
                        if (idx >= 0) activeProducts[idx] = fullPrd;
                        if (activeProductDetail && activeProductDetail.id === id) {
                            renderProductDetailView(fullPrd);
                        }
                    }).catch(() => { });
                }
            }
        };

        // Long-press and card click handling for Multi-selection
        let pressTimer = null;
        let isLongPress = false;

        container.querySelectorAll('.prd-item-row, .prd-find-card, .prd-large-list-card, .prd-cube-card, .prd-grid-card').forEach(card => {
            const getCardId = () => card.getAttribute('data-id') || card.querySelector('.prd-select-chk')?.getAttribute('data-id');

            const startPress = (e) => {
                if (e.target.closest('button, a, input, select')) return;
                isLongPress = false;
                clearTimeout(pressTimer);
                pressTimer = setTimeout(() => {
                    isLongPress = true;
                    const id = getCardId();
                    if (id) {
                        if (selectedProductIds.has(id)) {
                            selectedProductIds.delete(id);
                        } else {
                            selectedProductIds.add(id);
                        }
                        const chk = card.querySelector('.prd-select-chk');
                        if (chk) chk.checked = selectedProductIds.has(id);
                        updateBatchBar();
                    }
                }, 450);
            };
            const cancelPress = () => clearTimeout(pressTimer);

            card.addEventListener('mousedown', startPress);
            card.addEventListener('mouseup', cancelPress);
            card.addEventListener('mouseleave', cancelPress);
            card.addEventListener('touchstart', startPress, { passive: true });
            card.addEventListener('touchend', cancelPress);
            card.addEventListener('touchcancel', cancelPress);

            card.addEventListener('click', (e) => {
                if (isLongPress) {
                    e.preventDefault();
                    e.stopPropagation();
                    isLongPress = false;
                    return;
                }
                if (e.target.closest('.edit-prd, .dup-prd, .del-prd, .prd-select-chk, .restricted-action')) return;

                // If multi-select mode is active, clicking card toggles selection instead of opening view!
                if (selectedProductIds.size > 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    const id = getCardId();
                    if (id) {
                        if (selectedProductIds.has(id)) selectedProductIds.delete(id);
                        else selectedProductIds.add(id);
                        const chk = card.querySelector('.prd-select-chk');
                        if (chk) chk.checked = selectedProductIds.has(id);
                        updateBatchBar();
                    }
                    return;
                }

                const id = getCardId();
                if (id) openDetail(id);
            });
        });

        // Pagination page number buttons
        container.querySelectorAll('.prd-page-num').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const page = parseInt(e.currentTarget.getAttribute('data-page'), 10);
                if (!isNaN(page) && page !== currentPage) {
                    currentPage = page;
                    renderProductList();
                }
            });
        });

        // Edit Product Click with Double Permission Check
        container.querySelectorAll('.edit-prd').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                const prd = activeProducts.find(p => p.id === id);
                if (prd) {
                    const isCreatorSelf = (prd.creatorId && (
                        prd.creatorId === currentUser.uid ||
                        (currentUser.email && prd.creatorId.toLowerCase() === (currentUser.email || '').toLowerCase())
                    )) || (prd.createdBy && (
                        prd.createdBy === currentUser.uid ||
                        (currentUser.email && prd.createdBy.toLowerCase() === (currentUser.email || '').toLowerCase())
                    ));

                    if (userRestrictions.disableUpdate) {
                        showAlert.warning("You are restricted from updating product data.");
                        return;
                    }
                    if (userRestrictions.disableUpdateOthers && !isCreatorSelf) {
                        showAlert.warning("You are restricted from updating products created by other members.");
                        return;
                    }

                    const formContainer = container.querySelector('#product-form-container');
                    container.querySelector('#prd-id').value = prd.id;
                    container.querySelector('#prd-image').value = prd.imageUri || '';
                    updateImagePreview(prd.imageUri || '');

                    container.querySelector('#prd-name').value = prd.name || '';
                    container.querySelector('#prd-size').value = prd.sizeWeight || '';
                    const matchedCat = categoriesList.find(c => c.uniqueId === prd.category || c.id === prd.category || c.name === prd.category);
                    container.querySelector('#prd-category').value = matchedCat ? (matchedCat.uniqueId || matchedCat.id) : (prd.category || '');
                    container.querySelector('#prd-upc').value = prd.upcCode || '';
                    container.querySelector('#prd-note').value = prd.note || '';

                    container.querySelector('#prd-qty').value = prd.quantity || 0;

                    if (userRestrictions.cannotSeeCost) {
                        const costEl = container.querySelector('#prd-cost-price');
                        if (costEl) {
                            costEl.type = 'text';
                            costEl.value = '••••';
                            costEl.disabled = true;
                            costEl.readOnly = true;
                        }
                    } else {
                        container.querySelector('#prd-cost-price').value = prd.price !== undefined && prd.price !== null ? prd.price : '';
                    }
                    container.querySelector('#prd-sale-price').value = prd.salePrice !== undefined && prd.salePrice !== null ? prd.salePrice : '';
                    container.querySelector('#prd-base-price').value = prd.basePrice !== undefined && prd.basePrice !== null ? prd.basePrice : '';
                    container.querySelector('#prd-mrp').value = prd.mrp !== undefined && prd.mrp !== null ? prd.mrp : '';

                    container.querySelector('#prd-mfg-date').value = prd.mfgDate ? normalizeProductDate(prd.mfgDate) : '';
                    container.querySelector('#prd-exp-date').value = prd.expDate ? normalizeProductDate(prd.expDate) : '';

                    // Populate Variations
                    clearVariations();
                    if (Array.isArray(prd.variations)) {
                        prd.variations.forEach(v => {
                            if (v && (v.sizeFlavor || v.upcCode)) {
                                addVariationRow(v.sizeFlavor || '', v.upcCode || '');
                            }
                        });
                    } else if (typeof prd.variations === 'string' && prd.variations.trim().startsWith('[')) {
                        try {
                            const parsed = JSON.parse(prd.variations);
                            if (Array.isArray(parsed)) {
                                parsed.forEach(v => addVariationRow(v.sizeFlavor || '', v.upcCode || ''));
                            }
                        } catch (e) { }
                    }

                    const badgeEl = container.querySelector('#prd-form-badge');
                    if (badgeEl) badgeEl.textContent = 'Edit Product Mode';
                    container.querySelector('#prd-form-title').textContent = 'Edit Product Details';

                    const submitBtn = container.querySelector('#prd-submit-btn');
                    if (submitBtn) {
                        submitBtn.innerHTML = `
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
                            <span>Update Product</span>
                        `;
                    }

                    showProductEditorView();

                    updateLiveProfitSummary();
                    initialProductSnapshot = getProductFormSnapshot();
                    restoreProductDraftIfAny(prd.id);
                    checkProductDirty();
                }
            });
        });

        // View Product Details Button, Title, and Thumbnail Clicks
        container.querySelectorAll('.view-prd, .view-prd-title, .view-prd-img').forEach(el => {
            el.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const id = el.getAttribute('data-id') || el.closest('[data-id]')?.getAttribute('data-id');
                if (!id) return;

                // In multiselect mode: user CANNOT view product. Tap/click on View/title/img toggles selection instead!
                if (selectedProductIds.size > 0) {
                    if (selectedProductIds.has(id)) {
                        selectedProductIds.delete(id);
                    } else {
                        selectedProductIds.add(id);
                    }
                    const chk = container.querySelector(`.prd-select-chk[data-id="${id}"]`);
                    if (chk) chk.checked = selectedProductIds.has(id);
                    updateBatchBar();
                    return;
                }

                openDetail(id);
            });
        });

        // Duplicate with Double Permission Check
        container.querySelectorAll('.dup-prd').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                if (userRestrictions.disableAdd) {
                    showAlert.warning("You are restricted from adding new data.");
                    return;
                }
                const id = e.currentTarget.getAttribute('data-id');
                const prd = activeProducts.find(p => p.id === id);
                if (prd && await showAlert.confirm(`Duplicate ${prd.name}?`)) {
                    try {
                        await productService.duplicateProduct(prd, currentUser.uid, userRestrictions);
                        showAlert.success('Product duplicated');
                        await loadData();
                    } catch (err) {
                        showAlert.error(err.message);
                    }
                }
            });
        });

        // Delete Product with Double Permission Check
        container.querySelectorAll('.del-prd').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                const prd = activeProducts.find(p => p.id === id);
                if (prd) {
                    const isCreatorSelf = (prd.creatorId && (
                        prd.creatorId === currentUser.uid ||
                        (currentUser.email && prd.creatorId.toLowerCase() === (currentUser.email || '').toLowerCase())
                    )) || (prd.createdBy && (
                        prd.createdBy === currentUser.uid ||
                        (currentUser.email && prd.createdBy.toLowerCase() === (currentUser.email || '').toLowerCase())
                    ));

                    if (userRestrictions.disableDelete) {
                        showAlert.warning("You are restricted from deleting products.");
                        return;
                    }
                    if (userRestrictions.disableDeleteOthers && !isCreatorSelf) {
                        showAlert.warning("You are restricted from deleting products created by other members.");
                        return;
                    }

                    const prdConfirmed = await confirmItemDeletion({
                        workspaceId: effectiveWsId,
                        currentUser,
                        itemType: 'Product',
                        itemName: prd.name,
                        fallbackConfirmMsg: `Delete product "${prd.name}" permanently?`
                    });
                    if (prdConfirmed) {
                        try {
                            await productService.deleteProduct(id, userRestrictions, currentUser.uid);
                            recordAuditLog(effectiveWsId, {
                                action: 'Deleted product',
                                category: 'Catalog',
                                target: prd.name,
                                details: `Removed product "${prd.name}"`,
                                currentUser
                            }).catch(() => {});
                            showAlert.success('Product deleted successfully');
                            await loadData();
                        } catch (err) {
                            showAlert.error(err.message || 'Failed to delete product');
                        }
                    }
                }
            });
        });

        // Sectional Scroll: restore product list scroll if in main list view
        if (!activeProductDetail) {
            restoreScrollPosition('subview:products:list');
        }
    };

    // Live Media Preview & Dynamic Header Logo Helper
    const updateImagePreview = (url) => {
        const preview = container.querySelector('#prd-image-preview');
        const emptyState = container.querySelector('#prd-media-empty-state');
        const headerLogoBox = container.querySelector('#prd-form-header-logo-box');
        const headerLogoImg = container.querySelector('#prd-header-logo-img');
        const headerLogoSvg = container.querySelector('#prd-header-logo-svg');

        const hasValidImg = Boolean(url && typeof url === 'string' && url.trim() !== '');

        if (preview && emptyState) {
            if (hasValidImg) {
                preview.src = url.trim();
                preview.style.display = 'block';
                emptyState.style.display = 'none';
            } else {
                preview.src = '';
                preview.style.display = 'none';
                emptyState.style.display = 'block';
            }
        }

        if (headerLogoBox && headerLogoImg && headerLogoSvg) {
            if (hasValidImg) {
                headerLogoImg.src = url.trim();
                headerLogoImg.style.display = 'block';
                headerLogoSvg.style.display = 'none';
                headerLogoBox.classList.add('has-img');
            } else {
                headerLogoImg.src = '';
                headerLogoImg.style.display = 'none';
                headerLogoSvg.style.display = 'block';
                headerLogoBox.classList.remove('has-img');
            }
        }
    };

    // Live Financial & Profit Margin Calculator Engine
    const updateLiveProfitSummary = () => {
        const cost = parseFloat(container.querySelector('#prd-cost-price')?.value || 0) || 0;
        const sale = parseFloat(container.querySelector('#prd-sale-price')?.value || 0) || 0;
        const mrp = parseFloat(container.querySelector('#prd-mrp')?.value || 0) || 0;
        const qty = parseInt(container.querySelector('#prd-qty')?.value || 0, 10) || 0;

        const unitProfit = sale - cost;
        const markupPct = cost > 0 ? ((unitProfit / cost) * 100) : (sale > 0 ? 100 : 0);
        const marginPct = sale > 0 ? ((unitProfit / sale) * 100) : 0;
        const mrpDiscountPct = (mrp > 0 && mrp > sale) ? (((mrp - sale) / mrp) * 100) : 0;

        const totalCostVal = qty * cost;
        const totalSaleVal = qty * sale;
        const totalProfitVal = qty * unitProfit;

        const unitProfitEl = container.querySelector('#calc-unit-profit');
        const markupEl = container.querySelector('#calc-markup');
        const marginEl = container.querySelector('#calc-margin');
        const mrpDiscEl = container.querySelector('#calc-mrp-discount');
        const totalCostEl = container.querySelector('#calc-total-cost');
        const totalSaleEl = container.querySelector('#calc-total-sale');
        const totalProfitEl = container.querySelector('#calc-total-profit');
        const profitPill = container.querySelector('#calc-profit-pill');

        const userRestrictions = getUserRestrictions();
        if (userRestrictions.cannotSeeCost) {
            if (totalCostEl) totalCostEl.textContent = '••••';
            if (markupEl) markupEl.textContent = '••••';
            if (marginEl) marginEl.textContent = '••••';
            if (unitProfitEl) unitProfitEl.textContent = '••••';
            if (totalProfitEl) totalProfitEl.textContent = '••••';
            if (profitPill) {
                profitPill.textContent = 'Restricted';
                profitPill.style.background = '#ffffff';
                profitPill.style.color = '#64748b';
                profitPill.style.border = '1px solid #cbd5e1';
            }
            if (totalSaleEl) totalSaleEl.textContent = formatCurrency(totalSaleVal);
            if (mrpDiscEl) mrpDiscEl.textContent = mrpDiscountPct > 0 ? `${mrpDiscountPct.toFixed(1)}% Off` : '0%';
            return;
        }

        if (userRestrictions.cannotSeeProfit) {
            if (unitProfitEl) unitProfitEl.textContent = '••••';
            if (markupEl) markupEl.textContent = '••••';
            if (marginEl) marginEl.textContent = '••••';
            if (totalProfitEl) totalProfitEl.textContent = '••••';
            if (profitPill) {
                profitPill.textContent = 'Restricted';
                profitPill.style.background = '#ffffff';
                profitPill.style.color = '#64748b';
                profitPill.style.border = '1px solid #cbd5e1';
            }
            if (totalCostEl) totalCostEl.textContent = formatCurrency(totalCostVal);
            if (totalSaleEl) totalSaleEl.textContent = formatCurrency(totalSaleVal);
            if (mrpDiscEl) mrpDiscEl.textContent = mrpDiscountPct > 0 ? `${mrpDiscountPct.toFixed(1)}% Off` : '0%';
            return;
        }

        if (unitProfitEl) {
            unitProfitEl.textContent = (unitProfit >= 0 ? '+' : '') + formatCurrency(unitProfit);
            unitProfitEl.style.color = unitProfit >= 0 ? '#1d4ed8' : '#dc2626';
        }
        if (markupEl) {
            markupEl.textContent = `${markupPct.toFixed(1)}%`;
            markupEl.style.color = markupPct >= 0 ? '#111827' : '#dc2626';
        }
        if (marginEl) {
            marginEl.textContent = `${marginPct.toFixed(1)}%`;
            marginEl.style.color = marginPct >= 0 ? '#0284c7' : '#dc2626';
        }
        if (mrpDiscEl) {
            mrpDiscEl.textContent = mrpDiscountPct > 0 ? `${mrpDiscountPct.toFixed(1)}% Off` : '0%';
        }
        if (totalCostEl) totalCostEl.textContent = formatCurrency(totalCostVal);
        if (totalSaleEl) totalSaleEl.textContent = formatCurrency(totalSaleVal);
        if (totalProfitEl) {
            totalProfitEl.textContent = (totalProfitVal >= 0 ? '+' : '') + formatCurrency(totalProfitVal);
            totalProfitEl.style.color = totalProfitVal >= 0 ? '#1d4ed8' : '#dc2626';
        }

        if (profitPill) {
            if (sale === 0 && cost === 0) {
                profitPill.textContent = 'Awaiting Price';
                profitPill.style.background = '#ffffff';
                profitPill.style.color = '#64748b';
                profitPill.style.border = '1px solid #cbd5e1';
            } else if (unitProfit > 0) {
                profitPill.textContent = `Profitable (+${marginPct.toFixed(1)}%)`;
                profitPill.style.background = '#eff6ff';
                profitPill.style.color = '#1d4ed8';
                profitPill.style.border = '1px solid #bfdbfe';
            } else if (unitProfit === 0) {
                profitPill.textContent = 'Break-Even (0%)';
                profitPill.style.background = '#f1f5f9';
                profitPill.style.color = '#334155';
                profitPill.style.border = '1px solid #cbd5e1';
            } else {
                profitPill.textContent = `Loss (${marginPct.toFixed(1)}%)`;
                profitPill.style.background = '#fef2f2';
                profitPill.style.color = '#dc2626';
                profitPill.style.border = '1px solid #fecaca';
            }
        }
    };

    // Product Smart Button State & Snapshot Helper
    let initialProductSnapshot = null;
    let prdUnsavedIndicator = null;

    function getProductFormSnapshot() {
        const variations = [];
        container.querySelectorAll('.prd-variation-item-row').forEach(row => {
            variations.push({
                size: row.querySelector('.var-size-input')?.value.trim() || '',
                upc: row.querySelector('.var-upc-input')?.value.trim() || ''
            });
        });

        return JSON.stringify({
            image: container.querySelector('#prd-image')?.value.trim() || '',
            name: container.querySelector('#prd-name')?.value.trim() || '',
            size: container.querySelector('#prd-size')?.value.trim() || '',
            category: container.querySelector('#prd-category')?.value || '',
            upc: container.querySelector('#prd-upc')?.value.trim() || '',
            note: container.querySelector('#prd-note')?.value.trim() || '',
            qty: parseInt(container.querySelector('#prd-qty')?.value || 0, 10),
            cost: parseFloat(container.querySelector('#prd-cost-price')?.value || 0),
            sale: parseFloat(container.querySelector('#prd-sale-price')?.value || 0),
            base: parseFloat(container.querySelector('#prd-base-price')?.value || 0),
            mrp: parseFloat(container.querySelector('#prd-mrp')?.value || 0),
            mfg: container.querySelector('#prd-mfg-date')?.value || '',
            exp: container.querySelector('#prd-exp-date')?.value || '',
            variations
        });
    }

    function isProductFormDirty() {
        const formContainer = container.querySelector('#product-form-container');
        if (!formContainer || !document.body.contains(formContainer) || formContainer.style.display === 'none') return false;

        const isEditMode = Boolean(container.querySelector('#prd-id')?.value);
        if (isEditMode) {
            if (!initialProductSnapshot) return false;
            return getProductFormSnapshot() !== initialProductSnapshot;
        } else {
            const name = container.querySelector('#prd-name')?.value?.trim() || '';
            const size = container.querySelector('#prd-size')?.value?.trim() || '';
            const cat = container.querySelector('#prd-category')?.value || '';
            const upc = container.querySelector('#prd-upc')?.value?.trim() || '';
            const note = container.querySelector('#prd-note')?.value?.trim() || '';
            const sale = container.querySelector('#prd-sale-price')?.value?.trim() || '';
            const cost = container.querySelector('#prd-cost-price')?.value?.trim() || '';
            const variations = container.querySelectorAll('.prd-variation-item-row');
            return Boolean(name || size || cat || upc || note || sale || cost || variations.length > 0);
        }
    }

    function checkProductDirty() {
        const isDirty = isProductFormDirty();
        if (prdUnsavedIndicator) {
            prdUnsavedIndicator.update(isDirty);
        }

        const curId = container.querySelector('#prd-id')?.value || 'new';
        if (isDirty) {
            draftManager.saveDraft(`product_${curId}`, getProductFormSnapshot());
            draftManager.registerActiveForm('product_form', isProductFormDirty);
        } else {
            draftManager.clearDraft(`product_${curId}`);
            draftManager.unregisterActiveForm('product_form');
        }
    }

    function restoreProductDraftIfAny(targetId = 'new') {
        const draft = draftManager.getDraft(`product_${targetId}`);
        if (!draft) return false;
        try {
            const data = typeof draft === 'string' ? JSON.parse(draft) : draft;
            if (data.name !== undefined) container.querySelector('#prd-name').value = data.name;
            if (data.size !== undefined) container.querySelector('#prd-size').value = data.size;
            if (data.category !== undefined) container.querySelector('#prd-category').value = data.category;
            if (data.upc !== undefined) container.querySelector('#prd-upc').value = data.upc;
            if (data.note !== undefined) container.querySelector('#prd-note').value = data.note;
            if (data.qty !== undefined) container.querySelector('#prd-qty').value = data.qty;
            if (data.cost !== undefined) container.querySelector('#prd-cost-price').value = data.cost || '';
            if (data.sale !== undefined) container.querySelector('#prd-sale-price').value = data.sale || '';
            if (data.base !== undefined) container.querySelector('#prd-base-price').value = data.base || '';
            if (data.mrp !== undefined) container.querySelector('#prd-mrp').value = data.mrp || '';
            if (data.mfg !== undefined) container.querySelector('#prd-mfg-date').value = normalizeProductDate(data.mfg) || '';
            if (data.exp !== undefined) container.querySelector('#prd-exp-date').value = normalizeProductDate(data.exp) || '';
            if (data.image) {
                container.querySelector('#prd-image').value = data.image;
                updateImagePreview(data.image);
            }
            if (Array.isArray(data.variations)) {
                clearVariations();
                data.variations.forEach(v => addVariationRow(v.size || v.sizeFlavor || '', v.upc || v.upcCode || ''));
            }
            updateLiveProfitSummary();
            return true;
        } catch (e) {
            console.warn("Could not parse product draft:", e);
            return false;
        }
    }

    let isVarBatchAutoBarcodeActive = false;
    let selectedVariationTemplate = null;
    let selectedMainTemplate = null;

    // Helper: Open Camera & Handheld Barcode Scanner Dialog
    function openBarcodeScannerDialog(onScanned) {
        const modalId = 'prd-barcode-scanner-modal';
        let modal = document.getElementById(modalId);
        if (modal) modal.remove();

        modal = document.createElement('div');
        modal.id = modalId;
        modal.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
            background: rgba(15, 23, 42, 0.72); backdrop-filter: blur(8px);
            z-index: 100010; display: flex; align-items: center; justify-content: center; padding: 1.25rem;
        `;

        modal.innerHTML = `
            <div class="card" style="background:#ffffff; width:100%; max-width:500px; border-radius:18px; border:1px solid var(--border-color); box-shadow:0 25px 50px -12px rgba(0,0,0,0.25); overflow:hidden; animation: modalPop 0.2s cubic-bezier(0.16, 1, 0.3, 1);">
                <div style="display:flex; justify-content:space-between; align-items:center; padding:1.15rem 1.4rem; border-bottom:1px solid var(--border-color); background:var(--surface-50);">
                    <div style="display:flex; align-items:center; gap:0.6rem;">
                        <div style="width:34px; height:34px; border-radius:10px; background:#F4F4F5; color:#18181B; display:flex; align-items:center; justify-content:center; border:1px solid #E4E4E7;">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"></path><rect x="7" y="7" width="10" height="10" rx="1"></rect></svg>
                        </div>
                        <div>
                            <h3 style="margin:0; font-size:1.05rem; font-weight:800; color:#18181B;">Scan Barcode</h3>
                            <p style="margin:2px 0 0; font-size:0.75rem; color:#71717A;">Scan real barcode via camera or USB handheld laser</p>
                        </div>
                    </div>
                    <button type="button" id="prd-scanner-close-btn" style="background:#F4F4F5; border:1px solid #E4E4E7; border-radius:8px; width:30px; height:30px; color:#71717A; font-size:1.25rem; cursor:pointer; display:flex; align-items:center; justify-content:center; line-height:1;">&times;</button>
                </div>

                <div style="padding:1.25rem 1.4rem;">
                    <!-- Video viewfinder -->
                    <div style="position:relative; width:100%; height:210px; background:#09090B; border-radius:12px; overflow:hidden; display:flex; align-items:center; justify-content:center;">
                        <video id="prd-scanner-video" playsinline muted style="width:100%; height:100%; object-fit:cover;"></video>
                        <div style="position:absolute; width:170px; height:110px; border:2px dashed #FFFFFF; border-radius:10px; pointer-events:none; box-shadow:0 0 0 9999px rgba(0,0,0,0.38);">
                            <div style="position:absolute; top:50%; left:0; width:100%; height:2px; background:#EF4444; opacity:0.85; transform:translateY(-50%);"></div>
                        </div>
                        <div id="prd-scanner-cam-status" style="position:absolute; bottom:8px; left:8px; right:8px; text-align:center; font-size:0.72rem; color:#ffffff; background:rgba(0,0,0,0.7); padding:4px 8px; border-radius:6px;">
                            Initializing camera...
                        </div>
                    </div>

                    <!-- Manual input / USB scanner -->
                    <div style="margin-top:1rem;">
                        <label style="display:block; font-size:0.78rem; font-weight:700; color:#18181B; margin-bottom:0.35rem;">
                            Handheld Laser Scanner / Manual Code
                        </label>
                        <div style="display:flex; gap:0.5rem;">
                            <input type="text" id="prd-scanner-manual-input" class="form-control" placeholder="Scan barcode or type digits..." style="flex:1; padding:0.55rem 0.75rem; font-family:monospace; font-weight:700; font-size:0.92rem;">
                            <button type="button" id="prd-scanner-insert-btn" class="btn btn-primary" style="background:#18181B; color:#FFFFFF; border:1px solid #18181B; font-weight:700; padding:0.55rem 1rem; border-radius:8px;">
                                Apply
                            </button>
                        </div>
                    </div>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; padding:0.85rem 1.4rem; background:var(--surface-50); border-top:1px solid var(--border-color);">
                    <button type="button" id="prd-scanner-toggle-cam" class="btn btn-secondary" style="font-size:0.78rem; padding:0.4rem 0.85rem; font-weight:600;">
                        Toggle Camera
                    </button>
                    <button type="button" id="prd-scanner-done-btn" class="btn btn-secondary" style="font-size:0.78rem; padding:0.4rem 0.85rem; font-weight:700;">
                        Cancel
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        let stream = null;
        let detectInterval = null;
        const video = modal.querySelector('#prd-scanner-video');
        const statusEl = modal.querySelector('#prd-scanner-cam-status');
        const inputEl = modal.querySelector('#prd-scanner-manual-input');

        const stopCamera = () => {
            if (detectInterval) { clearInterval(detectInterval); detectInterval = null; }
            if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
            if (video) video.srcObject = null;
        };

        const closeScanner = () => {
            stopCamera();
            modal.remove();
        };

        const applyCode = (code) => {
            const clean = String(code || '').trim();
            if (!clean) return;
            closeScanner();
            if (typeof onScanned === 'function') {
                onScanned(clean);
            }
        };

        modal.querySelector('#prd-scanner-close-btn').onclick = closeScanner;
        modal.querySelector('#prd-scanner-done-btn').onclick = closeScanner;
        modal.querySelector('#prd-scanner-insert-btn').onclick = () => applyCode(inputEl.value);
        inputEl.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                applyCode(inputEl.value);
            }
        });

        const startCamera = async () => {
            try {
                if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
                    stream = await navigator.mediaDevices.getUserMedia({
                        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
                    });
                    if (video) {
                        video.srcObject = stream;
                        await video.play();
                    }
                    if (statusEl) statusEl.textContent = 'Camera active • Align barcode inside the box';

                    if ('BarcodeDetector' in window) {
                        try {
                            const detector = new window.BarcodeDetector({ formats: ['code_128', 'ean_13', 'ean_8', 'qr_code', 'upc_a', 'upc_e'] });
                            detectInterval = setInterval(async () => {
                                if (video && video.readyState === video.HAVE_ENOUGH_DATA) {
                                    try {
                                        const codes = await detector.detect(video);
                                        if (codes && codes.length > 0 && codes[0].rawValue) {
                                            applyCode(codes[0].rawValue);
                                        }
                                    } catch (err) { }
                                }
                            }, 450);
                        } catch (e) {
                            console.warn("BarcodeDetector unavailable", e);
                        }
                    }
                } else {
                    if (statusEl) statusEl.textContent = 'Camera not supported • Use handheld scanner above';
                }
            } catch (err) {
                if (statusEl) statusEl.textContent = 'Camera unavailable • Use handheld scanner above';
            }
        };

        modal.querySelector('#prd-scanner-toggle-cam').onclick = () => {
            if (stream) {
                stopCamera();
                if (statusEl) statusEl.textContent = 'Camera stopped • Use handheld scanner';
            } else {
                startCamera();
            }
        };

        startCamera();
        setTimeout(() => inputEl.focus(), 80);
    }

    // Helper: Open Template Selection Dialog
    async function openTemplateSelectionDialog(codeService, onSelected) {
        let templates = [];
        try {
            templates = await codeService.getAllTemplates(false);
        } catch (err) {
            console.warn("Failed fetching templates, using defaults:", err);
        }
        if (!templates || templates.length === 0) {
            templates = [
                { id: 'tmpl-standard-product-code', name: 'Standard Product Code', isDefault: true, isSystemLocked: true, description: 'Permanent default standard 13-digit random numeric barcode', blocks: [{ type: 'random_numbers', length: 13 }] },
                { id: 'tmpl-date-coder', name: 'Date Coder', description: 'Real-time creation date timestamp coder (DDMMYYYY)', blocks: [{ type: 'date', format: 'DDMMYYYY' }] },
                { id: 'tmpl-timestamp', name: 'Timestamp Coder', description: 'High-precision epoch millisecond timestamp barcode', blocks: [{ type: 'timestamp', format: 'milliseconds' }] },
                { id: 'tmpl-supermarket', name: 'Supermarket Standard', description: 'Standard grocery store sequence: GROC-RET-000001', blocks: [{ type: 'fixed_text', value: 'GROC' }, { type: 'fixed_text', value: 'RET' }, { type: 'sequential', length: 6, startNumber: 1 }] },
                { id: 'tmpl-pricelister-origin', name: 'Pricelister Origin', description: 'Core product sequence: PL-PRODUCT-00001', blocks: [{ type: 'fixed_text', value: 'PL' }, { type: 'fixed_text', value: 'PRODUCT' }, { type: 'sequential', length: 5, startNumber: 1 }] }
            ];
        }

        const modalId = 'modal-code-gen-picker';
        let modal = document.getElementById(modalId);
        if (modal) modal.remove();

        modal = document.createElement('div');
        modal.id = modalId;
        modal.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
            background: rgba(15, 23, 42, 0.72); backdrop-filter: blur(8px);
            z-index: 100010; display: flex; align-items: center; justify-content: center; padding: 1.5rem;
        `;

        modal.innerHTML = `
            <div class="card" style="background: #FFFFFF; border-radius: 18px; width: 100%; max-width: 860px; border: 1px solid #E4E4E7; box-shadow: 0 25px 60px -15px rgba(0,0,0,0.25); overflow: hidden; animation: modalPop 0.2s cubic-bezier(0.16, 1, 0.3, 1);">
                <div style="padding: 1.25rem 1.5rem; border-bottom: 1px solid #E4E4E7; display: flex; justify-content: space-between; align-items: center; background:#FAFAFA;">
                    <div style="display:flex; align-items:center; gap:0.6rem;">
                        <div style="width:34px; height:34px; border-radius:10px; background:#F4F4F5; color:#18181B; display:flex; align-items:center; justify-content:center; border:1px solid #E4E4E7;">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                        </div>
                        <div>
                            <h3 style="margin: 0; font-size: 1.15rem; font-weight: 800; color: #18181B;">Select Code Generator Template</h3>
                            <p style="margin: 2px 0 0; font-size: 0.78rem; color: #71717A;">Choose a workspace generator model to produce barcodes</p>
                        </div>
                    </div>
                    <button id="btn-close-picker-modal" style="background:#F4F4F5; border:1px solid #E4E4E7; border-radius:8px; width:30px; height:30px; color:#71717A; font-size:1.25rem; cursor:pointer; display:flex; align-items:center; justify-content:center; line-height:1;">&times;</button>
                </div>
                <div style="padding: 0.75rem 1.5rem; border-bottom: 1px solid #E4E4E7; background: #FFFFFF;">
                    <div style="position: relative;">
                        <span style="position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: #71717A; display: flex; align-items: center;">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        </span>
                        <input type="text" id="tmpl-search-input" class="form-control" placeholder="Search coder models by name, prefix, format (e.g. Supermarket, Date, 13-digit)..." style="width: 100%; padding: 0.55rem 0.75rem 0.55rem 2.25rem; font-size: 0.86rem; border: 1.5px solid #E4E4E7; border-radius: 8px;">
                    </div>
                </div>
                <div id="tmpl-items-grid" style="padding: 1.25rem 1.5rem; display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 0.85rem; max-height: 65vh; overflow-y: auto;">
                    <!-- Template cards rendered dynamically -->
                </div>
            </div>
        `;

        const gridContainer = modal.querySelector('#tmpl-items-grid');
        const searchInput = modal.querySelector('#tmpl-search-input');

        document.body.appendChild(modal);

        const closeModal = () => {
            modal.remove();
            document.removeEventListener('keydown', handleEscape);
        };

        const handleEscape = (e) => {
            if (e.key === 'Escape') closeModal();
        };
        document.addEventListener('keydown', handleEscape);

        const closeBtn = modal.querySelector('#btn-close-picker-modal');
        if (closeBtn) closeBtn.onclick = closeModal;

        modal.onclick = (e) => {
            if (e.target === modal) closeModal();
        };

        const renderTemplateCards = (filterText = '') => {
            const query = filterText.trim().toLowerCase();
            const filtered = templates.filter(t => {
                if (!query) return true;
                const n = (t.name || '').toLowerCase();
                const d = (t.description || '').toLowerCase();
                const id = (t.id || '').toLowerCase();
                return n.includes(query) || d.includes(query) || id.includes(query);
            });

            if (filtered.length === 0) {
                gridContainer.innerHTML = `
                    <div style="grid-column: 1 / -1; text-align: center; padding: 2.5rem 1rem; color: #71717A;">
                        <p style="margin: 0; font-size: 0.9rem; font-weight: 600;">No code generators found matching "${escapeHtml(filterText)}"</p>
                        <p style="margin: 4px 0 0; font-size: 0.78rem;">Try searching for "Date", "Supermarket", "Random", or "Timestamp"</p>
                    </div>
                `;
                return;
            }

            gridContainer.innerHTML = filtered.map(t => {
                let sample = '';
                try {
                    sample = codeService.assembleCode(t.blocks, t);
                } catch (e) {
                    sample = t.name || 'CODE';
                }
                return `
                    <div class="tmpl-picker-item" data-id="${t.id}" style="padding: 1rem 1.15rem; border: 1.5px solid #E4E4E7; border-radius: 12px; cursor: pointer; transition: all 0.15s ease; background: #FFFFFF; display:flex; flex-direction:column; justify-content:space-between; gap:0.5rem;" onmouseover="this.style.borderColor='#18181B'; this.style.background='#FAFAFA';" onmouseout="this.style.borderColor='#E4E4E7'; this.style.background='#FFFFFF';">
                        <div>
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem;">
                                <strong style="color: #18181B; font-size: 0.95rem;">${escapeHtml(t.name)}</strong>
                                <div style="display:flex; align-items:center; gap:0.4rem;">
                                    ${t.isSystemLocked || t.id === 'tmpl-standard-product-code' ? `<span class="badge" style="background:#F4F4F5; color:#18181B; font-size:0.65rem; padding:0.15rem 0.45rem; border-radius:4px; border:1px solid #E4E4E7;">Permanent Standard</span>` : ''}
                                    ${t.isDefault ? `<span class="badge" style="background:#18181B; color:#FFF; font-size:0.65rem; padding:0.15rem 0.45rem; border-radius:4px;">Default</span>` : ''}
                                </div>
                            </div>
                            <div style="font-size: 0.8rem; color: #71717A; line-height: 1.35;">${escapeHtml(t.description || '')}</div>
                        </div>
                        <div style="font-family: monospace; font-size: 0.82rem; font-weight: 700; color: #18181B; background: #FAFAFA; padding: 0.45rem 0.65rem; border-radius: 6px; border: 1px solid #E4E4E7; display:flex; align-items:center; justify-content:space-between;">
                            <span>Sample: <strong>${escapeHtml(sample)}</strong></span>
                            <span style="font-size:0.72rem; color:#71717A; white-space:nowrap;">Select ;</span>
                        </div>
                    </div>
                `;
            }).join('');

            gridContainer.querySelectorAll('.tmpl-picker-item').forEach(item => {
                item.addEventListener('click', async () => {
                    const targetId = item.dataset.id;
                    let tmpl = null;
                    try {
                        tmpl = await codeService.getTemplateById(targetId);
                    } catch (e) { }
                    if (!tmpl) {
                        tmpl = templates.find(t => t.id === targetId);
                    }
                    closeModal();
                    if (tmpl && typeof onSelected === 'function') {
                        onSelected(tmpl);
                    }
                });
            });
        };

        renderTemplateCards('');
        searchInput?.addEventListener('input', (e) => {
            renderTemplateCards(e.target.value);
        });
        setTimeout(() => searchInput?.focus(), 80);
    }

    function checkVariationsEmpty() {
        const varListEl = container.querySelector('#prd-variations-list');
        const varEmptyMsg = container.querySelector('#prd-no-variations-msg');
        if (!varListEl || !varEmptyMsg) return;
        varEmptyMsg.style.display = varListEl.children.length === 0 ? 'block' : 'none';
    }

    function clearVariations() {
        const varListEl = container.querySelector('#prd-variations-list');
        if (varListEl) varListEl.innerHTML = '';
        checkVariationsEmpty();
    }

    // Advanced 2-Row Variation Block with Realtime Barcoding, Scanning & Template Controls
    function addVariationRow(sizeFlavor = '', upcCode = '', autoGenerateBarcode = false) {
        const varListEl = container.querySelector('#prd-variations-list');
        if (!varListEl) return;
        const row = document.createElement('div');
        row.className = 'prd-variation-item-row';
        row.style.cssText = 'display:flex; flex-direction:column; gap:0.6rem; background:#FFFFFF; padding:0.85rem 1rem; border-radius:12px; border:1.5px solid var(--border-color); box-shadow:0 1px 3px rgba(0,0,0,0.02); transition:all 0.15s ease;';

        row.innerHTML = `
            <!-- Row 1: Variation Name -->
            <div style="display:flex; align-items:center; justify-content:space-between; gap:0.75rem;">
                <div style="flex:1; display:flex; align-items:center; gap:0.5rem;">
                    <span style="font-size:0.75rem; font-weight:700; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.04em;">Variation Name:</span>
                    <input type="text" class="form-control var-size-input" placeholder="e.g. 500g, Strawberry, Large, Blue..." value="${escapeHtml(sizeFlavor || '')}" style="flex:1; padding:0.45rem 0.65rem; font-size:0.86rem; font-weight:600;">
                </div>
                <button type="button" class="btn-remove-var" style="background:#FAFAFA; border:1px solid #E4E4E7; border-radius:6px; color:#EF4444; cursor:pointer; padding:0.25rem 0.55rem; font-size:0.85rem; display:inline-flex; align-items:center; gap:3px;" title="Delete variation">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    <span>Remove</span>
                </button>
            </div>

            <!-- Row 2: Barcode & Options (Scan - Gen - Template) -->
            <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:nowrap;">
                <div style="flex:1; position:relative;">
                    <input type="text" class="form-control var-upc-input" placeholder="UPC / Barcode" value="${escapeHtml(upcCode || '')}" style="width:100%; padding:0.45rem 0.65rem; font-size:0.85rem; font-family:monospace; font-weight:700;">
                </div>
                <!-- Scan Button -->
                <button type="button" class="btn btn-secondary var-btn-scan" style="padding:0.45rem 0.65rem; font-size:0.75rem; font-weight:700; display:inline-flex; align-items:center; gap:3px; white-space:nowrap;" title="Scan Barcode for this Variant">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"></path><line x1="7" y1="12" x2="17" y2="12"></line></svg>
                    Scan
                </button>
                <!-- Gen Button -->
                <button type="button" class="btn btn-secondary var-btn-gen" style="padding:0.45rem 0.65rem; font-size:0.75rem; font-weight:700; display:inline-flex; align-items:center; gap:3px; white-space:nowrap;" title="Generate Barcode for this Variant">
                    <svg class="var-gen-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 5v14"></path><path d="M8 5v14"></path><path d="M12 5v14"></path><path d="M17 5v14"></path><path d="M21 5v14"></path></svg>
                    <span class="var-gen-text">Gen</span>
                </button>
                <!-- Template Button -->
                <button type="button" class="btn btn-secondary var-btn-tmpl" style="padding:0.45rem 0.65rem; font-size:0.75rem; font-weight:700; display:inline-flex; align-items:center; gap:3px; white-space:nowrap;" title="Pick Template for this Variant">
                    Template &darr;
                </button>
            </div>
        `;

        const sizeInput = row.querySelector('.var-size-input');
        const upcInput = row.querySelector('.var-upc-input');
        const btnScan = row.querySelector('.var-btn-scan');
        const btnGen = row.querySelector('.var-btn-gen');
        const btnTmpl = row.querySelector('.var-btn-tmpl');

        sizeInput.addEventListener('input', checkProductDirty);
        upcInput.addEventListener('input', checkProductDirty);

        row.querySelector('.btn-remove-var').addEventListener('click', () => {
            row.remove();
            checkVariationsEmpty();
            checkProductDirty();
        });

        // Scan button for variant
        btnScan.addEventListener('click', () => {
            openBarcodeScannerDialog((scannedCode) => {
                upcInput.value = scannedCode;
                checkProductDirty();
                showAlert.success(`Applied scanned barcode to variant: ${scannedCode}`);
            });
        });

        // Generator helper for variant
        const generateVariantBarcode = async (templateToUse = null) => {
            const codeService = getCodeStudioService(workspaceId);
            btnGen.disabled = true;
            const originalHtml = btnGen.innerHTML;
            btnGen.innerHTML = `
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="spin-icon" style="animation: spin 0.8s linear infinite;"><line x1="12" y1="2" x2="12" y2="6"></line><line x1="12" y1="18" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"></line><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="6" y2="12"></line><line x1="18" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"></line><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"></line></svg>
                <span>Generating...</span>
            `;

            try {
                const tmpl = templateToUse || selectedVariationTemplate || await codeService.getDefaultTemplate();
                const nextSeq = await codeService.atomicGetNextSequence(tmpl.id || 'default_supermarket');
                const pName = container.querySelector('#prd-name')?.value.trim() || '';
                const pCat = container.querySelector('#prd-category')?.value.trim() || '';
                const vName = sizeInput.value.trim();

                let candidate = codeService.assembleCode(tmpl.blocks, tmpl, {
                    sequence: nextSeq,
                    product: { name: pName, category: pCat },
                    variation: { sizeFlavor: vName }
                });

                const check = await codeService.checkCodeUniqueness(candidate);
                if (!check.isUnique) {
                    const fallbackSeq = await codeService.atomicGetNextSequence(tmpl.id || 'default_supermarket');
                    candidate = codeService.assembleCode(tmpl.blocks, tmpl, {
                        sequence: fallbackSeq,
                        product: { name: pName, category: pCat },
                        variation: { sizeFlavor: vName }
                    });
                }

                await codeService.reserveCode(candidate, 'product_draft', 60, { template: tmpl.name, variant: vName });
                upcInput.value = candidate;
                checkProductDirty();
                showAlert.success(`Generated variant code "${candidate}" using "${tmpl.name}".`);
            } catch (err) {
                console.error("Variant code generation error:", err);
                showAlert.error(`Variant code generation failed: ${err.message}`);
            } finally {
                btnGen.disabled = false;
                btnGen.innerHTML = originalHtml;
            }
        };

        btnGen.addEventListener('click', () => generateVariantBarcode());

        // Template button for variant
        btnTmpl.addEventListener('click', () => {
            const codeService = getCodeStudioService(workspaceId);
            openTemplateSelectionDialog(codeService, (chosenTmpl) => {
                generateVariantBarcode(chosenTmpl);
            });
        });

        varListEl.appendChild(row);
        checkVariationsEmpty();
        checkProductDirty();

        // If batch generator is running / enabled and no UPC was supplied, auto-generate barcode immediately
        if ((autoGenerateBarcode || isVarBatchAutoBarcodeActive) && !upcCode) {
            generateVariantBarcode();
        }
    }

    function setupMainViewEvents() {
        const userRestrictions = getUserRestrictions();
        const codeService = getCodeStudioService(workspaceId);
        const formContainer = container.querySelector('#product-form-container');
        const form = container.querySelector('#product-form');
        const catSelect = container.querySelector('#prd-category');

        // Populate Category Dropdowns with colored chip indicators
        const updateCategoryChip = () => {
            const val = catSelect?.value;
            const previewChip = container.querySelector('#prd-cat-chip-preview');
            const chipDot = container.querySelector('#prd-cat-chip-dot');
            const chipName = container.querySelector('#prd-cat-chip-name');
            if (!previewChip || !chipDot || !chipName) return;
            const foundCat = categoriesList.find(c => c.uniqueId === val || c.id === val || c.name === val);
            if (foundCat) {
                const color = foundCat.color || '#10B981';
                previewChip.style.display = 'inline-flex';
                chipDot.style.background = color;
                chipName.textContent = foundCat.name;
                previewChip.style.borderColor = color + '40';
                previewChip.style.background = color + '14';
            } else {
                previewChip.style.display = 'none';
            }
        };

        if (catSelect) {
            catSelect.innerHTML = '<option value="">Select Category</option>' +
                categoriesList.map(c => `<option value="${c.uniqueId || c.id}">● ${escapeHtml(c.name)}</option>`).join('');
            catSelect.addEventListener('change', updateCategoryChip);
            updateCategoryChip();
        }
        const filterCat = container.querySelector('#filter-category');
        if (filterCat) {
            filterCat.innerHTML = '<option value="all">All Categories</option>' +
                categoriesList.map(c => `<option value="${c.uniqueId || c.id}">● ${escapeHtml(c.name)}</option>`).join('');
        }

        container.querySelector('#filter-search')?.addEventListener('input', () => {
            currentPage = 1;
            renderProductList();
        });
        container.querySelector('#filter-sort')?.addEventListener('change', () => {
            currentPage = 1;
            renderProductList();
        });
        container.querySelector('#filter-category')?.addEventListener('change', () => {
            currentPage = 1;
            renderProductList();
        });

        // 1. Layout & Theme Drawer Controls — portal to document.body so blur covers left sidebar
        const drawerEl = container.querySelector('#prd-layout-drawer');
        const overlayEl = container.querySelector('#prd-layout-drawer-overlay');
        document.querySelectorAll('body > #prd-layout-drawer, body > #prd-layout-drawer-overlay').forEach(node => {
            if (node !== drawerEl && node !== overlayEl) node.remove();
        });
        if (overlayEl && overlayEl.parentElement !== document.body) {
            document.body.appendChild(overlayEl);
        }
        if (drawerEl && drawerEl.parentElement !== document.body) {
            document.body.appendChild(drawerEl);
        }

        const openLayoutDrawer = () => {
            if (drawerEl && overlayEl) {
                drawerEl.style.display = 'flex';
                overlayEl.style.display = 'block';
                setTimeout(() => {
                    drawerEl.classList.add('open');
                    overlayEl.classList.add('open');
                }, 10);
            }
        };

        const closeLayoutDrawer = () => {
            if (drawerEl && overlayEl) {
                drawerEl.classList.remove('open');
                overlayEl.classList.remove('open');
                setTimeout(() => {
                    drawerEl.style.display = 'none';
                    overlayEl.style.display = 'none';
                }, 280);
            }
        };

        container.querySelector('#btn-open-layout-drawer')?.addEventListener('click', openLayoutDrawer);
        drawerEl?.querySelector('#prd-layout-drawer-close')?.addEventListener('click', closeLayoutDrawer);
        overlayEl?.addEventListener('click', closeLayoutDrawer);

        // 2. Theme Selection inside Drawer
        const currentTheme = document.documentElement.getAttribute('data-theme') || localStorage.getItem('pricelister_theme') || 'monochrome';
        drawerEl?.querySelectorAll('.prd-theme-btn').forEach(btn => {
            const th = btn.getAttribute('data-theme');
            if (th === currentTheme) {
                btn.style.borderColor = '#0f172a';
                btn.style.background = '#f8fafc';
                btn.style.fontWeight = '700';
            }
            btn.addEventListener('click', () => {
                document.documentElement.setAttribute('data-theme', th);
                localStorage.setItem('pricelister_theme', th);
                drawerEl?.querySelectorAll('.prd-theme-btn').forEach(b => {
                    const isActive = (b.getAttribute('data-theme') === th);
                    b.style.borderColor = isActive ? '#0f172a' : '#cbd5e1';
                    b.style.background = isActive ? '#f8fafc' : '#ffffff';
                    b.style.fontWeight = isActive ? '700' : '500';
                });
                showAlert.success(`Theme switched to ${th.toUpperCase()}`);
            });
        });

        // 3. Layout Selector (Inside Drawer: 8 Layout Modes)
        drawerEl?.querySelectorAll('.prd-layout-pill-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const layout = e.currentTarget.getAttribute('data-layout');
                if (layout) {
                    currentLayout = layout;
                    localStorage.setItem('pricelister_product_layout', layout);
                    drawerEl?.querySelectorAll('.prd-layout-pill-btn').forEach(b => b.classList.remove('active'));
                    e.currentTarget.classList.add('active');

                    const labelEl = container.querySelector('#current-layout-label');
                    if (labelEl) labelEl.textContent = layoutDisplayNames[layout] || layout;

                    const tblContainer = container.querySelector('#prd-table-card-container');
                    const gridContainer = container.querySelector('#prd-grid-card-container');
                    if (tblContainer) tblContainer.style.display = currentLayout === 'list' ? 'block' : 'none';
                    if (gridContainer) gridContainer.style.display = currentLayout !== 'list' ? 'block' : 'none';

                    currentPage = 1;
                    closeLayoutDrawer();
                    renderProductList();
                }
            });
        });

        // 4. Select All Checkbox
        container.querySelector('#prd-select-all')?.addEventListener('change', (e) => {
            const isChecked = e.currentTarget.checked;
            container.querySelectorAll('.prd-select-chk').forEach(chk => {
                chk.checked = isChecked;
                const id = chk.getAttribute('data-id');
                if (id) {
                    if (isChecked) selectedProductIds.add(id);
                    else selectedProductIds.delete(id);
                }
            });
            updateBatchBar();
        });

        // 5. Multi-Product Batch Actions
        // Batch Action A: Change Category
        const getBatchCategoryModal = () => {
            return document.getElementById('batch-category-modal') || container.querySelector('#batch-category-modal');
        };

        container.querySelector('#btn-batch-category')?.addEventListener('click', () => {
            if (selectedProductIds.size === 0) return;
            const modal = getBatchCategoryModal();
            if (!modal) return;
            if (modal.parentElement !== document.body) {
                document.body.appendChild(modal);
            }
            const catDropdown = modal.querySelector('#batch-cat-dropdown');
            const catCount = modal.querySelector('#batch-cat-count');
            if (catDropdown) {
                catDropdown.innerHTML = categoriesList.map(c => `<option value="${c.uniqueId || c.id}">${c.name}</option>`).join('');
            }
            if (catCount) catCount.textContent = selectedProductIds.size;
            modal.style.display = 'flex';
        });

        // Event delegation for batch category modal buttons whether inside container or mounted on document.body
        if (!window.__batchCatClickBound) {
            window.__batchCatClickBound = true;
            document.addEventListener('click', async (e) => {
                const closeBtn = e.target.closest('#batch-cat-close');
                const cancelBtn = e.target.closest('#batch-cat-cancel');
                const confirmBtn = e.target.closest('#batch-cat-confirm');

                if (closeBtn || cancelBtn) {
                    const modal = getBatchCategoryModal();
                    if (modal) modal.style.display = 'none';
                    return;
                }

                if (confirmBtn) {
                    const modal = getBatchCategoryModal();
                    if (!modal) return;
                    const targetCat = modal.querySelector('#batch-cat-dropdown')?.value;
                    if (!targetCat) {
                        showAlert.error('Please select a target category.');
                        return;
                    }
                    const count = selectedProductIds.size;
                    if (count === 0) {
                        modal.style.display = 'none';
                        return;
                    }
                    try {
                        const targetCatObj = categoriesList.find(c => c.uniqueId === targetCat || c.id === targetCat || c.name === targetCat);
                        const targetCatName = targetCatObj ? targetCatObj.name : targetCat;
                        for (const id of selectedProductIds) {
                            await productService.updateProduct(id, { category: targetCat }, userRestrictions, currentUser.uid);
                        }
                        showAlert.success(`Successfully updated category to "${targetCatName}" for ${count} product(s)!`);
                        selectedProductIds.clear();
                        modal.style.display = 'none';
                        activeProducts = await productService.getAllActiveProducts();
                        renderProductList();
                        updateBatchBar();
                    } catch (err) {
                        showAlert.error(err.message || 'Failed to update category for selected products');
                    }
                }
            });
        }

        // Batch Action B: Transfer to Market Updator for mass detail editing
        container.querySelector('#btn-batch-transfer-market')?.addEventListener('click', () => {
            if (selectedProductIds.size === 0) {
                showAlert.error('Please select at least 1 product to transfer.');
                return;
            }
            const selectedProds = activeProducts.filter(p => selectedProductIds.has(p.id));
            sessionStorage.setItem('plister_market_batch_transfer', JSON.stringify(selectedProds));
            showAlert.success(`Transferred ${selectedProds.length} products into Market Updator!`);
            window.location.hash = '#/market-inserter';
        });

        // Batch Action C: Delete Selected
        container.querySelector('#btn-batch-delete')?.addEventListener('click', async () => {
            const count = selectedProductIds.size;
            if (count === 0) return;
            const confirmed = await confirmItemDeletion({
                workspaceId: effectiveWsId,
                currentUser,
                itemType: 'Products',
                itemName: `${count} selected`,
                fallbackConfirmMsg: `Are you sure you want to permanently delete all ${count} selected product(s)? This action cannot be undone.`
            });
            if (!confirmed) return;
            try {
                for (const id of selectedProductIds) {
                    await productService.deleteProduct(id, userRestrictions, currentUser.uid);
                }
                recordAuditLog(effectiveWsId, {
                    action: 'Deleted multiple products',
                    category: 'Catalog',
                    target: `${count} product(s)`,
                    details: `Batch deleted ${count} selected product(s)`,
                    currentUser
                }).catch(() => {});
                showAlert.success(`Successfully deleted ${count} product(s).`);
                selectedProductIds.clear();
                activeProducts = await productService.getAllActiveProducts();
                renderProductList();
                updateBatchBar();
            } catch (err) {
                showAlert.error(err.message || 'Failed to delete selected products');
            }
        });

        // Batch Action D: Clear Selection
        container.querySelector('#btn-batch-clear')?.addEventListener('click', () => {
            selectedProductIds.clear();
            container.querySelectorAll('.prd-select-chk').forEach(c => c.checked = false);
            const selectAll = container.querySelector('#prd-select-all');
            if (selectAll) selectAll.checked = false;
            updateBatchBar();
        });

        // Batch Action E: Select All / Deselect All Button
        container.querySelector('#btn-batch-select-all')?.addEventListener('click', () => {
            const allActiveIds = activeProducts.map(p => p.id);
            const allSelected = allActiveIds.length > 0 && allActiveIds.every(id => selectedProductIds.has(id));
            if (allSelected) {
                selectedProductIds.clear();
            } else {
                allActiveIds.forEach(id => selectedProductIds.add(id));
            }
            container.querySelectorAll('.prd-select-chk').forEach(c => {
                c.checked = selectedProductIds.has(c.getAttribute('data-id'));
            });
            updateBatchBar();
        });

        // Batch Action F: Invert Selection
        container.querySelector('#btn-batch-invert')?.addEventListener('click', () => {
            const allActiveIds = activeProducts.map(p => p.id);
            allActiveIds.forEach(id => {
                if (selectedProductIds.has(id)) {
                    selectedProductIds.delete(id);
                } else {
                    selectedProductIds.add(id);
                }
            });
            container.querySelectorAll('.prd-select-chk').forEach(c => {
                c.checked = selectedProductIds.has(c.getAttribute('data-id'));
            });
            updateBatchBar();
        });

        // Keyboard Shortcut: Ctrl+A / Cmd+A when multi-selection is active
        const handleProductsCtrlA = (e) => {
            if (!container || !container.isConnected) return;
            if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
                if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
                if (selectedProductIds.size > 0) {
                    e.preventDefault();
                    activeProducts.forEach(p => selectedProductIds.add(p.id));
                    container.querySelectorAll('.prd-select-chk').forEach(c => c.checked = true);
                    updateBatchBar();
                }
            }
        };
        window.removeEventListener('keydown', container.__prdKeyHandler);
        container.__prdKeyHandler = handleProductsCtrlA;
        window.addEventListener('keydown', handleProductsCtrlA);

        // Prev / Next Pagination Buttons
        container.querySelector('#prd-page-prev')?.addEventListener('click', () => {
            if (currentPage > 1) {
                currentPage--;
                renderProductList();
            }
        });
        container.querySelector('#prd-page-next')?.addEventListener('click', () => {
            currentPage++;
            renderProductList();
        });

        const btnAddVar = container.querySelector('#btn-add-variation-row');
        if (btnAddVar) {
            btnAddVar.addEventListener('click', () => addVariationRow('', '', isVarBatchAutoBarcodeActive));
        }

        // Realtime Variation Batch Auto-Barcode Toggle
        const btnToggleVarBatch = container.querySelector('#btn-toggle-var-batch');
        const varBatchLabel = container.querySelector('#var-batch-label');
        if (btnToggleVarBatch && varBatchLabel) {
            btnToggleVarBatch.addEventListener('click', () => {
                isVarBatchAutoBarcodeActive = !isVarBatchAutoBarcodeActive;
                if (isVarBatchAutoBarcodeActive) {
                    btnToggleVarBatch.style.background = '#18181B';
                    btnToggleVarBatch.style.color = '#FFFFFF';
                    varBatchLabel.textContent = 'Batch Auto-Barcode: ON';
                    showAlert.info("Batch generator active. Newly added variations will automatically get barcodes generated.");
                } else {
                    btnToggleVarBatch.style.background = '#FAFAFA';
                    btnToggleVarBatch.style.color = '#18181B';
                    varBatchLabel.textContent = 'Batch Auto-Barcode: OFF';
                }
            });
        }

        // Variation Template Selection Dialog
        const btnVarTmplDialog = container.querySelector('#btn-var-template-dialog');
        const varCurrentTmplLabel = container.querySelector('#var-current-tmpl-label');
        if (btnVarTmplDialog) {
            btnVarTmplDialog.addEventListener('click', () => {
                openTemplateSelectionDialog(codeService, (chosenTmpl) => {
                    selectedVariationTemplate = chosenTmpl;
                    if (varCurrentTmplLabel) {
                        varCurrentTmplLabel.textContent = chosenTmpl.name;
                    }
                    showAlert.success(`Selected template "${chosenTmpl.name}" for variations.`);
                });
            });
        }

        // Main Product Scan Barcode Button
        const btnScanMainUpc = container.querySelector('#btn-scan-main-upc');
        if (btnScanMainUpc) {
            btnScanMainUpc.addEventListener('click', () => {
                openBarcodeScannerDialog((scannedCode) => {
                    const upcInput = container.querySelector('#prd-upc');
                    if (upcInput) {
                        upcInput.value = scannedCode;
                        const pill = container.querySelector('#prd-code-status-pill');
                        if (pill) {
                            pill.textContent = 'Scanned Code';
                            pill.style.background = '#18181B';
                            pill.style.color = '#FFFFFF';
                        }
                        checkProductDirty();
                        showAlert.success(`Scanned barcode: ${scannedCode}`);
                    }
                });
            });
        }

        form?.querySelectorAll('input, select, textarea').forEach(el => {
            el.addEventListener('input', () => {
                checkProductDirty();
                if (el.classList.contains('prd-calc-trigger')) {
                    updateLiveProfitSummary();
                }
            });
            el.addEventListener('change', () => {
                checkProductDirty();
                if (el.classList.contains('prd-calc-trigger')) {
                    updateLiveProfitSummary();
                }
            });
        });

        // Mount Smart Unsaved Changes Indicator on form header
        const titleBadgeRow = container.querySelector('#prd-form-title')?.parentElement;
        if (titleBadgeRow) {
            prdUnsavedIndicator = draftManager.mountUnsavedIndicator(titleBadgeRow, {
                formType: 'Product Form',
                onSave: () => {
                    const submitBtn = container.querySelector('#prd-submit-btn');
                    if (submitBtn && !submitBtn.disabled) {
                        form.requestSubmit();
                    } else {
                        showAlert.info("Please complete all required fields (*) before saving.");
                    }
                }
            });
        }

        // Add Product Click
        container.querySelector('#btn-add-product')?.addEventListener('click', async () => {
            form.reset();
            clearVariations();
            container.querySelector('#prd-id').value = '';
            updateImagePreview('');
            selectedMainTemplate = null;
            selectedVariationTemplate = null;
            isVarBatchAutoBarcodeActive = false;

            const btnToggleVarBatch = container.querySelector('#btn-toggle-var-batch');
            const varBatchLabel = container.querySelector('#var-batch-label');
            if (btnToggleVarBatch && varBatchLabel) {
                btnToggleVarBatch.style.background = '#FAFAFA';
                btnToggleVarBatch.style.color = '#18181B';
                varBatchLabel.textContent = 'Batch Auto-Barcode: OFF';
            }

            const tmplLabel = container.querySelector('#prd-current-tmpl-label');
            if (tmplLabel) {
                try {
                    const def = await codeService.getDefaultTemplate();
                    tmplLabel.textContent = def?.name || 'Standard Product Code';
                } catch (e) {
                    tmplLabel.textContent = 'Standard Product Code';
                }
            }

            const badgeEl = container.querySelector('#prd-form-badge');
            if (badgeEl) badgeEl.textContent = 'New Catalog Entry';
            container.querySelector('#prd-form-title').textContent = 'Add New Product';

            const submitBtn = container.querySelector('#prd-submit-btn');
            if (submitBtn) {
                submitBtn.innerHTML = `
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
                    <span>Save Product</span>
                `;
            }

            updateLiveProfitSummary();
            initialProductSnapshot = null;

            const restored = restoreProductDraftIfAny('new');
            if (restored) {
                showAlert.info("Restored your progressive unsaved product draft.");
            }

            checkProductDirty();
            showProductEditorView();
        });

        // Product Code Generation Engine & Assistant
        // (codeService is initialized at the top of setupMainViewEvents)

        // Mode A: Auto-Generate using Workspace Default/Selected Template with Loading State
        const btnGenUpc = container.querySelector('#btn-generate-upc');
        btnGenUpc?.addEventListener('click', async () => {
            if (btnGenUpc.disabled) return;
            const originalHtml = btnGenUpc.innerHTML;
            btnGenUpc.disabled = true;
            btnGenUpc.innerHTML = `
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="spin-icon" style="animation: spin 0.8s linear infinite;"><line x1="12" y1="2" x2="12" y2="6"></line><line x1="12" y1="18" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"></line><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="6" y2="12"></line><line x1="18" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"></line><line x1="16.24" y1="7.76" x2="19.07" y2="4.93"></line></svg>
                <span>Generating...</span>
            `;

            try {
                const targetTmpl = selectedMainTemplate || await codeService.getDefaultTemplate();
                const nextSeq = await codeService.atomicGetNextSequence(targetTmpl.id || 'default_supermarket');
                const pName = container.querySelector('#prd-name')?.value.trim() || '';
                const pCat = container.querySelector('#prd-category')?.value.trim() || '';

                let candidate = codeService.assembleCode(targetTmpl.blocks, targetTmpl, {
                    sequence: nextSeq,
                    product: { name: pName, category: pCat }
                });

                // Collision detection verification
                const check = await codeService.checkCodeUniqueness(candidate);
                if (!check.isUnique) {
                    const fallbackSeq = await codeService.atomicGetNextSequence(targetTmpl.id || 'default_supermarket');
                    candidate = codeService.assembleCode(targetTmpl.blocks, targetTmpl, {
                        sequence: fallbackSeq,
                        product: { name: pName, category: pCat }
                    });
                }

                // Reserve the code safely
                await codeService.reserveCode(candidate, 'product_draft', 60, { template: targetTmpl.name });

                const upcInput = container.querySelector('#prd-upc');
                if (upcInput) {
                    upcInput.value = candidate;
                    const pill = container.querySelector('#prd-code-status-pill');
                    if (pill) {
                        pill.textContent = 'Reserved';
                        pill.style.background = '#ffffffff';
                        pill.style.color = '#0e0e0eff';
                    }
                    const tmplLabel = container.querySelector('#prd-current-tmpl-label');
                    if (tmplLabel) {
                        tmplLabel.textContent = targetTmpl.name;
                    }
                    checkProductDirty();
                    showAlert.success(`Generated code "${candidate}" using "${targetTmpl.name}".`);
                }
            } catch (err) {
                console.error("Auto code generation error:", err);
                showAlert.error(`Code generation failed: ${err.message}`);
            } finally {
                btnGenUpc.disabled = false;
                btnGenUpc.innerHTML = originalHtml;
            }
        });

        // Mode B: Choose Template Modal (Topmost Level Overlay)
        container.querySelector('#btn-code-assistant')?.addEventListener('click', async () => {
            openTemplateSelectionDialog(codeService, async (tmpl) => {
                selectedMainTemplate = tmpl;
                const tmplLabel = container.querySelector('#prd-current-tmpl-label');
                if (tmplLabel) {
                    tmplLabel.textContent = tmpl.name;
                }

                if (btnGenUpc) {
                    btnGenUpc.click();
                }
            });
        });

        // Mode C: Manual Entry Uniqueness Checking
        let uniquenessTimer = null;
        container.querySelector('#prd-upc')?.addEventListener('input', (e) => {
            clearTimeout(uniquenessTimer);
            const val = e.target.value.trim();
            const pill = container.querySelector('#prd-code-status-pill');
            if (!val) {
                if (pill) {
                    pill.textContent = 'Custom Code';
                    pill.style.background = '#F4F4F5';
                    pill.style.color = '#18181B';
                }
                return;
            }
            uniquenessTimer = setTimeout(async () => {
                const check = await codeService.checkCodeUniqueness(val, container.querySelector('#prd-id')?.value);
                if (pill) {
                    if (check.isUnique) {
                        pill.textContent = 'Unique Code';
                        pill.style.background = '#F4F4F5';
                        pill.style.color = '#18181B';
                        pill.style.border = '1px solid #E4E4E7';
                    } else {
                        pill.textContent = 'Already in Use';
                        pill.style.background = '#F4F4F5';
                        pill.style.color = '#71717A';
                        pill.style.border = '1px solid #18181B';
                    }
                }
            }, 300);
        });

        // Quantity Stepper Buttons
        container.querySelectorAll('.prd-stepper-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const step = parseInt(e.currentTarget.getAttribute('data-step') || '0', 10);
                const qtyInput = container.querySelector('#prd-qty');
                if (qtyInput) {
                    const cur = parseInt(qtyInput.value || '0', 10) || 0;
                    qtyInput.value = Math.max(0, cur + step);
                    updateLiveProfitSummary();
                    checkProductDirty();
                }
            });
        });

        // Date Picker & Free-Text Input Sync for Mfg & Exp Dates
        const mfgInput = container.querySelector('#prd-mfg-date');
        const mfgPicker = container.querySelector('#prd-mfg-picker');
        if (mfgPicker && mfgInput) {
            mfgPicker.addEventListener('change', () => {
                if (mfgPicker.value) {
                    mfgInput.value = normalizeProductDate(mfgPicker.value);
                    checkProductDirty();
                }
            });
            mfgInput.addEventListener('blur', () => {
                if (mfgInput.value.trim()) {
                    mfgInput.value = normalizeProductDate(mfgInput.value.trim());
                }
            });
        }

        const expInput = container.querySelector('#prd-exp-date');
        const expPicker = container.querySelector('#prd-exp-picker');
        if (expPicker && expInput) {
            expPicker.addEventListener('change', () => {
                if (expPicker.value) {
                    expInput.value = normalizeProductDate(expPicker.value);
                    checkProductDirty();
                }
            });
            expInput.addEventListener('blur', () => {
                if (expInput.value.trim()) {
                    expInput.value = normalizeProductDate(expInput.value.trim());
                }
            });
        }

        // Quick Markup Preset Chips
        container.querySelectorAll('.prd-quick-chip[data-markup]').forEach(chip => {
            chip.addEventListener('click', (e) => {
                const markup = parseFloat(e.currentTarget.getAttribute('data-markup') || '0');
                const cost = parseFloat(container.querySelector('#prd-cost-price')?.value || 0) || 0;
                if (cost > 0) {
                    const newSale = Math.round((cost * (1 + markup / 100)) * 100) / 100;
                    const saleInput = container.querySelector('#prd-sale-price');
                    if (saleInput) {
                        saleInput.value = newSale.toFixed(2);
                        updateLiveProfitSummary();
                        checkProductDirty();
                    }
                } else {
                    showAlert.info("Please enter a Cost Price first to apply markup presets.");
                }
            });
        });
        // Image Upload Handler + Dropzone Integration
        const prdFileInput = container.querySelector('#prd-image-file');
        const prdDropzone = container.querySelector('#prd-media-dropzone');
        const uploadLabel = container.querySelector('#prd-upload-label-text');

        const handleProductImageFile = async (file) => {
            if (!file || !file.type.startsWith('image/')) {
                showAlert.error('Please select or drop a valid image file (PNG, JPG, WEBP).');
                return;
            }
            try {
                if (uploadLabel) uploadLabel.textContent = 'Uploading...';
                if (prdDropzone) {
                    prdDropzone.style.opacity = '0.7';
                }

                const url = await storageService.uploadImage(file, workspaceId);

                const prdImgInput = container.querySelector('#prd-image');
                if (prdImgInput) prdImgInput.value = url;
                updateImagePreview(url);
                checkProductDirty();
                showAlert.success('Image uploaded successfully');
            } catch (error) {
                showAlert.error('Image upload failed: ' + (error.message || 'Error'));
            } finally {
                if (uploadLabel) uploadLabel.textContent = 'Upload Image';
                if (prdDropzone) prdDropzone.style.opacity = '1';
            }
        };

        if (prdFileInput) {
            prdFileInput.addEventListener('change', async (e) => {
                const file = e.target.files && e.target.files[0];
                if (file) {
                    await handleProductImageFile(file);
                }
            });
        }

        if (prdDropzone && prdFileInput) {
            prdDropzone.style.cursor = 'pointer';
            prdDropzone.setAttribute('title', 'Click or Drag & Drop product image here');

            prdDropzone.addEventListener('click', (e) => {
                if (!e.target.closest('#btn-clear-img')) {
                    prdFileInput.click();
                }
            });

            ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(evtName => {
                prdDropzone.addEventListener(evtName, (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                });
            });

            ['dragenter', 'dragover'].forEach(evtName => {
                prdDropzone.addEventListener(evtName, () => {
                    prdDropzone.style.borderColor = '#18181B';
                    prdDropzone.style.background = 'rgba(225, 29, 72, 0.05)';
                    prdDropzone.style.transform = 'scale(1.01)';
                });
            });

            ['dragleave', 'drop'].forEach(evtName => {
                prdDropzone.addEventListener(evtName, () => {
                    prdDropzone.style.borderColor = 'var(--border-color)';
                    prdDropzone.style.background = 'var(--surface-50)';
                    prdDropzone.style.transform = 'scale(1)';
                });
            });

            prdDropzone.addEventListener('drop', async (e) => {
                const dt = e.dataTransfer;
                if (dt && dt.files && dt.files.length > 0) {
                    await handleProductImageFile(dt.files[0]);
                }
            });
        }

        // Direct Image URL Input Handler
        container.querySelector('#prd-image')?.addEventListener('input', (e) => {
            updateImagePreview(e.target.value);
            checkProductDirty();
        });

        // Clear Image Handler
        container.querySelector('#btn-clear-img')?.addEventListener('click', () => {
            const imgInput = container.querySelector('#prd-image');
            if (imgInput) imgInput.value = '';
            updateImagePreview('');
            checkProductDirty();
        });

        // Quick Category Modal
        const catModal = container.querySelector('#quick-category-modal');
        const catNameInput = container.querySelector('#quick-cat-name');
        const catColorInput = container.querySelector('#quick-cat-color');
        const btnQuickCat = container.querySelector('#btn-quick-cat');
        const btnSaveCat = container.querySelector('#quick-cat-save-btn');
        const btnCancelCat = container.querySelector('#quick-cat-cancel-btn');
        const btnCloseCat = container.querySelector('#quick-cat-close-btn');

        if (btnQuickCat) {
            btnQuickCat.addEventListener('click', () => {
                catNameInput.value = '';
                catColorInput.value = '#18181B';
                btnSaveCat.disabled = true;
                catModal.style.display = 'flex';
                catNameInput.focus();
            });
        }

        container.querySelectorAll('.quick-color-preset').forEach(preset => {
            preset.addEventListener('click', (e) => {
                const color = e.currentTarget.getAttribute('data-color');
                if (color && catColorInput) {
                    catColorInput.value = color;
                }
            });
        });

        catNameInput?.addEventListener('input', (e) => {
            btnSaveCat.disabled = !e.target.value.trim();
        });

        btnCancelCat?.addEventListener('click', () => {
            catModal.style.display = 'none';
        });

        btnCloseCat?.addEventListener('click', () => {
            catModal.style.display = 'none';
        });

        btnSaveCat?.addEventListener('click', async () => {
            const catName = catNameInput.value;
            const catColor = catColorInput.value;

            if (!catName || catName.trim() === '') {
                showAlert.error("Category name is required.");
                return;
            }

            btnSaveCat.disabled = true;
            btnSaveCat.textContent = 'Saving...';

            try {
                await categoryService.addCategory({ name: catName.trim(), color: catColor }, currentUser.uid);
                showAlert.success("Category added!");

                categoriesList = await categoryService.getAllCategories();
                catSelect.innerHTML = '<option value="">Select Category</option>' +
                    categoriesList.map(c => `<option value="${c.uniqueId || c.id}">${c.name}</option>`).join('');

                const newCat = categoriesList.find(c => c.name.toLowerCase() === catName.trim().toLowerCase());
                if (newCat) catSelect.value = newCat.uniqueId || newCat.id;

                catModal.style.display = 'none';
                checkProductDirty();
            } catch (err) {
                showAlert.error(err.message);
            } finally {
                btnSaveCat.disabled = false;
                btnSaveCat.textContent = 'Save Category';
            }
        });

        // Cancel Form (both top and bottom triggers)
        const handleCancelForm = async () => {
            if (isProductFormDirty()) {
                const leave = await showAlert.confirmUnsavedChanges();
                if (!leave) return;
            }
            const curId = container.querySelector('#prd-id')?.value || 'new';
            draftManager.clearDraft(`product_${curId}`);
            draftManager.unregisterActiveForm('product_form');
            if (prdUnsavedIndicator) prdUnsavedIndicator.update(false);

            hideProductEditorView();
            form.reset();
            initialProductSnapshot = null;
            checkProductDirty();
        };

        container.querySelectorAll('.prd-cancel-trigger').forEach(btn => {
            btn.addEventListener('click', handleCancelForm);
        });

        // Form Submit
        form?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = container.querySelector('#prd-submit-btn');

            const name = container.querySelector('#prd-name')?.value?.trim();
            const category = container.querySelector('#prd-category')?.value;
            const salePriceRaw = container.querySelector('#prd-sale-price')?.value;
            const salePrice = parseFloat(salePriceRaw);

            if (!name) {
                showAlert.warning("Please enter a Product Name.");
                container.querySelector('#prd-name')?.focus();
                return;
            }
            if (!category) {
                showAlert.warning("Please select a Category.");
                container.querySelector('#prd-category')?.focus();
                return;
            }
            if (salePriceRaw === '' || isNaN(salePrice) || salePrice < 0) {
                showAlert.warning("Please enter a valid Sale Price.");
                container.querySelector('#prd-sale-price')?.focus();
                return;
            }

            if (btn) btn.disabled = true;

            const id = container.querySelector('#prd-id').value;

            const collectedVariations = [];
            container.querySelectorAll('.prd-variation-item-row').forEach(row => {
                const size = row.querySelector('.var-size-input')?.value.trim() || '';
                const upc = row.querySelector('.var-upc-input')?.value.trim() || '';
                if (size || upc) {
                    collectedVariations.push({ sizeFlavor: size, upcCode: upc });
                }
            });

            const data = {
                imageUri: container.querySelector('#prd-image').value,
                name: name,
                sizeWeight: container.querySelector('#prd-size').value.trim(),
                category: category,
                upcCode: container.querySelector('#prd-upc').value.trim(),
                note: container.querySelector('#prd-note').value.trim(),

                quantity: parseInt(container.querySelector('#prd-qty').value || 0, 10),

                price: (() => {
                    if (userRestrictions.cannotSeeCost) {
                        if (id) {
                            const existingPrd = activeProducts.find(p => p.id === id);
                            return existingPrd && existingPrd.price !== undefined ? existingPrd.price : 0;
                        }
                        return 0;
                    }
                    return container.querySelector('#prd-cost-price').value ? parseFloat(container.querySelector('#prd-cost-price').value) : 0;
                })(),
                salePrice: salePrice,
                basePrice: container.querySelector('#prd-base-price').value ? parseFloat(container.querySelector('#prd-base-price').value) : 0,
                mrp: container.querySelector('#prd-mrp').value ? parseFloat(container.querySelector('#prd-mrp').value) : 0,

                mfgDate: normalizeProductDate(container.querySelector('#prd-mfg-date').value),
                expDate: normalizeProductDate(container.querySelector('#prd-exp-date').value),

                variations: collectedVariations
            };

            if (id && userRestrictions.disableUpdate) {
                showAlert.error('You do not have permission to update products.');
                btn.disabled = false;
                return;
            }
            if (id && userRestrictions.disableUpdateOthers) {
                const existingPrd = activeProducts.find(p => p.id === id);
                const isCreatorSelf = existingPrd && ((existingPrd.creatorId && (existingPrd.creatorId === currentUser.uid || (currentUser.email && existingPrd.creatorId.toLowerCase() === (currentUser.email || '').toLowerCase()))) || (existingPrd.createdBy && (existingPrd.createdBy === currentUser.uid || (currentUser.email && existingPrd.createdBy.toLowerCase() === (currentUser.email || '').toLowerCase()))));
                if (!isCreatorSelf) {
                    showAlert.error('You are restricted from updating products created by other members.');
                    btn.disabled = false;
                    return;
                }
            }
            if (!id && userRestrictions.disableAdd) {
                showAlert.error('You do not have permission to add new products.');
                btn.disabled = false;
                return;
            }

            try {
                if (id) {
                    await productService.updateProduct(id, data, userRestrictions, currentUser.uid);
                    showAlert.success('Product updated');
                } else {
                    await productService.addProduct(data, currentUser.uid, userRestrictions);
                    if (data.upcCode) {
                        try {
                            await codeService.commitReservedCode(data.upcCode, id || 'catalog');
                        } catch (e) { }
                    }
                    showAlert.success('Product added');
                }

                // Clear draft and active form
                const curId = id || 'new';
                draftManager.clearDraft(`product_${curId}`);
                draftManager.unregisterActiveForm('product_form');
                if (prdUnsavedIndicator) prdUnsavedIndicator.update(false);

                hideProductEditorView();
                await loadData();
            } catch (error) {
                showAlert.error(error.message);
            } finally {
                btn.disabled = false;
            }
        });

        // Market Inserter
        container.querySelector('#btn-market-inserter')?.addEventListener('click', () => {
            window.location.hash = '#/market-inserter';
        });

        // Import Excel
        container.querySelector('#btn-import-excel')?.addEventListener('click', () => {
            openExcelImportModal(workspaceId, () => {
                loadData();
            });
        });

        // Export
        container.querySelector('#btn-export-products')?.addEventListener('click', async () => {
            const [pList, cList] = await Promise.all([
                productService.getAllActiveProducts().catch(() => []),
                categoryService.getAllCategories().catch(() => [])
            ]);
            openExportModal(workspaceId, { products: pList, categories: cList });
        });
    };

    // Synchronous immediate visual mount: render right away (either from cache or with zero-delay structure)
    renderProductMainView();

    function renderProductWindowBar() {
        const bar = container.querySelector('#prd-window-loader-bar');
        if (!bar) return;
        if (!prdWindowState.active || prdWindowState.totalCount === 0) {
            bar.style.display = 'none';
            return;
        }
        bar.style.display = 'flex';
        const loaded = activeProducts.length;
        const total = Math.max(loaded, prdWindowState.totalCount);
        const remaining = Math.max(0, total - loaded);
        bar.innerHTML = `
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span style="font-weight:700; color:var(--text-primary, #09090b);">Showing ${loaded.toLocaleString()} of ${total.toLocaleString()} products</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
                ${prdWindowState.hasMore
                ? `<button type="button" id="btn-prd-load-next-window" ${prdWindowState.loading ? 'disabled' : ''} style="height:30px; padding:0 12px; border-radius:8px; border:1px solid var(--text-primary, #09090b); background:var(--text-primary, #09090b); color:var(--bg-card, #ffffff); font-size:11px; font-weight:700; cursor:pointer;">${prdWindowState.loading ? 'Loading...' : 'Load More'}</button>`
                : `<span style="font-size:11px; font-weight:600; color:#16a34a;">All products loaded</span>`}
            </div>
        `;
        bar.querySelector('#btn-prd-load-next-window')?.addEventListener('click', async () => {
            if (prdWindowState.loading || !prdWindowState.hasMore) return;
            const wsUuid = window.__activeWorkspace?.workspaceUuid || null;
            if (!wsUuid) return;
            prdWindowState.loading = true;
            renderProductWindowBar();
            try {
                const res = await serverAnalyticsService.loadProductsWindow({
                    workspaceUuid: wsUuid,
                    limit: MAX_WINDOW_SIZE,
                    offset: prdWindowState.offset
                });
                if (res && res.authorized && Array.isArray(res.items)) {
                    const existingIds = new Set(activeProducts.map(p => p.id));
                    res.items.forEach(item => {
                        if (!existingIds.has(item.id)) activeProducts.push(item);
                    });
                    prdWindowState = {
                        active: true,
                        offset: res.nextOffset,
                        totalCount: res.totalCount,
                        hasMore: res.hasMore,
                        loading: false
                    };
                    renderProductList();
                } else {
                    prdWindowState.loading = false;
                }
            } catch (_) {
                prdWindowState.loading = false;
                showAlert.error('Failed to load next product window.');
            }
            renderProductWindowBar();
        });
    }

    async function loadData() {
        try {
            const wsUuid = window.__activeWorkspace?.workspaceUuid || null;
            const fetchProducts = async () => {
                if (wsUuid) {
                    try {
                        const win = await serverAnalyticsService.loadProductsWindow({
                            workspaceUuid: wsUuid,
                            limit: MAX_WINDOW_SIZE,
                            offset: 0
                        });
                        if (win && win.authorized && Array.isArray(win.items)) {
                            prdWindowState = {
                                active: true,
                                offset: win.nextOffset,
                                totalCount: win.totalCount,
                                hasMore: win.hasMore,
                                loading: false
                            };
                            return win.items;
                        }
                    } catch (_) {
                        // Fall back cleanly if RPC is unavailable or offline
                    }
                }
                prdWindowState = { active: false, offset: 0, totalCount: 0, hasMore: false, loading: false };
                return productService.getAllActiveProducts().catch(() => []);
            };

            const [cats, prods] = await Promise.all([
                categoryService.getAllCategories().catch(() => []),
                fetchProducts(),
                fetchAllInvoices()
            ]);
            categoriesList = cats;
            activeProducts = prods;

            if (activeProductDetail) {
                // If viewing a detail, refresh it
                const refreshed = activeProducts.find(p => p.id === activeProductDetail.id);
                if (refreshed) {
                    renderProductDetailView(refreshed);
                } else {
                    renderProductMainView();
                }
            } else {
                renderProductMainView();
            }
            renderProductWindowBar();
        } catch (error) {
            showAlert.error('Failed to load products');
        }
    };

    // Load background data without blocking initial view render
    loadData();
};
