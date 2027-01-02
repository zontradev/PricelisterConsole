import { firestoreService, getRepoCache } from '../../firebase/firestore.js';
import {
    confirmWorkspaceDeleteTwoStep,
    getSecurityPolicy,
    saveSecurityPolicyLocal,
    getAuditLogs,
    recordAuditLog,
    renderAuditTrailTreeHtml
} from '../services/securityGuardService.js';
import { authService } from '../../firebase/auth.js';
import { showAlert } from '../alert-handler.js';
import { getRoleBadgeHtml } from '../auth-handler.js';
import { getSettingsService } from '../services/settingsService.js';
import { storageService } from '../../supabase/storage.js';
import { getFirestore, doc, getDoc, collection, query, where, getDocs } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
import { firebaseApp } from '../../firebase/firebase-config.js';
import { openExcelImportModal, openExportModal } from './importExportModal.js';
import { openSqliteBackupImportModal } from './sqliteBackupModal.js';
import { downloadHeadersOnlyTemplate, downloadExampleDataTemplate } from '../utils/exportEngine.js';
import { openCurrencyPickerModal } from './currencyModal.js';
import { openBannerPickerModal, CURATED_BANNER_PRESETS } from './bannerModal.js';
import { openImageCropModal } from './imageCropModal.js';
import { COUNTRIES_LIST } from '../../DataModel.js';
import { CURRENCY_LIST, getCurrencyByCode } from '../utils/currencyData.js';
import { getThemeMode, applyThemeMode } from '../utils/themeManager.js';
import { getActivePlanTier, getPlanTheme, getHeroFrameCss, renderPlanTierBadgeHtml, isPremiumBannerTier, MAX_DESIGNER_WALLPAPERS, saveMaxCustomWallpaper } from '../utils/planTierTheme.js';
import { DATE_FORMAT_OPTIONS, getDefaultDateFormatForCountry, getDateOrderFromFormat, formatDateByPattern, isValidDateFormat, normalizeDateOrder } from '../utilities.js';

const db = getFirestore(firebaseApp);

