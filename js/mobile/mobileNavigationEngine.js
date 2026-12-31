/**
 * PriceLister — MobileNavigationEngine
 * Single source of truth for mobile route normalization, active tab derivation,
 * double-tap guarding, scroll state preservation, and keyboard-aware bottom nav visibility.
 */

import { saveScrollPosition, restoreScrollPosition } from '../utils/scrollMemory.js';
import { MobileDialogEngine } from './mobileDialogEngine.js';
import { MobileTransitionEngine, MobileFeedbackEngine } from './mobileUxCore.js';

const MOBILE_QUERY = '(max-width: 1024px)';

const ROUTE_ALIASES = {
    '/people/customers': '/customers',
    '/people/businesses': '/businesses',
    '/people/clients': '/clients',
    '/customer-invoices': '/invoices/customer',
    '/business-invoices': '/invoices/business',
    '/workers': '/workspace',
    '/dashboard': '/overview',
    '/regions': '/country-region'
};

const TAB_DEFAULT_ROUTES = {
    overview: '/overview',
    products: '/products',
    sales: '/invoices/customer',
    contacts: '/customers',
    more: '/more'
};

const PRIMARY_TABS = new Set(['overview', 'products', 'sales', 'contacts', 'more']);

let currentTab = 'overview';
let lastRoute = '/overview';
let lastNavAt = 0;
let initialized = false;
const tabLastRoute = new Map([
    ['overview', '/overview'],
    ['products', '/products'],
    ['sales', '/invoices/customer'],
    ['contacts', '/customers'],
    ['more', '/more']
]);

