/**
 * PriceLister — Dedicated Mobile & Tablet Navigation Shell
 * Active strictly at viewport width <= 1024px (hidden on desktop via CSS).
 * Provides:
 * - Native sticky mobile top header (Menu, Brand Logo, Demo badge, Search, Alerts, Avatar)
 * - Fixed bottom tab bar with brand-red top indicator (Overview, Products, Sales, Contacts, More)
 * - Native "More" bottom sheet with all secondary workspace routes
 * - Automatic active-route syncing + keyboard-safe hiding
 */

import { authService } from '../../firebase/auth.js';
import { escapeHtml, sanitizeAssetUrl } from '../utils/security.js';

const MOBILE_QUERY = '(max-width: 1024px)';

const ICONS = {
    menu: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
    search: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
    bell: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`,
    overview: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5z"/></svg>`,
    products: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`,
    sales: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`,
    contacts: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    more: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>`,
    chart: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
    folder: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`,
    store: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/></svg>`,
    bag: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>`,
    truck: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="3" width="15" height="13"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
    building: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="9" y1="22" x2="9" y2="22.01"/><line x1="15" y1="22" x2="15" y2="22.01"/></svg>`,
    globe: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
    barcode: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 5v14M8 5v14M12 5v14M17 5v14M21 5v14"/></svg>`,
    wallet: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
    settings: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09c-.66 0-1.25.4-1.51 1z"/></svg>`,
    shield: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`,
    user: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
    workspace: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`
};

const MORE_GROUPS = [
    {
        title: 'Catalog and Sales',
        items: [
            { route: '/categories', label: 'Categories', icon: 'folder' },
            { route: '/customer-panel', label: 'Storefront', icon: 'store' },
            { route: '/orders', label: 'Orders', icon: 'bag' },
            { route: '/invoices/business', label: 'B2B Invoices', icon: 'sales' },
            { route: '/shipping-export', label: 'Shipping', icon: 'truck' },
            { route: '/suppliers', label: 'Suppliers', icon: 'building' }
        ]
    },
    {
        title: 'Tools and Analytics',
        items: [
            { route: '/analytics', label: 'Analytics', icon: 'chart' },
            { route: '/people/businesses', label: 'Businesses', icon: 'building' },
            { route: '/country-region', label: 'Regions', icon: 'globe' },
            { route: '/barcode-generator', label: 'Barcode', icon: 'barcode' },
            { route: '/finance-tracker', label: 'Finance', icon: 'wallet' },
            { route: '/members', label: 'Activity', icon: 'contacts' }
        ]
    },
    {
        title: 'Workspace',
        items: [
            { route: '/workers', label: 'Workspace', icon: 'workspace' },
            { route: '/settings', label: 'Settings', icon: 'settings' },
            { route: '/subscription', label: 'Management', icon: 'shield' },
            { route: '/profile', label: 'Profile', icon: 'user' }
        ]
    }
];

function isDemoMode() {
    try {
        const u = authService.getCurrentUser();
        return Boolean(
            u?.isDemo ||
            u?.uid === 'dev-mock-uid' ||
            sessionStorage.getItem('pricelister_explicit_demo') === 'true' ||
            localStorage.getItem('pricelister_demo_mode') === 'true' ||
            window.location.href.toLowerCase().includes('demo=true')
        );
    } catch {
        return false;
    }
}

