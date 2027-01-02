import { supabaseSyncService } from '../services/supabaseSyncService.js';
import { supabaseRepository } from '../services/supabaseRepository.js';
import { authService } from '../../firebase/auth.js';
import { getRepoCache } from '../../firebase/firestore.js';
import { playActivationAnimation } from './activationOverlay.js';
import { getPlanTheme, renderPlanTierIconSvg } from '../utils/planTierTheme.js';
import { escapeHtml, readValidatedPlanOverride, writeValidatedPlanOverride, clearPlanOverride } from '../utils/security.js';
import { getActorRole, recordAuditLog } from '../services/securityGuardService.js';
import { showAlert } from '../alert-handler.js';

/**
 * Management — Usage and Limit
 * Full-width, minimal, flat-slate view for plan details, user usage,
 * workspace usage, monthly usage, and reset date.
 * In Demo Sandbox mode, displays a full interactive reference view.
 * Admin-only plan controls remain strictly hidden from regular users,
 * workers, and co-admins in live workspaces.
 */

const STYLE_ID = 'pl-usage-limit-styles';

function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .pl-ul-wrap {
            display: flex;
            flex-direction: column;
            gap: 18px;
            width: 100%;
            max-width: none;
            padding: 0 0 2.5rem;
            box-sizing: border-box;
        }
        .pl-ul-head {
            display: flex;
            align-items: flex-end;
            justify-content: space-between;
            gap: 12px;
            flex-wrap: wrap;
            padding-bottom: 14px;
            border-bottom: 1px solid var(--border-color, #e4e4e7);
        }
        .pl-ul-title {
            margin: 0;
            font-size: 20px;
            font-weight: 800;
            letter-spacing: -0.02em;
            color: var(--text-primary, #09090b);
        }
        .pl-ul-sub {
            margin: 4px 0 0;
            font-size: 13px;
            color: var(--text-secondary, #64748b);
        }
        .pl-ul-btn {
            height: 34px;
            padding: 0 14px;
            border-radius: 8px;
            border: 1px solid var(--border-color, #cbd5e1);
            background: var(--bg-card, #ffffff);
            color: var(--text-primary, #09090b);
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
            text-decoration: none;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .pl-ul-btn:hover {
            background: #f1f5f9;
            border-color: #94a3b8;
        }
        .pl-ul-btn.active {
            background: #f1f5f9;
            border-color: #cbd5e1;
            color: #09090b;
            font-weight: 700;
        }
        .pl-ul-summary {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 12px;
        }
        @media (max-width: 1100px) {
            .pl-ul-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 640px) {
            .pl-ul-summary { grid-template-columns: 1fr; }
        }
        .pl-ul-stat {
            position: relative;
            overflow: hidden;
            border: 1px solid var(--border-color, #e4e4e7);
            border-radius: 14px;
            background: var(--bg-card, #ffffff);
            padding: 18px 20px;
            display: flex;
            flex-direction: column;
            gap: 6px;
            transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
        }
        .pl-ul-stat::after {
            content: '';
            position: absolute;
            top: 0;
            bottom: 0;
            left: 0;
            width: 44%;
            background: linear-gradient(108deg, transparent 22%, rgba(255, 255, 255, 0.52) 50%, transparent 78%);
            transform: translateX(-160%) skewX(-18deg);
            pointer-events: none;
            opacity: 0;
        }
        .pl-ul-stat:hover {
            border-color: #94a3b8;
            transform: translateY(-1px);
            box-shadow: 0 8px 22px rgba(15, 23, 42, 0.05);
        }
        .pl-ul-stat:hover::after {
            opacity: 1;
            animation: plBladeSweep 1.15s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .pl-ul-stat-label {
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            color: var(--text-secondary, #64748b);
        }
        .pl-ul-stat-value {
            font-size: 22px;
            font-weight: 800;
            letter-spacing: -0.02em;
            color: var(--text-primary, #09090b);
        }
        .pl-ul-stat-meta {
            font-size: 12px;
            color: var(--text-secondary, #64748b);
        }
        .pl-ul-main-grid {
            display: grid;
            grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
            gap: 16px;
            align-items: start;
        }
        @media (max-width: 1024px) {
            .pl-ul-main-grid { grid-template-columns: 1fr; }
        }
        .pl-ul-section-title {
            margin: 0 0 10px;
            font-size: 11.5px;
            font-weight: 700;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            color: var(--text-secondary, #64748b);
        }
        .pl-ul-card {
            border: 1px solid var(--border-color, #e4e4e7);
            border-radius: 12px;
            background: var(--bg-card, #ffffff);
            overflow: hidden;
        }
        .pl-ul-row {
            display: flex;
            flex-direction: column;
            gap: 8px;
            padding: 14px 18px;
            border-bottom: 1px solid var(--border-color, #e4e4e7);
        }
        .pl-ul-row:last-child { border-bottom: none; }
        .pl-ul-row-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
        }
        .pl-ul-row-name {
            font-size: 13px;
            font-weight: 700;
            color: var(--text-primary, #09090b);
        }
        .pl-ul-row-nums {
            font-size: 12px;
            color: var(--text-secondary, #64748b);
            display: flex;
            gap: 16px;
            flex-wrap: wrap;
        }
        .pl-ul-row-nums strong { color: var(--text-primary, #09090b); }
        .pl-ul-track {
            height: 10px;
            border-radius: 6px;
            background: #f1f5f9;
            border: 1px solid #e2e8f0;
            overflow: hidden;
        }
        .pl-ul-fill {
            height: 100%;
            border-radius: 5px;
            background: #52525b;
            transform-origin: left center;
            transition: width 0.72s cubic-bezier(0.16, 1, 0.3, 1);
            animation: plBarGrowX 0.78s cubic-bezier(0.16, 1, 0.3, 1) backwards;
        }
        .pl-ul-fill.warn { background: #3f3f46; }
        .pl-ul-fill.full { background: #18181b; }
        .pl-ul-badge {
            font-size: 10px;
            font-weight: 700;
            letter-spacing: 0.04em;
            text-transform: uppercase;
            padding: 3px 9px;
            border-radius: 999px;
            border: 1px solid var(--border-color, #cbd5e1);
            color: var(--text-secondary, #475569);
            background: var(--bg-card, #ffffff);
            white-space: nowrap;
        }
        .pl-ul-badge.active {
            color: #09090b;
            border-color: #cbd5e1;
            background: #f1f5f9;
        }
        .pl-ul-badge.warn {
            color: #92400e;
            border-color: #fcd34d;
            background: #fffbeb;
        }
        .pl-ul-badge.danger {
            color: #991b1b;
            border-color: #fca5a5;
            background: #fef2f2;
        }
        .pl-ul-plans {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
            gap: 12px;
        }
        .pl-ul-plan {
            border: 1px solid var(--border-color, #e4e4e7);
            border-radius: 12px;
            background: var(--bg-card, #ffffff);
            padding: 16px;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .pl-ul-plan.current {
            background: #f8fafc;
            border-color: #94a3b8;
        }
        .pl-ul-plan-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }
        .pl-ul-plan-name {
            font-size: 14px;
            font-weight: 700;
            color: var(--text-primary, #09090b);
        }
        .pl-ul-plan-price {
            font-size: 13px;
            font-weight: 700;
            color: var(--text-primary, #09090b);
        }
        .pl-ul-plan-desc {
            font-size: 12px;
            color: var(--text-secondary, #64748b);
            line-height: 1.45;
        }
        .pl-ul-notice {
            padding: 12px 16px;
            border: 1px solid var(--border-color, #e4e4e7);
            border-radius: 10px;
            background: var(--surface-50, #f8fafc);
            font-size: 12px;
            color: var(--text-secondary, #475569);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            flex-wrap: wrap;
        }
        [data-theme="dark"] .pl-ul-plan.current,
        body.dark-mode .pl-ul-plan.current {
            background: rgba(255, 255, 255, 0.05);
            border-color: rgba(255, 255, 255, 0.24);
        }
        [data-theme="dark"] .pl-ul-badge.active,
        body.dark-mode .pl-ul-badge.active {
            background: rgba(255, 255, 255, 0.08);
            border-color: rgba(255, 255, 255, 0.2);
            color: #f4f4f5;
        }
        [data-theme="dark"] .pl-ul-track,
        body.dark-mode .pl-ul-track {
            background: rgba(255, 255, 255, 0.12);
        }
        [data-theme="dark"] .pl-ul-fill,
        body.dark-mode .pl-ul-fill {
            background: #94a3b8;
        }
    `;
    document.head.appendChild(style);
}

const FRIENDLY_LABELS = {
    'products.max_count': 'Products',
    'invoices.max_count': 'Invoices',
    'members.max_count': 'Workspace Members',
    'workspaces.max_count': 'Workspaces',
    'storage.max_bytes': 'Cloud Storage',
    'uploads.max_file_bytes': 'Upload File Size',
    'uploads.max_count': 'Monthly Uploads',
    'reports.advanced': 'Advanced Reports',
    'reports.export': 'Data Export',
    'features.barcode': 'Barcode Tools',
    'features.finance_tracker': 'Finance Tracker',
    'features.cloud_backup': 'Cloud Backup',
    'features.bulk_operations': 'Bulk Actions',
    'api.requests_per_minute': 'Request Allowance',
    'backup.retention_days': 'Backup History'
};

function friendlyLabel(key) {
    if (FRIENDLY_LABELS[key]) return FRIENDLY_LABELS[key];
    return String(key || '')
        .split('.')
        .map((part) => part.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '))
        .join(' ');
}

function formatBytes(bytes) {
    const n = Number(bytes || 0);
    if (n <= 0) return '0 B';
    const kb = 1024;
    const mb = kb * 1024;
    const gb = mb * 1024;
    if (n >= gb) return `${(n / gb).toFixed(2)} GB`;
    if (n >= mb) return `${(n / mb).toFixed(1)} MB`;
    if (n >= kb) return `${(n / kb).toFixed(1)} KB`;
    return `${Math.round(n)} B`;
}

function formatMetric(val, unit) {
    if (unit === 'bytes') return formatBytes(val);
    if (unit === 'days') return `${Number(val || 0).toLocaleString()} days`;
    if (unit === 'records' || unit === 'members' || unit === 'workspaces' || unit === 'files' || unit === 'requests') {
        return Number(val || 0).toLocaleString();
    }
    return `${Number(val || 0).toLocaleString()} ${unit || ''}`.trim();
}

function resolveResetDate(overview) {
    const raw = overview?.billingPeriodEnd || overview?.resetAt || overview?.periodEnd || null;
    let d = raw ? new Date(raw) : null;
    if (!d || isNaN(d.getTime())) {
        const now = new Date();
        d = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    }
    const diffMs = Math.max(0, d.getTime() - Date.now());
    const daysLeft = Math.ceil(diffMs / 86400000);
    return {
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
        sub: daysLeft === 0 ? 'Resets today' : `Resets in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`
    };
}

function statusBadge(status) {
    const s = String(status || 'active').toLowerCase();
    if (s === 'available' || s === 'active' || s === 'trialing') {
        return { text: s === 'available' ? 'Active' : s.charAt(0).toUpperCase() + s.slice(1), cls: 'active', bar: '' };
    }
    if (s === 'limit_reached' || s === 'grace_period') {
        return { text: s === 'limit_reached' ? 'Limit Reached' : 'Grace Period', cls: 'warn', bar: 'full' };
    }
    if (s === 'expired' || s === 'canceled') {
        return { text: s.charAt(0).toUpperCase() + s.slice(1), cls: 'danger', bar: 'full' };
    }
    return { text: 'Not Included', cls: '', bar: '' };
}

function isDemoWorkspace(workspaceId) {
    const user = authService?.getCurrentUser();
    const isExplicitDemo =
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelister_explicit_demo') === 'true') ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('pricelister_demo_mode') === 'true') ||
        (typeof window !== 'undefined' && window.location.href.toLowerCase().includes('demo=true'));
    return (
        workspaceId === 'ws_dev_mock' ||
        workspaceId === 'DEMO-SANDBOX-01' ||
        workspaceId === 'demo' ||
        !workspaceId ||
        user?.uid === 'dev-mock-uid' ||
        Boolean(user?.isDemo) ||
        isExplicitDemo
    );
}

const DEMO_PLANS = [
    {
        planCode: 'free',
        displayName: 'Free',
        description: 'Essential tools for getting started with a single workspace.',
        currencyCode: 'USD',
        priceAmount: 0,
        billingInterval: 'month',
        limits: { products: 250, invoices: 300, members: 1, workspaces: 1, storageBytes: 250 * 1024 * 1024, uploads: 100, retention: 7 },
        features: { 'reports.advanced': false, 'reports.export': false, 'features.barcode': true, 'features.finance_tracker': false, 'features.cloud_backup': false, 'features.bulk_operations': false }
    },
    {
        planCode: 'basic',
        displayName: 'Basic',
        description: 'For individual operators managing growing catalogs and daily billing.',
        currencyCode: 'USD',
        priceAmount: 2.99,
        billingInterval: 'month',
        limits: { products: 1000, invoices: 1500, members: 1, workspaces: 1, storageBytes: 1024 * 1024 * 1024, uploads: 500, retention: 30 },
        features: { 'reports.advanced': false, 'reports.export': true, 'features.barcode': true, 'features.finance_tracker': true, 'features.cloud_backup': true, 'features.bulk_operations': false }
    },
    {
        planCode: 'small_business',
        displayName: 'Small Business',
        description: 'Shared workspace tools for small retail stores and teams.',
        currencyCode: 'USD',
        priceAmount: 9.99,
        billingInterval: 'month',
        limits: { products: 5000, invoices: 7000, members: 5, workspaces: 2, storageBytes: 5 * 1024 * 1024 * 1024, uploads: 2500, retention: 90 },
        features: { 'reports.advanced': true, 'reports.export': true, 'features.barcode': true, 'features.finance_tracker': true, 'features.cloud_backup': true, 'features.bulk_operations': true }
    },
    {
        planCode: 'large',
        displayName: 'Large Business',
        description: 'Higher capacity and full controls for established multi-staff stores.',
        currencyCode: 'USD',
        priceAmount: 39.99,
        billingInterval: 'month',
        limits: { products: 25000, invoices: 50000, members: 20, workspaces: 5, storageBytes: 25 * 1024 * 1024 * 1024, uploads: 10000, retention: 180 },
        features: { 'reports.advanced': true, 'reports.export': true, 'features.barcode': true, 'features.finance_tracker': true, 'features.cloud_backup': true, 'features.bulk_operations': true }
    },
    {
        planCode: 'max',
        displayName: 'Max Business',
        description: 'High-volume operational limits for large store networks.',
        currencyCode: 'USD',
        priceAmount: 99.99,
        billingInterval: 'month',
        limits: { products: 100000, invoices: 250000, members: 50, workspaces: 15, storageBytes: 100 * 1024 * 1024 * 1024, uploads: 50000, retention: 365 },
        features: { 'reports.advanced': true, 'reports.export': true, 'features.barcode': true, 'features.finance_tracker': true, 'features.cloud_backup': true, 'features.bulk_operations': true }
    }
];

function buildDemoOverview(workspaceId, selectedPlanCode = 'small_business') {
    const plan = DEMO_PLANS.find((p) => p.planCode === selectedPlanCode) || DEMO_PLANS[2];
    const cachedProducts = getRepoCache(`${workspaceId}:Products`) || [];
    const cachedCustInvs = getRepoCache(`${workspaceId}:Invoices`) || [];
    const cachedBusInvs = getRepoCache(`${workspaceId}:BusinessInvoices`) || [];

    const prodUsed = Math.max(cachedProducts.filter((p) => !p?.isArchive).length, 141);
    const invUsed = Math.max(cachedCustInvs.length + cachedBusInvs.length, 79);
    const memUsed = Math.min(plan.limits.members, 3);
    const storageUsedBytes = 412 * 1024 * 1024;
    const uploadsUsed = 184;

    const makeMetric = (key, used, limit, unit) => ({
        key,
        used,
        remaining: Math.max(0, limit - used),
        status: used >= limit ? 'limit_reached' : 'available',
        value: { enabled: true, unlimited: false, limit, unit }
    });

    const entitlements = [
        makeMetric('products.max_count', prodUsed, plan.limits.products, 'records'),
        makeMetric('invoices.max_count', invUsed, plan.limits.invoices, 'records'),
        makeMetric('members.max_count', memUsed, plan.limits.members, 'members'),
        makeMetric('workspaces.max_count', 1, plan.limits.workspaces, 'workspaces'),
        makeMetric('storage.max_bytes', storageUsedBytes, plan.limits.storageBytes, 'bytes'),
        makeMetric('uploads.max_count', uploadsUsed, plan.limits.uploads, 'files'),
        makeMetric('backup.retention_days', plan.limits.retention, plan.limits.retention, 'days'),
        ...Object.entries(plan.features).map(([key, enabled]) => ({
            key,
            used: 0,
            remaining: null,
            status: enabled ? 'available' : 'disabled',
            value: { enabled, unlimited: false, limit: null, unit: 'boolean' }
        }))
    ];

    const now = new Date();
    const nextReset = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    return {
        planCode: plan.planCode,
        displayName: plan.displayName,
        subscriptionStatus: 'active',
        billingPeriodEnd: nextReset.toISOString(),
        storageUsedBytes,
        entitlements,
        catalogPlans: DEMO_PLANS.map(({ planCode, displayName, description, currencyCode, priceAmount, billingInterval }) => ({
            planCode, displayName, description, currencyCode, priceAmount, billingInterval
        }))
    };
}

function buildDemoUpgradeData(prevCode, nextCode) {
    const prevPlan = DEMO_PLANS.find((p) => p.planCode === prevCode) || DEMO_PLANS[0];
    const nextPlan = DEMO_PLANS.find((p) => p.planCode === nextCode) || DEMO_PLANS[2];
    const mult = (x, y) => {
        if (x > 0 && y > x) return `${(y / x).toFixed(y / x >= 10 ? 0 : 1)}x`;
        if (x > y) return `${(x / y).toFixed(1)}x lower`;
        return 'Same';
    };
    const compare = [
        { label: 'Products', prev: prevPlan.limits.products.toLocaleString(), next: nextPlan.limits.products.toLocaleString(), delta: mult(prevPlan.limits.products, nextPlan.limits.products) },
        { label: 'Invoices', prev: prevPlan.limits.invoices.toLocaleString(), next: nextPlan.limits.invoices.toLocaleString(), delta: mult(prevPlan.limits.invoices, nextPlan.limits.invoices) },
        { label: 'Workspace Members', prev: String(prevPlan.limits.members), next: String(nextPlan.limits.members), delta: nextPlan.limits.members > prevPlan.limits.members ? `+${nextPlan.limits.members - prevPlan.limits.members}` : (nextPlan.limits.members === prevPlan.limits.members ? 'Same' : `${nextPlan.limits.members - prevPlan.limits.members}`) },
        { label: 'Cloud Storage', prev: formatBytes(prevPlan.limits.storageBytes), next: formatBytes(nextPlan.limits.storageBytes), delta: mult(prevPlan.limits.storageBytes, nextPlan.limits.storageBytes) },
        { label: 'Backup History', prev: `${prevPlan.limits.retention} days`, next: `${nextPlan.limits.retention} days`, delta: nextPlan.limits.retention > prevPlan.limits.retention ? `+${nextPlan.limits.retention - prevPlan.limits.retention}d` : 'Same' }
    ];
    const benefits = [];
    Object.entries(nextPlan.features).forEach(([key, enabled]) => {
        if (enabled && !prevPlan.features[key]) {
            benefits.push({ title: `${friendlyLabel(key)} Unlocked`, detail: `Now included with ${nextPlan.displayName}.` });
        }
    });
    if (nextPlan.limits.members > prevPlan.limits.members) {
        benefits.push({ title: `Up to ${nextPlan.limits.members} Team Members`, detail: `Expanded from ${prevPlan.limits.members} active seat${prevPlan.limits.members === 1 ? '' : 's'}.` });
    }
    if (nextPlan.limits.products > prevPlan.limits.products) {
        benefits.push({ title: `${nextPlan.limits.products.toLocaleString()} Products`, detail: `Catalog headroom increased from ${prevPlan.limits.products.toLocaleString()}.` });
    }
    if (benefits.length === 0) {
        benefits.push({ title: `${nextPlan.displayName} Active`, detail: nextPlan.description });
    }
    return { benefits, compare, nextPlan };
}

export async function renderSubscriptionPanel(container, workspaceId) {
    injectStyles();
    const demoMode = isDemoWorkspace(workspaceId);
    const getInitialPlanCode = () => {
        const override = readValidatedPlanOverride();
        if (override) return override;
        try {
            const legacy = String(localStorage.getItem('pl_demo_plan_code') || '').trim().toLowerCase();
            if (legacy && DEMO_PLANS.some((p) => p.planCode === legacy)) return legacy;
        } catch (_) {}
        return 'small_business';
    };
    let activePreviewCode = getInitialPlanCode();
    let lastLiveResult = null;

    container.innerHTML = `
        <div class="pl-ul-wrap">
            <div class="pl-ul-head">
                <div>
                    <h2 class="pl-ul-title">Usage and Limit</h2>
                    <p class="pl-ul-sub">Manage user based usage and plan limit.</p>
                </div>
                <button type="button" id="btn-refresh-usage-panel" class="pl-ul-btn">Refresh</button>
            </div>
            <div id="pl-ul-body" class="pl-ul-notice">Loading usage and plan details...</div>
        </div>
    `;

    const bodyEl = container.querySelector('#pl-ul-body');

    const renderOverview = (overview, { isCached = false, isDemo = false, isPreview = false, isFallback = false, isPlatformAdmin = false } = {}) => {
        const entitlements = Array.isArray(overview.entitlements) ? overview.entitlements : [];
        const plans = Array.isArray(overview.catalogPlans) && overview.catalogPlans.length > 0
            ? overview.catalogPlans
            : DEMO_PLANS.map(({ planCode, displayName, description, currencyCode, priceAmount, billingInterval }) => ({
                planCode, displayName, description, currencyCode, priceAmount, billingInterval
            }));
        const reset = resolveResetDate(overview);
        const planName = overview.displayName || 'Free';
        const planStatus = statusBadge(overview.subscriptionStatus || 'active');
        const activeOverride = readValidatedPlanOverride();
        const currentUser = authService.getCurrentUser();
        // STRICT ADMIN-ONLY: Co-Admins and Workers CANNOT see Available Plans or Access Plan buttons
        const isWorkspaceAdmin = Boolean(isDemo || getActorRole(workspaceId, currentUser) === 'ADMIN' || isPlatformAdmin);

        const findItem = (key) => entitlements.find((e) => e.key === key);
        const prodItem = findItem('products.max_count');
        const invItem = findItem('invoices.max_count');
        const memItem = findItem('members.max_count');
        const storItem = findItem('storage.max_bytes');
        const upItem = findItem('uploads.max_count');

        const prodUsed = Number(prodItem?.used || 0);
        const invUsed = Number(invItem?.used || 0);
        const memUsed = Number(memItem?.used || 0);
        const storageUsed = Number(overview.storageUsedBytes ?? storItem?.used ?? 0);
        const monthlyTotal = Number(upItem?.used || 0) + invUsed;

        const numericItems = entitlements.filter((i) => i?.value?.unit !== 'boolean');
        const featureItems = entitlements.filter((i) => i?.value?.unit === 'boolean');

        const usageRowsHtml = numericItems.map((item) => {
            const v = item.value || {};
            const st = statusBadge(item.status);
            const limitText = v.unlimited ? 'Unlimited' : (v.limit !== null && v.limit !== undefined ? formatMetric(v.limit, v.unit) : 'Not set');
            const usedText = formatMetric(item.used || 0, v.unit);
            const remText = v.unlimited ? 'Unlimited' : (item.remaining !== null && item.remaining !== undefined ? formatMetric(item.remaining, v.unit) : '—');
            const pct = (!v.unlimited && Number(v.limit) > 0) ? Math.min(100, Math.round((Number(item.used || 0) / Number(v.limit)) * 100)) : 0;
            const barCls = pct >= 100 ? 'full' : (pct >= 80 ? 'warn' : st.bar);

            return `
                <div class="pl-ul-row">
                    <div class="pl-ul-row-top">
                        <span class="pl-ul-row-name">${escapeHtml(friendlyLabel(item.key))}</span>
                        <span class="pl-ul-badge ${st.cls}">${escapeHtml(st.text)}</span>
                    </div>
                    <div class="pl-ul-row-nums">
                        <span>Used: <strong>${escapeHtml(usedText)}</strong></span>
                        <span>Limit: <strong>${escapeHtml(limitText)}</strong></span>
                        <span>Remaining: <strong>${escapeHtml(remText)}</strong></span>
                    </div>
                    ${(!v.unlimited && Number(v.limit) > 0) ? `
                        <div class="pl-ul-track">
                            <div class="pl-ul-fill ${barCls}" style="width:${pct}%;"></div>
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');

        const featureRowsHtml = featureItems.map((item) => {
            const included = Boolean(item?.value?.enabled);
            return `
                <div class="pl-ul-row" style="flex-direction:row;align-items:center;justify-content:space-between;">
                    <span class="pl-ul-row-name">${escapeHtml(friendlyLabel(item.key))}</span>
                    <span class="pl-ul-badge ${included ? 'active' : ''}">${included ? 'Included' : 'Not Included'}</span>
                </div>
            `;
        }).join('');

        const planCardsHtml = isWorkspaceAdmin ? plans.map((p) => {
            const isCurrent = p.planCode === overview.planCode && !isPreview;
            const priceText = Number(p.priceAmount) <= 0
                ? 'Free'
                : `${escapeHtml(p.currencyCode || 'USD')} ${Number(p.priceAmount).toFixed(2)} / ${escapeHtml(p.billingInterval || 'month')}`;
            const pTheme = getPlanTheme(p.planCode);
            return `
                <div class="pl-ul-plan ${isCurrent ? 'current' : ''}">
                    <div class="pl-ul-plan-top">
                        <span class="pl-ul-plan-name" style="display:inline-flex;align-items:center;gap:6px;">
                            ${renderPlanTierIconSvg(p.planCode, 15)}
                            <span>${escapeHtml(p.displayName)}</span>
                        </span>
                        ${isCurrent ? '<span class="pl-ul-badge active">Current</span>' : `<span class="pl-ul-badge">${escapeHtml(pTheme.metalLabel)}</span>`}
                    </div>
                    <div class="pl-ul-plan-price">${priceText}</div>
                    ${p.description ? `<div class="pl-ul-plan-desc">${escapeHtml(p.description)}</div>` : ''}
                    <div style="margin-top:10px; display:flex; flex-direction:column; gap:6px;">
                        <button type="button" class="pl-ul-btn ${isCurrent ? 'active' : ''}" data-access-plan="${escapeHtml(p.planCode)}" data-plan-name="${escapeHtml(p.displayName)}" ${isCurrent ? 'disabled' : ''} style="width:100%; height:34px; font-weight:700; ${!isCurrent ? 'background:#111827; color:#ffffff; border-color:#111827;' : ''}">
                            ${isCurrent ? 'Active Plan' : 'Access Plan'}
                        </button>
                    </div>
                </div>
            `;
        }).join('') : '';

        // Strictly visible to Platform Admin only in live workspaces (never unlocked by preview mode)
        const adminSectionHtml = (!isDemo && !isPreview && !activeOverride && isPlatformAdmin) ? `
            <section>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
                    <h3 class="pl-ul-section-title" style="margin:0;">Plan Control</h3>
                    <a href="#/platform-admin" class="pl-ul-btn">Manage All Models</a>
                </div>
                <div class="pl-ul-card" style="padding:14px 18px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
                    <div>
                        <div style="font-size:13px;font-weight:700;color:var(--text-primary,#09090b);">Current Model: ${escapeHtml(planName)}</div>
                        <div style="font-size:12px;color:var(--text-secondary,#64748b);margin-top:2px;">Switch subscription models, edit plan limits, and review active accounts.</div>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        ${plans.map((p) => `<span class="pl-ul-badge ${p.planCode === overview.planCode ? 'active' : ''}">${escapeHtml(p.displayName)}</span>`).join('')}
                    </div>
                </div>
            </section>
        ` : '';

        const noticeHtml = isDemo
            ? `<div class="pl-ul-notice">
                <span>Demo preview mode. Sample usage and plan limits are shown. Switch plans below to preview each reveal animation.</span>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" id="btn-preview-ws-reveal" class="pl-ul-btn" style="height:30px;">Preview Workspace Reveal</button>
                </div>
               </div>`
            : (activeOverride
                ? `<div class="pl-ul-notice">
                    <span>Preview Mode is active for <strong>${escapeHtml(planName)}</strong>. This updates visual themes and animations on this device only. Your live account limits remain unchanged.</span>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                        <button type="button" id="btn-preview-ws-reveal" class="pl-ul-btn" style="height:30px;">Preview Workspace Reveal</button>
                        <button type="button" id="btn-reset-live-plan" class="pl-ul-btn" style="height:30px;">Reset to Live Plan</button>
                    </div>
                   </div>`
                : (isFallback
                    ? `<div class="pl-ul-notice">
                        <span>Showing local preview details while offline. You can switch plans below to test visual themes and reveal animations.</span>
                        <button type="button" id="btn-preview-ws-reveal" class="pl-ul-btn" style="height:30px;">Preview Workspace Reveal</button>
                       </div>`
                    : (isCached ? `<div class="pl-ul-notice"><span>Showing saved usage details while reconnecting.</span></div>` : '')));

        bodyEl.className = '';
        bodyEl.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:20px;">
                ${noticeHtml}

                <section class="pl-ul-summary">
                    <div class="pl-ul-stat">
                        <div class="pl-ul-stat-label">Current Plan</div>
                        <div class="pl-ul-stat-value">${escapeHtml(planName)}</div>
                        <div class="pl-ul-stat-meta"><span class="pl-ul-badge ${planStatus.cls}">${escapeHtml(planStatus.text)}</span></div>
                    </div>
                    <div class="pl-ul-stat">
                        <div class="pl-ul-stat-label">Workspace Usage</div>
                        <div class="pl-ul-stat-value">${prodUsed.toLocaleString()} items</div>
                        <div class="pl-ul-stat-meta">${memUsed.toLocaleString()} member${memUsed === 1 ? '' : 's'} active</div>
                    </div>
                    <div class="pl-ul-stat">
                        <div class="pl-ul-stat-label">Monthly Usage</div>
                        <div class="pl-ul-stat-value">${monthlyTotal.toLocaleString()} records</div>
                        <div class="pl-ul-stat-meta">Storage: ${escapeHtml(formatBytes(storageUsed))}</div>
                    </div>
                    <div class="pl-ul-stat">
                        <div class="pl-ul-stat-label">Reset Date</div>
                        <div class="pl-ul-stat-value">${escapeHtml(reset.label)}</div>
                        <div class="pl-ul-stat-meta">${escapeHtml(reset.sub)}</div>
                    </div>
                </section>

                ${adminSectionHtml}

                <div class="pl-ul-main-grid">
                    <section>
                        <h3 class="pl-ul-section-title">User Usage and Plan Limit</h3>
                        <div class="pl-ul-card">
                            ${usageRowsHtml || '<div class="pl-ul-row"><span class="pl-ul-stat-meta">No usage limits are assigned yet.</span></div>'}
                        </div>
                    </section>

                    <section>
                        <h3 class="pl-ul-section-title">Included Features</h3>
                        <div class="pl-ul-card">
                            ${featureRowsHtml || '<div class="pl-ul-row"><span class="pl-ul-stat-meta">No feature flags assigned.</span></div>'}
                        </div>
                    </section>
                </div>

                ${planCardsHtml ? `
                    <section>
                        <h3 class="pl-ul-section-title">Available Plans</h3>
                        <div class="pl-ul-plans">${planCardsHtml}</div>
                    </section>
                ` : ''}
            </div>
        `;

        const ws = window.__activeWorkspace || {};
        const wsName = ws.name || (isDemo ? 'PriceLister Demo Enterprise' : 'My Workspace');
        const wsLogo = ws.logoUrl || ws.logo || '';

        bodyEl.querySelector('#btn-preview-ws-reveal')?.addEventListener('click', () => {
            const activeCode = readValidatedPlanOverride() || activePreviewCode || overview.planCode || 'small_business';
            const active = DEMO_PLANS.find((p) => p.planCode === activeCode) || DEMO_PLANS[0];
            playActivationAnimation({
                eventType: 'workspace_created',
                toPlanCode: active.planCode,
                toPlanName: active.displayName,
                workspaceName: wsName,
                workspaceLogo: wsLogo
            });
        });

        bodyEl.querySelector('#btn-reset-live-plan')?.addEventListener('click', () => {
            clearPlanOverride();
            try { localStorage.removeItem('pl_demo_plan_code'); } catch (_) {}
            load(true);
        });

        // Strictly visible to Admin only — Co-Admin & Worker never see Available Plans
        bodyEl.querySelectorAll('[data-access-plan]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                if (!isWorkspaceAdmin) {
                    showAlert.error('Forbidden: Only the workspace Admin can switch plans.');
                    return;
                }
                const prevCode = overview.planCode || activePreviewCode || 'free';
                const nextCode = btn.dataset.accessPlan;
                const nextName = btn.dataset.planName || nextCode;
                if (!nextCode || (nextCode === prevCode && !isPreview)) return;

                // Demo sandbox: instant local plan switch for testing
                if (isDemo) {
                    if (!writeValidatedPlanOverride(nextCode)) return;
                    activePreviewCode = nextCode;
                    try { localStorage.setItem('pl_demo_plan_code', nextCode); } catch (_) {}
                    renderOverview(buildDemoOverview(workspaceId, nextCode), {
                        isDemo: true,
                        isPreview: false,
                        isPlatformAdmin: Boolean(lastLiveResult?.isPlatformAdmin)
                    });
                    const { benefits, compare, nextPlan } = buildDemoUpgradeData(prevCode, nextCode);
                    playActivationAnimation({
                        eventType: 'subscription_upgrade',
                        fromPlanCode: prevCode,
                        toPlanCode: nextCode,
                        toPlanName: nextPlan.displayName,
                        workspaceName: wsName,
                        workspaceLogo: wsLogo,
                        benefits,
                        compare
                    });
                    showAlert.success(`Demo plan shifted to ${nextName}.`);
                    return;
                }

                // Live workspace: real server-level plan shift via Supabase RPC (Admin Only)
                const ok = await showAlert.confirm(
                    `Shift this workspace's server plan from "${planName}" to "${nextName}"?`,
                    'Confirm Server Plan Shift',
                    { confirmText: 'Access Plan', cancelText: 'Cancel' }
                );
                if (!ok) return;

                const originalText = btn.textContent;
                btn.disabled = true;
                btn.textContent = 'Shifting plan...';

                try {
                    const targetAdminUid = window.__activeWorkspace?.adminUid || workspaceId;
                    const res = await supabaseRepository.shiftWorkspacePlan(targetAdminUid, nextCode);
                    clearPlanOverride();
                    activePreviewCode = res.plan_code || nextCode;

                    if (window.__activeWorkspace) {
                        window.__activeWorkspace.planCode = activePreviewCode;
                        window.__activeWorkspace.plan_code = activePreviewCode;
                    }

                    recordAuditLog(workspaceId, {
                        action: 'Shifted workspace plan',
                        category: 'Security',
                        target: res.display_name || nextName,
                        details: `Plan changed on server: "${planName}" → "${res.display_name || nextName}"`,
                        currentUser
                    }).catch(() => {});

                    const { benefits, compare, nextPlan } = buildDemoUpgradeData(prevCode, activePreviewCode);
                    await load(true);
                    playActivationAnimation({
                        eventType: 'subscription_upgrade',
                        fromPlanCode: prevCode,
                        toPlanCode: activePreviewCode,
                        toPlanName: res.display_name || nextPlan.displayName || nextName,
                        workspaceName: wsName,
                        workspaceLogo: wsLogo,
                        benefits,
                        compare
                    });
                    showAlert.success(res.message || `Workspace plan shifted to ${res.display_name || nextName}.`);
                } catch (err) {
                    console.error('[PlanShift] Server error:', err);
                    showAlert.error(err?.message || 'Could not shift workspace plan on server.');
                    btn.disabled = false;
                    btn.textContent = originalText || 'Access Plan';
                }
            });
        });
    };

    const load = async (force = false) => {
        const override = readValidatedPlanOverride();
        if (demoMode) {
            activePreviewCode = override || activePreviewCode || 'small_business';
            renderOverview(buildDemoOverview(workspaceId, activePreviewCode), { isDemo: true });
            return;
        }

        if (override) {
            activePreviewCode = override;
            const isPlatformAdmin = lastLiveResult
                ? Boolean(lastLiveResult.isPlatformAdmin)
                : await supabaseRepository.checkIsPlatformAdmin().catch(() => false);
            lastLiveResult = { ...(lastLiveResult || {}), isPlatformAdmin };
            renderOverview(buildDemoOverview(workspaceId, override), { isDemo: false, isPreview: true, isPlatformAdmin });
            return;
        }

        bodyEl.className = 'pl-ul-notice';
        bodyEl.innerHTML = 'Loading usage and plan details...';

        const [{ overview, isCached, isUnavailable }, isPlatformAdmin] = await Promise.all([
            supabaseSyncService.getSubscriptionOverview({
                force,
                workspaceId: workspaceId && workspaceId.includes('-') ? workspaceId : null
            }),
            supabaseRepository.checkIsPlatformAdmin().catch(() => false)
        ]);

        lastLiveResult = { overview, isCached, isUnavailable, isPlatformAdmin };

        if (isUnavailable || !overview) {
            renderOverview(buildDemoOverview(workspaceId, activePreviewCode), {
                isDemo: false,
                isPreview: false,
                isFallback: true,
                isPlatformAdmin
            });
            return;
        }

        activePreviewCode = overview.planCode || activePreviewCode;
        renderOverview(overview, { isCached, isDemo: false, isPreview: false, isPlatformAdmin });
    };

    container.querySelector('#btn-refresh-usage-panel')?.addEventListener('click', () => load(true));
    await load(false);
}
