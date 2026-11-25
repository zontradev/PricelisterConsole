/**
 * PriceLister - Global Search & Command Palette System
 * Linear / Stripe / Vercel-inspired command menu for instant navigation,
 * action execution, text-based query inspection, and deep entity searching.
 *
 * Capabilities:
 * - High-Level Mode Switcher: Global Search vs. Query Search ⚡ ("Text-based finding")
 * - Query Search Scopes: Global ENV (Default) | Button | Headline | Options | Product | Contacts | Invoice
 * - Person-wise Pinning: LocalStorage saved per user/workspace; hover/long-press pin action; Pinned Quick Access at top
 * - Complete Action Catalog: Daily/Weekly/Monthly/Yearly reports, Top Business/Client/Products/Invoices/Profits,
 *   Finance Tracker, Profit Calculator, Schema Analyzer, Business Insights Brain, Barcode Studio, Critical Board, etc.
 */

import { authService } from '../../firebase/auth.js';
import { firestoreService } from '../../firebase/firestore.js';
import { getProductService } from '../services/productService.js';
import { getCategoryService } from '../services/categoryService.js';
import { getInvoiceService } from '../services/invoiceService.js';
import { getPeopleService } from '../services/peopleService.js';
import { openExcelImportModal, openExportModal } from './importExportModal.js';
import { openCurrencyPickerModal } from './currencyModal.js';
import { openAccountSwitcherModal } from '../auth-handler.js';
import { formatCurrency, getAppCurrencySymbol, setAppCurrencySymbol } from '../utilities.js';
import { showAlert } from '../alert-handler.js';

let cachedWorkspaceId = null;
let liveDataCache = {
    products: [],
    categories: [],
    invoices: [],
    customers: [],
    businesses: [],
    lastFetched: 0
};
let isSearchModalOpen = false;
let currentActiveIndex = -1;
let currentSearchResults = [];
let currentCategoryFilter = 'ALL';

// High-level Search Mode: 'GLOBAL' | 'QUERY'
let currentSearchMode = 'GLOBAL';

// Query Search Scope: 'ENV' | 'BUTTON' | 'HEADLINE' | 'OPTIONS' | 'PRODUCT' | 'CONTACTS' | 'INVOICE'
let currentQueryScope = 'ENV';

// Keyboard detection
const isMac = typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/.test(navigator.platform);
const shortcutText = isMac ? '⌘K' : 'Ctrl+K';