export function normalizeMobileRoute(raw = '/overview') {
    let r = String(raw || '/overview').replace(/^#/, '').trim();
    const qIdx = r.indexOf('?');
    if (qIdx !== -1) r = r.slice(0, qIdx);
    if (!r || r === '/') return '/overview';
    if (!r.startsWith('/')) r = `/${r}`;
    // Strip /Workspace prefix if extracted from pathname
    r = r.replace(/^\/workspace(?=\/)/i, '');
    if (!r) return '/overview';
    return ROUTE_ALIASES[r] || r;
}

export function getCurrentMobileRoute() {
    const pathname = window.location.pathname || '';
    const wsMatch = pathname.match(/(?:\/|^)workspace(\/.*)?$/i);
    if (wsMatch && wsMatch[1] && wsMatch[1] !== '/') {
        return normalizeMobileRoute(wsMatch[1]);
    }
    const hash = window.location.hash || '';
    if (hash.startsWith('#/')) {
        return normalizeMobileRoute(hash.slice(1));
    }
    return normalizeMobileRoute(lastRoute);
}

export function getTabForRoute(route) {
    const r = normalizeMobileRoute(route);
    if (r === '/overview') return 'overview';
    if (r.startsWith('/products') || r.startsWith('/market-inserter') || r.startsWith('/categories')) return 'products';
    if (r.startsWith('/invoices') || r.startsWith('/orders') || r.startsWith('/shipping-export')) return 'sales';
    if (r.startsWith('/customers') || r.startsWith('/businesses') || r.startsWith('/clients') || r.startsWith('/suppliers') || r.startsWith('/country-region')) return 'contacts';
    return 'more';
}

export const MobileNavigationEngine = {
    MOBILE_QUERY,
    TAB_DEFAULT_ROUTES,
    normalizeRoute: normalizeMobileRoute,
    getCurrentRoute: getCurrentMobileRoute,
    getTabForRoute,
    getActiveTab: () => currentTab,

    isMobileViewport() {
        return Boolean(window.matchMedia && window.matchMedia(MOBILE_QUERY).matches);
    },

    navigate(route, { source = 'nav', targetTab = null } = {}) {
        const clean = normalizeMobileRoute(route);
        const now = Date.now();

        // Double-tap / animation-stacking guard
        if (now - lastNavAt < 220 && clean === lastRoute) {
            return;
        }
        lastNavAt = now;

        const prevTab = currentTab;
        const nextTab = targetTab || getTabForRoute(clean);

        // Close any open overlays BEFORE navigating
        if (MobileDialogEngine.hasOpen()) {
            MobileDialogEngine.closeAll({ immediate: true, skipHistoryBack: true });
        }

        // Save scroll position of previous screen
        if (lastRoute) {
            saveScrollPosition(`route:${lastRoute}`);
        }

        // Prepare directional transition metadata for the router change event
        window.__plMobilePendingTransition = {
            fromTab: prevTab,
            toTab: nextTab,
            isMore: clean === '/more',
            source
        };

        MobileFeedbackEngine.haptic('light');

        if (clean === lastRoute) {
            // Re-tapping active tab scrolls smoothly to top like native apps
            const ws = document.getElementById('workspace-container');
            if (ws && ws.scrollTop > 12) {
                ws.scrollTo({ top: 0, behavior: 'smooth' });
            }
            return;
        }

        if (typeof window.navigateToRoute === 'function') {
            window.navigateToRoute(clean);
        } else {
            window.location.hash = `#${clean}`;
        }
    },

    navigateTab(tabKey) {
        if (!PRIMARY_TABS.has(tabKey)) return;
        const defaultRoute = TAB_DEFAULT_ROUTES[tabKey] || '/overview';
        // Remember last sub-route within each tab except More (always goes to /more hub)
        const targetRoute = tabKey === 'more'
            ? '/more'
            : (tabKey === currentTab ? defaultRoute : (tabLastRoute.get(tabKey) || defaultRoute));
        this.navigate(targetRoute, { source: 'tab', targetTab: tabKey });
    },

    bindSync({ onRouteSync }) {
        if (initialized) return;
        initialized = true;

        const handleSync = (routeInput) => {
            const route = normalizeMobileRoute(routeInput || getCurrentMobileRoute());
            const prevTab = currentTab;
            lastRoute = route;
            currentTab = getTabForRoute(route);
            if (route !== '/more') {
                tabLastRoute.set(currentTab, route);
            }

            // Apply mobile screen enter transition when on mobile viewport
            if (this.isMobileViewport()) {
                const viewEl = document.querySelector('#workspace-container .route-view');
                const meta = window.__plMobilePendingTransition;
                window.__plMobilePendingTransition = null;
                if (viewEl) {
                    if (meta?.isMore || route === '/more') {
                        MobileTransitionEngine.applyScreenEnter(viewEl, { mode: 'more' });
                    } else {
                        const dir = MobileTransitionEngine.getTabDirection(meta?.fromTab || prevTab, currentTab);
                        MobileTransitionEngine.applyScreenEnter(viewEl, { mode: dir === 'none' ? 'fade' : 'slide', direction: dir });
                    }
                }
                restoreScrollPosition(`route:${route}`, 0);
            }

            if (typeof onRouteSync === 'function') {
                onRouteSync(route, currentTab);
            }
        };

        window.addEventListener('pl:route-changed', (e) => {
            handleSync(e?.detail?.route || e?.detail?.path);
        });
        window.addEventListener('popstate', () => {
            setTimeout(() => handleSync(getCurrentMobileRoute()), 0);
        });
        window.addEventListener('hashchange', () => {
            handleSync(getCurrentMobileRoute());
        });

        // Initial sync
        handleSync(getCurrentMobileRoute());
    },

    /**
     * Hide fixed bottom navigation safely only when a soft keyboard is actually open.
     * Uses visualViewport when available so focus transitions or DOM swaps never strand the nav hidden.
     */
    bindKeyboardSafeBottomNav(bottomNavEl) {
        if (!bottomNavEl) return;

        const update = () => {
            if (!this.isMobileViewport()) {
                bottomNavEl.classList.remove('is-keyboard-hidden');
                return;
            }
            const active = document.activeElement;
            const isEditable = active && (
                active.tagName === 'INPUT' ||
                active.tagName === 'TEXTAREA' ||
                active.isContentEditable
            );
            if (window.visualViewport) {
                const keyboardLikelyOpen = (window.innerHeight - window.visualViewport.height) > 140;
                bottomNavEl.classList.toggle('is-keyboard-hidden', Boolean(isEditable && keyboardLikelyOpen));
            } else {
                bottomNavEl.classList.toggle('is-keyboard-hidden', Boolean(isEditable));
            }
        };

        document.addEventListener('focusin', update, { passive: true });
        document.addEventListener('focusout', () => setTimeout(update, 80), { passive: true });
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', update, { passive: true });
        }
        window.addEventListener('pl:route-changed', () => {
            bottomNavEl.classList.remove('is-keyboard-hidden');
        });
    }
};
