import { firestoreService, getRepoCache, setRepoCache } from '../../firebase/firestore.js';
import { authService } from '../../firebase/auth.js';
import { supabaseRepository, mapMemberRowToClient } from '../services/supabaseRepository.js';
import { showAlert } from '../alert-handler.js';
import { getRoleBadgeHtml } from '../auth-handler.js';
import { getProductService } from '../services/productService.js';
import { getCategoryService } from '../services/categoryService.js';
import { getSettingsService } from '../services/settingsService.js';
import { confirmWorkerRemoval, recordAuditLog } from '../services/securityGuardService.js';
import { openBannerPickerModal } from './bannerModal.js';
import { attachCustomDatePicker } from '../utils/customDatePicker.js';
import { getActivePlanTier, getPlanTheme, getHeroFrameCss, renderPlanTierBadgeHtml, getTierWorkspaceBannerUrl, isPremiumBannerTier, MAX_DESIGNER_WALLPAPERS, saveMaxCustomWallpaper } from '../utils/planTierTheme.js';
import { ALLOWED_IMAGE_MIME_TYPES as ALLOWED_UPLOAD_MIMES, MAX_IMAGE_UPLOAD_BYTES as MAX_WALLPAPER_BYTES, escapeHtml, sanitizeAssetUrl, safeNavigate } from '../utils/security.js';
import { getFirestore, doc, collection, getDoc, setDoc, deleteDoc, updateDoc, onSnapshot, query, where, getDocs, increment } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
import { firebaseApp } from '../../firebase/firebase-config.js';

const db = getFirestore(firebaseApp);