// SVG Icons (Monochromatic Enterprise Quantum Minimal)
const ICONS = {
    pin: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="17" x2="12" y2="22"></line><path d="M5 17h14l-2-6V4a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7l-2 6z"></path></svg>`,
    pinFilled: `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1"><line x1="12" y1="17" x2="12" y2="22"></line><path d="M5 17h14l-2-6V4a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7l-2 6z"></path></svg>`,
    zap: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`,
    search: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`,
    barcode: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 5v14"></path><path d="M8 5v14"></path><path d="M12 5v14"></path><path d="M17 5v14"></path><path d="M21 5v14"></path></svg>`,
    chart: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>`,
    report: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>`,
    monthly: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`,
    brain: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`,
    import: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`,
    export: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>`,
    product: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>`,
    plus: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`,
    grid: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3h18v18H3z"></path><path d="M3 9h18"></path><path d="M3 15h18"></path><path d="M9 3v18"></path><path d="M15 3v18"></path></svg>`,
    currency: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="6" x2="12" y2="18"></line><line x1="9" y1="9" x2="15" y2="9"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>`,
    category: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>`,
    invoice: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`,
    business: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" ry="2"></rect><line x1="9" y1="22" x2="9" y2="22.01"></line><line x1="15" y1="22" x2="15" y2="22.01"></line></svg>`,
    customer: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>`,
    finance: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>`,
    calculator: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"></rect><line x1="8" y1="6" x2="16" y2="6"></line><line x1="16" y1="14" x2="16" y2="18"></line><path d="M16 10h.01"></path><path d="M12 10h.01"></path><path d="M8 10h.01"></path><path d="M12 14h.01"></path><path d="M8 14h.01"></path><path d="M12 18h.01"></path><path d="M8 18h.01"></path></svg>`,
    schema: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>`,
    critical: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
    bell: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>`,
    settings: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`,
    users: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>`,
    profile: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>`,
    switch: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>`,
    refresh: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>`,
    truck: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="3" width="15" height="13"></rect><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon><circle cx="5.5" cy="18.5" r="2.5"></circle><circle cx="18.5" cy="18.5" r="2.5"></circle></svg>`,
    target: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="6"></circle><circle cx="12" cy="12" r="2"></circle></svg>`,
    buttonEl: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="18" height="12" rx="3"></rect><path d="M9 12h6"></path></svg>`,
    headlineEl: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 7 4 4 20 4 20 7"></polyline><line x1="9" y1="20" x2="15" y2="20"></line><line x1="12" y1="4" x2="12" y2="20"></line></svg>`,
    optionEl: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line></svg>`
};

/**
 * Browser person-wise LocalStorage Pinning Manager
 */
const getPinStorageKey = () => {
    try {
        const u = authService.getCurrentUser ? authService.getCurrentUser() : null;
        const userKey = u && (u.uid || u.email) ? String(u.uid || u.email).replace(/[^a-zA-Z0-9_-]/g, '_') : 'guest';
        const wsKey = cachedWorkspaceId ? String(cachedWorkspaceId).replace(/[^a-zA-Z0-9_-]/g, '_') : 'default';
        return `pricelister_pins_${userKey}_${wsKey}`;
    } catch {
        return 'pricelister_pins_default';
    }
};

const getPinnedItems = () => {
    try {
        const raw = localStorage.getItem(getPinStorageKey());
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
};

const isItemPinned = (itemId) => {
    if (!itemId) return false;
    const pins = getPinnedItems();
    return pins.some(p => p.id === itemId);
};

const togglePinItem = (item) => {
    if (!item || !item.id) return;
    try {
        const pins = getPinnedItems();
        const existingIdx = pins.findIndex(p => p.id === item.id);
        if (existingIdx >= 0) {
            pins.splice(existingIdx, 1);
            showAlert.info(`Unpinned "${item.title || item.id}" from top`);
        } else {
            pins.unshift({
                id: item.id,
                type: item.type || 'ACTION',
                title: item.title || '',
                subtitle: item.subtitle || '',
                badge: item.badge || '',
                badgeClass: item.badgeClass || '',
                icon: item.icon || ICONS.pin,
                route: item.route || '',
                categoryLabel: item.categoryLabel || 'Pinned'
            });
            showAlert.success(`Pinned "${item.title || item.id}" to top`);
        }
        localStorage.setItem(getPinStorageKey(), JSON.stringify(pins.slice(0, 30)));
    } catch (e) {
        console.warn('Error saving pin state:', e);
    }
};

/**
 * Built-in Quick Actions & System Capabilities
 * Complete coverage of all tools, reports, analytics, and settings.
 */
const getStaticActions = (workspaceId) => [
    // 1. Studio & Barcodes
    {
        id: 'act-barcode-generator',
        type: 'ACTION',
        title: 'Barcode & QR Code Generator Studio',
        subtitle: 'Enterprise barcode builder (Code128, EAN-13, UPC), QR studio, batch pipeline, and label printing',
        keywords: ['barcode', 'barcode generator', 'barcode option', 'qr code', 'qr generator', 'sku generator', 'label printer', 'symbology', 'code128', 'ean13', 'upc', 'labels'],
        icon: ICONS.barcode,
        badge: 'Studio',
        badgeClass: 'badge-action-primary',
        handler: () => { window.location.hash = '#/barcode-generator'; }
    },
    // 2. Calculative Business Insights Engine
    {
        id: 'act-business-insights',
        type: 'ACTION',
        title: 'Business Insights (Calculative AI Brain)',
        subtitle: 'Queryable multi-dataset business brain, what-if simulations, formula builder, and cross-dataset intelligence',
        keywords: ['business insights', 'business insight', 'insights', 'calculative insights', 'ai brain', 'investigate', 'formula builder', 'what-if simulator', 'business analyst', 'businessinsight'],
        icon: ICONS.brain,
        badge: 'Brain',
        badgeClass: 'badge-action-primary',
        handler: () => { window.location.hash = '#/analytics/business-insights'; }
    },
    // 3. Analytics & Sales Trajectory Reports
    {
        id: 'act-daily-report',
        type: 'ACTION',
        title: 'Daily Report (Sales & Trajectory Curve)',
        subtitle: 'Deep daily sales analytics, trajectory curves, and transaction breakdown logs',
        keywords: ['daily report', 'daily sales', 'day report', 'daily revenue', 'daily breakdown', 'today sales', 'day trajectory'],
        icon: ICONS.report,
        badge: 'Analytics',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/analytics/daily'; }
    },
    {
        id: 'act-weekly-sales',
        type: 'ACTION',
        title: 'Weekly Sales & Performance Pace',
        subtitle: 'Week-by-week turnover curves, sales velocity, and peak performance comparison',
        keywords: ['weekly sale', 'weekly sales', 'week report', 'weekly pace', 'sales pace', 'weekly turnover', 'weekly data'],
        icon: ICONS.chart,
        badge: 'Analytics',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/analytics/weekly'; }
    },
    {
        id: 'act-monthly-report',
        type: 'ACTION',
        title: 'Monthly Report (Sales & Financial Curve)',
        subtitle: 'Month-by-month trajectory curves, paid vs pending layers, and revenue output',
        keywords: ['monthly report', 'monthly sales', 'month report', 'monthly revenue', 'month-over-month', 'monthly trajectory'],
        icon: ICONS.monthly,
        badge: 'Analytics',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/analytics/monthly'; }
    },
    {
        id: 'act-yearly-sales',
        type: 'ACTION',
        title: 'Yearly Performance & Annual Sales Curve',
        subtitle: 'Annual revenue trends, multi-year comparisons, and executive business summaries',
        keywords: ['yearly sale', 'yearly sales', 'yearly performance', 'annual revenue', 'annual sales', 'year report', 'annual turnover'],
        icon: ICONS.chart,
        badge: 'Analytics',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/analytics/yearly'; }
    },
    {
        id: 'act-top-products',
        type: 'ACTION',
        title: 'Top Performing Products & Turnover',
        subtitle: 'Rank items by revenue generated, volume sold, velocity, and stock margin contribution',
        keywords: ['top products', 'best selling products', 'product ranking', 'top items', 'high turnover', 'product performance'],
        icon: ICONS.target,
        badge: 'Rankings',
        badgeClass: 'badge-action-primary',
        handler: () => { window.location.hash = '#/analytics/top-products'; }
    },
    {
        id: 'act-top-invoices',
        type: 'ACTION',
        title: 'Top Invoices & High-Volume Orders',
        subtitle: 'Review largest transaction tickets, corporate order volumes, and peak client receipts',
        keywords: ['top invoices', 'top invoice', 'high volume invoices', 'largest orders', 'highest sales', 'big tickets'],
        icon: ICONS.invoice,
        badge: 'Rankings',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/analytics/top-invoices'; }
    },
    {
        id: 'act-top-businesses',
        type: 'ACTION',
        title: 'Top Businesses & Wholesale Volume',
        subtitle: 'B2B corporate accounts sorted by total trade volume, wholesale purchases, and credit limits',
        keywords: ['top business', 'top businesses', 'top suppliers', 'b2b volume', 'corporate sales', 'wholesale clients'],
        icon: ICONS.business,
        badge: 'B2B',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/analytics/top-businesses'; }
    },
    {
        id: 'act-top-clients',
        type: 'ACTION',
        title: 'Top Clients & Customer Lifetime Value (CLV)',
        subtitle: 'Identify highest-spending retail clients, loyalty frequency, and retention value',
        keywords: ['top client', 'top clients', 'top customers', 'client lifetime value', 'clv', 'highest spending customers'],
        icon: ICONS.customer,
        badge: 'Clients',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/analytics/top-customers'; }
    },
    {
        id: 'act-top-profit-invoices',
        type: 'ACTION',
        title: 'Top Profit Invoices & High-Margin Orders',
        subtitle: 'Inspect invoices yielding the highest net margins, markups, and cash contribution',
        keywords: ['top profit invoices', 'top profit invoice', 'high margin invoices', 'profitable sales', 'net margin'],
        icon: ICONS.finance,
        badge: 'Margins',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/analytics/top-profit-invoices'; }
    },
    {
        id: 'act-country-region',
        type: 'ACTION',
        title: 'Country & Region (Geo Taxonomy & Flow)',
        subtitle: 'Manage workspace Countries, Regions & Sub-regions and inspect customer origin analytics',
        keywords: ['country', 'region', 'subregion', 'geography', 'sale geography', 'customer origin', 'territory'],
        icon: ICONS.analytics,
        badge: 'Geo BI',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/country-region'; }
    },
    {
        id: 'act-profit-report',
        type: 'ACTION',
        title: 'Profit & Margin Analysis Report',
        subtitle: 'Gross margin curves, net earnings, cost-of-goods breakdown, and markup health',
        keywords: ['profit report', 'profit analytics', 'margins', 'gross margin', 'net earnings', 'markup analysis'],
        icon: ICONS.calculator,
        badge: 'Finance',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/analytics/profit'; }
    },
    // 4. Schema Analyzer & Data Health
    {
        id: 'act-schema-analyzer',
        type: 'ACTION',
        title: 'Schema Analyzer & Data Health Studio',
        subtitle: 'Validate Firestore database consistency, detect orphaned records, and inspect data types',
        keywords: ['schema', 'schema analyzer', 'data health', 'database audit', 'validation', 'integrity check', 'schema studio'],
        icon: ICONS.schema,
        badge: 'System',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/schema-analyzer'; }
    },
    // 5. Critical Inventory & Out of Stock Board
    {
        id: 'act-critical-board',
        type: 'ACTION',
        title: 'Critical Stock & Out of Stock Alert Board',
        subtitle: 'Live monitor for zero stock, low stock thresholds, and rapid reorder triggers',
        keywords: ['critical board', 'critical stock', 'out of stock', 'low stock', 'inventory alerts', 'zero stock', 'reorder board'],
        icon: ICONS.critical,
        badge: 'Stock',
        badgeClass: 'badge-action-primary',
        handler: () => {
            window.location.hash = '#/products';
            setTimeout(() => {
                const lowStockFilter = document.querySelector('[data-filter="low-stock"]') || document.getElementById('filter-low-stock');
                if (lowStockFilter) lowStockFilter.click();
            }, 300);
        }
    },
    // 6. Tools: Finance Tracker, EMI Suite, Profit Calculator
    {
        id: 'act-finance-tracker',
        type: 'ACTION',
        title: 'Finance Tracker & Cashflow Hub',
        subtitle: 'Track income, business expenses, cash ledger balances, and payment channels',
        keywords: ['finance', 'finance tracker', 'cashflow', 'ledger', 'balance', 'expenses', 'income', 'tools'],
        icon: ICONS.finance,
        badge: 'Tools',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/finance-tracker'; }
    },
    {
        id: 'act-profit-calculator',
        type: 'ACTION',
        title: 'Profit Calculator & Margin Simulator',
        subtitle: 'Simulate price points, markups, discounts, and real-time gross/net margins',
        keywords: ['profit calculator', 'margin simulator', 'markup simulator', 'price simulation', 'calculator'],
        icon: ICONS.calculator,
        badge: 'Tools',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/profit-calculator'; }
    },
    {
        id: 'act-emi-calculator',
        type: 'ACTION',
        title: 'EMI Calculator & Installment Planner',
        subtitle: 'Simulate monthly payment schedules, interest schemes, and installment plans',
        keywords: ['emi calculator', 'installments', 'loan calculator', 'customer emi', 'emi schedule'],
        icon: ICONS.calculator,
        badge: 'Tools',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/emi-calculator'; }
    },
    {
        id: 'act-customer-emi',
        type: 'ACTION',
        title: 'Customer EMI Accounts & Ledger',
        subtitle: 'Manage client installment plans, principal balances, and payment milestones',
        keywords: ['customer emi', 'emi accounts', 'installment ledger', 'client installments'],
        icon: ICONS.finance,
        badge: 'Finance',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/customer-emi'; }
    },
    {
        id: 'act-emi-collection',
        type: 'ACTION',
        title: 'EMI Payment Collection Portal',
        subtitle: 'Record installment receipts, partial payments, and generate payment vouchers',
        keywords: ['emi collection', 'collect installment', 'payment collection', 'emi receipt'],
        icon: ICONS.finance,
        badge: 'Finance',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/emi-collection'; }
    },
    {
        id: 'act-emi-overdue',
        type: 'ACTION',
        title: 'EMI Overdue Management & Defaulters',
        subtitle: 'Track late installments, grace periods, penalty calculation, and overdue notices',
        keywords: ['emi overdue', 'overdue installments', 'defaulters', 'late payments', 'due installments'],
        icon: ICONS.critical,
        badge: 'Alert',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/emi-overdue'; }
    },
    // 7. Notification & Automation Center
    {
        id: 'act-notifications-center',
        type: 'ACTION',
        title: 'Notification & Mailbox Center',
        subtitle: 'Workspace broadcasts, inventory threshold warnings, and team messages',
        keywords: ['notification center', 'notifications', 'mailbox', 'alerts', 'announcements', 'messages'],
        icon: ICONS.bell,
        badge: 'Center',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/notifications-center'; }
    },
    {
        id: 'act-automation-rules',
        type: 'ACTION',
        title: 'Automation Rules & Triggers',
        subtitle: 'Configure automated actions, threshold webhooks, and alert policies',
        keywords: ['automation', 'automation rules', 'auto alerts', 'triggers', 'automation center'],
        icon: ICONS.zap,
        badge: 'Automation',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/automation-rules'; }
    },
    {
        id: 'act-scheduled-reports',
        type: 'ACTION',
        title: 'Scheduled Reports Engine',
        subtitle: 'Setup automated daily, weekly, or monthly analytical report dispatches',
        keywords: ['scheduled reports', 'automated reports', 'auto report', 'report schedule'],
        icon: ICONS.report,
        badge: 'Automation',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/scheduled-reports'; }
    },
    {
        id: 'act-task-monitor',
        type: 'ACTION',
        title: 'Background Task Monitor',
        subtitle: 'Inspect running async tasks, batch imports, exports, and sync queues',
        keywords: ['task monitor', 'tasks', 'background jobs', 'async jobs', 'worker tasks'],
        icon: ICONS.settings,
        badge: 'System',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/task-monitor'; }
    },
    // 8. Shipping & Freight
    {
        id: 'act-shipping-export',
        type: 'ACTION',
        title: 'Shipping & Freight Export Portal',
        subtitle: 'Manage delivery notes, manifests, courier dispatches, and parcel labels',
        keywords: ['shipping', 'shipping export', 'freight', 'deliveries', 'courier', 'manifest'],
        icon: ICONS.truck,
        badge: 'Sales',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/shipping-export'; }
    },
    // 9. Centralized Data Export & Import
    {
        id: 'act-export-central',
        type: 'ACTION',
        title: 'Centralized Data Export Engine (PDF, Excel, CSV)',
        subtitle: 'Enterprise export suite with custom date scopes, module toggles, and format compilers',
        keywords: ['export', 'centralized export', 'export engine', 'download', 'pdf report', 'excel workbook', 'csv export'],
        icon: ICONS.export,
        badge: 'Export',
        badgeClass: 'badge-action-primary',
        handler: () => { openExportModal(workspaceId); }
    },
    {
        id: 'act-import-excel',
        type: 'ACTION',
        title: 'Import Products (Excel / CSV)',
        subtitle: 'Bulk upload products, SKU, barcodes, and prices from spreadsheets',
        keywords: ['import', 'excel', 'csv', 'xlsx', 'sheet', 'upload', 'bulk', 'add products', 'spreadsheet'],
        icon: ICONS.import,
        badge: 'Import',
        badgeClass: 'badge-action',
        handler: () => {
            openExcelImportModal(workspaceId, () => {
                showAlert.success('Products imported successfully!');
                refreshSearchCache(workspaceId, true);
                if (window.location.hash === '#/products') {
                    window.dispatchEvent(new CustomEvent('pricelister-refresh-products'));
                }
            });
        }
    },
    // 10. Rapid Grid Editor (Market Inserter)
    {
        id: 'act-market-inserter',
        type: 'ACTION',
        title: 'Market Inserter (Rapid Grid Editor)',
        subtitle: 'Spreadsheet-style fast batch entry for up to 250 products simultaneously',
        keywords: ['market inserter', 'grid', 'table', 'rapid entry', 'batch insert', 'paste table'],
        icon: ICONS.grid,
        badge: 'Editor',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/market-inserter'; }
    },
    // 11. Add Entities
    {
        id: 'act-add-product',
        type: 'ACTION',
        title: 'Add New Product',
        subtitle: 'Create a new product with price, barcode, category, and image',
        keywords: ['add product', 'new product', 'create product', 'item', 'inventory', 'stock'],
        icon: ICONS.plus,
        badge: 'Product',
        badgeClass: 'badge-action-primary',
        handler: () => {
            if (window.location.hash !== '#/products') {
                window.location.hash = '#/products';
            }
            setTimeout(() => {
                const addBtn = document.getElementById('btn-add-product');
                if (addBtn) addBtn.click();
                const prdName = document.getElementById('prd-name');
                if (prdName) prdName.focus();
            }, 250);
        }
    },
    {
        id: 'act-add-category',
        type: 'ACTION',
        title: 'Add New Category',
        subtitle: 'Create category tag with custom badge colors and grouping',
        keywords: ['add category', 'new category', 'create category', 'tags', 'grouping'],
        icon: ICONS.category,
        badge: 'Category',
        badgeClass: 'badge-action',
        handler: () => {
            if (window.location.hash !== '#/categories') {
                window.location.hash = '#/categories';
            }
            setTimeout(() => {
                const addBtn = document.getElementById('btn-add-category');
                if (addBtn) addBtn.click();
            }, 250);
        }
    },
    {
        id: 'act-new-customer-invoice',
        type: 'ACTION',
        title: 'Create Customer Invoice (POS)',
        subtitle: 'Issue standard retail receipt / invoice for direct customer sales',
        keywords: ['new invoice', 'customer invoice', 'create invoice', 'pos', 'sales', 'billing', 'receipt'],
        icon: ICONS.invoice,
        badge: 'Sales',
        badgeClass: 'badge-action-primary',
        handler: () => {
            if (window.location.hash !== '#/invoices/customer') {
                window.location.hash = '#/invoices/customer';
            }
            setTimeout(() => {
                const addBtn = document.getElementById('btn-add-invoice');
                if (addBtn) addBtn.click();
            }, 250);
        }
    },
    {
        id: 'act-new-business-invoice',
        type: 'ACTION',
        title: 'Create Business Invoice (B2B)',
        subtitle: 'Issue wholesale corporate invoice with tax, custom notes, and company info',
        keywords: ['business invoice', 'b2b invoice', 'wholesale invoice', 'corporate invoice', 'company bill'],
        icon: ICONS.business,
        badge: 'B2B',
        badgeClass: 'badge-action',
        handler: () => {
            if (window.location.hash !== '#/invoices/business') {
                window.location.hash = '#/invoices/business';
            }
            setTimeout(() => {
                const addBtn = document.getElementById('btn-add-invoice');
                if (addBtn) addBtn.click();
            }, 250);
        }
    },
    // 12. Settings, Profile & System Actions
    {
        id: 'act-change-currency',
        type: 'ACTION',
        title: 'Change Currency & Country Symbol',
        subtitle: 'Configure currency symbol ($, €, ৳, £, ¥, AED, etc.) for invoices & catalog',
        keywords: ['currency', 'symbol', 'money', 'change currency', 'currency option', 'dollar', 'taka', 'euro', 'bdt', 'usd'],
        icon: ICONS.currency,
        badge: 'Settings',
        badgeClass: 'badge-action',
        handler: () => {
            const currentSym = getAppCurrencySymbol();
            openCurrencyPickerModal(currentSym, (selected) => {
                if (selected && selected.symbol) {
                    setAppCurrencySymbol(selected.symbol);
                    showAlert.success(`Currency changed to ${selected.name} (${selected.symbol})`);
                }
            });
        }
    },
    {
        id: 'act-my-profile',
        type: 'ACTION',
        title: 'My Profile & Account Info',
        subtitle: 'View user email, role permissions, activity logs, and credentials',
        keywords: ['profile', 'my profile', 'account', 'user profile', 'email', 'avatar'],
        icon: ICONS.profile,
        badge: 'Account',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/profile'; }
    },
    {
        id: 'act-switch-account',
        type: 'ACTION',
        title: 'Switch / Change Account',
        subtitle: 'Quickly switch between multiple saved Google or email accounts',
        keywords: ['switch account', 'change account', 'multi account', 'login', 'other user'],
        icon: ICONS.switch,
        badge: 'Auth',
        badgeClass: 'badge-action',
        handler: () => {
            const user = authService.getCurrentUser();
            openAccountSwitcherModal(user);
        }
    },
    {
        id: 'act-workers-permissions',
        type: 'ACTION',
        title: 'Workers & Permissions Management',
        subtitle: 'Invite team members, assign Admin / Co-admin / Worker roles',
        keywords: ['workers', 'permissions', 'team', 'invite worker', 'roles', 'staff', 'employees'],
        icon: ICONS.users,
        badge: 'Security',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/workers'; }
    },
    {
        id: 'act-general-settings',
        type: 'ACTION',
        title: 'Workspace Settings',
        subtitle: 'Configure company name, contact info, default tax, invoice notes, and preferences',
        keywords: ['settings', 'workspace settings', 'company settings', 'configuration', 'tax'],
        icon: ICONS.settings,
        badge: 'Settings',
        badgeClass: 'badge-action',
        handler: () => { window.location.hash = '#/settings'; }
    },
    {
        id: 'act-refresh-workspace',
        type: 'ACTION',
        title: 'Refresh Workspace & Sync Data',
        subtitle: 'Reload live catalog, stock counts, and sales records from cloud storage',
        keywords: ['refresh', 'reload', 'sync', 'update', 're-fetch', 'clear cache'],
        icon: ICONS.refresh,
        badge: 'System',
        badgeClass: 'badge-action',
        handler: () => { refreshCurrentWorkspaceView(); }
    }
];

/**
 * Built-in Navigation Pages
 */
const getStaticNavRoutes = () => [
    {
        id: 'nav-overview',
        type: 'NAV',
        title: 'Workspace Overview',
        subtitle: 'KPI stat cards, sales charts, revenue metrics, and date filtering',
        keywords: ['overview', 'dashboard', 'home', 'kpi', 'revenue', 'analytics', 'charts', 'summary'],
        icon: ICONS.chart,
        route: '#/overview',
        badge: 'Page'
    },
    {
        id: 'nav-analytics',
        type: 'NAV',
        title: 'Analytics & Data Intelligence Hub',
        subtitle: 'Detailed revenue growth, product turnover, sales forecasting, and charts',
        keywords: ['analytics', 'reports', 'charts', 'data check', 'insights', 'statistics', 'intelligence'],
        icon: ICONS.chart,
        route: '#/analytics',
        badge: 'Hub'
    },
    {
        id: 'nav-business-insights',
        type: 'NAV',
        title: 'Business Insights Engine',
        subtitle: 'Queryable multi-dataset business brain, what-if scenarios, and mathematical analytics',
        keywords: ['business insights', 'business insight', 'insights', 'intelligence', 'calculative insights', 'businessinsight'],
        icon: ICONS.brain,
        route: '#/analytics/business-insights',
        badge: 'Brain'
    },
    {
        id: 'nav-daily-report',
        type: 'NAV',
        title: 'Daily Report & Trajectory',
        subtitle: 'Inspect day-to-day transaction records, paid vs pending wave, and peak days',
        keywords: ['daily report', 'daily sales', 'day by day', 'daily analytics', 'daily trajectory'],
        icon: ICONS.report,
        route: '#/analytics/daily',
        badge: 'Analytics'
    },
    {
        id: 'nav-weekly-sales',
        type: 'NAV',
        title: 'Weekly Sales & Performance Pace',
        subtitle: 'Weekly pace waves, turnover velocity, and peak sales days',
        keywords: ['weekly sale', 'weekly sales', 'weekly turnover', 'weekly pace'],
        icon: ICONS.chart,
        route: '#/analytics/weekly',
        badge: 'Analytics'
    },
    {
        id: 'nav-monthly-report',
        type: 'NAV',
        title: 'Monthly Report & Trajectory',
        subtitle: 'Monthly performance waves, month-over-month growth, and volume analysis',
        keywords: ['monthly report', 'monthly sales', 'monthly analytics', 'monthly revenue'],
        icon: ICONS.monthly,
        route: '#/analytics/monthly',
        badge: 'Analytics'
    },
    {
        id: 'nav-yearly-sales',
        type: 'NAV',
        title: 'Yearly Performance & Annual Sales Curve',
        subtitle: 'Longitudinal multi-year trajectory, total gross turnover, and business growth',
        keywords: ['yearly sale', 'yearly sales', 'yearly performance', 'annual revenue'],
        icon: ICONS.chart,
        route: '#/analytics/yearly',
        badge: 'Analytics'
    },
    {
        id: 'nav-schema-analyzer',
        type: 'NAV',
        title: 'Schema Analyzer & Data Health Studio',
        subtitle: 'Deep schema audit, missing field detection, and database collection health',
        keywords: ['schema', 'schema analyzer', 'data schema', 'validation', 'database health'],
        icon: ICONS.schema,
        route: '#/schema-analyzer',
        badge: 'Studio'
    },
    {
        id: 'nav-barcode-generator',
        type: 'NAV',
        title: 'Barcode & QR Generator Studio',
        subtitle: 'Design, generate, customize symbologies, and print barcodes / QR labels',
        keywords: ['barcode', 'barcode generator', 'qr code', 'labels', 'printing', 'symbology'],
        icon: ICONS.barcode,
        route: '#/barcode-generator',
        badge: 'Studio'
    },
    {
        id: 'nav-finance-tracker',
        type: 'NAV',
        title: 'Finance Tracker & Cashflow Hub',
        subtitle: 'Track revenues, expenses, profit splits, and account balances',
        keywords: ['finance', 'finance tracker', 'cashflow', 'ledger', 'balance'],
        icon: ICONS.finance,
        route: '#/finance-tracker',
        badge: 'Tools'
    },
    {
        id: 'nav-profit-calculator',
        type: 'NAV',
        title: 'Profit Calculator & Margin Simulator',
        subtitle: 'Interactive price modeling, margin simulation, and profit projections',
        keywords: ['profit calculator', 'margin simulator', 'calculator', 'simulate profit'],
        icon: ICONS.calculator,
        route: '#/profit-calculator',
        badge: 'Tools'
    },
    {
        id: 'nav-products',
        type: 'NAV',
        title: 'All Products Catalog',
        subtitle: 'Browse and edit items, prices, barcodes, search, and stock status',
        keywords: ['products', 'all products', 'items', 'catalog', 'pricelist', 'inventory', 'prices', 'stock'],
        icon: ICONS.product,
        route: '#/products',
        badge: 'Catalog'
    },
    {
        id: 'nav-market-inserter',
        type: 'NAV',
        title: 'Market Inserter (Rapid Grid)',
        subtitle: 'Batch grid editor for ultra-fast multi-product creation',
        keywords: ['market inserter', 'rapid insert', 'batch products', 'grid editor'],
        icon: ICONS.grid,
        route: '#/market-inserter',
        badge: 'Tool'
    },
    {
        id: 'nav-categories',
        type: 'NAV',
        title: 'Categories & Grouping',
        subtitle: 'Manage item classification, category badges, and product counts',
        keywords: ['categories', 'grouping', 'tags', 'sections', 'item types', 'classification'],
        icon: ICONS.category,
        route: '#/categories',
        badge: 'Catalog'
    },
    {
        id: 'nav-customer-invoices',
        type: 'NAV',
        title: 'Customer Invoices (POS)',
        subtitle: 'View retail invoices, totals, dates, customer receipts, and status',
        keywords: ['customer invoices', 'invoices', 'receipts', 'retail sales', 'pos sales', 'orders'],
        icon: ICONS.invoice,
        route: '#/invoices/customer',
        badge: 'Sales'
    },
    {
        id: 'nav-business-invoices',
        type: 'NAV',
        title: 'Business Invoices (B2B)',
        subtitle: 'Corporate sales, tax invoices, client billing records, and printouts',
        keywords: ['business invoices', 'b2b invoices', 'wholesale billing', 'corporate invoices', 'client invoices'],
        icon: ICONS.business,
        route: '#/invoices/business',
        badge: 'Sales'
    },
    {
        id: 'nav-customers',
        type: 'NAV',
        title: 'Customers & Clients Directory',
        subtitle: 'Customer directory, contact details, transaction history, and balances',
        keywords: ['customers', 'clients', 'people', 'buyers', 'contacts', 'phone numbers'],
        icon: ICONS.customer,
        route: '#/customers',
        badge: 'Contracts'
    },
    {
        id: 'nav-businesses',
        type: 'NAV',
        title: 'B2B Businesses Directory',
        subtitle: 'Corporate accounts, supplier / wholesale partners, and trade accounts',
        keywords: ['businesses', 'b2b', 'corporate partners', 'companies', 'dealers', 'vendors'],
        icon: ICONS.business,
        route: '#/businesses',
        badge: 'Contracts'
    },
    {
        id: 'nav-notifications-center',
        type: 'NAV',
        title: 'Notifications Center & Alerts',
        subtitle: 'Automated workspace notifications, system triggers, and broadcast alerts',
        keywords: ['notification center', 'notifications', 'mailbox', 'alerts', 'announcements'],
        icon: ICONS.bell,
        route: '#/notifications-center',
        badge: 'Automation'
    },
    {
        id: 'nav-workers',
        type: 'NAV',
        title: 'Workers & Permissions Management',
        subtitle: 'Manage staff accounts, administrative roles, and workspace access',
        keywords: ['workers', 'permissions', 'staff', 'team', 'roles'],
        icon: ICONS.users,
        route: '#/workers',
        badge: 'Security'
    },
    {
        id: 'nav-settings',
        type: 'NAV',
        title: 'Workspace Settings',
        subtitle: 'Configure company information, VAT/tax, invoice preferences, and security',
        keywords: ['settings', 'workspace settings', 'company profile', 'configuration'],
        icon: ICONS.settings,
        route: '#/settings',
        badge: 'Settings'
    },
    {
        id: 'nav-members',
        type: 'NAV',
        title: 'Members Activity & Contributions',
        subtitle: 'Audit trail of staff sales, modifications, additions, and timestamps',
        keywords: ['members', 'team activity', 'contributions', 'staff performance', 'audit trail', 'history', 'logs'],
        icon: ICONS.users,
        route: '#/members',
        badge: 'Audit'
    },
    {
        id: 'nav-profile',
        type: 'NAV',
        title: 'My Profile & Account Info',
        subtitle: 'Active user email, password management, and personal credentials',
        keywords: ['profile', 'account', 'user profile', 'credentials'],
        icon: ICONS.profile,
        route: '#/profile',
        badge: 'Account'
    },
    {
        id: 'nav-mailbox',
        type: 'NAV',
        title: 'Mailbox & Direct Messages',
        subtitle: 'Workspace mailbox, worker messages, and system logs',
        keywords: ['mailbox', 'inbox', 'messages', 'direct mail'],
        icon: ICONS.bell,
        route: '#/mailbox',
        badge: 'Mail'
    }
];

/**
 * Refresh live workspace data cache in background
 */
export const refreshSearchCache = async (workspaceId, force = false) => {
    if (!workspaceId) return;
    const now = Date.now();
    // Cache for 45 seconds unless forced
    if (!force && liveDataCache.lastFetched && (now - liveDataCache.lastFetched < 45000)) {
        return;
    }

    try {
        const productService = getProductService(workspaceId);
        const categoryService = getCategoryService(workspaceId);
        const invoiceService = getInvoiceService(workspaceId);
        const peopleService = getPeopleService(workspaceId);

        const [products, categories, invoices, customers, businesses] = await Promise.all([
            productService.getAllActiveProducts().catch(() => []),
            categoryService.getAllCategories().catch(() => []),
            invoiceService.getAllInvoices().catch(() => []),
            peopleService.getAllCustomers().catch(() => []),
            peopleService.getAllBusinesses().catch(() => [])
        ]);

        liveDataCache.products = Array.isArray(products) ? products : [];
        liveDataCache.categories = Array.isArray(categories) ? categories : [];
        liveDataCache.invoices = Array.isArray(invoices) ? invoices : [];
        liveDataCache.customers = Array.isArray(customers) ? customers : [];
        liveDataCache.businesses = Array.isArray(businesses) ? businesses : [];
        liveDataCache.lastFetched = now;
    } catch (err) {
        console.warn('Global search cache update note:', err);
    }
};

/**
 * Reload current workspace view gracefully
 */
export const refreshCurrentWorkspaceView = () => {
    const logoBrand = document.getElementById('sidebar-logo-brand');
    if (logoBrand) {
        logoBrand.classList.add('logo-spinning');
        setTimeout(() => logoBrand.classList.remove('logo-spinning'), 650);
    }

    showAlert.info('Refreshing workspace data...');
    refreshSearchCache(cachedWorkspaceId, true);

    // Trigger hashchange event or route re-render
    window.dispatchEvent(new CustomEvent('pricelister-currency-changed'));
    window.dispatchEvent(new CustomEvent('pricelister-refresh-products'));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
};

/**
 * Highlight matched terms in text
 */
const highlightMatch = (text, query) => {
    if (!text) return '';
    if (!query || !query.trim()) return escapeHtml(text);
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!tokens.length) return escapeHtml(text);

    let safe = escapeHtml(String(text));
    tokens.forEach(token => {
        const regex = new RegExp(`(${escapeRegex(token)})`, 'gi');
        safe = safe.replace(regex, '<mark class="palette-mark">$1</mark>');
    });
    return safe;
};

const escapeHtml = (str) => {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
};

const escapeRegex = (string) => {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

/**
 * Perform Search query matching across Actions, Navigation, and Live Entities (GLOBAL Mode)
 */
const performSearch = (query, filter = 'ALL') => {
    const q = (query || '').trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const results = [];

    // 1. Static Actions
    if (filter === 'ALL' || filter === 'ACTION') {
        const actions = getStaticActions(cachedWorkspaceId);
        actions.forEach(action => {
            let score = 0;
            if (!tokens.length) {
                score = 1; // Default list
            } else {
                const titleLower = action.title.toLowerCase();
                const subLower = action.subtitle.toLowerCase();
                const keywords = action.keywords || [];

                tokens.forEach(t => {
                    if (titleLower.startsWith(t)) score += 12;
                    else if (titleLower.includes(t)) score += 7;
                    if (subLower.includes(t)) score += 3;
                    if (keywords.some(k => k.includes(t))) score += 5;
                });
            }

            if (score > 0) {
                results.push({
                    ...action,
                    score: score + 25,
                    categoryLabel: 'Actions & Tools'
                });
            }
        });
    }

    // 2. Navigation Pages
    if (filter === 'ALL' || filter === 'NAV') {
        const navs = getStaticNavRoutes();
        navs.forEach(nav => {
            let score = 0;
            if (!tokens.length) {
                score = 1;
            } else {
                const titleLower = nav.title.toLowerCase();
                const subLower = nav.subtitle.toLowerCase();
                const keywords = nav.keywords || [];

                tokens.forEach(t => {
                    if (titleLower.startsWith(t)) score += 12;
                    else if (titleLower.includes(t)) score += 7;
                    if (subLower.includes(t)) score += 3;
                    if (keywords.some(k => k.includes(t))) score += 4;
                });
            }

            if (score > 0) {
                results.push({
                    ...nav,
                    score: score + 15,
                    categoryLabel: 'Navigation Pages',
                    handler: () => {
                        window.location.hash = nav.route;
                    }
                });
            }
        });
    }

    // 3. Live Products
    if (filter === 'ALL' || filter === 'PRODUCT') {
        const products = liveDataCache.products || [];

        products.forEach(p => {
            if (!tokens.length && filter !== 'PRODUCT') return;

            const nameLower = (p.name || '').toLowerCase();
            const barcodeLower = (p.barcode || p.sku || '').toLowerCase();
            const catLower = (p.category || '').toLowerCase();
            let score = 0;

            if (!tokens.length && filter === 'PRODUCT') {
                score = 1;
            } else {
                tokens.forEach(t => {
                    if (nameLower.startsWith(t)) score += 14;
                    else if (nameLower.includes(t)) score += 9;
                    if (barcodeLower.includes(t)) score += 12;
                    if (catLower.includes(t)) score += 4;
                });
            }

            if (score > 0) {
                const priceFormatted = formatCurrency(p.sellingPrice || p.price || 0);
                const stockVal = p.stock ?? p.quantity ?? 0;
                const stockText = stockVal <= 0 ? 'Out of Stock' : (stockVal <= 10 ? `Low Stock (${stockVal})` : `${stockVal} in stock`);

                results.push({
                    id: `prd-${p.id}`,
                    type: 'PRODUCT',
                    title: p.name,
                    subtitle: `${priceFormatted} • ${p.category || 'General'} • ${stockText}`,
                    badge: stockVal <= 0 ? 'Out of Stock' : (p.category || 'Product'),
                    badgeClass: stockVal <= 0 ? 'badge-invoice' : 'badge-product',
                    icon: ICONS.product,
                    score: score,
                    categoryLabel: 'Products Catalog',
                    handler: () => {
                        window.location.hash = '#/products';
                        setTimeout(() => {
                            const searchInput = document.getElementById('product-search-input') || document.getElementById('search-products');
                            if (searchInput) {
                                searchInput.value = p.name;
                                searchInput.dispatchEvent(new Event('input', { bubbles: true }));
                            }
                        }, 250);
                    }
                });
            }
        });
    }

    // 4. Live Invoices
    if (filter === 'ALL' || filter === 'INVOICE') {
        const invoices = liveDataCache.invoices || [];

        invoices.forEach(inv => {
            if (!tokens.length && filter !== 'INVOICE') return;

            const invNum = String(inv.invoiceNumber || inv.id || '').toLowerCase();
            const recipient = String(inv.customerName || inv.clientName || inv.recipientName || '').toLowerCase();
            let score = 0;

            if (!tokens.length && filter === 'INVOICE') {
                score = 1;
            } else {
                tokens.forEach(t => {
                    if (invNum.includes(t)) score += 14;
                    if (recipient.includes(t)) score += 8;
                });
            }

            if (score > 0) {
                const totalFormatted = formatCurrency(inv.total || inv.grandTotal || 0);
                const invType = inv.isBusiness ? 'Business Invoice' : 'Customer Invoice';
                const route = inv.isBusiness ? '#/invoices/business' : '#/invoices/customer';
                const statusText = inv.status ? ` • ${inv.status.toUpperCase()}` : '';

                results.push({
                    id: `inv-${inv.id}`,
                    type: 'INVOICE',
                    title: `Invoice #${inv.invoiceNumber || inv.id}`,
                    subtitle: `${invType} • ${inv.customerName || inv.clientName || 'General Customer'} • ${totalFormatted}${statusText}`,
                    badge: inv.isBusiness ? 'B2B' : 'Customer',
                    badgeClass: inv.isBusiness ? 'badge-invoice-b2b' : 'badge-invoice',
                    icon: ICONS.invoice,
                    score: score,
                    categoryLabel: 'Sales & Invoices',
                    handler: () => {
                        window.location.hash = route;
                    }
                });
            }
        });
    }

    // 5. Live Contacts & Clients (Customers & Businesses)
    if (filter === 'ALL' || filter === 'CONTACTS') {
        const customers = liveDataCache.customers || [];

        customers.forEach(c => {
            if (!tokens.length && filter !== 'CONTACTS') return;
            const nameLower = String(c.name || c.customerName || '').toLowerCase();
            const phoneLower = String(c.phone || c.mobile || '').toLowerCase();
            let score = 0;

            if (!tokens.length && filter === 'CONTACTS') {
                score = 1;
            } else {
                tokens.forEach(t => {
                    if (nameLower.includes(t)) score += 10;
                    if (phoneLower.includes(t)) score += 8;
                });
            }

            if (score > 0) {
                results.push({
                    id: `cust-${c.id}`,
                    type: 'CONTACT',
                    title: c.name || c.customerName || 'Customer',
                    subtitle: `Customer • ${c.phone || c.mobile || 'No Phone'} • ${c.email || 'No email'}`,
                    badge: 'Customer',
                    badgeClass: 'badge-action',
                    icon: ICONS.customer,
                    score: score,
                    categoryLabel: 'Contacts & Clients',
                    handler: () => { window.location.hash = '#/customers'; }
                });
            }
        });

        const businesses = liveDataCache.businesses || [];

        businesses.forEach(b => {
            if (!tokens.length && filter !== 'CONTACTS') return;
            const nameLower = String(b.name || b.companyName || '').toLowerCase();
            const phoneLower = String(b.phone || '').toLowerCase();
            let score = 0;

            if (!tokens.length && filter === 'CONTACTS') {
                score = 1;
            } else {
                tokens.forEach(t => {
                    if (nameLower.includes(t)) score += 10;
                    if (phoneLower.includes(t)) score += 8;
                });
            }

            if (score > 0) {
                results.push({
                    id: `biz-${b.id}`,
                    type: 'BUSINESS',
                    title: b.name || b.companyName || 'B2B Business',
                    subtitle: `B2B Enterprise • ${b.tradeLicense || 'Wholesale'} • ${b.phone || 'Corporate'}`,
                    badge: 'B2B',
                    badgeClass: 'badge-invoice-b2b',
                    icon: ICONS.business,
                    score: score,
                    categoryLabel: 'Contacts & Clients',
                    handler: () => { window.location.hash = '#/businesses'; }
                });
            }
        });
    }

    // 6. Live Categories
    if (filter === 'ALL' || filter === 'CATEGORY') {
        const categories = liveDataCache.categories || [];
        categories.forEach(c => {
            if (!tokens.length && filter !== 'CATEGORY') return;

            const nameLower = (c.name || '').toLowerCase();
            let score = 0;

            if (!tokens.length && filter === 'CATEGORY') {
                score = 1;
            } else {
                tokens.forEach(t => {
                    if (nameLower.startsWith(t)) score += 10;
                    else if (nameLower.includes(t)) score += 6;
                });
            }

            if (score > 0) {
                results.push({
                    id: `cat-${c.id || c.name}`,
                    type: 'CATEGORY',
                    title: c.name,
                    subtitle: `Product Category • ${c.itemCount || 0} items listed`,
                    badge: 'Category',
                    badgeClass: 'badge-category',
                    icon: ICONS.category,
                    score: score + 2,
                    categoryLabel: 'Categories',
                    handler: () => {
                        window.location.hash = '#/categories';
                    }
                });
            }
        });
    }

    // Sort descending by score
    results.sort((a, b) => b.score - a.score);
    return results.slice(0, 30);
};

