/**
 * PriceLister — MobileAppShell
 * Dedicated mobile presentation shell active strictly at viewport <= 1024px.
 * Orchestrates:
 * - Sticky native top header (Menu, Brand, Demo badge, Search, Notifications, Avatar)
 * - Persistent 5-item bottom navigation (Overview, Products, Sales, Contacts, More)
 * - Slide-out sidebar drawer registered with MobileDialogEngine (Android back & Escape safe)
 * - Zero duplicate navigation listeners (single click handler, clean routes)
 */

import { authService } from '../../firebase/auth.js';
import { escapeHtml, sanitizeAssetUrl } from '../utils/security.js';
import { MobileThemeEngine } from './mobileThemeEngine.js';
import { MobileDialogEngine } from './mobileDialogEngine.js';
import { MobileNavigationEngine } from './mobileNavigationEngine.js';
import { MobileFeedbackEngine } from './mobileUxCore.js';
import { openThemeBottomSheet } from './mobileMoreScreen.js';

const ICONS = {
    menu: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
    search: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
    bell: `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>`,
    overview: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5z"/></svg>`,
    products: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`,
    sales: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`,
    contacts: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
    more: `<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>`
};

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

function updateUserAvatar(topbarEl) {
    const avatarBtn = topbarEl?.querySelector('#pl-m-avatar-btn');
    if (!avatarBtn) return;
    const u = authService.getCurrentUser();
    const photo = sanitizeAssetUrl(u?.photoURL || u?.photoUrl || '');
    const initial = escapeHtml(((u?.displayName || u?.email || 'U').charAt(0) || 'U').toUpperCase());
    avatarBtn.innerHTML = photo
        ? `<img src="${escapeHtml(photo)}" alt="Account"><span class="pl-m-avatar-dot"></span>`
        : `${initial}<span class="pl-m-avatar-dot"></span>`;
}

function syncActiveTabUI(bottomNavEl, activeTab) {
    if (!bottomNavEl) return;
    bottomNavEl.querySelectorAll('.pl-m-nav-item').forEach((item) => {
        const isActive = item.getAttribute('data-m-tab') === activeTab;
        item.classList.toggle('active', isActive);
        item.setAttribute('aria-current', isActive ? 'page' : 'false');
    });
}