function getNormalizedRoute() {
    const raw = (window.location.hash || '').replace(/^#/, '') || '/overview';
    return raw.split('?')[0] || '/overview';
}

function syncActiveTab(navEl, sheetEl) {
    const route = getNormalizedRoute();
    const isOverview = route === '/' || route === '/overview' || route === '/dashboard';
    const isProducts = route.startsWith('/products') || route.startsWith('/market-inserter') || route.startsWith('/categories');
    const isSales = route.startsWith('/invoices') || route.startsWith('/orders') || route.startsWith('/shipping');
    const isContacts = route.startsWith('/people') || route.startsWith('/suppliers') || route.startsWith('/country-region');
    const activeKey = isOverview ? 'overview' : (isProducts ? 'products' : (isSales ? 'sales' : (isContacts ? 'contacts' : 'more')));

    navEl?.querySelectorAll('.pl-m-nav-item').forEach((item) => {
        item.classList.toggle('active', item.getAttribute('data-m-tab') === activeKey);
    });
    sheetEl?.querySelectorAll('.pl-m-sheet-tile').forEach((tile) => {
        tile.classList.toggle('active', tile.getAttribute('data-m-route') === route);
    });
}

function updateMobileUserAvatar(topbarEl) {
    const avatarBtn = topbarEl?.querySelector('#pl-m-avatar-btn');
    if (!avatarBtn) return;
    const u = authService.getCurrentUser();
    const photo = sanitizeAssetUrl(u?.photoURL || u?.photoUrl || '');
    const initial = escapeHtml(((u?.displayName || u?.email || 'U').charAt(0) || 'U').toUpperCase());
    avatarBtn.innerHTML = photo
        ? `<img src="${escapeHtml(photo)}" alt="Account"><span class="pl-m-avatar-dot"></span>`
        : `${initial}<span class="pl-m-avatar-dot"></span>`;
}

function navigateTo(route) {
    const clean = String(route || '/overview').trim();
    if (!clean.startsWith('/')) return;
    if (typeof window.navigateToRoute === 'function') {
        window.navigateToRoute(clean);
    } else {
        window.location.hash = `#${clean}`;
    }
}

export function initMobileNav() {
    if (document.getElementById('pl-mobile-bottom-nav')) return;

    const mainContent = document.querySelector('.main-content');
    const shell = document.getElementById('app-shell');
    if (!mainContent || !shell) return;

    // 1. Sticky Native Mobile Top Bar
    const topbar = document.createElement('header');
    topbar.id = 'pl-mobile-topbar';
    topbar.setAttribute('aria-label', 'Mobile navigation');
    topbar.innerHTML = `
        <div class="pl-m-top-left">
            <button type="button" class="pl-m-icon-btn" id="pl-m-menu-btn" aria-label="Open menu">${ICONS.menu}</button>
            <a href="#/overview" class="pl-m-brand" data-m-link="/overview">
                <img src="/Pricelister.png" alt="PriceLister">
                <span>PriceLister</span>
            </a>
        </div>
        <div class="pl-m-top-right">
            ${isDemoMode() ? `<span class="pl-m-demo-pill">Demo Sandbox</span>` : ''}
            <button type="button" class="pl-m-icon-btn" id="pl-m-search-btn" aria-label="Search">${ICONS.search}</button>
            <button type="button" class="pl-m-icon-btn" id="pl-m-bell-btn" aria-label="Notifications">${ICONS.bell}</button>
            <button type="button" class="pl-m-avatar-btn" id="pl-m-avatar-btn" aria-label="Account profile"></button>
        </div>
    `;
    mainContent.insertBefore(topbar, mainContent.firstChild);
    updateMobileUserAvatar(topbar);

    // 2. Fixed Bottom Tab Bar
    const bottomNav = document.createElement('nav');
    bottomNav.id = 'pl-mobile-bottom-nav';
    bottomNav.setAttribute('aria-label', 'Primary mobile navigation');
    bottomNav.innerHTML = `
        <a href="#/overview" class="pl-m-nav-item" data-m-tab="overview" data-m-link="/overview">
            ${ICONS.overview}
            <span>Overview</span>
        </a>
        <a href="#/products" class="pl-m-nav-item" data-m-tab="products" data-m-link="/products">
            ${ICONS.products}
            <span>Products</span>
        </a>
        <a href="#/invoices/customer" class="pl-m-nav-item" data-m-tab="sales" data-m-link="/invoices/customer">
            ${ICONS.sales}
            <span>Sales</span>
        </a>
        <a href="#/people/customers" class="pl-m-nav-item" data-m-tab="contacts" data-m-link="/people/customers">
            ${ICONS.contacts}
            <span>Contacts</span>
        </a>
        <button type="button" class="pl-m-nav-item" data-m-tab="more" id="pl-m-more-btn" aria-label="More options">
            ${ICONS.more}
            <span>More</span>
        </button>
    `;
    document.body.appendChild(bottomNav);

    // 3. "More" Bottom Sheet Drawer
    const backdrop = document.createElement('div');
    backdrop.id = 'pl-mobile-more-backdrop';
    document.body.appendChild(backdrop);

    const sheet = document.createElement('div');
    sheet.id = 'pl-mobile-more-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'All workspace sections');
    sheet.innerHTML = `
        <div class="pl-m-sheet-handle"></div>
        <div class="pl-m-sheet-header">
            <span class="pl-m-sheet-title">Explore Workspace</span>
            <button type="button" class="pl-m-sheet-close" id="pl-m-sheet-close" aria-label="Close">&times;</button>
        </div>
        ${MORE_GROUPS.map((g) => `
            <div class="pl-m-sheet-group">${escapeHtml(g.title)}</div>
            <div class="pl-m-sheet-grid">
                ${g.items.map((it) => `
                    <a href="#${it.route}" class="pl-m-sheet-tile" data-m-route="${it.route}" data-m-link="${it.route}">
                        ${ICONS[it.icon] || ICONS.folder}
                        <span>${escapeHtml(it.label)}</span>
                    </a>
                `).join('')}
            </div>
        `).join('')}
    `;
    document.body.appendChild(sheet);

    const openMore = () => {
        backdrop.classList.add('open');
        sheet.classList.add('open');
    };
    const closeMore = () => {
        backdrop.classList.remove('open');
        sheet.classList.remove('open');
    };

    // Wire topbar actions
    if (window.matchMedia(MOBILE_QUERY).matches) {
        shell.classList.add('sidebar-collapsed');
    }
    const existingBackdrop = document.getElementById('sidebar-backdrop');
    existingBackdrop?.addEventListener('click', () => {
        if (window.matchMedia(MOBILE_QUERY).matches) {
            shell.classList.add('sidebar-collapsed');
        }
    });
    topbar.querySelector('#pl-m-menu-btn')?.addEventListener('click', () => {
        shell.classList.remove('sidebar-collapsed');
    });
    topbar.querySelector('#pl-m-search-btn')?.addEventListener('click', () => {
        const trigger = document.getElementById('global-search-trigger') || document.querySelector('.global-search-trigger');
        if (trigger) {
            trigger.click();
        } else {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
        }
    });
    topbar.querySelector('#pl-m-bell-btn')?.addEventListener('click', () => {
        const bell = document.getElementById('notif-bell-btn') || document.querySelector('[aria-label="Notifications"]:not(#pl-m-bell-btn)');
        if (bell) bell.click();
        else navigateTo('/mailbox');
    });
    topbar.querySelector('#pl-m-avatar-btn')?.addEventListener('click', () => navigateTo('/profile'));

    // Wire bottom nav + sheet
    bottomNav.querySelector('#pl-m-more-btn')?.addEventListener('click', () => {
        if (sheet.classList.contains('open')) closeMore();
        else openMore();
    });
    sheet.querySelector('#pl-m-sheet-close')?.addEventListener('click', closeMore);
    backdrop.addEventListener('click', closeMore);

    document.querySelectorAll('[data-m-link]').forEach((el) => {
        el.addEventListener('click', (ev) => {
            ev.preventDefault();
            const route = el.getAttribute('data-m-link');
            closeMore();
            if (window.matchMedia(MOBILE_QUERY).matches) {
                shell.classList.add('sidebar-collapsed');
            }
            navigateTo(route);
        });
    });

    // Sync active tab on route changes
    const onRouteChange = () => syncActiveTab(bottomNav, sheet);
    window.addEventListener('hashchange', onRouteChange);
    window.addEventListener('popstate', onRouteChange);
    onRouteChange();

    // Auto-close sidebar on tablet when selecting a link inside it
    document.querySelectorAll('.sidebar .nav-item').forEach((link) => {
        link.addEventListener('click', () => {
            if (window.matchMedia(MOBILE_QUERY).matches) {
                shell.classList.add('sidebar-collapsed');
            }
        });
    });

    // Hide bottom nav while typing on soft keyboard (mobile/tablet only)
    document.addEventListener('focusin', (e) => {
        if (!window.matchMedia(MOBILE_QUERY).matches) return;
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') {
            bottomNav.classList.add('is-keyboard-hidden');
        }
    });
    document.addEventListener('focusout', () => {
        bottomNav.classList.remove('is-keyboard-hidden');
    });

    // Close sheet on Escape
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && sheet.classList.contains('open')) {
            closeMore();
        }
    });

    // Keep user avatar updated after auth resolves
    setTimeout(() => updateMobileUserAvatar(topbar), 1200);
}