/**
 * Smart Text-based Query Search Engine (Deep DOM + Environment Text Scanner)
 */
const performQuerySearch = (query, scope = 'ENV') => {
    const q = (query || '').trim().toLowerCase();
    if (!q) return [];
    const results = [];
    const queryTokens = q.split(/\s+/).filter(Boolean);

    const matchesQuery = (str) => {
        if (!str) return false;
        const lower = String(str).toLowerCase();
        return queryTokens.every(token => lower.includes(token));
    };

    const modalOverlay = document.getElementById('global-search-modal-overlay');

    // 1. Scanned Buttons in DOM
    if (scope === 'ENV' || scope === 'BUTTON') {
        const buttons = Array.from(document.querySelectorAll('button:not(.palette-card *), [role="button"]:not(.palette-card *), a.btn:not(.palette-card *), input[type="button"], input[type="submit"]'));
        const seenTexts = new Set();

        buttons.forEach(btn => {
            if (modalOverlay && modalOverlay.contains(btn)) return;
            const isVisible = btn.offsetParent !== null && window.getComputedStyle(btn).display !== 'none';
            if (!isVisible) return;

            const text = (btn.innerText || btn.textContent || btn.getAttribute('aria-label') || btn.getAttribute('title') || btn.value || '').trim();
            if (!text || text.length > 80 || seenTexts.has(text.toLowerCase())) return;

            if (matchesQuery(text) || matchesQuery(btn.id) || matchesQuery(btn.className)) {
                seenTexts.add(text.toLowerCase());
                const sectionParent = btn.closest('section, main, [role="region"], .module-container, .card, .dash-card, header, nav');
                const sectionName = sectionParent ? (sectionParent.getAttribute('aria-label') || sectionParent.querySelector('h1, h2, h3, h4')?.innerText || 'Active Screen') : 'Active Screen';

                results.push({
                    id: `dom-btn-${Math.random().toString(36).substr(2, 9)}`,
                    type: 'QUERY_DOM',
                    title: text,
                    subtitle: `Button in ${escapeHtml(sectionName)} • Click to navigate and trigger element`,
                    badge: 'BUTTON',
                    badgeClass: 'badge-action-primary',
                    icon: ICONS.buttonEl,
                    categoryLabel: 'Interactive Buttons',
                    score: 95,
                    handler: () => {
                        btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        btn.classList.add('query-search-target-pulse');
                        setTimeout(() => btn.classList.remove('query-search-target-pulse'), 2500);
                        if (typeof btn.focus === 'function') btn.focus();
                        if (btn.tagName.toLowerCase() === 'button' || btn.getAttribute('role') === 'button') {
                            setTimeout(() => {
                                try { btn.click(); } catch(e){}
                            }, 350);
                        }
                    }
                });
            }
        });
    }

    // 2. Scanned Headlines & Titles in DOM
    if (scope === 'ENV' || scope === 'HEADLINE') {
        const headlines = Array.from(document.querySelectorAll('h1:not(.palette-card *), h2:not(.palette-card *), h3:not(.palette-card *), h4:not(.palette-card *), h5:not(.palette-card *), h6:not(.palette-card *), .card-title, .module-title, .dash-title, .table-title, .section-title'));
        const seenHeadlines = new Set();

        headlines.forEach(head => {
            if (modalOverlay && modalOverlay.contains(head)) return;
            const isVisible = head.offsetParent !== null && window.getComputedStyle(head).display !== 'none';
            if (!isVisible) return;

            const text = (head.innerText || head.textContent || '').trim();
            if (!text || text.length > 100 || seenHeadlines.has(text.toLowerCase())) return;

            if (matchesQuery(text)) {
                seenHeadlines.add(text.toLowerCase());
                const tagName = head.tagName ? head.tagName.toUpperCase() : 'HEADING';

                results.push({
                    id: `dom-head-${Math.random().toString(36).substr(2, 9)}`,
                    type: 'QUERY_DOM',
                    title: text,
                    subtitle: `${tagName} Headline • Click to locate and center on screen`,
                    badge: 'HEADLINE',
                    badgeClass: 'badge-action',
                    icon: ICONS.headlineEl,
                    categoryLabel: 'Headlines & Titles',
                    score: 90,
                    handler: () => {
                        head.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        head.classList.add('query-search-target-pulse');
                        setTimeout(() => head.classList.remove('query-search-target-pulse'), 2500);
                    }
                });
            }
        });
    }

    // 3. Scanned Options & Selectors in DOM
    if (scope === 'ENV' || scope === 'OPTIONS') {
        const optionsEls = Array.from(document.querySelectorAll('select:not(.palette-card *) option, label:not(.palette-card *), .dropdown-item:not(.palette-card *), .nav-item:not(.palette-card *), [role="menuitem"]:not(.palette-card *), .tab:not(.palette-card *), .filter-pill:not(.palette-card *)'));
        const seenOptions = new Set();

        optionsEls.forEach(opt => {
            if (modalOverlay && modalOverlay.contains(opt)) return;
            const text = (opt.innerText || opt.textContent || opt.value || '').trim();
            if (!text || text.length > 80 || seenOptions.has(text.toLowerCase())) return;

            if (matchesQuery(text)) {
                seenOptions.add(text.toLowerCase());
                results.push({
                    id: `dom-opt-${Math.random().toString(36).substr(2, 9)}`,
                    type: 'QUERY_DOM',
                    title: text,
                    subtitle: `Option / Filter Control • Click to locate element`,
                    badge: 'OPTION',
                    badgeClass: 'badge-action',
                    icon: ICONS.optionEl,
                    categoryLabel: 'Options & Selectors',
                    score: 85,
                    handler: () => {
                        const target = opt.tagName.toLowerCase() === 'option' ? opt.parentElement : opt;
                        if (target) {
                            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            target.classList.add('query-search-target-pulse');
                            setTimeout(() => target.classList.remove('query-search-target-pulse'), 2500);
                            if (typeof target.focus === 'function') target.focus();
                        }
                    }
                });
            }
        });
    }

    // 4. Products in Query Search
    if (scope === 'ENV' || scope === 'PRODUCT') {
        const prods = liveDataCache.products || [];
        prods.forEach(p => {
            const name = String(p.name || '');
            const barcode = String(p.barcode || p.sku || '');
            const cat = String(p.category || '');
            if (matchesQuery(name) || matchesQuery(barcode) || matchesQuery(cat)) {
                results.push({
                    id: `prd-${p.id}`,
                    type: 'PRODUCT',
                    title: p.name,
                    subtitle: `${formatCurrency(p.sellingPrice || p.price || 0)} • ${p.category || 'General'} • ${p.stock ?? 0} in stock`,
                    badge: 'PRODUCT',
                    badgeClass: 'badge-product',
                    icon: ICONS.product,
                    categoryLabel: 'Products',
                    score: 80,
                    handler: () => {
                        window.location.hash = '#/products';
                        setTimeout(() => {
                            const searchInput = document.getElementById('product-search-input') || document.getElementById('search-products');
                            if (searchInput) {
                                searchInput.value = p.name;
                                searchInput.dispatchEvent(new Event('input', { bubbles: true }));
                            }
                        }, 250);
                    }
                });
            }
        });
    }

    // 5. Contacts (Customers & Businesses) in Query Search
    if (scope === 'ENV' || scope === 'CONTACTS') {
        const custs = liveDataCache.customers || [];
        custs.forEach(c => {
            const name = String(c.name || c.customerName || '');
            const phone = String(c.phone || c.mobile || '');
            const email = String(c.email || '');
            if (matchesQuery(name) || matchesQuery(phone) || matchesQuery(email)) {
                results.push({
                    id: `cust-${c.id}`,
                    type: 'CONTACT',
                    title: name,
                    subtitle: `Customer • ${phone || 'No phone'} • ${c.email || 'No email'}`,
                    badge: 'CONTACT',
                    badgeClass: 'badge-action',
                    icon: ICONS.customer,
                    categoryLabel: 'Contacts & Clients',
                    score: 75,
                    handler: () => { window.location.hash = '#/customers'; }
                });
            }
        });

        const bizs = liveDataCache.businesses || [];
        bizs.forEach(b => {
            const name = String(b.name || b.companyName || '');
            const phone = String(b.phone || '');
            const email = String(b.email || '');
            if (matchesQuery(name) || matchesQuery(phone) || matchesQuery(email)) {
                results.push({
                    id: `biz-${b.id}`,
                    type: 'CONTACT',
                    title: name,
                    subtitle: `B2B Enterprise • ${b.tradeLicense || 'Wholesale'} • ${phone || ''}`,
                    badge: 'BUSINESS',
                    badgeClass: 'badge-invoice-b2b',
                    icon: ICONS.business,
                    categoryLabel: 'Contacts & Clients',
                    score: 75,
                    handler: () => { window.location.hash = '#/businesses'; }
                });
            }
        });
    }

    // 6. Invoices in Query Search
    if (scope === 'ENV' || scope === 'INVOICE') {
        const invs = liveDataCache.invoices || [];
        invs.forEach(inv => {
            const invNum = String(inv.invoiceNumber || inv.id || '');
            const rec = String(inv.customerName || inv.clientName || inv.recipientName || '');
            if (matchesQuery(invNum) || matchesQuery(rec)) {
                const totalFormatted = formatCurrency(inv.total || inv.grandTotal || 0);
                const invType = inv.isBusiness ? 'Business Invoice' : 'Customer Invoice';
                const route = inv.isBusiness ? '#/invoices/business' : '#/invoices/customer';
                results.push({
                    id: `inv-${inv.id}`,
                    type: 'INVOICE',
                    title: `Invoice #${inv.invoiceNumber || inv.id}`,
                    subtitle: `${invType} • ${rec || 'General Customer'} • ${totalFormatted}`,
                    badge: 'INVOICE',
                    badgeClass: inv.isBusiness ? 'badge-invoice-b2b' : 'badge-invoice',
                    icon: ICONS.invoice,
                    categoryLabel: 'Invoices & Sales',
                    score: 75,
                    handler: () => { window.location.hash = route; }
                });
            }
        });
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, 35);
};