const escapeHtml = (str) => {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

// Exact 1:1 match with Android permittedIndustries (AppSkins.kt)
export const INDUSTRY_OPTIONS = [
    'E-commerce',
    'Retail & Supermarket',
    'Wholesale & Distribution',
    'Electronics & Gadgets',
    'Pharmacy & Healthcare',
    'Fashion & Apparel',
    'Manufacturing',
    'Restaurant & Food',
    'IT & SaaS Services',
    'Hardware & Construction',
    'Automotive & Parts',
    'General Trading'
];

export const renderSettings = async (container, workspaceId = 'ws_dev_mock') => {
    let currentUser = authService.getCurrentUser();
    const isExplicitDemo = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelister_explicit_demo') === 'true') ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('pricelister_demo_mode') === 'true') ||
        (typeof window !== 'undefined' && window.location.href.toLowerCase().includes('demo=true'));

    const isMock = workspaceId === 'ws_dev_mock' ||
        !workspaceId ||
        workspaceId === 'demo' ||
        workspaceId === 'dev-mock-uid' ||
        workspaceId === 'DEMO-SANDBOX-01' ||
        currentUser?.uid === 'dev-mock-uid' ||
        Boolean(currentUser?.isDemo) ||
        isExplicitDemo;

    if (!currentUser) {
        if (isMock) {
            currentUser = {
                uid: 'dev-mock-uid',
                email: 'developer@local.test',
                displayName: 'Demo Admin',
                role: 'CREATOR_ADMIN'
            };
        } else {
            return;
        }
    }

    container.innerHTML = `
        <div class="workspace-settings-skeleton" style="display:flex; flex-direction:column; gap:1.5rem; max-width:1400px; margin:0 auto; width:100%; padding:0.5rem 0;">
            <!-- 1. Header Skeleton -->
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:1rem;">
                <div style="display:flex; flex-direction:column; gap:0.5rem;">
                    <div class="skeleton-shimmer" style="width:140px; height:12px; border-radius:4px;"></div>
                    <div class="skeleton-shimmer" style="width:280px; height:28px; border-radius:8px;"></div>
                    <div class="skeleton-shimmer" style="width:420px; height:14px; border-radius:4px;"></div>
                </div>
                <div style="display:flex; gap:0.65rem;">
                    <div class="skeleton-shimmer" style="width:130px; height:38px; border-radius:8px;"></div>
                    <div class="skeleton-shimmer" style="width:110px; height:38px; border-radius:8px;"></div>
                </div>
            </div>

            <!-- 2. Settings Navigation Tabs Skeleton -->
            <div style="display:flex; gap:0.65rem; border-bottom:1.5px solid #e4e4e7; padding-bottom:0.75rem;">
                <div class="skeleton-shimmer" style="width:120px; height:34px; border-radius:9999px;"></div>
                <div class="skeleton-shimmer" style="width:110px; height:34px; border-radius:9999px;"></div>
                <div class="skeleton-shimmer" style="width:130px; height:34px; border-radius:9999px;"></div>
                <div class="skeleton-shimmer" style="width:100px; height:34px; border-radius:9999px;"></div>
            </div>

            <!-- 3. Workspace Branding Card Skeleton -->
            <div class="card" style="padding:1.5rem; border:1.5px solid #e4e4e7; border-radius:14px; background:#ffffff;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem;">
                    <div class="skeleton-shimmer" style="width:190px; height:20px; border-radius:6px;"></div>
                    <div class="skeleton-shimmer" style="width:90px; height:16px; border-radius:4px;"></div>
                </div>
                
                <!-- Banner & Logo Skeleton -->
                <div style="position:relative; margin-bottom:2rem;">
                    <div class="skeleton-shimmer" style="width:100%; height:130px; border-radius:12px;"></div>
                    <div class="skeleton-shimmer" style="width:84px; height:84px; border-radius:20px; border:3px solid #ffffff; position:absolute; bottom:-25px; left:20px; box-shadow:0 4px 10px rgba(0,0,0,0.06);"></div>
                </div>

                <!-- Form Fields Grid Skeleton -->
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:1.25rem; margin-top:2rem;">
                    <div style="display:flex; flex-direction:column; gap:0.5rem;">
                        <div class="skeleton-shimmer" style="width:130px; height:13px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:100%; height:40px; border-radius:8px;"></div>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:0.5rem;">
                        <div class="skeleton-shimmer" style="width:120px; height:13px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:100%; height:40px; border-radius:8px;"></div>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:0.5rem; grid-column:1 / -1;">
                        <div class="skeleton-shimmer" style="width:150px; height:13px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:100%; height:70px; border-radius:8px;"></div>
                    </div>
                </div>
            </div>

            <!-- 4. Contact & Regional Settings Skeleton -->
            <div class="card" style="padding:1.5rem; border:1.5px solid #e4e4e7; border-radius:14px; background:#ffffff;">
                <div class="skeleton-shimmer" style="width:210px; height:20px; border-radius:6px; margin-bottom:1.25rem;"></div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:1.25rem;">
                    <div style="display:flex; flex-direction:column; gap:0.5rem;">
                        <div class="skeleton-shimmer" style="width:100px; height:13px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:100%; height:40px; border-radius:8px;"></div>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:0.5rem;">
                        <div class="skeleton-shimmer" style="width:110px; height:13px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:100%; height:40px; border-radius:8px;"></div>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:0.5rem;">
                        <div class="skeleton-shimmer" style="width:90px; height:13px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:100%; height:40px; border-radius:8px;"></div>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:0.5rem;">
                        <div class="skeleton-shimmer" style="width:115px; height:13px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:100%; height:40px; border-radius:8px;"></div>
                    </div>
                </div>
            </div>
        </div>
    `;

    try {
        // 1. DETERMINE USER ROLE
        let userRole = 'WORKER';
        let isAdmin = false;
        let isCoAdmin = false;
        let wsData = (typeof window !== 'undefined' && window.__activeWorkspace) ? { ...window.__activeWorkspace } : {};
        let resolvedWsDocId = (typeof window !== 'undefined' && window.__activeWorkspace?.id) || workspaceId;

        if (isMock) {
            userRole = 'CREATOR_ADMIN';
            isAdmin = true;
            try {
                const raw = localStorage.getItem('pricelister_mock_settings');
                if (raw) wsData = JSON.parse(raw) || {};
            } catch (e) { }
        } else {
            try {
                const wsRef = doc(db, 'Workspaces', resolvedWsDocId);
                const wsSnap = await getDoc(wsRef);
                if (wsSnap && wsSnap.exists()) {
                    wsData = { ...wsData, ...wsSnap.data() };
                    resolvedWsDocId = wsSnap.id;
                } else if (workspaceId && workspaceId !== resolvedWsDocId) {
                    const fallbackRef = doc(db, 'Workspaces', workspaceId);
                    const fallbackSnap = await getDoc(fallbackRef);
                    if (fallbackSnap && fallbackSnap.exists()) {
                        wsData = { ...wsData, ...fallbackSnap.data() };
                        resolvedWsDocId = fallbackSnap.id;
                    } else {
                        const qWs = query(collection(db, 'Workspaces'), where('workspaceId', '==', workspaceId));
                        const qSnap = await getDocs(qWs);
                        if (!qSnap.empty) {
                            wsData = { ...wsData, ...qSnap.docs[0].data() };
                            resolvedWsDocId = qSnap.docs[0].id;
                        }
                    }
                }
            } catch (err) {
                console.warn("Could not load workspace doc from Firestore:", err);
                try {
                    const rawOff = localStorage.getItem(`pricelister_offline_settings_${workspaceId}`);
                    if (rawOff) wsData = { ...wsData, ...(JSON.parse(rawOff) || {}) };
                } catch (e) { }
            }

            const isCreator = Boolean(
                wsData.adminId === currentUser?.uid ||
                wsData.adminUid === currentUser?.uid ||
                resolvedWsDocId === currentUser?.uid ||
                (wsData.email && currentUser?.email && currentUser.email.toLowerCase() === wsData.email.toLowerCase()) ||
                (wsData.adminEmail && currentUser?.email && currentUser.email.toLowerCase() === wsData.adminEmail.toLowerCase())
            );

            if (isCreator) {
                userRole = 'CREATOR_ADMIN';
                isAdmin = true;
            } else if (wsData.role === 'CREATOR_ADMIN' || wsData.role === 'ADMIN' || wsData.role === 'CREATOR' || wsData.role === 'OWNER') {
                isAdmin = true;
                userRole = wsData.role;
            } else if (wsData.role === 'CO_ADMIN' || wsData.role === 'COADMIN') {
                isCoAdmin = true;
                userRole = wsData.role;
            } else {
                for (const sub of ['Members', 'members']) {
                    try {
                        const mRef = doc(db, 'Workspaces', resolvedWsDocId, sub, currentUser.uid);
                        const mSnap = await getDoc(mRef);
                        if (mSnap.exists()) {
                            userRole = (mSnap.data().role || 'WORKER').toUpperCase();
                            break;
                        }
                        if (currentUser.email) {
                            const cleanEmail = currentUser.email.toLowerCase();
                            const mEmailRef = doc(db, 'Workspaces', resolvedWsDocId, sub, cleanEmail);
                            const mEmailSnap = await getDoc(mEmailRef);
                            if (mEmailSnap.exists()) {
                                userRole = (mEmailSnap.data().role || 'WORKER').toUpperCase();
                                break;
                            }
                            const qMem = query(collection(db, 'Workspaces', resolvedWsDocId, sub), where('email', '==', currentUser.email));
                            const qSnap = await getDocs(qMem);
                            if (!qSnap.empty) {
                                userRole = (qSnap.docs[0].data().role || 'WORKER').toUpperCase();
                                break;
                            }
                        }
                    } catch (e) { }
                }

                if (userRole === 'CREATOR_ADMIN' || userRole === 'ADMIN' || userRole === 'CREATOR') {
                    isAdmin = true;
                } else if (userRole === 'CO_ADMIN' || userRole === 'CO-ADMIN') {
                    isCoAdmin = true;
                }
            }
        }

        const canAccessSettings = isAdmin || isCoAdmin;

        // Worker Restriction View
        if (!canAccessSettings) {
            container.innerHTML = `
                <div style="max-width: 560px; margin: 3rem auto; background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 20px; padding: 2.5rem; text-align: center; box-shadow: 0 10px 30px -5px rgba(0,0,0,0.06);">
                    <div style="width: 56px; height: 56px; border-radius: 14px; background: #f4f4f5; color: #18181b; display: flex; align-items: center; justify-content: center; margin: 0 auto 1.25rem;">
                        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                    </div>
                    <h3 style="font-size: 1.3rem; font-weight: 800; color: var(--text-primary); margin-bottom: 0.5rem;">Access Restricted</h3>
                    <p style="color: var(--text-secondary); font-size: 0.92rem; line-height: 1.55; margin-bottom: 1.5rem;">
                        Advanced Workspace Settings, Currency Configurations, and Inventory Automation can only be configured by <strong>Admins</strong> and <strong>Co-Admins</strong>.
                    </p>
                    <div style="display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap;">
                        <button class="btn btn-secondary" onclick="window.location.hash='#/workspace'" style="border-radius: 8px;">Workspace Hub</button>
                        <button class="btn btn-primary" onclick="window.location.hash='#/invoices/customer'" style="border-radius: 8px;">Create Invoices</button>
                        <button id="btn-worker-leave-ws" class="btn btn-outline" style="color:#18181B; border-color:rgba(225,29,72,0.3); border-radius: 8px;">Leave Workspace</button>
                    </div>
                </div>
            `;

            container.querySelector('#btn-worker-leave-ws')?.addEventListener('click', async () => {
                if (await showAlert.confirm("Are you sure you want to leave this workspace? You will lose access to its products and invoices.")) {
                    try {
                        await firestoreService.leaveWorkspace(workspaceId, currentUser);
                        showAlert.success("You have left the workspace.");
                        window.location.replace('/index.html?view=connection');
                    } catch (e) {
                        showAlert.error("Failed to leave workspace: " + (e.message || 'Unknown error'));
                    }
                }
            });
            return;
        }

        // 2. LOAD SERVER SETTINGS
        const settingsService = getSettingsService(workspaceId);
        let currentSettings = await settingsService.getWorkspaceSettings();

        const wsDisplayName = currentSettings.name || wsData.name || 'PriceLister Workspace';
        const wsTradeName = currentSettings.tradeName || currentSettings.shopName || wsDisplayName;
        const wsIndustry = currentSettings.industry || wsData.industry || 'General Trading';
        const wsTagline = currentSettings.tagline || currentSettings.description || wsData.description || 'Build • Manage • Sell • Scale Together';
        const wsWebsite = currentSettings.website || wsData.website || '';
        const wsTaxId = currentSettings.taxId || wsData.taxId || '';
        const wsIdText = wsData.workspaceId || wsData.id || workspaceId;
        const wsEmail = currentSettings.email || wsData.email || currentUser.email || '';
        const wsPhone = currentSettings.phone || wsData.phone || '';
        const wsSupportPhone = currentSettings.supportPhone || wsData.supportPhone || '';
        const wsAddress = currentSettings.address || wsData.address || '';
        const wsShopName = currentSettings.shopName || wsTradeName;
        const wsEndMsg = currentSettings.endMessage || 'Thank you for choosing us!';
        const wsCurrency = (currentSettings.currencySymbol || '$').trim().substring(0, 3) || '$';
        const wsCountry = currentSettings.country || currentSettings.countryName || wsData.country || 'United Kingdom';
        const wsCountryCode = currentSettings.countryCode || wsData.countryCode || 'GB';
        const wsRegion = currentSettings.region || wsData.region || 'England';
        const wsSaleGeo = (currentSettings.saleGeography || wsData.saleGeography || 'SINGLE_COUNTRY') === 'MULTI_COUNTRY' ? 'MULTI_COUNTRY' : 'SINGLE_COUNTRY';
        const wsCurrencyCode = (currentSettings.currencyCode || wsData.currencyCode || 'EUR').toUpperCase();
        const wsCurrencyName = currentSettings.currencyName || wsData.currencyName || 'Euro';
        const matchedCountry = COUNTRIES_LIST.find(c => c.name.toLowerCase() === wsCountry.toLowerCase() || c.code === wsCountryCode) || { flag: '', name: wsCountry };
        const isVendingActive = Boolean(currentSettings.enableVending);
        const suggestedCountryDateFormat = matchedCountry?.dateOrder || getDefaultDateFormatForCountry(wsCountryCode || wsCountry);
        const activeDateFormat = isValidDateFormat(currentSettings.dateFormat)
            ? normalizeDateOrder(currentSettings.dateFormat)
            : suggestedCountryDateFormat;
        const activeDateOrder = getDateOrderFromFormat(activeDateFormat);
        const previewSampleToday = new Date();
        const previewSampleExp = new Date(Date.now() + 180 * 86400000);
        const previewSampleMfg = new Date(Date.now() - 90 * 86400000);
        const printCustName = Boolean(currentSettings.customerName);
        const printCustPhone = Boolean(currentSettings.customerNumber);

        const logoUrl = currentSettings.logoUrl || wsData.logoUrl || wsData.logo || '';
        const bannerUrl = currentSettings.bannerUrl || wsData.bannerUrl || wsData.banner || '';

        const parseDateSafe = (val) => {
            if (!val) return null;
            if (typeof val?.toDate === 'function') {
                try { return val.toDate(); } catch (e) { }
            }
            if (val?.seconds) return new Date(val.seconds * 1000);
            try {
                const d = new Date(val);
                return isNaN(d.getTime()) ? null : d;
            } catch (e) {
                return null;
            }
        };

        const createdDateObj = parseDateSafe(wsData.createdAt);
        const wsCreatedDate = currentSettings.createdDate || (createdDateObj ? createdDateObj.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recent');
        const wsCreatedTimestamp = currentSettings.createdTimestamp || (createdDateObj ? createdDateObj.toISOString() : '');
        const wsCreatorEmail = currentSettings.creatorEmail || wsData.creatorEmail || wsData.adminEmail || currentUser.email || '';

        const updatedDateObj = parseDateSafe(wsData.updatedAt);
        const wsUpdatedDate = currentSettings.updatedDate || (updatedDateObj ? updatedDateObj.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recent');
        const wsUpdateTimestamp = currentSettings.updateTimestamp || (updatedDateObj ? updatedDateObj.toISOString() : '');
        const wsUpdatorEmail = currentSettings.updatorEmail || wsData.updatorEmail || wsCreatorEmail;
        const currentColorMode = localStorage.getItem('pricelister_color_mode') || 'light';
        const activePlanTier = getActivePlanTier(wsData);
        const isPremiumTier = isPremiumBannerTier(activePlanTier);
        const planTheme = getPlanTheme(activePlanTier);
        const heroFrameCss = getHeroFrameCss(activePlanTier);
        const initialSecPolicy = getSecurityPolicy(workspaceId);
        const typeVerifyEnabledVal = currentSettings.typeVerifyEnabled !== undefined ? Boolean(currentSettings.typeVerifyEnabled) : initialSecPolicy.typeVerifyEnabled;
        const typeVerifyScopeVal = currentSettings.typeVerifyScope === 'workers_and_coadmins'
            ? 'workers_and_coadmins'
            : (initialSecPolicy.typeVerifyScope || 'workers_only');
        const difficultTypoVal = currentSettings.difficultTypo !== undefined ? Boolean(currentSettings.difficultTypo) : Boolean(initialSecPolicy.difficultTypo);
        saveSecurityPolicyLocal(workspaceId, { typeVerifyEnabled: typeVerifyEnabledVal, typeVerifyScope: typeVerifyScopeVal, difficultTypo: difficultTypoVal });

        // Render Advanced Settings Interface
        container.innerHTML = `
            <style id="settings-pro-styles">
                .advanced-settings-wrapper {
                    width: 100%;
                    max-width: none;
                    margin: 0;
                    padding: 0 0 3rem;
                    box-sizing: border-box;
                }
                .advanced-settings-wrapper .st-layout-grid {
                    display: grid;
                    grid-template-columns: minmax(0, 1fr) 264px;
                    gap: 18px;
                    align-items: start;
                }
                @media (max-width: 980px) {
                    .advanced-settings-wrapper .st-layout-grid {
                        grid-template-columns: 1fr;
                        gap: 12px;
                    }
                    .advanced-settings-wrapper .st-options-rail {
                        order: -1;
                        position: static !important;
                        padding: 10px 12px !important;
                        border-radius: 12px !important;
                    }
                    .advanced-settings-wrapper .st-rail-nav {
                        flex-direction: row !important;
                        overflow-x: auto;
                        -webkit-overflow-scrolling: touch;
                        gap: 6px !important;
                        padding-bottom: 4px;
                        scrollbar-width: none;
                    }
                    .advanced-settings-wrapper .st-rail-nav::-webkit-scrollbar {
                        display: none;
                    }
                    .advanced-settings-wrapper .settings-top-btn {
                        width: auto !important;
                        white-space: nowrap;
                        flex-shrink: 0;
                        min-height: 38px !important;
                        padding: 0 14px !important;
                        font-size: 12px !important;
                        border: 1px solid var(--border-color, #e4e4e7) !important;
                    }
                    .advanced-settings-wrapper .st-rail-foot {
                        flex-direction: row !important;
                        align-items: center;
                        justify-content: flex-end;
                        padding-top: 8px !important;
                    }
                    .advanced-settings-wrapper #btn-top-save-settings {
                        min-height: 40px !important;
                    }
                }
                @media (max-width: 640px) {
                    .advanced-settings-wrapper {
                        padding: 0 0 5.5rem !important;
                        overflow-x: clip;
                    }
                    .advanced-settings-wrapper .st-page-head {
                        margin-bottom: 10px !important;
                        padding-bottom: 10px !important;
                    }
                    .advanced-settings-wrapper .st-page-title {
                        font-size: 18px !important;
                    }
                    .advanced-settings-wrapper .settings-tab-pane > div > div,
                    .advanced-settings-wrapper .settings-tab-pane > div[style*="padding"] {
                        padding: 1rem !important;
                        border-radius: 14px !important;
                    }
                    .advanced-settings-wrapper .st-audit-filters {
                        flex-direction: column !important;
                        align-items: stretch !important;
                    }
                    .advanced-settings-wrapper .st-audit-filters input {
                        width: 100% !important;
                    }
                    .advanced-settings-wrapper #btn-delete-workspace,
                    .advanced-settings-wrapper #btn-leave-workspace {
                        width: 100%;
                        justify-content: center;
                        min-height: 44px;
                    }
                }
                .advanced-settings-wrapper .st-content-col {
                    min-width: 0;
                    display: flex;
                    flex-direction: column;
                    gap: 14px;
                }
                .advanced-settings-wrapper .st-page-head {
                    display: flex;
                    align-items: flex-end;
                    justify-content: space-between;
                    gap: 12px;
                    flex-wrap: wrap;
                    padding-bottom: 12px;
                    margin-bottom: 16px;
                    border-bottom: 1px solid var(--border-color, #e4e4e7);
                }
                .advanced-settings-wrapper .st-page-title {
                    margin: 0;
                    font-size: 20px;
                    font-weight: 800;
                    letter-spacing: -0.02em;
                    color: var(--text-primary, #09090b);
                }
                .advanced-settings-wrapper .st-page-sub {
                    margin: 4px 0 0;
                    font-size: 13px;
                    color: var(--text-secondary, #64748b);
                }
                .advanced-settings-wrapper .st-role-pill {
                    font-size: 10px;
                    font-weight: 700;
                    letter-spacing: 0.04em;
                    text-transform: uppercase;
                    padding: 3px 9px;
                    border-radius: 999px;
                    border: 1px solid var(--border-color, #d4d4d8);
                    color: var(--text-secondary, #64748b);
                    background: var(--bg-card, #ffffff);
                }
                .advanced-settings-wrapper .st-options-rail {
                    position: sticky;
                    top: 12px;
                    z-index: 40;
                    background: var(--bg-card, #ffffff);
                    border: 1px solid var(--border-color, #e4e4e7);
                    border-radius: 14px;
                    padding: 14px;
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                }
                .advanced-settings-wrapper .st-rail-head {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    padding-bottom: 10px;
                    border-bottom: 1px solid var(--border-color, #e4e4e7);
                }
                .advanced-settings-wrapper .st-rail-title {
                    font-size: 11px;
                    font-weight: 800;
                    letter-spacing: 0.06em;
                    text-transform: uppercase;
                    color: var(--text-secondary, #64748b);
                }
                .advanced-settings-wrapper .st-rail-nav {
                    display: flex;
                    flex-direction: column;
                    gap: 5px;
                }
                .advanced-settings-wrapper .settings-top-btn {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    width: 100%;
                    height: 36px;
                    padding: 0 12px;
                    border-radius: 999px;
                    border: 1px solid transparent;
                    background: transparent;
                    color: var(--text-secondary, #64748b);
                    font-size: 12.5px;
                    font-weight: 600;
                    text-align: left;
                    cursor: pointer;
                    transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
                }
                .advanced-settings-wrapper .settings-top-btn:hover {
                    color: var(--text-primary, #09090b);
                    background: var(--surface-50, rgba(128,128,128,0.06));
                    border-color: var(--border-color, #e4e4e7);
                }
                .advanced-settings-wrapper .settings-top-btn.active {
                    background: #F1F5F9 !important;
                    color: #09090B !important;
                    border: 1px solid #CBD5E1 !important;
                    box-shadow: none !important;
                    font-weight: 700;
                }
                [data-theme="dark"] .advanced-settings-wrapper .settings-top-btn.active,
                body.dark-mode .advanced-settings-wrapper .settings-top-btn.active {
                    background: rgba(255, 255, 255, 0.08) !important;
                    color: #F4F4F5 !important;
                    border-color: rgba(255, 255, 255, 0.18) !important;
                    box-shadow: none !important;
                }
                .advanced-settings-wrapper .st-rail-foot {
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                    padding-top: 10px;
                    border-top: 1px solid var(--border-color, #e4e4e7);
                }
                .advanced-settings-wrapper .settings-tab-pane .card {
                    border-radius: 12px !important;
                    border: 1px solid var(--border-color, #e4e4e7) !important;
                    box-shadow: none !important;
                    background: var(--bg-card, #ffffff) !important;
                }
            </style>
            <div class="advanced-settings-wrapper">

                <!-- CLEAN PAGE HEADER -->
                <div class="st-page-head">
                    <div>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <h2 class="st-page-title">Workspace Settings</h2>
                            <span class="st-role-pill">${isAdmin ? 'Admin' : 'Co-Admin'}</span>
                        </div>
                        <p class="st-page-sub">Manage your workspace identity, region, invoicing, and team preferences.</p>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-outline" onclick="window.location.hash='#/workspace'" style="height:34px; padding:0 12px; border-radius:8px; font-size:12px; font-weight:600; display:inline-flex; align-items:center; gap:6px; border:1px solid var(--border-color); background:var(--bg-card); color:var(--text-primary); cursor:pointer;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                            <span>Workspace</span>
                        </button>
                    </div>
                </div>

                <!-- FULL-WIDTH 2-COLUMN LAYOUT: CONTENT LEFT, OPTIONS RIGHT -->
                <div class="st-layout-grid">
                    <div class="st-content-col">

                <!-- LIVE BRAND PREVIEW HERO -->
                <div id="settings-live-brand-hero" style="
                    position: relative;
                    border-radius: 14px;
                    overflow: hidden;
                    background: ${bannerUrl ? `url('${escapeHtml(bannerUrl)}') center/cover no-repeat, #18181b` : 'linear-gradient(135deg, #09090b 0%, #18181b 55%, #27272a 100%)'};
                    color: #ffffff;
                    ${heroFrameCss}
                    margin: 0;
                ">
                    <div style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(9,9,11,0.34) 0%, rgba(9,9,11,0.86) 100%);"></div>

                    <div style="position: relative; z-index: 2; padding: 1.45rem 1.5rem 1.2rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem;">
                        <div style="display: flex; gap: 1rem; align-items: center;">
                            <div id="hero-live-logo-wrap" style="width: 64px; height: 64px; border-radius: 14px; background: rgba(255,255,255,0.14); backdrop-filter: blur(10px); border: 1.5px solid ${planTheme.avatarBorder}; display: flex; align-items: center; justify-content: center; overflow: hidden; flex-shrink: 0;">
                                <img id="hero-live-logo-img" src="${escapeHtml(logoUrl)}" alt="Logo" style="width: 100%; height: 100%; object-fit: contain; padding: 4px; ${logoUrl ? '' : 'display:none;'}">
                                <span id="hero-live-logo-fallback" style="font-size: 1.65rem; font-weight: 800; color: #ffffff; ${logoUrl ? 'display:none;' : 'display:flex;'}">
                                    ${escapeHtml((wsDisplayName.charAt(0) || 'W').toUpperCase())}
                                </span>
                            </div>

                            <div>
                                <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                                    <h1 id="hero-live-title" style="margin: 0; font-size: 1.35rem; font-weight: 800; color: #ffffff; letter-spacing: -0.02em;">
                                        ${escapeHtml(wsDisplayName)}
                                    </h1>
                                    ${renderPlanTierBadgeHtml(activePlanTier)}
                                    <span id="hero-live-industry-pill" style="font-size: 0.66rem; font-weight: 700; padding: 0.16rem 0.52rem; border-radius: 999px; background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.26); text-transform: uppercase;">
                                        ${escapeHtml(wsIndustry)}
                                    </span>
                                </div>
                                <p id="hero-live-tagline" style="margin: 0.22rem 0 0 0; font-size: 0.84rem; color: #d4d4d8; max-width: 620px; line-height: 1.4;">
                                    ${escapeHtml(wsTagline)}
                                </p>
                            </div>
                        </div>

                        <div style="display: flex; gap: 0.5rem; align-items: center;">
                            <button type="button" id="btn-hero-change-banner" class="btn" style="background: rgba(255,255,255,0.94); color: #09090b; font-weight: 700; font-size: 0.78rem; padding: 0.45rem 0.85rem; border-radius: 8px; border: none; display: inline-flex; align-items: center; gap: 0.4rem; cursor: pointer;">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                <span>Change Banner</span>
                            </button>
                        </div>
                    </div>

                    <div style="position: relative; z-index: 2; background: rgba(9,9,11,0.56); backdrop-filter: blur(12px); border-top: 1px solid rgba(255,255,255,0.12); padding: 0.6rem 1.5rem; display: flex; gap: 1.2rem; align-items: center; flex-wrap: wrap; font-size: 0.76rem; color: #e4e4e7;">
                        <div style="display: flex; align-items: center; gap: 0.35rem;">
                            <span style="opacity: 0.7; text-transform: uppercase; font-size: 0.68rem;">ID</span>
                            <code style="font-family: ui-monospace, monospace; font-weight: 700; color: #ffffff; background: rgba(255,255,255,0.12); padding: 0.1rem 0.45rem; border-radius: 5px;">${escapeHtml(wsIdText)}</code>
                        </div>
                        <div style="display: flex; align-items: center; gap: 0.35rem;">
                            <span style="opacity: 0.7; text-transform: uppercase; font-size: 0.68rem;">Country</span>
                            <strong id="hero-live-country" style="color: #ffffff; display: flex; align-items: center; gap: 0.25rem;">
                                <span>${escapeHtml(matchedCountry.flag || '')}</span>
                                <span>${escapeHtml(wsCountry)}</span>
                            </strong>
                        </div>
                        <div style="display: flex; align-items: center; gap: 0.35rem;">
                            <span style="opacity: 0.7; text-transform: uppercase; font-size: 0.68rem;">Region</span>
                            <strong id="hero-live-region" style="color: #d4d4d8;">${escapeHtml(wsRegion || 'Global')}</strong>
                        </div>
                        <div style="display: flex; align-items: center; gap: 0.35rem;">
                            <span style="opacity: 0.7; text-transform: uppercase; font-size: 0.68rem;">Scope</span>
                            <strong id="hero-live-geography" style="color: #ffffff;">${wsSaleGeo === 'MULTI_COUNTRY' ? 'Multi Country' : 'Single Country'}</strong>
                        </div>
                        <div style="display: flex; align-items: center; gap: 0.35rem;">
                            <span style="opacity: 0.7; text-transform: uppercase; font-size: 0.68rem;">Currency</span>
                            <strong id="hero-live-currency" style="color: #ffffff; font-family: ui-monospace, monospace;">${escapeHtml(wsCurrencyCode)} (${escapeHtml(wsCurrency)})</strong>
                        </div>
                        <div style="margin-left: auto; opacity: 0.78;">
                            <span>Since ${escapeHtml(wsCreatedDate)}</span>
                        </div>
                    </div>
                </div>

                <!-- ======================================================== -->
                <!-- TAB 1: GENERAL, BRAND & MEDIA -->
                <!-- ======================================================== -->
                <div class="settings-tab-pane active" id="tab-general">
                    <div style="display: flex; flex-direction: column; gap: 1.5rem;">

                        <!-- SECTION 1: VISUAL MEDIA (LOGO 1:1 & BANNER 16:9) -->
                        <div class="card" style="background: var(--bg-card); border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02);">
                            <div style="display: flex; align-items: center; gap: 0.65rem; margin-bottom: 1.25rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.75rem;">
                                <div style="width: 34px; height: 34px; border-radius: 9px; background: var(--surface-100); color: var(--text-primary); display: flex; align-items: center; justify-content: center;">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                </div>
                                <div>
                                    <h3 style="margin: 0; font-size: 1.1rem; font-weight: 800; color: var(--text-primary);">Brand Visual Media (Logo and Banner)</h3>
                                    <p style="margin: 0; font-size: 0.8rem; color: var(--text-secondary);">Upload square logo and high-res wide banner to personalize receipts, storefront, and dashboard.</p>
                                </div>
                            </div>

                            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1.5rem;">
                                
                                <!-- 1. WORKSPACE LOGO (1:1 RECOMMENDED) -->
                                <div style="background: var(--surface-50); border: 1.5px solid var(--border-color); border-radius: 16px; padding: 1.25rem; display: flex; flex-direction: column; justify-content: space-between;">
                                    <div>
                                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
                                            <label style="font-weight: 800; font-size: 0.88rem; color: var(--text-primary); margin: 0; display: flex; align-items: center; gap: 0.4rem;">
                                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect></svg>
                                                Workspace Logo
                                            </label>
                                            <span style="font-size: 0.72rem; font-weight: 700; padding: 0.15rem 0.55rem; border-radius: 999px; background: var(--surface-100); color: var(--text-primary); border: 1px solid var(--border-color);">
                                                1:1 Recommended
                                            </span>
                                        </div>

                                        <div style="display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; margin-bottom: 0.85rem;">
                                            <!-- Logo Dropzone / Box (Square 1:1) -->
                                            <div id="ws-logo-dropzone" style="width: 84px; height: 84px; border-radius: 18px; background: #ffffff; border: 2px dashed var(--border-color); display: flex; align-items: center; justify-content: center; position: relative; overflow: hidden; cursor: pointer; flex-shrink: 0; box-shadow: 0 2px 8px rgba(0,0,0,0.04); transition: all 0.2s ease;" title="Click or Drag & Drop to change logo">
                                                <img id="ws-logo-preview-img" src="${escapeHtml(logoUrl)}" alt="Logo" style="width: 100%; height: 100%; object-fit: contain; padding: 4px; ${logoUrl ? '' : 'display: none;'}">
                                                <div id="ws-logo-placeholder" style="display: ${logoUrl ? 'none' : 'flex'}; flex-direction: column; align-items: center; justify-content: center; width: 100%; height: 100%; background: linear-gradient(180deg, #27272a 0%, #18181b 100%); color: #ffffff; font-size: 1.85rem; font-weight: 800;">
                                                    ${escapeHtml((wsDisplayName.charAt(0) || 'W').toUpperCase())}
                                                </div>
                                                <div id="ws-logo-overlay-hint" style="position: absolute; inset: 0; background: rgba(0,0,0,0.6); color: #ffffff; display: none; align-items: center; justify-content: center; font-size: 0.7rem; font-weight: 700; text-align: center;">
                                                    Upload
                                                </div>
                                            </div>

                                            <div style="flex: 1; min-width: 180px; display: flex; flex-direction: column; gap: 0.45rem;">
                                                <input type="file" id="set-logo-file" accept="image/png, image/jpeg, image/webp, image/svg+xml" style="display: none;">
                                                <div style="display: flex; gap: 0.45rem; align-items: center; flex-wrap: wrap;">
                                                    <button type="button" id="btn-upload-ws-logo" class="btn btn-sm btn-secondary" style="font-size: 0.8rem; font-weight: 600; padding: 0.45rem 0.85rem; display: flex; align-items: center; gap: 0.35rem;">
                                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                                                        <span>Upload File</span>
                                                    </button>
                                                    <button type="button" id="btn-clear-ws-logo" class="btn btn-sm btn-outline" style="font-size: 0.8rem; font-weight: 600; padding: 0.45rem 0.75rem; color: var(--danger); border-color: rgba(239,68,68,0.3); display: ${logoUrl ? 'inline-flex' : 'none'}; align-items: center; gap: 0.3rem;">
                                                        <span>Clear</span>
                                                    </button>
                                                </div>
                                                <small style="color: var(--text-muted); font-size: 0.74rem;">Square 256×256 to 1024×1024 px. Transparent PNG or SVG looks best.</small>
                                            </div>
                                        </div>
                                    </div>

                                    <div>
                                        <label style="font-weight: 600; font-size: 0.76rem; color: var(--text-muted); margin-bottom: 0.25rem; display: block;">Or direct Logo URL:</label>
                                        <input type="url" id="set-logo-url" class="form-control" value="${escapeHtml(logoUrl)}" placeholder="https://example.com/logo.png" style="border-radius: 8px; font-size: 0.82rem; padding: 0.45rem 0.65rem; background: #ffffff;">
                                    </div>
                                </div>

                                <!-- 2. WORKSPACE BANNER (16:9 / 1920x1080 RECOMMENDED) -->
                                <div style="background: var(--surface-50); border: 1.5px solid var(--border-color); border-radius: 16px; padding: 1.25rem; display: flex; flex-direction: column; justify-content: space-between;">
                                    <div>
                                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
                                            <label style="font-weight: 800; font-size: 0.88rem; color: var(--text-primary); margin: 0; display: flex; align-items: center; gap: 0.4rem;">
                                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line></svg>
                                                Cover Banner
                                            </label>
                                            <span style="font-size: 0.72rem; font-weight: 700; padding: 0.15rem 0.55rem; border-radius: 999px; background: #FAFAFA; color: #18181B; border: 1px solid #E4E4E7;">
                                                1920×1080 (16:9) Recommended
                                            </span>
                                        </div>

                                        <!-- Banner Dropzone Preview (16:9 Aspect Ratio) -->
                                        <div id="ws-banner-dropzone" style="
                                            position: relative;
                                            width: 100%;
                                            aspect-ratio: 16/7;
                                            border-radius: 12px;
                                            border: 2px dashed var(--border-color);
                                            background: ${bannerUrl ? `url('${escapeHtml(bannerUrl)}') center/cover no-repeat, #18181b` : 'linear-gradient(135deg, #18181b 0%, #27272a 100%)'};
                                            overflow: hidden;
                                            cursor: pointer;
                                            display: flex;
                                            align-items: center;
                                            justify-content: center;
                                            margin-bottom: 0.75rem;
                                            transition: all 0.2s ease;
                                        " title="Click or Drag & Drop to change banner">
                                            <div style="position: absolute; inset: 0; background: rgba(0,0,0,0.35);"></div>
                                            <div id="ws-banner-placeholder-text" style="position: relative; z-index: 2; text-align: center; color: #ffffff; padding: 0.5rem;">
                                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin: 0 auto 4px; display: block; opacity: 0.85;"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                                <span style="font-size: 0.75rem; font-weight: 700;">${bannerUrl ? 'Click to Change Banner' : 'Drag & Drop or Choose Image'}</span>
                                            </div>
                                        </div>

                                        <!-- Controls: Internet Presets Picker vs Upload -->
                                        <div style="display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; margin-bottom: 0.65rem;">
                                            <button type="button" id="btn-pick-internet-banner" class="btn btn-sm" style="font-size: 0.8rem; font-weight: 700; padding: 0.45rem 0.95rem; display: flex; align-items: center; gap: 0.4rem; background: #ffffff; color: #09090b; border: 1.5px solid #cbd5e1; border-radius: 8px; cursor: pointer;">
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                                                <span>Choose from Internet Presets</span>
                                            </button>

                                            ${isPremiumTier ? `
                                                <button type="button" id="btn-pick-premium-banner" class="btn btn-sm" style="font-size: 0.8rem; font-weight: 700; padding: 0.45rem 0.95rem; display: flex; align-items: center; gap: 0.4rem; background: linear-gradient(180deg, #fffdf5 0%, #fef3c7 100%); color: #78350f; border: 1.5px solid rgba(217, 155, 38, 0.55); border-radius: 8px; cursor: pointer;">
                                                    <span>Premium Banners</span>
                                                </button>
                                            ` : ''}

                                            <input type="file" id="set-banner-file" accept="image/png, image/jpeg, image/webp" style="display: none;">
                                            <button type="button" id="btn-upload-ws-banner" class="btn btn-sm btn-secondary" style="font-size: 0.8rem; font-weight: 600; padding: 0.45rem 0.85rem; display: flex; align-items: center; gap: 0.35rem;">
                                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                                                <span>Upload</span>
                                            </button>

                                            <button type="button" id="btn-clear-ws-banner" class="btn btn-sm btn-outline" style="font-size: 0.8rem; font-weight: 600; padding: 0.45rem 0.75rem; color: var(--danger); border-color: rgba(239,68,68,0.3); display: ${bannerUrl ? 'inline-flex' : 'none'}; align-items: center; gap: 0.3rem;">
                                                <span>Clear</span>
                                            </button>
                                        </div>
                                    </div>

                                    <div>
                                        <label style="font-weight: 600; font-size: 0.76rem; color: var(--text-muted); margin-bottom: 0.25rem; display: block;">Or direct Banner Image URL:</label>
                                        <input type="url" id="set-banner-url" class="form-control" value="${escapeHtml(bannerUrl)}" placeholder="https://images.unsplash.com/..." style="border-radius: 8px; font-size: 0.82rem; padding: 0.45rem 0.65rem; background: #ffffff;">
                                    </div>
                                </div>

                            </div>
                        </div>

                        <!-- SECTION 2: BUSINESS CREDENTIALS & REGISTRATION -->
                        <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02);">
                            <div style="display: flex; align-items: center; gap: 0.65rem; margin-bottom: 1.25rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.75rem;">
                                <div style="width: 34px; height: 34px; border-radius: 9px; background: rgba(59, 130, 246, 0.08); color: #18181B; display: flex; align-items: center; justify-content: center;">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                </div>
                                <h3 style="margin: 0; font-size: 1.1rem; font-weight: 800; color: var(--text-primary);">Business Identity and Classification</h3>
                            </div>

                            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1.25rem;">
                                
                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Workspace Display Name <span style="color:#18181B;">*</span></label>
                                    <input type="text" id="set-name" class="form-control" value="${escapeHtml(wsDisplayName)}" required style="border-radius: 8px; font-weight: 600;">
                                    <small style="color: var(--text-muted); font-size: 0.74rem;">Visible across navigation header and internal staff logs.</small>
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Commercial Trade / Storefront Name</label>
                                    <input type="text" id="set-trade-name" class="form-control" value="${escapeHtml(wsTradeName)}" placeholder="e.g. Apex Global Trade" style="border-radius: 8px; font-weight: 600;">
                                    <small style="color: var(--text-muted); font-size: 0.74rem;">Printed on invoices, customer portal header, and receipts.</small>
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Industry / Business Category</label>
                                    <select id="set-industry" class="form-control" style="border-radius: 8px; font-weight: 600; cursor: pointer;">
                                        ${INDUSTRY_OPTIONS.map(opt => `
                                            <option value="${escapeHtml(opt)}" ${opt === wsIndustry ? 'selected' : ''}>${escapeHtml(opt)}</option>
                                        `).join('')}
                                    </select>
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Slogan / Business Tagline</label>
                                    <input type="text" id="set-tagline" class="form-control" value="${escapeHtml(wsTagline)}" placeholder="e.g. Build • Manage • Sell • Scale" style="border-radius: 8px;">
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Website / Online Storefront URL</label>
                                    <input type="url" id="set-website" class="form-control" value="${escapeHtml(wsWebsite)}" placeholder="https://example.com" style="border-radius: 8px;">
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Tax ID / VAT / GST / BIN Registration</label>
                                    <input type="text" id="set-tax-id" class="form-control" value="${escapeHtml(wsTaxId)}" placeholder="e.g. VAT-99482-TX" style="border-radius: 8px;">
                                </div>

                            </div>
                        </div>

                        <!-- SECTION 3: OFFICIAL CONTACT & PHYSICAL LOCATION -->
                        <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02);">
                            <div style="display: flex; align-items: center; gap: 0.65rem; margin-bottom: 1.25rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.75rem;">
                                <div style="width: 34px; height: 34px; border-radius: 9px; background: #F4F4F5; color: #18181B; display: flex; align-items: center; justify-content: center;">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                                </div>
                                <h3 style="margin: 0; font-size: 1.1rem; font-weight: 800; color: var(--text-primary);">Official Contact and Physical Location</h3>
                            </div>

                            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1.25rem;">
                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Official Business Email <span style="color:#18181B;">*</span></label>
                                    <input type="email" id="set-email" class="form-control" value="${escapeHtml(wsEmail)}" required style="border-radius: 8px;">
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Primary Business Phone / WhatsApp</label>
                                    <input type="text" id="set-phone" class="form-control" value="${escapeHtml(wsPhone)}" placeholder="+1 (555) 000-0000" style="border-radius: 8px;">
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Secondary / Support Hotline</label>
                                    <input type="text" id="set-support-phone" class="form-control" value="${escapeHtml(wsSupportPhone)}" placeholder="+1 (555) 000-0001" style="border-radius: 8px;">
                                </div>

                                <div class="form-group" style="grid-column: 1 / -1;">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Registered Headquarters Physical Address</label>
                                    <textarea id="set-address" class="form-control" rows="3" placeholder="Suite, Street Number, City, State/Province, Postal Code, Country" style="border-radius: 8px; font-family: inherit;">${escapeHtml(wsAddress)}</textarea>
                                </div>
                            </div>
                        </div>

                    </div>

                </div>

                <!-- ======================================================== -->
                <!-- TAB 2: COUNTRY & CURRENCY SETTINGS                         -->
                <!-- ======================================================== -->
                <div class="settings-tab-pane" id="tab-currency" style="display: none;">
                    <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02);">
                        
                        <!-- Top Header with Live Sample -->
                        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; margin-bottom: 1.25rem; border-bottom: 1px solid var(--border-color); padding-bottom: 1rem;">
                            <div>
                                <h3 style="margin: 0; font-size: 1.2rem; font-weight: 800; color: var(--text-primary); display: flex; align-items: center; gap: 0.55rem;">
                                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#18181b" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                                    Country and Currency Preferences
                                </h3>
                                <p style="margin: 0.25rem 0 0 0; color: var(--text-secondary); font-size: 0.88rem;">
                                    Country and accounting currency are two independent settings. The workspace can operate in one nation while using another nation's currency.
                                </p>
                            </div>

                            <!-- Live Sample Badge -->
                            <div style="background: #fafaf9; border: 1.5px solid #e4e4e7; padding: 0.6rem 1.25rem; border-radius: 12px; display: flex; align-items: center; gap: 0.75rem;">
                                <span style="font-size: 0.75rem; font-weight: 700; color: #52525b; text-transform: uppercase;">Live Ledger Preview:</span>
                                <strong id="currency-live-preview" style="color: #09090b; font-family: monospace; font-size: 1.1rem; font-weight: 800;">
                                    ${escapeHtml(matchedCountry.flag || '')} ${escapeHtml(wsCountry)} • ${escapeHtml(wsCurrencyCode)} (${escapeHtml(wsCurrency)}) 1,450.00
                                </strong>
                            </div>
                        </div>

                        <!-- Financial Accounting Advisory Notice -->
                        <div style="background: rgba(245, 158, 11, 0.08); border: 1.5px solid rgba(245, 158, 11, 0.35); border-radius: 14px; padding: 1.1rem 1.35rem; margin-bottom: 1.75rem; display: flex; gap: 0.9rem; align-items: flex-start;">
                            <div style="width: 32px; height: 32px; border-radius: 8px; background: rgba(245, 158, 11, 0.15); color: #d97706; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 1px;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                            </div>
                            <div>
                                <strong style="color: #92400e; font-size: 0.9rem; display: block; margin-bottom: 0.25rem;">Financial Integrity Advisory</strong>
                                <p style="color: #78350f; font-size: 0.83rem; margin: 0; line-height: 1.55;">
                                    Currency codes and symbols are stored independently. Updating the workspace currency updates display formatting and future transaction ledgers. <strong>Historical financial records are preserved in their originally recorded amounts and will not be silently recalculated.</strong>
                                </p>
                            </div>
                        </div>

                        <!-- 2-Column Independent Settings Grid -->
                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1.5rem; margin-bottom: 1.75rem;">
                            
                            <!-- Card 1: Country & Jurisdiction -->
                            <div style="background: var(--surface-50); border: 1.5px solid var(--border-color); border-radius: 16px; padding: 1.35rem; display: flex; flex-direction: column; gap: 1.15rem;">
                                <div style="display: flex; align-items: center; gap: 0.5rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.65rem;">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#18181B" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
                                    <h4 style="margin: 0; font-size: 0.95rem; font-weight: 800; color: var(--text-primary);">1. Operating Jurisdiction</h4>
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.84rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">
                                        Workspace Country <span style="color:#18181B;">*</span>
                                    </label>
                                    <select id="set-country" class="form-control" style="border-radius: 8px; font-weight: 600; cursor: pointer;">
                                        ${COUNTRIES_LIST.map(c => `
                                            <option value="${escapeHtml(c.name)}" data-code="${escapeHtml(c.code)}" data-flag="${escapeHtml(c.flag)}" data-region="${escapeHtml(c.region || '')}" ${c.name.toLowerCase() === wsCountry.toLowerCase() || c.code === wsCountryCode ? 'selected' : ''}>
                                                ${escapeHtml(c.flag)} ${escapeHtml(c.name)} (${escapeHtml(c.code)})
                                            </option>
                                        `).join('')}
                                    </select>
                                    <small style="color: var(--text-muted); font-size: 0.74rem; margin-top: 0.3rem; display: block;">
                                        Official operating nation. Changing country does NOT alter your chosen currency.
                                    </small>
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.84rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">
                                        Workspace Region / State / Province
                                    </label>
                                    <input type="text" id="set-region" class="form-control" value="${escapeHtml(wsRegion)}" placeholder="e.g. England, California, Bavaria..." style="border-radius: 8px; font-weight: 600;">
                                    <small style="color: var(--text-muted); font-size: 0.74rem; margin-top: 0.3rem; display: block;">
                                        Sub-national jurisdiction displayed in the workspace header banner.
                                    </small>
                                </div>

                                <div id="set-sale-geography-card" class="form-group" style="background:#ffffff; border:1px solid #cbd5e1; border-radius:10px; padding:0.75rem; transition: all 0.25s ease;">
                                    <label style="font-weight: 800; font-size: 0.84rem; color: #09090b; margin-bottom: 0.35rem; display: flex; justify-content:space-between; align-items:center;">
                                        <span>Sale Geography Mode</span>
                                        <a href="#/country-region" style="font-size:0.72rem; font-weight:700; color:#2563eb; text-decoration:none;">Open Country and Region &gt;</a>
                                    </label>
                                    <select id="set-sale-geography" class="form-control" style="border-radius: 8px; font-weight: 700; cursor: pointer; background:#ffffff; color:#09090b;">
                                        <option value="SINGLE_COUNTRY" ${wsSaleGeo === 'SINGLE_COUNTRY' ? 'selected' : ''}>Single Country (Workspace Country)</option>
                                        <option value="MULTI_COUNTRY" ${wsSaleGeo === 'MULTI_COUNTRY' ? 'selected' : ''}>Global Reach (Multi Country)</option>
                                    </select>
                                    <small style="color: #64748b; font-size: 0.73rem; margin-top: 0.35rem; display: block; line-height:1.35;">
                                        <strong>Single Country</strong> shows Region &gt; Sub-Region analytics for your native country. <strong>Multi Country</strong> enables full Country &gt; Region &gt; Sub-Region tracking.
                                    </small>
                                </div>
                            </div>

                            <!-- Card 2: Accounting Currency Standard -->
                            <div style="background: var(--surface-50); border: 1.5px solid var(--border-color); border-radius: 16px; padding: 1.35rem; display: flex; flex-direction: column; gap: 1.15rem;">
                                <div style="display: flex; align-items: center; gap: 0.5rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.65rem;">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="6" x2="12" y2="18"></line><line x1="9" y1="9" x2="15" y2="9"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
                                    <h4 style="margin: 0; font-size: 0.95rem; font-weight: 800; color: var(--text-primary);">2. Monetary Currency (ISO 4217)</h4>
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.84rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">
                                        Select Currency Code (ISO 4217) <span style="color:#18181B;">*</span>
                                    </label>
                                    <select id="set-currency-code" class="form-control" style="border-radius: 8px; font-weight: 700; font-family: monospace; cursor: pointer;">
                                        ${CURRENCY_LIST.map(c => `
                                            <option value="${escapeHtml(c.code)}" data-name="${escapeHtml(c.name)}" data-symbol="${escapeHtml(c.symbol)}" ${c.code.toUpperCase() === wsCurrencyCode.toUpperCase() ? 'selected' : ''}>
                                                ${escapeHtml(c.flag || '')} ${escapeHtml(c.code)} — ${escapeHtml(c.name)} (${escapeHtml(c.symbol)})
                                            </option>
                                        `).join('')}
                                    </select>
                                    <small style="color: var(--text-muted); font-size: 0.74rem; margin-top: 0.3rem; display: block;">
                                        Standard ISO 4217 financial code stored independently from symbol.
                                    </small>
                                </div>

                                <div style="display: grid; grid-template-columns: 1.5fr 1fr; gap: 0.75rem;">
                                    <div class="form-group">
                                        <label style="font-weight: 700; font-size: 0.84rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">
                                            Currency Full Name
                                        </label>
                                        <input type="text" id="set-currency-name" class="form-control" value="${escapeHtml(wsCurrencyName)}" placeholder="e.g. Euro, Pound Sterling" style="border-radius: 8px; font-weight: 600;">
                                    </div>

                                    <div class="form-group">
                                        <label style="font-weight: 700; font-size: 0.84rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">
                                            Symbol (Max 3)
                                        </label>
                                        <div style="display: flex; gap: 0.4rem; align-items: center;">
                                            <input type="text" id="set-currency" class="form-control" maxlength="3" value="${escapeHtml(wsCurrency)}" placeholder="$" style="font-family: monospace; font-weight: 800; font-size: 1.15rem; text-align: center; border-radius: 8px; color: var(--primary);">
                                            <button type="button" id="btn-find-currency" class="btn btn-secondary" title="Search World Currencies" style="padding: 0.5rem 0.65rem; border-radius: 8px;">
                                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                                            </button>
                                        </div>
                                    </div>
                                </div>

                            </div>
                        </div>

                        <!-- Popular Quick Presets Strip -->
                        <div style="border-top: 1px solid var(--border-color); padding-top: 1.25rem;">
                            <label style="font-weight: 700; font-size: 0.8rem; color: var(--text-muted); text-transform: uppercase; margin-bottom: 0.55rem; display: block;">
                                Instant 1-Click Currency Presets:
                            </label>
                            <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;" id="currency-presets-container">
                                <button type="button" class="btn-currency-quick" data-code="USD" data-name="US Dollar" data-symbol="$" style="padding: 0.45rem 0.85rem; font-size: 0.82rem; font-weight: 700; border-radius: 8px; border: 1px solid var(--border-color); background: var(--surface-50); cursor: pointer;">$ USD</button>
                                <button type="button" class="btn-currency-quick" data-code="EUR" data-name="Euro" data-symbol="€" style="padding: 0.45rem 0.85rem; font-size: 0.82rem; font-weight: 700; border-radius: 8px; border: 1px solid var(--border-color); background: var(--surface-50); cursor: pointer;">€ EUR</button>
                                <button type="button" class="btn-currency-quick" data-code="GBP" data-name="British Pound" data-symbol="£" style="padding: 0.45rem 0.85rem; font-size: 0.82rem; font-weight: 700; border-radius: 8px; border: 1px solid var(--border-color); background: var(--surface-50); cursor: pointer;">£ GBP</button>
                                <button type="button" class="btn-currency-quick" data-code="BDT" data-name="Bangladeshi Taka" data-symbol="৳" style="padding: 0.45rem 0.85rem; font-size: 0.82rem; font-weight: 700; border-radius: 8px; border: 1px solid var(--border-color); background: var(--surface-50); cursor: pointer;">৳ BDT</button>
                                <button type="button" class="btn-currency-quick" data-code="INR" data-name="Indian Rupee" data-symbol="₹" style="padding: 0.45rem 0.85rem; font-size: 0.82rem; font-weight: 700; border-radius: 8px; border: 1px solid var(--border-color); background: var(--surface-50); cursor: pointer;">₹ INR</button>
                                <button type="button" class="btn-currency-quick" data-code="AED" data-name="UAE Dirham" data-symbol="AED" style="padding: 0.45rem 0.85rem; font-size: 0.82rem; font-weight: 700; border-radius: 8px; border: 1px solid var(--border-color); background: var(--surface-50); cursor: pointer;">AED</button>
                                <button type="button" class="btn-currency-quick" data-code="CAD" data-name="Canadian Dollar" data-symbol="CA$" style="padding: 0.45rem 0.85rem; font-size: 0.82rem; font-weight: 700; border-radius: 8px; border: 1px solid var(--border-color); background: var(--surface-50); cursor: pointer;">CA$</button>
                                <button type="button" class="btn-currency-quick" data-code="JPY" data-name="Japanese Yen" data-symbol="¥" style="padding: 0.45rem 0.85rem; font-size: 0.82rem; font-weight: 700; border-radius: 8px; border: 1px solid var(--border-color); background: var(--surface-50); cursor: pointer;">¥ JPY</button>
                            </div>
                        </div>

                    </div>
                </div>

                <!-- ======================================================== -->
                <!-- TAB 3: RECEIPTS & INVOICING -->
                <!-- ======================================================== -->
                <div class="settings-tab-pane" id="tab-receipts" style="display: none;">
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1.5rem;">
                        
                        <!-- Left Form -->
                        <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02);">
                            <div style="display: flex; align-items: center; gap: 0.65rem; margin-bottom: 1.25rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.75rem;">
                                <div style="width: 32px; height: 32px; border-radius: 8px; background: rgba(225, 29, 72, 0.08); color: #18181B; display: flex; align-items: center; justify-content: center;">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                                </div>
                                <h3 style="margin: 0; font-size: 1.05rem; font-weight: 800; color: var(--text-primary);">Printout and Ticket Details</h3>
                            </div>

                            <form id="settings-receipt-form" style="display: flex; flex-direction: column; gap: 1.15rem;">
                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Receipt Header / Shop Name</label>
                                    <input type="text" id="set-shop-name" class="form-control" value="${escapeHtml(wsShopName)}" placeholder="e.g. Apex Superstore" style="border-radius: 8px;">
                                </div>

                                <div class="form-group">
                                    <label style="font-weight: 700; font-size: 0.83rem; color: var(--text-primary); margin-bottom: 0.35rem; display: block;">Receipt Footer Note</label>
                                    <input type="text" id="set-end-msg" class="form-control" value="${escapeHtml(wsEndMsg)}" placeholder="e.g. Goods once sold are returnable within 7 days." style="border-radius: 8px;">
                                </div>

                                <div style="background: var(--surface-50); border: 1.5px solid var(--border-color); border-radius: 12px; padding: 1rem; margin-top: 0.5rem;">
                                    <div style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-bottom: 0.65rem;">Customer Information on Invoices</div>
                                    
                                    <label style="display: flex; align-items: center; gap: 0.65rem; cursor: pointer; font-size: 0.86rem; font-weight: 600; color: var(--text-primary); margin-bottom: 0.5rem;">
                                        <input type="checkbox" id="set-show-cust-name" ${printCustName ? 'checked' : ''} style="width:16px; height:16px; accent-color:#18181B;">
                                        <span>Print Customer Name on POS Invoices</span>
                                    </label>

                                    <label style="display: flex; align-items: center; gap: 0.65rem; cursor: pointer; font-size: 0.86rem; font-weight: 600; color: var(--text-primary);">
                                        <input type="checkbox" id="set-show-cust-num" ${printCustPhone ? 'checked' : ''} style="width:16px; height:16px; accent-color:#18181B;">
                                        <span>Print Customer Phone Number on Receipts</span>
                                    </label>
                                </div>
                            </form>
                        </div>

                        <!-- Right: Interactive Live Ticket Box -->
                        <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02); display: flex; flex-direction: column;">
                            <div style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-bottom: 0.75rem;">Interactive Live Receipt Preview</div>
                            
                            <div style="background: #fafafa; border: 1.5px dashed #cbd5e1; border-radius: 12px; padding: 1.5rem; font-family: monospace; font-size: 0.82rem; color: #1e293b; flex: 1; display: flex; flex-direction: column; justify-content: space-between;">
                                <div>
                                    <div style="text-align: center; border-bottom: 1px dashed #cbd5e1; padding-bottom: 0.75rem; margin-bottom: 0.75rem;">
                                        <strong id="preview-shop-title" style="font-size: 1rem; font-weight: 800; display: block; text-transform: uppercase;">${escapeHtml(wsShopName)}</strong>
                                        <div style="font-size: 0.72rem; color: #64748b; margin-top: 2px;">INVOICE #INV-2026-0042</div>
                                        <div style="font-size: 0.72rem; color: #64748b;">${new Date().toLocaleDateString()}</div>
                                    </div>

                                    <div id="preview-cust-meta" style="margin-bottom: 0.75rem; font-size: 0.75rem; color: #475569;">
                                        ${printCustName ? '<div>Customer: Alex Rivera</div>' : ''}
                                        ${printCustPhone ? '<div>Phone: +1 555-0199</div>' : ''}
                                    </div>

                                    <div style="display: flex; justify-content: space-between; border-bottom: 1px dashed #cbd5e1; padding-bottom: 0.4rem; font-weight: 700;">
                                        <span>ITEM</span>
                                        <span>QTY</span>
                                        <span>TOTAL</span>
                                    </div>
                                    <div style="display: flex; justify-content: space-between; padding: 0.4rem 0;">
                                        <span>Premium Item</span>
                                        <span>2x</span>
                                        <span>${escapeHtml(wsCurrency)} 32.00</span>
                                    </div>
                                    <div style="display: flex; justify-content: space-between; padding: 0.2rem 0; border-top: 1px dashed #cbd5e1; margin-top: 0.4rem; font-weight: 800;">
                                        <span>TOTAL DUE</span>
                                        <span id="preview-ticket-total" style="color: var(--text-primary);">${escapeHtml(wsCurrency)} 32.00</span>
                                    </div>
                                </div>

                                <div style="text-align: center; border-top: 1px dashed #cbd5e1; padding-top: 0.75rem; margin-top: 1rem; font-size: 0.74rem; color: #64748b;" id="preview-footer-note">
                                    ${escapeHtml(wsEndMsg)}
                                </div>
                            </div>
                        </div>

                    </div>
                </div>

                <!-- ======================================================== -->
                <!-- TAB 4: AUTOMATION & VENDING MODE -->
                <!-- ======================================================== -->
                <div class="settings-tab-pane" id="tab-vending" style="display: none;">
                    <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02); margin-bottom: 1.5rem;">
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1.25rem; flex-wrap: wrap;">
                            <div style="flex: 1; min-width: 260px;">
                                <div style="display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.4rem;">
                                    <div style="width: 36px; height: 36px; border-radius: 10px; background: var(--surface-100); color: var(--text-primary); border: 1px solid var(--border-color); display: flex; align-items: center; justify-content: center;">
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"></path></svg>
                                    </div>
                                    <h3 style="margin: 0; font-size: 1.2rem; font-weight: 800; color: var(--text-primary);">Vending Mode (Automated Stock Deductions)</h3>
                                </div>
                                <p style="color: var(--text-secondary); font-size: 0.9rem; line-height: 1.55; margin: 0;">
                                    When enabled, creating customer POS receipts or business invoices will automatically decrement product stock quantities in real time.
                                </p>
                            </div>

                            <label class="switch-toggle" style="position: relative; display: inline-flex; align-items: center; gap: 0.75rem; cursor: pointer;">
                                <input type="checkbox" id="set-vending" ${isVendingActive ? 'checked' : ''} style="width: 22px; height: 22px; accent-color: #18181b;">
                                <span id="vending-status-text" style="font-size: 0.9rem; font-weight: 800; color: ${isVendingActive ? 'var(--text-primary)' : 'var(--text-muted)'};">
                                    ${isVendingActive ? 'ENABLED' : 'DISABLED'}
                                </span>
                            </label>
                        </div>
                    </div>

                    <!-- Date Format (Workspace-Wide • Synced to Supabase & Firestore) -->
                    <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02); margin-bottom: 1.5rem;">
                        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1.25rem; flex-wrap: wrap; margin-bottom: 1.15rem;">
                            <div style="flex: 1; min-width: 260px;">
                                <div style="display: flex; align-items: center; gap: 0.6rem; margin-bottom: 0.4rem; flex-wrap: wrap;">
                                    <div style="width: 36px; height: 36px; border-radius: 10px; background: var(--surface-100); color: var(--text-primary); border: 1px solid var(--border-color); display: flex; align-items: center; justify-content: center;">
                                        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                                    </div>
                                    <h3 style="margin: 0; font-size: 1.2rem; font-weight: 800; color: var(--text-primary);">Date Format</h3>
                                    <span id="date-format-order-badge" style="font-size: 0.7rem; font-weight: 700; padding: 0.16rem 0.55rem; border-radius: 999px; background: #EFF6FF; color: #1D4ED8; border: 1px solid #BFDBFE;">${activeDateOrder}</span>
                                    ${!isAdmin ? `<span style="font-size: 0.7rem; font-weight: 700; padding: 0.16rem 0.55rem; border-radius: 999px; background: #F1F4F8; color: #475569; border: 1px solid #CBD5E1;">Admin Only</span>` : ''}
                                </div>
                                <p style="color: var(--text-secondary); font-size: 0.88rem; line-height: 1.5; margin: 0;">
                                    Shared across all workspace members, mobile app, invoices, expiry tracking, shelf life health, and analytics. Auto-defaults based on workspace country.
                                </p>
                            </div>
                        </div>

                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 1rem; align-items: start;">
                            <div>
                                <label for="set-date-format" style="display: block; font-size: 0.76rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 0.4rem;">
                                    Workspace Date Order (3 Choices)
                                </label>
                                <select id="set-date-format" class="form-control" ${!isAdmin ? 'disabled' : ''} style="width: 100%; border-radius: 10px; font-weight: 700; height: 42px; border: 1px solid #CBD5E1; background: ${!isAdmin ? '#F1F5F9' : '#FFFFFF'}; color: #111827;">
                                    ${DATE_FORMAT_OPTIONS.map(o => `<option value="${o.value}" ${activeDateFormat === o.value ? 'selected' : ''}>${o.label}  —  ${formatDateByPattern(previewSampleToday, o.value)}</option>`).join('')}
                                </select>
                                <div style="font-size: 0.73rem; color: #64748B; margin-top: 0.45rem; line-height: 1.4;">
                                    Auto-detects <code style="font-family:monospace; color:#111827;">-</code>, <code style="font-family:monospace; color:#111827;">/</code>, <code style="font-family:monospace; color:#111827;">.</code> &amp; 2-digit years (e.g. <code style="font-family:monospace; color:#1D4ED8;">mm.dd.yyyy</code> / <code style="font-family:monospace; color:#1D4ED8;">mm/dd/yyyy</code> → <strong>MDY</strong>).
                                </div>
                                <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-top: 0.55rem; flex-wrap: wrap;">
                                    <span id="date-format-country-hint" style="font-size: 0.76rem; color: #64748B; font-weight: 600;">
                                        Country default (${escapeHtml(wsCountry)}): <strong style="color: #111827;">${suggestedCountryDateFormat}</strong>
                                    </span>
                                    ${isAdmin ? `
                                        <button type="button" id="btn-use-country-date-format" style="font-size: 0.73rem; font-weight: 700; padding: 0.22rem 0.6rem; border-radius: 7px; border: 1px solid #CBD5E1; background: #FFFFFF; color: #111827; cursor: pointer;">
                                            Use Country Default
                                        </button>
                                    ` : ''}
                                </div>
                            </div>

                            <!-- Live Date Format Preview Strip -->
                            <div style="background: #F8FAFC; border: 1px dashed #CBD5E1; border-radius: 12px; padding: 0.9rem 1rem;">
                                <div style="font-size: 0.68rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: #64748B; margin-bottom: 0.55rem;">
                                    Live Analytics & Expiry Preview
                                </div>
                                <div style="display: flex; flex-direction: column; gap: 0.4rem; font-size: 0.82rem;">
                                    <div style="display: flex; justify-content: space-between; gap: 0.5rem;">
                                        <span style="color: #64748B;">Today / Invoice Date</span>
                                        <code id="date-preview-today" style="font-family: monospace; font-weight: 800; color: #111827;">${formatDateByPattern(previewSampleToday, activeDateFormat)}</code>
                                    </div>
                                    <div style="display: flex; justify-content: space-between; gap: 0.5rem;">
                                        <span style="color: #64748B;">Product Expiry (EXP)</span>
                                        <code id="date-preview-exp" style="font-family: monospace; font-weight: 800; color: #1D4ED8;">${formatDateByPattern(previewSampleExp, activeDateFormat)}</code>
                                    </div>
                                    <div style="display: flex; justify-content: space-between; gap: 0.5rem;">
                                        <span style="color: #64748B;">Health Span (MFG → EXP)</span>
                                        <code id="date-preview-health" style="font-family: monospace; font-weight: 700; color: #0284C7;">${formatDateByPattern(previewSampleMfg, activeDateFormat)} → ${formatDateByPattern(previewSampleExp, activeDateFormat)}</code>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- ======================================================== -->
                <!-- TAB 5: DATA & BACKUP TOOLS -->
                <!-- ======================================================== -->
                <div class="settings-tab-pane" id="tab-data" style="display: none;">
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1.5rem;">
                        
                        <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02); display: flex; flex-direction: column; justify-content: space-between;">
                            <div>
                                <div style="display: flex; align-items: center; gap: 0.65rem; margin-bottom: 0.75rem;">
                                    <div style="width: 32px; height: 32px; border-radius: 8px; background: rgba(59, 130, 246, 0.08); color: #18181B; display: flex; align-items: center; justify-content: center;">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                                    </div>
                                    <h3 style="margin: 0; font-size: 1.1rem; font-weight: 800; color: var(--text-primary);">Excel and CSV Migration Tools</h3>
                                </div>
                                <p style="font-size: 0.86rem; color: var(--text-secondary); line-height: 1.55; margin-bottom: 1.25rem;">
                                    Import hundreds of products simultaneously from spreadsheet templates or export complete catalog backups.
                                </p>
                            </div>

                            <div style="display: flex; flex-direction: column; gap: 0.65rem;">
                                <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
                                    <button type="button" id="btn-settings-headers-template" class="btn btn-sm btn-secondary" style="flex: 1; font-size: 0.8rem; font-weight: 600; padding: 0.5rem 0.75rem; border-radius: 8px;">
                                        Headers Template (.xlsx)
                                    </button>
                                    <button type="button" id="btn-settings-sample-template" class="btn btn-sm btn-secondary" style="flex: 1; font-size: 0.8rem; font-weight: 600; padding: 0.5rem 0.75rem; border-radius: 8px;">
                                        Sample Data Template (.xlsx)
                                    </button>
                                </div>
                                <button type="button" id="btn-settings-import-excel" class="btn btn-primary" style="font-size: 0.86rem; font-weight: 700; padding: 0.65rem; border-radius: 10px; display: flex; align-items: center; justify-content: center; gap: 0.4rem;">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                                    <span>Import Excel File (.xlsx)</span>
                                </button>
                            </div>
                        </div>

                        <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02); display: flex; flex-direction: column; justify-content: space-between;">
                            <div>
                                <div style="display: flex; align-items: center; gap: 0.65rem; margin-bottom: 0.75rem;">
                                    <div style="width: 32px; height: 32px; border-radius: 8px; background: #F4F4F5; color: #18181B; display: flex; align-items: center; justify-content: center;">
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 3h18v18H3z"></path><path d="M3 9h18"></path><path d="M3 15h18"></path><path d="M9 3v18"></path><path d="M15 3v18"></path></svg>
                                    </div>
                                    <h3 style="margin: 0; font-size: 1.1rem; font-weight: 800; color: var(--text-primary);">Market Inserter and Export Backup</h3>
                                </div>
                                <p style="font-size: 0.86rem; color: var(--text-secondary); line-height: 1.55; margin-bottom: 1.25rem;">
                                    Use the spreadsheet-like grid editor for ultra-fast bulk entry or download an encrypted full JSON backup.
                                </p>
                            </div>

                            <div style="display: flex; gap: 0.65rem; flex-wrap: wrap;">
                                <button type="button" id="btn-settings-market-inserter" class="btn btn-secondary" style="flex: 1; font-size: 0.85rem; font-weight: 700; padding: 0.65rem; border-radius: 10px;">
                                    Open Market Inserter Grid
                                </button>
                                <button type="button" id="btn-settings-export-data" class="btn btn-outline" style="flex: 1; font-size: 0.85rem; font-weight: 700; padding: 0.65rem; border-radius: 10px;">
                                    Export Full Backup
                                </button>
                            </div>
                        </div>

                        <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02); display: flex; flex-direction: column; justify-content: space-between; grid-column: 1 / -1;">
                            <div>
                                <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.65rem;">
                                    <div style="display: flex; align-items: center; gap: 0.65rem;">
                                        <div style="width: 32px; height: 32px; border-radius: 8px; background: #F4F5F6; border: 1px solid #e4e6e9; color: #18181B; display: flex; align-items: center; justify-content: center;">
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>
                                        </div>
                                        <h3 style="margin: 0; font-size: 1.1rem; font-weight: 800; color: var(--text-primary);">SQLite Backup Import (PriceLister Android)</h3>
                                    </div>
                                    <span style="font-size: 0.7rem; font-weight: 700; padding: 3px 9px; border-radius: 999px; background: #F4F5F6; border: 1px solid #cbd5e1; color: #334155;">Security Verified</span>
                                </div>
                                <p style="font-size: 0.86rem; color: var(--text-secondary); line-height: 1.55; margin-bottom: 1rem;">
                                    Restore authentic Android SQLite backup files with Product Only, Custom Table, or All Data modes. Includes malware header screening, file structure verification, and duplicate protection.
                                </p>
                            </div>

                            <div style="display: flex; gap: 0.65rem; flex-wrap: wrap;">
                                <button type="button" id="btn-settings-import-sqlite" class="btn" style="font-size: 0.86rem; font-weight: 700; padding: 0.65rem 1.25rem; border-radius: 10px; border: 1px solid #cbd5e1; background: #F4F5F6; color: #09090b; display: inline-flex; align-items: center; gap: 0.45rem; cursor: pointer;">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
                                    <span>Import SQLite Backup (.db / .backup)</span>
                                </button>
                            </div>
                        </div>

                    </div>
                </div>

                <!-- ======================================================== -->
                <!-- TAB 6: SECURITY, AUDIT & DANGER ZONE -->
                <!-- ======================================================== -->
                <div class="settings-tab-pane" id="tab-security" style="display: none;">
                    <div style="display: flex; flex-direction: column; gap: 1.5rem;">
                        
                        <!-- Unique ID & Audit Card -->
                        <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02);">
                            <div style="display: flex; align-items: center; gap: 0.65rem; margin-bottom: 1.25rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.75rem;">
                                <div style="width: 32px; height: 32px; border-radius: 8px; background: rgba(59, 130, 246, 0.08); color: #18181B; display: flex; align-items: center; justify-content: center;">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                                </div>
                                <h3 style="margin: 0; font-size: 1.05rem; font-weight: 800; color: var(--text-primary);">Unique Identifier and Audit Trail</h3>
                            </div>

                            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1.25rem;">
                                <div style="background: var(--surface-50); border: 1.5px solid var(--border-color); border-radius: 12px; padding: 1.25rem;">
                                    <div style="font-size: 0.75rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-bottom: 0.4rem;">Unique Workspace ID</div>
                                    <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;">
                                        <code style="font-family: monospace; font-size: 0.95rem; font-weight: 800; color: var(--primary);">${escapeHtml(wsIdText)}</code>
                                        <button type="button" id="btn-copy-settings-ws-id" class="btn btn-sm btn-secondary" style="font-size: 0.75rem; padding: 0.25rem 0.6rem; border-radius: 6px;">
                                            Copy ID
                                        </button>
                                    </div>
                                </div>

                                <div style="background: var(--surface-50); border: 1px solid var(--border-color); border-radius: 12px; padding: 1.15rem; font-size: 0.82rem; line-height: 1.6; color: var(--text-secondary); display: flex; flex-direction: column; gap: 0.5rem;">
                                    <div>
                                        <strong style="color: var(--text-primary);">Created Date:</strong> ${escapeHtml(wsCreatedDate)}
                                        ${wsCreatedTimestamp ? `<div style="font-family:monospace; font-size:0.72rem; color:var(--text-muted);">${escapeHtml(wsCreatedTimestamp)}</div>` : ''}
                                    </div>
                                    <div style="border-top: 1px solid var(--border-color); padding-top: 0.5rem;">
                                        <strong style="color: var(--text-primary);">Last Updated:</strong> ${escapeHtml(wsUpdatedDate)}
                                        ${wsUpdateTimestamp ? `<div style="font-family:monospace; font-size:0.72rem; color:var(--text-muted);">${escapeHtml(wsUpdateTimestamp)}</div>` : ''}
                                    </div>
                                    <div style="border-top: 1px solid var(--border-color); padding-top: 0.5rem;">
                                        <strong style="color: var(--text-primary);">Last Modified By:</strong>
                                        <span style="font-weight:600; color:var(--text-primary);"> ${escapeHtml(wsUpdatorEmail || 'Admin')}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Workspace Security Layer: Type Verify for Deletion -->
                        <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.5rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02);">
                            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; border-bottom: 1px solid var(--border-color); padding-bottom: 0.9rem; margin-bottom: 1rem;">
                                <div style="flex: 1; min-width: 220px;">
                                    <div style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; margin-bottom: 0.3rem;">
                                        <div style="width: 32px; height: 32px; border-radius: 8px; background: #EFF6FF; color: #1D4ED8; border: 1px solid #BFDBFE; display: flex; align-items: center; justify-content: center;">
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                        </div>
                                        <h3 style="margin: 0; font-size: 1.05rem; font-weight: 800; color: var(--text-primary);">Type Verify for Deletion</h3>
                                        ${!isAdmin ? `<span style="font-size: 0.68rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #F1F4F8; color: #475569; border: 1px solid #CBD5E1;">Admin Only</span>` : ''}
                                    </div>
                                    <p style="margin: 0; font-size: 0.84rem; color: var(--text-secondary); line-height: 1.5;">
                                        Require typing <strong>REMOVE</strong> before deleting any category, invoice, product, or linked alternative.
                                    </p>
                                </div>
                                <label style="display: inline-flex; align-items: center; gap: 0.6rem; cursor: ${isAdmin ? 'pointer' : 'not-allowed'}; padding: 6px 10px; border-radius: 999px; background: #F8FAFC; border: 1px solid #E5E7EB;">
                                    <input type="checkbox" id="set-type-verify-enabled" ${typeVerifyEnabledVal ? 'checked' : ''} ${!isAdmin ? 'disabled' : ''} style="width: 19px; height: 19px; accent-color: #111827;">
                                    <span id="type-verify-status-text" style="font-size: 0.78rem; font-weight: 800; color: ${typeVerifyEnabledVal ? '#111827' : '#64748B'};">${typeVerifyEnabledVal ? 'ENABLED' : 'DISABLED'}</span>
                                </label>
                            </div>

                            <!-- Scope Options (visible only when Type Verify is ON) -->
                            <div id="type-verify-scope-wrap" style="display: ${typeVerifyEnabledVal ? 'grid' : 'none'}; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0.75rem; margin-bottom: 0.9rem;">
                                <label style="display: flex; align-items: flex-start; gap: 0.6rem; padding: 0.85rem 0.95rem; border-radius: 12px; border: 1.5px solid ${typeVerifyScopeVal === 'workers_only' ? '#52525B' : '#E5E7EB'}; background: ${typeVerifyScopeVal === 'workers_only' ? '#F8FAFC' : '#FFFFFF'}; cursor: ${isAdmin ? 'pointer' : 'not-allowed'};" id="lbl-scope-workers">
                                    <input type="radio" name="set-type-verify-scope" value="workers_only" ${typeVerifyScopeVal === 'workers_only' ? 'checked' : ''} ${!isAdmin ? 'disabled' : ''} style="margin-top: 2px; accent-color: #111827;">
                                    <span>
                                        <strong style="display: block; font-size: 0.84rem; color: #111827;">Apply for Workers Only</strong>
                                        <span style="font-size: 0.74rem; color: #64748B;">Only workers must type the verification code when deleting records.</span>
                                    </span>
                                </label>
                                <label style="display: flex; align-items: flex-start; gap: 0.6rem; padding: 0.85rem 0.95rem; border-radius: 12px; border: 1.5px solid ${typeVerifyScopeVal === 'workers_and_coadmins' ? '#52525B' : '#E5E7EB'}; background: ${typeVerifyScopeVal === 'workers_and_coadmins' ? '#F8FAFC' : '#FFFFFF'}; cursor: ${isAdmin ? 'pointer' : 'not-allowed'};" id="lbl-scope-both">
                                    <input type="radio" name="set-type-verify-scope" value="workers_and_coadmins" ${typeVerifyScopeVal === 'workers_and_coadmins' ? 'checked' : ''} ${!isAdmin ? 'disabled' : ''} style="margin-top: 2px; accent-color: #111827;">
                                    <span>
                                        <strong style="display: block; font-size: 0.84rem; color: #111827;">Apply for Workers &amp; Co-Admins</strong>
                                        <span style="font-size: 0.74rem; color: #64748B;">Both workers and co-admins must type the verification code.</span>
                                    </span>
                                </label>
                            </div>

                            <!-- Difficult Typo Toggle (Randomized exact-match mixed-case anti-bot protection) -->
                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.85rem; flex-wrap: wrap; padding: 0.85rem 0.95rem; margin-bottom: 0.9rem; border-radius: 12px; background: #F8FAFC; border: 1px solid #E5E7EB;">
                                <div style="flex: 1; min-width: 210px;">
                                    <div style="font-size: 0.86rem; font-weight: 800; color: #111827;">Difficult Typo</div>
                                    <div style="font-size: 0.74rem; color: #64748B; margin-top: 2px; line-height: 1.4;">
                                        When enabled, deletion confirmation prompts display randomly generated, mixed-case text to help prevent automated bot activity and discourage accidental or unintended deletions through rapid typing or pasting.
                                    </div>
                                </div>
                                <label style="display: inline-flex; align-items: center; gap: 0.55rem; cursor: ${isAdmin ? 'pointer' : 'not-allowed'};">
                                    <input type="checkbox" id="set-difficult-typo" ${difficultTypoVal ? 'checked' : ''} ${!isAdmin ? 'disabled' : ''} style="width: 18px; height: 18px; accent-color: #111827;">
                                    <span id="difficult-typo-status-text" style="font-size: 0.76rem; font-weight: 800; color: ${difficultTypoVal ? '#1D4ED8' : '#64748B'};">${difficultTypoVal ? 'ON' : 'OFF'}</span>
                                </label>
                            </div>

                            <div style="padding: 0.7rem 0.9rem; border-radius: 10px; background: #F8FAFC; border: 1px dashed #CBD5E1; font-size: 0.76rem; color: #475569; line-height: 1.48;">
                                <strong style="color: #111827;">Independent Security Policies:</strong> Workspace deletion is verified server-side by Supabase and <strong>always</strong> requires a random exact-match code regardless of <em>Difficult Typo</em>. Co-Admins removing workers always require typed verification; Admins confirm directly.
                            </div>
                        </div>

                        <!-- Historical Audit Trail Tree (Visible strictly to Admin) -->
                        ${isAdmin ? `
                            <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.5rem; box-shadow: 0 4px 20px rgba(0,0,0,0.02);">
                                <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; border-bottom: 1px solid var(--border-color); padding-bottom: 0.85rem; margin-bottom: 1rem;">
                                    <div style="display: flex; align-items: center; gap: 0.6rem;">
                                        <div style="width: 32px; height: 32px; border-radius: 8px; background: #F1F5F9; color: #111827; border: 1px solid #E2E8F0; display: flex; align-items: center; justify-content: center;">
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 8v4l3 3"></path><circle cx="12" cy="12" r="9"></circle></svg>
                                        </div>
                                        <div>
                                            <h3 style="margin: 0; font-size: 1.05rem; font-weight: 800; color: var(--text-primary);">Modify history</h3>
                                            <p style="margin: 1px 0 0; font-size: 0.74rem; color: #64748B;">Modify history are consistantly saved securly -admin view-</p>
                                        </div>
                                    </div>
                                    <button type="button" id="btn-refresh-audit-tree" class="btn btn-sm btn-secondary" style="font-size: 0.74rem; font-weight: 700; padding: 0.35rem 0.75rem; border-radius: 8px;">
                                        Refresh Log
                                    </button>
                                </div>

                                <div class="st-audit-filters" style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; margin-bottom: 0.9rem;">
                                    <input type="text" id="audit-tree-search" class="form-control" placeholder="Search modifier, email, action..." style="flex: 1; min-width: 180px; height: 36px; font-size: 0.8rem; border-radius: 9px;">
                                    <select id="audit-tree-category" class="form-control" style="width: auto; height: 36px; font-size: 0.8rem; font-weight: 600; border-radius: 9px;">
                                        <option value="all">All Events</option>
                                        <option value="Settings">Settings</option>
                                        <option value="Security">Security</option>
                                        <option value="Team">Team</option>
                                        <option value="Catalog">Catalog</option>
                                        <option value="Invoices">Invoices</option>
                                    </select>
                                </div>

                                <div id="audit-trail-tree-container" style="max-height: 440px; overflow-y: auto; padding-right: 2px;">
                                    <div style="padding: 1rem; text-align: center; color: #64748B; font-size: 0.82rem;">Loading audit tree...</div>
                                </div>
                            </div>
                        ` : ''}

                        <!-- Danger Zone -->
                        <div style="background: var(--bg-card); border: 1px solid rgba(220, 38, 38, 0.3); border-radius: 14px; padding: 1.5rem;">
                            <div style="display: flex; align-items: center; gap: 0.65rem; margin-bottom: 0.75rem;">
                                <div style="width: 32px; height: 32px; border-radius: 8px; background: rgba(239, 68, 68, 0.1); color: #dc2626; display: flex; align-items: center; justify-content: center;">
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                                </div>
                                <h3 style="margin: 0; font-size: 1.05rem; font-weight: 800; color: #dc2626;">Danger Zone</h3>
                            </div>
                            
                            <p style="font-size: 0.85rem; color: var(--text-secondary); line-height: 1.5; margin-bottom: 1.1rem;">
                                ${isAdmin
                ? 'Permanently destroy this workspace using 2-level verification. All catalog products, invoices, categories, client/business profiles, synced backups, and connected sessions will be removed forever.'
                : 'Co-Admins cannot delete the workspace. You can only disconnect your own account from this workspace.'}
                            </p>

                            <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
                                ${isAdmin ? `
                                    <button type="button" id="btn-delete-workspace" class="btn btn-outline" style="color: #dc2626; background: var(--bg-card); border: 1px solid rgba(220, 38, 38, 0.45); font-weight: 700; font-size: 0.82rem; padding: 0.55rem 1.15rem; border-radius: 999px;">
                                        Delete Entire Workspace
                                    </button>
                                ` : `
                                    <button type="button" id="btn-leave-workspace" class="btn btn-outline" style="color: #dc2626; background: var(--bg-card); border: 1px solid rgba(220, 38, 38, 0.45); font-weight: 700; font-size: 0.82rem; padding: 0.55rem 1.15rem; border-radius: 999px;">
                                        Leave Workspace
                                    </button>
                                `}
                            </div>
                        </div>

                    </div>
                </div>

                    </div> <!-- /.st-content-col -->

                    <!-- RIGHT SIDE STICKY OPTIONS RAIL -->
                    <aside class="st-options-rail" aria-label="Settings Sections">
                        <div class="st-rail-head">
                            <span class="st-rail-title">Settings Options</span>
                            <span style="display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; color: var(--text-secondary);">
                                <span style="width: 6px; height: 6px; border-radius: 50%; background: ${isMock ? '#d97706' : '#16a34a'};"></span>
                                <span>${isMock ? 'Local' : 'Live'}</span>
                            </span>
                        </div>

                        <nav id="settings-top-nav" class="st-rail-nav">
                            <button type="button" class="settings-tab-btn settings-top-btn active" data-tab="tab-general">
                                <span>Brand and Media</span>
                            </button>
                            <button type="button" class="settings-tab-btn settings-top-btn" data-tab="tab-currency">
                                <span>Country and Currency</span>
                            </button>
                            <button type="button" class="settings-tab-btn settings-top-btn" data-tab="tab-receipts">
                                <span>Receipts and Invoicing</span>
                            </button>
                            <button type="button" class="settings-tab-btn settings-top-btn" data-tab="tab-vending">
                                <span>Automation and Stock</span>
                            </button>
                            <button type="button" class="settings-tab-btn settings-top-btn" data-tab="tab-data">
                                <span>Data and Backup</span>
                            </button>
                            <button type="button" class="settings-tab-btn settings-top-btn" data-tab="tab-security">
                                <span>Security</span>
                            </button>
                        </nav>

                        <div class="st-rail-foot">
                            <span id="rail-unsaved-pill" style="display: none; text-align: center; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: rgba(245, 158, 11, 0.12); color: #b45309; border: 1px solid rgba(245, 158, 11, 0.35);">Unsaved Changes</span>
                            <button type="button" id="btn-top-save-settings" class="btn btn-save-clean" style="width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 12.5px; font-weight: 700; height: 36px; padding: 0 12px; border-radius: 999px; background: var(--bg-card); color: var(--text-secondary); border: 1px solid var(--border-color); cursor: not-allowed;">
                                <span class="btn-save-label">Save Settings</span>
                            </button>
                        </div>
                    </aside>
                </div> <!-- /.st-layout-grid -->

            </div>
        `;

        // Tab Switching
        const tabBtns = container.querySelectorAll('.settings-tab-btn');
        const tabPanes = container.querySelectorAll('.settings-tab-pane');

        tabBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const targetTab = btn.getAttribute('data-tab');
                tabBtns.forEach(b => {
                    const isActive = b.getAttribute('data-tab') === targetTab;
                    b.classList.toggle('active', isActive);
                    if (!b.classList.contains('settings-top-btn')) {
                        b.style.border = isActive ? '1px solid var(--border-color)' : '1px solid transparent';
                        b.style.background = isActive ? 'var(--bg-card)' : 'transparent';
                        b.style.color = isActive ? 'var(--text-primary)' : 'var(--text-secondary)';
                    }
                });
                tabPanes.forEach(p => {
                    p.style.display = p.id === targetTab ? 'block' : 'none';
                    p.classList.toggle('active', p.id === targetTab);
                });
            });
        });

        // Deep-link focus handler (e.g. from Country & Region -> Switch Single / Multi Country)
        try {
            const rawFocus = sessionStorage.getItem('pricelister_settings_focus');
            if (rawFocus) {
                sessionStorage.removeItem('pricelister_settings_focus');
                const focusCfg = JSON.parse(rawFocus);
                if (focusCfg?.tab) {
                    const targetTabBtn = container.querySelector(`.settings-tab-btn[data-tab="${focusCfg.tab}"]`);
                    if (targetTabBtn) targetTabBtn.click();
                }
                if (focusCfg?.targetId) {
                    setTimeout(() => {
                        const targetEl = container.querySelector(`#${focusCfg.targetId}`);
                        if (targetEl) {
                            targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            targetEl.classList.remove('settings-focus-blink');
                            void targetEl.offsetWidth;
                            targetEl.classList.add('settings-focus-blink');
                            setTimeout(() => targetEl.classList.remove('settings-focus-blink'), 1800);
                        }
                    }, 120);
                }
            }
        } catch (e) { }

        // Theme Mode settings controller
        const themeCards = container.querySelectorAll('.settings-theme-card');
        const activeThemeLabel = container.querySelector('#settings-active-theme-label');

        const syncSettingsThemeCards = (mode) => {
            const effective = (mode === 'system') ? ((window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light') : mode;
            themeCards.forEach(c => {
                const cMode = c.getAttribute('data-theme-mode');
                const isSelected = cMode === mode;
                c.classList.toggle('selected', isSelected);
                if (isSelected) {
                    c.style.borderColor = effective === 'dark' ? '#E6E6E6' : '#18181B';
                    c.style.boxShadow = '0 0 0 2px rgba(80, 80, 80, 0.25)';
                } else {
                    c.style.borderColor = 'var(--border-color)';
                    c.style.boxShadow = 'none';
                }
                const dot = c.querySelector('.settings-theme-dot');
                if (dot) {
                    dot.style.background = isSelected ? (effective === 'dark' ? '#E6E6E6' : '#18181B') : 'transparent';
                }
            });
            if (activeThemeLabel) {
                activeThemeLabel.textContent = mode.charAt(0).toUpperCase() + mode.slice(1);
            }
        };

        syncSettingsThemeCards(getThemeMode());

        themeCards.forEach(card => {
            card.addEventListener('click', () => {
                const selectedMode = card.getAttribute('data-theme-mode');
                applyThemeMode(selectedMode);
                syncSettingsThemeCards(selectedMode);
                showAlert.success(`Theme updated to ${selectedMode.charAt(0).toUpperCase() + selectedMode.slice(1)}.`);
            });
        });

        // 1. Query all form input controls
        const vendingInput = container.querySelector('#set-vending');
        const vendingLabel = container.querySelector('#vending-status-text');
        const dateFormatSelect = container.querySelector('#set-date-format');
        const dateFormatOrderBadge = container.querySelector('#date-format-order-badge');
        const dateFormatCountryHint = container.querySelector('#date-format-country-hint');
        const btnUseCountryDateFmt = container.querySelector('#btn-use-country-date-format');
        const datePreviewToday = container.querySelector('#date-preview-today');
        const datePreviewExp = container.querySelector('#date-preview-exp');
        const datePreviewHealth = container.querySelector('#date-preview-health');

        const updateDateFormatPreview = (fmt) => {
            const safeFmt = isValidDateFormat(fmt) ? normalizeDateOrder(fmt) : 'DMY';
            if (dateFormatOrderBadge) dateFormatOrderBadge.textContent = getDateOrderFromFormat(safeFmt);
            if (datePreviewToday) datePreviewToday.textContent = formatDateByPattern(previewSampleToday, safeFmt);
            if (datePreviewExp) datePreviewExp.textContent = formatDateByPattern(previewSampleExp, safeFmt);
            if (datePreviewHealth) datePreviewHealth.textContent = `${formatDateByPattern(previewSampleMfg, safeFmt)} → ${formatDateByPattern(previewSampleExp, safeFmt)}`;
        };

        const setShopName = container.querySelector('#set-shop-name');
        const setEndMsg = container.querySelector('#set-end-msg');
        const setCustName = container.querySelector('#set-show-cust-name');
        const setCustNum = container.querySelector('#set-show-cust-num');
        const previewShopTitle = container.querySelector('#preview-shop-title');
        const previewCustMeta = container.querySelector('#preview-cust-meta');
        const previewFooterNote = container.querySelector('#preview-footer-note');

        const countrySelect = container.querySelector('#set-country');
        const regionInput = container.querySelector('#set-region');
        const saleGeoSelect = container.querySelector('#set-sale-geography');
        const heroLiveGeo = container.querySelector('#hero-live-geography');
        const currencyCodeSelect = container.querySelector('#set-currency-code');
        const currencyNameInput = container.querySelector('#set-currency-name');
        const currencyInput = container.querySelector('#set-currency');
        const currencyPreview = container.querySelector('#currency-live-preview');
        const previewTicketTotal = container.querySelector('#preview-ticket-total');
        const btnFindCurrency = container.querySelector('#btn-find-currency');
        const heroLiveCurrency = container.querySelector('#hero-live-currency');
        const heroLiveCountry = container.querySelector('#hero-live-country');
        const heroLiveRegion = container.querySelector('#hero-live-region');

        let selectedWsLogoFile = null;
        let selectedWsBannerFile = null;

        const logoFileInput = container.querySelector('#set-logo-file');
        const logoUrlInput = container.querySelector('#set-logo-url');
        const btnUploadLogo = container.querySelector('#btn-upload-ws-logo');
        const btnClearLogo = container.querySelector('#btn-clear-ws-logo');
        const logoPreviewImg = container.querySelector('#ws-logo-preview-img');
        const logoPlaceholder = container.querySelector('#ws-logo-placeholder');
        const logoDropzone = container.querySelector('#ws-logo-dropzone');
        const logoOverlayHint = container.querySelector('#ws-logo-overlay-hint');
        const heroLiveLogoImg = container.querySelector('#hero-live-logo-img');
        const heroLiveLogoFallback = container.querySelector('#hero-live-logo-fallback');

        const bannerFileInput = container.querySelector('#set-banner-file');
        const bannerUrlInput = container.querySelector('#set-banner-url');
        const btnUploadBanner = container.querySelector('#btn-upload-ws-banner');
        const btnClearBanner = container.querySelector('#btn-clear-ws-banner');
        const bannerDropzone = container.querySelector('#ws-banner-dropzone');
        const btnPickInternetBanner = container.querySelector('#btn-pick-internet-banner');
        const btnHeroChangeBanner = container.querySelector('#btn-hero-change-banner');
        const heroBrandCard = container.querySelector('#settings-live-brand-hero');

        const nameInput = container.querySelector('#set-name');
        const taglineInput = container.querySelector('#set-tagline');
        const industrySelect = container.querySelector('#set-industry');
        const emailInput = container.querySelector('#set-email');
        const tradeNameInput = container.querySelector('#set-trade-name');
        const websiteInput = container.querySelector('#set-website');
        const taxIdInput = container.querySelector('#set-tax-id');
        const phoneInput = container.querySelector('#set-phone');
        const supportPhoneInput = container.querySelector('#set-support-phone');
        const addressInput = container.querySelector('#set-address');

        const btnTopSave = container.querySelector('#btn-top-save-settings');
        const railUnsavedPill = container.querySelector('#rail-unsaved-pill');

        const getAllSaveButtons = () => [btnTopSave].filter(Boolean);
        const getAllDiscardButtons = () => [];

        // 2. Snapshot & Dirty Checking for All Save Buttons
        const captureFormState = () => ({
            enableVending: Boolean(vendingInput?.checked),
            dateFormat: (dateFormatSelect?.value || activeDateFormat || 'DD-MM-YYYY'),
            typeVerifyEnabled: Boolean(container.querySelector('#set-type-verify-enabled')?.checked ?? typeVerifyEnabledVal),
            typeVerifyScope: (container.querySelector('input[name="set-type-verify-scope"]:checked')?.value === 'workers_and_coadmins') ? 'workers_and_coadmins' : 'workers_only',
            difficultTypo: Boolean(container.querySelector('#set-difficult-typo')?.checked ?? difficultTypoVal),
            currencySymbol: (currencyInput ? currencyInput.value.trim().substring(0, 3) : (wsCurrency || '$')),
            currencyCode: (currencyCodeSelect ? currencyCodeSelect.value.toUpperCase() : (wsCurrencyCode || 'USD')),
            currencyName: (currencyNameInput ? currencyNameInput.value.trim() : (wsCurrencyName || '')),
            country: (countrySelect ? countrySelect.value.trim() : (wsCountry || '')),
            countryCode: (countrySelect?.selectedOptions?.[0]?.getAttribute('data-code') || wsCountryCode || '').trim(),
            region: (regionInput ? regionInput.value.trim() : (wsRegion || '')),
            saleGeography: (saleGeoSelect ? saleGeoSelect.value : wsSaleGeo),
            name: (nameInput ? nameInput.value.trim() : (wsDisplayName || '')),
            tradeName: (tradeNameInput ? tradeNameInput.value.trim() : (wsTradeName || '')),
            industry: industrySelect ? industrySelect.value : (wsIndustry || 'General Trading'),
            tagline: (taglineInput ? taglineInput.value.trim() : (wsTagline || '')),
            website: (websiteInput ? websiteInput.value.trim() : (wsWebsite || '')),
            taxId: (taxIdInput ? taxIdInput.value.trim() : (wsTaxId || '')),
            email: (emailInput ? emailInput.value.trim() : (wsEmail || '')),
            phone: (phoneInput ? phoneInput.value.trim() : (wsPhone || '')),
            supportPhone: (supportPhoneInput ? supportPhoneInput.value.trim() : (wsSupportPhone || '')),
            address: (addressInput ? addressInput.value.trim() : (wsAddress || '')),
            shopName: (setShopName ? setShopName.value.trim() : (wsShopName || '')),
            endMessage: (setEndMsg ? setEndMsg.value.trim() : (wsEndMsg || '')),
            customerName: Boolean(setCustName?.checked),
            customerNumber: Boolean(setCustNum?.checked),
            logoUrl: (logoUrlInput ? logoUrlInput.value.trim() : (logoUrl || '')),
            bannerUrl: (bannerUrlInput ? bannerUrlInput.value.trim() : (bannerUrl || '')),
            hasLogoFile: Boolean(selectedWsLogoFile),
            hasBannerFile: Boolean(selectedWsBannerFile)
        });

        let savedSnapshot = captureFormState();

        function checkDirty() {
            const current = captureFormState();
            const isDirty = (
                current.enableVending !== savedSnapshot.enableVending ||
                current.dateFormat !== savedSnapshot.dateFormat ||
                current.typeVerifyEnabled !== savedSnapshot.typeVerifyEnabled ||
                current.typeVerifyScope !== savedSnapshot.typeVerifyScope ||
                current.difficultTypo !== savedSnapshot.difficultTypo ||
                current.currencySymbol !== savedSnapshot.currencySymbol ||
                current.currencyCode !== savedSnapshot.currencyCode ||
                current.currencyName !== savedSnapshot.currencyName ||
                current.country !== savedSnapshot.country ||
                current.region !== savedSnapshot.region ||
                current.saleGeography !== savedSnapshot.saleGeography ||
                current.name !== savedSnapshot.name ||
                current.tradeName !== savedSnapshot.tradeName ||
                current.industry !== savedSnapshot.industry ||
                current.tagline !== savedSnapshot.tagline ||
                current.website !== savedSnapshot.website ||
                current.taxId !== savedSnapshot.taxId ||
                current.email !== savedSnapshot.email ||
                current.phone !== savedSnapshot.phone ||
                current.supportPhone !== savedSnapshot.supportPhone ||
                current.address !== savedSnapshot.address ||
                current.shopName !== savedSnapshot.shopName ||
                current.endMessage !== savedSnapshot.endMessage ||
                current.customerName !== savedSnapshot.customerName ||
                current.customerNumber !== savedSnapshot.customerNumber ||
                current.logoUrl !== savedSnapshot.logoUrl ||
                current.bannerUrl !== savedSnapshot.bannerUrl ||
                current.hasLogoFile ||
                current.hasBannerFile
            );

            const allSaveBtns = getAllSaveButtons();
            allSaveBtns.forEach(btn => {
                if (isDirty) {
                    btn.removeAttribute('disabled');
                    btn.disabled = false;
                    btn.classList.add('btn-save-dirty');
                    btn.classList.remove('btn-save-clean', 'btn-disabled');
                    btn.style.setProperty('background', '#ffffff', 'important');
                    btn.style.setProperty('color', '#09090b', 'important');
                    btn.style.setProperty('border', '1.5px solid #475569', 'important');
                    btn.style.setProperty('opacity', '1', 'important');
                    btn.style.setProperty('cursor', 'pointer', 'important');
                    btn.style.setProperty('pointer-events', 'auto', 'important');
                    btn.style.setProperty('box-shadow', '0 2px 8px rgba(15, 23, 42, 0.08)', 'important');
                } else {
                    btn.setAttribute('disabled', 'true');
                    btn.disabled = true;
                    btn.classList.remove('btn-save-dirty');
                    btn.classList.add('btn-save-clean');
                    btn.style.setProperty('background', '#f8fafc', 'important');
                    btn.style.setProperty('color', '#94a3b8', 'important');
                    btn.style.setProperty('border', '1px solid #e2e8f0', 'important');
                    btn.style.setProperty('opacity', '0.7', 'important');
                    btn.style.setProperty('cursor', 'not-allowed', 'important');
                    btn.style.setProperty('pointer-events', 'none', 'important');
                    btn.style.setProperty('box-shadow', 'none', 'important');
                }
            });

            // Discard Buttons: only shown when changes occurred
            const allDiscardBtns = getAllDiscardButtons();
            allDiscardBtns.forEach(btn => {
                btn.style.display = isDirty ? 'inline-flex' : 'none';
                btn.disabled = !isDirty;
            });

            if (railUnsavedPill) {
                railUnsavedPill.style.display = isDirty ? 'inline-block' : 'none';
            }
            window.__settingsIsDirty = Boolean(isDirty);
            window._settingsHasUnsaved = () => Boolean(window.__settingsIsDirty);
        }

        // 3. Attach Form Event Listeners
        if (vendingInput && vendingLabel) {
            vendingInput.addEventListener('change', () => {
                const checked = vendingInput.checked;
                vendingLabel.textContent = checked ? 'ENABLED' : 'DISABLED';
                vendingLabel.style.color = checked ? '#18181B' : 'var(--text-muted)';
                checkDirty();
            });
        }

        if (dateFormatSelect) {
            dateFormatSelect.addEventListener('change', () => {
                updateDateFormatPreview(dateFormatSelect.value);
                checkDirty();
            });
        }

        if (btnUseCountryDateFmt && dateFormatSelect && isAdmin) {
            btnUseCountryDateFmt.addEventListener('click', () => {
                const selCountryCode = countrySelect?.selectedOptions?.[0]?.getAttribute('data-code') || wsCountryCode;
                const selCountryName = countrySelect?.value || wsCountry;
                const matched = COUNTRIES_LIST.find(c => c.code.toLowerCase() === String(selCountryCode).toLowerCase() || c.name.toLowerCase() === String(selCountryName).toLowerCase());
                const countryFmt = matched?.dateOrder || getDefaultDateFormatForCountry(selCountryCode || selCountryName);
                dateFormatSelect.value = countryFmt;
                updateDateFormatPreview(countryFmt);
                checkDirty();
            });
        }

        if (countrySelect && dateFormatCountryHint) {
            countrySelect.addEventListener('change', () => {
                const selCode = countrySelect.selectedOptions?.[0]?.getAttribute('data-code') || '';
                const selName = countrySelect.value || '';
                const matched = COUNTRIES_LIST.find(c => c.code.toLowerCase() === selCode.toLowerCase() || c.name.toLowerCase() === selName.toLowerCase());
                const countryFmt = matched?.dateOrder || getDefaultDateFormatForCountry(selCode || selName);
                dateFormatCountryHint.innerHTML = `Country default (${escapeHtml(selName)}): <strong style="color: #111827;">${countryFmt}</strong>`;
            });
        }

        const updateTicketPreview = () => {
            if (previewShopTitle) previewShopTitle.textContent = (setShopName?.value || wsShopName || 'STORE').toUpperCase();
            if (previewFooterNote) previewFooterNote.textContent = setEndMsg?.value || wsEndMsg || '';
            if (previewCustMeta) {
                let html = '';
                if (setCustName?.checked) html += '<div>Customer: Alex Rivera</div>';
                if (setCustNum?.checked) html += '<div>Phone: +1 555-0199</div>';
                previewCustMeta.innerHTML = html;
            }
        };

        if (setShopName) setShopName.addEventListener('input', () => { updateTicketPreview(); checkDirty(); });
        if (setEndMsg) setEndMsg.addEventListener('input', () => { updateTicketPreview(); checkDirty(); });
        if (setCustName) setCustName.addEventListener('change', () => { updateTicketPreview(); checkDirty(); });
        if (setCustNum) setCustNum.addEventListener('change', () => { updateTicketPreview(); checkDirty(); });

        const updateCurrencyPreview = () => {
            const sym = (currencyInput?.value || '$').trim().substring(0, 3) || '$';
            const code = (currencyCodeSelect?.value || 'EUR').toUpperCase();
            const countryName = countrySelect?.value || wsCountry || 'United Kingdom';
            const selectedOpt = countrySelect?.selectedOptions && countrySelect.selectedOptions[0];
            const flag = (selectedOpt && selectedOpt.getAttribute('data-flag')) || matchedCountry.flag || '';
            const regionVal = (regionInput?.value || '').trim() || 'Global';

            if (currencyPreview) {
                currencyPreview.textContent = `${flag} ${countryName} • ${code} (${sym}) 1,450.00`;
            }
            if (previewTicketTotal) previewTicketTotal.textContent = `${sym} 32.00`;
            if (heroLiveCurrency) heroLiveCurrency.textContent = `${code} (${sym})`;
            if (heroLiveCountry) {
                heroLiveCountry.innerHTML = `<span>${escapeHtml(flag)}</span> <span>${escapeHtml(countryName)}</span>`;
            }
            if (heroLiveRegion) {
                heroLiveRegion.textContent = regionVal;
            }
            if (heroLiveGeo && saleGeoSelect) {
                heroLiveGeo.textContent = saleGeoSelect.value === 'MULTI_COUNTRY' ? 'Multi Country' : 'Single Country';
            }
        };

        if (countrySelect) {
            countrySelect.addEventListener('change', () => {
                updateCurrencyPreview();
                checkDirty();
            });
        }

        if (regionInput) {
            regionInput.addEventListener('input', () => {
                updateCurrencyPreview();
                checkDirty();
            });
        }
        if (saleGeoSelect) {
            saleGeoSelect.addEventListener('change', () => {
                updateCurrencyPreview();
                checkDirty();
            });
        }

        if (currencyCodeSelect) {
            currencyCodeSelect.addEventListener('change', (e) => {
                const opt = e.target.selectedOptions && e.target.selectedOptions[0];
                if (opt) {
                    const cName = opt.getAttribute('data-name');
                    const cSym = opt.getAttribute('data-symbol');
                    if (cName && currencyNameInput) currencyNameInput.value = cName;
                    if (cSym && currencyInput) currencyInput.value = cSym.substring(0, 3);
                }
                updateCurrencyPreview();
                checkDirty();
            });
        }

        if (currencyNameInput) {
            currencyNameInput.addEventListener('input', () => {
                checkDirty();
            });
        }

        if (currencyInput) {
            currencyInput.addEventListener('input', (e) => {
                if (e.target.value.length > 3) {
                    e.target.value = e.target.value.substring(0, 3);
                }
                updateCurrencyPreview();
                checkDirty();
            });
        }

        if (btnFindCurrency) {
            btnFindCurrency.addEventListener('click', () => {
                openCurrencyPickerModal(currencyInput?.value || '$', (selectedSymbol, code, name) => {
                    const cleanSymbol = selectedSymbol.substring(0, 3);
                    if (currencyInput) currencyInput.value = cleanSymbol;
                    if (currencyCodeSelect && code) currencyCodeSelect.value = code;
                    if (currencyNameInput && name) currencyNameInput.value = name;
                    updateCurrencyPreview();
                    checkDirty();
                    showAlert.success(`Currency selected: ${name} (${cleanSymbol})`);
                });
            });
        }

        container.querySelectorAll('.btn-currency-quick').forEach(btn => {
            btn.addEventListener('click', () => {
                const sym = (btn.getAttribute('data-symbol') || '$').substring(0, 3);
                const code = btn.getAttribute('data-code');
                const name = btn.getAttribute('data-name');
                if (currencyInput) currencyInput.value = sym;
                if (currencyCodeSelect && code) currencyCodeSelect.value = code;
                if (currencyNameInput && name) currencyNameInput.value = name;
                updateCurrencyPreview();
                checkDirty();
            });
        });

        // Copy Workspace ID in Settings
        container.querySelector('#btn-copy-settings-ws-id')?.addEventListener('click', () => {
            if (navigator.clipboard && wsIdText) {
                navigator.clipboard.writeText(wsIdText);
                showAlert.success("Workspace ID copied to clipboard!");
            }
        });

        // =============================================================
        // LOGO & BANNER MEDIA CONTROLS & LIVE HERO PREVIEW SYNC
        // =============================================================
        const updateLogoDisplay = (srcUrl) => {
            if (srcUrl) {
                if (logoPreviewImg) {
                    logoPreviewImg.src = srcUrl;
                    logoPreviewImg.style.display = 'block';
                }
                if (logoPlaceholder) logoPlaceholder.style.display = 'none';
                if (btnClearLogo) btnClearLogo.style.display = 'inline-flex';

                if (heroLiveLogoImg) {
                    heroLiveLogoImg.src = srcUrl;
                    heroLiveLogoImg.style.display = 'block';
                }
                if (heroLiveLogoFallback) heroLiveLogoFallback.style.display = 'none';
            } else {
                if (logoPreviewImg) {
                    logoPreviewImg.src = '';
                    logoPreviewImg.style.display = 'none';
                }
                if (logoPlaceholder) {
                    logoPlaceholder.style.display = 'flex';
                    const curName = (container.querySelector('#set-name')?.value || wsDisplayName || 'W').trim();
                    logoPlaceholder.textContent = (curName.charAt(0) || 'W').toUpperCase();
                }
                if (btnClearLogo) btnClearLogo.style.display = 'none';

                if (heroLiveLogoImg) {
                    heroLiveLogoImg.src = '';
                    heroLiveLogoImg.style.display = 'none';
                }
                if (heroLiveLogoFallback) {
                    heroLiveLogoFallback.style.display = 'flex';
                    const curName = (container.querySelector('#set-name')?.value || wsDisplayName || 'W').trim();
                    heroLiveLogoFallback.textContent = (curName.charAt(0) || 'W').toUpperCase();
                }
            }
        };

        const handleLogoFile = (file) => {
            if (!file) return;
            if (!file.type.startsWith('image/')) {
                showAlert.error("Please choose a valid image file (PNG, JPG, WEBP, or SVG).");
                return;
            }
            if (file.size > 5 * 1024 * 1024) {
                showAlert.warning("Logo image exceeds 5MB. Please choose a smaller image.");
                return;
            }
            if (logoFileInput) logoFileInput.value = '';
            openImageCropModal({
                file,
                mode: 'logo',
                title: 'Adjust Workspace Logo',
                onConfirm: ({ file: croppedFile, dataUrl }) => {
                    selectedWsLogoFile = croppedFile;
                    updateLogoDisplay(dataUrl);
                    if (logoUrlInput) logoUrlInput.value = dataUrl;
                    checkDirty();
                }
            });
        };

        btnUploadLogo?.addEventListener('click', () => logoFileInput?.click());
        logoDropzone?.addEventListener('click', () => logoFileInput?.click());

        logoFileInput?.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) handleLogoFile(file);
        });

        logoUrlInput?.addEventListener('input', (e) => {
            selectedWsLogoFile = null;
            const urlVal = e.target.value.trim();
            updateLogoDisplay(urlVal);
            checkDirty();
        });

        btnClearLogo?.addEventListener('click', (e) => {
            e.stopPropagation();
            selectedWsLogoFile = null;
            if (logoFileInput) logoFileInput.value = '';
            if (logoUrlInput) logoUrlInput.value = '';
            updateLogoDisplay('');
            checkDirty();
        });

        const updateBannerDisplay = (bannerSrc) => {
            if (bannerSrc) {
                if (bannerDropzone) {
                    bannerDropzone.style.background = `url('${bannerSrc}') center/cover no-repeat, #18181b`;
                }
                if (heroBrandCard) {
                    heroBrandCard.style.background = `url('${bannerSrc}') center/cover no-repeat, #18181b`;
                }
                if (btnClearBanner) btnClearBanner.style.display = 'inline-flex';
            } else {
                if (bannerDropzone) {
                    bannerDropzone.style.background = 'linear-gradient(135deg, #18181b 0%, #27272a 100%)';
                }
                if (heroBrandCard) {
                    heroBrandCard.style.background = 'linear-gradient(135deg, #09090b 0%, #18181b 50%, #27272a 100%)';
                }
                if (btnClearBanner) btnClearBanner.style.display = 'none';
            }
        };

        const handleBannerFile = (file) => {
            if (!file) return;
            if (!file.type.startsWith('image/')) {
                showAlert.error("Please choose a valid image file (PNG, JPG, WEBP).");
                return;
            }
            if (file.size > 8 * 1024 * 1024) {
                showAlert.warning("Banner image exceeds 8MB. Please choose a smaller image.");
                return;
            }
            if (bannerFileInput) bannerFileInput.value = '';
            openImageCropModal({
                file,
                mode: 'banner',
                title: 'Adjust Workspace Banner',
                onConfirm: ({ file: croppedFile, dataUrl }) => {
                    selectedWsBannerFile = croppedFile;
                    updateBannerDisplay(dataUrl);
                    if (bannerUrlInput) bannerUrlInput.value = dataUrl;
                    checkDirty();
                }
            });
        };

        btnUploadBanner?.addEventListener('click', () => bannerFileInput?.click());
        bannerDropzone?.addEventListener('click', () => bannerFileInput?.click());

        bannerFileInput?.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) handleBannerFile(file);
        });

        bannerUrlInput?.addEventListener('input', (e) => {
            selectedWsBannerFile = null;
            const urlVal = e.target.value.trim();
            updateBannerDisplay(urlVal);
            checkDirty();
        });

        btnClearBanner?.addEventListener('click', (e) => {
            e.stopPropagation();
            selectedWsBannerFile = null;
            if (bannerFileInput) bannerFileInput.value = '';
            if (bannerUrlInput) bannerUrlInput.value = '';
            updateBannerDisplay('');
            checkDirty();
        });

        // Open Internet Banner Preset Modal
        const triggerBannerModal = () => {
            openBannerPickerModal(bannerUrlInput?.value || bannerUrl, (chosenUrl) => {
                selectedWsBannerFile = null;
                if (bannerUrlInput) bannerUrlInput.value = chosenUrl;
                updateBannerDisplay(chosenUrl);
                checkDirty();
                showAlert.success("Workspace cover banner updated!");
            });
        };

        btnPickInternetBanner?.addEventListener('click', triggerBannerModal);
        btnHeroChangeBanner?.addEventListener('click', triggerBannerModal);

        // Open Premium Banners Picker Modal (Small Business, Large Business, and Max Business)
        // Applies draft preview immediately and persists on Save Settings, just like normal banners.
        container.querySelector('#btn-pick-premium-banner')?.addEventListener('click', () => {
            if (!isPremiumTier) return;
            const existing = document.getElementById('settings-premium-banner-modal');
            if (existing) existing.remove();

            const currentDraft = (bannerUrlInput?.value || bannerUrl || '').trim();
            const overlay = document.createElement('div');
            overlay.id = 'settings-premium-banner-modal';
            overlay.style.cssText = 'position:fixed; inset:0; z-index:100030; background:rgba(15,23,42,0.52); backdrop-filter:blur(8px); display:flex; align-items:center; justify-content:center; padding:1.25rem;';
            overlay.innerHTML = `
                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:18px; max-width:720px; width:100%; padding:1.5rem; box-shadow:0 24px 64px rgba(15,23,42,0.22); color:#09090b;">
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:1rem; margin-bottom:1rem;">
                        <div>
                            <h3 style="margin:0; font-size:1.1rem; font-weight:800; color:#09090b;">Premium Banners</h3>
                            <p style="margin:0.2rem 0 0; font-size:0.8rem; color:#64748b;">Select a banner to preview, then click Save Settings to apply across all platforms.</p>
                        </div>
                        <button type="button" id="spb-close" aria-label="Close" style="width:34px; height:34px; border-radius:50%; border:1px solid #e2e8f0; background:#f8fafc; color:#09090b; font-size:1.1rem; line-height:1; cursor:pointer;">&times;</button>
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:0.85rem;">
                        ${MAX_DESIGNER_WALLPAPERS.map((wp) => {
                const isSel = currentDraft === wp.url;
                return `
                                <button type="button" data-spb-url="${escapeHtml(wp.url)}" style="padding:0; text-align:left; border-radius:12px; overflow:hidden; cursor:pointer; background:#ffffff; border:${isSel ? '2px solid #d97706' : '1px solid #e2e8f0'}; transition:border-color 0.15s ease;">
                                    <img src="${escapeHtml(wp.url)}" alt="${escapeHtml(wp.label)}" style="width:100%; height:98px; object-fit:cover; display:block;">
                                    <div style="padding:0.6rem 0.75rem;">
                                        <div style="font-size:0.8rem; font-weight:700; color:#09090b;">${escapeHtml(wp.label)}</div>
                                        <div style="font-size:0.7rem; color:#64748b; margin-top:2px;">${escapeHtml(wp.subtitle)}</div>
                                    </div>
                                </button>
                            `;
            }).join('')}
                    </div>
                </div>
            `;
            document.body.appendChild(overlay);

            overlay.querySelector('#spb-close')?.addEventListener('click', () => overlay.remove());
            overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
            overlay.querySelectorAll('[data-spb-url]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    const chosenUrl = btn.getAttribute('data-spb-url') || '';
                    if (!chosenUrl) return;
                    selectedWsBannerFile = null;
                    if (bannerUrlInput) bannerUrlInput.value = chosenUrl;
                    updateBannerDisplay(chosenUrl);
                    checkDirty();
                    overlay.remove();
                    showAlert.success('Banner selected. Click Save Settings to apply.');
                });
            });
        });

        // Live Brand Title, Tagline, Industry, and Email Sync
        nameInput?.addEventListener('input', (e) => {
            const val = e.target.value.trim() || 'Workspace';
            const heroTitle = container.querySelector('#hero-live-title');
            if (heroTitle) heroTitle.textContent = val;
            if (!logoUrlInput?.value) {
                if (logoPlaceholder) logoPlaceholder.textContent = (val.charAt(0) || 'W').toUpperCase();
                if (heroLiveLogoFallback) heroLiveLogoFallback.textContent = (val.charAt(0) || 'W').toUpperCase();
            }
            checkDirty();
        });

        taglineInput?.addEventListener('input', (e) => {
            const val = e.target.value.trim() || 'Build • Manage • Sell • Scale Together';
            const heroTag = container.querySelector('#hero-live-tagline');
            if (heroTag) heroTag.textContent = val;
            checkDirty();
        });

        industrySelect?.addEventListener('change', (e) => {
            const val = e.target.value || 'General Commercial';
            const heroInd = container.querySelector('#hero-live-industry-pill');
            if (heroInd) heroInd.textContent = val;
            checkDirty();
        });

        emailInput?.addEventListener('input', (e) => {
            const val = e.target.value.trim() || '';
            const heroEmail = container.querySelector('#hero-live-email');
            if (heroEmail) heroEmail.textContent = val;
            checkDirty();
        });

        [tradeNameInput, websiteInput, taxIdInput, phoneInput, supportPhoneInput, addressInput].forEach(inp => {
            inp?.addEventListener('input', checkDirty);
        });

        // Unified Discard Handler with Modal Safety
        const performDiscard = async () => {
            const confirmed = await showAlert.confirmDiscard("Discard all unsaved edits? All changes since your last save will be reverted.");
            if (!confirmed) return;

            selectedWsLogoFile = null;
            selectedWsBannerFile = null;
            if (nameInput) nameInput.value = savedSnapshot.name;
            if (tradeNameInput) tradeNameInput.value = savedSnapshot.tradeName;
            if (industrySelect) industrySelect.value = savedSnapshot.industry;
            if (taglineInput) taglineInput.value = savedSnapshot.tagline;
            if (websiteInput) websiteInput.value = savedSnapshot.website;
            if (taxIdInput) taxIdInput.value = savedSnapshot.taxId;
            if (emailInput) emailInput.value = savedSnapshot.email;
            if (phoneInput) phoneInput.value = savedSnapshot.phone;
            if (supportPhoneInput) supportPhoneInput.value = savedSnapshot.supportPhone;
            if (addressInput) addressInput.value = savedSnapshot.address;
            if (setShopName) setShopName.value = savedSnapshot.shopName;
            if (setEndMsg) setEndMsg.value = savedSnapshot.endMessage;
            if (setCustName) setCustName.checked = savedSnapshot.customerName;
            if (setCustNum) setCustNum.checked = savedSnapshot.customerNumber;

            if (countrySelect && savedSnapshot.country) countrySelect.value = savedSnapshot.country;
            if (regionInput) regionInput.value = savedSnapshot.region || '';
            if (saleGeoSelect) saleGeoSelect.value = savedSnapshot.saleGeography || 'SINGLE_COUNTRY';
            if (currencyCodeSelect && savedSnapshot.currencyCode) currencyCodeSelect.value = savedSnapshot.currencyCode;
            if (currencyNameInput) currencyNameInput.value = savedSnapshot.currencyName || '';

            if (logoFileInput) logoFileInput.value = '';
            if (logoUrlInput) logoUrlInput.value = savedSnapshot.logoUrl || '';
            updateLogoDisplay(savedSnapshot.logoUrl || '');

            if (bannerFileInput) bannerFileInput.value = '';
            if (bannerUrlInput) bannerUrlInput.value = savedSnapshot.bannerUrl || '';
            updateBannerDisplay(savedSnapshot.bannerUrl || '');

            if (currencyInput) currencyInput.value = savedSnapshot.currencySymbol;
            if (vendingInput) vendingInput.checked = savedSnapshot.enableVending;
            if (vendingLabel) {
                vendingLabel.textContent = savedSnapshot.enableVending ? 'ENABLED' : 'DISABLED';
                vendingLabel.style.color = savedSnapshot.enableVending ? '#18181B' : 'var(--text-muted)';
            }
            if (dateFormatSelect && savedSnapshot.dateFormat) {
                dateFormatSelect.value = savedSnapshot.dateFormat;
                updateDateFormatPreview(savedSnapshot.dateFormat);
            }
            updateCurrencyPreview(savedSnapshot.currencySymbol);
            updateTicketPreview();

            const heroTitle = container.querySelector('#hero-live-title');
            if (heroTitle) heroTitle.textContent = savedSnapshot.name;
            const heroTag = container.querySelector('#hero-live-tagline');
            if (heroTag) heroTag.textContent = savedSnapshot.tagline;
            const heroInd = container.querySelector('#hero-live-industry-pill');
            if (heroInd) heroInd.textContent = savedSnapshot.industry;
            const heroEmail = container.querySelector('#hero-live-email');
            if (heroEmail) heroEmail.textContent = savedSnapshot.email;

            checkDirty();
            showAlert.info("Changes discarded. Reverted to previously saved settings.");
        };

        getAllDiscardButtons().forEach(btn => {
            btn.addEventListener('click', performDiscard);
        });

        // Unified Save Handler
        const performSave = async () => {
            let finalLogoUrl = (logoUrlInput?.value || '').trim();
            let finalBannerUrl = (bannerUrlInput?.value || '').trim();

            const saveBtns = getAllSaveButtons();
            saveBtns.forEach(btn => {
                btn.disabled = true;
                btn.innerHTML = `<span class="spinner-sm" style="display:inline-block; margin-right:6px;"></span> Saving...`;
            });

            if (selectedWsLogoFile) {
                saveBtns.forEach(btn => {
                    btn.innerHTML = `<span class="spinner-sm" style="display:inline-block; margin-right:6px;"></span> Uploading Logo...`;
                });
                try {
                    if (isMock) {
                        finalLogoUrl = await new Promise((resolve) => {
                            const reader = new FileReader();
                            reader.onload = (e) => resolve(e.target.result);
                            reader.readAsDataURL(selectedWsLogoFile);
                        });
                    } else {
                        finalLogoUrl = await storageService.uploadImage(selectedWsLogoFile, workspaceId);
                    }
                } catch (uploadErr) {
                    console.warn("Storage logo upload failed:", uploadErr);
                    showAlert.warning("Logo upload had an issue. Saving local URL instead.");
                }
            }

            if (selectedWsBannerFile) {
                saveBtns.forEach(btn => {
                    btn.innerHTML = `<span class="spinner-sm" style="display:inline-block; margin-right:6px;"></span> Uploading Banner...`;
                });
                try {
                    if (isMock) {
                        finalBannerUrl = await new Promise((resolve) => {
                            const reader = new FileReader();
                            reader.onload = (e) => resolve(e.target.result);
                            reader.readAsDataURL(selectedWsBannerFile);
                        });
                    } else {
                        finalBannerUrl = await storageService.uploadImage(selectedWsBannerFile, workspaceId);
                    }
                } catch (uploadErr) {
                    console.warn("Storage banner upload failed:", uploadErr);
                    showAlert.warning("Banner upload had an issue. Saving local URL instead.");
                }
            }

            const chosenCountry = (countrySelect?.value || wsCountry || 'United Kingdom').trim();
            const chosenCountryCode = countrySelect?.selectedOptions?.[0]?.getAttribute('data-code') || wsCountryCode || 'GB';
            const chosenRegion = (regionInput?.value || wsRegion || '').trim();
            const chosenSaleGeo = (saleGeoSelect?.value === 'MULTI_COUNTRY') ? 'MULTI_COUNTRY' : 'SINGLE_COUNTRY';
            const chosenCurrencyCode = (currencyCodeSelect?.value || wsCurrencyCode || 'USD').toUpperCase();
            const chosenCurrencyName = (currencyNameInput?.value || wsCurrencyName || 'US Dollar').trim();

            const updatedPayload = {
                enableVending: Boolean(vendingInput?.checked),
                dateFormat: (dateFormatSelect?.value || activeDateFormat || 'DD-MM-YYYY'),
                typeVerifyEnabled: Boolean(container.querySelector('#set-type-verify-enabled')?.checked ?? typeVerifyEnabledVal),
                typeVerifyScope: (container.querySelector('input[name="set-type-verify-scope"]:checked')?.value === 'workers_and_coadmins') ? 'workers_and_coadmins' : 'workers_only',
                currency: (currencyInput?.value || '$').trim().substring(0, 3) || '$',
                currencySymbol: (currencyInput?.value || '$').trim().substring(0, 3) || '$',
                currencyCode: chosenCurrencyCode,
                currencyName: chosenCurrencyName,
                country: chosenCountry,
                countryCode: chosenCountryCode,
                countryName: chosenCountry,
                operatedCountry: chosenCountry,
                region: chosenRegion,
                saleGeography: chosenSaleGeo,
                name: (nameInput?.value || '').trim(),
                tradeName: (tradeNameInput?.value || nameInput?.value || '').trim(),
                industry: industrySelect?.value || 'General Trading',
                tagline: (taglineInput?.value || '').trim(),
                description: (taglineInput?.value || '').trim(),
                website: (websiteInput?.value || '').trim(),
                taxId: (taxIdInput?.value || '').trim(),
                email: (emailInput?.value || '').trim(),
                phone: (phoneInput?.value || '').trim(),
                supportPhone: (supportPhoneInput?.value || '').trim(),
                address: (addressInput?.value || '').trim(),
                shopName: (setShopName?.value || tradeNameInput?.value || nameInput?.value || '').trim(),
                endMessage: (setEndMsg?.value || '').trim(),
                customerName: Boolean(setCustName?.checked),
                customerNumber: Boolean(setCustNum?.checked),
                logoUrl: finalLogoUrl,
                bannerUrl: finalBannerUrl
            };

            const resetSaveButtons = () => {
                saveBtns.forEach(btn => {
                    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg><span class="btn-save-label">Save Settings</span><span id="header-unsaved-dot" style="display:none; width:8px; height:8px; border-radius:50%; background:#18181b; border:1px solid #E4E4E7;"></span>`;
                });
            };

            try {
                const settingsSvc = getSettingsService(workspaceId);
                await settingsSvc.saveWorkspaceSettings(updatedPayload);


                // Cache in localStorage so local demo & offline always work flawlessly
                try {
                    localStorage.setItem('pricelister_mock_settings', JSON.stringify(updatedPayload));
                    localStorage.setItem('pricelister_offline_settings_' + workspaceId, JSON.stringify(updatedPayload));
                } catch (storeErr) {
                    console.warn("Local cache save notice:", storeErr);
                }

                currentSettings = { ...currentSettings, ...updatedPayload };
                saveSecurityPolicyLocal(workspaceId, {
                    typeVerifyEnabled: updatedPayload.typeVerifyEnabled,
                    typeVerifyScope: updatedPayload.typeVerifyScope,
                    difficultTypo: updatedPayload.difficultTypo
                });

                // Collect ONLY actual changed fields after Save — record ONE single card holding every change
                const changeLines = [];
                const pushTextDiff = (label, before, after) => {
                    const b = String(before || '').trim();
                    const a = String(after || '').trim();
                    if (b !== a) changeLines.push(`${label}: ${b ? `"${b}" → ` : ''}"${a || 'Cleared'}"`);
                };

                pushTextDiff('Trade Name', savedSnapshot.tradeName, updatedPayload.tradeName);
                pushTextDiff('Workspace Name', savedSnapshot.name, updatedPayload.name);
                pushTextDiff('Industry', savedSnapshot.industry, updatedPayload.industry);
                pushTextDiff('Tagline', savedSnapshot.tagline, updatedPayload.tagline);
                pushTextDiff('Website', savedSnapshot.website, updatedPayload.website);
                pushTextDiff('Tax ID', savedSnapshot.taxId, updatedPayload.taxId);
                pushTextDiff('Email', savedSnapshot.email, updatedPayload.email);
                pushTextDiff('Phone', savedSnapshot.phone, updatedPayload.phone);
                pushTextDiff('Support Phone', savedSnapshot.supportPhone, updatedPayload.supportPhone);
                pushTextDiff('Address', savedSnapshot.address, updatedPayload.address);
                pushTextDiff('Country', savedSnapshot.country, updatedPayload.country);
                pushTextDiff('Region', savedSnapshot.region, updatedPayload.region);
                if ((savedSnapshot.saleGeography || '') !== (updatedPayload.saleGeography || '')) {
                    changeLines.push(`Geography: ${updatedPayload.saleGeography === 'MULTI_COUNTRY' ? 'Multi-Country' : 'Single Country'}`);
                }
                if ((savedSnapshot.currencyCode || '') !== (updatedPayload.currencyCode || '') || (savedSnapshot.currencySymbol || '') !== (updatedPayload.currencySymbol || '')) {
                    changeLines.push(`Currency: ${savedSnapshot.currencyCode || ''} (${savedSnapshot.currencySymbol || ''}) → ${updatedPayload.currencyCode || ''} (${updatedPayload.currencySymbol || ''})`);
                }
                if ((savedSnapshot.dateFormat || '') !== (updatedPayload.dateFormat || '')) {
                    changeLines.push(`Date Format: ${savedSnapshot.dateFormat || 'DMY'} → ${updatedPayload.dateFormat || 'DMY'}`);
                }
                if (Boolean(savedSnapshot.enableVending) !== Boolean(updatedPayload.enableVending)) {
                    changeLines.push(`Vending Mode: ${updatedPayload.enableVending ? 'ENABLED' : 'DISABLED'}`);
                }
                if (Boolean(savedSnapshot.typeVerifyEnabled) !== Boolean(updatedPayload.typeVerifyEnabled)) {
                    changeLines.push(`Type Verify for Deletion: ${updatedPayload.typeVerifyEnabled ? 'ENABLED' : 'DISABLED'}`);
                }
                if ((savedSnapshot.typeVerifyScope || 'workers_only') !== (updatedPayload.typeVerifyScope || 'workers_only')) {
                    changeLines.push(`Type Verify Scope: ${updatedPayload.typeVerifyScope === 'workers_and_coadmins' ? 'Workers & Co-Admins' : 'Workers Only'}`);
                }
                if (Boolean(savedSnapshot.difficultTypo) !== Boolean(updatedPayload.difficultTypo)) {
                    changeLines.push(`Difficult Typo: ${updatedPayload.difficultTypo ? 'ON' : 'OFF'}`);
                }
                pushTextDiff('Receipt Shop Name', savedSnapshot.shopName, updatedPayload.shopName);
                if ((savedSnapshot.endMessage || '').trim() !== (updatedPayload.endMessage || '').trim()) {
                    changeLines.push('Updated receipt footer message');
                }
                if (savedSnapshot.customerName !== undefined && Boolean(savedSnapshot.customerName) !== Boolean(updatedPayload.customerName)) {
                    changeLines.push(`Show Customer Name on Receipt: ${updatedPayload.customerName ? 'ON' : 'OFF'}`);
                }
                if (savedSnapshot.customerNumber !== undefined && Boolean(savedSnapshot.customerNumber) !== Boolean(updatedPayload.customerNumber)) {
                    changeLines.push(`Show Customer Phone on Receipt: ${updatedPayload.customerNumber ? 'ON' : 'OFF'}`);
                }
                if ((savedSnapshot.bannerUrl || '') !== (updatedPayload.bannerUrl || '')) {
                    changeLines.push(!updatedPayload.bannerUrl ? 'Removed workspace banner' : (!savedSnapshot.bannerUrl ? 'New banner' : 'Updated banner'));
                }
                if ((savedSnapshot.logoUrl || '') !== (updatedPayload.logoUrl || '')) {
                    changeLines.push(!updatedPayload.logoUrl ? 'Removed workspace logo' : (!savedSnapshot.logoUrl ? 'New logo' : 'Updated logo'));
                }

                // Only write an audit card when at least one real change occurred
                if (changeLines.length > 0) {
                    const summaryTitle = changeLines.length === 1
                        ? changeLines[0].split(':')[0].trim()
                        : `Updated workspace settings (${changeLines.length} changes)`;
                    recordAuditLog(workspaceId, {
                        action: summaryTitle,
                        category: 'Settings',
                        details: changeLines.join('\n'),
                        currentUser
                    }).catch(() => { });
                    if (typeof refreshAuditTreeUi === 'function') {
                        refreshAuditTreeUi(false).catch(() => { });
                    }
                }
                if (window.__activeWorkspace) {
                    window.__activeWorkspace.bannerUrl = finalBannerUrl;
                }
                if (finalBannerUrl) {
                    saveMaxCustomWallpaper(workspaceId, finalBannerUrl);
                } else {
                    saveMaxCustomWallpaper(workspaceId, '');
                }
                selectedWsLogoFile = null;
                selectedWsBannerFile = null;

                savedSnapshot = captureFormState();
                checkDirty();

                // Live update sidebar logo if present
                const sidebarLogo = document.querySelector('#sidebar-workspace-logo');
                if (sidebarLogo && finalLogoUrl) {
                    sidebarLogo.src = finalLogoUrl;
                }

                showAlert.success("Workspace credentials, banner & settings saved successfully!");
            } catch (err) {
                console.error("Save settings error:", err);
                showAlert.error("Failed to save settings: " + (err.message || 'Unknown error'));
            } finally {
                resetSaveButtons();
                checkDirty();
            }
        };

        getAllSaveButtons().forEach(btn => {
            btn.addEventListener('click', performSave);
        });

        // Initial evaluation ensures Save Changes is strictly disabled until actual modifications happen
        checkDirty();

        // Data Management Buttons
        container.querySelector('#btn-settings-market-inserter')?.addEventListener('click', () => {
            window.location.hash = '#/market-inserter';
        });
        container.querySelector('#btn-settings-headers-template')?.addEventListener('click', () => {
            try { downloadHeadersOnlyTemplate(); } catch (e) { console.warn("Template download notice:", e); }
        });
        container.querySelector('#btn-settings-sample-template')?.addEventListener('click', () => {
            try { downloadExampleDataTemplate(); } catch (e) { console.warn("Template download notice:", e); }
        });
        container.querySelector('#btn-settings-import-excel')?.addEventListener('click', () => {
            try {
                openExcelImportModal(workspaceId, () => showAlert.success("Spreadsheet data successfully imported!"));
            } catch (e) { console.warn("Import modal notice:", e); }
        });

        container.querySelector('#btn-settings-import-sqlite')?.addEventListener('click', () => {
            try {
                openSqliteBackupImportModal(workspaceId);
            } catch (e) { console.warn("SQLite backup modal notice:", e); }
        });
        container.querySelector('#btn-settings-export-data')?.addEventListener('click', () => {
            try {
                openExportModal(workspaceId, { workspaceInfo: wsData });
            } catch (e) { console.warn("Export modal notice:", e); }
        });

        // Security Layer: Type Verify Toggle & Scope (Admin Only)
        const typeVerifyToggle = container.querySelector('#set-type-verify-enabled');
        const typeVerifyStatusText = container.querySelector('#type-verify-status-text');
        const typeVerifyScopeWrap = container.querySelector('#type-verify-scope-wrap');
        const scopeRadios = container.querySelectorAll('input[name="set-type-verify-scope"]');
        const lblWorkers = container.querySelector('#lbl-scope-workers');
        const lblBoth = container.querySelector('#lbl-scope-both');

        const syncSecurityPolicyUi = (enabled, scope) => {
            if (typeVerifyStatusText) {
                typeVerifyStatusText.textContent = enabled ? 'ENABLED' : 'DISABLED';
                typeVerifyStatusText.style.color = enabled ? '#111827' : '#64748B';
            }
            if (typeVerifyScopeWrap) typeVerifyScopeWrap.style.display = enabled ? 'grid' : 'none';
            if (lblWorkers) {
                lblWorkers.style.borderColor = scope === 'workers_only' ? '#52525B' : '#E5E7EB';
                lblWorkers.style.background = scope === 'workers_only' ? '#F8FAFC' : '#FFFFFF';
            }
            if (lblBoth) {
                lblBoth.style.borderColor = scope === 'workers_and_coadmins' ? '#52525B' : '#E5E7EB';
                lblBoth.style.background = scope === 'workers_and_coadmins' ? '#F8FAFC' : '#FFFFFF';
            }
        };

        if (isAdmin && typeVerifyToggle) {
            typeVerifyToggle.addEventListener('change', () => {
                const enabled = Boolean(typeVerifyToggle.checked);
                const scope = container.querySelector('input[name="set-type-verify-scope"]:checked')?.value || 'workers_only';
                syncSecurityPolicyUi(enabled, scope);
                checkDirty();
            });

            scopeRadios.forEach((r) => {
                r.addEventListener('change', () => {
                    const enabled = Boolean(typeVerifyToggle.checked);
                    const scope = r.value === 'workers_and_coadmins' ? 'workers_and_coadmins' : 'workers_only';
                    syncSecurityPolicyUi(enabled, scope);
                    checkDirty();
                });
            });
        }

        const difficultTypoToggle = container.querySelector('#set-difficult-typo');
        const difficultTypoText = container.querySelector('#difficult-typo-status-text');
        if (isAdmin && difficultTypoToggle) {
            difficultTypoToggle.addEventListener('change', () => {
                const on = Boolean(difficultTypoToggle.checked);
                if (difficultTypoText) {
                    difficultTypoText.textContent = on ? 'ON' : 'OFF';
                    difficultTypoText.style.color = on ? '#1D4ED8' : '#64748B';
                }
                checkDirty();
            });
        }

        // Historical Audit Trail Tree Loader (Admin Only)
        let cachedAuditLogs = [];
        const auditTreeContainer = container.querySelector('#audit-trail-tree-container');
        const auditSearchInput = container.querySelector('#audit-tree-search');
        const auditCategorySelect = container.querySelector('#audit-tree-category');

        const drawAuditTree = () => {
            if (!auditTreeContainer) return;
            auditTreeContainer.innerHTML = renderAuditTrailTreeHtml(cachedAuditLogs, {
                filterCategory: auditCategorySelect?.value || 'all',
                searchQuery: auditSearchInput?.value || ''
            });
        };

        async function refreshAuditTreeUi(syncRemote = true) {
            if (!isAdmin || !auditTreeContainer) return;
            cachedAuditLogs = await getAuditLogs(workspaceId, { syncRemote });
            drawAuditTree();
        }

        if (isAdmin && auditTreeContainer) {
            refreshAuditTreeUi(true).catch(() => { });
            auditSearchInput?.addEventListener('input', drawAuditTree);
            auditCategorySelect?.addEventListener('change', drawAuditTree);
            container.querySelector('#btn-refresh-audit-tree')?.addEventListener('click', () => refreshAuditTreeUi(true));
        }

        // Delete Workspace Handler (Admin Only — Strict 2-Level Verification)
        container.querySelector('#btn-delete-workspace')?.addEventListener('click', async () => {
            if (!isAdmin) {
                showAlert.error('Only the workspace Admin can delete this workspace.');
                return;
            }
            const btnDel = container.querySelector('#btn-delete-workspace');
            try {
                btnDel.disabled = true;
                btnDel.textContent = 'Checking active workers...';

                const members = await firestoreService.getWorkspaceMembers(workspaceId).catch(() => []);
                const activeOthers = members.filter(m => {
                    const mEmail = (m.email || '').toLowerCase();
                    const isSelf = mEmail === (currentUser.email || '').toLowerCase() || m.workerUid === currentUser.uid;
                    return !isSelf;
                });

                if (activeOthers.length > 0) {
                    showAlert.error(`Cannot delete workspace. Remove all active workers (${activeOthers.length} active member(s) remaining) before deleting.`);
                    btnDel.disabled = false;
                    btnDel.textContent = 'Delete Entire Workspace';
                    return;
                }

                // Compute real PriceLister asset counts for the final confirmation warning
                const productsCount = (getRepoCache(`${workspaceId}:Products`) || []).length;
                const invoicesCount = (getRepoCache(`${workspaceId}:Invoices`) || []).length + (getRepoCache(`${workspaceId}:BusinessInvoices`) || []).length;
                const categoriesCount = (getRepoCache(`${workspaceId}:Categories`) || []).length;
                const contactsCount = (getRepoCache(`${workspaceId}:ClientProfiles`) || []).length + (getRepoCache(`${workspaceId}:BusinessProfiles`) || []).length;
                const wsDisplayName = currentSettings.tradeName || currentSettings.name || wsData.name || 'Workspace';

                const confirmed = await confirmWorkspaceDeleteTwoStep({
                    workspaceId,
                    currentUser,
                    workspaceName: wsDisplayName,
                    productsCount,
                    invoicesCount,
                    categoriesCount,
                    contactsCount,
                    membersCount: activeOthers.length
                });

                if (!confirmed) {
                    btnDel.disabled = false;
                    btnDel.textContent = 'Delete Entire Workspace';
                    return;
                }

                btnDel.textContent = 'Deleting all server data...';
                await recordAuditLog(workspaceId, {
                    action: 'Deleted workspace permanently',
                    category: 'Security',
                    target: wsDisplayName,
                    details: `2-level verification passed (DELETE-WORKSPACE).`,
                    currentUser
                }).catch(() => { });
                await firestoreService.deleteEntireWorkspace(workspaceId, currentUser);
                showAlert.success("Workspace and all associated server data successfully deleted.");
                window.location.replace('/index.html?view=connection');
            } catch (err) {
                console.error("Delete workspace error:", err);
                showAlert.error(err.message || "Failed to delete workspace.");
                if (btnDel) {
                    btnDel.disabled = false;
                    btnDel.textContent = 'Delete Entire Workspace';
                }
            }
        });

        // Leave Workspace Handler (Worker / Co-Admin)
        container.querySelector('#btn-leave-workspace')?.addEventListener('click', async () => {
            if (await showAlert.confirm("Are you sure you want to leave this workspace? You will lose access to its products and invoices.")) {
                try {
                    await firestoreService.leaveWorkspace(workspaceId, currentUser);
                    showAlert.success("You have successfully left the workspace.");
                    window.location.replace('/index.html?view=connection');
                } catch (err) {
                    showAlert.error("Failed to leave workspace: " + (err.message || 'Unknown error'));
                }
            }
        });

    } catch (err) {
        console.error("Render settings error:", err);
        showAlert.error("Failed to load workspace settings.");
    }
};