export const renderWorkers = async (container, workspaceId) => {
    const currentUser = authService.getCurrentUser();
    if (!currentUser) return;

    // Clean up any stale orphaned modals from previous visits
    const staleManageModal = document.getElementById('manage-worker-container');
    if (staleManageModal && staleManageModal.parentElement === document.body) {
        staleManageModal.remove();
    }
    const staleAddModal = document.getElementById('add-worker-container');
    if (staleAddModal && staleAddModal.parentElement === document.body) {
        staleAddModal.remove();
    }

    
    // Show smooth initial skeleton loader with console-grade shimmering
    container.innerHTML = `
        <div class="workspace-hub-skeleton" style="display:flex; flex-direction:column; gap:1.5rem; max-width:none; margin:0; width:100%; padding:0.5rem 0;">
            <!-- 1. Header Banner & Identity Card Skeleton -->
            <div class="card" style="padding:0; overflow:hidden; border:1.5px solid #e4e4e7; border-radius:16px; background:#ffffff;">
                <div class="skeleton-shimmer" style="width:100%; height:130px; border-radius:16px 16px 0 0;"></div>
                <div style="padding:1.5rem; display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:1.25rem; margin-top:-50px; position:relative; z-index:2;">
                    <div style="display:flex; align-items:flex-end; gap:1.25rem; flex-wrap:wrap;">
                        <div class="skeleton-shimmer" style="width:96px; height:96px; border-radius:24px; border:4px solid #ffffff; box-shadow:0 4px 12px rgba(0,0,0,0.08);"></div>
                        <div style="display:flex; flex-direction:column; gap:0.5rem; margin-bottom:0.25rem;">
                            <div style="display:flex; align-items:center; gap:0.6rem;">
                                <div class="skeleton-shimmer" style="width:240px; height:26px; border-radius:8px;"></div>
                                <div class="skeleton-shimmer" style="width:90px; height:22px; border-radius:9999px;"></div>
                            </div>
                            <div class="skeleton-shimmer" style="width:320px; height:14px; border-radius:4px;"></div>
                        </div>
                    </div>
                    <div style="display:flex; gap:0.65rem;">
                        <div class="skeleton-shimmer" style="width:120px; height:40px; border-radius:10px;"></div>
                        <div class="skeleton-shimmer" style="width:130px; height:40px; border-radius:10px;"></div>
                    </div>
                </div>
            </div>

            <!-- 2. Quick Action KPI Cards Row Skeleton -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:1rem;">
                <div class="card" style="padding:1.25rem; border:1.5px solid #e4e4e7; border-radius:12px; background:#ffffff; display:flex; align-items:center; gap:0.85rem;">
                    <div class="skeleton-shimmer" style="width:44px; height:44px; border-radius:10px; flex-shrink:0;"></div>
                    <div style="flex:1; display:flex; flex-direction:column; gap:0.4rem;">
                        <div class="skeleton-shimmer" style="width:65%; height:14px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:85%; height:11px; border-radius:4px;"></div>
                    </div>
                </div>
                <div class="card" style="padding:1.25rem; border:1.5px solid #e4e4e7; border-radius:12px; background:#ffffff; display:flex; align-items:center; gap:0.85rem;">
                    <div class="skeleton-shimmer" style="width:44px; height:44px; border-radius:10px; flex-shrink:0;"></div>
                    <div style="flex:1; display:flex; flex-direction:column; gap:0.4rem;">
                        <div class="skeleton-shimmer" style="width:65%; height:14px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:85%; height:11px; border-radius:4px;"></div>
                    </div>
                </div>
                <div class="card" style="padding:1.25rem; border:1.5px solid #e4e4e7; border-radius:12px; background:#ffffff; display:flex; align-items:center; gap:0.85rem;">
                    <div class="skeleton-shimmer" style="width:44px; height:44px; border-radius:10px; flex-shrink:0;"></div>
                    <div style="flex:1; display:flex; flex-direction:column; gap:0.4rem;">
                        <div class="skeleton-shimmer" style="width:65%; height:14px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:85%; height:11px; border-radius:4px;"></div>
                    </div>
                </div>
                <div class="card" style="padding:1.25rem; border:1.5px solid #e4e4e7; border-radius:12px; background:#ffffff; display:flex; align-items:center; gap:0.85rem;">
                    <div class="skeleton-shimmer" style="width:44px; height:44px; border-radius:10px; flex-shrink:0;"></div>
                    <div style="flex:1; display:flex; flex-direction:column; gap:0.4rem;">
                        <div class="skeleton-shimmer" style="width:65%; height:14px; border-radius:4px;"></div>
                        <div class="skeleton-shimmer" style="width:85%; height:11px; border-radius:4px;"></div>
                    </div>
                </div>
            </div>

            <!-- 3. Members List Container Skeleton -->
            <div class="card" style="padding:1.5rem; border:1.5px solid #e4e4e7; border-radius:14px; background:#ffffff;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.25rem; flex-wrap:wrap; gap:1rem;">
                    <div style="display:flex; align-items:center; gap:0.75rem;">
                        <div class="skeleton-shimmer" style="width:110px; height:24px; border-radius:6px;"></div>
                        <div class="skeleton-shimmer" style="width:36px; height:22px; border-radius:9999px;"></div>
                    </div>
                    <div class="skeleton-shimmer" style="width:260px; height:38px; border-radius:10px;"></div>
                </div>
                <!-- Member Cards Shimmer Row -->
                <div style="display:flex; flex-direction:column; gap:0.85rem;">
                    <div style="padding:1.15rem 1.25rem; border:1.5px solid #e4e4e7; border-radius:12px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:1rem;">
                        <div style="display:flex; align-items:center; gap:1rem;">
                            <div class="skeleton-shimmer" style="width:52px; height:52px; border-radius:14px; flex-shrink:0;"></div>
                            <div style="display:flex; flex-direction:column; gap:0.45rem;">
                                <div style="display:flex; align-items:center; gap:0.5rem;">
                                    <div class="skeleton-shimmer" style="width:160px; height:18px; border-radius:5px;"></div>
                                    <div class="skeleton-shimmer" style="width:90px; height:18px; border-radius:9999px;"></div>
                                </div>
                                <div class="skeleton-shimmer" style="width:190px; height:13px; border-radius:4px;"></div>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:0.85rem;">
                            <div class="skeleton-shimmer" style="width:110px; height:22px; border-radius:6px;"></div>
                            <div class="skeleton-shimmer" style="width:120px; height:22px; border-radius:6px;"></div>
                            <div class="skeleton-shimmer" style="width:85px; height:34px; border-radius:8px;"></div>
                        </div>
                    </div>
                    <div style="padding:1.15rem 1.25rem; border:1.5px solid #e4e4e7; border-radius:12px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:1rem;">
                        <div style="display:flex; align-items:center; gap:1rem;">
                            <div class="skeleton-shimmer" style="width:52px; height:52px; border-radius:14px; flex-shrink:0;"></div>
                            <div style="display:flex; flex-direction:column; gap:0.45rem;">
                                <div style="display:flex; align-items:center; gap:0.5rem;">
                                    <div class="skeleton-shimmer" style="width:140px; height:18px; border-radius:5px;"></div>
                                    <div class="skeleton-shimmer" style="width:80px; height:18px; border-radius:9999px;"></div>
                                </div>
                                <div class="skeleton-shimmer" style="width:170px; height:13px; border-radius:4px;"></div>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:0.85rem;">
                            <div class="skeleton-shimmer" style="width:110px; height:22px; border-radius:6px;"></div>
                            <div class="skeleton-shimmer" style="width:120px; height:22px; border-radius:6px;"></div>
                            <div class="skeleton-shimmer" style="width:85px; height:34px; border-radius:8px;"></div>
                        </div>
                    </div>
                    <div style="padding:1.15rem 1.25rem; border:1.5px solid #e4e4e7; border-radius:12px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:1rem;">
                        <div style="display:flex; align-items:center; gap:1rem;">
                            <div class="skeleton-shimmer" style="width:52px; height:52px; border-radius:14px; flex-shrink:0;"></div>
                            <div style="display:flex; flex-direction:column; gap:0.45rem;">
                                <div style="display:flex; align-items:center; gap:0.5rem;">
                                    <div class="skeleton-shimmer" style="width:150px; height:18px; border-radius:5px;"></div>
                                    <div class="skeleton-shimmer" style="width:75px; height:18px; border-radius:9999px;"></div>
                                </div>
                                <div class="skeleton-shimmer" style="width:180px; height:13px; border-radius:4px;"></div>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:0.85rem;">
                            <div class="skeleton-shimmer" style="width:110px; height:22px; border-radius:6px;"></div>
                            <div class="skeleton-shimmer" style="width:120px; height:22px; border-radius:6px;"></div>
                            <div class="skeleton-shimmer" style="width:85px; height:34px; border-radius:8px;"></div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    // Fetch workspace info and related stats with instant cache resolution
    let wsInfo = window.__activeWorkspace || null;
    let productsList = (getRepoCache(`${workspaceId || 'default'}:Products`) || []).filter(p => !p.isArchive);
    let categoriesList = getRepoCache(`${workspaceId || 'default'}:Categories`) || [];
    let panelSettings = {};

    try {
        const [wsData, prods, cats, pSet] = await Promise.all([
            firestoreService.checkWorkspaceExists(currentUser.uid, currentUser.email).catch(() => null),
            getProductService(workspaceId).getAllActiveProducts().catch(() => productsList),
            getCategoryService(workspaceId).getAllCategories().catch(() => categoriesList),
            getSettingsService(workspaceId).getCustomerPanelSettings().catch(() => ({}))
        ]);
        wsInfo = wsData || window.__activeWorkspace || {};
        productsList = prods || [];
        categoriesList = cats || [];
        panelSettings = pSet || {};
    } catch (err) {
        console.error("Error loading workspace data:", err);
        wsInfo = window.__activeWorkspace || {};
    }

    if (!wsInfo || !wsInfo.id) {
        wsInfo = {
            id: workspaceId,
            workspaceId: workspaceId,
            name: window.__activeWorkspace?.name || 'My Workspace',
            adminEmail: currentUser.email,
            adminName: currentUser.displayName || (currentUser.email ? currentUser.email.split('@')[0] : 'Admin'),
            role: window.__activeWorkspace?.role || 'CREATOR_ADMIN',
            timestamp: Date.now()
        };
    }

    const roleUpper = (wsInfo.role || 'WORKER').toUpperCase();
    const isAdmin = roleUpper === 'CREATOR_ADMIN' || roleUpper === 'ADMIN' || roleUpper === 'CREATOR';
    const isCoAdmin = roleUpper === 'CO_ADMIN' || roleUpper === 'CO-ADMIN';
    const canManageWorkers = isAdmin || isCoAdmin;

    const wsDisplayName = wsInfo.name || 'PriceLister Workspace';
    const wsIdString = wsInfo.workspaceId || wsInfo.id || workspaceId;
    const adminEmailDisp = wsInfo.adminEmail || currentUser.email || 'admin@example.com';
    const adminNameDisp = wsInfo.adminName || (adminEmailDisp ? adminEmailDisp.split('@')[0] : 'Workspace Admin');
    const wsTagline = wsInfo.description || wsInfo.address || 'Build • Manage • Sell • Scale Together';
    
    // Format established / founded date
    let establishedStr = 'Recent';
    let foundedExactStr = '';
    const rawTs = wsInfo.createdTimestamp || wsInfo.createdAt || wsInfo.timestamp;
    if (rawTs) {
        try {
            const dateObj = typeof rawTs === 'number' ? new Date(rawTs) : (rawTs.toDate ? rawTs.toDate() : new Date(rawTs));
            establishedStr = dateObj.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
            foundedExactStr = dateObj.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        } catch (e) {
            establishedStr = 'Verified';
            foundedExactStr = 'Verified';
        }
    }

    // Format last updated audit info
    let lastUpdatedStr = 'Live';
    const rawUpTs = wsInfo.updatedTimestamp || wsInfo.updatedAt || wsInfo.lastModified;
    if (rawUpTs) {
        try {
            const upObj = typeof rawUpTs === 'number' ? new Date(rawUpTs) : (rawUpTs.toDate ? rawUpTs.toDate() : new Date(rawUpTs));
            lastUpdatedStr = upObj.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        } catch (e) {
            lastUpdatedStr = 'Live';
        }
    }
    const updatorEmailDisp = wsInfo.updatedByEmail || wsInfo.updatorEmail || wsInfo.lastUpdatedBy || adminEmailDisp;

    const isStoreLive = Boolean(panelSettings.isPublished || panelSettings.enabled);
    const storeUrl = window.location.origin + window.location.pathname.replace('app.html', 'customer.html') + `?ws=${encodeURIComponent(workspaceId)}`;
    const activePlanTier = getActivePlanTier(wsInfo);
    const planTheme = getPlanTheme(activePlanTier);
    const heroFrameCss = getHeroFrameCss(activePlanTier);
    const isMinimalTier = activePlanTier === 'free' || activePlanTier === 'basic';
    const isPlatinumTier = activePlanTier === 'small_business';
    const isGoldTier = activePlanTier === 'large';
    const isMaxTier = activePlanTier === 'max';
    const canUsePremiumBanners = isPremiumBannerTier(activePlanTier);
    const tierBannerUrl = getTierWorkspaceBannerUrl(activePlanTier, wsIdString);
    // Use the server-saved workspace banner across ALL tiers (even if later on Free/Basic),
    // and fall back to the plan-matched architectural banner for paid tiers.
    const savedServerBanner = sanitizeAssetUrl(wsInfo.bannerUrl || wsInfo.banner || '');
    const effectiveBannerUrl = savedServerBanner || (canUsePremiumBanners ? sanitizeAssetUrl(tierBannerUrl) : '');
    const hasImageHero = Boolean(effectiveBannerUrl);
    const heroIsLightSurface = isMinimalTier && !hasImageHero;
    const safeHeroLogo = sanitizeAssetUrl(wsInfo.logoUrl || wsInfo.logo || '');
    const heroPlanSubtitle = isMaxTier
        ? 'All Features Unlocked'
        : (isGoldTier ? 'Gold Enterprise Controls' : (isPlatinumTier ? 'Platinum Team Controls' : 'Core Workspace'));
    const wsInfoDark = false;
    const activeProductsCount = productsList.length;
    const activeCategoriesCount = categoriesList.length;
    const lowStockCount = productsList.filter((p) => {
        const qty = Number(p.quantity ?? p.stock ?? p.stockQuantity ?? 999);
        const min = Number(p.lowStockThreshold ?? p.minStock ?? 5);
        return Number.isFinite(qty) && qty <= min;
    }).length;
    const planSeatLimitNum = isMaxTier ? 50 : (isGoldTier ? 20 : (isPlatinumTier ? 5 : 1));
    const planSeatLabel = String(planSeatLimitNum);
    const catalogGoal = isMaxTier ? 500 : (isGoldTier ? 250 : (isPlatinumTier ? 100 : 50));
    const catalogReadinessPct = Math.max(8, Math.min(100, Math.round((activeProductsCount / catalogGoal) * 100)));
    const categoryBalancePct = Math.max(8, Math.min(100, Math.round((activeCategoriesCount / Math.max(8, isMaxTier ? 16 : 10)) * 100)));
    const inventoryHealthPct = activeProductsCount > 0
        ? Math.max(6, Math.min(100, Math.round(((activeProductsCount - lowStockCount) / activeProductsCount) * 100)))
        : 100;
    const seatUsagePct = Math.max(10, Math.min(100, Math.round((1 / planSeatLimitNum) * 100)));

    container.innerHTML = `
        <style id="ws-pro-styles">
            .ws-view-pro { max-width: none; width: 100%; margin: 0; padding: 0.25rem 0 3rem; box-sizing: border-box; position: relative; }
            .ws-view-pro .ws-hero-banner {
                position: relative;
                border-radius: 20px;
                overflow: hidden;
                color: #ffffff;
                border: 1px solid rgba(255, 255, 255, 0.14);
                margin-bottom: 1.35rem;
                background: #141417;
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                transition: box-shadow 0.3s ease, border-color 0.3s ease;
            }
            .ws-view-pro.tier-small_business .ws-hero-banner {
                min-height: 360px;
            }
            .ws-view-pro.tier-large .ws-hero-banner {
                min-height: 410px;
            }
            .ws-view-pro.tier-max .ws-hero-banner {
                min-height: 450px;
            }
            .ws-view-pro.tier-free .ws-hero-banner,
            .ws-view-pro.tier-basic .ws-hero-banner {
                min-height: 196px;
            }
            /* Subtle Tier-Tinted Ambient Ground Behind Workspace Hub */
            .ws-view-pro.tier-small_business::before,
            .ws-view-pro.tier-large::before,
            .ws-view-pro.tier-max::before {
                content: '';
                position: absolute;
                top: -24px;
                left: 0;
                right: 0;
                height: 290px;
                border-radius: 28px;
                pointer-events: none;
                z-index: 0;
            }
            .ws-view-pro.tier-small_business::before {
                background: radial-gradient(ellipse 80% 70% at 50% 0%, rgba(148, 163, 184, 0.16) 0%, transparent 72%);
            }
            .ws-view-pro.tier-large::before {
                background: radial-gradient(ellipse 80% 70% at 50% 0%, rgba(245, 158, 11, 0.15) 0%, transparent 72%);
            }
            .ws-view-pro.tier-max::before {
                background: radial-gradient(ellipse 84% 75% at 50% 0%, rgba(251, 191, 36, 0.20) 0%, rgba(186, 230, 253, 0.08) 46%, transparent 76%);
                animation: wsGroundAura 6s ease-in-out infinite alternate;
            }
            .ws-view-pro > * { position: relative; z-index: 1; }
            @keyframes wsGroundAura {
                0% { opacity: 0.72; }
                100% { opacity: 1; }
            }

            /* Free and Basic: Minimal smooth professional surface (switches cleanly when a normal banner is applied) */
            .ws-view-pro.tier-free .ws-hero-banner:not(.has-normal-banner),
            .ws-view-pro.tier-basic .ws-hero-banner:not(.has-normal-banner) {
                background: var(--bg-card) !important;
                color: var(--text-primary) !important;
                border: 1px solid var(--border-color) !important;
                box-shadow: none !important;
            }
            .ws-view-pro.tier-basic .ws-hero-banner:not(.has-normal-banner) {
                border-color: #cbd5e1 !important;
                box-shadow: 0 1px 0 rgba(203, 213, 225, 0.55) !important;
            }
            .ws-view-pro.tier-free .ws-hero-banner:not(.has-normal-banner) .ws-hero-scrim,
            .ws-view-pro.tier-basic .ws-hero-banner:not(.has-normal-banner) .ws-hero-scrim,
            .ws-view-pro.tier-free .ws-hero-sheen,
            .ws-view-pro.tier-basic .ws-hero-sheen { display: none; }
            .ws-view-pro.tier-free .ws-hero-banner:not(.has-normal-banner) .ws-hero-strip,
            .ws-view-pro.tier-basic .ws-hero-banner:not(.has-normal-banner) .ws-hero-strip {
                background: var(--surface-50, rgba(128,128,128,0.04));
                border-top: 1px solid var(--border-color);
                color: var(--text-secondary);
            }
            .ws-view-pro.tier-free .ws-hero-banner:not(.has-normal-banner) .ws-hero-strip .ws-strip-val,
            .ws-view-pro.tier-basic .ws-hero-banner:not(.has-normal-banner) .ws-hero-strip .ws-strip-val {
                color: var(--text-primary);
            }
            .ws-view-pro.tier-free .ws-hero-banner:not(.has-normal-banner) .ws-hero-pill,
            .ws-view-pro.tier-basic .ws-hero-banner:not(.has-normal-banner) .ws-hero-pill {
                background: var(--surface-100, rgba(128,128,128,0.08));
                border-color: var(--border-color);
                color: var(--text-primary);
            }
            .ws-view-pro.tier-free .ws-hero-banner:not(.has-normal-banner) .ws-hero-avatar,
            .ws-view-pro.tier-basic .ws-hero-banner:not(.has-normal-banner) .ws-hero-avatar {
                background: var(--surface-50, #f4f4f5);
                border-color: var(--border-color) !important;
                color: var(--text-primary);
            }

            /* Platinum Level UI (Small Business) — minimal shadow, airy twilight view */
            .ws-view-pro.tier-small_business .ws-hero-banner {
                border: 1.5px solid rgba(226, 232, 240, 0.90);
                box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
                background: #141a24;
            }
            .ws-view-pro.tier-small_business .ws-hero-scrim {
                background: linear-gradient(90deg, rgba(10, 15, 24, 0.56) 0%, rgba(15, 23, 38, 0.24) 48%, rgba(15, 23, 38, 0.04) 100%);
            }

            /* Gold Level UI (Large Business) — semi-animated warm gold glow, minimal shadow */
            .ws-view-pro.tier-large .ws-hero-banner {
                border: 1.5px solid rgba(251, 191, 36, 0.72);
                background: #120f0a;
                animation: wsAuraGold 6.5s ease-in-out infinite alternate;
            }
            @keyframes wsAuraGold {
                0% { box-shadow: 0 8px 22px rgba(15, 23, 42, 0.07), 0 0 12px rgba(245, 158, 11, 0.12); }
                100% { box-shadow: 0 10px 28px rgba(15, 23, 42, 0.09), 0 0 22px rgba(251, 191, 36, 0.22); }
            }
            .ws-view-pro.tier-large .ws-hero-scrim {
                background: linear-gradient(90deg, rgba(10, 9, 7, 0.54) 0%, rgba(18, 14, 8, 0.22) 48%, rgba(12, 10, 7, 0.04) 100%);
            }

            /* Max Business (Golden Diamond) — animated diamond-gold aura, minimal dark shadow */
            .ws-view-pro.tier-max .ws-hero-banner {
                border: 1.5px solid rgba(253, 230, 138, 0.85);
                background: #0d0d10;
                animation: wsAuraMax 4.8s ease-in-out infinite alternate;
            }
            @keyframes wsAuraMax {
                0% {
                    box-shadow:
                        0 0 0 1px rgba(224, 242, 254, 0.30),
                        0 10px 26px rgba(15, 23, 42, 0.09),
                        0 0 20px rgba(251, 191, 36, 0.18),
                        0 0 32px rgba(186, 230, 253, 0.10);
                }
                100% {
                    box-shadow:
                        0 0 0 1.5px rgba(254, 249, 195, 0.62),
                        0 12px 30px rgba(15, 23, 42, 0.11),
                        0 0 32px rgba(251, 191, 36, 0.32),
                        0 0 48px rgba(186, 230, 253, 0.18);
                }
            }
            .ws-view-pro.tier-max .ws-hero-scrim {
                background: linear-gradient(90deg, rgba(10, 10, 12, 0.52) 0%, rgba(14, 13, 11, 0.22) 46%, rgba(12, 12, 14, 0.04) 100%);
            }

            /* Dynamic Scroll-Linked Banner Background Layer (clean un-zoomed framing) */
            .ws-view-pro .ws-hero-bg-layer {
                position: absolute;
                inset: -3% 0;
                overflow: hidden;
                z-index: 0;
                pointer-events: none;
            }
            .ws-view-pro .ws-hero-bg-layer img {
                width: 100%;
                height: 100%;
                object-fit: cover;
                object-position: center 42%;
                display: block;
                transform: translate3d(0, var(--ws-parallax-y, 0px), 0) scale(var(--ws-parallax-s, 1));
                transition: transform 0.08s linear;
                will-change: transform;
            }

            /* Strong Diagonal Blade Sweep Across Showcase Tiers */
            .ws-view-pro .ws-hero-sheen {
                position: absolute;
                inset: 0;
                z-index: 2;
                pointer-events: none;
                background: linear-gradient(112deg, transparent 28%, rgba(254, 249, 195, 0.22) 47%, rgba(255, 255, 255, 0.28) 50%, rgba(224, 242, 254, 0.14) 54%, transparent 72%);
                transform: translateX(-125%) skewX(-16deg);
            }
            .ws-view-pro.tier-max .ws-hero-sheen {
                animation: wsHeroSheen 6.4s cubic-bezier(0.22, 1, 0.36, 1) infinite;
            }
            .ws-view-pro.tier-large .ws-hero-sheen {
                background: linear-gradient(112deg, transparent 32%, rgba(254, 243, 199, 0.16) 49%, rgba(255, 255, 255, 0.20) 51%, transparent 68%);
                animation: wsHeroSheen 9.5s cubic-bezier(0.22, 1, 0.36, 1) infinite;
            }
            .ws-view-pro.tier-small_business .ws-hero-sheen {
                display: block;
                background: linear-gradient(112deg, transparent 34%, rgba(226, 232, 240, 0.14) 50%, transparent 66%);
                animation: wsHeroSheen 11.5s cubic-bezier(0.22, 1, 0.36, 1) infinite;
            }
            @keyframes wsHeroSheen {
                0% { transform: translateX(-125%) skewX(-16deg); }
                46%, 100% { transform: translateX(130%) skewX(-16deg); }
            }

            /* Growth and Capacity Animated Bar Deck */
            .ws-growth-deck {
                position: relative;
                overflow: hidden;
                background: var(--bg-card);
                border: 1px solid var(--border-color);
                border-radius: 14px;
                padding: 1.15rem 1.35rem;
                margin-bottom: 1.35rem;
                display: flex;
                flex-direction: column;
                gap: 0.95rem;
            }
            .ws-growth-deck::after {
                content: '';
                position: absolute;
                top: 0;
                bottom: 0;
                left: 0;
                width: 34%;
                background: linear-gradient(108deg, transparent 22%, rgba(255, 255, 255, 0.44) 50%, transparent 78%);
                transform: translateX(-160%) skewX(-18deg);
                pointer-events: none;
                animation: plBladeSweep 8.5s cubic-bezier(0.22, 1, 0.36, 1) infinite;
            }
            .ws-growth-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.75rem;
                flex-wrap: wrap;
                position: relative;
                z-index: 1;
            }
            .ws-growth-grid {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                gap: 1rem;
                position: relative;
                z-index: 1;
            }
            @media (max-width: 1100px) {
                .ws-growth-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
            }
            @media (max-width: 640px) {
                .ws-growth-grid { grid-template-columns: 1fr; }
            }
            .ws-growth-item {
                background: var(--surface-50, rgba(128, 128, 128, 0.035));
                border: 1px solid var(--border-color);
                border-radius: 12px;
                padding: 0.9rem 1rem;
                display: flex;
                flex-direction: column;
                gap: 0.52rem;
                transition: border-color 0.18s ease, transform 0.18s ease;
            }
            .ws-growth-item:hover {
                border-color: #94a3b8;
                transform: translateY(-1px);
            }
            .ws-growth-top {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.5rem;
                font-size: 0.76rem;
                font-weight: 700;
                color: var(--text-primary);
            }
            .ws-growth-pct {
                font-size: 0.74rem;
                font-weight: 800;
                font-variant-numeric: tabular-nums;
            }
            .ws-growth-track {
                height: 11px;
                border-radius: 6px;
                background: #f1f5f9;
                border: 1px solid #e2e8f0;
                overflow: hidden;
                position: relative;
            }
            .ws-growth-fill {
                height: 100%;
                border-radius: 5px;
                transform-origin: left center;
                transition: width 0.75s cubic-bezier(0.16, 1, 0.3, 1);
                animation: plBarGrowX 0.9s cubic-bezier(0.16, 1, 0.3, 1) backwards;
            }
            .ws-growth-fill.is-slate { background: #27272a; }
            .ws-growth-fill.is-emerald { background: #3f3f46; }
            .ws-growth-fill.is-indigo { background: #52525b; }
            .ws-growth-fill.is-amber { background: #71717a; }
            .ws-growth-sub {
                font-size: 0.71rem;
                color: var(--text-secondary);
                display: flex;
                justify-content: space-between;
                gap: 0.4rem;
            }

            .ws-hero-plan-glass {
                background: rgba(14, 15, 19, 0.72);
                backdrop-filter: blur(16px);
                -webkit-backdrop-filter: blur(16px);
                border: 1px solid rgba(255, 255, 255, 0.24);
                border-radius: 14px;
                padding: 1rem 1.15rem;
                min-width: 214px;
                display: flex;
                flex-direction: column;
                gap: 0.35rem;
                box-shadow: 0 10px 28px rgba(0, 0, 0, 0.26);
                flex-shrink: 0;
            }
            .ws-view-pro.tier-free .ws-hero-plan-glass,
            .ws-view-pro.tier-basic .ws-hero-plan-glass {
                background: var(--surface-50, #f8fafc);
                border-color: var(--border-color);
                box-shadow: none;
            }
            .ws-view-pro.tier-small_business .ws-hero-plan-glass {
                border-color: rgba(226, 232, 240, 0.42);
                background: rgba(15, 20, 30, 0.72);
            }
            .ws-view-pro.tier-large .ws-hero-plan-glass {
                border-color: rgba(251, 191, 36, 0.46);
                background: rgba(16, 13, 8, 0.74);
            }
            .ws-view-pro.tier-max .ws-hero-plan-glass {
                border-color: rgba(254, 243, 199, 0.50);
                background: rgba(14, 13, 11, 0.74);
            }

            .ws-view-pro .ws-hero-scrim {
                position: absolute;
                inset: 0;
                z-index: 1;
                background: linear-gradient(90deg, rgba(9, 9, 11, 0.48) 0%, rgba(9, 9, 11, 0.20) 50%, rgba(9, 9, 11, 0.04) 100%);
                pointer-events: none;
            }
            .ws-view-pro .ws-hero-body {
                padding: 2.95rem 2.75rem 2.25rem;
                position: relative;
                z-index: 4;
                display: flex;
                justify-content: space-between;
                align-items: center;
                flex-wrap: wrap;
                gap: 1.5rem;
                flex: 1;
            }
            .ws-view-pro.tier-free .ws-hero-body,
            .ws-view-pro.tier-basic .ws-hero-body {
                padding: 1.85rem 1.85rem 1.45rem;
            }
            .ws-view-pro .ws-hero-avatar {
                width: 82px;
                height: 82px;
                border-radius: 18px;
                background: transparent;
                backdrop-filter: none;
                border: 1.5px solid rgba(255, 255, 255, 0.42);
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
                padding: 0;
                overflow: hidden;
                cursor: pointer;
                box-shadow: none;
                transition: transform 0.18s ease, border-color 0.18s ease;
            }
            .ws-view-pro .ws-hero-avatar.has-logo-img {
                background: transparent !important;
                backdrop-filter: none !important;
                -webkit-backdrop-filter: none !important;
                padding: 0 !important;
            }
            .ws-view-pro .ws-hero-avatar:not(.has-logo-img) {
                background: rgba(255, 255, 255, 0.14);
                backdrop-filter: blur(12px);
            }
            .ws-view-pro.tier-free .ws-hero-avatar,
            .ws-view-pro.tier-basic .ws-hero-avatar {
                width: 68px;
                height: 68px;
                box-shadow: none;
            }
            .ws-view-pro .ws-hero-avatar:hover { border-color: rgba(255,255,255,0.78); transform: translateY(-1px); }
            .ws-view-pro .ws-hero-pill {
                display: inline-flex;
                align-items: center;
                gap: 0.3rem;
                padding: 0.18rem 0.6rem;
                border-radius: 999px;
                background: rgba(255, 255, 255, 0.14);
                border: 1px solid rgba(255, 255, 255, 0.24);
                color: #f4f4f5;
                font-size: 0.69rem;
                font-weight: 700;
                letter-spacing: 0.03em;
                text-transform: uppercase;
            }
            .ws-view-pro .ws-hero-pill.active {
                background: rgba(16, 185, 129, 0.22);
                border-color: rgba(16, 185, 129, 0.45);
                color: #a7f3d0;
            }
            .ws-view-pro.tier-free .ws-hero-pill.active,
            .ws-view-pro.tier-basic .ws-hero-pill.active {
                background: #ecfdf5;
                border-color: #a7f3d0;
                color: #065f46;
            }
            /* Full border on top/left/right; bottom edge finishes seamlessly as translucent glass */
            .ws-view-pro.tier-small_business .ws-hero-banner,
            .ws-view-pro.tier-large .ws-hero-banner,
            .ws-view-pro.tier-max .ws-hero-banner {
                border-bottom: none !important;
            }
            .ws-view-pro .ws-hero-strip {
                position: relative;
                z-index: 4;
                background: rgba(255, 255, 255, 0.72);
                backdrop-filter: blur(22px) saturate(1.4);
                -webkit-backdrop-filter: blur(22px) saturate(1.4);
                border-top: 1px solid rgba(255, 255, 255, 0.65);
                box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.78), inset 0 -1px 0 rgba(255, 255, 255, 0.55);
                padding: 0.8rem 2.75rem;
                display: flex;
                gap: 1.45rem;
                align-items: center;
                flex-wrap: wrap;
                font-size: 0.8rem;
                color: #3f3f46;
            }
            .ws-view-pro .ws-strip-val { color: #09090b; font-weight: 700; }
            .ws-view-pro .ws-strip-id {
                font-family: ui-monospace, monospace;
                font-size: 0.8rem;
                font-weight: 700;
                color: #09090b;
                background: rgba(255, 255, 255, 0.82);
                border: 1px solid rgba(15, 23, 42, 0.14);
                padding: 0.14rem 0.5rem;
                border-radius: 6px;
            }
            .ws-view-pro .ws-strip-btn {
                background: rgba(255, 255, 255, 0.90);
                color: #09090b;
                font-weight: 700;
                font-size: 0.74rem;
                padding: 0.36rem 0.82rem;
                border-radius: 8px;
                border: 1px solid rgba(15, 23, 42, 0.14);
                cursor: pointer;
                transition: background 0.15s ease, border-color 0.15s ease;
            }
            .ws-view-pro .ws-strip-btn:hover {
                background: #ffffff;
                border-color: rgba(15, 23, 42, 0.32);
            }
            .ws-view-pro .ws-strip-btn.premium {
                border-color: rgba(217, 155, 38, 0.45);
                background: linear-gradient(180deg, rgba(255, 253, 245, 0.96), rgba(254, 243, 199, 0.82));
                color: #78350f;
            }

            /* Metric Cards with Inline Sparklines */
            .ws-view-pro .ws-stat-grid {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
                gap: 0.9rem;
                margin-bottom: 1.05rem;
            }
            .ws-view-pro .ws-metric-card {
                position: relative;
                overflow: hidden;
                background: var(--bg-card);
                border: 1px solid var(--border-color);
                border-radius: 14px;
                padding: 1.05rem 1.15rem;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.75rem;
                cursor: pointer;
                transition: border-color 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease;
            }
            .ws-view-pro .ws-metric-card:hover {
                border-color: var(--text-secondary);
                transform: translateY(-2px);
                box-shadow: 0 8px 22px rgba(0, 0, 0, 0.05);
            }
            .ws-view-pro.tier-small_business .ws-metric-card:hover { border-color: #94a3b8; }
            .ws-view-pro.tier-large .ws-metric-card:hover { border-color: #d97706; }
            .ws-view-pro.tier-max .ws-metric-card {
                border-color: rgba(203, 213, 225, 0.85);
            }
            .ws-view-pro.tier-max .ws-metric-card:hover { border-color: #d97706; }
            .ws-view-pro .ws-metric-left { display: flex; align-items: center; gap: 0.8rem; min-width: 0; }
            .ws-view-pro .ws-metric-spark { width: 74px; height: 34px; flex-shrink: 0; opacity: 0.9; }
            .ws-view-pro .ws-metric-icon {
                width: 40px;
                height: 40px;
                border-radius: 10px;
                background: var(--surface-50, rgba(128,128,128,0.08));
                border: 1px solid var(--border-color);
                color: var(--text-primary);
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
            }

            .ws-view-pro .ws-metric-icon.ico-blue { background: #eff6ff; border-color: #dbeafe; color: #2563eb; }
            .ws-view-pro .ws-metric-icon.ico-violet { background: #f5f3ff; border-color: #ede9fe; color: #7c3aed; }
            .ws-view-pro .ws-metric-icon.ico-emerald { background: #ecfdf5; border-color: #d1fae5; color: #059669; }
            .ws-view-pro .ws-metric-icon.ico-amber { background: #fffbeb; border-color: #fef3c7; color: #d97706; }

            /* Segmented Control Group inside Analytics and Controls bar */
            .ws-seg-group {
                display: inline-flex;
                align-items: center;
                padding: 3px;
                border-radius: 10px;
                border: 1px solid var(--border-color);
                background: var(--surface-50, rgba(128, 128, 128, 0.05));
                gap: 2px;
                flex-wrap: wrap;
            }
            .ws-seg-group .ws-opt-btn {
                height: 30px;
                border: 1px solid transparent;
                background: transparent;
                border-radius: 7px;
                color: var(--text-secondary);
                padding: 0 0.85rem;
                font-size: 0.78rem;
                font-weight: 600;
            }
            .ws-seg-group .ws-opt-btn:hover {
                background: var(--bg-card);
                color: var(--text-primary);
            }
            .ws-seg-group .ws-opt-btn.is-featured {
                background: var(--bg-card);
                color: var(--text-primary);
                border-color: var(--border-color);
                font-weight: 700;
                box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
            }

            /* Timeline Recent Activity Feed */
            .ws-timeline {
                position: relative;
                display: flex;
                flex-direction: column;
                gap: 0.7rem;
                padding-left: 1.55rem;
            }
            .ws-timeline::before {
                content: '';
                position: absolute;
                left: 5px;
                top: 22px;
                bottom: 22px;
                width: 1.5px;
                background: var(--border-color);
            }
            .ws-timeline-item {
                position: relative;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.85rem;
                padding: 0.85rem 1rem;
                background: var(--surface-50, rgba(128, 128, 128, 0.035));
                border: 1px solid var(--border-color);
                border-radius: 12px;
                transition: border-color 0.15s ease, background 0.15s ease;
            }
            .ws-timeline-item:hover {
                border-color: var(--text-secondary);
                background: var(--bg-card);
            }
            .ws-timeline-dot {
                position: absolute;
                left: -1.55rem;
                top: 50%;
                transform: translateY(-50%);
                width: 11px;
                height: 11px;
                border-radius: 50%;
                border: 2px solid var(--bg-card);
                box-shadow: 0 0 0 1px var(--border-color);
            }
            .ws-status-pill {
                font-size: 0.72rem;
                font-weight: 700;
                padding: 0.22rem 0.62rem;
                border-radius: 999px;
                border: 1px solid var(--border-color);
                white-space: nowrap;
            }
            .ws-status-pill.live { background: #ecfdf5; border-color: #a7f3d0; color: #065f46; }
            .ws-status-pill.pub { background: #eff6ff; border-color: #bfdbfe; color: #1e40af; }
            .ws-status-pill.warn { background: #fffbeb; border-color: #fde68a; color: #92400e; }
            .ws-status-pill.sync { background: #f5f3ff; border-color: #ddd6fe; color: #5b21b6; }

            /* Analytics & Quick Options Toolbar */
            .ws-view-pro .ws-options-bar {
                background: var(--bg-card);
                border: 1px solid var(--border-color);
                border-radius: 14px;
                padding: 0.95rem 1.25rem;
                margin-bottom: 1.25rem;
                display: flex;
                align-items: center;
                justify-content: space-between;
                flex-wrap: wrap;
                gap: 0.85rem;
            }
            .ws-view-pro .ws-opt-pills {
                display: flex;
                align-items: center;
                gap: 0.45rem;
                flex-wrap: wrap;
            }
            .ws-view-pro .ws-opt-btn {
                height: 34px;
                padding: 0 0.9rem;
                border-radius: 9px;
                border: 1px solid var(--border-color);
                background: var(--bg-card);
                color: var(--text-primary);
                font-size: 0.78rem;
                font-weight: 700;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 0.4rem;
                transition: background 0.15s ease, border-color 0.15s ease;
            }
            .ws-view-pro .ws-opt-btn:hover {
                background: var(--surface-50, rgba(128,128,128,0.08));
                border-color: var(--text-secondary);
            }
            .ws-view-pro .ws-welcome-card {
                background: var(--bg-card);
                border: 1px solid var(--border-color);
                border-radius: 12px;
                padding: 1.2rem 1.4rem;
                margin-bottom: 1.25rem;
                display: flex;
                align-items: center;
                justify-content: space-between;
                flex-wrap: wrap;
                gap: 1rem;
            }
            .ws-view-pro .card {
                border-radius: 14px !important;
                border: 1px solid var(--border-color) !important;
                box-shadow: none !important;
            }

            /* Executive Dark Obsidian Workspace Information Card (Gold & Max) — FIXED 100% TEXT VISIBILITY */
            .ws-view-pro .ws-info-dark {
                background: linear-gradient(155deg, #161513 0%, #0d0d0f 65%, #1b1710 100%) !important;
                border: 1.5px solid rgba(251, 191, 36, 0.48) !important;
                color: #f8fafc !important;
                box-shadow: 0 18px 42px rgba(0, 0, 0, 0.16) !important;
            }
            .ws-view-pro.tier-max .ws-info-dark {
                border-color: rgba(253, 230, 138, 0.56) !important;
                box-shadow: 0 18px 46px rgba(0, 0, 0, 0.22), 0 0 24px rgba(251, 191, 36, 0.10) !important;
            }
            .ws-view-pro .ws-info-dark .ws-info-divider { border-color: rgba(255, 255, 255, 0.11) !important; }
            .ws-view-pro .ws-info-dark .ws-info-title { color: #ffffff !important; }
            .ws-view-pro .ws-info-dark .ws-info-label { color: #a1a1aa !important; }
            .ws-view-pro .ws-info-dark .ws-info-label svg { color: #d4a74a !important; }
            .ws-view-pro .ws-info-dark .ws-info-value { color: #f8fafc !important; }
            .ws-view-pro .ws-info-dark .ws-info-sub { color: #cbd5e1 !important; }
            .ws-view-pro .ws-info-dark .ws-info-currency { color: #fde68a !important; }
            .ws-view-pro .ws-info-dark .ws-info-avatar {
                background: rgba(254, 243, 199, 0.12) !important;
                border: 1px solid rgba(253, 230, 138, 0.42) !important;
                color: #fef3c7 !important;
            }
            .ws-view-pro .ws-info-dark .ws-info-pill {
                background: rgba(255, 255, 255, 0.09) !important;
                color: #fef3c7 !important;
                border: 1px solid rgba(254, 243, 199, 0.22) !important;
            }
            .ws-view-pro .ws-info-dark .ws-info-pill.status-ok {
                background: rgba(16, 185, 129, 0.18) !important;
                color: #a7f3d0 !important;
                border-color: rgba(16, 185, 129, 0.38) !important;
            }
            .ws-view-pro .ws-info-dark #btn-side-edit-ws {
                color: #e4e4e7 !important;
                border: 1px solid rgba(255, 255, 255, 0.18) !important;
                border-radius: 8px !important;
                padding: 0.32rem !important;
            }
            .ws-view-pro .ws-info-dark #btn-side-edit-ws:hover {
                background: rgba(255, 255, 255, 0.10) !important;
                color: #ffffff !important;
            }

            /* Max Wallpaper Picker Modal */
            .ws-wp-backdrop {
                position: fixed; inset: 0; z-index: 100020;
                background: rgba(9, 9, 11, 0.72); backdrop-filter: blur(8px);
                display: flex; align-items: center; justify-content: center; padding: 1.25rem;
            }
            .ws-wp-modal {
                background: #141417; border: 1.5px solid rgba(253, 230, 138, 0.55);
                border-radius: 18px; max-width: 680px; width: 100%; padding: 1.5rem;
                color: #f8fafc; box-shadow: 0 28px 70px rgba(0, 0, 0, 0.55);
            }
            .ws-wp-grid {
                display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
                gap: 0.85rem; margin-top: 1rem;
            }
            .ws-wp-tile {
                border: 1.5px solid rgba(255, 255, 255, 0.14); border-radius: 12px;
                overflow: hidden; background: #1c1c21; cursor: pointer; text-align: left;
                padding: 0; color: #f8fafc; transition: border-color 0.16s ease, transform 0.16s ease;
            }
            .ws-wp-tile:hover { border-color: #fde68a; transform: translateY(-2px); }
            .ws-wp-tile.active { border-color: #fbbf24; box-shadow: 0 0 0 2px rgba(251, 191, 36, 0.28); }
            .ws-wp-tile img { width: 100%; height: 92px; object-fit: cover; display: block; }

            /* Executive Member Cards Grid */
            .ws-members-grid {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(430px, 1fr));
                gap: 0.95rem;
                width: 100%;
            }
            .ws-member-card {
                position: relative;
                overflow: hidden;
                background: var(--bg-card);
                border: 1px solid var(--border-color);
                border-radius: 14px;
                padding: 1.15rem 1.25rem 0;
                display: flex;
                flex-direction: column;
                gap: 0.9rem;
                min-width: 0;
                box-sizing: border-box;
                transition: border-color 0.16s ease, transform 0.16s ease, box-shadow 0.16s ease;
            }
            .ws-member-card:hover {
                border-color: var(--text-secondary);
                transform: translateY(-1px);
                box-shadow: 0 8px 22px rgba(0, 0, 0, 0.05);
            }
            .ws-member-top {
                display: flex;
                align-items: flex-start;
                justify-content: space-between;
                gap: 0.9rem;
            }
            .ws-member-identity {
                display: flex;
                align-items: center;
                gap: 0.85rem;
                min-width: 0;
                flex: 1;
            }
            .ws-member-avatar {
                width: 48px;
                height: 48px;
                border-radius: 12px;
                background: var(--surface-100, rgba(128,128,128,0.08));
                color: var(--text-primary);
                border: 1px solid var(--border-color);
                display: flex;
                align-items: center;
                justify-content: center;
                font-weight: 800;
                font-size: 1.05rem;
                flex-shrink: 0;
                position: relative;
                overflow: hidden;
            }
            .ws-member-avatar.is-creator { border-color: rgba(16, 185, 129, 0.55); }
            .ws-member-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
            .ws-member-status-dot {
                position: absolute;
                bottom: 2px;
                right: 2px;
                width: 10px;
                height: 10px;
                border-radius: 50%;
                border: 2px solid var(--bg-card);
            }
            .ws-member-pill {
                display: inline-flex;
                align-items: center;
                gap: 0.3rem;
                font-size: 0.68rem;
                font-weight: 700;
                padding: 0.16rem 0.55rem;
                border-radius: 999px;
                border: 1px solid var(--border-color);
                background: var(--bg-card);
                color: var(--text-primary);
                white-space: nowrap;
            }
            .ws-member-pill.creator { background: #ecfdf5; border-color: #a7f3d0; color: #065f46; }
            .ws-member-pill.blocked { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
            .ws-member-pill.restricted { background: #fffbeb; border-color: #fde68a; color: #92400e; }
            .ws-member-pill.muted { background: var(--surface-50, rgba(128,128,128,0.06)); color: var(--text-secondary); }
            .ws-member-footer {
                margin: 0 -1.25rem;
                padding: 0.68rem 1.25rem;
                background: var(--surface-50, rgba(128,128,128,0.04));
                border-top: 1px solid var(--border-color);
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.6rem;
                flex-wrap: wrap;
                font-size: 0.74rem;
            }
            .ws-member-id-btn {
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                font-size: 0.72rem;
                font-weight: 700;
                color: var(--text-primary);
                background: var(--bg-card);
                border: 1px solid var(--border-color);
                border-radius: 6px;
                padding: 0.16rem 0.5rem;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 0.3rem;
            }
            .ws-member-id-btn:hover { border-color: var(--text-secondary); }
            .ws-member-chip {
                font-size: 0.67rem;
                font-weight: 700;
                color: var(--text-secondary);
                background: var(--bg-card);
                border: 1px solid var(--border-color);
                border-radius: 5px;
                padding: 0.12rem 0.45rem;
            }
            .ws-member-chip.warn { background: #fffbeb; border-color: #fde68a; color: #92400e; }
            .ws-member-chip.err { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
            .ws-member-action-btn {
                height: 32px;
                padding: 0 0.85rem;
                border-radius: 8px;
                border: 1px solid var(--border-color);
                background: var(--bg-card);
                color: var(--text-primary);
                font-size: 0.76rem;
                font-weight: 700;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 0.35rem;
                flex-shrink: 0;
                transition: border-color 0.15s ease, background 0.15s ease;
            }
            .ws-member-action-btn:hover {
                border-color: var(--text-secondary);
                background: var(--surface-50, rgba(128,128,128,0.08));
            }
            .ws-role-filter-row {
                display: flex;
                align-items: center;
                gap: 0.45rem;
                overflow-x: auto;
                -webkit-overflow-scrolling: touch;
                scrollbar-width: none;
                padding-bottom: 2px;
            }
            .ws-role-filter-row::-webkit-scrollbar { display: none; }
            .ws-role-filter-pill {
                display: inline-flex;
                align-items: center;
                gap: 0.35rem;
                height: 32px;
                padding: 0 0.78rem;
                border-radius: 999px;
                border: 1px solid #e4e6e9;
                background: #ffffff;
                color: #475569;
                font-size: 0.76rem;
                font-weight: 700;
                white-space: nowrap;
                flex-shrink: 0;
                cursor: pointer;
                transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
            }
            .ws-role-filter-pill:hover {
                background: #fafafa;
                border-color: #cbd5e1;
                color: #09090b;
            }
            .ws-role-filter-pill.active {
                background: #F4F5F6;
                border-color: #94a3b8;
                color: #09090b;
            }
            .ws-rf-count {
                font-size: 0.69rem;
                font-weight: 800;
                color: #64748b;
            }
            .ws-role-filter-pill.active .ws-rf-count {
                color: #09090b;
            }
            @media (max-width: 640px) {
                .ws-members-grid { grid-template-columns: 1fr; }
                .ws-view-pro .ws-hero-body { padding: 1.85rem 1.25rem 1.4rem; }
                .ws-view-pro.tier-small_business .ws-hero-banner,
                .ws-view-pro.tier-large .ws-hero-banner,
                .ws-view-pro.tier-max .ws-hero-banner { min-height: 230px; }
            }

            @media (prefers-reduced-motion: reduce) {
                .ws-view-pro.tier-max .ws-hero-banner,
                .ws-view-pro.tier-large .ws-hero-banner,
                .ws-view-pro.tier-max::before,
                .ws-view-pro .ws-hero-sheen,
                .ws-growth-deck::after,
                .ws-growth-fill { animation: none !important; }
                .ws-view-pro .ws-hero-bg-layer img { transform: none !important; }
            }
        </style>
        <div class="workspace-view-wrapper ws-view-pro tier-${activePlanTier}">

            <!-- 1. PLAN-ADAPTIVE WORKSPACE HERO (SCROLL-ANIMATED) -->
            <div class="ws-hero-banner ${isMinimalTier && hasImageHero ? 'has-normal-banner' : ''}" id="hub-hero-banner" style="${!isMinimalTier ? heroFrameCss : ''}">
                ${hasImageHero ? `
                    <div class="ws-hero-bg-layer">
                        <img id="ws-hero-bg-img" src="${escapeHtml(effectiveBannerUrl)}" alt="">
                    </div>
                ` : ''}
                <div class="ws-hero-scrim"></div>
                <div class="ws-hero-sheen" aria-hidden="true"></div>

                <div class="ws-hero-body">
                    <div style="display: flex; gap: 1.15rem; align-items: center; max-width: 700px; min-width: 0;">
                        <div class="ws-hero-avatar ${safeHeroLogo ? 'has-logo-img' : ''}" id="btn-hero-logo-box" title="Workspace Settings" style="border-color: ${planTheme.avatarBorder};">
                            ${safeHeroLogo ? `
                                <img src="${escapeHtml(safeHeroLogo)}" alt="${escapeHtml(wsDisplayName)}" style="width:100%; height:100%; object-fit:cover; padding:0; display:block; border-radius:16px;">
                            ` : `
                                <span style="font-size: 2rem; font-weight: 800; color: ${heroIsLightSurface ? 'var(--text-primary)' : '#ffffff'}; letter-spacing: -0.04em;">
                                    ${escapeHtml((wsDisplayName.charAt(0) || 'W').toUpperCase())}
                                </span>
                            `}
                        </div>

                        <div style="min-width: 0;">
                            <div style="display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; margin-bottom: 0.3rem;">
                                ${renderPlanTierBadgeHtml(activePlanTier)}
                                <span class="ws-hero-pill active">Active</span>
                                <span class="ws-hero-pill">${escapeHtml(roleUpper.replace('_', ' '))}</span>
                                ${wsInfo.industry ? `<span class="ws-hero-pill">${escapeHtml(wsInfo.industry)}</span>` : ''}
                            </div>
                            <h1 style="font-size: clamp(1.5rem, 2.3vw, 2rem); font-weight: 800; margin: 0; letter-spacing: -0.028em; line-height: 1.12; color: ${heroIsLightSurface ? 'var(--text-primary)' : '#ffffff'};">
                                ${escapeHtml(wsDisplayName)}
                            </h1>
                            <p style="margin: 0.32rem 0 0 0; font-size: 0.88rem; color: ${heroIsLightSurface ? 'var(--text-secondary)' : '#d4d4d8'}; line-height: 1.45;">
                                ${escapeHtml(wsTagline)}
                            </p>
                        </div>
                    </div>

                    <div class="ws-hero-body-spacer" style="flex:1;"></div>
                </div>

                <div class="ws-hero-strip">
                    <div style="display: flex; align-items: center; gap: 0.45rem;">
                        <span style="opacity: 0.72; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em;">ID</span>
                        <code id="hero-ws-id-text" class="ws-strip-id">${escapeHtml(wsIdString)}</code>
                        <button type="button" id="btn-copy-workspace-id" class="btn-icon-subtle" title="Copy Workspace ID" style="background: transparent; border: none; color: #3f3f46; opacity: 0.88; cursor: pointer; display: flex; align-items: center; padding: 0.15rem;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                        </button>
                    </div>

                    <div style="display: flex; align-items: center; gap: 0.4rem;">
                        <span style="opacity: 0.72; font-size: 0.72rem; text-transform: uppercase;">Owner</span>
                        <span class="ws-strip-val">${escapeHtml(adminNameDisp)}</span>
                    </div>

                    <div style="display: flex; align-items: center; gap: 0.4rem;">
                        <span style="opacity: 0.88;">${escapeHtml(adminEmailDisp)}</span>
                    </div>

                    <div style="display: flex; align-items: center; gap: 0.4rem;">
                        <span id="hero-members-badge-text" class="ws-strip-val">Loading members...</span>
                    </div>

                    <div style="margin-left: auto; display:flex; align-items:center; gap:0.55rem; flex-wrap:wrap;">
                        <span style="opacity: 0.82;">Since ${escapeHtml(establishedStr)}</span>
                        ${isAdmin ? `
                            <button type="button" id="btn-hero-edit-workspace" class="ws-strip-btn">
                                Manage Plan
                            </button>
                        ` : ''}
                    </div>
                </div>
            </div>

            <!-- 2. SUMMARY METRICS WITH ANALYTICS SPARKLINES -->
            <div class="ws-stat-grid">
                <div class="ws-metric-card" data-nav-route="/products" role="button" tabindex="0">
                    <div class="ws-metric-left">
                        <div class="ws-metric-icon ico-blue">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                        </div>
                        <div>
                            <div style="font-size: 0.69rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.055em;">Products</div>
                            <div style="font-size: 1.45rem; font-weight: 800; color: var(--text-primary); line-height: 1.15; margin-top: 2px;">${activeProductsCount}</div>
                            <div style="font-size: 0.71rem; color: var(--text-muted); margin-top: 2px;">${lowStockCount > 0 ? `${lowStockCount} low stock` : 'Healthy stock'}</div>
                        </div>
                    </div>
                    <svg class="ws-metric-spark" viewBox="0 0 80 34" fill="none" aria-hidden="true">
                        <path d="M2 28 C14 26, 20 18, 32 20 C44 22, 52 10, 64 12 C70 13, 73 8, 76 6 L76 34 L2 34 Z" fill="rgba(37,99,235,0.10)"/>
                        <path d="M2 28 C14 26, 20 18, 32 20 C44 22, 52 10, 64 12 C70 13, 73 8, 76 6" stroke="#3b82f6" stroke-width="2" stroke-linecap="round"/>
                        <circle cx="76" cy="6" r="2.6" fill="#2563eb"/>
                    </svg>
                </div>

                <div class="ws-metric-card" data-nav-route="/categories" role="button" tabindex="0">
                    <div class="ws-metric-left">
                        <div class="ws-metric-icon ico-violet">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>
                        </div>
                        <div>
                            <div style="font-size: 0.69rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.055em;">Categories</div>
                            <div style="font-size: 1.45rem; font-weight: 800; color: var(--text-primary); line-height: 1.15; margin-top: 2px;">${activeCategoriesCount}</div>
                            <div style="font-size: 0.71rem; color: var(--text-muted); margin-top: 2px;">Organized catalog</div>
                        </div>
                    </div>
                    <svg class="ws-metric-spark" viewBox="0 0 80 34" fill="none" aria-hidden="true">
                        <path d="M2 24 C14 22, 24 14, 36 16 C48 18, 56 12, 76 9 L76 34 L2 34 Z" fill="rgba(124,58,237,0.11)"/>
                        <path d="M2 24 C14 22, 24 14, 36 16 C48 18, 56 12, 76 9" stroke="#7c3aed" stroke-width="2" stroke-linecap="round"/>
                        <circle cx="76" cy="9" r="2.6" fill="#7c3aed"/>
                    </svg>
                </div>

                <div class="ws-metric-card" data-nav-route="/customer-panel" role="button" tabindex="0">
                    <div class="ws-metric-left">
                        <div class="ws-metric-icon ico-emerald">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                        </div>
                        <div>
                            <div style="font-size: 0.69rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.055em;">Storefront</div>
                            <div style="font-size: 1.2rem; font-weight: 800; color: var(--text-primary); line-height: 1.25; margin-top: 2px; display: flex; align-items: center; gap: 0.4rem;">
                                <span style="width: 7px; height: 7px; border-radius: 50%; background: ${isStoreLive ? '#10b981' : '#d97706'};"></span>
                                ${isStoreLive ? 'Live' : 'Draft'}
                            </div>
                            <div style="font-size: 0.71rem; color: var(--text-muted); margin-top: 2px;">${isStoreLive ? 'Public catalog' : 'Setup ready'}</div>
                        </div>
                    </div>
                    <svg class="ws-metric-spark" viewBox="0 0 80 34" fill="none" aria-hidden="true">
                        <path d="M2 26 C18 28, 28 16, 40 20 C52 24, 62 10, 76 13 L76 34 L2 34 Z" fill="rgba(16,185,129,0.13)"/>
                        <path d="M2 26 C18 28, 28 16, 40 20 C52 24, 62 10, 76 13" stroke="#10b981" stroke-width="2" stroke-linecap="round"/>
                        <circle cx="76" cy="13" r="2.6" fill="#059669"/>
                    </svg>
                </div>

                <div class="ws-metric-card" data-nav-route="/members" role="button" tabindex="0">
                    <div class="ws-metric-left">
                        <div class="ws-metric-icon ico-amber">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                        </div>
                        <div>
                            <div style="font-size: 0.69rem; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.055em;">Team Members</div>
                            <div id="stat-members-count" style="font-size: 1.45rem; font-weight: 800; color: var(--text-primary); line-height: 1.15; margin-top: 2px;">1</div>
                            <div style="font-size: 0.71rem; color: var(--text-muted); margin-top: 2px;">Up to ${planSeatLabel} seats</div>
                        </div>
                    </div>
                    <svg class="ws-metric-spark" viewBox="0 0 80 34" fill="none" aria-hidden="true">
                        <path d="M2 27 C16 25, 28 22, 42 18 C54 14, 66 10, 76 8 L76 34 L2 34 Z" fill="rgba(217,119,6,0.13)"/>
                        <path d="M2 27 C16 25, 28 22, 42 18 C54 14, 66 10, 76 8" stroke="#d97706" stroke-width="2" stroke-linecap="round"/>
                        <circle cx="76" cy="8" r="2.6" fill="#d97706"/>
                    </svg>
                </div>
            </div>

            <!-- 3. ANALYTICS AND WORKSPACE CONTROLS BAR -->
            <div class="ws-options-bar">
                <div style="display:flex; align-items:center; gap:0.75rem;">
                    <div class="ws-metric-icon" style="width:36px; height:36px;">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
                    </div>
                    <div>
                        <div style="font-size:0.9rem; font-weight:800; color:var(--text-primary);">Analytics and Controls</div>
                        <div style="font-size:0.74rem; color:var(--text-secondary);">Jump directly to reporting, catalog, settings, or usage management.</div>
                    </div>
                </div>
                <div class="ws-opt-pills" style="gap:0.65rem;">
                    <div class="ws-seg-group">
                        <button type="button" class="ws-opt-btn is-featured" data-nav-route="/overview">Analytics</button>
                        <button type="button" class="ws-opt-btn" data-nav-route="/products">Products</button>
                        <button type="button" class="ws-opt-btn" data-nav-route="/settings">Settings</button>
                        <button type="button" class="ws-opt-btn" data-nav-route="/subscription">Management</button>
                    </div>
                    ${canManageWorkers ? `
                        <button type="button" id="btn-trigger-invite-hub" class="ws-opt-btn" style="height:36px; padding:0 1rem; border-radius:10px; border:1px solid var(--border-color); background:var(--bg-card); color:var(--text-primary); font-weight:700;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                            <span>Invite Member</span>
                        </button>
                    ` : ''}
                </div>
            </div>

            <!-- 3B. GROWTH AND CAPACITY PROGRESS BARS -->
            <div class="ws-growth-deck">
                <div class="ws-growth-head">
                    <div>
                        <div style="font-size:0.9rem; font-weight:800; color:var(--text-primary);">Growth and Capacity</div>
                        <div style="font-size:0.74rem; color:var(--text-secondary);">Live readiness indicators across catalog, inventory health, and team seats.</div>
                    </div>
                    <button type="button" class="ws-opt-btn" data-nav-route="/subscription" style="height:32px; font-size:0.76rem;">View Limits</button>
                </div>
                <div class="ws-growth-grid">
                    <div class="ws-growth-item">
                        <div class="ws-growth-top">
                            <span>Catalog Readiness</span>
                            <span class="ws-growth-pct" style="color:#0284c7;">${catalogReadinessPct}%</span>
                        </div>
                        <div class="ws-growth-track">
                            <div class="ws-growth-fill is-slate" style="width:${catalogReadinessPct}%; animation-delay:40ms;"></div>
                        </div>
                        <div class="ws-growth-sub">
                            <span>${activeProductsCount} active items</span>
                            <span>Target ${catalogGoal}</span>
                        </div>
                    </div>

                    <div class="ws-growth-item">
                        <div class="ws-growth-top">
                            <span>Category Balance</span>
                            <span class="ws-growth-pct" style="color:#4f46e5;">${categoryBalancePct}%</span>
                        </div>
                        <div class="ws-growth-track">
                            <div class="ws-growth-fill is-indigo" style="width:${categoryBalancePct}%; animation-delay:110ms;"></div>
                        </div>
                        <div class="ws-growth-sub">
                            <span>${activeCategoriesCount} groups</span>
                            <span>Organized</span>
                        </div>
                    </div>

                    <div class="ws-growth-item">
                        <div class="ws-growth-top">
                            <span>Inventory Health</span>
                            <span class="ws-growth-pct" style="color:${inventoryHealthPct >= 75 ? '#059669' : '#d97706'};">${inventoryHealthPct}%</span>
                        </div>
                        <div class="ws-growth-track">
                            <div class="ws-growth-fill ${inventoryHealthPct >= 75 ? 'is-emerald' : 'is-amber'}" style="width:${inventoryHealthPct}%; animation-delay:180ms;"></div>
                        </div>
                        <div class="ws-growth-sub">
                            <span>${lowStockCount > 0 ? `${lowStockCount} low stock` : 'Fully stocked'}</span>
                            <span>${activeProductsCount - lowStockCount} healthy</span>
                        </div>
                    </div>

                    <div class="ws-growth-item">
                        <div class="ws-growth-top">
                            <span>Team Seat Usage</span>
                            <span id="ws-growth-seats-pct" class="ws-growth-pct" style="color:#b45309;">${seatUsagePct}%</span>
                        </div>
                        <div class="ws-growth-track">
                            <div id="ws-growth-seats-fill" class="ws-growth-fill is-amber" style="width:${seatUsagePct}%; animation-delay:250ms;"></div>
                        </div>
                        <div class="ws-growth-sub">
                            <span id="ws-growth-seats-val">1 active seat</span>
                            <span>Up to ${planSeatLabel} seats</span>
                        </div>
                    </div>
                </div>
            </div>

            <!-- ======================================================== -->
            <!-- 4. CORE TWO-COLUMN ARCHITECTURE (EXPANDED ENTERPRISE CONSOLE) -->
            <!-- ======================================================== -->
            <div style="display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 2rem; align-items: start; margin-bottom: 2.25rem;">
                
                <!-- ======================== LEFT COLUMN ======================== -->
                <div style="display: flex; flex-direction: column; gap: 1.75rem;">
                    
                    <!-- RECENT ACTIVITY FEED (TIMELINE) -->
                    <div class="card" style="background: var(--bg-card); border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.65rem 1.75rem; box-shadow: 0 10px 30px -5px rgba(0,0,0,0.03);">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.25rem; gap: 0.75rem;">
                            <h3 style="margin: 0; font-size: 1.1rem; font-weight: 800; color: var(--text-primary); display: flex; align-items: center; gap: 0.5rem;">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>
                                Recent Activity
                            </h3>
                            <button type="button" class="ws-opt-btn" data-nav-route="/overview" style="height:32px; font-size:0.76rem; padding:0 0.85rem;">
                                View All Activity
                            </button>
                        </div>

                        <div class="ws-timeline">
                            <div class="ws-timeline-item">
                                <span class="ws-timeline-dot" style="background:#3b82f6;"></span>
                                <div style="display: flex; align-items: center; gap: 0.85rem; min-width: 0;">
                                    <div class="ws-metric-icon ico-blue" style="width:36px; height:36px; border-radius:10px;">
                                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>
                                    </div>
                                    <div style="min-width:0;">
                                        <div style="font-size: 0.88rem; font-weight: 700; color: var(--text-primary);">Product Catalog Synced</div>
                                        <div style="font-size: 0.76rem; color: var(--text-secondary); margin-top: 0.1rem;">${activeProductsCount} active inventory products ready</div>
                                    </div>
                                </div>
                                <span class="ws-status-pill live">Live</span>
                            </div>

                            <div class="ws-timeline-item">
                                <span class="ws-timeline-dot" style="background:#8b5cf6;"></span>
                                <div style="display: flex; align-items: center; gap: 0.85rem; min-width: 0;">
                                    <div class="ws-metric-icon ico-violet" style="width:36px; height:36px; border-radius:10px;">
                                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path></svg>
                                    </div>
                                    <div style="min-width:0;">
                                        <div style="font-size: 0.88rem; font-weight: 700; color: var(--text-primary);">Customer Storefront</div>
                                        <div style="font-size: 0.76rem; color: var(--text-secondary); margin-top: 0.1rem;">${isStoreLive ? 'Online storefront is active and public' : 'Storefront in draft mode'}</div>
                                    </div>
                                </div>
                                <span class="ws-status-pill ${isStoreLive ? 'pub' : 'warn'}">${isStoreLive ? 'Published' : 'Draft'}</span>
                            </div>

                            <div class="ws-timeline-item">
                                <span class="ws-timeline-dot" style="background:#10b981;"></span>
                                <div style="display: flex; align-items: center; gap: 0.85rem; min-width: 0;">
                                    <div class="ws-metric-icon ico-emerald" style="width:36px; height:36px; border-radius:10px;">
                                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>
                                    </div>
                                    <div style="min-width:0;">
                                        <div style="font-size: 0.88rem; font-weight: 700; color: var(--text-primary);">Invoice Designer Updated</div>
                                        <div style="font-size: 0.76rem; color: var(--text-secondary); margin-top: 0.1rem;">Professional 4-template PDF bills and quotes</div>
                                    </div>
                                </div>
                                <span class="ws-status-pill sync">Ready</span>
                            </div>
                        </div>
                    </div>

                    <!-- QUICK ACTIONS HUB -->
                    <div class="card" style="background: var(--bg-card); border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 10px 30px -5px rgba(0,0,0,0.03);">
                        <h3 style="margin: 0 0 1.25rem 0; font-size: 1.15rem; font-weight: 800; color: var(--text-primary); display: flex; align-items: center; gap: 0.5rem;">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                            Quick Actions
                        </h3>

                        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 0.85rem;">
                            
                            <!-- Action 1: Invite Member -->
                            ${canManageWorkers ? `
                                <div id="qa-invite-worker" style="padding: 1rem; background: var(--surface-50); border: 1px solid var(--border-color); border-radius: 12px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; transition: all 0.15s ease;">
                                    <div style="display: flex; align-items: center; gap: 0.75rem;">
                                        <div style="width: 36px; height: 36px; border-radius: 8px; background: var(--surface-100); border: 1px solid var(--border-color); color: var(--text-primary); display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>
                                        </div>
                                        <div>
                                            <div style="font-weight: 700; font-size: 0.86rem; color: var(--text-primary);">Invite Worker</div>
                                            <div style="font-size: 0.74rem; color: var(--text-secondary);">Add new staff to workspace</div>
                                        </div>
                                    </div>
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted);"><polyline points="9 18 15 12 9 6"></polyline></svg>
                                </div>
                            ` : ''}

                            <!-- Action 2: Add Product -->
                            <div data-nav-route="/products" role="button" tabindex="0" style="padding: 1rem; background: var(--surface-50); border: 1px solid var(--border-color); border-radius: 12px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; transition: all 0.15s ease;">
                                <div style="display: flex; align-items: center; gap: 0.75rem;">
                                    <div style="width: 36px; height: 36px; border-radius: 8px; background: var(--surface-100); border: 1px solid var(--border-color); color: var(--text-primary); display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"></path></svg>
                                    </div>
                                    <div>
                                        <div style="font-weight: 700; font-size: 0.86rem; color: var(--text-primary);">Add Product</div>
                                        <div style="font-size: 0.74rem; color: var(--text-secondary);">Create new catalog item</div>
                                    </div>
                                </div>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted);"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </div>

                            <!-- Action 3: New Invoice -->
                            <div data-nav-route="/invoices/customer" role="button" tabindex="0" style="padding: 1rem; background: var(--surface-50); border: 1px solid var(--border-color); border-radius: 12px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; transition: all 0.15s ease;">
                                <div style="display: flex; align-items: center; gap: 0.75rem;">
                                    <div style="width: 36px; height: 36px; border-radius: 8px; background: var(--surface-100); border: 1px solid var(--border-color); color: var(--text-primary); display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                                    </div>
                                    <div>
                                        <div style="font-weight: 700; font-size: 0.86rem; color: var(--text-primary);">PDF Invoice</div>
                                        <div style="font-size: 0.74rem; color: var(--text-secondary);">Generate sales quote or bill</div>
                                    </div>
                                </div>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted);"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </div>

                            <!-- Action 4: Customer Panel -->
                            <div data-nav-route="/customer-panel" role="button" tabindex="0" style="padding: 1rem; background: var(--surface-50); border: 1px solid var(--border-color); border-radius: 12px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; transition: all 0.15s ease;">
                                <div style="display: flex; align-items: center; gap: 0.75rem;">
                                    <div style="width: 36px; height: 36px; border-radius: 8px; background: var(--surface-100); border: 1px solid var(--border-color); color: var(--text-primary); display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path></svg>
                                    </div>
                                    <div>
                                        <div style="font-weight: 700; font-size: 0.86rem; color: var(--text-primary);">Customer Storefront</div>
                                        <div style="font-size: 0.74rem; color: var(--text-secondary);">Setup online store & catalog</div>
                                    </div>
                                </div>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted);"><polyline points="9 18 15 12 9 6"></polyline></svg>
                            </div>

                        </div>
                    </div>

                </div>

                <!-- ======================== RIGHT COLUMN ======================== -->
                <div style="display: flex; flex-direction: column; gap: 1.75rem;">
                    
                    <!-- WORKSPACE INFORMATION CARD -->
                    <div class="card ${wsInfoDark ? 'ws-info-dark' : ''}" style="background: var(--bg-card); border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.75rem; box-shadow: 0 10px 30px -5px rgba(0,0,0,0.03);">
                        <div class="ws-info-divider" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; border-bottom: 1px solid var(--border-color); padding-bottom: 0.85rem;">
                            <h3 class="ws-info-title" style="margin: 0; font-size: 1.1rem; font-weight: 800; color: var(--text-primary);">Workspace Information</h3>
                            ${isAdmin ? `
                                <button type="button" id="btn-side-edit-ws" class="btn-icon-subtle" title="Edit Workspace" style="background:transparent; border:none; color:var(--text-muted); cursor:pointer; padding:0.2rem;">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                                </button>
                            ` : ''}
                        </div>

                        <!-- Mini Logo and Name Block -->
                        <div style="display: flex; align-items: center; gap: 0.85rem; margin-bottom: 1rem;">
                            <div class="ws-info-avatar" style="width: 44px; height: 44px; border-radius: 12px; background: var(--surface-100); border: 1px solid var(--border-color); color: var(--text-primary); display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 1.25rem; flex-shrink: 0;">
                                ${escapeHtml((wsDisplayName.charAt(0) || 'W').toUpperCase())}
                            </div>
                            <div style="min-width: 0;">
                                <div class="ws-info-value" style="font-weight: 800; font-size: 1.05rem; color: var(--text-primary);">${escapeHtml(wsDisplayName)}</div>
                                <span class="ws-info-pill" style="display: inline-block; margin-top: 0.22rem; padding: 0.16rem 0.58rem; border-radius: 6px; background: var(--surface-100); border: 1px solid var(--border-color); color: var(--text-primary); font-size: 0.7rem; font-weight: 700; text-transform: uppercase;">${escapeHtml(roleUpper.replace('_', ' '))}</span>
                            </div>
                        </div>

                        <p class="ws-info-sub" style="font-size: 0.84rem; color: var(--text-secondary); line-height: 1.48; margin: 0 0 1.25rem 0;">
                            ${escapeHtml(wsInfo.description || 'This workspace is configured for catalog management, stock control, and collaborative team sales.')}
                        </p>

                        <!-- Key Details List -->
                        <div style="display: flex; flex-direction: column; gap: 0.85rem; font-size: 0.84rem;">
                            
                            <div class="ws-info-divider" style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 0.65rem; border-bottom: 1px solid var(--border-color); gap: 0.75rem;">
                                <span class="ws-info-label" style="color: var(--text-muted); display:flex; align-items:center; gap:0.45rem;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                                    Workspace ID
                                </span>
                                <span class="ws-info-pill" style="font-family: ui-monospace, monospace; font-weight: 700; color: var(--text-primary); font-size: 0.8rem; background: var(--surface-50); padding: 0.16rem 0.55rem; border-radius: 6px; border: 1px solid var(--border-color);">${escapeHtml(wsIdString)}</span>
                            </div>

                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;">
                                <span class="ws-info-label" style="color: var(--text-muted); display:flex; align-items:center; gap:0.45rem;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                                    Founder / Admin
                                </span>
                                <span class="ws-info-value" style="font-weight: 700; color: var(--text-primary);">${escapeHtml(adminNameDisp)}</span>
                            </div>

                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;">
                                <span class="ws-info-label" style="color: var(--text-muted); display:flex; align-items:center; gap:0.45rem;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
                                    Contact Email
                                </span>
                                <span class="ws-info-value" style="font-weight: 600; color: var(--text-primary); font-size: 0.82rem;">${escapeHtml(adminEmailDisp)}</span>
                            </div>

                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;">
                                <span class="ws-info-label" style="color: var(--text-muted); display:flex; align-items:center; gap:0.45rem;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                                    Established
                                </span>
                                <span class="ws-info-value" style="font-weight: 700; color: var(--text-primary);" title="${escapeHtml(foundedExactStr)}">${escapeHtml(establishedStr)}</span>
                            </div>

                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;">
                                <span class="ws-info-label" style="color: var(--text-muted); display:flex; align-items:center; gap:0.45rem;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                                    Last Modified
                                </span>
                                <span class="ws-info-value" style="font-weight: 600; color: var(--text-primary); font-size: 0.8rem;">${escapeHtml(lastUpdatedStr)}</span>
                            </div>

                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;">
                                <span class="ws-info-label" style="color: var(--text-muted); display:flex; align-items:center; gap:0.45rem;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
                                    Updated By
                                </span>
                                <span class="ws-info-value" style="font-weight: 600; color: var(--text-primary); font-size: 0.8rem;">${escapeHtml(updatorEmailDisp)}</span>
                            </div>

                            <div class="ws-info-divider" style="display: flex; justify-content: space-between; align-items: center; padding-top: 0.65rem; border-top: 1px solid var(--border-color); gap: 0.75rem;">
                                <span class="ws-info-label" style="color: var(--text-muted); display:flex; align-items:center; gap:0.45rem;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                    Workspace Status
                                </span>
                                <span class="badge ws-info-pill status-ok" style="background: var(--surface-100); color: var(--text-primary); font-weight: 700; font-size: 0.74rem; border: 1px solid var(--border-color);">Active</span>
                            </div>

                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;">
                                <span class="ws-info-label" style="color: var(--text-muted); display:flex; align-items:center; gap:0.45rem;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                    Protection
                                </span>
                                <span class="badge ws-info-pill" style="background: var(--surface-100); color: var(--text-primary); font-weight: 700; font-size: 0.74rem; border: 1px solid var(--border-color);">Protected</span>
                            </div>

                            <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem;">
                                <span class="ws-info-label" style="color: var(--text-muted); display:flex; align-items:center; gap:0.45rem;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg>
                                    Base Currency
                                </span>
                                <span class="ws-info-currency" style="font-weight: 800; color: var(--text-primary); font-family: ui-monospace, monospace; font-size: 0.96rem;">${escapeHtml(wsInfo.currencySymbol || '$')}</span>
                            </div>

                        </div>
                    </div>

                    ${canManageWorkers ? `
                        <!-- PENDING JOIN REQUESTS CARD (Admin & Co-Admin only) -->
                        <div id="join-requests-section" class="card" style="display:none; background: var(--bg-card); border: 1.5px solid var(--border-color); border-radius: 18px; padding: 1.5rem; box-shadow: 0 10px 30px -5px rgba(0,0,0,0.03);">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.85rem;">
                                <div style="display: flex; align-items: center; gap: 0.5rem;">
                                    <h3 style="margin: 0; font-size: 1.15rem; font-weight: 800; color: var(--text-primary);">Join Requests</h3>
                                    <span id="join-requests-count-badge" style="background: var(--surface-100); color: var(--text-secondary); border: 1.5px solid var(--border-color); font-size: 0.75rem; font-weight: 700; padding: 0.15rem 0.55rem; border-radius: 999px;">0</span>
                                </div>
                                <span style="font-size:0.75rem; color:var(--text-muted); font-weight:600;">Admin and Co-Admin Approval</span>
                            </div>
                            <div id="join-requests-container" style="display: flex; flex-direction: column; gap: 0.65rem;">
                                <!-- Dynamic Requests -->
                            </div>
                        </div>
                    ` : ''}

                </div>

            </div>

            <!-- ======================================================== -->
            <!-- 5. FULL-WIDTH ENTERPRISE MEMBERS DIRECTORY & MANAGEMENT  -->
            <!-- ======================================================== -->
            <div class="card" style="background: var(--bg-card); border: 1.5px solid var(--border-color); border-radius: 20px; padding: 1.85rem 2rem; box-shadow: 0 10px 30px -5px rgba(0,0,0,0.03); width: 100%; margin-top: 2rem; margin-bottom: 2.5rem; box-sizing: border-box;">
                
                <!-- Members Header -->
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.25rem; flex-wrap: wrap; gap: 1rem;">
                    <div style="display: flex; align-items: center; gap: 0.75rem;">
                        <div style="width: 40px; height: 40px; border-radius: 12px; background: var(--surface-100); border: 1px solid var(--border-color); color: var(--text-primary); display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
                        </div>
                        <div>
                            <div style="display: flex; align-items: center; gap: 0.55rem;">
                                <h3 style="margin: 0; font-size: 1.25rem; font-weight: 800; color: var(--text-primary); letter-spacing: -0.01em;">Members</h3>
                                <span id="members-count-badge" class="members-count-badge" style="background: var(--surface-100); color: var(--text-secondary); border: 1.5px solid var(--border-color); font-size: 0.78rem; font-weight: 800; padding: 0.15rem 0.65rem; border-radius: 999px;">...</span>
                            </div>
                            <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 0.15rem;">Manage workspace team members, role assignments, staff permissions, and usage</div>
                        </div>
                    </div>
                    
                    ${canManageWorkers ? `
                        <button type="button" id="btn-quick-invite-member" class="btn btn-sm btn-primary" style="font-weight: 700; font-size: 0.82rem; padding: 0.5rem 1.15rem; border-radius: 8px; display: inline-flex; align-items: center; gap: 0.45rem;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>
                            <span>Invite Member</span>
                        </button>
                    ` : ''}
                </div>

                <!-- Search & Role Filter Bar -->
                <div style="display: flex; flex-direction: column; gap: 0.7rem; margin-bottom: 1.25rem;">
                    <div style="position: relative;">
                        <input type="text" id="member-search-input" class="form-control" placeholder="Search members by name, email, role, or ID..." style="padding-left: 2.4rem; font-size: 0.86rem; height: 42px; border-radius: 10px; width: 100%;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="position: absolute; left: 0.9rem; top: 50%; transform: translateY(-50%); color: var(--text-muted);"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                    </div>
                    <div id="member-role-filters" class="ws-role-filter-row" role="tablist" aria-label="Filter members by role">
                        <button type="button" class="ws-role-filter-pill active" data-role-filter="all">All <span class="ws-rf-count" id="rf-count-all">0</span></button>
                        <button type="button" class="ws-role-filter-pill" data-role-filter="admin">Admin <span class="ws-rf-count" id="rf-count-admin">0</span></button>
                        <button type="button" class="ws-role-filter-pill" data-role-filter="coadmin">Co-Admin <span class="ws-rf-count" id="rf-count-coadmin">0</span></button>
                        <button type="button" class="ws-role-filter-pill" data-role-filter="worker">Worker <span class="ws-rf-count" id="rf-count-worker">0</span></button>
                        <button type="button" class="ws-role-filter-pill" data-role-filter="pending">Pending <span class="ws-rf-count" id="rf-count-pending">0</span></button>
                    </div>
                </div>

                <!-- Members Cards Grid (Responsive 2-Column Executive Cards) -->
                <div id="members-cards-container" class="ws-members-grid">
                    <!-- Dynamic Member Cards Rendered by Snapshot -->
                    <div style="padding: 2.5rem; text-align:center; color: var(--text-muted); font-size: 0.88rem;">
                        Loading workspace members...
                    </div>
                </div>

            </div>

            <!-- ======================================================== -->
            <!-- ======================================================== -->
            <!-- 5. INVITE WORKER MODAL / DRAWER                          -->
            <!-- ======================================================== -->
            <!-- ======================================================== -->
            <!-- ======================================================== -->
            <!-- 5. INVITE WORKER MODAL / DRAWER (Clean Single-Column Layout) -->
            <!-- ======================================================== -->
            <div id="add-worker-container" style="display:none; position: fixed; inset: 0; width: 100vw; height: 100vh; background: rgba(9, 9, 11, 0.72); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); z-index: 100010; align-items: center; justify-content: center; padding: 1.25rem;">
                <div class="card" style="background: #FFFFFF !important; border-radius: 20px; max-width: 480px; width: 100%; box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.22); overflow: hidden; border: 1px solid #E4E4E7 !important; animation: modalPop 0.24s cubic-bezier(0.16, 1, 0.3, 1);">
                    
                    <!-- Header -->
                    <div style="background: #FFFFFF !important; border: none !important; border-bottom: none !important; padding: 1.5rem 1.85rem 0.65rem 1.85rem; display: flex; justify-content: space-between; align-items: center;">
                        <div style="display: flex; align-items: center; gap: 0.75rem;">
                            <div style="width: 40px; height: 40px; border-radius: 12px; background: #F4F4F5; color: #09090B; display: flex; align-items: center; justify-content: center; border: 1px solid #E4E4E7; flex-shrink: 0;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>
                            </div>
                            <div>
                                <h3 style="margin: 0; font-size: 1.2rem; font-weight: 800; color: #09090B; letter-spacing: -0.02em;">Invite Team Member</h3>
                                <p style="margin: 0.15rem 0 0 0; font-size: 0.8rem; color: #71717A;">Direct workspace invitation</p>
                            </div>
                        </div>
                        <button type="button" id="btn-close-invite-modal" aria-label="Close" style="background: #F4F4F5; border: 1px solid #E4E4E7; color: #71717A; font-size: 1.25rem; cursor: pointer; width: 34px; height: 34px; border-radius: 10px; display: flex; align-items: center; justify-content: center; line-height: 1; transition: all 0.15s ease;">&times;</button>
                    </div>

                    <!-- Clean Form Body (Only Email & Worker Access) -->
                    <form id="add-worker-form" style="padding: 1rem 1.85rem 1.85rem 1.85rem; display: flex; flex-direction: column; gap: 1.25rem; background: #FFFFFF !important;">
                        <div class="form-group" style="margin: 0;">
                            <label style="font-size: 0.84rem; font-weight: 800; color: #09090B; margin-bottom: 0.45rem; display: block;">Worker Email Address *</label>
                            <input type="email" id="worker-email" required class="form-control" style="width: 100%; height: 44px; font-size: 0.92rem; background: #F4F4F5; border: 1px solid #E4E4E7; color: #09090B; border-radius: 10px; padding: 0.6rem 0.85rem; box-sizing: border-box;" placeholder="colleague@gmail.com">
                            <small style="font-size: 0.74rem; color: #71717A; margin-top: 0.35rem; display: block;">Enter the email of the person you wish to invite.</small>
                        </div>

                        <!-- Clean Initial Worker Access Note -->
                        <div style="background: #FAFAFA; border: 1px solid #E4E4E7; border-radius: 12px; padding: 0.95rem 1.1rem; display: flex; flex-direction: column; gap: 0.45rem;">
                            <div style="display: flex; align-items: center; justify-content: space-between;">
                                <span style="font-size: 0.78rem; font-weight: 800; color: #09090B; text-transform: uppercase; letter-spacing: 0.04em;">Initial Access Level</span>
                                <span style="font-size: 0.72rem; font-weight: 700; padding: 0.15rem 0.55rem; border-radius: 6px; background: #FFFFFF; color: #09090B; border: 1px solid #E4E4E7;">Worker</span>
                            </div>
                            <p style="margin: 0; font-size: 0.78rem; color: #71717A; line-height: 1.45;">
                                All members join as standard <strong>Workers</strong> with clean default access. Once they join the workspace, you can manage their restrictions or promote them to <strong>Co-Admin</strong> in the <strong>Manage Worker</strong> panel.
                            </p>
                        </div>
                        
                        <!-- Bottom Action Buttons -->
                        <div style="display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 0.25rem; border-top: 1px solid #E4E4E7; padding-top: 1.25rem;">
                            <button type="button" id="btn-cancel-worker" class="btn" style="height: 44px; font-weight: 700; background: #FFFFFF; border: 1.5px solid #E4E4E7; color: #09090B; border-radius: 12px; padding: 0 1.5rem; cursor: pointer; transition: all 0.15s ease;">Cancel</button>
                            <button type="submit" id="btn-submit-worker" class="btn" style="height: 44px; background: #09090B; border: none; color: #FFFFFF; font-weight: 700; border-radius: 12px; padding: 0 1.75rem; box-shadow: 0 2px 8px rgba(0,0,0,0.08); cursor: pointer; display: inline-flex; align-items: center; gap: 0.5rem; transition: all 0.15s ease;">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                <span>Send Invitation</span>
                            </button>
                        </div>
                    </form>
                </div>
            </div>

            <!-- ======================================================== -->
            <!-- 6. MANAGE WORKER MODAL (Wider 2-Col Layout with Promote/Demote & Temporary Blocked) -->
            <!-- ======================================================== -->
            <div id="manage-worker-container" style="display:none; position: fixed; inset: 0; width: 100vw; height: 100vh; background: rgba(9, 9, 11, 0.72); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); z-index: 100010; align-items: center; justify-content: center; padding: 1.25rem;">
                <div class="card" style="background: #FFFFFF !important; border-radius: 20px; max-width: 820px; width: 100%; box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.22); overflow: hidden; border: 1px solid #E4E4E7 !important; animation: modalPop 0.24s cubic-bezier(0.16, 1, 0.3, 1);">
                    
                    <!-- Header: Background & surface totally #FFFFFF & no border with clear spacing -->
                    <div style="background: #FFFFFF !important; border: none !important; border-bottom: none !important; padding: 1.5rem 1.85rem 0.65rem 1.85rem; display: flex; justify-content: space-between; align-items: center;">
                        <div style="display: flex; align-items: center; gap: 0.75rem;">
                            <div style="width: 40px; height: 40px; border-radius: 12px; background: #F4F4F5; color: #09090B; display: flex; align-items: center; justify-content: center; border: 1px solid #E4E4E7; flex-shrink: 0;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                            </div>
                            <div>
                                <h3 style="margin: 0; font-size: 1.25rem; font-weight: 800; color: #09090B; letter-spacing: -0.02em;">Manage Team Member</h3>
                                <p style="margin: 0.15rem 0 0 0; font-size: 0.82rem; color: #71717A;">Role transition, restriction enforcement, and temporary access suspension</p>
                            </div>
                        </div>
                        <button type="button" id="btn-close-manage-modal" aria-label="Close" style="background: #F4F4F5; border: 1px solid #E4E4E7; color: #71717A; font-size: 1.25rem; cursor: pointer; width: 34px; height: 34px; border-radius: 10px; display: flex; align-items: center; justify-content: center; line-height: 1; transition: all 0.15s ease;">&times;</button>
                    </div>

                    <!-- Wider 2-Column Body -->
                    <form id="manage-worker-form" style="padding: 1rem 1.85rem 1.85rem 1.85rem; display: flex; flex-direction: column; gap: 1.35rem; background: #FFFFFF !important; max-height: 82vh; overflow-y: auto;">
                        <input type="hidden" id="manage-email">
                        <input type="hidden" id="manage-prev-role" value="WORKER">

                        <div style="display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 1.75rem; align-items: start;">
                            
                            <!-- LEFT COLUMN: MEMBER PROFILE & ROLE SHIFT (PROMOTE / DEMOTE) & TEMPORARY BLOCKED -->
                            <div style="display: flex; flex-direction: column; gap: 1.15rem;">
                                
                                <!-- Identity Preview Card -->
                                <div style="background: #FAFAFA; border: 1px solid #E4E4E7; border-radius: 14px; padding: 0.95rem 1.15rem;">
                                    <div style="display: flex; align-items: center; gap: 0.75rem;">
                                        <div id="manage-avatar-circle" style="width: 44px; height: 44px; border-radius: 50%; background: #09090B; color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 1.05rem; flex-shrink: 0;">
                                            M
                                        </div>
                                        <div style="overflow: hidden; flex: 1;">
                                            <div id="manage-email-display" style="font-size: 0.94rem; font-weight: 800; color: #09090B; word-break: break-all;">member@gmail.com</div>
                                            <div style="display: flex; align-items: center; gap: 0.4rem; margin-top: 0.25rem; flex-wrap: wrap;">
                                                <span id="manage-role-pill-badge" style="font-size: 0.7rem; font-weight: 700; padding: 0.15rem 0.55rem; border-radius: 6px; background: #F4F4F5; color: #09090B; border: 1px solid #E4E4E7;">Worker</span>
                                                <span id="manage-status-pill-badge" style="font-size: 0.7rem; font-weight: 700; padding: 0.15rem 0.55rem; border-radius: 6px; background: #ECFDF5; color: #059669; border: 1px solid #A7F3D0;">Active</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                
                                <!-- Role Assignment with Promote / Demote UI -->
                                <div class="form-group" style="background: #FFFFFF; border: 1px solid #E4E4E7; border-radius: 14px; padding: 1.1rem; margin: 0;">
                                    <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.45rem;">
                                        <label style="font-size: 0.84rem; font-weight: 800; color: #09090B; margin: 0;">Role Assignment & Level</label>
                                        <span id="manage-role-shift-tag" style="font-size: 0.72rem; color: #71717A; font-weight: 700;">Standard Operator</span>
                                    </div>

                                    ${isAdmin ? `
                                        <select id="manage-role" class="form-control" style="width: 100%; height: 42px; font-size: 0.92rem; background: #F4F4F5; border: 1px solid #E4E4E7; color: #09090B; border-radius: 10px; padding: 0.55rem 0.85rem; font-weight: 700; box-sizing: border-box;">
                                            <option value="WORKER">Worker (Standard Operator)</option>
                                            <option value="CO_ADMIN">Co-Admin (Elevated Manager - Full Access)</option>
                                        </select>
                                    ` : '<input type="hidden" id="manage-role" value="WORKER">'}

                                    <!-- Promote / Demote Quick Action Button -->
                                    <div id="manage-role-action-box" style="margin-top: 0.85rem;">
                                        <button type="button" id="btn-quick-shift-role" style="width: 100%; height: 42px; border-radius: 10px; font-size: 0.84rem; font-weight: 800; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 0.5rem; transition: all 0.18s ease; border: 1.5px solid rgba(19, 223, 29, 1); background: #09090B; color: #FFFFFF;">
                                            <span id="btn-quick-shift-text" style="display: flex; align-items: center; justify-content: center; gap: 0.4rem;">
                                                Promote to Co-Admin
                                            </span>
                                        </button>
                                    </div>
                                </div>

                                <!-- TEMPORARY BLOCKED OPTION & FUNCTIONAL BLOCK -->
                                <div style="background: #FFFFFF; border: 1.5px solid #E4E4E7; border-radius: 14px; padding: 1.1rem;">
                                    <div style="display: flex; align-items: center; justify-content: space-between;">
                                        <div style="display: flex; align-items: center; gap: 0.65rem;">
                                            <div style="width: 34px; height: 34px; border-radius: 9px; background: #F4F4F5; color: #09090B; display: flex; align-items: center; justify-content: center; border: 1px solid #E4E4E7; flex-shrink: 0;">
                                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                            </div>
                                            <div>
                                                <strong style="font-size: 0.86rem; color: #09090B; display: block;">Temporary Blocked</strong>
                                                <span style="font-size: 0.74rem; color: #71717A;">Suspend this worker's workspace access</span>
                                            </div>
                                        </div>
                                        
                                        <!-- Self-contained custom switch toggle -->
                                        <label style="position: relative; display: inline-flex; align-items: center; cursor: pointer; user-select: none;">
                                            <input type="checkbox" id="manage-access-revoke-toggle" style="position: absolute; opacity: 0; width: 0; height: 0;">
                                            <span id="manage-toggle-track" style="width: 44px; height: 24px; background: #E4E4E7; border-radius: 999px; transition: background 0.2s ease; display: inline-block; position: relative;">
                                                <span id="manage-toggle-thumb" style="width: 18px; height: 18px; background: #FFFFFF; border-radius: 50%; position: absolute; top: 3px; left: 3px; transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1); box-shadow: 0 1px 3px rgba(0,0,0,0.25);"></span>
                                            </span>
                                        </label>
                                    </div>

                                    <!-- Revocation details box shown when toggle is checked -->
                                    <div id="manage-revoke-details-box" style="display: none; flex-direction: column; gap: 0.65rem; margin-top: 0.85rem; padding-top: 0.85rem; border-top: 1px solid #E4E4E7;">
                                        <div style="font-size: 0.76rem; color: #71717A; display: flex; justify-content: space-between; align-items: center;">
                                            <span>Suspension Duration:</span>
                                            <span id="manage-revoke-duration-text" style="font-weight: 700; color: #09090B;">Now &mdash; Choose End</span>
                                        </div>
                                        <div style="display: flex; align-items: center; gap: 0.5rem;">
                                             <span style="font-size: 0.74rem; color: #71717A; white-space: nowrap;">Blocked Until:</span>
                                             <input type="datetime-local" id="manage-revoke-end-input" class="form-control" style="flex: 1; height: 38px; font-size: 0.82rem; background: #F4F4F5; border: 1px solid #E4E4E7; border-radius: 8px; padding: 0.35rem 0.5rem; color: #09090B;">
                                        </div>
                                        <div style="font-size: 0.72rem; color: #09090B; background: #F4F4F5; padding: 0.45rem 0.65rem; border-radius: 8px; border: 1px solid #E4E4E7; line-height: 1.4;">
                                            <strong>Functional Block Active:</strong> When saved, this worker will be instantly ejected and prevented from loading this workspace until unblocked.
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- RIGHT COLUMN: RESTRICTIONS CHECKBOXES & CO-ADMIN ENFORCEMENT GUARD -->
                            <div style="display: flex; flex-direction: column; gap: 0.85rem;">
                                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.15rem;">
                                    <span style="font-size: 0.84rem; font-weight: 800; color: #09090B;">Worker Restrictions</span>
                                    <span id="manage-restrictions-badge" style="font-size: 0.72rem; font-weight: 700; padding: 0.2rem 0.65rem; border-radius: 999px; background: #F4F4F5; color: #09090B; border: 1px solid #E4E4E7;">
                                        Customizable for Worker
                                    </span>
                                </div>

                                <!-- Co-Admin Restriction Guard Notice: Visible when role is CO_ADMIN -->
                                <div id="manage-coadmin-guard-notice" style="display: none; padding: 1rem; border-radius: 12px; background: #FAFAFA; border: 1px dashed #E4E4E7; color: #71717A; font-size: 0.82rem; line-height: 1.5;">
                                    <div style="display: flex; align-items: center; gap: 0.5rem; font-weight: 800; color: #09090B; margin-bottom: 0.35rem;">
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#09090B" stroke-width="2.3"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                                        Co-Admin Restriction Guard
                                    </div>
                                    Co-Admins have full managerial privileges and cannot be restricted. If you want to restrict this team member, <strong>you must demote them to Worker first</strong>.
                                    <div style="margin-top: 0.75rem;">
                                        <button type="button" id="btn-guard-demote-to-worker" style="padding: 0.45rem 0.95rem; font-size: 0.78rem; font-weight: 800; background: #FFFFFF; border: 1px solid #E4E4E7; color: #09090B; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; gap: 0.4rem; transition: all 0.15s ease;">
                                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><line x1="12" y1="5" x2="12" y2="19"></line><polyline points="19 12 12 19 5 12"></polyline></svg>
                                            Demote to Worker to Apply Restrictions
                                        </button>
                                    </div>
                                </div>

                                <!-- Checkbox Groups Container -->
                                <div id="manage-restrictions-container" style="display: flex; flex-direction: column; gap: 0.85rem; transition: opacity 0.2s ease;">
                                    <!-- Action Restrictions -->
                                    <div class="form-group" style="background: #FAFAFA; border: 1px solid #E4E4E7; border-radius: 12px; padding: 0.85rem 1rem; margin: 0;">
                                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.55rem;">
                                            <label style="font-size: 0.78rem; font-weight: 800; color: #09090B; text-transform: uppercase; letter-spacing: 0.04em;">Action Restrictions</label>
                                            <span style="font-size: 0.68rem; background: #F4F4F5; color: #71717A; padding: 0.1rem 0.45rem; border-radius: 4px; font-weight: 700;">Worker Only</span>
                                        </div>
                                        <div style="display: flex; flex-direction: column; gap: 0.55rem; font-size: 0.85rem; color: #09090B;">
                                            <label class="manage-restr-label" style="display: flex; align-items: center; gap: 0.65rem; cursor: pointer; color: #09090B;">
                                                <input type="checkbox" id="manage-disable-add" class="manage-restr-box" style="accent-color: #09090B; width: 16px; height: 16px; cursor: pointer;"> Unable to Add New Data
                                            </label>
                                            <label class="manage-restr-label" style="display: flex; align-items: center; gap: 0.65rem; cursor: pointer; color: #09090B;">
                                                <input type="checkbox" id="manage-disable-delete-others" class="manage-restr-box" style="accent-color: #09090B; width: 16px; height: 16px; cursor: pointer;"> Unable to Delete Others Data
                                            </label>
                                            <label class="manage-restr-label" style="display: flex; align-items: center; gap: 0.65rem; cursor: pointer; color: #09090B;">
                                                <input type="checkbox" id="manage-disable-update-others" class="manage-restr-box" style="accent-color: #09090B; width: 16px; height: 16px; cursor: pointer;"> Unable to Update Other Data
                                            </label>
                                        </div>
                                    </div>

                                    <!-- Visibility Restrictions -->
                                    <div class="form-group" style="background: #FAFAFA; border: 1px solid #E4E4E7; border-radius: 12px; padding: 0.85rem 1rem; margin: 0;">
                                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.55rem;">
                                            <label style="font-size: 0.78rem; font-weight: 800; color: #09090B; text-transform: uppercase; letter-spacing: 0.04em;">Visibility Restrictions</label>
                                            <span style="font-size: 0.68rem; background: #F4F4F5; color: #71717A; padding: 0.1rem 0.45rem; border-radius: 4px; font-weight: 700;">Worker Only</span>
                                        </div>
                                        <div style="display: flex; flex-direction: column; gap: 0.55rem; font-size: 0.85rem; color: #09090B;">
                                            <label class="manage-restr-label" style="display: flex; align-items: center; gap: 0.65rem; cursor: pointer; color: #09090B;">
                                                <input type="checkbox" id="manage-cannot-see-cost" class="manage-restr-box" style="accent-color: #09090B; width: 16px; height: 16px; cursor: pointer;"> Unable to see Cost
                                            </label>
                                            <label class="manage-restr-label" style="display: flex; align-items: center; gap: 0.65rem; cursor: pointer; color: #09090B;">
                                                <input type="checkbox" id="manage-cannot-see-profit" class="manage-restr-box" style="accent-color: #09090B; width: 16px; height: 16px; cursor: pointer;"> Unable to see Profit Margin
                                            </label>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        
                        <!-- Action Footer -->
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 0.5rem; border-top: 1px solid #E4E4E7; padding-top: 1.25rem; flex-wrap: wrap; gap: 0.75rem;">
                            <button type="button" id="btn-remove-worker" class="btn" style="color: #09090B; border: 1px solid #E4E4E7; background: #FFFFFF; font-weight: 700; border-radius: 12px; height: 44px; padding: 0 1.25rem; cursor: pointer; transition: all 0.15s ease;">
                                Remove Member
                            </button>
                            <div style="display: flex; gap: 0.75rem;">
                                <button type="button" id="btn-cancel-manage" class="btn" style="height: 44px; font-weight: 700; background: #FFFFFF; border: 1.5px solid #E4E4E7; color: #09090B; border-radius: 12px; padding: 0 1.4rem; cursor: pointer; transition: all 0.15s ease;">Cancel</button>
                                <button type="submit" id="btn-save-manage" class="btn" disabled style="height: 44px; background: #09090B; border: none; color: #FFFFFF; font-weight: 700; border-radius: 12px; padding: 0 1.75rem; box-shadow: 0 2px 8px rgba(0,0,0,0.08); cursor: not-allowed; display: inline-flex; align-items: center; gap: 0.5rem; transition: all 0.15s ease; opacity: 0.45; pointer-events: none;">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                    <span>Save Changes</span>
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            </div>

        </div>
    `;

    // -------------------------------------------------------------
    // DOM Elements & Event Handlers
    // -------------------------------------------------------------
    let addContainer = container.querySelector('#add-worker-container');
    let manageContainer = container.querySelector('#manage-worker-container');
    const addForm = container.querySelector('#add-worker-form');
    const manageForm = container.querySelector('#manage-worker-form');
    const membersCardsContainer = container.querySelector('#members-cards-container');
    const memberSearchInput = container.querySelector('#member-search-input');
    const membersCountBadge = container.querySelector('#members-count-badge');
    const heroMembersBadgeText = container.querySelector('#hero-members-badge-text');
    const statMembersCount = container.querySelector('#stat-members-count');
    const growthSeatsPctEl = container.querySelector('#ws-growth-seats-pct');
    const growthSeatsFillEl = container.querySelector('#ws-growth-seats-fill');
    const growthSeatsValEl = container.querySelector('#ws-growth-seats-val');
    const syncMemberSeatMetrics = (count) => {
        const safeCount = Math.max(1, Number(count || 1));
        const pct = Math.max(10, Math.min(100, Math.round((safeCount / planSeatLimitNum) * 100)));
        if (heroMembersBadgeText) heroMembersBadgeText.textContent = `${count} member${count === 1 ? '' : 's'}`;
        if (statMembersCount) statMembersCount.textContent = `${count}`;
        if (growthSeatsPctEl) growthSeatsPctEl.textContent = `${pct}%`;
        if (growthSeatsFillEl) growthSeatsFillEl.style.width = `${pct}%`;
        if (growthSeatsValEl) growthSeatsValEl.textContent = `${count} active seat${count === 1 ? '' : 's'}`;
    };
    
    let currentMembersList = [];

    // 1. Copy Workspace ID
    const copyWsIdBtn = container.querySelector('#btn-copy-workspace-id');
    if (copyWsIdBtn) {
        copyWsIdBtn.addEventListener('click', () => {
            navigator.clipboard.writeText(wsIdString).then(() => {
                showAlert.success(`Workspace ID copied: ${wsIdString}`);
            }).catch(() => {
                showAlert.info(`Workspace ID: ${wsIdString}`);
            });
        });
    }

    // 2. Edit Workspace trigger
    const editWsBtn = container.querySelector('#btn-hero-edit-workspace');
    const sideEditWsBtn = container.querySelector('#btn-side-edit-ws');
    const openEditModal = () => {
        window.location.hash = '#/settings';
    };
    if (editWsBtn) editWsBtn.addEventListener('click', openEditModal);
    if (sideEditWsBtn) sideEditWsBtn.addEventListener('click', openEditModal);

    // 3. Open Invite Modal Triggers
    const openInviteModal = () => {
        if (!canManageWorkers) return;
        const curManage = document.getElementById('manage-worker-container') || manageContainer;
        if (curManage) curManage.style.display = 'none';
        const curAdd = document.getElementById('add-worker-container') || addContainer;
        if (curAdd) {
            if (curAdd.parentElement !== document.body) {
                document.body.appendChild(curAdd);
            }
            curAdd.style.position = 'fixed';
            curAdd.style.inset = '0';
            curAdd.style.width = '100vw';
            curAdd.style.height = '100vh';
            curAdd.style.zIndex = '100010';
            curAdd.style.display = 'flex';
            const emailInput = curAdd.querySelector('#worker-email');
            if (emailInput) {
                emailInput.value = '';
                emailInput.focus();
            }
        }
    };

    const closeInviteModal = () => {
        const curAdd = document.getElementById('add-worker-container') || addContainer;
        if (curAdd) {
            curAdd.style.display = 'none';
            const curForm = curAdd.querySelector('#add-worker-form') || addForm;
            if (curForm) curForm.reset();
        }
    };

    // Invite Submission Handler
    const handleInviteSubmit = async (e) => {
        if (e && e.preventDefault) e.preventDefault();
        const curAdd = document.getElementById('add-worker-container') || addContainer;
        const aDoc = curAdd || document;
        const emailInput = aDoc.querySelector('#worker-email');
        const submitBtn = aDoc.querySelector('#btn-submit-worker');

        if (!emailInput) return;
        const cleanEmail = (emailInput.value || '').trim().toLowerCase();

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!cleanEmail || !emailRegex.test(cleanEmail)) {
            showAlert.error("Please enter a valid email address.");
            emailInput.focus();
            return;
        }

        if (currentUser?.email && cleanEmail === currentUser.email.toLowerCase()) {
            showAlert.error("You cannot invite yourself to your own workspace.");
            return;
        }

        const existingMember = currentMembersList.find(m => (m.email || '').toLowerCase() === cleanEmail);
        if (existingMember) {
            if (existingMember.status === 'PENDING') {
                showAlert.warning(`An invitation has already been sent to ${cleanEmail}.`);
                return;
            } else {
                showAlert.warning(`${cleanEmail} is already a member of this workspace.`);
                return;
            }
        }

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = `
                <div class="spinner-border spinner-border-sm" style="width: 14px; height: 14px; border: 2px solid #FFFFFF; border-right-color: transparent; border-radius: 50%; display: inline-block; animation: spin 0.75s linear infinite;"></div>
                <span>Sending...</span>
            `;
        }

        try {
            const wsName = wsInfo.name || 'PriceLister Workspace';
            const adminEmail = wsInfo.adminEmail || currentUser.email || '';
            const nowMs = Date.now();
            const inviteDocId = `${workspaceId}_${cleanEmail}`;

            // 1. Write Invite document to Firestore 'Invites' collection (exact schema matching Image 5)
            const invitePayload = {
                adminEmail: adminEmail,
                adminUid: workspaceId,
                timestamp: nowMs,
                workerEmail: cleanEmail,
                workspaceName: wsName,
                workspaceId: wsInfo.workspaceId || wsInfo.id || workspaceId,
                role: 'WORKER',
                workspaceRole: 3,
                roleTag: 'Worker',
                status: 'PENDING'
            };

            if (!isMock) {
                // Primary: Server-authoritative Supabase RPC `rpc_send_workspace_invite` (enforces plan quota + rate limits)
                try {
                    const caller = authService.getCurrentUser() || currentUser;
                    await supabaseRepository.sendWorkspaceInvite(caller, workspaceId, cleanEmail);
                } catch (sbErr) {
                    if (sbErr?.message && /limit|forbidden|invalid|authentication|not found/i.test(sbErr.message)) {
                        throw sbErr;
                    }
                    console.warn('[Supabase] rpc_send_workspace_invite fallback notice:', sbErr?.message);
                }
                const inviteRef = doc(db, 'Invites', inviteDocId);
                await setDoc(inviteRef, invitePayload).catch(() => {});
            }

            // 2. Write Pending Member document to 'Workspaces/{workspaceId}/Members/{cleanEmail}'
            const pendingMemberPayload = {
                email: cleanEmail,
                role: 'WORKER',
                workspaceRole: 3,
                roleTag: 'Worker',
                status: 'PENDING',
                invitedAt: nowMs,
                invitedBy: adminEmail,
                cannotSeeCost: false,
                cannotSeeProfit: false,
                isRestricted: false,
                disableAdd: false,
                disableDeleteOthers: false,
                disableUpdateOthers: false,
                accessRevoked: false,
                isAccessBlocked: false
            };

            if (!isMock) {
                const memberRef = doc(db, `Workspaces/${workspaceId}/Members`, cleanEmail);
                await setDoc(memberRef, pendingMemberPayload, { merge: true });
            }

            // 3. Dispatch Email Notification & User Mailbox entry
            try {
                await firestoreService.sendEmailNotification({
                    to: cleanEmail,
                    subject: `Invitation to join "${wsName}" on PriceLister`,
                    html: `
                        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1.5px solid #e4e4e7; border-radius: 16px; background: #ffffff;">
                            <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 18px;">
                                <div style="width: 40px; height: 40px; border-radius: 10px; background: #09090b; color: #ffffff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 1.1rem;">P</div>
                                <div>
                                    <h2 style="margin: 0; font-size: 1.25rem; font-weight: 800; color: #09090b;">Workspace Invitation</h2>
                                    <p style="margin: 0.15rem 0 0; font-size: 0.8rem; color: #71717a;">PriceLister Team Collaboration</p>
                                </div>
                            </div>
                            <p style="color: #27272a; font-size: 0.95rem; line-height: 1.5; margin-bottom: 16px;">
                                You have been invited by <strong>${escapeHtml(adminEmail)}</strong> to join the workspace <strong>${escapeHtml(wsName)}</strong> as a team member.
                            </p>
                            <div style="background: #f4f4f5; border: 1px solid #e4e4e7; border-radius: 12px; padding: 14px 16px; margin-bottom: 20px;">
                                <div style="font-size: 0.76rem; font-weight: 700; color: #71717a; text-transform: uppercase; letter-spacing: 0.05em;">Initial Role</div>
                                <div style="font-size: 0.92rem; font-weight: 800; color: #09090b; margin-top: 2px;">Worker (Standard Operator)</div>
                            </div>
                            <p style="color: #71717a; font-size: 0.84rem; line-height: 1.5; margin-bottom: 0;">
                                Log in to PriceLister with <strong>${escapeHtml(cleanEmail)}</strong> to view and accept this invitation.
                            </p>
                        </div>
                    `,
                    text: `You have been invited by ${adminEmail} to join "${wsName}" workspace on PriceLister as a Worker. Log in with ${cleanEmail} to accept.`,
                    type: 'workspace_invite',
                    metadata: {
                        workspaceId,
                        workspaceName: wsName,
                        adminEmail,
                        invitedAt: nowMs
                    }
                });
            } catch (mailErr) {
                console.warn("Invite email notification notice:", mailErr);
            }

            // 4. Update Mock list if in mock / demo mode
            if (isMock) {
                try {
                    let mockList = JSON.parse(localStorage.getItem('pricelister_mock_members') || '[]');
                    mockList.push({ ...pendingMemberPayload });
                    localStorage.setItem('pricelister_mock_members', JSON.stringify(mockList));
                    currentMembersList = mockList;
                    renderMembersCards(mockList);
                } catch (e) {}
            }

            showAlert.success(`Invitation successfully sent to ${cleanEmail}`);
            closeInviteModal();
        } catch (err) {
            console.error("Failed to send invitation:", err);
            showAlert.error(`Failed to send invitation: ${err.message || 'Check Firestore permissions'}`);
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = `
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><polyline points="20 6 9 17 4 12"></polyline></svg>
                    <span>Send Invitation</span>
                `;
            }
        }
    };

    container.querySelector('#btn-trigger-invite-hub')?.addEventListener('click', openInviteModal);
    container.querySelector('#btn-quick-invite-member')?.addEventListener('click', openInviteModal);
    container.querySelector('#qa-invite-worker')?.addEventListener('click', openInviteModal);
    (addContainer || document).querySelector('#btn-close-invite-modal')?.addEventListener('click', closeInviteModal);
    (addContainer || document).querySelector('#btn-cancel-worker')?.addEventListener('click', closeInviteModal);
    
    // Wire Invite Form Submission on both local container and document
    const curAddEl = document.getElementById('add-worker-container') || addContainer;
    (curAddEl || document).querySelector('#add-worker-form')?.addEventListener('submit', handleInviteSubmit);
    if (addForm) addForm.addEventListener('submit', handleInviteSubmit);

    // Dynamic Scroll-Linked Hero Banner Animation (smooth GPU parallax, zero jank)
    const heroBannerEl = container.querySelector('#hub-hero-banner');
    const heroImgEl = container.querySelector('#ws-hero-bg-img');
    if (heroBannerEl && heroImgEl && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        const findScrollParent = (el) => {
            let cur = el.parentElement;
            while (cur && cur !== document.body) {
                const st = getComputedStyle(cur);
                if (/(auto|scroll)/.test(st.overflowY) && cur.scrollHeight > cur.clientHeight + 4) return cur;
                cur = cur.parentElement;
            }
            return window;
        };
        const scrollTarget = findScrollParent(heroBannerEl);
        let rafScroll = 0;
        const onScrollParallax = () => {
            if (!document.body.contains(heroBannerEl)) {
                scrollTarget.removeEventListener('scroll', onScrollParallax);
                return;
            }
            if (rafScroll) return;
            rafScroll = requestAnimationFrame(() => {
                rafScroll = 0;
                const y = scrollTarget === window ? window.scrollY : scrollTarget.scrollTop;
                const clamped = Math.max(0, Math.min(360, y));
                const progress = clamped / 360;
                heroImgEl.style.setProperty('--ws-parallax-y', `${(clamped * 0.08).toFixed(1)}px`);
                heroImgEl.style.setProperty('--ws-parallax-s', `${(1.0 + progress * 0.025).toFixed(3)}`);
            });
        };
        scrollTarget.addEventListener('scroll', onScrollParallax, { passive: true });
    }

    // Premium Banners Picker Modal (unlocked for Small Business, Large Business, and Max Business)
    container.querySelector('#btn-max-wallpaper-picker')?.addEventListener('click', () => {
        if (!canUsePremiumBanners) return;
        const old = document.getElementById('ws-wp-modal-root');
        if (old) old.remove();

        const defaultTierUrl = activePlanTier === 'max'
            ? './assets/activation/max-citadel-wallpaper.jpg'
            : (activePlanTier === 'large'
                ? './assets/activation/gold-workspace-banner.jpg'
                : './assets/activation/small-business-platinum-bg.jpg');
        const currentBg = getTierWorkspaceBannerUrl(activePlanTier, wsIdString);
        const modal = document.createElement('div');
        modal.id = 'ws-wp-modal-root';
        modal.className = 'ws-wp-backdrop';
        modal.innerHTML = `
            <div class="ws-wp-modal">
                <div style="display:flex; align-items:center; justify-content:space-between; gap:1rem;">
                    <div>
                        <h3 style="margin:0; font-size:1.1rem; font-weight:800; color:#fef3c7;">Premium Banners</h3>
                        <p style="margin:0.2rem 0 0; font-size:0.8rem; color:#a1a1aa;">Unlocked with ${escapeHtml(planTheme.displayName)}. Choose a designer scene or upload your own.</p>
                    </div>
                    <button type="button" id="ws-wp-close" aria-label="Close" style="width:34px; height:34px; border-radius:50%; border:1px solid rgba(255,255,255,0.22); background:rgba(255,255,255,0.06); color:#fff; cursor:pointer; font-size:1.1rem; line-height:1;">&times;</button>
                </div>
                <div class="ws-wp-grid">
                    ${MAX_DESIGNER_WALLPAPERS.map((wp) => `
                        <button type="button" class="ws-wp-tile ${currentBg === wp.url ? 'active' : ''}" data-wp-url="${escapeHtml(wp.url)}">
                            <img src="${escapeHtml(wp.url)}" alt="${escapeHtml(wp.label)}">
                            <div style="padding:0.55rem 0.7rem;">
                                <div style="font-size:0.78rem; font-weight:700;">${escapeHtml(wp.label)}</div>
                                <div style="font-size:0.68rem; color:#a1a1aa; margin-top:2px;">${escapeHtml(wp.subtitle)}</div>
                            </div>
                        </button>
                    `).join('')}
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:0.75rem; margin-top:1.15rem; padding-top:1rem; border-top:1px solid rgba(255,255,255,0.1); flex-wrap:wrap;">
                    <label style="display:inline-flex; align-items:center; gap:0.45rem; padding:0.48rem 0.95rem; border-radius:9px; border:1px solid rgba(253,230,138,0.5); background:rgba(254,243,199,0.1); color:#fef3c7; font-size:0.78rem; font-weight:700; cursor:pointer;">
                        <span>Upload Custom Image</span>
                        <input type="file" id="ws-wp-upload" accept="image/*" style="display:none;">
                    </label>
                    <button type="button" id="ws-wp-reset" style="padding:0.48rem 0.95rem; border-radius:9px; border:1px solid rgba(255,255,255,0.18); background:transparent; color:#e4e4e7; font-size:0.78rem; font-weight:600; cursor:pointer;">Reset Default</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const applyWp = async (url) => {
            const safeUrl = sanitizeAssetUrl(url);
            if (!safeUrl) {
                showAlert.error('Unsupported image format or address.');
                return;
            }
            saveMaxCustomWallpaper(wsIdString, safeUrl);
            if (window.__activeWorkspace) {
                window.__activeWorkspace.bannerUrl = safeUrl;
            }
            const imgEl = container.querySelector('#ws-hero-bg-img');
            if (imgEl) imgEl.src = safeUrl;
            if (workspaceId && workspaceId !== 'DEMO-SANDBOX-01' && workspaceId !== 'ws_dev_mock') {
                try {
                    const wsRef = doc(db, 'Workspaces', workspaceId);
                    await setDoc(wsRef, {
                        bannerUrl: safeUrl,
                        updatedAt: Date.now(),
                        lastUpdatedBy: currentUser.email || 'Admin'
                    }, { merge: true }).catch(() => null);
                } catch (_) { }
            }
            modal.remove();
            showAlert.success('Workspace banner saved across platforms.');
        };

        modal.querySelector('#ws-wp-close')?.addEventListener('click', () => modal.remove());
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
        modal.querySelectorAll('[data-wp-url]').forEach((btn) => {
            btn.addEventListener('click', () => applyWp(btn.dataset.wpUrl));
        });
        modal.querySelector('#ws-wp-reset')?.addEventListener('click', async () => {
            saveMaxCustomWallpaper(wsIdString, '');
            if (window.__activeWorkspace) {
                window.__activeWorkspace.bannerUrl = defaultTierUrl;
            }
            const imgEl = container.querySelector('#ws-hero-bg-img');
            if (imgEl) imgEl.src = defaultTierUrl;
            if (workspaceId && workspaceId !== 'DEMO-SANDBOX-01' && workspaceId !== 'ws_dev_mock') {
                try {
                    const wsRef = doc(db, 'Workspaces', workspaceId);
                    await setDoc(wsRef, {
                        bannerUrl: defaultTierUrl,
                        updatedAt: Date.now(),
                        lastUpdatedBy: currentUser.email || 'Admin'
                    }, { merge: true }).catch(() => null);
                } catch (_) { }
            }
            modal.remove();
            showAlert.success('Workspace banner reset.');
        });
        modal.querySelector('#ws-wp-upload')?.addEventListener('change', (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (!ALLOWED_UPLOAD_MIMES.has(file.type)) {
                showAlert.error('Please upload a PNG, JPG, or WebP image.');
                e.target.value = '';
                return;
            }
            if (file.size > MAX_WALLPAPER_BYTES) {
                showAlert.error('Image must be 3.5 MB or smaller.');
                e.target.value = '';
                return;
            }
            const reader = new FileReader();
            reader.onload = () => {
                if (typeof reader.result === 'string') applyWp(reader.result);
            };
            reader.readAsDataURL(file);
        });
    });

    // Safe CSP-compliant navigation bindings (replaces inline onclick attributes)
    container.querySelectorAll('[data-nav-route]').forEach((el) => {
        el.addEventListener('click', () => safeNavigate(el.dataset.navRoute));
        if (el.getAttribute('role') === 'button') {
            el.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    safeNavigate(el.dataset.navRoute);
                }
            });
        }
    });

    // Manage Plan Button -> Management / Usage and Limit
    container.querySelector('#btn-hero-edit-workspace')?.addEventListener('click', () => {
        if (window.navigateToRoute) {
            window.navigateToRoute('/subscription');
        } else {
            window.location.hash = '#/subscription';
        }
    });

    // Side Edit Workspace Button
    container.querySelector('#btn-side-edit-ws')?.addEventListener('click', () => {
        if (window.navigateToRoute) {
            window.navigateToRoute('/settings');
        } else {
            window.location.hash = '#/settings';
        }
    });

    // Hero Logo Box Click -> Navigates to Settings
    container.querySelector('#btn-hero-logo-box')?.addEventListener('click', () => {
        if (window.navigateToRoute) {
            window.navigateToRoute('/settings');
        } else {
            window.location.hash = '#/settings';
        }
    });

    // Copy Workspace ID to Clipboard
    container.querySelector('#btn-copy-workspace-id')?.addEventListener('click', () => {
        navigator.clipboard.writeText(wsIdString).then(() => {
            showAlert.success(`Workspace ID "${wsIdString}" copied to clipboard!`);
        }).catch(() => {
            showAlert.info(`Workspace ID: ${wsIdString}`);
        });
    });

    // 4. Manage Modal Controller & Helpers
    const formatDurationDate = (dateOrTimestamp) => {
        if (!dateOrTimestamp) return '';
        const d = new Date(dateOrTimestamp);
        if (isNaN(d.getTime())) return '';
        return d.toLocaleString(undefined, {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
        });
    };

    const updateRevocationDurationPreview = () => {
        const curManage = document.getElementById('manage-worker-container') || manageContainer;
        const mDoc = curManage || document;
        const startDisp = mDoc.querySelector('#manage-revoke-start-disp');
        const endInput = mDoc.querySelector('#manage-revoke-end-input');
        const durationText = mDoc.querySelector('#manage-revoke-duration-text');
        if (!durationText) return;

        const startStr = startDisp ? startDisp.textContent : formatDurationDate(Date.now());
        if (endInput && endInput.value) {
            const endStr = formatDurationDate(endInput.value);
            durationText.textContent = `${startStr} — ${endStr}`;
        } else {
            durationText.textContent = `${startStr} — (Choose End Date/Time)`;
        }
    };

    const syncManageRoleUI = (targetRole) => {
        const curManage = document.getElementById('manage-worker-container') || manageContainer;
        const mDoc = curManage || document;
        const roleSelect = mDoc.querySelector('#manage-role');
        const role = targetRole || (roleSelect ? roleSelect.value : 'WORKER');
        const isCoAdmin = (role === 'CO_ADMIN' || role === 'CO-ADMIN');

        if (roleSelect && roleSelect.value !== (isCoAdmin ? 'CO_ADMIN' : 'WORKER')) {
            roleSelect.value = isCoAdmin ? 'CO_ADMIN' : 'WORKER';
        }

        const shiftBtn = mDoc.querySelector('#btn-quick-shift-role');
        const shiftText = mDoc.querySelector('#btn-quick-shift-text');
        const shiftTag = mDoc.querySelector('#manage-role-shift-tag');
        const roleBadge = mDoc.querySelector('#manage-role-pill-badge');
        const guardNotice = mDoc.querySelector('#manage-coadmin-guard-notice');
        const restrBadge = mDoc.querySelector('#manage-restrictions-badge');
        const boxes = mDoc.querySelectorAll('.manage-restr-box');
        const labels = mDoc.querySelectorAll('.manage-restr-label');

        if (isCoAdmin) {
            if (shiftBtn) {
                shiftBtn.style.background = '#FFFFFF';
                shiftBtn.style.color = '#09090B';
                shiftBtn.style.border = '1.5px solid #E4E4E7';
            }
            if (shiftText) {
                shiftText.innerHTML = `
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" style="display:inline-block; vertical-align:middle; margin-right:4px;"><line x1="12" y1="5" x2="12" y2="19"></line><polyline points="19 12 12 19 5 12"></polyline></svg>
                    Demote to Worker
                `;
            }
            if (shiftTag) shiftTag.textContent = 'Elevated Manager (Full Access)';
            if (roleBadge) {
                roleBadge.textContent = 'Co-Admin';
                roleBadge.style.background = '#27272A';
                roleBadge.style.color = '#FFFFFF';
                roleBadge.style.borderColor = '#27272A';
            }

            if (guardNotice) guardNotice.style.display = 'block';

            boxes.forEach(b => {
                b.checked = false;
                b.disabled = true;
            });
            labels.forEach(l => {
                l.style.pointerEvents = 'none';
                l.style.opacity = '0.45';
            });

            if (restrBadge) {
                restrBadge.textContent = 'Co-Admin: Unrestricted';
                restrBadge.style.background = '#F4F4F5';
                restrBadge.style.color = '#09090B';
                restrBadge.style.borderColor = '#E4E4E7';
            }
        } else {
            if (shiftBtn) {
                shiftBtn.style.background = '#16A34A';
                shiftBtn.style.color = '#FFFFFF';
                shiftBtn.style.border = 'none';
            }
            if (shiftText) {
                shiftText.innerHTML = `
                    Promote to Co-Admin
                `;
            }
            if (shiftTag) shiftTag.textContent = 'Standard Operator';
            if (roleBadge) {
                roleBadge.textContent = 'Worker';
                roleBadge.style.background = '#F4F4F5';
                roleBadge.style.color = '#09090B';
                roleBadge.style.borderColor = '#E4E4E7';
            }

            if (guardNotice) guardNotice.style.display = 'none';

            boxes.forEach(b => {
                b.disabled = false;
            });
            labels.forEach(l => {
                l.style.pointerEvents = 'auto';
                l.style.opacity = '1';
            });

            let count = 0;
            boxes.forEach(b => { if (b.checked) count++; });
            if (restrBadge) {
                restrBadge.textContent = count > 0 ? `${count} / 5 Active` : 'Customizable for Worker';
                restrBadge.style.background = count > 0 ? '#18181B' : '#F4F4F5';
                restrBadge.style.color = count > 0 ? '#FFFFFF' : '#09090B';
                restrBadge.style.borderColor = count > 0 ? '#18181B' : '#E4E4E7';
            }
        }
    };

    const syncRevokeToggleUI = (isBlocked) => {
        const curManage = document.getElementById('manage-worker-container') || manageContainer;
        const mDoc = curManage || document;
        const toggle = mDoc.querySelector('#manage-access-revoke-toggle');
        const track = mDoc.querySelector('#manage-toggle-track');
        const thumb = mDoc.querySelector('#manage-toggle-thumb');
        const box = mDoc.querySelector('#manage-revoke-details-box');
        const statusBadge = mDoc.querySelector('#manage-status-pill-badge');

        const checked = (typeof isBlocked === 'boolean') ? isBlocked : (toggle ? toggle.checked : false);
        if (toggle && toggle.checked !== checked) toggle.checked = checked;

        if (track) track.style.background = checked ? '#18181B' : '#E4E4E7';
        if (thumb) thumb.style.transform = checked ? 'translateX(20px)' : 'translateX(0)';
        if (box) box.style.display = checked ? 'flex' : 'none';

        if (statusBadge) {
            if (checked) {
                statusBadge.textContent = 'Temporary Blocked';
                statusBadge.style.background = '#18181B';
                statusBadge.style.color = '#FFFFFF';
                statusBadge.style.borderColor = '#18181B';
            } else {
                statusBadge.textContent = 'Active';
                statusBadge.style.background = '#F4F4F5';
                statusBadge.style.color = '#09090B';
                statusBadge.style.borderColor = '#E4E4E7';
            }
        }
        updateRevocationDurationPreview();
    };

    let initialManageSnapshot = null;
    const checkManageDirty = () => {
        const curManage = document.getElementById('manage-worker-container') || manageContainer;
        const mDoc = curManage || document;
        const btnSave = mDoc.querySelector('#btn-save-manage');
        if (!btnSave) return;
        if (!initialManageSnapshot) {
            btnSave.disabled = true;
            btnSave.style.opacity = '0.45';
            btnSave.style.cursor = 'not-allowed';
            btnSave.style.pointerEvents = 'none';
            return;
        }

        const roleSelect = mDoc.querySelector('#manage-role');
        const endInput = mDoc.querySelector('#manage-revoke-end-input');

        const currentRole = roleSelect ? roleSelect.value : 'WORKER';
        const currentCannotCost = Boolean(mDoc.querySelector('#manage-cannot-see-cost')?.checked);
        const currentCannotProfit = Boolean(mDoc.querySelector('#manage-cannot-see-profit')?.checked);
        const currentDAdd = Boolean(mDoc.querySelector('#manage-disable-add')?.checked);
        const currentDDelOthers = Boolean(mDoc.querySelector('#manage-disable-delete-others')?.checked);
        const currentDUpdOthers = Boolean(mDoc.querySelector('#manage-disable-update-others')?.checked);
        const currentIsRevoked = Boolean(mDoc.querySelector('#manage-access-revoke-toggle')?.checked);
        const currentEndVal = (endInput ? endInput.value : '').trim();

        const isDirty = (
            currentRole !== initialManageSnapshot.role ||
            currentCannotCost !== initialManageSnapshot.cannotCost ||
            currentCannotProfit !== initialManageSnapshot.cannotProfit ||
            currentDAdd !== initialManageSnapshot.dAdd ||
            currentDDelOthers !== initialManageSnapshot.dDelOthers ||
            currentDUpdOthers !== initialManageSnapshot.dUpdOthers ||
            currentIsRevoked !== initialManageSnapshot.isRevoked ||
            (currentIsRevoked && currentEndVal !== initialManageSnapshot.endVal)
        );

        btnSave.disabled = !isDirty;
        if (isDirty) {
            btnSave.style.opacity = '1';
            btnSave.style.cursor = 'pointer';
            btnSave.style.pointerEvents = 'auto';
        } else {
            btnSave.style.opacity = '0.45';
            btnSave.style.cursor = 'not-allowed';
            btnSave.style.pointerEvents = 'none';
        }
    };

    const closeManageModal = () => {
        const curManage = document.getElementById('manage-worker-container') || manageContainer;
        if (curManage) curManage.style.display = 'none';
        initialManageSnapshot = null;
    };
    (manageContainer || document).querySelector('#btn-close-manage-modal')?.addEventListener('click', closeManageModal);
    (manageContainer || document).querySelector('#btn-cancel-manage')?.addEventListener('click', closeManageModal);

    const openManageForButton = (btn) => {
        if (!btn) return;
        const email = (btn.getAttribute('data-email') || '').trim();
        if (!email) return;

        const curManage = document.getElementById('manage-worker-container') || manageContainer;
        if (!curManage) {
            console.error("manage-worker-container not found in DOM");
            return;
        }

        // Close Invite modal if open
        const curAdd = document.getElementById('add-worker-container') || addContainer;
        if (curAdd) curAdd.style.display = 'none';

        // 1. Move to body and make modal visible immediately!
        if (curManage.parentElement !== document.body) {
            document.body.appendChild(curManage);
        }
        curManage.style.position = 'fixed';
        curManage.style.inset = '0';
        curManage.style.width = '100vw';
        curManage.style.height = '100vh';
        curManage.style.zIndex = '100010';
        curManage.style.display = 'flex';

        // 2. Populate data safely
        try {
            const mDoc = curManage;
            const memberData = (currentMembersList || []).find(x => (x.email || '').toLowerCase() === email.toLowerCase());
            const isCreator = Boolean(memberData?.role === 'CREATOR_ADMIN' || memberData?.isCreator);
            const isSelf = currentUser && ((currentUser.email || '').toLowerCase() === email.toLowerCase());

            const r = (memberData?.role || btn.getAttribute('data-role') || 'WORKER').toUpperCase();
            const cannotCost = memberData ? Boolean(memberData.cannotSeeCost) : btn.getAttribute('data-cost') === '1';
            const cannotProfit = memberData ? Boolean(memberData.cannotSeeProfit) : btn.getAttribute('data-profit') === '1';
            const dAdd = memberData ? Boolean(memberData.disableAdd) : btn.getAttribute('data-add') === '1';
            const dDelOthers = memberData ? Boolean(memberData.disableDeleteOthers) : btn.getAttribute('data-del-others') === '1';
            const dUpdOthers = memberData ? Boolean(memberData.disableUpdateOthers) : btn.getAttribute('data-upd-others') === '1';
            const isRevoked = memberData ? Boolean(memberData.accessRevoked || memberData.isAccessBlocked) : (btn.getAttribute('data-revoked') === '1' || btn.getAttribute('data-blocked') === '1');
            const rStart = memberData?.revokeStart || btn.getAttribute('data-revoke-start');
            const rEnd = memberData?.revokeEnd || btn.getAttribute('data-revoke-end');
            const rStartFmt = memberData?.revokeStartFormatted || btn.getAttribute('data-revoke-start-fmt');

            const emailInp = mDoc.querySelector('#manage-email');
            if (emailInp) emailInp.value = email;

            const emailDisp = mDoc.querySelector('#manage-email-display');
            if (emailDisp) emailDisp.textContent = email;

            const prevRoleInput = mDoc.querySelector('#manage-prev-role');
            if (prevRoleInput) {
                prevRoleInput.value = (r === 'CO_ADMIN' || r === 'CO-ADMIN') ? 'CO_ADMIN' : 'WORKER';
            }

            const avatarCircle = mDoc.querySelector('#manage-avatar-circle');
            if (avatarCircle) {
                const managePhoto = memberData?.photoURL || memberData?.photo || (isCreator ? (window.__activeWorkspace?.adminPhotoURL || (isSelf ? currentUser.photoURL : '')) : (isSelf ? currentUser.photoURL : ''));
                if (managePhoto) {
                    avatarCircle.innerHTML = `<img src="${escapeHtml(managePhoto)}" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">`;
                } else {
                    avatarCircle.textContent = (email.charAt(0) || 'M').toUpperCase();
                }
            }

            const roleSelect = mDoc.querySelector('#manage-role');
            if (roleSelect) {
                roleSelect.value = (r === 'CO_ADMIN' || r === 'CO-ADMIN') ? 'CO_ADMIN' : 'WORKER';
            }

            const costBox = mDoc.querySelector('#manage-cannot-see-cost');
            const profitBox = mDoc.querySelector('#manage-cannot-see-profit');
            if (costBox) costBox.checked = cannotCost;
            if (profitBox) profitBox.checked = cannotProfit;

            const addBox = mDoc.querySelector('#manage-disable-add');
            const delOthersBox = mDoc.querySelector('#manage-disable-delete-others');
            const updOthersBox = mDoc.querySelector('#manage-disable-update-others');
            if (addBox) addBox.checked = dAdd;
            if (delOthersBox) delOthersBox.checked = dDelOthers;
            if (updOthersBox) updOthersBox.checked = dUpdOthers;

            syncManageRoleUI(r);

            const startDisp = mDoc.querySelector('#manage-revoke-start-disp');
            const endInput = mDoc.querySelector('#manage-revoke-end-input');

            const nowMs = Date.now();
            const effectiveStart = rStart ? Number(rStart) : nowMs;
            if (startDisp) {
                startDisp.textContent = rStartFmt || formatDurationDate(effectiveStart);
                startDisp.dataset.timestamp = String(effectiveStart);
            }

            if (endInput) {
                if (rEnd && !isNaN(Number(rEnd))) {
                    const d = new Date(Number(rEnd));
                    const pad = (n) => String(n).padStart(2, '0');
                    endInput.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                } else {
                    const d = new Date(nowMs + 24 * 60 * 60 * 1000);
                    const pad = (n) => String(n).padStart(2, '0');
                    endInput.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                }
            }

            syncRevokeToggleUI(isRevoked);

            initialManageSnapshot = {
                role: (roleSelect ? roleSelect.value : 'WORKER'),
                cannotCost: Boolean(mDoc.querySelector('#manage-cannot-see-cost')?.checked),
                cannotProfit: Boolean(mDoc.querySelector('#manage-cannot-see-profit')?.checked),
                dAdd: Boolean(mDoc.querySelector('#manage-disable-add')?.checked),
                dDelOthers: Boolean(mDoc.querySelector('#manage-disable-delete-others')?.checked),
                dUpdOthers: Boolean(mDoc.querySelector('#manage-disable-update-others')?.checked),
                isRevoked: Boolean(mDoc.querySelector('#manage-access-revoke-toggle')?.checked),
                endVal: (endInput ? endInput.value : '').trim()
            };

            checkManageDirty();
        } catch (popErr) {
            console.warn("Manage modal population notice:", popErr);
        }
    };

    window.openManageWorkerModal = function(btn) {
        if (!btn) return;
        openManageForButton(btn);
    };

    window.openManageWorkerByEmail = function(targetEmail) {
        if (!targetEmail || !canManageWorkers) return;
        const normalizedTarget = String(targetEmail).trim().toLowerCase();
        const btn = Array.from(document.querySelectorAll('.btn-manage-member, button[data-email]'))
            .find((el) => (el.getAttribute('data-email') || '').trim().toLowerCase() === normalizedTarget);
        if (btn) {
            openManageForButton(btn);
        } else {
            const m = (currentMembersList || []).find(x => (x.email || '').toLowerCase() === targetEmail.toLowerCase());
            if (m) {
                const syntheticBtn = document.createElement('button');
                syntheticBtn.setAttribute('data-email', m.email || targetEmail);
                syntheticBtn.setAttribute('data-role', (m.role || 'WORKER').toUpperCase());
                syntheticBtn.setAttribute('data-cost', m.cannotSeeCost ? '1' : '0');
                syntheticBtn.setAttribute('data-profit', m.cannotSeeProfit ? '1' : '0');
                syntheticBtn.setAttribute('data-add', m.disableAdd ? '1' : '0');
                syntheticBtn.setAttribute('data-del-others', m.disableDeleteOthers ? '1' : '0');
                syntheticBtn.setAttribute('data-upd-others', m.disableUpdateOthers ? '1' : '0');
                syntheticBtn.setAttribute('data-revoked', m.accessRevoked ? '1' : '0');
                syntheticBtn.setAttribute('data-blocked', m.isAccessBlocked ? '1' : '0');
                syntheticBtn.setAttribute('data-revoke-start', m.revokeStart || '');
                syntheticBtn.setAttribute('data-revoke-end', m.revokeEnd || '');
                syntheticBtn.setAttribute('data-revoke-start-fmt', m.revokeStartFormatted || '');
                syntheticBtn.setAttribute('data-revoke-end-fmt', m.revokeEndFormatted || '');
                openManageForButton(syntheticBtn);
            }
        }
    };

    // Global document delegation for manage buttons as fail-safe
    if (!document.__manageWorkerGlobalDelegated) {
        document.__manageWorkerGlobalDelegated = true;
        document.addEventListener('click', (e) => {
            const manageBtn = e.target.closest('.btn-manage-member');
            if (manageBtn) {
                e.preventDefault();
                e.stopPropagation();
                openManageForButton(manageBtn);
            }
        });
    }

    // -------------------------------------------------------------
    // Real-Time Members Firestore Listener
    // -------------------------------------------------------------
    let activeMemberRoleFilter = 'all';

    const getNormalizedMemberGroup = (m) => {
        const st = String(m.status || 'JOINED').toUpperCase();
        if (st === 'PENDING') return 'pending';
        const isCreator = Boolean(
            m.isCreator ||
            String(m.role || '').toUpperCase() === 'CREATOR_ADMIN' ||
            String(m.role || '').toUpperCase() === 'ADMIN' ||
            (wsInfo.adminEmail && (m.email || '').toLowerCase() === (wsInfo.adminEmail || '').toLowerCase()) ||
            (wsInfo.email && (m.email || '').toLowerCase() === (wsInfo.email || '').toLowerCase())
        );
        if (isCreator) return 'admin';
        const r = String(m.role || 'WORKER').toUpperCase();
        if (r === 'CO_ADMIN' || r === 'CO-ADMIN' || r === 'COADMIN') return 'coadmin';
        return 'worker';
    };

    const updateRoleFilterCounts = (members) => {
        const list = Array.isArray(members) ? members : [];
        const counts = { all: list.length, admin: 0, coadmin: 0, worker: 0, pending: 0 };
        list.forEach(m => {
            const g = getNormalizedMemberGroup(m);
            if (counts[g] !== undefined) counts[g]++;
        });
        Object.entries(counts).forEach(([key, val]) => {
            const el = container.querySelector(`#rf-count-${key}`);
            if (el) el.textContent = String(val);
        });
    };

    const renderMembersCards = (members) => {
        if (!membersCardsContainer) return;
        updateRoleFilterCounts(members);

        const query = (memberSearchInput?.value || '').trim().toLowerCase();
        const roleFiltered = activeMemberRoleFilter === 'all'
            ? members
            : members.filter(m => getNormalizedMemberGroup(m) === activeMemberRoleFilter);
        const filtered = query ? roleFiltered.filter(m => {
            const em = (m.email || '').toLowerCase();
            const nm = (m.name || m.displayName || '').toLowerCase();
            const r = (m.role || '').toLowerCase();
            const rTag = (m.roleTag || '').toLowerCase();
            const wId = (m.appWorkerId || m.workerUid || '').toLowerCase();
            return em.includes(query) || nm.includes(query) || r.includes(query) || rTag.includes(query) || wId.includes(query);
        }) : roleFiltered;

        if (filtered.length === 0) {
            membersCardsContainer.innerHTML = `
                <div style="padding: 2rem; text-align: center; color: var(--text-muted); font-size: 0.88rem; background: var(--surface-50); border: 1.5px dashed var(--border-color); border-radius: 14px; grid-column: 1 / -1;">
                    ${query ? `No members found matching "${escapeHtml(query)}"` : 'No members in this role yet.'}
                </div>
            `;
            return;
        }

        // Strict 3-Tier Sorting Rule:
        // Tier 1: Creator Admin on the very top (highlighted with green outline)
        // Tier 2: My Card (You) directly after creator admin
        // Tier 3: Other members (Co-Admins -> Workers -> Visitors)
        const sortedMembers = [...filtered].sort((a, b) => {
            const aCreator = Boolean(a.isCreator || a.role === 'CREATOR_ADMIN' || (wsInfo.adminEmail && (a.email || '').toLowerCase() === (wsInfo.adminEmail || '').toLowerCase()) || (wsInfo.email && (a.email || '').toLowerCase() === (wsInfo.email || '').toLowerCase()));
            const bCreator = Boolean(b.isCreator || b.role === 'CREATOR_ADMIN' || (wsInfo.adminEmail && (b.email || '').toLowerCase() === (wsInfo.adminEmail || '').toLowerCase()) || (wsInfo.email && (b.email || '').toLowerCase() === (wsInfo.email || '').toLowerCase()));
            if (aCreator && !bCreator) return -1;
            if (!aCreator && bCreator) return 1;

            const aSelf = currentUser && (a.email || '').toLowerCase() === (currentUser.email || '').toLowerCase();
            const bSelf = currentUser && (b.email || '').toLowerCase() === (currentUser.email || '').toLowerCase();
            if (aSelf && !bSelf) return -1;
            if (!aSelf && bSelf) return 1;

            const roleWeight = { 'CREATOR_ADMIN': 1, 'ADMIN': 1, 'CO_ADMIN': 2, 'CO-ADMIN': 2, 'WORKER': 3, 'VISITOR': 4 };
            const aWeight = Number(a.workspaceRole) || roleWeight[(a.role || 'WORKER').toUpperCase()] || 99;
            const bWeight = Number(b.workspaceRole) || roleWeight[(b.role || 'WORKER').toUpperCase()] || 99;
            if (aWeight !== bWeight) return aWeight - bWeight;

            return (a.email || '').localeCompare(b.email || '');
        });

        membersCardsContainer.innerHTML = sortedMembers.map(m => {
            const isCreator = Boolean(m.isCreator || m.role === 'CREATOR_ADMIN' || (wsInfo.adminEmail && (m.email || '').toLowerCase() === (wsInfo.adminEmail || '').toLowerCase()) || (wsInfo.email && (m.email || '').toLowerCase() === (wsInfo.email || '').toLowerCase()));
            const rUpper = (m.role || (isCreator ? 'CREATOR_ADMIN' : 'WORKER')).toUpperCase();
            const statusUpper = (m.status || 'JOINED').toUpperCase();
            const isPending = statusUpper === 'PENDING';
            const isBlocked = Boolean(m.accessRevoked || m.isAccessBlocked);
            
            const hasRestrictions = !isPending && !isCreator && Boolean(
                m.isRestricted || m.cannotSeeCost || m.cannotSeeProfit || 
                m.disableAdd || m.disableDeleteOthers || m.disableDelete || 
                m.disableUpdateOthers || m.disableUpdate || isBlocked
            );

            const isSelf = currentUser && (m.email || '').toLowerCase() === (currentUser.email || '').toLowerCase();
            
            // Member Display Name & Initial
            let displayName = (m.name || m.displayName || '').trim();
            if (!displayName) {
                if (isCreator && wsInfo.adminName) {
                    displayName = wsInfo.adminName;
                } else if (m.email) {
                    displayName = m.email.split('@')[0];
                } else {
                    displayName = 'Member';
                }
            }
            const nameInitial = (displayName.charAt(0) || 'M').toUpperCase();
            
            // Member Photo (strict URL sanitization)
            const memberPhoto = sanitizeAssetUrl(m.photoURL || m.photo || (isCreator ? (wsInfo.adminPhotoURL || (isSelf ? currentUser.photoURL : '')) : (isSelf ? currentUser.photoURL : '')));

            // App Worker ID Resolution
            let rawWorkerId = m.appWorkerId || m.workerUid || m.workerId || m.id;
            if (!rawWorkerId || rawWorkerId.length > 20) {
                if (isCreator) {
                    rawWorkerId = wsInfo.adminId || 'ADMIN-HEAD';
                } else if (m.workerUid) {
                    rawWorkerId = m.workerUid.substring(0, 10).toUpperCase();
                } else {
                    rawWorkerId = 'WRK-' + (m.email ? Math.abs(m.email.split('').reduce((a, b) => ((a << 5) - a) + b.charCodeAt(0), 0)).toString(36).toUpperCase().substring(0, 6) : '01');
                }
            }
            const cleanWorkerId = String(rawWorkerId).replace(/^#/, '');

            // Combined AssetsUsage: Product + Cat + Invoice + Client + Business + Barcode + Everything used inside workspace
            const pAdded = Number(isCreator ? (wsInfo.adminProductCount ?? m.productAdded ?? 0) : (m.productAdded ?? m.productCount ?? 0));
            const invAdded = Number(isCreator ? (wsInfo.adminInvoiceCount ?? m.invoiceAdded ?? 0) : (m.invoiceAdded ?? m.invoiceCount ?? 0));
            const catAdded = Number(isCreator ? (wsInfo.adminCategoryCount ?? m.categoryAdded ?? 0) : (m.categoryAdded ?? m.categoryCount ?? 0));
            const clientAdded = Number(isCreator ? (wsInfo.adminClientCount ?? m.clientAdded ?? 0) : (m.clientAdded ?? m.clientCount ?? 0));
            const busAdded = Number(isCreator ? (wsInfo.adminBusinessCount ?? m.businessAdded ?? 0) : (m.businessAdded ?? m.businessCount ?? 0));
            const barcodeAdded = Number(isCreator ? (wsInfo.adminBarcodeCount ?? m.barcodesCreated ?? 0) : (m.barcodesCreated ?? m.barcodeAdded ?? 0));
            const explicitUsage = Number(m.assetsUsage ?? m.totalUsage ?? 0);

            // Cross-reference live items in memory created by this worker ID or email
            const wIdLower = cleanWorkerId.toLowerCase();
            const emailLower = (m.email || '').toLowerCase();
            let liveTouchedCount = 0;
            if (Array.isArray(productsList) && (wIdLower || emailLower)) {
                liveTouchedCount += productsList.filter(p => {
                    const c = String(p.creatorId || p.createdBy || p.creator || '').toLowerCase();
                    return (wIdLower && c === wIdLower) || (emailLower && c === emailLower);
                }).length;
            }
            if (Array.isArray(categoriesList) && (wIdLower || emailLower)) {
                liveTouchedCount += categoriesList.filter(c => {
                    const cr = String(c.creatorId || c.createdBy || c.creator || '').toLowerCase();
                    return (wIdLower && cr === wIdLower) || (emailLower && cr === emailLower);
                }).length;
            }

            const totalAssetsUsage = Math.max(pAdded + invAdded + catAdded + clientAdded + busAdded + barcodeAdded + explicitUsage, liveTouchedCount);

            // Executive Member Card Class & Clean Status Palette
            const cardStateClass = isCreator
                ? 'is-creator'
                : (isBlocked ? 'is-blocked' : (hasRestrictions ? 'is-restricted' : ((rUpper === 'CO_ADMIN' || rUpper === 'CO-ADMIN') ? 'is-coadmin' : '')));

            // Role Badge (no star icon on Co-Admin, crisp neutral outlined pill)
            let rolePillHtml = '';
            if (isCreator) {
                rolePillHtml = `<span class="ws-member-pill creator">Creator Admin</span>`;
            } else if (rUpper === 'CO_ADMIN' || rUpper === 'CO-ADMIN' || rUpper === 'COADMIN') {
                const coLabel = (m.roleTag && m.roleTag.toUpperCase() !== 'CO_ADMIN' && m.roleTag.toUpperCase() !== 'COADMIN') ? m.roleTag : 'Co-Admin';
                rolePillHtml = `<span class="ws-member-pill">${escapeHtml(coLabel)}</span>`;
            } else {
                const wLabel = (m.roleTag && m.roleTag.toUpperCase() !== 'WORKER') ? m.roleTag : 'Worker';
                rolePillHtml = `<span class="ws-member-pill muted">${escapeHtml(wLabel)}</span>`;
            }

            // Status Dot & Pill
            const statusDotColor = isBlocked ? '#ef4444' : (isPending ? '#94a3b8' : (hasRestrictions ? '#f59e0b' : '#10b981'));
            let statusBadgeHtml = `<span class="ws-member-pill muted"><span style="width:6px;height:6px;border-radius:50%;background:${statusDotColor};"></span>Active</span>`;
            if (isPending) {
                statusBadgeHtml = `<span class="ws-member-pill muted"><span style="width:6px;height:6px;border-radius:50%;background:#94a3b8;"></span>Pending</span>`;
            } else if (isBlocked) {
                statusBadgeHtml = `<span class="ws-member-pill blocked"><span style="width:6px;height:6px;border-radius:50%;background:#ef4444;"></span>Blocked</span>`;
            } else if (hasRestrictions) {
                statusBadgeHtml = `<span class="ws-member-pill restricted"><span style="width:6px;height:6px;border-radius:50%;background:#f59e0b;"></span>Restricted</span>`;
            }

            // Joined date resolution
            let joinedDateFormatted = 'Active';
            const rawJoined = m.joinedAt || m.timestamp || m.createdAt;
            if (rawJoined) {
                try {
                    const jd = typeof rawJoined === 'number' ? new Date(rawJoined) : (rawJoined.toDate ? rawJoined.toDate() : new Date(rawJoined));
                    if (!isNaN(jd.getTime())) {
                        joinedDateFormatted = jd.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
                    }
                } catch (_) { }
            }

            // Action button (no inline onclick strings for CSP/XSS safety)
            let actionBtnHtml = '';
            if (canManageWorkers && !isSelf) {
                if (isPending) {
                    actionBtnHtml = `
                        <button type="button" class="ws-member-action-btn btn-cancel-invite" data-email="${escapeHtml(m.email)}">
                            Cancel Invite
                        </button>
                    `;
                } else if ((isAdmin && !isCreator) || (isCoAdmin && !isCreator && rUpper === 'WORKER')) {
                    actionBtnHtml = `
                        <button type="button" class="ws-member-action-btn btn-manage-member"
                            data-email="${escapeHtml(m.email)}"
                            data-role="${escapeHtml(rUpper)}"
                            data-cost="${m.cannotSeeCost ? '1' : '0'}"
                            data-profit="${m.cannotSeeProfit ? '1' : '0'}"
                            data-add="${m.disableAdd ? '1' : '0'}"
                            data-del-others="${m.disableDeleteOthers ? '1' : '0'}"
                            data-upd-others="${m.disableUpdateOthers ? '1' : '0'}"
                            data-revoked="${m.accessRevoked ? '1' : '0'}"
                            data-blocked="${m.isAccessBlocked ? '1' : '0'}"
                            data-revoke-start="${escapeHtml(m.revokeStart || '')}"
                            data-revoke-end="${escapeHtml(m.revokeEnd || '')}"
                            data-revoke-start-fmt="${escapeHtml(m.revokeStartFormatted || '')}"
                            data-revoke-end-fmt="${escapeHtml(m.revokeEndFormatted || '')}">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line></svg>
                            <span>Manage</span>
                        </button>
                    `;
                }
            }

            // Compact inline permission summary chips
            const permChips = [];
            if (isBlocked) {
                permChips.push('<span class="ws-member-chip err">Access Suspended</span>');
            } else if (hasRestrictions) {
                if (m.cannotSeeCost) permChips.push('<span class="ws-member-chip warn">No Cost</span>');
                if (m.cannotSeeProfit) permChips.push('<span class="ws-member-chip warn">No Profit</span>');
                if (m.disableAdd) permChips.push('<span class="ws-member-chip warn">No Add</span>');
                if (m.disableUpdateOthers) permChips.push('<span class="ws-member-chip warn">No Edit Others</span>');
                if (m.disableDeleteOthers) permChips.push('<span class="ws-member-chip warn">No Delete Others</span>');
                if (m.disableDelete && !m.disableDeleteOthers) permChips.push('<span class="ws-member-chip warn">No Delete</span>');
            } else if (!isPending) {
                permChips.push('<span class="ws-member-chip">Full Access</span>');
            }

            return `
                <div class="ws-member-card ${cardStateClass}">
                    <div class="ws-member-top">
                        <div class="ws-member-identity">
                            <div class="ws-member-avatar ${isCreator ? 'is-creator' : ''}">
                                ${memberPhoto ? `
                                    <img src="${escapeHtml(memberPhoto)}" alt="${escapeHtml(displayName)}" class="ws-member-photo">
                                    <span class="ws-member-fallback" style="display:none; width:100%; height:100%; align-items:center; justify-content:center;">${escapeHtml(nameInitial)}</span>
                                ` : escapeHtml(nameInitial)}
                                <span class="ws-member-status-dot" style="background:${statusDotColor};"></span>
                            </div>

                            <div style="min-width:0; flex:1; display:flex; flex-direction:column; gap:0.25rem;">
                                <div style="display:flex; align-items:center; gap:0.42rem; flex-wrap:wrap;">
                                    <span style="font-weight:800; font-size:0.96rem; color:var(--text-primary); letter-spacing:-0.01em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(displayName)}</span>
                                    ${isSelf ? '<span class="ws-member-pill muted">Me</span>' : ''}
                                    ${rolePillHtml}
                                    ${statusBadgeHtml}
                                </div>
                                <div style="font-size:0.8rem; color:var(--text-secondary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                                    ${escapeHtml(m.email || 'No email')}
                                </div>
                                <div style="font-size:0.72rem; color:var(--text-muted);">
                                    Joined ${escapeHtml(joinedDateFormatted)}
                                </div>
                            </div>
                        </div>
                        ${actionBtnHtml}
                    </div>

                    <div class="ws-member-footer">
                        <div style="display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                            <button type="button" class="ws-member-id-btn btn-copy-worker-id" data-worker-id="${escapeHtml(cleanWorkerId)}" title="Copy Worker ID">
                                <span>#${escapeHtml(cleanWorkerId)}</span>
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                            </button>
                            <span style="font-size:0.74rem; color:var(--text-secondary); font-weight:600;">
                                Assets <strong style="color:var(--text-primary);">${totalAssetsUsage}</strong>
                            </span>
                        </div>
                        <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;">
                            ${permChips.join('')}
                        </div>
                    </div>
                </div>
            `;
        }).join('');

        // CSP-safe avatar image fallback (replaces inline onerror handler)
        membersCardsContainer.querySelectorAll('.ws-member-photo').forEach((img) => {
            img.addEventListener('error', () => {
                img.style.display = 'none';
                const fb = img.nextElementSibling;
                if (fb) fb.style.display = 'flex';
            }, { once: true });
        });

        // 1-click Worker ID copy
        membersCardsContainer.querySelectorAll('.btn-copy-worker-id').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const wid = btn.getAttribute('data-worker-id') || '';
                if (!wid) return;
                navigator.clipboard?.writeText(wid).then(() => {
                    showAlert.success(`Worker ID "${wid}" copied.`);
                }).catch(() => {
                    showAlert.info(`Worker ID: ${wid}`);
                });
            });
        });

        // Attach action handlers directly to buttons
        container.querySelectorAll('.btn-manage-member').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                openManageForButton(e.currentTarget);
            });
        });

        // Also delegate on membersCardsContainer for robust zero-failure handling
        if (membersCardsContainer && !membersCardsContainer.__manageClickBound) {
            membersCardsContainer.__manageClickBound = true;
            membersCardsContainer.addEventListener('click', (e) => {
                const manageBtn = e.target.closest('.btn-manage-member');
                if (manageBtn) {
                    e.stopPropagation();
                    openManageForButton(manageBtn);
                }
            });
        }

        container.querySelectorAll('.btn-cancel-invite').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const email = e.currentTarget.getAttribute('data-email');
                if (!email) return;

                const confirmed = await showAlert.confirm(`Are you sure you want to cancel the pending invitation for ${email}?`, "Cancel Invitation");
                if (!confirmed) return;

                e.currentTarget.disabled = true;
                e.currentTarget.textContent = 'Cancelling...';

                try {
                    // Primary: Supabase invite + pending member cleanup
                    await supabaseRepository.deleteInvite(`${workspaceId}_${email}`).catch(() => null);
                    await supabaseRepository.deleteWorkspaceMember(workspaceId, email).catch(() => null);

                    const inviteRef = doc(db, 'Invites', `${workspaceId}_${email}`);
                    await deleteDoc(inviteRef).catch(() => null);

                    const memberRef = doc(db, 'Workspaces/' + workspaceId + '/Members', email);
                    await deleteDoc(memberRef).catch(() => null);

                    showAlert.success(`Invitation for ${email} has been cancelled.`);
                } catch (err) {
                    console.error("Failed to cancel invitation:", err);
                    showAlert.error("Failed to cancel invitation. Check permissions.");
                }
            });
        });
    };

    if (memberSearchInput) {
        memberSearchInput.addEventListener('input', () => {
            renderMembersCards(currentMembersList);
        });
    }

    // Role Filter Pills
    container.querySelectorAll('.ws-role-filter-pill').forEach(pill => {
        pill.addEventListener('click', () => {
            activeMemberRoleFilter = pill.getAttribute('data-role-filter') || 'all';
            container.querySelectorAll('.ws-role-filter-pill').forEach(p => p.classList.toggle('active', p === pill));
            renderMembersCards(currentMembersList);
        });
    });

    // Subscribe to Workspace Members — PRIMARY: Supabase `workspace_members` (Admin, Co-Admin & Worker)
    const isMock = workspaceId === 'ws_dev_mock' || workspaceId === 'dev-mock-uid' || !workspaceId ||
                   (typeof localStorage !== 'undefined' && localStorage.getItem('pricelister_demo_mode') === 'true');
    const targetAdminUid = wsInfo.adminUid || window.__activeWorkspace?.adminUid || workspaceId;

    let unsubMembers = null;
    let unsubJoinRequests = null;
    let membersPollTimer = null;
    let syncDebounceTimer = null;

    const ensureCreatorAndApply = (rawMembers) => {
        const seen = new Set();
        const deduped = [];
        (Array.isArray(rawMembers) ? rawMembers : []).forEach(m => {
            if (!m) return;
            const em = String(m.email || '').trim().toLowerCase();
            if (!em || seen.has(em)) return;
            seen.add(em);
            deduped.push({ ...m, email: em });
        });

        const creatorEmail = (wsInfo.adminEmail || wsInfo.email || '').trim().toLowerCase();
        if (creatorEmail && !seen.has(creatorEmail)) {
            deduped.unshift({
                email: creatorEmail,
                name: wsInfo.adminName || creatorEmail.split('@')[0],
                role: 'CREATOR_ADMIN',
                roleTag: 'Creator Admin',
                workspaceRole: 1,
                status: 'JOINED',
                isCreator: true,
                appWorkerId: wsInfo.adminId || 'ADMIN-HEAD',
                joinedAt: wsInfo.createdAt || wsInfo.timestamp || null
            });
        }

        currentMembersList = deduped;
        if (membersCountBadge) membersCountBadge.textContent = `${deduped.length}`;
        syncMemberSeatMetrics(deduped.length);
        renderMembersCards(deduped);
    };

    if (isMock) {
        firestoreService.getWorkspaceMembers(workspaceId).then(mockMembers => {
            ensureCreatorAndApply(mockMembers);
        }).catch(err => {
            console.warn("Mock members load warning:", err);
        });
    } else {
        const attachLegacyFirestoreMembers = () => {
            if (unsubMembers) return;
            try {
                const membersRef = collection(db, 'Workspaces/' + targetAdminUid + '/Members');
                unsubMembers = onSnapshot(membersRef, (snap) => {
                    const members = snap.docs.map(d => ({ email: d.id, ...d.data() }));
                    if (members.length > 0 || currentMembersList.length === 0) {
                        ensureCreatorAndApply(members);
                    }
                }, (error) => {
                    console.warn("Legacy Firestore members fallback warning:", error?.message);
                    if (currentMembersList.length === 0) {
                        ensureCreatorAndApply([]);
                    }
                });
            } catch (e) {
                console.warn("Failed to initialize legacy members listener:", e?.message);
            }
        };

        const loadSupabaseMembers = async (initial = false) => {
            if (!container.querySelector('#members-cards-container')) {
                if (membersPollTimer) { clearInterval(membersPollTimer); membersPollTimer = null; }
                return;
            }
            try {
                const sbRows = await supabaseRepository.fetchWorkspaceMembers(targetAdminUid);
                if (Array.isArray(sbRows) && sbRows.length > 0) {
                    const mapped = sbRows.map(mapMemberRowToClient).filter(Boolean);
                    ensureCreatorAndApply(mapped);
                    return;
                }
                if (initial) {
                    // Check if legacy Firestore has members for older workspaces
                    ensureCreatorAndApply([]);
                    attachLegacyFirestoreMembers();
                }
            } catch (sbErr) {
                console.warn('[Supabase] workspace_members fetch warning:', sbErr?.message);
                if (initial) {
                    ensureCreatorAndApply([]);
                    attachLegacyFirestoreMembers();
                }
            }
        };

        loadSupabaseMembers(true);

        const onMembersSyncEvent = () => {
            clearTimeout(syncDebounceTimer);
            syncDebounceTimer = setTimeout(() => loadSupabaseMembers(false), 320);
        };
        window.addEventListener('pl:supabase-sync-update', onMembersSyncEvent);
        window.addEventListener('pl:workspace-data-changed', onMembersSyncEvent);

        membersPollTimer = setInterval(() => {
            if (!document.body.contains(container.querySelector('#members-cards-container'))) {
                clearInterval(membersPollTimer);
                membersPollTimer = null;
                window.removeEventListener('pl:supabase-sync-update', onMembersSyncEvent);
                window.removeEventListener('pl:workspace-data-changed', onMembersSyncEvent);
                return;
            }
            if (document.visibilityState === 'visible') {
                loadSupabaseMembers(false);
            }
        }, 25000);
    }

    // -------------------------------------------------------------
    // Join Requests Listener (Admin & Co-Admin only)
    // -------------------------------------------------------------
    if (canManageWorkers) {
        const joinReqSection = container.querySelector('#join-requests-section');
        const joinReqContainer = container.querySelector('#join-requests-container');
        const joinReqBadge = container.querySelector('#join-requests-count-badge');

        try {
            unsubJoinRequests = firestoreService.listenJoinRequests(workspaceId, (requests) => {
                if (!joinReqSection || !joinReqContainer) return;
                const pending = (requests || []).filter(r => r.status === 'PENDING');
                if (pending.length === 0) {
                    joinReqSection.style.display = 'none';
                    return;
                }

                joinReqSection.style.display = 'block';
                if (joinReqBadge) joinReqBadge.textContent = `${pending.length}`;

                joinReqContainer.innerHTML = pending.map(req => {
                    const reqDate = req.requestedAt ? new Date(req.requestedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Recently';
                    const avatarLetter = (req.displayName || req.email || 'U').charAt(0).toUpperCase();

                    return `
                        <div class="join-req-item" data-email="${escapeHtml(req.email)}" style="display:flex; justify-content:space-between; align-items:center; background:var(--surface-50); border:1.5px solid var(--border-color); border-radius:12px; padding:0.85rem 1rem;">
                            <div style="display:flex; align-items:center; gap:0.75rem; min-width:0;">
                                <div style="width:38px; height:38px; border-radius:50%; background:var(--surface-100); border:1.5px solid var(--border-color); overflow:hidden; display:flex; align-items:center; justify-content:center; flex-shrink:0; font-weight:700; color:var(--text-primary);">
                                    ${sanitizeAssetUrl(req.photoURL) ? `<img src="${escapeHtml(sanitizeAssetUrl(req.photoURL))}" alt="" style="width:100%; height:100%; object-fit:cover; border-radius:50%;">` : escapeHtml(avatarLetter)}
                                </div>
                                <div style="min-width:0;">
                                    <div style="font-weight:700; font-size:0.92rem; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(req.displayName || req.email)}</div>
                                    <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(req.email)} &bull; <span style="opacity:0.85;">${reqDate}</span></div>
                                </div>
                            </div>
                            <div style="display:flex; gap:0.5rem; align-items:center; flex-shrink:0;">
                                <button type="button" class="btn btn-sm btn-primary btn-approve-request" data-email="${escapeHtml(req.email)}" style="border:1.5px solid #d4d4d8; background:#ffffff; color:#18181b; font-weight:700; padding:0.35rem 0.85rem; border-radius:8px; cursor:pointer;">
                                    Approve
                                </button>
                                <button type="button" class="btn btn-sm btn-outline btn-reject-request" data-email="${escapeHtml(req.email)}" style="border:1.5px solid #d4d4d8; background:transparent; color:var(--text-secondary); font-weight:600; padding:0.35rem 0.85rem; border-radius:8px; cursor:pointer;">
                                    Reject
                                </button>
                            </div>
                        </div>
                    `;
                }).join('');

                // Attach handlers
                joinReqContainer.querySelectorAll('.btn-approve-request').forEach(b => {
                    b.addEventListener('click', async () => {
                        const targetEmail = b.getAttribute('data-email');
                        const targetReq = pending.find(r => r.email === targetEmail);
                        if (!targetReq) return;
                        b.disabled = true;
                        b.textContent = 'Approving...';
                        try {
                            await firestoreService.approveJoinRequest(workspaceId, targetReq);
                            showAlert.success(`Worker ${targetReq.displayName || targetEmail} joined workspace.`);
                        } catch (err) {
                            console.error("Approve error:", err);
                            showAlert.error("Failed to approve join request.");
                            b.disabled = false;
                            b.textContent = 'Approve';
                        }
                    });
                });

                joinReqContainer.querySelectorAll('.btn-reject-request').forEach(b => {
                    b.addEventListener('click', async () => {
                        const targetEmail = b.getAttribute('data-email');
                        b.disabled = true;
                        b.textContent = 'Rejecting...';
                        try {
                            await firestoreService.rejectJoinRequest(workspaceId, targetEmail);
                            showAlert.info(`Join request from ${targetEmail} rejected.`);
                        } catch (err) {
                            console.error("Reject error:", err);
                            showAlert.error("Failed to reject join request.");
                            b.disabled = false;
                            b.textContent = 'Reject';
                        }
                    });
                });

            });
        } catch (err) {
            console.warn("Failed to listen to join requests:", err);
        }
    }

    // Wire Manage Modal Promote/Demote & Role Handlers
    (manageContainer || document).querySelector('#btn-quick-shift-role')?.addEventListener('click', () => {
        const mDoc = manageContainer || document;
        const roleSelect = mDoc.querySelector('#manage-role');
        const currentRole = roleSelect ? roleSelect.value : 'WORKER';
        const nextRole = (currentRole === 'CO_ADMIN') ? 'WORKER' : 'CO_ADMIN';
        if (roleSelect) roleSelect.value = nextRole;
        syncManageRoleUI(nextRole);
        checkManageDirty();
    });

    (manageContainer || document).querySelector('#btn-guard-demote-to-worker')?.addEventListener('click', () => {
        const mDoc = manageContainer || document;
        const roleSelect = mDoc.querySelector('#manage-role');
        if (roleSelect) roleSelect.value = 'WORKER';
        syncManageRoleUI('WORKER');
        checkManageDirty();
        showAlert.info("Member demoted to Worker. You can now configure restriction checkboxes below.");
    });

    (manageContainer || document).querySelector('#manage-role')?.addEventListener('change', (e) => {
        syncManageRoleUI(e.target.value);
        checkManageDirty();
    });

    (manageContainer || document).querySelectorAll('.manage-restr-box').forEach(b => {
        b.addEventListener('change', () => {
            const mDoc = manageContainer || document;
            const roleSelect = mDoc.querySelector('#manage-role');
            if (roleSelect && roleSelect.value !== 'CO_ADMIN') {
                let count = 0;
                mDoc.querySelectorAll('.manage-restr-box').forEach(x => { if (x.checked) count++; });
                const restrBadge = mDoc.querySelector('#manage-restrictions-badge');
                if (restrBadge) {
                    restrBadge.textContent = count > 0 ? `${count} / 5 Active` : 'Customizable for Worker';
                    restrBadge.style.background = count > 0 ? '#18181B' : '#F4F4F5';
                    restrBadge.style.color = count > 0 ? '#FFFFFF' : '#09090B';
                    restrBadge.style.borderColor = count > 0 ? '#18181B' : '#E4E4E7';
                }
            }
            checkManageDirty();
        });
    });

    // Wire Temporary Blocked Switch Handlers
    (manageContainer || document).querySelector('#manage-access-revoke-toggle')?.addEventListener('change', (e) => {
        syncRevokeToggleUI(e.target.checked);
        checkManageDirty();
    });

    const revokeEndInput = (manageContainer || document).querySelector('#manage-revoke-end-input');
    if (revokeEndInput) {
        attachCustomDatePicker(revokeEndInput, { mode: 'datetime' });
        const onRevokeEndChange = () => {
            updateRevocationDurationPreview();
            checkManageDirty();
        };
        revokeEndInput.addEventListener('input', onRevokeEndChange);
        revokeEndInput.addEventListener('change', onRevokeEndChange);
    }

    // Save Manage Changes with Action Restrictions, Visibility Restrictions and Temporary Revocation
    const handleManageSubmit = async (e) => {
        if (e && e.preventDefault) e.preventDefault();
        const curManage = document.getElementById('manage-worker-container') || manageContainer;
        const mDoc = curManage || document;
        const btnSave = mDoc.querySelector('#btn-save-manage');
        if (btnSave) {
            btnSave.disabled = true;
            btnSave.style.pointerEvents = 'none';
            btnSave.style.opacity = '0.85';
            btnSave.dataset.originalHtml = btnSave.innerHTML;
            btnSave.innerHTML = `
                <span style="display:inline-block; width:15px; height:15px; border:2px solid #ffffff; border-top-color:transparent; border-radius:50%; animation:spin 0.75s linear infinite;"></span>
                <span>Saving...</span>
            `;
        }

        const email = (mDoc.querySelector('#manage-email')?.value || '').trim().toLowerCase();
        if (!email) {
            if (btnSave) btnSave.disabled = false;
            return;
        }

        const prevRole = mDoc.querySelector('#manage-prev-role')?.value || 'WORKER';
        const roleSelect = mDoc.querySelector('#manage-role');
        const newRole = roleSelect ? roleSelect.value : 'WORKER';
        const isCoAdmin = (newRole === 'CO_ADMIN');
        
        // If Co-Admin, all restrictions are strictly disabled and cleared
        const cannotSeeCost = isCoAdmin ? false : Boolean(mDoc.querySelector('#manage-cannot-see-cost')?.checked);
        const cannotSeeProfit = isCoAdmin ? false : Boolean(mDoc.querySelector('#manage-cannot-see-profit')?.checked);
        const dAdd = isCoAdmin ? false : Boolean(mDoc.querySelector('#manage-disable-add')?.checked);
        const dDelOthers = isCoAdmin ? false : Boolean(mDoc.querySelector('#manage-disable-delete-others')?.checked);
        const dUpdOthers = isCoAdmin ? false : Boolean(mDoc.querySelector('#manage-disable-update-others')?.checked);
        
        // Temporary Revocation & Functional Block Logic
        const accessRevoked = Boolean(mDoc.querySelector('#manage-access-revoke-toggle')?.checked);
        let revokeStart = null;
        let revokeEnd = null;
        let revokeStartFormatted = '';
        let revokeEndFormatted = '';
        let isAccessBlocked = false;

        if (accessRevoked) {
            const startDisp = mDoc.querySelector('#manage-revoke-start-disp');
            const endInput = mDoc.querySelector('#manage-revoke-end-input');

            const parsedStart = startDisp && startDisp.dataset.timestamp ? Number(startDisp.dataset.timestamp) : Date.now();
            revokeStart = parsedStart;
            revokeStartFormatted = formatDurationDate(revokeStart);

            if (endInput && endInput.value) {
                const parsedEnd = new Date(endInput.value).getTime();
                if (!isNaN(parsedEnd)) {
                    revokeEnd = parsedEnd;
                    revokeEndFormatted = formatDurationDate(revokeEnd);
                }
            }
            if (!revokeEnd) {
                revokeEnd = revokeStart + (24 * 60 * 60 * 1000);
                revokeEndFormatted = formatDurationDate(revokeEnd);
            }

            const nowMs = Date.now();
            isAccessBlocked = (nowMs >= revokeStart && nowMs <= revokeEnd) || accessRevoked;
        }

        const isRestricted = cannotSeeCost || cannotSeeProfit || dAdd || dDelOthers || dUpdOthers || accessRevoked;
        const isPromoted = (prevRole === 'WORKER' && newRole === 'CO_ADMIN');
        const isDemoted = (prevRole === 'CO_ADMIN' && newRole === 'WORKER');

        // New System Role Rule: Promote resets tag to 'Co-Admin', Demote resets tag to 'Worker'
        let finalRoleTag;
        if (isPromoted) {
            finalRoleTag = 'Co-Admin';
        } else if (isDemoted) {
            finalRoleTag = 'Worker';
        } else {
            finalRoleTag = memberData?.roleTag || (isCoAdmin ? 'Co-Admin' : 'Worker');
        }

        const targetWorkspaceRole = isCoAdmin ? 2 : 3;
        const memberData = (currentMembersList || []).find(x => (x.email || '').toLowerCase() === email.toLowerCase());
        const workerUid = memberData?.workerUid || null;

        try {
            const memberRef = doc(db, 'Workspaces/' + workspaceId + '/Members', email);
            const updatePayload = {
                role: newRole,
                workspaceRole: targetWorkspaceRole,
                roleTag: finalRoleTag,
                cannotSeeCost: cannotSeeCost,
                cannotSeeProfit: cannotSeeProfit,
                isRestricted: isRestricted,
                disableAdd: dAdd,
                disableDeleteOthers: dDelOthers,
                disableUpdateOthers: dUpdOthers,
                accessRevoked: accessRevoked,
                revokeStart: revokeStart,
                revokeEnd: revokeEnd,
                revokeStartFormatted: revokeStartFormatted,
                revokeEndFormatted: revokeEndFormatted,
                isAccessBlocked: isAccessBlocked,
                updatedAt: Date.now()
            };

            // Notification Payload
            if (isPromoted) {
                updatePayload.lastNotification = {
                    type: 'ROLE_PROMOTION',
                    title: 'Promoted to Co-Admin',
                    message: `Promoted by ${currentUser.email || 'Admin'}`,
                    timestamp: Date.now()
                };
            } else if (isDemoted) {
                updatePayload.lastNotification = {
                    type: 'ROLE_DEMOTION',
                    title: 'Demoted to Worker',
                    message: `Shifted to Worker by ${currentUser.email || 'Admin'}`,
                    timestamp: Date.now()
                };
            }

            // Immediately update in-memory member list for instant visual feedback
            if (Array.isArray(currentMembersList)) {
                const memIdx = currentMembersList.findIndex(m => (m.email || '').toLowerCase() === email.toLowerCase());
                if (memIdx >= 0) {
                    currentMembersList[memIdx] = { ...currentMembersList[memIdx], ...updatePayload };
                    renderMembersCards(currentMembersList);
                }
            }

            // If mock / demo sandbox, update in local storage mock members
            if (isMock) {
                try {
                    let mockList = JSON.parse(localStorage.getItem('pricelister_mock_members') || '[]');
                    const idx = mockList.findIndex(m => (m.email || '').toLowerCase() === email.toLowerCase());
                    if (idx >= 0) {
                        mockList[idx] = { ...mockList[idx], ...updatePayload };
                    } else {
                        mockList.push({ email, ...updatePayload });
                    }
                    localStorage.setItem('pricelister_mock_members', JSON.stringify(mockList));
                    currentMembersList = mockList;
                    renderMembersCards(mockList);
                } catch (e) {
                    console.warn("Mock member update notice:", e);
                }
            } else {
                // Execute core updates concurrently for maximum speed
                const writePromises = [
                    setDoc(memberRef, updatePayload, { merge: true })
                ];

                if (workerUid) {
                    const connRef = doc(db, 'Connections', workerUid);
                    writePromises.push(
                        setDoc(connRef, {
                            role: newRole,
                            workspaceRole: targetWorkspaceRole,
                            roleTag: finalRoleTag,
                            isAccessBlocked: isAccessBlocked,
                            accessRevoked: accessRevoked,
                            updatedAt: Date.now()
                        }, { merge: true }).catch(() => {})
                    );
                }

                await Promise.all(writePromises);
            }

            // Close dialog immediately without any extra delays
            closeManageModal();

            // Background notifications (non-blocking)
            if (isPromoted) {
                console.log(
                    '%c[PriceLister Firebase Firestore]%c Worker Promoted to Co-Admin: %c' + email,
                    'background: #18181B; color: #FFFFFF; font-weight: 800; padding: 2px 8px; border-radius: 4px;',
                    'color: #09090B; font-weight: 700;',
                    'color: #18181B; font-weight: 800;'
                );
                if (!isMock) {
                    const notifRef = doc(collection(db, 'Workspaces/' + workspaceId + '/Notifications'));
                    setDoc(notifRef, {
                        type: 'ROLE_PROMOTION',
                        targetEmail: email,
                        promotedBy: currentUser.email || 'Admin',
                        previousRole: 'WORKER',
                        newRole: 'CO_ADMIN',
                        title: 'You have been promoted to Co-Admin!',
                        message: `Admin ${currentUser.email || 'Admin'} promoted you to Co-Admin in workspace ${wsInfo.name || 'PriceLister'}. You now have full management privileges.`,
                        read: false,
                        timestamp: Date.now()
                    }).catch(() => {});
                }
                showAlert.success(`Worker ${email} promoted to Co-Admin!`);
            } else if (isDemoted) {
                console.log(
                    '%c[PriceLister Firebase Firestore]%c Co-Admin Demoted to Worker: %c' + email,
                    'background: #18181B; color: #FFFFFF; font-weight: 800; padding: 2px 8px; border-radius: 4px;',
                    'color: #09090B; font-weight: 700;',
                    'color: #18181B; font-weight: 800;'
                );
                if (!isMock) {
                    const notifRef = doc(collection(db, 'Workspaces/' + workspaceId + '/Notifications'));
                    setDoc(notifRef, {
                        type: 'ROLE_DEMOTION',
                        targetEmail: email,
                        demotedBy: currentUser.email || 'Admin',
                        previousRole: 'CO_ADMIN',
                        newRole: 'WORKER',
                        title: 'Role Shifted to Worker',
                        message: `Your role has been shifted to Worker in workspace ${wsInfo.name || 'PriceLister'}. Restrictions may now apply.`,
                        read: false,
                        timestamp: Date.now()
                    }).catch(() => {});
                }
                showAlert.info(`Co-Admin ${email} demoted to Worker. Restrictions applied.`);
            } else if (isAccessBlocked) {
                console.warn('[PriceLister Firebase Firestore] Worker ' + email + ' is now functionally BLOCKED from workspace ' + workspaceId);
                showAlert.warning(`Worker ${email} is now Temporarily Blocked and suspended from the workspace.`);
            } else {
                showAlert.success(`Member settings updated for ${email}`);
            }
            } catch (err) {
                console.error("Update member error:", err);
                showAlert.error("Failed to update member. Check permissions.");
            } finally {
                if (btnSave) {
                    if (btnSave.dataset.originalHtml) {
                        btnSave.innerHTML = btnSave.dataset.originalHtml;
                        delete btnSave.dataset.originalHtml;
                    }
                    checkManageDirty();
                }
            }
        };

        if (manageForm) manageForm.addEventListener('submit', handleManageSubmit);
        (manageContainer || document).querySelector('#manage-worker-form')?.addEventListener('submit', handleManageSubmit);

        // Remove Member (Co-Admin MUST type "Remove-Worker"; Admin uses simple confirm — independent of Type Verify toggle)
        (manageContainer || document).querySelector('#btn-remove-worker')?.addEventListener('click', async () => {
            const mDoc = manageContainer || document;
            const email = (mDoc.querySelector('#manage-email').value || '').trim().toLowerCase();
            if (!email) return;

            const confirmedRemove = await confirmWorkerRemoval({
                workspaceId,
                currentUser,
                targetEmail: email,
                targetName: (mDoc.querySelector('#manage-name')?.value || mDoc.querySelector('#manage-name-disp')?.textContent || '').trim()
            });

            if (confirmedRemove) {
                recordAuditLog(workspaceId, {
                    action: 'Removed worker from workspace',
                    category: 'Team',
                    target: email,
                    details: `Revoked access for member '${email}'`,
                    currentUser
                }).catch(() => {});
                const btnRemove = mDoc.querySelector('#btn-remove-worker');
                if (btnRemove) {
                    btnRemove.disabled = true;
                    btnRemove.textContent = 'Removing...';
                }

                try {
                    const wsInfo = window.__activeWorkspace || {};
                    const wsName = wsInfo.name || 'PriceLister Workspace';
                    const adminEmail = wsInfo.adminEmail || wsInfo.email || (currentUser?.email || '');

                    // 1. Get member record to resolve workerUid before deletion
                    let workerUid = null;
                    try {
                        const mSnap = await getDoc(doc(db, `Workspaces/${workspaceId}/Members`, email));
                        if (mSnap.exists()) {
                            workerUid = mSnap.data()?.workerUid;
                        }
                    } catch (e) {
                        console.warn("Could not read member before deletion:", e);
                    }

                    // 1. Primary: Server-authoritative Supabase `rpc_remove_workspace_member`
                    try {
                        const caller = authService.getCurrentUser();
                        if (caller) {
                            await supabaseRepository.removeWorkspaceMember(caller, workspaceId, email);
                        }
                    } catch (sbErr) {
                        console.warn('[Supabase] rpc_remove_workspace_member notice:', sbErr?.message);
                    }

                    // 2. Delete member document from workspace
                    await deleteDoc(doc(db, `Workspaces/${workspaceId}/Members`, email));

                    // 3. Delete worker's Connection document to sever access immediately
                    if (workerUid) {
                        await deleteDoc(doc(db, 'Connections', workerUid)).catch(e => console.warn("Connection delete error:", e));
                    }
                    
                    // Also query Connections collection by adminUid and email as safety fallback
                    try {
                        const connQuery = query(collection(db, 'Connections'), where('adminUid', '==', workspaceId));
                        const connSnaps = await getDocs(connQuery);
                        connSnaps.forEach(async (cDoc) => {
                            const cData = cDoc.data();
                            if ((cData.email && cData.email.toLowerCase() === email) || cDoc.id === workerUid) {
                                await deleteDoc(doc(db, 'Connections', cDoc.id)).catch(() => {});
                            }
                        });
                    } catch (e) {}

                    // 4. Delete any pending invite
                    try {
                        await deleteDoc(doc(db, 'Invites', `${workspaceId}_${email}`));
                    } catch (e) {}

                    // 5. Decrement workersCount in workspace document
                    try {
                        await updateDoc(doc(db, 'Workspaces', workspaceId), {
                            workersCount: increment(-1)
                        });
                    } catch (e) {}

                    // 6. Send Email Notification via Firestore trigger email and mailbox
                    try {
                        await firestoreService.notifyWorkerRemoved(wsName, email, adminEmail);
                    } catch (e) {
                        console.warn("Failed to dispatch worker removal notification:", e);
                    }

                    showAlert.success(`${email} has been removed from the workspace.`);
                    closeManageModal();
                } catch (err) {
                    console.error("Remove member error:", err);
                    showAlert.error("Failed to remove member. Check permissions.");
                    if (btnRemove) {
                        btnRemove.disabled = false;
                        btnRemove.textContent = 'Remove Member';
                    }
                }
            }
        });

    container._cleanup = () => {
        if (typeof unsubMembers === 'function') {
            unsubMembers();
            unsubMembers = null;
        }
        if (typeof unsubJoinRequests === 'function') {
            unsubJoinRequests();
            unsubJoinRequests = null;
        }
    };
};