/**
 * Render Results DOM in Palette
 */
const renderSearchResults = (query, filter) => {
    const listContainer = document.getElementById('palette-results-list');
    const emptyState = document.getElementById('palette-empty-state');
    const countBadge = document.getElementById('palette-result-count');
    if (!listContainer) return;

    if (currentSearchMode === 'QUERY') {
        currentSearchResults = performQuerySearch(query, currentQueryScope);
    } else {
        currentSearchResults = performSearch(query, filter);
    }

    // Check Pinned Items
    const allPinned = getPinnedItems();
    let matchingPinned = [];
    if (query && query.trim()) {
        const qTokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
        matchingPinned = allPinned.filter(p => {
            const t = (p.title || '').toLowerCase();
            const s = (p.subtitle || '').toLowerCase();
            return qTokens.some(tok => t.includes(tok) || s.includes(tok));
        });
    } else {
        matchingPinned = allPinned;
    }

    // Resolve combined display count
    const totalCount = currentSearchResults.length + (currentSearchMode === 'GLOBAL' ? matchingPinned.length : 0);
    currentActiveIndex = (matchingPinned.length > 0 && currentSearchMode === 'GLOBAL') ? 0 : (currentSearchResults.length > 0 ? 0 : -1);

    if (countBadge) {
        countBadge.textContent = `${totalCount} found`;
    }

    if (currentSearchResults.length === 0 && matchingPinned.length === 0) {
        listContainer.style.display = 'none';
        if (emptyState) {
            emptyState.style.display = 'flex';
            const querySpan = emptyState.querySelector('.palette-empty-query');
            if (querySpan) querySpan.textContent = query ? `"${query}"` : '';
        }
        return;
    }

    if (emptyState) emptyState.style.display = 'none';
    listContainer.style.display = 'block';

    let html = '';
    let runningGlobalIndex = 0;
    const flattenedList = [];

    // SECTION 1: Pinned Quick Access (Always at the very top)
    if (matchingPinned.length > 0 && currentSearchMode === 'GLOBAL') {
        html += `
            <div class="palette-group-header palette-pinned-header">
                ${ICONS.pinFilled}
                <span>Pinned Quick Access (${matchingPinned.length})</span>
            </div>
        `;
        matchingPinned.forEach(pItem => {
            const idx = runningGlobalIndex++;
            flattenedList.push(pItem);
            const isActive = idx === currentActiveIndex ? 'palette-item-active' : '';
            const highlightedTitle = highlightMatch(pItem.title, query);
            const highlightedSubtitle = highlightMatch(pItem.subtitle, query);

            html += `
                <div class="palette-item ${isActive}" data-index="${idx}" data-item-id="${escapeHtml(pItem.id)}" role="option" aria-selected="${idx === currentActiveIndex}">
                    <div class="palette-item-icon">${pItem.icon || ICONS.pin}</div>
                    <div class="palette-item-content">
                        <div class="palette-item-title-row">
                            <span class="palette-item-title">${highlightedTitle}</span>
                            ${pItem.badge ? `<span class="palette-badge ${pItem.badgeClass || ''}">${escapeHtml(pItem.badge)}</span>` : ''}
                        </div>
                        ${pItem.subtitle ? `<div class="palette-item-subtitle">${highlightedSubtitle}</div>` : ''}
                    </div>
                    <div class="palette-item-actions">
                        <button type="button" class="palette-pin-btn is-pinned" data-pin-id="${escapeHtml(pItem.id)}" title="Unpin from top">
                            ${ICONS.pinFilled}
                        </button>
                        <div class="palette-item-action-hint">
                            <kbd class="palette-kbd">↵</kbd>
                        </div>
                    </div>
                </div>
            `;
        });
    }

    // SECTION 2: Regular Search Results grouped by category
    const grouped = {};
    currentSearchResults.forEach(item => {
        // Skip duplicate items if already rendered in pinned section
        if (matchingPinned.some(p => p.id === item.id) && currentSearchMode === 'GLOBAL') {
            return;
        }
        const cat = item.categoryLabel || 'Other';
        if (!grouped[cat]) grouped[cat] = [];
        grouped[cat].push(item);
    });

    Object.keys(grouped).forEach(catName => {
        html += `<div class="palette-group-header">${escapeHtml(catName)}</div>`;
        grouped[catName].forEach(item => {
            const idx = runningGlobalIndex++;
            flattenedList.push(item);
            const isActive = idx === currentActiveIndex ? 'palette-item-active' : '';
            const highlightedTitle = highlightMatch(item.title, query);
            const highlightedSubtitle = highlightMatch(item.subtitle, query);
            const isPinned = isItemPinned(item.id);

            html += `
                <div class="palette-item ${isActive}" data-index="${idx}" data-item-id="${escapeHtml(item.id)}" role="option" aria-selected="${idx === currentActiveIndex}">
                    <div class="palette-item-icon">${item.icon}</div>
                    <div class="palette-item-content">
                        <div class="palette-item-title-row">
                            <span class="palette-item-title">${highlightedTitle}</span>
                            ${item.badge ? `<span class="palette-badge ${item.badgeClass || ''}">${escapeHtml(item.badge)}</span>` : ''}
                        </div>
                        ${item.subtitle ? `<div class="palette-item-subtitle">${highlightedSubtitle}</div>` : ''}
                    </div>
                    <div class="palette-item-actions">
                        <button type="button" class="palette-pin-btn ${isPinned ? 'is-pinned' : ''}" data-pin-id="${escapeHtml(item.id)}" title="${isPinned ? 'Unpin from quick access' : 'Pin to top of search'}">
                            ${isPinned ? ICONS.pinFilled : ICONS.pin}
                        </button>
                        <div class="palette-item-action-hint">
                            <kbd class="palette-kbd">↵</kbd>
                        </div>
                    </div>
                </div>
            `;
        });
    });

    listContainer.innerHTML = html;
    currentSearchResults = flattenedList;

    // Attach click and hover events
    listContainer.querySelectorAll('.palette-item').forEach(el => {
        const idx = parseInt(el.getAttribute('data-index'), 10);
        const itemObj = currentSearchResults[idx];

        // Item click navigation
        el.addEventListener('click', (e) => {
            if (e.target.closest('.palette-pin-btn')) return;
            executeResultItem(idx);
        });

        // Hover active highlight
        el.addEventListener('mouseenter', () => {
            setActiveIndex(idx);
        });

        // Long-press handling for mobile touch devices
        let touchTimer = null;
        el.addEventListener('touchstart', (e) => {
            touchTimer = setTimeout(() => {
                if (itemObj) {
                    togglePinItem(itemObj);
                    if (navigator.vibrate) navigator.vibrate(50);
                    renderSearchResults(query, filter);
                }
            }, 450);
        }, { passive: true });

        el.addEventListener('touchend', () => {
            if (touchTimer) clearTimeout(touchTimer);
        });

        el.addEventListener('touchmove', () => {
            if (touchTimer) clearTimeout(touchTimer);
        });
    });

    // Pin Button click listeners
    listContainer.querySelectorAll('.palette-pin-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const pinId = btn.getAttribute('data-pin-id');
            const item = currentSearchResults.find(it => it.id === pinId) || allPinned.find(p => p.id === pinId);
            if (item) {
                togglePinItem(item);
                renderSearchResults(query, filter);
            }
        });
    });
};