export function initMobileAppShell() {
    if (document.getElementById('pl-mobile-bottom-nav')) return;

    const mainContent = document.querySelector('.main-content');
    const shell = document.getElementById('app-shell');
    const sidebar = document.getElementById('sidebar');
    if (!mainContent || !shell) return;

    // Boot core mobile engines
    MobileThemeEngine.init();
    MobileDialogEngine.init();
    MobileFeedbackEngine.bindPressFeedback(document);

    // 1. Sticky Native Mobile Top Bar
    const topbar = document.createElement('header');
    topbar.id = 'pl-mobile-topbar';
    topbar.setAttribute('aria-label', 'Mobile header');
    topbar.innerHTML = `
        <div class="pl-m-top-left">
            <button type="button" class="pl-m-icon-btn" id="pl-m-menu-btn" aria-label="Open navigation menu">${ICONS.menu}</button>
            <button type="button" class="pl-m-brand" id="pl-m-brand-btn" aria-label="Go to Overview">
                <img src="/Pricelister.png" alt="PriceLister">
                <span>PriceLister</span>
            </button>
        </div>
        <div class="pl-m-top-right">
            ${isDemoMode() ? `<span class="pl-m-demo-pill">Demo</span>` : ''}
            <button type="button" class="pl-m-icon-btn" id="pl-m-search-btn" aria-label="Search">${ICONS.search}</button>
            <button type="button" class="pl-m-icon-btn" id="pl-m-bell-btn" aria-label="Notifications">${ICONS.bell}</button>
            <button type="button" class="pl-m-avatar-btn" id="pl-m-avatar-btn" aria-label="Account profile"></button>
        </div>
    `;
    mainContent.insertBefore(topbar, mainContent.firstChild);
    updateUserAvatar(topbar);

    // 2. Persistent 5-Item Bottom Navigation
    const bottomNav = document.createElement('nav');
    bottomNav.id = 'pl-mobile-bottom-nav';
    bottomNav.setAttribute('aria-label', 'Primary mobile navigation');
    bottomNav.innerHTML = `
        <button type="button" class="pl-m-nav-item" data-m-tab="overview" aria-label="Overview">
            <span class="pl-m-nav-icon">${ICONS.overview}</span>
            <span class="pl-m-nav-label">Overview</span>
        </button>
        <button type="button" class="pl-m-nav-item" data-m-tab="products" aria-label="Products">
            <span class="pl-m-nav-icon">${ICONS.products}</span>
            <span class="pl-m-nav-label">Products</span>
        </button>
        <button type="button" class="pl-m-nav-item" data-m-tab="sales" aria-label="Sales">
            <span class="pl-m-nav-icon">${ICONS.sales}</span>
            <span class="pl-m-nav-label">Sales</span>
        </button>
        <button type="button" class="pl-m-nav-item" data-m-tab="contacts" aria-label="Contacts">
            <span class="pl-m-nav-icon">${ICONS.contacts}</span>
            <span class="pl-m-nav-label">Contacts</span>
        </button>
        <button type="button" class="pl-m-nav-item" data-m-tab="more" aria-label="More">
            <span class="pl-m-nav-icon">${ICONS.more}</span>
            <span class="pl-m-nav-label">More</span>
        </button>
    `;
    document.body.appendChild(bottomNav);

    // 3. Mobile Off-Canvas Drawer registered with MobileDialogEngine
    let drawerOverlayId = null;

    const closeDrawer = () => {
        shell.classList.add('sidebar-collapsed');
        if (drawerOverlayId) {
            const id = drawerOverlayId;
            drawerOverlayId = null;
            MobileDialogEngine.unregister(id, { skipHistoryBack: true });
        }
    };

    const openDrawer = () => {
        if (!MobileNavigationEngine.isMobileViewport()) return;
        shell.classList.remove('sidebar-collapsed');
        drawerOverlayId = MobileDialogEngine.register({
            type: 'drawer',
            el: sidebar || shell,
            lockScroll: true,
            pushHistory: true,
            close: () => {
                drawerOverlayId = null;
                shell.classList.add('sidebar-collapsed');
            }
        });
    };

    if (MobileNavigationEngine.isMobileViewport()) {
        shell.classList.add('sidebar-collapsed');
    }

    // Auto-collapse sidebar whenever viewport crosses from desktop to mobile/tablet (rotation / resize)
    if (window.matchMedia) {
        const mq = window.matchMedia(MobileNavigationEngine.MOBILE_QUERY);
        const onViewportCross = (ev) => {
            if (ev.matches) {
                shell.classList.add('sidebar-collapsed');
            } else if (drawerOverlayId) {
                closeDrawer();
            }
        };
        if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onViewportCross);
        else if (typeof mq.addListener === 'function') mq.addListener(onViewportCross);
    }

    const sidebarBackdrop = document.getElementById('sidebar-backdrop');
    sidebarBackdrop?.addEventListener('click', () => {
        if (MobileNavigationEngine.isMobileViewport()) {
            if (drawerOverlayId) MobileDialogEngine.dismiss(drawerOverlayId);
            else closeDrawer();
        }
    });

    // Wire topbar buttons
    topbar.querySelector('#pl-m-menu-btn')?.addEventListener('click', () => {
        MobileFeedbackEngine.haptic('light');
        if (shell.classList.contains('sidebar-collapsed')) openDrawer();
        else if (drawerOverlayId) MobileDialogEngine.dismiss(drawerOverlayId);
        else closeDrawer();
    });

    topbar.querySelector('#pl-m-brand-btn')?.addEventListener('click', () => {
        MobileNavigationEngine.navigateTab('overview');
    });

    topbar.querySelector('#pl-m-search-btn')?.addEventListener('click', async () => {
        MobileFeedbackEngine.haptic('light');
        const trigger = document.getElementById('global-search-trigger-btn') || document.getElementById('global-search-trigger');
        if (trigger) {
            trigger.click();
            return;
        }
        try {
            const mod = await import('../modules/globalSearch.js');
            if (typeof mod.openGlobalSearch === 'function') {
                mod.openGlobalSearch();
                return;
            }
        } catch {}
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    });

    topbar.querySelector('#pl-m-bell-btn')?.addEventListener('click', () => {
        MobileNavigationEngine.navigate('/notifications-center');
    });

    topbar.querySelector('#pl-m-avatar-btn')?.addEventListener('click', () => {
        MobileNavigationEngine.navigate('/profile');
    });

    // Wire 5-item bottom nav (uses buttons to prevent router.js capture-phase double navigation!)
    bottomNav.querySelectorAll('.pl-m-nav-item[data-m-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const tabKey = btn.getAttribute('data-m-tab');
            if (drawerOverlayId) closeDrawer();
            MobileNavigationEngine.navigateTab(tabKey);
        });
    });

    // Close sidebar drawer on tablet/phone when selecting any sidebar nav link
    document.querySelectorAll('.sidebar .nav-item').forEach((link) => {
        link.addEventListener('click', () => {
            if (MobileNavigationEngine.isMobileViewport()) {
                closeDrawer();
            }
        });
    });

    // Sync active bottom nav state with router.js
    MobileNavigationEngine.bindSync({
        onRouteSync: (_route, activeTab) => {
            syncActiveTabUI(bottomNav, activeTab);
            if (drawerOverlayId && MobileNavigationEngine.isMobileViewport()) {
                closeDrawer();
            }
        }
    });

    // Keyboard-safe bottom nav visibility via visualViewport
    MobileNavigationEngine.bindKeyboardSafeBottomNav(bottomNav);

    // Expose quick theme opener for any mobile UI button
    window.openMobileThemeSheet = () => openThemeBottomSheet();

    // Update avatar after auth finishes resolving
    setTimeout(() => updateUserAvatar(topbar), 900);
    setTimeout(() => updateUserAvatar(topbar), 2200);
}