/**
 * Change Active Keyboard Navigation Item
 */
const setActiveIndex = (index) => {
    if (index < 0 || index >= currentSearchResults.length) return;
    currentActiveIndex = index;

    const listContainer = document.getElementById('palette-results-list');
    if (!listContainer) return;

    listContainer.querySelectorAll('.palette-item').forEach(el => {
        const idx = parseInt(el.getAttribute('data-index'), 10);
        if (idx === currentActiveIndex) {
            el.classList.add('palette-item-active');
            el.setAttribute('aria-selected', 'true');
            el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } else {
            el.classList.remove('palette-item-active');
            el.setAttribute('aria-selected', 'false');
        }
    });
};

/**
 * Execute item action / navigation
 */
const executeResultItem = (index) => {
    if (index < 0 || index >= currentSearchResults.length) return;
    const item = currentSearchResults[index];
    closeGlobalSearch();

    if (item && typeof item.handler === 'function') {
        try {
            item.handler();
        } catch (err) {
            console.error('Error executing search action:', err);
            showAlert.error('Could not execute selected action.');
        }
    } else if (item && item.route) {
        window.location.hash = item.route;
    }
};

/**
 * Open Global Search Command Palette
 */
export const openGlobalSearch = (initialQuery = '', filter = 'ALL') => {
    let overlay = document.getElementById('global-search-modal-overlay');
    if (!overlay) {
        createGlobalSearchModalDOM();
        overlay = document.getElementById('global-search-modal-overlay');
    }

    if (!overlay) return;

    currentCategoryFilter = filter;
    isSearchModalOpen = true;
    overlay.style.display = 'flex';
    document.body.classList.add('palette-modal-open');

    // Trigger pre-fetch of live records
    refreshSearchCache(cachedWorkspaceId);

    const input = document.getElementById('global-palette-input');
    if (input) {
        input.value = initialQuery;
        input.focus();
        if (initialQuery) input.select();
    }

    updateHeaderStateUI();
    renderSearchResults(initialQuery, filter);
};

/**
 * Close Global Search Command Palette
 */
export const closeGlobalSearch = () => {
    const overlay = document.getElementById('global-search-modal-overlay');
    if (overlay) {
        overlay.style.display = 'none';
    }
    document.body.classList.remove('palette-modal-open');
    isSearchModalOpen = false;
    currentActiveIndex = -1;
};

/**
 * Update Header Mode & Filter UI State
 */
const updateHeaderStateUI = () => {
    // Mode Switcher buttons
    document.querySelectorAll('.palette-mode-btn').forEach(btn => {
        if (btn.getAttribute('data-mode') === currentSearchMode) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });

    const globalFilterBar = document.getElementById('palette-global-filters-bar');
    const queryScopeBar = document.getElementById('palette-query-scopes-bar');
    const searchIconEl = document.getElementById('palette-input-mode-icon');
    const input = document.getElementById('global-palette-input');

    if (currentSearchMode === 'QUERY') {
        if (globalFilterBar) globalFilterBar.style.display = 'none';
        if (queryScopeBar) queryScopeBar.style.display = 'flex';
        if (searchIconEl) searchIconEl.innerHTML = ICONS.zap;
        if (input) input.placeholder = "Query text-based elements (e.g. Save, Export, Total, Settings, Invoices)...";
    } else {
        if (globalFilterBar) globalFilterBar.style.display = 'flex';
        if (queryScopeBar) queryScopeBar.style.display = 'none';
        if (searchIconEl) searchIconEl.innerHTML = ICONS.search;
        if (input) input.placeholder = "Search anything (e.g. Products, Invoices, Barcode, Insights, Currency)...";
    }

    // Update active filter pills
    document.querySelectorAll('.palette-filter-pill').forEach(pill => {
        if (pill.getAttribute('data-filter') === currentCategoryFilter) {
            pill.classList.add('active');
        } else {
            pill.classList.remove('active');
        }
    });

    // Update active query scope pills
    document.querySelectorAll('.palette-scope-pill').forEach(pill => {
        if (pill.getAttribute('data-scope') === currentQueryScope) {
            pill.classList.add('active');
        } else {
            pill.classList.remove('active');
        }
    });
};

/**
 * Create Command Palette Modal DOM Elements
 */
const createGlobalSearchModalDOM = () => {
    const existing = document.getElementById('global-search-modal-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'global-search-modal-overlay';
    overlay.className = 'palette-overlay';
    overlay.style.display = 'none';

    overlay.innerHTML = `
        <div class="palette-card" role="dialog" aria-modal="true" aria-label="Global Search and Quick Commands">
            <!-- Palette Header -->
            <div class="palette-header">
                <!-- Mode Switcher: Global Search vs Query Search ⚡ -->
                <div class="palette-mode-switch-row">
                    <div class="palette-mode-switch">
                        <button type="button" class="palette-mode-btn active" data-mode="GLOBAL" title="Global search across tools, reports, pages, and datasets">
                            ${ICONS.search}
                            <span>Global Search</span>
                        </button>
                        <button type="button" class="palette-mode-btn" data-mode="QUERY" title="Query search text matches across buttons, headlines, options, and live DOM">
                            ${ICONS.zap}
                            <span>Query Search ⚡</span>
                        </button>
                    </div>
                    <div class="palette-header-right-meta">
                        <span id="palette-result-count" class="palette-result-count">0 found</span>
                    </div>
                </div>

                <!-- Input Row -->
                <div class="palette-input-wrapper">
                    <span id="palette-input-mode-icon" class="palette-search-icon">
                        ${ICONS.search}
                    </span>
                    <input type="text" id="global-palette-input" class="palette-input" placeholder="Search anything (e.g. Products, Invoices, Barcode, Insights, Currency)..." autocomplete="off" spellcheck="false">
                    <button type="button" id="palette-clear-btn" class="palette-clear-btn" title="Clear search text">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                    <kbd class="palette-esc-badge" id="palette-close-esc-btn" title="Close search (Esc)">ESC</kbd>
                </div>

                <!-- GLOBAL Filter Pills -->
                <div id="palette-global-filters-bar" class="palette-filters-bar">
                    <button type="button" class="palette-filter-pill active" data-filter="ALL">All Options</button>
                    <button type="button" class="palette-filter-pill" data-filter="ACTION"><span class="pill-svg">${ICONS.zap}</span>Actions & Tools</button>
                    <button type="button" class="palette-filter-pill" data-filter="PRODUCT"><span class="pill-svg">${ICONS.product}</span>Products</button>
                    <button type="button" class="palette-filter-pill" data-filter="INVOICE"><span class="pill-svg">${ICONS.invoice}</span>Invoices</button>
                    <button type="button" class="palette-filter-pill" data-filter="CONTACTS"><span class="pill-svg">${ICONS.customer}</span>Contacts</button>
                    <button type="button" class="palette-filter-pill" data-filter="NAV"><span class="pill-svg">${ICONS.chart}</span>Navigation</button>
                    <button type="button" class="palette-filter-pill" data-filter="CATEGORY"><span class="pill-svg">${ICONS.category}</span>Categories</button>
                </div>

                <!-- QUERY Search Scopes Bar -->
                <div id="palette-query-scopes-bar" class="palette-filters-bar" style="display:none;">
                    <span class="palette-bar-label">Query Scope:</span>
                    <button type="button" class="palette-scope-pill active" data-scope="ENV">Global ENV</button>
                    <button type="button" class="palette-scope-pill" data-scope="BUTTON"><span class="pill-svg">${ICONS.buttonEl}</span>Button</button>
                    <button type="button" class="palette-scope-pill" data-scope="HEADLINE"><span class="pill-svg">${ICONS.headlineEl}</span>Headline</button>
                    <button type="button" class="palette-scope-pill" data-scope="OPTIONS"><span class="pill-svg">${ICONS.optionEl}</span>Options</button>
                    <button type="button" class="palette-scope-pill" data-scope="PRODUCT"><span class="pill-svg">${ICONS.product}</span>Product</button>
                    <button type="button" class="palette-scope-pill" data-scope="CONTACTS"><span class="pill-svg">${ICONS.customer}</span>Contacts</button>
                    <button type="button" class="palette-scope-pill" data-scope="INVOICE"><span class="pill-svg">${ICONS.invoice}</span>Invoice</button>
                </div>
            </div>

            <!-- Palette Body & Results List -->
            <div class="palette-body" id="palette-body-container">
                <div id="palette-results-list" class="palette-results-list" role="listbox">
                    <!-- Dynamic Items & Pinned List populated here -->
                </div>

                <!-- Empty State -->
                <div id="palette-empty-state" class="palette-empty-state" style="display: none;">
                    <div class="palette-empty-icon">${ICONS.search}</div>
                    <div class="palette-empty-title">No matching results found</div>
                    <div class="palette-empty-subtitle">We couldn't find anything matching <span class="palette-empty-query"></span></div>
                    <div class="palette-empty-suggestions">
                        <span class="palette-empty-suggestions-label">Try quick commands:</span>
                        <button type="button" class="palette-suggestion-chip" data-query="insights">${ICONS.brain}Business Insights</button>
                        <button type="button" class="palette-suggestion-chip" data-query="barcode">${ICONS.barcode}Barcode Studio</button>
                        <button type="button" class="palette-suggestion-chip" data-query="daily report">${ICONS.report}Daily Report</button>
                        <button type="button" class="palette-suggestion-chip" data-query="finance">${ICONS.finance}Finance Tracker</button>
                        <button type="button" class="palette-suggestion-chip" data-query="profit">${ICONS.calculator}Profit Calculator</button>
                        <button type="button" class="palette-suggestion-chip" data-query="export">${ICONS.export}Export Engine</button>
                    </div>
                </div>
            </div>

            <!-- Footer Keyboard Navigation Helper -->
            <div class="palette-footer">
                <div class="palette-footer-hints">
                    <span class="palette-hint-item"><kbd class="palette-kbd-sm">↑</kbd><kbd class="palette-kbd-sm">↓</kbd> Navigate</span>
                    <span class="palette-hint-item"><kbd class="palette-kbd-sm">↵</kbd> Select</span>
                    <span class="palette-hint-item"><kbd class="palette-kbd-sm">TAB</kbd> Mode/Category</span>
                    <span class="palette-hint-item"><kbd class="palette-kbd-sm">ESC</kbd> Close</span>
                </div>
                <div class="palette-footer-brand">
                    <span>PriceLister Global Search</span>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    // Event Listeners for Palette Modal
    const input = document.getElementById('global-palette-input');
    const clearBtn = document.getElementById('palette-clear-btn');
    const closeBtn = document.getElementById('palette-close-esc-btn');

    // Mode Switcher Toggle
    overlay.querySelectorAll('.palette-mode-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const mode = btn.getAttribute('data-mode') || 'GLOBAL';
            currentSearchMode = mode;
            updateHeaderStateUI();
            if (input) input.focus();
            renderSearchResults(input ? input.value : '', currentCategoryFilter);
        });
    });

    // Input live typing
    if (input) {
        input.addEventListener('input', (e) => {
            const query = e.target.value;
            if (clearBtn) clearBtn.style.display = query ? 'flex' : 'none';
            renderSearchResults(query, currentCategoryFilter);
        });

        // Keydown navigation controls
        input.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex(currentActiveIndex + 1);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex(currentActiveIndex - 1);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                executeResultItem(currentActiveIndex);
            } else if (e.key === 'Escape') {
                e.preventDefault();
                closeGlobalSearch();
            } else if (e.key === 'Tab') {
                e.preventDefault();
                cycleNextFilterPill(e.shiftKey ? -1 : 1);
            }
        });
    }

    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            if (input) {
                input.value = '';
                clearBtn.style.display = 'none';
                input.focus();
                renderSearchResults('', currentCategoryFilter);
            }
        });
    }

    if (closeBtn) {
        closeBtn.addEventListener('click', () => closeGlobalSearch());
    }

    // Global Filter Pills
    overlay.querySelectorAll('.palette-filter-pill').forEach(pill => {
        pill.addEventListener('click', () => {
            currentCategoryFilter = pill.getAttribute('data-filter') || 'ALL';
            updateHeaderStateUI();
            if (input) input.focus();
            renderSearchResults(input ? input.value : '', currentCategoryFilter);
        });
    });

    // Query Scope Pills
    overlay.querySelectorAll('.palette-scope-pill').forEach(pill => {
        pill.addEventListener('click', () => {
            currentQueryScope = pill.getAttribute('data-scope') || 'ENV';
            updateHeaderStateUI();
            if (input) input.focus();
            renderSearchResults(input ? input.value : '', currentCategoryFilter);
        });
    });

    // Empty state suggestion chips
    overlay.querySelectorAll('.palette-suggestion-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            const q = chip.getAttribute('data-query') || '';
            if (input) {
                input.value = q;
                if (clearBtn) clearBtn.style.display = 'flex';
                input.focus();
                renderSearchResults(q, currentCategoryFilter);
            }
        });
    });

    // Backdrop click close
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            closeGlobalSearch();
        }
    });
};

/**
 * Cycle Filter / Scope pills via TAB key
 */
const cycleNextFilterPill = (direction = 1) => {
    if (currentSearchMode === 'QUERY') {
        const scopes = ['ENV', 'BUTTON', 'HEADLINE', 'OPTIONS', 'PRODUCT', 'CONTACTS', 'INVOICE'];
        let idx = scopes.indexOf(currentQueryScope);
        if (idx === -1) idx = 0;
        idx = (idx + direction + scopes.length) % scopes.length;
        currentQueryScope = scopes[idx];
    } else {
        const filters = ['ALL', 'ACTION', 'PRODUCT', 'INVOICE', 'CONTACTS', 'NAV', 'CATEGORY'];
        let idx = filters.indexOf(currentCategoryFilter);
        if (idx === -1) idx = 0;
        idx = (idx + direction + filters.length) % filters.length;
        currentCategoryFilter = filters[idx];
    }
    updateHeaderStateUI();
    const input = document.getElementById('global-palette-input');
    renderSearchResults(input ? input.value : '', currentCategoryFilter);
};

/**
 * Setup Topbar Search Trigger in Header
 */
const setupTopbarSearchTrigger = () => {
    const topbarActions = document.getElementById('topbar-actions');
    if (!topbarActions) return;

    let searchTrigger = document.getElementById('global-search-trigger-btn');
    if (!searchTrigger) {
        searchTrigger = document.createElement('button');
        searchTrigger.id = 'global-search-trigger-btn';
        searchTrigger.className = 'topbar-search-btn';
        searchTrigger.setAttribute('type', 'button');
        searchTrigger.setAttribute('title', `Search anything in workspace (${shortcutText})`);
        searchTrigger.innerHTML = `
            <svg class="search-btn-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#71717A" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            <span class="search-btn-text">Search anything (e.g. Products, Invoices, Insights, Barcode...)</span>
            <kbd class="search-btn-shortcut">${shortcutText}</kbd>
        `;

        searchTrigger.addEventListener('click', () => {
            openGlobalSearch();
        });

        if (topbarActions.firstChild) {
            topbarActions.insertBefore(searchTrigger, topbarActions.firstChild);
        } else {
            topbarActions.appendChild(searchTrigger);
        }
    }
};

/**
 * Setup Sidebar Brand Logo Click -> Refresh Workspace
 */
const setupLogoRefreshInteraction = () => {
    const brandLogo = document.getElementById('sidebar-logo-brand') || document.querySelector('.sidebar-brand');
    if (brandLogo && !brandLogo._hasRefreshHandler) {
        brandLogo._hasRefreshHandler = true;
        brandLogo.style.cursor = 'pointer';
        brandLogo.setAttribute('title', 'PriceLister — Click to reload workspace & sync data');
        brandLogo.setAttribute('role', 'button');
        brandLogo.setAttribute('tabindex', '0');

        const handleLogoClick = (e) => {
            e.preventDefault();
            refreshCurrentWorkspaceView();
        };

        brandLogo.addEventListener('click', handleLogoClick);
        brandLogo.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                handleLogoClick(e);
            }
        });
    }
};

/**
 * Initialize Global Search System
 */
export const initGlobalSearch = (workspaceId) => {
    cachedWorkspaceId = workspaceId;

    // 1. Preload live cache in background
    refreshSearchCache(workspaceId);

    // 2. Setup Topbar Trigger Button
    setupTopbarSearchTrigger();

    // 3. Setup Logo Refresh
    setupLogoRefreshInteraction();

    // 4. Create Command Palette Modal DOM
    createGlobalSearchModalDOM();

    // 5. Global Keyboard Shortcuts: Ctrl+K / Cmd+K / Slash ('/')
    if (!window._globalSearchShortcutAttached) {
        window._globalSearchShortcutAttached = true;

        window.addEventListener('keydown', (e) => {
            if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
                e.preventDefault();
                if (isSearchModalOpen) {
                    closeGlobalSearch();
                } else {
                    openGlobalSearch();
                }
                return;
            }

            if (e.key === '/' && !isSearchModalOpen) {
                const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
                const isEditable = document.activeElement && document.activeElement.isContentEditable;
                if (activeTag !== 'input' && activeTag !== 'textarea' && activeTag !== 'select' && !isEditable) {
                    e.preventDefault();
                    openGlobalSearch();
                }
            }
        });
    }
};
