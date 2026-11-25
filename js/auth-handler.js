import { authService } from '../firebase/auth.js';
import { firestoreService } from '../firebase/firestore.js';
import { storageService } from '../firebase/storage.js';
import { showAlert } from './alert-handler.js';

export { authService, showAlert };
import { CONFIG } from '../config.js';
import { initRouter } from './router.js';
import { setAppCurrencySymbol } from './utilities.js';
import { openBannerPickerModal } from './modules/bannerModal.js';
import { initGlobalSearch } from './modules/globalSearch.js';
import { openCriticalBoardModal } from './modules/customFontManager.js';
import { applyThemeMode, getThemeMode } from './utils/themeManager.js';
if (typeof window !== 'undefined') {
    window.openCriticalBoardModal = openCriticalBoardModal;
}
import { CURRENCY_LIST, getCurrencyByCode } from './utils/currencyData.js';
import { COUNTRIES_LIST, WORKSPACE_ROLES, getRoleLevel, getRoleMeta } from '../DataModel.js';
import { userDataSafetyService } from './services/userDataSafetyService.js';
import { getAutomationService } from './services/automationService.js';

let routerInitialized = false;
let roleListenerUnsub = null;

/**
 * Universal Access Restriction Checker
 * Creator Admin is strictly and always exempt from all restrictions.
 */
export const getUserRestrictions = () => {
    const ws = (typeof window !== 'undefined' && window.__activeWorkspace) ? window.__activeWorkspace : {};
    const currentUser = authService?.getCurrentUser() || {};
    const roleUpper = (ws.role || currentUser.role || 'WORKER').toUpperCase();
    const isCreatorAdmin = roleUpper === 'CREATOR_ADMIN' || roleUpper === 'CREATOR' || (ws.adminEmail && currentUser.email && ws.adminEmail.toLowerCase() === currentUser.email.toLowerCase());
    const isCoAdmin = roleUpper === 'CO_ADMIN' || roleUpper === 'COADMIN';
    const isPrivileged = isCreatorAdmin || isCoAdmin;

    if (isPrivileged) {
        return {
            cannotSeeCost: false,
            cannotSeeProfit: false,
            disableAdd: false,
            disableUpdate: false,
            disableDelete: false,
            disableDeleteOthers: false,
            disableUpdateOthers: false,
            isAccessBlocked: false,
            accessRevoked: false,
            revokeStart: null,
            revokeEnd: null,
            revokeStartFormatted: '',
            revokeEndFormatted: '',
            isRestricted: false,
            isCreator: isCreatorAdmin,
            isCoAdmin: isCoAdmin
        };
    }

    const isAccessBlocked = Boolean(ws.isAccessBlocked);

    return {
        cannotSeeCost: Boolean(ws.cannotSeeCost),
        cannotSeeProfit: Boolean(ws.cannotSeeProfit),
        disableAdd: Boolean(ws.disableAdd),
        disableUpdate: Boolean(ws.disableUpdate),
        disableDelete: Boolean(ws.disableDelete),
        disableDeleteOthers: Boolean(ws.disableDeleteOthers),
        disableUpdateOthers: Boolean(ws.disableUpdateOthers),
        isAccessBlocked,
        accessRevoked: Boolean(ws.accessRevoked),
        revokeStart: ws.revokeStart || null,
        revokeEnd: ws.revokeEnd || null,
        revokeStartFormatted: ws.revokeStartFormatted || '',
        revokeEndFormatted: ws.revokeEndFormatted || '',
        isRestricted: Boolean(ws.isRestricted || ws.cannotSeeCost || ws.cannotSeeProfit || ws.disableAdd || ws.disableUpdate || ws.disableDelete || ws.disableDeleteOthers || ws.disableUpdateOthers || isAccessBlocked)
    };
};

if (typeof window !== 'undefined') {
    window.getUserRestrictions = getUserRestrictions;
}

/**
 * Universal Role Badge Configurations
 * Admin: Green-glow gradient
 * Co-admin: Green text, subtle green/grey accent
 * Manager: Deep slate/navy with subtle border
 * Worker: Black text, grey accent
 * Visitor: Warm amber badge
 */
export const getRoleBadgeConfig = (role, customTag = null) => {
    const level = getRoleLevel(role);
    const meta = WORKSPACE_ROLES[level] || WORKSPACE_ROLES[3];
    const label = (customTag && typeof customTag === 'string' && customTag.trim()) ? customTag.trim() : meta.defaultTag;

    switch (level) {
        case 0:
            return {
                level: 0,
                text: label,
                className: 'badge-role badge-role-market-admin',
                style: 'background: #FAFAFA !important; color: #18181B !important; border: 1px solid #E4E4E7 !important; font-weight: 800;'
            };
        case 1:
            return {
                level: 1,
                text: label,
                className: 'badge-role badge-role-admin',
                style: 'background: #FAFAFA !important; color: #18181B !important; border: 1px solid #E4E4E7 !important; font-weight: 700;'
            };
        case 2:
            return {
                level: 2,
                text: label,
                className: 'badge-role badge-role-coadmin',
                style: 'background: #FAFAFA !important; color: #18181B !important; border: 1px solid #E4E4E7 !important; font-weight: 700;'
            };
        case 3:
            return {
                level: 3,
                text: label,
                className: 'badge-role badge-role-worker',
                style: 'background: #FAFAFA !important; color: #71717A !important; border: 1px solid #E4E4E7 !important; font-weight: 600;'
            };
        case 4:
            return {
                level: 4,
                text: label,
                className: 'badge-role badge-role-visitor',
                style: 'background: #FAFAFA !important; color: #A1A1AA !important; border: 1px solid #E4E4E7 !important; font-weight: 600;'
            };
        default:
            return {
                level: 3,
                text: label,
                className: 'badge-role badge-role-worker',
                style: 'background: #FAFAFA !important; color: #71717A !important; border: 1px solid #E4E4E7 !important; font-weight: 600;'
            };
    }
};

export const formatRoleBadge = (role, element, customTag = null) => {
    if (!element) return;
    const config = getRoleBadgeConfig(role, customTag);
    element.textContent = config.text;
    element.className = config.className;
    element.style = config.style;
};

export const getRoleBadgeHtml = (role, customTag = null) => {
    const config = getRoleBadgeConfig(role, customTag);
    return `<span class="${config.className}" style="${config.style}">${config.text}</span>`;
};

const escapeHtml = (str) => {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

/**
 * Head Administrator Cannot Join Modal
 * Informs organization admins that they must dismantle their existing workspace
 * (remove members -> delete workspace) before they can join another workspace.
 */
export const showHeadAdminCannotJoinModal = (currentWs, invite) => {
    const existing = document.getElementById('head-admin-cannot-join-modal');
    if (existing) existing.remove();

    // Check if user is currently inside the workspace app environment
    const isInsideWorkspace = Boolean(
        window.location.pathname.includes('/Workspace') || 
        window.location.pathname.includes('/app.html') ||
        typeof window.navigateToRoute === 'function' ||
        document.getElementById('main-content')
    );

    const overlay = document.createElement('div');
    overlay.id = 'head-admin-cannot-join-modal';
    overlay.style.cssText = `
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(9, 9, 11, 0.75);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        z-index: 100050;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1.25rem;
        animation: fadeIn 0.18s ease-out;
    `;

    const wsName = currentWs?.name || 'your workspace';

    overlay.innerHTML = `
        <div class="card" role="dialog" aria-modal="true" style="
            background: #ffffff;
            border: 1.5px solid #e4e4e7;
            border-radius: 20px;
            width: 100%;
            max-width: 520px;
            box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.35);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            animation: modalPopIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        ">
            <!-- Header -->
            <div style="padding: 1.5rem 1.75rem 1rem; display: flex; align-items: flex-start; gap: 0.85rem; border-bottom: 1px solid #f1f5f9;">
                <div style="width: 44px; height: 44px; border-radius: 12px; background: #fafafa; border: 1.5px solid #e4e4e7; color: #18181b; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
                </div>
                <div style="flex: 1;">
                    <h3 style="margin: 0; font-size: 1.25rem; font-weight: 800; color: #18181b; letter-spacing: -0.02em;">Cannot Join Workspace</h3>
                    <p style="margin: 0.25rem 0 0 0; font-size: 0.84rem; color: #71717a;">Head Administrator permission restriction</p>
                </div>
                <button type="button" id="close-cannot-join-modal" aria-label="Close" style="background: none; border: none; font-size: 1.4rem; color: #71717a; cursor: pointer; padding: 2px 6px; line-height: 1;">&times;</button>
            </div>

            <!-- Body -->
            <div style="padding: 1.5rem 1.75rem; display: flex; flex-direction: column; gap: 1.15rem;">
                <div style="background: #fafafa; border: 1.5px solid #e4e4e7; border-radius: 14px; padding: 1.15rem;">
                    <p style="margin: 0; font-size: 0.9rem; color: #18181b; line-height: 1.5;">
                        You are a <strong>Head Administrator</strong> of <strong>"${escapeHtml(wsName)}"</strong>.
                    </p>
                    <p style="margin: 0.65rem 0 0 0; font-size: 0.82rem; color: #71717a; line-height: 1.5;">
                        If you need to join another workspace, some required actions must be completed first:
                    </p>
                    <div style="margin-top: 0.85rem; display: flex; flex-direction: column; gap: 0.55rem; font-size: 0.82rem; color: #18181b; font-weight: 600;">
                        ${isInsideWorkspace ? `
                            <div style="display: flex; align-items: center; gap: 0.6rem;">
                                <span style="width: 22px; height: 22px; border-radius: 50%; background: #18181b; color: #fff; font-size: 0.74rem; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">1</span>
                                <span>Remove all of your Members from Workspace Hub</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 0.6rem;">
                                <span style="width: 22px; height: 22px; border-radius: 50%; background: #18181b; color: #fff; font-size: 0.74rem; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">2</span>
                                <span>Delete your Workspace permanently from Settings</span>
                            </div>
                        ` : `
                            <div style="display: flex; align-items: center; gap: 0.6rem;">
                                <span style="width: 22px; height: 22px; border-radius: 50%; background: #18181b; color: #fff; font-size: 0.74rem; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">1</span>
                                <span>Enter Workspace</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 0.6rem;">
                                <span style="width: 22px; height: 22px; border-radius: 50%; background: #18181b; color: #fff; font-size: 0.74rem; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">2</span>
                                <span>Remove all of your Members from Workspace Hub</span>
                            </div>
                            <div style="display: flex; align-items: center; gap: 0.6rem;">
                                <span style="width: 22px; height: 22px; border-radius: 50%; background: #18181b; color: #fff; font-size: 0.74rem; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;">3</span>
                                <span>Delete your Workspace permanently from Settings</span>
                            </div>
                        `}
                    </div>
                </div>
            </div>

            <!-- Footer -->
            <div style="padding: 1.15rem 1.75rem; background: #fafafa; border-top: 1px solid #f1f5f9; display: flex; justify-content: flex-end; gap: 0.65rem;">
                <button type="button" id="btn-cancel-head-admin" class="btn" style="padding: 0.6rem 1.15rem; font-weight: 700; font-size: 0.85rem; border-radius: 10px; background: #ffffff; color: #18181b; border: 1.5px solid #d4d4d8; cursor: pointer;">Cancel</button>
                <button type="button" id="btn-enter-head-admin-ws" class="btn" style="padding: 0.6rem 1.25rem; font-weight: 700; font-size: 0.85rem; border-radius: 10px; background: #18181b; color: #ffffff; border: 1.5px solid #18181b; cursor: pointer;">${isInsideWorkspace ? 'Go Workspace Hub &rarr;' : 'Enter Workspace &rarr;'}</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    const close = () => overlay.remove();
    overlay.querySelector('#close-cannot-join-modal').onclick = close;
    overlay.querySelector('#btn-cancel-head-admin').onclick = close;
    overlay.querySelector('#btn-enter-head-admin-ws').onclick = () => {
        close();
        if (isInsideWorkspace) {
            if (typeof window.navigateToRoute === 'function') {
                window.navigateToRoute('/workspace');
            } else {
                window.location.hash = '#/workspace';
            }
        } else {
            window.location.href = '/app.html';
        }
    };
    overlay.onclick = (e) => {
        if (e.target === overlay) close();
    };
};

/**
 * Worker / Co-Admin Leave & Join Confirmation Modal
 * Shows side-by-side comparison cards for current workspace vs new workspace.
 * Requires user confirmation to leave current workspace before joining target workspace.
 */
export const showWorkerLeaveAndJoinModal = (currentWs, invite, user, onSuccess = null) => {
    const existing = document.getElementById('worker-leave-and-join-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'worker-leave-and-join-modal';
    overlay.style.cssText = `
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(9, 9, 11, 0.75);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        z-index: 100050;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1.25rem;
        animation: fadeIn 0.18s ease-out;
    `;

    const currentName = currentWs?.name || 'Current Workspace';
    const currentRole = currentWs?.role || currentWs?.userRole || 'Worker';
    const currentAdmin = currentWs?.adminEmail || 'Owner';

    const newName = invite?.workspaceName || 'New Workspace';
    const newRole = invite?.role || 'Worker';
    const newAdmin = invite?.adminEmail || 'Organization Admin';

    overlay.innerHTML = `
        <div class="card" role="dialog" aria-modal="true" style="
            background: #ffffff;
            border: 1.5px solid #e4e4e7;
            border-radius: 20px;
            width: 100%;
            max-width: 580px;
            box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.35);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            animation: modalPopIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        ">
            <!-- Header -->
            <div style="padding: 1.5rem 1.75rem 1rem; display: flex; align-items: flex-start; gap: 0.85rem; border-bottom: 1px solid #f1f5f9;">
                <div style="width: 44px; height: 44px; border-radius: 12px; background: #fafafa; border: 1.5px solid #e4e4e7; color: #18181b; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                </div>
                <div style="flex: 1;">
                    <h3 style="margin: 0; font-size: 1.25rem; font-weight: 800; color: #18181b; letter-spacing: -0.02em;">Action Required</h3>
                    <p style="margin: 0.25rem 0 0 0; font-size: 0.84rem; color: #71717a;">Workspace transition verification</p>
                </div>
                <button type="button" id="close-leave-join-modal" aria-label="Close" style="background: none; border: none; font-size: 1.4rem; color: #71717a; cursor: pointer; padding: 2px 6px; line-height: 1;">&times;</button>
            </div>

            <!-- Body -->
            <div style="padding: 1.5rem 1.75rem; display: flex; flex-direction: column; gap: 1.25rem; max-height: 70vh; overflow-y: auto;">
                <div style="background: #fafafa; border: 1px solid #e4e4e7; border-radius: 12px; padding: 0.95rem 1.15rem;">
                    <p style="margin: 0; font-size: 0.88rem; color: #18181b; line-height: 1.5;">
                        Before entering a new workspace, you need to <strong>leave your current workspace</strong>. You will lose all access, permissions, and historical data associations in the current workspace.
                    </p>
                </div>

                <!-- 2 Comparison Cards (Current vs New) -->
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem;">
                    <!-- Card 1: Current Workspace Info -->
                    <div style="background: #ffffff; border: 1.5px solid #e4e4e7; border-radius: 14px; padding: 1.1rem; display: flex; flex-direction: column; gap: 0.65rem;">
                        <div style="display: flex; align-items: center; justify-content: space-between;">
                            <span style="font-size: 0.72rem; font-weight: 800; color: #71717a; text-transform: uppercase; letter-spacing: 0.05em;">Current Workspace</span>
                            <span style="font-size: 0.7rem; font-weight: 700; background: #f4f4f5; color: #18181b; padding: 0.15rem 0.5rem; border-radius: 6px; border: 1px solid #e4e4e7;">Active</span>
                        </div>
                        <div>
                            <div style="font-weight: 800; font-size: 0.98rem; color: #18181b; word-break: break-word;">${escapeHtml(currentName)}</div>
                            <div style="font-size: 0.76rem; color: #71717a; margin-top: 2px;">Admin: <strong style="color: #18181b;">${escapeHtml(currentAdmin)}</strong></div>
                        </div>
                        <div style="margin-top: auto; padding-top: 0.5rem; border-top: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center; font-size: 0.76rem;">
                            <span style="color: #71717a;">Role:</span>
                            <span style="font-weight: 700; color: #18181b;">${escapeHtml(currentRole)}</span>
                        </div>
                    </div>

                    <!-- Card 2: New Workspace Info -->
                    <div style="background: #fafafa; border: 1.5px solid #18181b; border-radius: 14px; padding: 1.1rem; display: flex; flex-direction: column; gap: 0.65rem;">
                        <div style="display: flex; align-items: center; justify-content: space-between;">
                            <span style="font-size: 0.72rem; font-weight: 800; color: #18181b; text-transform: uppercase; letter-spacing: 0.05em;">New Workspace</span>
                            <span style="font-size: 0.7rem; font-weight: 800; background: #18181b; color: #ffffff; padding: 0.15rem 0.5rem; border-radius: 6px;">Target</span>
                        </div>
                        <div>
                            <div style="font-weight: 800; font-size: 0.98rem; color: #18181b; word-break: break-word;">${escapeHtml(newName)}</div>
                            <div style="font-size: 0.76rem; color: #71717a; margin-top: 2px;">Invited by: <strong style="color: #18181b;">${escapeHtml(newAdmin)}</strong></div>
                        </div>
                        <div style="margin-top: auto; padding-top: 0.5rem; border-top: 1px solid #e4e4e7; display: flex; justify-content: space-between; align-items: center; font-size: 0.76rem;">
                            <span style="color: #71717a;">New Role:</span>
                            <span style="font-weight: 700; color: #18181b;">${escapeHtml(newRole)}</span>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Footer: Cancel and Leave Current & Join New -->
            <div style="padding: 1.15rem 1.75rem; background: #fafafa; border-top: 1px solid #f1f5f9; display: flex; justify-content: flex-end; gap: 0.65rem; flex-wrap: wrap;">
                <button type="button" id="btn-cancel-leave-join" class="btn" style="padding: 0.65rem 1.25rem; font-weight: 700; font-size: 0.85rem; border-radius: 10px; background: #ffffff; color: #18181b; border: 1.5px solid #d4d4d8; cursor: pointer;">Cancel</button>
                <button type="button" id="btn-confirm-leave-and-join" class="btn" style="padding: 0.65rem 1.35rem; font-weight: 800; font-size: 0.85rem; border-radius: 10px; background: #18181b; color: #ffffff; border: 1.5px solid #18181b; cursor: pointer; display: inline-flex; align-items: center; gap: 0.45rem;">
                    <span>Leave Current &amp; Join New</span>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    const close = () => overlay.remove();
    overlay.querySelector('#close-leave-join-modal').onclick = close;
    overlay.querySelector('#btn-cancel-leave-join').onclick = close;

    const confirmBtn = overlay.querySelector('#btn-confirm-leave-and-join');
    confirmBtn.onclick = async () => {
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = `
            <div class="spinner-border spinner-border-sm" style="width: 14px; height: 14px; border: 2px solid #FFFFFF; border-right-color: transparent; border-radius: 50%; display: inline-block; animation: spin 0.75s linear infinite;"></div>
            <span>Switching Workspaces...</span>
        `;
        try {
            // 1. Leave current workspace
            await firestoreService.leaveWorkspace(currentWs.id, user);

            // 2. Accept invite to new workspace
            await firestoreService.acceptWorkspaceInvite(invite, user);

            close();
            showAlert.success(`Left "${currentName}" and joined "${newName}" successfully!`);

            if (typeof onSuccess === 'function') {
                onSuccess();
            } else {
                window.location.href = '/app.html';
            }
        } catch (err) {
            console.error("Leave and join error:", err);
            showAlert.error("Failed to switch workspace: " + (err.message || 'Unknown error'));
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = `<span>Leave Current &amp; Join New</span>`;
        }
    };

    overlay.onclick = (e) => {
        if (e.target === overlay) close();
    };
};

/**
 * Universal Secure Join Invite Handler
 * Verifies if user is an administrator (cannot join), already in a workspace (requires leaving current),
 * or free/unconnected (auto-joins immediately without friction).
 */
export const handleSecureJoinInvite = async (invite, user, onSuccess = null) => {
    if (!invite || !user) return;

    let currentWs = null;
    try {
        currentWs = await firestoreService.checkWorkspaceExists(user.uid, user.email);
    } catch (e) {
        console.warn("Could not check existing workspace before join:", e);
    }

    // Condition 1: User is already Head Administrator of an active workspace
    const isHeadAdmin = currentWs && (
        currentWs.id === user.uid ||
        currentWs.role === 'CREATOR_ADMIN' ||
        currentWs.isCreator ||
        (currentWs.adminEmail && user.email && currentWs.adminEmail.toLowerCase() === user.email.toLowerCase())
    );

    if (isHeadAdmin) {
        showHeadAdminCannotJoinModal(currentWs, invite);
        return;
    }

    // Condition 2: User is already in a workspace as Worker or Co-Admin
    if (currentWs && currentWs.id !== invite.adminUid) {
        showWorkerLeaveAndJoinModal(currentWs, invite, user, onSuccess);
        return;
    }

    // Condition 3: User is NOT in any workspace (e.g. from Create Workspace screen)
    // Directly accept and auto enter without friction!
    try {
        await firestoreService.acceptWorkspaceInvite(invite, user);
        showAlert.success(`Joined "${invite.workspaceName || 'Workspace'}" successfully!`);
        if (typeof onSuccess === 'function') {
            onSuccess();
        } else {
            window.location.href = '/app.html';
        }
    } catch (err) {
        console.error("Direct accept invite error:", err);
        showAlert.error("Failed to join workspace: " + (err.message || 'Unknown error'));
    }
};

/**
 * Rapid Multi-Account Switcher Modal & Custom Authentication Alert Dialog
 * Supports Google OAuth and Email/Password switching, OTP password reset, and Add Account flow.
 */
export const openAuthModal = ({ mode = 'full', prefillEmail = '', returnToSwitcher = null } = {}) => {
    const existing = document.getElementById('auth-modal-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'auth-modal-overlay';
    overlay.className = 'auth-modal-overlay';
    overlay.style.cssText = `
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(9, 9, 11, 0.78);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        z-index: 9999999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1.25rem;
        animation: fadeIn 0.18s ease-out;
    `;

    const isSwitchEmail = mode === 'switch_email';

    overlay.innerHTML = `
        <div class="auth-dialog-card" role="dialog" aria-modal="true" style="
            background: #ffffff;
            border: 1px solid #e4e4e7;
            border-radius: 22px;
            width: 100%;
            max-width: 440px;
            box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(0,0,0,0.06);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            animation: modalPopIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards;
            position: relative;
        ">
            <!-- Modal Header -->
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 1.25rem 1.5rem; border-bottom: 1px solid #f1f5f9; background: #fafafa;">
                <div style="display: flex; align-items: center; gap: 0.65rem;">
                    <div style="width: 36px; height: 36px; border-radius: 10px; background: rgba(24, 24, 27, 0.08); display: flex; align-items: center; justify-content: center; color: #18181b;">
                        ${isSwitchEmail 
                            ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`
                            : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line></svg>`
                        }
                    </div>
                    <div>
                        <h3 id="auth-modal-title" style="margin: 0; font-size: 1.15rem; font-weight: 800; color: #18181b; letter-spacing: -0.02em;">
                            ${isSwitchEmail ? 'Sign In to Switch' : 'Add Account'}
                        </h3>
                        <p id="auth-modal-subtitle" style="margin: 0.1rem 0 0 0; font-size: 0.78rem; color: #71717a;">
                            ${isSwitchEmail ? `Enter password for ${prefillEmail}` : 'Select Google or enter PriceLister credentials'}
                        </p>
                    </div>
                </div>
                <button type="button" id="close-auth-modal" aria-label="Close" style="font-size: 1.35rem; cursor: pointer; background: none; border: none; color: #71717a; line-height: 1; padding: 4px 8px; border-radius: 6px; transition: background 0.15s ease;">&times;</button>
            </div>

            <!-- Tab Switcher (Only in full Add Account mode) -->
            ${!isSwitchEmail ? `
                <div style="display: flex; gap: 0.35rem; padding: 0.85rem 1.5rem 0; background: #ffffff;">
                    <button type="button" id="tab-btn-signin" class="btn" style="flex: 1; padding: 0.55rem; font-size: 0.82rem; font-weight: 700; border-radius: 10px; border: 1.5px solid #18181b; background: #18181b; color: #ffffff; cursor: pointer;">Sign In</button>
                    <button type="button" id="tab-btn-signup" class="btn" style="flex: 1; padding: 0.55rem; font-size: 0.82rem; font-weight: 700; border-radius: 10px; border: 1.5px solid #e4e4e7; background: #ffffff; color: #71717a; cursor: pointer;">Create Account</button>
                </div>
            ` : ''}

            <!-- Modal Content Views -->
            <div style="padding: 1.25rem 1.5rem; max-height: 480px; overflow-y: auto;">
                
                <!-- VIEW 1: SIGN IN / SWITCH VIEW -->
                <div id="view-auth-signin" style="display: block;">
                    ${!isSwitchEmail ? `
                        <!-- Google OAuth Button -->
                        <button type="button" id="modal-btn-google-login" style="width: 100%; display: flex; align-items: center; justify-content: center; gap: 0.65rem; padding: 0.75rem 1rem; border-radius: 12px; border: 1.5px solid #d4d4d8; background: #ffffff; color: #18181b; font-weight: 700; font-size: 0.88rem; cursor: pointer; transition: all 0.15s ease; box-shadow: 0 1px 3px rgba(0,0,0,0.04);">
                            <svg width="17" height="17" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"/><path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/></svg>
                            <span>Continue with Google</span>
                        </button>

                        <div style="display: flex; align-items: center; gap: 0.75rem; margin: 1rem 0;">
                            <div style="flex: 1; height: 1px; background: #e4e4e7;"></div>
                            <span style="font-size: 0.7rem; font-weight: 700; color: #a1a1aa; text-transform: uppercase; letter-spacing: 0.05em;">or with email</span>
                            <div style="flex: 1; height: 1px; background: #e4e4e7;"></div>
                        </div>
                    ` : ''}

                    <form id="modal-form-signin" style="display: flex; flex-direction: column; gap: 0.85rem;">
                        <div>
                            <label style="display: block; font-size: 0.78rem; font-weight: 700; color: #3f3f46; margin-bottom: 0.35rem;">Email Address</label>
                            <input type="email" id="modal-signin-email" value="${prefillEmail || ''}" ${isSwitchEmail ? 'readonly' : 'required'} style="width: 100%; box-sizing: border-box; padding: 0.7rem 0.85rem; border-radius: 10px; border: 1.5px solid #e4e4e7; font-size: 0.88rem; outline: none; background: ${isSwitchEmail ? '#f4f4f5' : '#ffffff'}; color: ${isSwitchEmail ? '#71717a' : '#18181b'};">
                        </div>

                        <div>
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.35rem;">
                                <label style="font-size: 0.78rem; font-weight: 700; color: #3f3f46;">Password</label>
                                <button type="button" id="modal-btn-to-forgot" style="background: none; border: none; padding: 0; color: #0284c7; font-size: 0.76rem; font-weight: 700; cursor: pointer;">Forgot Password?</button>
                            </div>
                            <div style="position: relative;">
                                <input type="password" id="modal-signin-password" required placeholder="Enter account password" style="width: 100%; box-sizing: border-box; padding: 0.7rem 2.5rem 0.7rem 0.85rem; border-radius: 10px; border: 1.5px solid #e4e4e7; font-size: 0.88rem; outline: none;">
                                <button type="button" id="modal-toggle-signin-pwd" style="position: absolute; right: 0.65rem; top: 50%; transform: translateY(-50%); background: none; border: none; color: #a1a1aa; cursor: pointer; padding: 2px;">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
                                </button>
                            </div>
                        </div>

                        <button type="submit" id="modal-btn-submit-signin" class="btn" style="width: 100%; margin-top: 0.35rem; padding: 0.75rem; border-radius: 12px; border: none; background: #18181b; color: #ffffff; font-weight: 700; font-size: 0.88rem; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 0.45rem;">
                            <span>${isSwitchEmail ? 'Sign In & Switch' : 'Sign In'}</span>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </button>
                    </form>

                    ${!isSwitchEmail ? `
                        <div style="text-align: center; margin-top: 0.85rem;">
                            <span style="font-size: 0.78rem; color: #71717a;">Don't have an account?</span>
                            <button type="button" id="modal-link-to-signup" style="background: none; border: none; padding: 0 0 0 4px; color: #18181b; font-size: 0.78rem; font-weight: 700; cursor: pointer; text-decoration: underline;">Create one</button>
                        </div>
                    ` : `
                        <div style="text-align: center; margin-top: 0.85rem;">
                            <button type="button" id="modal-btn-back-to-switcher" style="background: none; border: none; padding: 0; color: #71717a; font-size: 0.78rem; font-weight: 700; cursor: pointer;">&larr; Back to Accounts</button>
                        </div>
                    `}
                </div>

                <!-- VIEW 2: SIGN UP VIEW -->
                <div id="view-auth-signup" style="display: none;">
                    <form id="modal-form-signup" style="display: flex; flex-direction: column; gap: 0.8rem;">
                        <div>
                            <label style="display: block; font-size: 0.78rem; font-weight: 700; color: #3f3f46; margin-bottom: 0.35rem;">Full Name</label>
                            <input type="text" id="modal-signup-fullname" required placeholder="Alex Turner" style="width: 100%; box-sizing: border-box; padding: 0.7rem 0.85rem; border-radius: 10px; border: 1.5px solid #e4e4e7; font-size: 0.88rem; outline: none;">
                        </div>

                        <div>
                            <label style="display: block; font-size: 0.78rem; font-weight: 700; color: #3f3f46; margin-bottom: 0.35rem;">Email Address</label>
                            <input type="email" id="modal-signup-email" required placeholder="name@business.com" style="width: 100%; box-sizing: border-box; padding: 0.7rem 0.85rem; border-radius: 10px; border: 1.5px solid #e4e4e7; font-size: 0.88rem; outline: none;">
                        </div>

                        <div>
                            <label style="display: block; font-size: 0.78rem; font-weight: 700; color: #3f3f46; margin-bottom: 0.35rem;">Password</label>
                            <input type="password" id="modal-signup-password" required placeholder="At least 6 characters" style="width: 100%; box-sizing: border-box; padding: 0.7rem 0.85rem; border-radius: 10px; border: 1.5px solid #e4e4e7; font-size: 0.88rem; outline: none;">
                        </div>

                        <div>
                            <label style="display: block; font-size: 0.78rem; font-weight: 700; color: #3f3f46; margin-bottom: 0.35rem;">Confirm Password</label>
                            <input type="password" id="modal-signup-confirm" required placeholder="Re-enter password" style="width: 100%; box-sizing: border-box; padding: 0.7rem 0.85rem; border-radius: 10px; border: 1.5px solid #e4e4e7; font-size: 0.88rem; outline: none;">
                        </div>

                        <button type="submit" id="modal-btn-submit-signup" class="btn" style="width: 100%; margin-top: 0.35rem; padding: 0.75rem; border-radius: 12px; border: none; background: #18181b; color: #ffffff; font-weight: 700; font-size: 0.88rem; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 0.45rem;">
                            <span>Create Account</span>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"></polyline></svg>
                        </button>
                    </form>

                    <div style="text-align: center; margin-top: 0.85rem;">
                        <span style="font-size: 0.78rem; color: #71717a;">Already have an account?</span>
                        <button type="button" id="modal-link-to-signin" style="background: none; border: none; padding: 0 0 0 4px; color: #18181b; font-size: 0.78rem; font-weight: 700; cursor: pointer; text-decoration: underline;">Sign In</button>
                    </div>
                </div>

                <!-- VIEW 3: FORGOT PASSWORD (OTP VERIFICATION) VIEW -->
                <div id="view-auth-forgot" style="display: none;">
                    
                    <!-- Step A: Send OTP -->
                    <form id="modal-form-send-otp" style="display: block; display: flex; flex-direction: column; gap: 0.85rem;">
                        <p style="font-size: 0.82rem; color: #71717a; margin: 0 0 0.5rem 0;">Enter your account email to receive a 6-digit verification OTP code.</p>
                        <div>
                            <label style="display: block; font-size: 0.78rem; font-weight: 700; color: #3f3f46; margin-bottom: 0.35rem;">Account Email</label>
                            <input type="email" id="modal-forgot-email" value="${prefillEmail || ''}" required placeholder="user@company.com" style="width: 100%; box-sizing: border-box; padding: 0.7rem 0.85rem; border-radius: 10px; border: 1.5px solid #e4e4e7; font-size: 0.88rem; outline: none;">
                        </div>

                        <button type="submit" id="modal-btn-send-otp" class="btn" style="width: 100%; padding: 0.75rem; border-radius: 12px; border: none; background: #18181b; color: #ffffff; font-weight: 700; font-size: 0.88rem; cursor: pointer;">
                            Send 6-Digit OTP &rarr;
                        </button>
                    </form>

                    <!-- Step B: Enter & Verify OTP -->
                    <div id="modal-step-verify-otp" style="display: none;">
                        <p id="modal-otp-status-hint" style="font-size: 0.82rem; color: #71717a; margin: 0 0 0.75rem 0;">Verification code sent! Enter the 6-digit OTP code:</p>
                        
                        <div style="display: flex; justify-content: space-between; gap: 0.45rem; margin-bottom: 1.15rem;">
                            <input type="text" maxlength="1" class="modal-otp-digit" style="width: 44px; height: 50px; text-align: center; font-size: 1.25rem; font-weight: 800; border-radius: 10px; border: 1.5px solid #d4d4d8; outline: none;">
                            <input type="text" maxlength="1" class="modal-otp-digit" style="width: 44px; height: 50px; text-align: center; font-size: 1.25rem; font-weight: 800; border-radius: 10px; border: 1.5px solid #d4d4d8; outline: none;">
                            <input type="text" maxlength="1" class="modal-otp-digit" style="width: 44px; height: 50px; text-align: center; font-size: 1.25rem; font-weight: 800; border-radius: 10px; border: 1.5px solid #d4d4d8; outline: none;">
                            <input type="text" maxlength="1" class="modal-otp-digit" style="width: 44px; height: 50px; text-align: center; font-size: 1.25rem; font-weight: 800; border-radius: 10px; border: 1.5px solid #d4d4d8; outline: none;">
                            <input type="text" maxlength="1" class="modal-otp-digit" style="width: 44px; height: 50px; text-align: center; font-size: 1.25rem; font-weight: 800; border-radius: 10px; border: 1.5px solid #d4d4d8; outline: none;">
                            <input type="text" maxlength="1" class="modal-otp-digit" style="width: 44px; height: 50px; text-align: center; font-size: 1.25rem; font-weight: 800; border-radius: 10px; border: 1.5px solid #d4d4d8; outline: none;">
                        </div>

                        <button type="button" id="modal-btn-verify-otp" class="btn" style="width: 100%; padding: 0.75rem; border-radius: 12px; border: none; background: #18181b; color: #ffffff; font-weight: 700; font-size: 0.88rem; cursor: pointer;">
                            Verify Code &rarr;
                        </button>
                    </div>

                    <!-- Step C: Enter New Password -->
                    <form id="modal-form-new-password" style="display: none; display: flex; flex-direction: column; gap: 0.85rem;">
                        <p style="font-size: 0.82rem; color: #059669; font-weight: 700; margin: 0 0 0.5rem 0;">OTP verified! Set a new password for your account:</p>
                        <div>
                            <label style="display: block; font-size: 0.78rem; font-weight: 700; color: #3f3f46; margin-bottom: 0.35rem;">New Password</label>
                            <input type="password" id="modal-reset-new-pwd" required placeholder="At least 6 characters" style="width: 100%; box-sizing: border-box; padding: 0.7rem 0.85rem; border-radius: 10px; border: 1.5px solid #e4e4e7; font-size: 0.88rem; outline: none;">
                        </div>
                        <div>
                            <label style="display: block; font-size: 0.78rem; font-weight: 700; color: #3f3f46; margin-bottom: 0.35rem;">Confirm New Password</label>
                            <input type="password" id="modal-reset-confirm-pwd" required placeholder="Re-enter new password" style="width: 100%; box-sizing: border-box; padding: 0.7rem 0.85rem; border-radius: 10px; border: 1.5px solid #e4e4e7; font-size: 0.88rem; outline: none;">
                        </div>

                        <button type="submit" id="modal-btn-save-new-pwd" class="btn" style="width: 100%; padding: 0.75rem; border-radius: 12px; border: none; background: #18181b; color: #ffffff; font-weight: 700; font-size: 0.88rem; cursor: pointer;">
                            Confirm &amp; Reset Password
                        </button>
                    </form>

                    <div style="text-align: center; margin-top: 0.85rem;">
                        <button type="button" id="modal-btn-forgot-to-signin" style="background: none; border: none; padding: 0; color: #71717a; font-size: 0.78rem; font-weight: 700; cursor: pointer;">&larr; Back to Sign In</button>
                    </div>

                </div>

            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    // Close logic
    const closeBtn = overlay.querySelector('#close-auth-modal');
    const handleClose = () => {
        overlay.remove();
        if (returnToSwitcher && typeof returnToSwitcher === 'function') {
            returnToSwitcher();
        }
    };
    if (closeBtn) closeBtn.onclick = handleClose;
    overlay.onclick = (e) => {
        if (e.target === overlay) handleClose();
    };

    // Sub-view toggles
    const viewSignIn = overlay.querySelector('#view-auth-signin');
    const viewSignUp = overlay.querySelector('#view-auth-signup');
    const viewForgot = overlay.querySelector('#view-auth-forgot');
    const tabSignIn = overlay.querySelector('#tab-btn-signin');
    const tabSignUp = overlay.querySelector('#tab-btn-signup');
    const titleEl = overlay.querySelector('#auth-modal-title');
    const subtitleEl = overlay.querySelector('#auth-modal-subtitle');

    const switchView = (target) => {
        if (viewSignIn) viewSignIn.style.display = target === 'signin' ? 'block' : 'none';
        if (viewSignUp) viewSignUp.style.display = target === 'signup' ? 'block' : 'none';
        if (viewForgot) viewForgot.style.display = target === 'forgot' ? 'block' : 'none';

        if (tabSignIn && tabSignUp) {
            if (target === 'signin') {
                tabSignIn.style.background = '#18181b';
                tabSignIn.style.color = '#ffffff';
                tabSignIn.style.borderColor = '#18181b';
                tabSignUp.style.background = '#ffffff';
                tabSignUp.style.color = '#71717a';
                tabSignUp.style.borderColor = '#e4e4e7';
                if (titleEl) titleEl.textContent = 'Add Account';
                if (subtitleEl) subtitleEl.textContent = 'Select Google or enter PriceLister credentials';
            } else if (target === 'signup') {
                tabSignUp.style.background = '#18181b';
                tabSignUp.style.color = '#ffffff';
                tabSignUp.style.borderColor = '#18181b';
                tabSignIn.style.background = '#ffffff';
                tabSignIn.style.color = '#71717a';
                tabSignIn.style.borderColor = '#e4e4e7';
                if (titleEl) titleEl.textContent = 'Create Account';
                if (subtitleEl) subtitleEl.textContent = 'Register a new PriceLister business account';
            } else if (target === 'forgot') {
                if (titleEl) titleEl.textContent = 'Reset Password';
                if (subtitleEl) subtitleEl.textContent = 'Verify your account using a 6-digit OTP code';
            }
        }
    };

    if (tabSignIn) tabSignIn.onclick = () => switchView('signin');
    if (tabSignUp) tabSignUp.onclick = () => switchView('signup');
    overlay.querySelector('#modal-link-to-signup')?.addEventListener('click', () => switchView('signup'));
    overlay.querySelector('#modal-link-to-signin')?.addEventListener('click', () => switchView('signin'));
    overlay.querySelector('#modal-btn-to-forgot')?.addEventListener('click', () => switchView('forgot'));
    overlay.querySelector('#modal-btn-forgot-to-signin')?.addEventListener('click', () => switchView('signin'));
    overlay.querySelector('#modal-btn-back-to-switcher')?.addEventListener('click', handleClose);

    // Password Visibility Toggle
    const pwdInput = overlay.querySelector('#modal-signin-password');
    const pwdToggle = overlay.querySelector('#modal-toggle-signin-pwd');
    if (pwdToggle && pwdInput) {
        pwdToggle.onclick = () => {
            const isText = pwdInput.type === 'text';
            pwdInput.type = isText ? 'password' : 'text';
            pwdToggle.style.color = isText ? '#a1a1aa' : '#18181b';
        };
    }

    // Google Sign In inside Modal
    const googleBtn = overlay.querySelector('#modal-btn-google-login');
    if (googleBtn) {
        googleBtn.onclick = async () => {
            googleBtn.disabled = true;
            googleBtn.innerHTML = '<span>Connecting to Google...</span>';
            try {
                const user = await authService.loginWithGoogle(true);
                authService.saveAccountToRegistry(user, 'Google');
                try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(e) {}
                overlay.remove();
                showAlert.success('Signed in with Google successfully!');
                setTimeout(() => {
                    window.location.href = '/index.html?view=connection';
                }, 250);
            } catch (err) {
                console.error("Google modal login error:", err);
                showAlert.error(err.message || 'Google authentication failed.');
                googleBtn.disabled = false;
                googleBtn.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"/><path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/></svg><span>Continue with Google</span>';
            }
        };
    }

    // Email/Password Sign In inside Modal
    const formSignIn = overlay.querySelector('#modal-form-signin');
    if (formSignIn) {
        formSignIn.onsubmit = async (e) => {
            e.preventDefault();
            const email = overlay.querySelector('#modal-signin-email').value;
            const password = overlay.querySelector('#modal-signin-password').value;
            const btn = overlay.querySelector('#modal-btn-submit-signin');

            try {
                btn.disabled = true;
                btn.textContent = 'Authenticating...';
                const appUser = await authService.loginWithEmail(email, password);
                authService.saveAccountToRegistry(appUser, 'Email & Password');
                try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(e) {}
                overlay.remove();
                showAlert.success('Signed in successfully!');
                setTimeout(() => {
                    window.location.href = '/index.html?view=connection';
                }, 250);
            } catch (err) {
                console.error("Email login modal error:", err);
                showAlert.error(err.message || 'Incorrect email or password.');
                btn.disabled = false;
                btn.innerHTML = `<span>${isSwitchEmail ? 'Sign In & Switch' : 'Sign In'}</span> &rarr;`;
            }
        };
    }

    // Sign Up inside Modal
    const formSignUp = overlay.querySelector('#modal-form-signup');
    if (formSignUp) {
        formSignUp.onsubmit = async (e) => {
            e.preventDefault();
            const fullName = overlay.querySelector('#modal-signup-fullname').value;
            const email = overlay.querySelector('#modal-signup-email').value;
            const password = overlay.querySelector('#modal-signup-password').value;
            const confirm = overlay.querySelector('#modal-signup-confirm').value;
            const btn = overlay.querySelector('#modal-btn-submit-signup');

            if (password !== confirm) {
                showAlert.error('Passwords do not match. Please verify.');
                return;
            }
            if (password.length < 6) {
                showAlert.error('Password must be at least 6 characters.');
                return;
            }

            try {
                btn.disabled = true;
                btn.textContent = 'Creating account...';
                const appUser = await authService.signupWithEmail(fullName, email, password);
                authService.saveAccountToRegistry(appUser, 'Email & Password');
                try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(e) {}
                overlay.remove();
                showAlert.success('Account created successfully!');
                setTimeout(() => {
                    window.location.href = '/index.html?view=connection';
                }, 250);
            } catch (err) {
                console.error("Signup modal error:", err);
                showAlert.error(err.message || 'Failed to create account.');
                btn.disabled = false;
                btn.innerHTML = '<span>Create Account</span> &rarr;';
            }
        };
    }

    // Forgot Password Flow
    let pendingResetEmail = prefillEmail || '';
    let verifiedOtpCode = '';

    const formSendOtp = overlay.querySelector('#modal-form-send-otp');
    const stepVerifyOtp = overlay.querySelector('#modal-step-verify-otp');
    const formNewPwd = overlay.querySelector('#modal-form-new-password');
    const btnSendOtp = overlay.querySelector('#modal-btn-send-otp');
    const btnVerifyOtp = overlay.querySelector('#modal-btn-verify-otp');
    const otpBoxes = Array.from(overlay.querySelectorAll('.modal-otp-digit'));

    if (formSendOtp) {
        formSendOtp.onsubmit = async (e) => {
            e.preventDefault();
            const email = overlay.querySelector('#modal-forgot-email').value;
            try {
                btnSendOtp.disabled = true;
                btnSendOtp.textContent = 'Sending OTP...';
                const res = await authService.sendPasswordResetOTP(email);
                pendingResetEmail = res.email || email;
                showAlert.success('Verification code dispatched to your email!');
                formSendOtp.style.display = 'none';
                stepVerifyOtp.style.display = 'block';
                if (otpBoxes[0]) otpBoxes[0].focus();
            } catch (err) {
                showAlert.error(err.message || 'Failed to dispatch verification code.');
                btnSendOtp.disabled = false;
                btnSendOtp.textContent = 'Send 6-Digit OTP \u2192';
            }
        };
    }

    otpBoxes.forEach((box, idx) => {
        box.addEventListener('input', (e) => {
            const val = e.target.value.replace(/[^0-9]/g, '');
            e.target.value = val ? val[0] : '';
            if (e.target.value && idx < 5) otpBoxes[idx + 1].focus();
        });
        box.addEventListener('keydown', (e) => {
            if (e.key === 'Backspace' && !box.value && idx > 0) {
                otpBoxes[idx - 1].focus();
                otpBoxes[idx - 1].value = '';
            }
        });
        box.addEventListener('paste', (e) => {
            e.preventDefault();
            const data = (e.clipboardData || window.clipboardData).getData('text').replace(/[^0-9]/g, '');
            if (data) {
                data.slice(0, 6).split('').forEach((d, i) => {
                    if (otpBoxes[i]) otpBoxes[i].value = d;
                });
                const next = Math.min(data.length, 5);
                otpBoxes[next].focus();
            }
        });
    });

    if (btnVerifyOtp) {
        btnVerifyOtp.onclick = async () => {
            const code = otpBoxes.map(b => b.value.trim()).join('');
            if (!code || code.length !== 6) {
                showAlert.error('Please enter the full 6-digit OTP code.');
                return;
            }
            try {
                btnVerifyOtp.disabled = true;
                btnVerifyOtp.textContent = 'Verifying...';
                await authService.verifyOTPCode(pendingResetEmail, code);
                verifiedOtpCode = code;
                showAlert.success('OTP code verified! Enter new password.');
                stepVerifyOtp.style.display = 'none';
                formNewPwd.style.display = 'block';
            } catch (err) {
                showAlert.error(err.message || 'Invalid or expired OTP code.');
                btnVerifyOtp.disabled = false;
                btnVerifyOtp.textContent = 'Verify Code \u2192';
            }
        };
    }

    if (formNewPwd) {
        formNewPwd.onsubmit = async (e) => {
            e.preventDefault();
            const newPwd = overlay.querySelector('#modal-reset-new-pwd').value;
            const confirmPwd = overlay.querySelector('#modal-reset-confirm-pwd').value;
            const btn = overlay.querySelector('#modal-btn-save-new-pwd');

            if (newPwd !== confirmPwd) {
                showAlert.error('Passwords do not match.');
                return;
            }
            if (newPwd.length < 6) {
                showAlert.error('Password must be at least 6 characters.');
                return;
            }

            try {
                btn.disabled = true;
                btn.textContent = 'Saving password...';
                await authService.verifyOTPAndResetPassword(pendingResetEmail, verifiedOtpCode, newPwd);
                showAlert.success('Password updated! Signing in...');
                const appUser = await authService.loginWithEmail(pendingResetEmail, newPwd);
                authService.saveAccountToRegistry(appUser, 'Email & Password');
                overlay.remove();
                try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(e) {}
                setTimeout(() => {
                    window.location.href = '/index.html?view=connection';
                }, 250);
            } catch (err) {
                showAlert.error(err.message || 'Failed to update password.');
                btn.disabled = false;
                btn.textContent = 'Confirm & Reset Password';
            }
        };
    }
};

/**
 * Rapid Multi-Account Switcher Modal
 * Enables instantaneous switching between saved accounts and adding new Google or Email accounts.
 */
export const openAccountSwitcherModal = (currentUser) => {
    const existing = document.getElementById('account-switcher-overlay');
    if (existing) existing.remove();

    const resolvedUser = currentUser || authService.getCurrentUser() || {};
    const savedAccounts = authService.getSavedAccounts();
    const currentEmail = (resolvedUser?.email || '').toLowerCase();

    const overlay = document.createElement('div');
    overlay.id = 'account-switcher-overlay';
    overlay.className = 'account-switcher-overlay';
    overlay.style.cssText = `
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        background: rgba(9, 9, 11, 0.75);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        z-index: 999999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1.25rem;
        animation: fadeIn 0.18s ease-out;
    `;

    overlay.innerHTML = `
        <div class="account-switcher-modal" role="dialog" aria-modal="true" aria-labelledby="acc-switch-title" style="
            background: #ffffff;
            border: 1px solid #e4e4e7;
            border-radius: 22px;
            width: 100%;
            max-width: 460px;
            box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.35), 0 0 0 1px rgba(0,0,0,0.06);
            overflow: hidden;
            display: flex;
            flex-direction: column;
            animation: modalPopIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        ">
            <!-- Modal Header -->
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 1.25rem 1.5rem; border-bottom: 1px solid #f1f5f9; background: #fafafa;">
                <div style="display: flex; align-items: center; gap: 0.65rem;">
                    <div style="width: 36px; height: 36px; border-radius: 10px; background: rgba(24, 24, 27, 0.08); display: flex; align-items: center; justify-content: center; color: #18181b;">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>
                    </div>
                    <div>
                        <h3 id="acc-switch-title" style="margin: 0; font-size: 1.15rem; font-weight: 800; color: #18181b; letter-spacing: -0.02em;">Switch Account</h3>
                        <p style="margin: 0.1rem 0 0 0; font-size: 0.78rem; color: #71717a;">Select or add an account to continue</p>
                    </div>
                </div>
                <button type="button" class="icon-btn" id="close-account-switcher" aria-label="Close" style="font-size: 1.35rem; cursor: pointer; background: none; border: none; color: #71717a; line-height: 1; padding: 4px 8px; border-radius: 6px; transition: background 0.15s ease;">&times;</button>
            </div>

            <!-- Modal Body: Saved Accounts List -->
            <div style="padding: 1.25rem 1.5rem; max-height: 380px; overflow-y: auto;">
                <div style="font-size: 0.72rem; font-weight: 800; color: #a1a1aa; text-transform: uppercase; margin-bottom: 0.75rem; letter-spacing: 0.06em;">
                    Accounts on this Device
                </div>
                <div id="account-switcher-list" style="display: flex; flex-direction: column; gap: 0.65rem;">
                    ${savedAccounts.length > 0 ? savedAccounts.map(acc => {
                        const accEmail = (acc.email || '').toLowerCase();
                        const isActive = accEmail && accEmail === currentEmail;
                        const initial = (acc.displayName || acc.email || 'U').charAt(0).toUpperCase();
                        const isGoogle = acc.authType === 'Google';
                        return `
                            <div class="account-card-item ${isActive ? 'active' : ''}" data-email="${acc.email}" data-type="${acc.authType || 'Email & Password'}" style="
                                display: flex;
                                align-items: center;
                                justify-content: space-between;
                                padding: 0.85rem 1rem;
                                border-radius: 14px;
                                border: 1.5px solid ${isActive ? '#10b981' : '#e4e4e7'};
                                background: ${isActive ? 'rgba(16, 185, 129, 0.05)' : '#ffffff'};
                                transition: all 0.18s ease;
                            ">
                                <div style="display: flex; align-items: center; gap: 0.85rem; overflow: hidden; flex: 1;">
                                    ${acc.photoURL 
                                        ? `<img src="${acc.photoURL}" style="width: 38px; height: 38px; min-width: 38px; border-radius: 50%; object-fit: cover; border: 1.5px solid #e4e4e7;" alt="${acc.displayName}">` 
                                        : `<div style="width: 38px; height: 38px; min-width: 38px; border-radius: 50%; background: linear-gradient(135deg, #27272a 0%, #18181b 100%); color: #ffffff; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 0.95rem;">${initial}</div>`
                                    }
                                    <div style="overflow: hidden; flex: 1;">
                                        <div style="display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap;">
                                            <span style="font-weight: 700; font-size: 0.9rem; color: #18181b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${acc.displayName || acc.email}</span>
                                            ${isGoogle 
                                                ? `<span style="font-size: 0.66rem; font-weight: 700; color: #1d4ed8; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 999px; padding: 1.5px 6px; display: inline-flex; align-items: center; gap: 3px;">
                                                    <svg width="9" height="9" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"/><path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/></svg>
                                                    Google
                                                   </span>`
                                                : `<span style="font-size: 0.66rem; font-weight: 700; color: #374151; background: #f3f4f6; border: 1px solid #e5e7eb; border-radius: 999px; padding: 1.5px 6px; display: inline-flex; align-items: center; gap: 3px;">
                                                    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                                    Email &amp; Password
                                                   </span>`
                                            }
                                        </div>
                                        <div style="font-size: 0.78rem; color: #71717a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px;">${acc.email}</div>
                                    </div>
                                </div>
                                <div style="display: flex; align-items: center; gap: 0.45rem;">
                                    ${isActive 
                                        ? `<span style="font-size: 0.72rem; font-weight: 800; color: #059669; background: rgba(16, 185, 129, 0.15); padding: 0.25rem 0.6rem; border-radius: 999px; display: inline-flex; align-items: center; gap: 3px;">
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg> Active
                                           </span>` 
                                        : `<button type="button" class="btn btn-xs switch-to-acc-btn" data-email="${acc.email}" data-type="${acc.authType || 'Email & Password'}" style="padding: 0.35rem 0.75rem; font-weight: 700; font-size: 0.78rem; border-radius: 8px; background: #ffffff; color: #18181b; border: 1.5px solid #18181b; cursor: pointer; transition: all 0.15s ease;">Switch</button>
                                           <button type="button" class="btn-remove-acc" data-email="${acc.email}" title="Remove from this device" style="background: none; border: none; color: #a1a1aa; cursor: pointer; padding: 4px; font-size: 1rem; line-height: 1; transition: color 0.15s ease;">&times;</button>`
                                    }
                                </div>
                            </div>
                        `;
                    }).join('') : `
                        <div style="display: flex; align-items: center; justify-content: space-between; padding: 0.85rem 1rem; border-radius: 14px; border: 1.5px solid #10b981; background: rgba(16, 185, 129, 0.05);">
                            <div style="display: flex; align-items: center; gap: 0.85rem; overflow: hidden;">
                                <div style="width: 38px; height: 38px; min-width: 38px; border-radius: 50%; background: #18181b; color: #ffffff; display: flex; align-items: center; justify-content: center; font-weight: 700;">${(currentEmail || 'U').charAt(0).toUpperCase()}</div>
                                <div>
                                    <div style="font-weight: 700; font-size: 0.9rem; color: #18181b;">${resolvedUser?.displayName || currentEmail || 'Current Session'}</div>
                                    <div style="font-size: 0.78rem; color: #71717a;">${currentEmail || 'Active'}</div>
                                </div>
                            </div>
                            <span style="font-size: 0.72rem; font-weight: 800; color: #059669; background: rgba(16, 185, 129, 0.15); padding: 0.25rem 0.6rem; border-radius: 999px;">Active</span>
                        </div>
                    `}
                </div>
            </div>

            <!-- Modal Footer: Actions -->
            <div style="padding: 1.25rem 1.5rem; border-top: 1px solid #f1f5f9; background: #fafafa; display: flex; flex-direction: column; gap: 0.75rem;">
                <!-- Outlined Add Account Button (Replaces solid black) -->
                <button type="button" id="btn-add-new-account" class="btn btn-block" style="display: flex; align-items: center; justify-content: center; gap: 0.5rem; padding: 0.75rem 1rem; font-weight: 700; font-size: 0.88rem; background: #ffffff; color: #18181b; border: 1.5px solid #18181b; border-radius: 12px; cursor: pointer; transition: all 0.15s ease; box-shadow: 0 1px 2px rgba(0,0,0,0.04);">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                    <span>Add / Switch Account</span>
                </button>
                <div style="display: flex; gap: 0.5rem; justify-content: space-between;">
                    <button type="button" id="btn-signout-current" class="btn btn-xs" style="flex: 1; padding: 0.45rem; font-size: 0.76rem; font-weight: 700; color: #ef4444; background: #ffffff; border: 1px solid #fecdd3; border-radius: 8px; cursor: pointer;">Sign Out Current</button>
                    <button type="button" id="btn-signout-all" class="btn btn-xs" style="flex: 1; padding: 0.45rem; font-size: 0.76rem; font-weight: 600; color: #71717a; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 8px; cursor: pointer;">Clear &amp; Sign Out All</button>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    // Hover effect for outlined button
    const addBtn = overlay.querySelector('#btn-add-new-account');
    if (addBtn) {
        addBtn.onmouseenter = () => { addBtn.style.background = '#f4f4f5'; };
        addBtn.onmouseleave = () => { addBtn.style.background = '#ffffff'; };
        addBtn.onclick = () => {
            overlay.remove();
            openAuthModal({ mode: 'full', returnToSwitcher: () => openAccountSwitcherModal(currentUser) });
        };
    }

    // Close Actions
    const closeBtn = overlay.querySelector('#close-account-switcher');
    if (closeBtn) closeBtn.onclick = () => overlay.remove();
    overlay.onclick = (e) => {
        if (e.target === overlay) overlay.remove();
    };

    // Switch account item clicks
    overlay.querySelectorAll('.switch-to-acc-btn').forEach(btn => {
        btn.onmouseenter = () => { btn.style.background = '#18181b'; btn.style.color = '#ffffff'; };
        btn.onmouseleave = () => { btn.style.background = '#ffffff'; btn.style.color = '#18181b'; };
        btn.onclick = async (e) => {
            e.stopPropagation();
            const targetEmail = btn.getAttribute('data-email') || '';
            const accType = btn.getAttribute('data-type') || 'Email & Password';

            if (accType === 'Google') {
                // Google Account: Trigger Google OAuth
                const confirmed = await showAlert.confirm(
                    `Switch active session to Google account ${targetEmail}?`,
                    'Switch Google Account',
                    { confirmText: 'Switch with Google', cancelText: 'Cancel', isDestructive: false }
                );
                if (!confirmed) return;

                btn.disabled = true;
                btn.textContent = 'Switching...';
                try {
                    const u = await authService.loginWithGoogle(true);
                    authService.saveAccountToRegistry(u, 'Google');
                    overlay.remove();
                    try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(e) {}
                    showAlert.success('Switched to Google account successfully!');
                    setTimeout(() => {
                        window.location.href = '/index.html?view=connection';
                    }, 250);
                } catch (err) {
                    console.error("Google switch error:", err);
                    showAlert.error('Google switch failed. Please try again.');
                    btn.disabled = false;
                    btn.textContent = 'Switch';
                }
            } else {
                // Email & Password Account: Open dedicated password prompt dialog with prefilled email
                overlay.remove();
                openAuthModal({
                    mode: 'switch_email',
                    prefillEmail: targetEmail,
                    returnToSwitcher: () => openAccountSwitcherModal(currentUser)
                });
            }
        };
    });

    // Remove single account from device registry
    overlay.querySelectorAll('.btn-remove-acc').forEach(btn => {
        btn.onclick = async (e) => {
            e.stopPropagation();
            const targetEmail = btn.getAttribute('data-email') || '';
            const confirmed = await showAlert.confirm(
                `Remove "${targetEmail}" from this device's saved accounts?`,
                'Remove Saved Account',
                { confirmText: 'Remove', cancelText: 'Keep', isDestructive: true }
            );
            if (confirmed) {
                authService.removeSavedAccount(targetEmail);
                overlay.remove();
                openAccountSwitcherModal(currentUser);
                showAlert.info(`Account "${targetEmail}" removed from this device.`);
            }
        };
    });

    // Sign out current with custom alert dialog
    const signoutCurrentBtn = overlay.querySelector('#btn-signout-current');
    if (signoutCurrentBtn) {
        signoutCurrentBtn.onclick = async () => {
            const confirmed = await showAlert.confirm(
                `Are you sure you want to sign out of ${currentEmail || 'this account'}?`,
                'Sign Out Confirmation',
                { confirmText: 'Sign Out', cancelText: 'Stay', isDestructive: true }
            );
            if (confirmed) {
                overlay.remove();
                await authService.logout();
                window.location.href = '/index.html';
            }
        };
    }

    // Sign out all with custom alert dialog
    const signoutAllBtn = overlay.querySelector('#btn-signout-all');
    if (signoutAllBtn) {
        signoutAllBtn.onclick = async () => {
            const confirmed = await showAlert.confirm(
                'Are you sure you want to clear and sign out all saved accounts on this device?',
                'Clear All Saved Accounts',
                { confirmText: 'Clear & Sign Out All', cancelText: 'Cancel', isDestructive: true }
            );
            if (confirmed) {
                overlay.remove();
                localStorage.removeItem('pricelister_saved_accounts');
                await authService.logout();
                window.location.href = '/index.html';
            }
        };
    }
};

/**
 * Update Landing Page Floating Header Auth State
 * Handles (Login) (Enter Workspace ->) vs Connected User Avatar vs Unconnected Google Avatar + (Create Workspace ->)
 */
export const updateLandingHeaderAuthState = async (user, cachedWorkspace = null) => {
    const loggedOutGroup = document.getElementById('header-auth-logged-out');
    const connectedGroup = document.getElementById('header-auth-connected');
    const notConnectedGroup = document.getElementById('header-auth-not-connected');

    if (!user) {
        if (loggedOutGroup) loggedOutGroup.style.display = 'flex';
        if (connectedGroup) connectedGroup.style.display = 'none';
        if (notConnectedGroup) notConnectedGroup.style.display = 'none';
        return;
    }

    // User is signed in -> Drop/hide logged-out buttons
    if (loggedOutGroup) loggedOutGroup.style.display = 'none';

    let workspace = cachedWorkspace;
    if (workspace === null || workspace === undefined) {
        try {
            workspace = await firestoreService.checkWorkspaceExists(user.uid, user.email);
        } catch (e) {
            console.warn("Could not check workspace:", e);
            workspace = null;
        }
    }

    if (workspace) {
        // 1. User IS connected to a workspace -> Show rounded photo + Enter Workspace
        if (notConnectedGroup) notConnectedGroup.style.display = 'none';
        if (connectedGroup) connectedGroup.style.display = 'flex';

        const photoEl = document.getElementById('header-avatar-img-connected');
        const initEl = document.getElementById('header-avatar-init-connected');
        if (user.photoURL && photoEl) {
            photoEl.src = user.photoURL;
            photoEl.style.display = 'block';
            if (initEl) initEl.style.display = 'none';
        } else if (initEl) {
            initEl.textContent = ((user.displayName || user.email || 'U').charAt(0)).toUpperCase();
            initEl.style.display = 'flex';
            if (photoEl) photoEl.style.display = 'none';
        }

        const titleEl = document.getElementById('header-connected-ws-title');
        if (titleEl) {
            const wsName = workspace.name || 'Workspace';
            titleEl.innerHTML = `<span>${wsName}</span> &rarr;`;
        }

        const enterLink = document.getElementById('header-btn-enter-connected');
        if (enterLink) {
            enterLink.href = 'app.html';
            enterLink.onclick = () => {
                try { sessionStorage.removeItem('pl_app_entered'); } catch(e) {}
            };
        }
    } else {
        // 2. User is NOT connected to any workspace yet -> Show Google account icon + (Create Workspace ->)
        if (connectedGroup) connectedGroup.style.display = 'none';
        if (notConnectedGroup) notConnectedGroup.style.display = 'flex';

        const photoEl = document.getElementById('header-avatar-img-unconnected');
        const initEl = document.getElementById('header-avatar-init-unconnected');
        if (user.photoURL && photoEl) {
            photoEl.src = user.photoURL;
            photoEl.style.display = 'block';
            if (initEl) initEl.style.display = 'none';
        } else if (initEl) {
            initEl.textContent = ((user.displayName || user.email || 'G').charAt(0)).toUpperCase();
            initEl.style.display = 'flex';
            if (photoEl) photoEl.style.display = 'none';
        }
    }
};

/**
 * Initialize Landing Page Header Interactive Triggers
 */
export const initLandingHeaderActions = () => {
    // 1. (Login) button: navigates to dedicated login page
    const loginBtn = document.getElementById('header-btn-login');
    if (loginBtn) {
        loginBtn.onclick = (e) => {
            window.location.href = '/login.html';
        };
    }

    // 2. (Enter Workspace ->) button
    const enterWsBtn = document.getElementById('header-btn-enter-ws');
    if (enterWsBtn) {
        enterWsBtn.onclick = async (e) => {
            e.preventDefault();
            const currentUser = authService.getCurrentUser();
            if (currentUser) {
                const ws = await firestoreService.checkWorkspaceExists(currentUser.uid, currentUser.email);
                if (ws) {
                    window.location.href = '/app.html';
                } else {
                    if (typeof window.showLandingView === 'function') {
                        window.showLandingView('connection', true);
                    } else {
                        window.location.href = '/index.html?view=connection';
                    }
                }
            } else {
                window.location.href = '/login.html';
            }
        };
    }

    // 3. (Create Workspace ->) button: opens workspace setup alone panel
    const createWsBtn = document.getElementById('header-btn-create-ws');
    if (createWsBtn) {
        createWsBtn.onclick = (e) => {
            e.preventDefault();
            const currentUser = authService.getCurrentUser();
            if (!currentUser) {
                window.location.href = '/login.html';
                return;
            }
            if (typeof window.showLandingView === 'function') {
                window.showLandingView('connection', true);
            } else {
                window.location.href = '/index.html?view=connection';
            }
        };
    }

    // 4. Sign out buttons in header
    const handleLogout = async (e) => {
        if (e) e.preventDefault();
        const confirmed = await showAlert.confirm(
            'Are you sure you want to log out of your account?',
            'Logout Confirmation',
            { confirmText: 'Logout', cancelText: 'Cancel', isDestructive: true }
        );
        if (confirmed) {
            await authService.logout();
        }
    };

    const logoutConnected = document.getElementById('header-btn-logout-connected');
    if (logoutConnected) logoutConnected.onclick = handleLogout;

    const logoutUnconnected = document.getElementById('header-btn-logout-unconnected');
    if (logoutUnconnected) logoutUnconnected.onclick = handleLogout;
};

export const initAuthHandler = (pageType) => {
    const loader = document.getElementById('app-loader');
    const shell = document.getElementById('app-shell');
    const authContainer = document.getElementById('auth-container');
    const setupContainer = document.getElementById('workspace-setup-container');

    // TEST MODE INDICATOR
    if (CONFIG.APP_MODE === 'test') {
        const testBadge = document.createElement('div');
        testBadge.className = 'test-mode-badge';
        testBadge.textContent = 'TEST MODE';
        document.body.appendChild(testBadge);
    }

    if (pageType === 'index') {
        initLandingHeaderActions();
    }

    authService.onAuthStateChanged(async (user) => {
        if (pageType === 'index') {
            const launcherContainer = document.getElementById('workspace-launcher-container');
            const setupContainer = document.getElementById('workspace-setup-container');
            const loadingIndicator = document.getElementById('connection-loading-indicator');

            // ANTI-PREMATURE CONNECTION: Keep both containers hidden and show clean loading indicator until Firestore verification is 100% complete
            if (loadingIndicator) loadingIndicator.style.display = 'flex';
            if (launcherContainer) launcherContainer.style.display = 'none';
            if (setupContainer) setupContainer.style.display = 'none';

            const urlParams = new URLSearchParams(window.location.search);
            const isConnectionRoute = urlParams.get('view') === 'connection' || 
                                     window.location.pathname.endsWith('/connection') || 
                                     window.location.hash === '#connection' ||
                                     (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelister_last_landing_view') === 'connection');

            if (user) {
                // If logged in on public page, check if workspace exists with Firestore
                try {
                    const workspace = await firestoreService.checkWorkspaceExists(user.uid, user.email);
                    await updateLandingHeaderAuthState(user, workspace);

                    if (workspace) {
                        // User verified to have a workspace: populate launcher DOM elements
                        if (launcherContainer) {
                            const nameEl = document.getElementById('launcher-workspace-name');
                            if (nameEl) nameEl.textContent = workspace.name || 'Your Workspace';

                            // Top Round Logo: Logged-in Account Logo
                            const topPhoto = document.getElementById('launcher-top-account-photo');
                            const topInitial = document.getElementById('launcher-top-account-initial');
                            if (user.photoURL && topPhoto) {
                                topPhoto.src = user.photoURL;
                                topPhoto.style.display = 'block';
                                if (topInitial) topInitial.style.display = 'none';
                            } else if (topInitial) {
                                topInitial.textContent = ((user.displayName || user.email || 'U').charAt(0)).toUpperCase();
                                topInitial.style.display = 'flex';
                                if (topPhoto) topPhoto.style.display = 'none';
                            }

                            // Banner: Edge-to-edge Backdrop Banner or Default Architectural Illustration
                            const defaultBannerSvg = document.getElementById('launcher-default-banner-svg');
                            const customBannerImg = document.getElementById('launcher-custom-banner-img');
                            const bannerOverlay = document.getElementById('launcher-banner-overlay');
                            if (workspace.bannerUrl && customBannerImg) {
                                customBannerImg.src = workspace.bannerUrl;
                                customBannerImg.style.display = 'block';
                                if (defaultBannerSvg) defaultBannerSvg.style.display = 'none';
                                if (bannerOverlay) {
                                    // Minimal subtle vignette for rich banner visibility without washing it out
                                    bannerOverlay.style.background = 'linear-gradient(90deg, rgba(9,9,11,0.72) 0%, rgba(9,9,11,0.48) 42%, rgba(9,9,11,0.06) 78%, rgba(9,9,11,0.02) 100%)';
                                }
                            } else {
                                if (defaultBannerSvg) defaultBannerSvg.style.display = 'block';
                                if (customBannerImg) customBannerImg.style.display = 'none';
                                if (bannerOverlay) {
                                    bannerOverlay.style.background = 'linear-gradient(90deg, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0.5) 45%, rgba(255,255,255,0.1) 100%)';
                                }
                            }

                            // Tagline / Subtitle
                            const taglineEl = document.getElementById('launcher-workspace-tagline');
                            if (taglineEl) {
                                taglineEl.textContent = workspace.tagline || workspace.description || 'Professional product management workspace';
                            }

                            // Workspace Logo & Fallback (Cropped Max Square-Round Cover)
                            const logoImg = document.getElementById('launcher-workspace-logo');
                            const logoFallback = document.getElementById('launcher-workspace-logo-fallback');
                            if (workspace.logoUrl && logoImg) {
                                logoImg.src = workspace.logoUrl;
                                logoImg.style.display = 'block';
                                logoImg.style.objectFit = 'cover';
                                if (logoFallback) logoFallback.style.display = 'none';
                            } else if (logoFallback) {
                                logoFallback.textContent = ((workspace.name || 'W').charAt(0)).toUpperCase();
                                logoFallback.style.display = 'flex';
                                if (logoImg) logoImg.style.display = 'none';
                            }
                            
                            const emailEl = document.getElementById('launcher-account-email');
                            if (emailEl) emailEl.textContent = user.email;

                            const photoEl = document.getElementById('launcher-photo');
                            const avatarEl = document.getElementById('launcher-avatar');
                            if (user.photoURL && photoEl) {
                                photoEl.src = user.photoURL;
                                photoEl.style.display = 'block';
                                if (avatarEl) avatarEl.style.display = 'none';
                            } else if (avatarEl) {
                                avatarEl.textContent = (user.email || 'U').charAt(0).toUpperCase();
                                avatarEl.style.display = 'flex';
                                if (photoEl) photoEl.style.display = 'none';
                            }
                            
                            const idEl = document.getElementById('launcher-workspace-id');
                            const wsIdStr = workspace.workspaceId || workspace.id;
                            if (idEl) idEl.textContent = wsIdStr;
                            
                            const roleEl = document.getElementById('launcher-user-role');
                            formatRoleBadge(workspace.role, roleEl);
                            
                            const dateEl = document.getElementById('launcher-joined-date');
                            if (dateEl) {
                                if (workspace.createdAt) {
                                    const d = typeof workspace.createdAt === 'number' 
                                        ? new Date(workspace.createdAt) 
                                        : (workspace.createdAt.toDate ? workspace.createdAt.toDate() : new Date());
                                    dateEl.textContent = d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
                                } else {
                                    dateEl.textContent = 'Recently';
                                }
                            }

                            // Workspace Size (Members Count)
                            const sizeEl = document.getElementById('launcher-workspace-size');
                            if (sizeEl) {
                                const memberCount = (workspace.members && Array.isArray(workspace.members)) 
                                    ? workspace.members.length 
                                    : (workspace.workersCount || workspace.memberCount || 1);
                                sizeEl.textContent = `${memberCount} Member${memberCount === 1 ? '' : 's'}`;
                            }

                            // Copy Workspace ID
                            const copyBtn = document.getElementById('launcher-copy-id-btn');
                            if (copyBtn) {
                                copyBtn.onclick = () => {
                                    navigator.clipboard.writeText(wsIdStr).then(() => {
                                        showAlert.success(`Workspace ID "${wsIdStr}" copied to clipboard!`);
                                    }).catch(() => {
                                        showAlert.info(`Workspace ID: ${wsIdStr}`);
                                    });
                                };
                            }

                            // Header Titles & Blocked State Notice
                            const launcherCard = launcherContainer.querySelector('.workspace-found-card');
                            const titleEl = launcherCard ? launcherCard.querySelector('h1') : null;
                            const descEl = launcherCard ? launcherCard.querySelector('p') : null;
                            const enterBtn = document.getElementById('launcher-enter-btn');

                            // Admin Email Text
                            const aText = document.getElementById('launcher-admin-email-text');
                            if (aText) aText.textContent = workspace.adminEmail || user.email || 'Administrator';

                            // Dynamic Duration Row for Temporary Revocation
                            let durationRow = document.getElementById('launcher-duration-row');
                            if (workspace.isAccessBlocked) {
                                if (titleEl) {
                                    titleEl.innerHTML = `<span style="color:#e11d48; display:inline-flex; align-items:center; gap:8px;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg> Temporary Access Blocked</span>`;
                                }
                                if (descEl) {
                                    descEl.innerHTML = `Access to this workspace is currently suspended by workspace administration.`;
                                    descEl.style.color = '#e11d48';
                                    descEl.style.fontWeight = '700';
                                }

                                if (!durationRow) {
                                    const metaGrid = launcherContainer.querySelector('.launcher-meta-grid');
                                    if (metaGrid) {
                                        durationRow = document.createElement('div');
                                        durationRow.id = 'launcher-duration-row';
                                        durationRow.style.cssText = 'display:flex; flex-direction:column; gap:0.25rem; background:#fee2e2; padding:0.75rem 0.9rem; border-radius:12px; border:1.5px solid #fecdd3; margin-bottom:1.25rem;';
                                        durationRow.innerHTML = `
                                            <span style="color:#991b1b; font-weight:700; font-size:0.75rem; text-transform:uppercase; letter-spacing:0.04em;">Access Block Duration:</span>
                                            <span id="launcher-block-duration-text" style="color:#7f1d1d; font-weight:800; font-size:0.82rem; font-family:monospace;">
                                                ${workspace.revokeStartFormatted || 'Immediate'} — ${workspace.revokeEndFormatted || 'Indefinite'}
                                            </span>
                                        `;
                                        metaGrid.parentNode.insertBefore(durationRow, metaGrid.nextSibling);
                                    }
                                } else {
                                    const dText = document.getElementById('launcher-block-duration-text');
                                    if (dText) dText.textContent = `${workspace.revokeStartFormatted || 'Immediate'} — ${workspace.revokeEndFormatted || 'Indefinite'}`;
                                    durationRow.style.display = 'flex';
                                }

                                // Hard Lock Enter Workspace Button
                                if (enterBtn) {
                                    enterBtn.disabled = true;
                                    enterBtn.style.background = '#94a3b8';
                                    enterBtn.style.cursor = 'not-allowed';
                                    enterBtn.style.boxShadow = 'none';
                                    enterBtn.innerHTML = `
                                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                                        <span>Temporary Access Blocked</span>
                                    `;
                                    enterBtn.onclick = (e) => {
                                        e.preventDefault();
                                        showAlert.error(`Access Blocked: Your access is suspended until ${workspace.revokeEndFormatted || 'the duration expires'}. Please contact ${workspace.adminEmail || 'the workspace admin'}.`);
                                    };
                                }
                            } else {
                                if (titleEl) titleEl.textContent = 'Workspace Found';
                                if (descEl) {
                                    descEl.textContent = 'Ready to manage your business.';
                                    descEl.style.color = '#71717a';
                                    descEl.style.fontWeight = '500';
                                }
                                if (durationRow) durationRow.style.display = 'none';

                                if (enterBtn) {
                                    enterBtn.disabled = false;
                                    enterBtn.style.background = '#ffffff';
                                    enterBtn.style.color = '#18181b';
                                    enterBtn.style.border = '1.5px solid #18181b';
                                    enterBtn.style.borderRadius = '4px';
                                    enterBtn.style.fontWeight = '800';
                                    enterBtn.style.cursor = 'pointer';
                                    enterBtn.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.04)';
                                    enterBtn.innerHTML = `
                                        <span>Enter Workspace</span>
                                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#18181b" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink: 0;"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg>
                                    `;
                                    enterBtn.onclick = () => {
                                        try { sessionStorage.removeItem('pl_app_entered'); } catch(e) {}
                                        window.location.href = '/app.html';
                                    };
                                }
                            }

                            // Option 2: Back Home Button on Launcher Card
                            const launcherBackHomeBtn = document.getElementById('launcher-back-home-btn');
                            if (launcherBackHomeBtn) {
                                launcherBackHomeBtn.onclick = (e) => {
                                    e.preventDefault();
                                    try { sessionStorage.setItem('pricelister_stay_on_home', 'true'); } catch(err) {}
                                    if (typeof window.showLandingView === 'function') {
                                        window.showLandingView('home', true);
                                    } else {
                                        window.location.href = '/index.html?view=home';
                                    }
                                };
                            }

                            // Option 3: Switch Account Button on Launcher Card
                            const launcherChangeAccBtn = document.getElementById('launcher-change-account-btn');
                            if (launcherChangeAccBtn) {
                                launcherChangeAccBtn.onclick = (e) => {
                                    e.preventDefault();
                                    try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(err) {}
                                    openAccountSwitcherModal(user);
                                };
                            }

                            // Option 4: Logout Button on Launcher Card
                            const launcherLogoutBtn = document.getElementById('launcher-logout-btn');
                            if (launcherLogoutBtn) {
                                launcherLogoutBtn.onclick = async () => {
                                    const confirmed = await showAlert.confirm(
                                        'Are you sure you want to log out of your account?',
                                        'Logout Confirmation',
                                        { confirmText: 'Logout', cancelText: 'Cancel', isDestructive: true }
                                    );
                                    if (confirmed) {
                                        try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(err) {}
                                        await authService.logout();
                                        window.location.href = '/index.html';
                                    }
                                };
                            }

                            // Temporary Block Banner in Launcher Card
                            const launcherBlockedBanner = document.getElementById('launcher-blocked-banner');
                            const launcherBlockedDuration = document.getElementById('launcher-blocked-duration-text');
                            if (workspace.isAccessBlocked) {
                                if (launcherBlockedBanner) launcherBlockedBanner.style.display = 'flex';
                                if (launcherBlockedDuration) {
                                    launcherBlockedDuration.textContent = `${workspace.revokeStartFormatted || 'Immediate'} — ${workspace.revokeEndFormatted || 'Indefinite'}`;
                                }
                            } else {
                                if (launcherBlockedBanner) launcherBlockedBanner.style.display = 'none';
                            }

                            // Dedicated Mailbox & Invitations Area in Launcher Card
                            const renderLauncherMailbox = async () => {
                                const listEl = document.getElementById('launcher-invites-list');
                                const emptyEl = document.getElementById('launcher-mailbox-empty');
                                const badgeEl = document.getElementById('launcher-mailbox-badge-count');
                                if (!listEl) return;

                                let lInvites = [];
                                let lMessages = [];
                                try {
                                    if (user.email) {
                                        lInvites = await firestoreService.getPendingInvites(user.email);
                                        lMessages = await firestoreService.getUserMailboxMessages(user.email);
                                    }
                                } catch (e) {
                                    console.warn("Launcher mailbox fetch warning:", e);
                                }

                                const totalCount = (lInvites?.length || 0) + (lMessages?.length || 0);
                                if (badgeEl) badgeEl.textContent = `(${totalCount})`;

                                if (totalCount > 0) {
                                    let html = '';
                                    if (lInvites && lInvites.length > 0) {
                                        html += lInvites.map(inv => `
                                            <div style="background: #ffffff; border: 1.5px solid #e4e4e7; border-radius: 12px; padding: 0.85rem 1rem; display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
                                                <div>
                                                    <div style="font-weight: 800; font-size: 0.92rem; color: #18181b;">${inv.workspaceName || 'PriceLister Workspace'}</div>
                                                    <div style="font-size: 0.76rem; color: #71717a; margin-top: 2px;">
                                                        Invited by <strong>${inv.adminEmail}</strong> &bull; Role: <span class="badge-role badge-role-worker" style="padding: 1px 6px; border-radius: 999px; font-size: 0.72rem;">${inv.role || 'Worker'}</span>
                                                    </div>
                                                </div>
                                                <div style="display: flex; gap: 0.45rem; align-items: center;">
                                                    <button type="button" class="btn btn-xs launcher-accept-invite-btn" data-id="${inv.id}" style="font-weight: 700; padding: 0.35rem 0.75rem; background: #18181b; color: #ffffff; border-radius: 6px; border: none; cursor: pointer;">Join</button>
                                                    <button type="button" class="btn btn-xs launcher-reject-invite-btn" data-id="${inv.id}" style="font-weight: 600; padding: 0.35rem 0.65rem; background: #ffffff; border: 1px solid #d4d4d8; color: #71717a; border-radius: 6px; cursor: pointer;">Decline</button>
                                                </div>
                                            </div>
                                        `).join('');
                                    }
                                    if (lMessages && lMessages.length > 0) {
                                        html += lMessages.slice(0, 3).map(msg => `
                                            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 0.65rem 0.85rem; font-size: 0.78rem;">
                                                <div style="font-weight: 700; color: #1e293b; display: flex; align-items: center; justify-content: space-between;">
                                                    <span>${msg.subject || 'Security Notification'}</span>
                                                    <span style="font-size: 0.7rem; color: #94a3b8; font-weight: 500;">${msg.dateFormatted || ''}</span>
                                                </div>
                                                <div style="color: #64748b; margin-top: 2px;">${msg.body || ''}</div>
                                            </div>
                                        `).join('');
                                    }
                                    listEl.innerHTML = html;
                                    listEl.style.display = 'flex';
                                    if (emptyEl) emptyEl.style.display = 'none';

                                    listEl.querySelectorAll('.launcher-accept-invite-btn').forEach(btn => {
                                        btn.onclick = async () => {
                                            const id = btn.getAttribute('data-id');
                                            const inv = lInvites.find(i => i.id === id);
                                            if (!inv) return;
                                            btn.disabled = true;
                                            btn.textContent = '...';
                                            await handleSecureJoinInvite(inv, user, () => {
                                                showAlert.success('Workspace invite accepted!');
                                                setTimeout(() => window.location.reload(), 400);
                                            });
                                            btn.disabled = false;
                                            btn.textContent = 'Join';
                                        };
                                    });

                                    listEl.querySelectorAll('.launcher-reject-invite-btn').forEach(btn => {
                                        btn.onclick = async () => {
                                            const id = btn.getAttribute('data-id');
                                            try {
                                                btn.disabled = true;
                                                await firestoreService.rejectWorkspaceInvite(id);
                                                renderLauncherMailbox();
                                            } catch(e) {
                                                btn.disabled = false;
                                            }
                                        };
                                    });
                                } else {
                                    listEl.style.display = 'none';
                                    listEl.innerHTML = '';
                                    if (emptyEl) emptyEl.style.display = 'block';
                                }
                            };
                            renderLauncherMailbox();

                            const refreshMailboxBtn = document.getElementById('launcher-refresh-mailbox-btn');
                            if (refreshMailboxBtn) {
                                refreshMailboxBtn.onclick = async () => {
                                    const svg = refreshMailboxBtn.querySelector('svg');
                                    if (svg) svg.style.animation = 'spin 0.6s linear';
                                    await renderLauncherMailbox();
                                    setTimeout(() => { if (svg) svg.style.animation = ''; }, 600);
                                    showAlert.success('Mailbox refreshed.');
                                };
                            }

                            // Ensure launcher container is active inside view-connection
                            if (loadingIndicator) loadingIndicator.style.display = 'none';
                            launcherContainer.style.display = 'flex';
                            if (setupContainer) setupContainer.style.display = 'none';

                            // Transfer returning logged-in users with a workspace directly to connection view
                            const userChoseHome = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelister_stay_on_home') === 'true');
                            const explicitOtherView = (urlParams.get('view') && !['connection', 'home'].includes(urlParams.get('view').toLowerCase())) ||
                                                      (window.location.hash && !['#connection', '#home', ''].includes(window.location.hash.toLowerCase()));

                            if (!userChoseHome && !explicitOtherView && typeof window.showLandingView === 'function') {
                                window.showLandingView('connection', false);
                            } else if ((urlParams.get('view') === 'connection' || window.location.hash === '#connection' || window.location.pathname.endsWith('/connection')) && typeof window.showLandingView === 'function') {
                                window.showLandingView('connection', false);
                            }
                        }
                    } else {
                        // NO WORKSPACE FOUND: Populate setup card DOM elements
                        if (loadingIndicator) loadingIndicator.style.display = 'none';
                        if (launcherContainer) launcherContainer.style.display = 'none';
                        if (setupContainer) setupContainer.style.display = 'block';
                        
                        // Populate account details in setup card
                        const setupEmail = document.getElementById('setup-account-email');
                        if (setupEmail) setupEmail.textContent = user.email;

                        const setupPhoto = document.getElementById('setup-account-photo');
                        const setupAvatar = document.getElementById('setup-account-avatar');
                        if (user.photoURL && setupPhoto) {
                            setupPhoto.src = user.photoURL;
                            setupPhoto.style.display = 'block';
                            if (setupAvatar) setupAvatar.style.display = 'none';
                        } else if (setupAvatar) {
                            setupAvatar.textContent = (user.email || 'U').charAt(0).toUpperCase();
                            setupAvatar.style.display = 'flex';
                            if (setupPhoto) setupPhoto.style.display = 'none';
                        }
                        
                        // Dedicated Mailbox & Invitations Area
                        const section = document.getElementById('pending-invites-section');
                        const list = document.getElementById('pending-invites-list');
                        const emptyState = document.getElementById('mailbox-empty-state');
                        const badgeCount = document.getElementById('mailbox-badge-count');

                        if (section) section.style.display = 'block';

                        const renderSetupMailbox = async () => {
                            let invites = [];
                            if (user.email) {
                                try {
                                    invites = await firestoreService.getPendingInvites(user.email);
                                } catch (e) {
                                    console.warn("Could not fetch invites:", e);
                                }
                            }

                            if (badgeCount) {
                                badgeCount.textContent = `(${invites.length})`;
                            }

                            if (invites && invites.length > 0) {
                                if (list) {
                                    list.style.display = 'flex';
                                    list.innerHTML = invites.map(inv => `
                                        <div style="background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 14px; padding: 1.15rem 1.35rem; display: flex; justify-content: space-between; align-items: center; box-shadow: 0 4px 12px rgba(0,0,0,0.03); gap: 1rem; flex-wrap: wrap;">
                                            <div>
                                                <strong style="display:block; color: #0f172a; font-size:1.05rem; font-weight:800;">${inv.workspaceName || 'PriceLister Workspace'}</strong>
                                                <div style="color: #64748b; font-size:0.84rem; margin-top:0.25rem; display:flex; align-items:center; gap:0.5rem; flex-wrap:wrap;">
                                                    <span>Invited by: <strong style="color:#334155;">${inv.adminEmail}</strong></span>
                                                    <span>&bull;</span>
                                                    <span>Role: <span class="badge-role badge-role-worker" style="padding: 0.15rem 0.5rem; border-radius: 999px;">${inv.role || 'Worker'}</span></span>
                                                </div>
                                            </div>
                                            <div style="display: flex; gap: 0.6rem; align-items: center;">
                                                <button type="button" class="btn btn-sm accept-invite-btn" data-id="${inv.id}" style="font-weight:700; padding:0.5rem 1.1rem; background:#09090b; color:#ffffff; border-radius:8px; border:none; cursor:pointer;">Join Workspace</button>
                                                <button type="button" class="btn btn-sm btn-outline reject-invite-btn" data-id="${inv.id}" style="padding:0.5rem 0.85rem; font-weight:600; border-radius:8px; border:1px solid #e2e8f0; background:#ffffff; color:#64748b; cursor:pointer;">Decline</button>
                                            </div>
                                        </div>
                                    `).join('');

                                    // Attach Join & Decline Events
                                    list.querySelectorAll('.accept-invite-btn').forEach(btn => {
                                        btn.addEventListener('click', async (e) => {
                                            const id = btn.getAttribute('data-id');
                                            const invite = invites.find(i => i.id === id);
                                            if (!invite) return;
                                            btn.disabled = true;
                                            btn.textContent = '...';
                                            await handleSecureJoinInvite(invite, user, () => {
                                                window.location.href = '/app.html';
                                            });
                                            btn.disabled = false;
                                            btn.textContent = 'Join Workspace';
                                        });
                                    });

                                    list.querySelectorAll('.reject-invite-btn').forEach(btn => {
                                        btn.addEventListener('click', async (e) => {
                                            const id = btn.getAttribute('data-id');
                                            try {
                                                btn.disabled = true;
                                                btn.textContent = '...';
                                                await firestoreService.rejectWorkspaceInvite(id);
                                                btn.closest('div[style*="background: #ffffff"]')?.remove();
                                                invites = invites.filter(i => i.id !== id);
                                                if (badgeCount) {
                                                    badgeCount.textContent = `(${invites.length})`;
                                                }
                                                if (invites.length === 0) {
                                                    list.style.display = 'none';
                                                    if (emptyState) emptyState.style.display = 'block';
                                                }
                                            } catch (err) {
                                                btn.disabled = false;
                                                btn.textContent = 'Decline';
                                                showAlert.error("Failed to decline invite.");
                                            }
                                        });
                                    });
                                }
                                if (emptyState) emptyState.style.display = 'none';
                            } else {
                                if (list) {
                                    list.style.display = 'none';
                                    list.innerHTML = '';
                                }
                                if (emptyState) emptyState.style.display = 'block';
                            }
                            return invites.length;
                        };

                        await renderSetupMailbox();
                        
                        if (setupContainer) {
                            setupContainer.style.display = 'block';
                        }
                        if (launcherContainer) {
                            launcherContainer.style.display = 'none';
                        }

                        // Mailbox Refresh Action (Only reloads mail invites, not entire page)
                        const setupRefreshEmailBtn = document.getElementById('setup-refresh-email-btn');
                        if (setupRefreshEmailBtn) {
                            setupRefreshEmailBtn.onclick = async () => {
                                const svg = setupRefreshEmailBtn.querySelector('svg');
                                if (svg) svg.style.animation = 'spin 0.6s linear';
                                try {
                                    const count = await renderSetupMailbox();
                                    showAlert.success(`Mailbox refreshed. ${count > 0 ? count + ' invitation(s) found.' : 'No pending invitations.'}`);
                                } catch (e) {
                                    showAlert.info('Mailbox refreshed.');
                                } finally {
                                    setTimeout(() => { if (svg) svg.style.animation = ''; }, 600);
                                }
                            };
                        }

                        // Setup Account Actions: Back Home
                        const setupBackHomeBtn = document.getElementById('setup-back-home-btn');
                        if (setupBackHomeBtn) {
                            setupBackHomeBtn.onclick = (e) => {
                                e.preventDefault();
                                try { sessionStorage.setItem('pricelister_stay_on_home', 'true'); } catch(err) {}
                                if (typeof window.showLandingView === 'function') {
                                    window.showLandingView('home', true);
                                } else {
                                    window.location.href = '/index.html?view=home';
                                }
                            };
                        }

                        // Setup Account Actions: Change Account
                        const setupChangeAccBtn = document.getElementById('setup-change-account-btn');
                        if (setupChangeAccBtn) {
                            setupChangeAccBtn.onclick = (e) => {
                                e.preventDefault();
                                try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(err) {}
                                openAccountSwitcherModal(user);
                            };
                        }

                        const setupLogoutBtn = document.getElementById('setup-logout-btn');
                        if (setupLogoutBtn) {
                            setupLogoutBtn.onclick = async () => {
                                const confirmed = await showAlert.confirm(
                                    'Are you sure you want to log out of your account?',
                                    'Logout Confirmation',
                                    { confirmText: 'Logout', cancelText: 'Cancel', isDestructive: true }
                                );
                                if (confirmed) {
                                    try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(err) {}
                                    await authService.logout();
                                    window.location.href = '/index.html';
                                }
                            };
                        }

                        const userChoseHomeSetup = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelister_stay_on_home') === 'true');
                        const explicitOtherViewSetup = (urlParams.get('view') && !['connection', 'home'].includes(urlParams.get('view').toLowerCase())) ||
                                                       (window.location.hash && !['#connection', '#home', ''].includes(window.location.hash.toLowerCase()));

                        if (isConnectionRoute && typeof window.showLandingView === 'function') {
                            window.showLandingView('connection', false);
                        } else if (!userChoseHomeSetup && !explicitOtherViewSetup && typeof window.showLandingView === 'function') {
                            window.showLandingView('connection', false);
                        }
                    }

                    // Verification 100% Complete: reveal content and dismiss loader safely
                    document.body.classList.remove('app-loading');
                    if (loader) loader.style.display = 'none';
                    if (authContainer) authContainer.style.display = 'block';
                    if (typeof window.__dismissLandingLoader === 'function') {
                        window.__dismissLandingLoader('auth_verified');
                    }
                } catch (error) {
                    console.error("Auth check error:", error);
                    showAlert.error('Error checking account status. Please check connection.');
                    document.body.classList.remove('app-loading');
                    if (loader) loader.style.display = 'none';
                    if (authContainer) authContainer.style.display = 'block';
                    if (typeof window.__dismissLandingLoader === 'function') {
                        window.__dismissLandingLoader('auth_error');
                    }
                }
            } else {
                // If attempting to visit connection view while unauthenticated -> login barrier
                if (isConnectionRoute) {
                    window.location.replace('/login.html');
                    return;
                }
                // Not logged in -> show landing page content & logged-out header actions
                document.body.classList.remove('app-loading');
                if (loader) loader.style.display = 'none';
                if (authContainer) authContainer.style.display = 'block';
                if (loadingIndicator) loadingIndicator.style.display = 'none';
                if (setupContainer) setupContainer.style.display = 'none';
                if (launcherContainer) launcherContainer.style.display = 'none';
                await updateLandingHeaderAuthState(null);
            }
        } else if (pageType === 'app') {
            const isExplicitDemo = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelister_explicit_demo') === 'true') ||
                                   (typeof localStorage !== 'undefined' && localStorage.getItem('pricelister_demo_mode') === 'true') ||
                                   (typeof window !== 'undefined' && window.location.href.toLowerCase().includes('demo=true'));

            let activeUser = user;
            // Only activate mock demo if user explicitly requested Demo Sandbox
            if (!activeUser && isExplicitDemo) {
                console.log("[PriceLister] Activating explicit Demo Admin session.");
                activeUser = {
                    uid: 'dev-mock-uid',
                    email: 'developer@local.test',
                    displayName: 'Demo Admin (Testing)',
                    photoURL: null,
                    role: 'CREATOR_ADMIN',
                    isDemo: true
                };
                localStorage.setItem('pricelister_active_ws', 'ws_dev_mock');
            }

            if (!activeUser) {
                // Real user is not logged in -> redirect to /index.html
                window.__isRedirecting = true;
                document.body.classList.remove('app-loading');
                if (loader) loader.style.display = 'none';
                window.location.replace('/index.html');
                return;
            }

            // Real user is authenticated -> clean out any lingering demo keys
            if (activeUser.uid !== 'dev-mock-uid') {
                localStorage.removeItem('mock_dev_session');
                localStorage.removeItem('pricelister_demo_mode');
                sessionStorage.removeItem('pricelister_explicit_demo');
                if (localStorage.getItem('pricelister_active_ws') === 'ws_dev_mock') {
                    localStorage.removeItem('pricelister_active_ws');
                }
            }

            if (activeUser) {
                try {
                    let workspace = await firestoreService.checkWorkspaceExists(activeUser.uid, activeUser.email);
                    if (!workspace && localStorage.getItem('pricelister_active_ws')) {
                        localStorage.removeItem('pricelister_active_ws');
                        workspace = await firestoreService.checkWorkspaceExists(activeUser.uid, activeUser.email);
                    }
                    if (!workspace && activeUser.isDemo) {
                        workspace = await firestoreService.checkWorkspaceExists('dev-mock-uid', 'developer@local.test');
                    }
                    if (!workspace) {
                        // Verification Barrier: Cannot be in app without verified workspace as admin/worker -> redirect to connection alone panel
                        console.warn("[PriceLister Barrier] No verified workspace found. Redirecting to connection gateway.");
                        window.__isRedirecting = true;
                        document.body.classList.remove('app-loading');
                        if (loader) loader.style.display = 'none';
                        if (typeof window.__dismissWorkspaceLoader === 'function') window.__dismissWorkspaceLoader('no_workspace');
                        window.location.replace('/index.html?view=connection');
                        return;
                    }

                    // Maximum Protection Security Guard: Temporary Access Blocked
                    if (workspace.isAccessBlocked) {
                        console.warn("[PriceLister Security] User access is temporarily blocked. Ejecting to connection launcher.");
                        window.__isRedirecting = true;
                        document.body.classList.remove('app-loading');
                        if (loader) loader.style.display = 'none';
                        if (typeof window.__dismissWorkspaceLoader === 'function') window.__dismissWorkspaceLoader('access_blocked');
                        showAlert.error(`Access Blocked: Your access is suspended until ${workspace.revokeEndFormatted || 'the duration expires'}. Please contact ${workspace.adminEmail || 'the workspace admin'}.`);
                        setTimeout(() => {
                            window.location.replace('/index.html?view=connection');
                        }, 450);
                        return;
                    }
                    if (workspace.currency || workspace.currencySymbol) {
                        setAppCurrencySymbol(workspace.currency || workspace.currencySymbol);
                    }
                    document.body.classList.remove('app-loading');
                    if (loader) loader.style.display = 'none';
                    if (shell) shell.style.display = 'flex';
                    if (typeof window.__dismissWorkspaceLoader === 'function') {
                        window.__dismissWorkspaceLoader('workspace_loaded');
                    }
                    
                    // Update bottom-left UI with user profile info
                    const userEmailEl = document.getElementById('user-email');
                    if (userEmailEl) userEmailEl.textContent = activeUser.email;

                    const userRoleEl = document.getElementById('user-role');
                    formatRoleBadge(workspace.role, userRoleEl);

                    const userPhoto = document.getElementById('user-picture');
                    const userAvatar = document.getElementById('user-avatar');
                    if (activeUser.photoURL && userPhoto) {
                        userPhoto.src = activeUser.photoURL;
                        userPhoto.style.display = 'block';
                        if (userAvatar) userAvatar.style.display = 'none';
                    } else if (userAvatar) {
                        userAvatar.textContent = (activeUser.email || 'U').charAt(0).toUpperCase();
                        userAvatar.style.display = 'flex';
                        if (userPhoto) userPhoto.style.display = 'none';
                    }

                    // Setup Continuous Realtime Role & Connection Watcher
                    if (roleListenerUnsub) roleListenerUnsub();
                    roleListenerUnsub = firestoreService.listenToUserRole(activeUser.uid, activeUser.email, (newRole, roleData) => {
                        if (newRole) {
                            formatRoleBadge(newRole, document.getElementById('user-role'));
                            if (roleData && (roleData.isAccessBlocked || roleData.status === 'revoked' || roleData.status === 'blocked')) {
                                console.warn("[PriceLister Continuous Security] User access revoked in realtime. Pushing back to connection gateway.");
                                window.__isRedirecting = true;
                                showAlert.error(`Access Blocked: Your access to this workspace has been suspended.`);
                                setTimeout(() => {
                                    window.location.replace('/index.html?view=connection');
                                }, 400);
                            }
                        } else {
                            // User removed from workspace, connection doc deleted, or forget connection
                            console.warn("[PriceLister Continuous Security] Workspace connection lost or removed. Ejecting to connection gateway.");
                            window.__isRedirecting = true;
                            localStorage.removeItem('pricelister_active_ws');
                            showAlert.error("Workspace Disconnected: You have been removed from this workspace or your connection was forgotten.");
                            setTimeout(() => {
                                window.location.replace('/index.html?view=connection');
                            }, 400);
                        }
                    });

                    // Periodic & visibilitychange re-verification
                    if (!window.__connectionWatchdogAttached) {
                        window.__connectionWatchdogAttached = true;
                        const recheckConnectionState = async () => {
                            if (window.__isRedirecting) return;
                            const curUser = authService.getCurrentUser();
                            if (!curUser) {
                                window.__isRedirecting = true;
                                window.location.replace('/index.html');
                                return;
                            }
                            try {
                                const ws = await firestoreService.checkWorkspaceExists(curUser.uid, curUser.email);
                                if (!ws) {
                                    window.__isRedirecting = true;
                                    localStorage.removeItem('pricelister_active_ws');
                                    showAlert.error("Workspace connection lost. Returning to connection gateway.");
                                    setTimeout(() => window.location.replace('/index.html?view=connection'), 400);
                                } else if (ws.isAccessBlocked) {
                                    window.__isRedirecting = true;
                                    showAlert.error("Access Suspended: Your access to this workspace is blocked.");
                                    setTimeout(() => window.location.replace('/index.html?view=connection'), 400);
                                }
                            } catch(e) {}
                        };
                        document.addEventListener('visibilitychange', () => {
                            if (document.visibilityState === 'visible') recheckConnectionState();
                        });
                        setInterval(recheckConnectionState, 30000);
                    }

                    // Manage permissions
                    const roleUpper = (workspace.role || 'WORKER').toUpperCase();
                    const isWorker = roleUpper === 'WORKER';
                    const settingsNavLink = document.querySelector('a[data-route="settings"]');
                    if (settingsNavLink && isWorker) {
                        settingsNavLink.title = "Settings (Admins only)";
                        settingsNavLink.innerHTML = 'Settings <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-1px; margin-left:4px; opacity:0.6;"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';
                    }

                    // Customer Panel access: Admins and Co-admins only
                    const customerPanelNavWrapper = document.getElementById('nav-item-customer-panel-wrapper');
                    if (customerPanelNavWrapper) {
                        customerPanelNavWrapper.style.display = isWorker ? 'none' : 'block';
                    }

                    // Update Customer Panel live status badge in sidebar
                    const sidebarStatus = document.getElementById('sidebar-customer-panel-status');
                    if (sidebarStatus) {
                        const isPanelLive = Boolean(workspace.customerPanel && (workspace.customerPanel.isPublished !== undefined ? workspace.customerPanel.isPublished : workspace.customerPanel.enabled));
                        sidebarStatus.className = isPanelLive ? 'status-pill status-pill-active' : 'status-pill status-pill-danger';
                        sidebarStatus.textContent = isPanelLive ? 'Live' : 'Closed';
                    }

                    window.__activeWorkspace = workspace;
                    window.__activeWorkspaceId = workspace.id;
                    if (workspace.id) {
                        try { localStorage.setItem('pricelister_active_ws', workspace.id); } catch(e) {}
                    }

                    // Sync current active workspace into User Collection Workspace History
                    try {
                        userDataSafetyService.syncCurrentWorkspaceHistory(activeUser, workspace);
                    } catch (e) {
                        console.warn("Could not sync active workspace to history:", e);
                    }

                    // If in Demo Sandbox mode, inject indicator and reset helper into topbar
                    if (activeUser.uid === 'dev-mock-uid') {
                        const topbarActions = document.getElementById('topbar-actions');
                        if (topbarActions && !document.getElementById('demo-mode-indicator')) {
                            const demoTag = document.createElement('div');
                            demoTag.id = 'demo-mode-indicator';
                            demoTag.style.display = 'flex';
                            demoTag.style.alignItems = 'center';
                            demoTag.style.gap = '0.5rem';
                            demoTag.innerHTML = `
                                <span class="topbar-demo-pill" style="display:inline-flex; align-items:center; gap:5px; font-size:0.75rem; font-weight:700; background:var(--bg-card); color:var(--text-primary); padding:0.25rem 0.65rem; border-radius:9999px; border:1px solid var(--border-color); box-shadow:var(--shadow-subtle);">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
                                    Demo Sandbox Mode
                                </span>
                                <button type="button" id="btn-reset-demo-data" class="btn btn-sm btn-secondary" style="font-size:0.72rem; padding:0.2rem 0.55rem; border-radius:6px;" title="Reset demo dataset to initial state">
                                    Reset Demo Data
                                </button>
                            `;
                            topbarActions.prepend(demoTag);

                            demoTag.querySelector('#btn-reset-demo-data')?.addEventListener('click', async () => {
                                if (await showAlert.confirm("Reset all demo data back to clean factory default?")) {
                                    localStorage.removeItem('pricelister_demo_db_v2');
                                    showAlert.success("Demo data reset successfully!");
                                    setTimeout(() => window.location.reload(), 300);
                                }
                            });
                        }
                    }

                    try {
                        initGlobalSearch(workspace.id);
                    } catch (e) {
                        console.warn("Global search initialization warning:", e);
                    }
                    try {
                        renderTopbarAdminProfile(activeUser, workspace);
                    } catch (e) {
                        console.warn("Topbar profile rendering warning:", e);
                    }

                    if (!routerInitialized) {
                        initRouter(workspace.id);
                        routerInitialized = true;
                    }
                } catch (error) {
                    console.error("Workspace load error:", error);
                    showAlert.error('Error loading workspace.');
                    document.body.classList.remove('app-loading');
                    if (loader) loader.style.display = 'none';
                    if (shell) shell.style.display = 'flex';
                    if (typeof window.__dismissWorkspaceLoader === 'function') {
                        window.__dismissWorkspaceLoader('error_dismiss');
                    }
                }
            } else {
                document.body.classList.remove('app-loading');
                if (loader) loader.style.display = 'none';
                if (typeof window.__dismissWorkspaceLoader === 'function') {
                    window.__dismissWorkspaceLoader('unauthenticated_redirect');
                }
                window.__isRedirecting = true;
                window.location.replace('/index.html');
            }
        }
    });

    /**
     * Topbar Admin & Workspace Profile Pill (Top-Right Action Header)
     */
    function renderTopbarAdminProfile(user, workspace) {
        const topbarActions = document.getElementById('topbar-actions');
        if (!topbarActions || !user || !workspace) return;

        let group = document.getElementById('topbar-right-group');
        if (!group) {
            group = document.createElement('div');
            group.id = 'topbar-right-group';
            group.className = 'topbar-right-group';
            topbarActions.appendChild(group);
        }

        const roleUpper = (workspace.role || 'WORKER').toUpperCase();
        const isAdmin = roleUpper === 'CREATOR_ADMIN' || roleUpper === 'ADMIN' || roleUpper === 'CREATOR';
        const isCoAdmin = roleUpper === 'CO_ADMIN' || roleUpper === 'CO-ADMIN';
        const roleLabel = isAdmin ? 'Admin' : (isCoAdmin ? 'Co-Admin' : 'Worker');
        const displayName = user.displayName || (user.email ? user.email.split('@')[0] : 'Admin');
        const wsDisplayName = workspace.name || 'PriceLister Workspace';
        const wsIdText = workspace.workspaceId || workspace.id || '';
        const initial = (displayName.charAt(0) || 'A').toUpperCase();
        const currentColorMode = document.documentElement.getAttribute('data-color-mode') || localStorage.getItem('pricelister_color_mode') || 'light';

        group.innerHTML = `
            <!-- Quick Help / Shortcuts Icon Button -->
            <button type="button" class="topbar-icon-action-btn" id="topbar-btn-help" title="Quick Help & Shortcuts (Ctrl+K)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
            </button>

            <!-- Notification Bell Button -->
            <button type="button" class="topbar-icon-action-btn" id="topbar-btn-notif" title="Workspace Mailbox & Notifications">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
                <span class="topbar-icon-badge-dot" id="topbar-notif-badge" style="display: none;"></span>
            </button>

            <!-- Admin / Workspace Profile Pill Trigger -->
            <div class="topbar-profile-pill" id="topbar-profile-pill-trigger" title="Workspace Profile & Settings">
                <div class="topbar-profile-avatar-wrap">
                    ${user.photoURL 
                        ? `<img src="${user.photoURL}" class="topbar-profile-avatar" alt="${displayName}">`
                        : `<div class="topbar-profile-avatar">${initial}</div>`
                    }
                    <span class="topbar-profile-status-dot" title="Online & Connected"></span>
                </div>
                <div class="topbar-profile-meta">
                    <span class="topbar-profile-name">${displayName}</span>
                    <span class="topbar-profile-role">${roleLabel}</span>
                </div>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="color:var(--text-muted); margin-left: 2px;"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </div>

            <!-- Dropdown Popover Menu -->
            <div class="topbar-profile-dropdown" id="topbar-profile-dropdown-menu">
                <div style="padding: 0.65rem 0.5rem 0.75rem; border-bottom: 1px solid var(--border-color); margin-bottom: 0.4rem;">
                    <div style="display: flex; align-items: center; gap: 0.65rem;">
                        <div style="width: 38px; height: 38px; border-radius: 10px; background: var(--surface-100); color: var(--text-primary); display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 1rem; flex-shrink: 0; border: 1px solid var(--border-color);">
                            ${(wsDisplayName.charAt(0) || 'W').toUpperCase()}
                        </div>
                        <div style="overflow: hidden; flex: 1;">
                            <div style="font-weight: 800; font-size: 0.88rem; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${wsDisplayName}</div>
                            <div style="font-size: 0.72rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${user.email || ''}</div>
                        </div>
                    </div>

                    <div style="margin-top: 0.65rem; background: var(--surface-50); padding: 0.35rem 0.6rem; border-radius: 8px; display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; border: 1px solid var(--border-color);">
                        <div style="font-size: 0.72rem; font-family: monospace; color: var(--text-secondary); font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                            ${wsIdText}
                        </div>
                        <button type="button" id="topbar-copy-ws-id" style="background: none; border: none; padding: 2px 4px; cursor: pointer; color: var(--primary); font-size: 0.72rem; font-weight: 700; display: flex; align-items: center; gap: 3px;" title="Copy Workspace ID">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                            <span>Copy</span>
                        </button>
                    </div>
                </div>

                <!-- Themes Toggle Drawer (Holds all 4 appearance modes as vertical list with active indicator) -->
                <div style="padding: 0.35rem 0.65rem 0.55rem; border-bottom: 1px solid var(--border-color); margin-bottom: 0.4rem;">
                    <!-- Drawer Header / Toggle Button -->
                    <button type="button" id="appearance-drawer-toggle-btn" style="width: 100%; display: flex; align-items: center; justify-content: space-between; padding: 0.5rem 0.65rem; background: var(--surface-50); border: 1.5px solid var(--border-color); border-radius: 9px; cursor: pointer; transition: all 0.15s ease;">
                        <div style="display: flex; align-items: center; gap: 0.45rem;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>
                            <span style="font-weight: 800; font-size: 0.78rem; color: var(--text-primary);">Theme &amp; Mode</span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 0.4rem;">
                            <span id="drawer-active-theme-label" style="font-size: 0.7rem; font-weight: 800; padding: 0.15rem 0.5rem; border-radius: 999px; background: var(--surface-100); border: 1px solid var(--border-color); color: var(--text-primary); text-transform: capitalize;">
                                ${getThemeMode().charAt(0).toUpperCase() + getThemeMode().slice(1)}
                            </span>
                            <svg id="drawer-chevron-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="transition: transform 0.2s ease; transform: rotate(0deg);"><polyline points="6 9 12 15 18 9"></polyline></svg>
                        </div>
                    </button>

                    <!-- Drawer List: 3 Supported Themes (Light, Dark, System) - Default closed -->
                    <div id="appearance-drawer-list" style="display: none; flex-direction: column; gap: 3px; margin-top: 0.35rem; background: var(--surface-50); border: 1px solid var(--border-color); border-radius: 9px; padding: 0.35rem; transition: max-height 0.2s ease;">
                        
                        <!-- 1. Light Mode -->
                        <button type="button" class="theme-drawer-item ${getThemeMode() === 'light' ? 'active' : ''}" data-mode="light" style="width: 100%; display: flex; align-items: center; justify-content: space-between; padding: 0.45rem 0.6rem; border-radius: 7px; border: 1px solid ${getThemeMode() === 'light' ? 'var(--text-primary)' : 'transparent'}; background: ${getThemeMode() === 'light' ? 'var(--surface-100)' : 'transparent'}; color: var(--text-primary); cursor: pointer; text-align: left; transition: all 0.15s ease;">
                            <div style="display: flex; align-items: center; gap: 0.55rem;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>
                                <div>
                                    <div style="font-size: 0.78rem; font-weight: 700; color: var(--text-primary);">Light Mode</div>
                                    <div style="font-size: 0.66rem; color: var(--text-secondary);">Minimal soft daylight (Default)</div>
                                </div>
                            </div>
                            <span class="drawer-check" style="font-size: 0.8rem; font-weight: 800; color: var(--text-primary); visibility: ${getThemeMode() === 'light' ? 'visible' : 'hidden'};"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg></span>
                        </button>

                        <!-- 2. Dark Mode (Premium Graphite Enterprise) -->
                        <button type="button" class="theme-drawer-item ${getThemeMode() === 'dark' ? 'active' : ''}" data-mode="dark" style="width: 100%; display: flex; align-items: center; justify-content: space-between; padding: 0.45rem 0.6rem; border-radius: 7px; border: 1px solid ${getThemeMode() === 'dark' ? 'var(--text-primary)' : 'transparent'}; background: ${getThemeMode() === 'dark' ? 'var(--surface-100)' : 'transparent'}; color: var(--text-primary); cursor: pointer; text-align: left; transition: all 0.15s ease;">
                            <div style="display: flex; align-items: center; gap: 0.55rem;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
                                <div>
                                    <div style="font-size: 0.78rem; font-weight: 700; color: var(--text-primary);">Dark Mode</div>
                                    <div style="font-size: 0.66rem; color: var(--text-secondary);">Premium layered graphite</div>
                                </div>
                            </div>
                            <span class="drawer-check" style="font-size: 0.8rem; font-weight: 800; color: var(--text-primary); visibility: ${getThemeMode() === 'dark' ? 'visible' : 'hidden'};"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg></span>
                        </button>

                        <!-- 3. Auto System Mode -->
                        <button type="button" class="theme-drawer-item ${getThemeMode() === 'system' ? 'active' : ''}" data-mode="system" style="width: 100%; display: flex; align-items: center; justify-content: space-between; padding: 0.45rem 0.6rem; border-radius: 7px; border: 1px solid ${getThemeMode() === 'system' ? 'var(--text-primary)' : 'transparent'}; background: ${getThemeMode() === 'system' ? 'var(--surface-100)' : 'transparent'}; color: var(--text-primary); cursor: pointer; text-align: left; transition: all 0.15s ease;">
                            <div style="display: flex; align-items: center; gap: 0.55rem;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>
                                <div>
                                    <div style="font-size: 0.78rem; font-weight: 700; color: var(--text-primary);">Auto System</div>
                                    <div style="font-size: 0.66rem; color: var(--text-secondary);">Sync with device theme</div>
                                </div>
                            </div>
                            <span class="drawer-check" style="font-size: 0.8rem; font-weight: 800; color: var(--text-primary); visibility: ${getThemeMode() === 'system' ? 'visible' : 'hidden'};"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg></span>
                        </button>

                    </div>
                </div>

                <!-- Critical Board Action Hero (New app option opener) -->
                <div style="padding: 0.5rem 0.65rem 0.65rem; border-bottom: 1px solid var(--border-color); margin-bottom: 0.4rem;">
                    <button type="button" id="topbar-open-critical-board-btn" style="width: 100%; border: 1px solid var(--border-color); background: var(--surface-50); display: flex; align-items: center; gap: 0.65rem; padding: 0.6rem 0.75rem; border-radius: 10px; cursor: pointer; text-align: left; transition: all 0.18s ease;">
                        <div style="width: 32px; height: 32px; border-radius: 8px; background: var(--surface-100); color: var(--text-primary); display: flex; align-items: center; justify-content: center; flex-shrink: 0; border: 1px solid var(--border-color);">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="9" y1="21" x2="9" y2="9"></line></svg>
                        </div>
                        <div style="flex: 1; min-width: 0;">
                            <div style="display: flex; align-items: center; justify-content: space-between;">
                                <strong style="font-size: 0.85rem; color: var(--text-primary); font-weight: 800;">Critical Board</strong>
                                <span style="font-size: 0.65rem; font-weight: 800; background: var(--text-primary); color: var(--surface-main); padding: 1px 6px; border-radius: 999px;">Customizer</span>
                            </div>
                            <div style="font-size: 0.72rem; color: var(--text-secondary); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                Custom Fonts, UI Dividers &amp; Layout
                            </div>
                        </div>
                    </button>
                </div>

                <!-- Navigation Links -->
                <div style="display: flex; flex-direction: column; gap: 2px;">
                    <a href="#/workspace" class="topbar-dropdown-item" style="display: flex; align-items: center; gap: 0.65rem; padding: 0.45rem 0.65rem; border-radius: 8px; color: var(--text-primary); text-decoration: none; font-size: 0.84rem; font-weight: 600; transition: background 0.15s ease;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>
                        <span>Workspace Hub</span>
                    </a>
                    <a href="#/settings" class="topbar-dropdown-item" style="display: flex; align-items: center; gap: 0.65rem; padding: 0.45rem 0.65rem; border-radius: 8px; color: var(--text-primary); text-decoration: none; font-size: 0.84rem; font-weight: 600; transition: background 0.15s ease;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>
                        <span>Advanced Settings</span>
                    </a>
                    <a href="#/profile" class="topbar-dropdown-item" style="display: flex; align-items: center; gap: 0.65rem; padding: 0.45rem 0.65rem; border-radius: 8px; color: var(--text-primary); text-decoration: none; font-size: 0.84rem; font-weight: 600; transition: background 0.15s ease;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
                        <span>My Profile</span>
                    </a>

                    <div style="height: 1px; background: var(--border-color); margin: 0.35rem 0;"></div>

                    <button type="button" id="topbar-switch-acc-btn" class="topbar-dropdown-item" style="width: 100%; border: none; background: none; text-align: left; display: flex; align-items: center; gap: 0.65rem; padding: 0.45rem 0.65rem; border-radius: 8px; color: var(--text-primary); font-size: 0.84rem; font-weight: 600; cursor: pointer; transition: background 0.15s ease;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>
                        <span>Change Account</span>
                    </button>

                    <button type="button" id="topbar-logout-btn" class="topbar-dropdown-item" style="width: 100%; border: none; background: none; text-align: left; display: flex; align-items: center; gap: 0.65rem; padding: 0.45rem 0.65rem; border-radius: 8px; color: var(--text-primary); font-size: 0.84rem; font-weight: 600; cursor: pointer; transition: background 0.15s ease;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                        <span>Sign Out</span>
                    </button>
                </div>
            </div>
        `;

        // Event Listeners for Topbar Elements
        const trigger = group.querySelector('#topbar-profile-pill-trigger');
        const dropdown = group.querySelector('#topbar-profile-dropdown-menu');
        const btnHelp = group.querySelector('#topbar-btn-help');
        const btnNotif = group.querySelector('#topbar-btn-notif');
        const copyWsBtn = group.querySelector('#topbar-copy-ws-id');
        const cbBtn = group.querySelector('#topbar-open-critical-board-btn');
        const switchAccBtn = group.querySelector('#topbar-switch-acc-btn');
        const logoutBtn = group.querySelector('#topbar-logout-btn');

        // Appearance Mode Drawer Toggle (By default closed)
        const drawerToggleBtn = group.querySelector('#appearance-drawer-toggle-btn');
        const drawerList = group.querySelector('#appearance-drawer-list');
        const drawerChevron = group.querySelector('#drawer-chevron-icon');

        if (drawerToggleBtn && drawerList) {
            drawerToggleBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                const isExpanded = drawerList.style.display === 'flex';
                drawerList.style.display = isExpanded ? 'none' : 'flex';
                if (drawerChevron) {
                    drawerChevron.style.transform = isExpanded ? 'rotate(0deg)' : 'rotate(180deg)';
                }
            });
        }

        // Appearance Mode: List Item Selection with Active Indicator & Badge Sync
        group.querySelectorAll('.theme-drawer-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const mode = e.currentTarget.getAttribute('data-mode');
                applyThemeMode(mode);
            });
        });

        // Critical Board (Custom Font & Layout) Opener
        if (cbBtn) {
            cbBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (dropdown) dropdown.classList.remove('show');
                if (typeof window.openCriticalBoard === 'function') {
                    window.openCriticalBoard('font');
                } else if (typeof openCriticalBoardModal === 'function') {
                    openCriticalBoardModal('font');
                }
            });
        }

        if (trigger && dropdown) {
            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                dropdown.classList.toggle('show');
            });

            // Close on click outside
            document.addEventListener('click', (e) => {
                if (!group.contains(e.target)) {
                    dropdown.classList.remove('show');
                }
            });
        }

        if (btnHelp) {
            btnHelp.addEventListener('click', () => {
                const searchBtn = document.getElementById('global-search-trigger-btn');
                if (searchBtn) searchBtn.click();
            });
        }

        if (btnNotif) {
            btnNotif.addEventListener('click', () => {
                window.location.hash = '#/mailbox';
            });
        }

        // Setup Real-time Notification & Mailbox Counter Badge (Red dot with white text)
        const notifBadge = group.querySelector('#topbar-notif-badge');
        let pendingInvitesCount = 0;
        let unreadNotifsCount = 0;

        const refreshBadgeUI = () => {
            const total = pendingInvitesCount + unreadNotifsCount;
            if (notifBadge) {
                if (total > 0) {
                    notifBadge.textContent = total > 99 ? '99+' : String(total);
                    notifBadge.style.display = 'inline-flex';
                } else {
                    notifBadge.textContent = '';
                    notifBadge.style.display = 'none';
                }
            }
        };

        const activeWsId = workspace.id || workspace.workspaceId || localStorage.getItem('pricelister_active_ws') || 'ws_dev_mock';
        const userEmail = (user.email || '').toLowerCase().trim();

        // 1. Invites Real-time Listener
        if (window.__topbarInvitesUnsub && typeof window.__topbarInvitesUnsub === 'function') {
            try { window.__topbarInvitesUnsub(); } catch(e) {}
            window.__topbarInvitesUnsub = null;
        }
        if (userEmail) {
            try {
                window.__topbarInvitesUnsub = firestoreService.listenUserInvites(userEmail, (invs) => {
                    pendingInvitesCount = (invs || []).filter(i => (i.status || 'PENDING').toUpperCase() === 'PENDING').length;
                    refreshBadgeUI();
                });
            } catch (e) {}
        }

        // 2. Notifications Real-time Listener
        if (window.__topbarNotifsUnsub && typeof window.__topbarNotifsUnsub === 'function') {
            try { window.__topbarNotifsUnsub(); } catch(e) {}
            window.__topbarNotifsUnsub = null;
        }
        try {
            const autoService = getAutomationService(activeWsId);
            window.__topbarNotifsUnsub = autoService.listenNotifications((notifs) => {
                unreadNotifsCount = (notifs || []).filter(n => !n.read && !n.archived).length;
                refreshBadgeUI();
            });
        } catch (e) {}

        // 3. Custom DOM Event Dispatch Listener
        if (!window.__notifBadgeEventAttached) {
            window.__notifBadgeEventAttached = true;
            const handleNotifEvent = () => {
                const curWsId = (window.__activeWorkspace && (window.__activeWorkspace.id || window.__activeWorkspace.workspaceId)) || activeWsId;
                try {
                    const autoService = getAutomationService(curWsId);
                    autoService.getUnreadCount().then(cnt => {
                        unreadNotifsCount = cnt;
                        refreshBadgeUI();
                    }).catch(() => {});
                } catch(e) {}
            };
            window.addEventListener('pricelister-new-notification', handleNotifEvent);
            window.addEventListener('notification-count-changed', handleNotifEvent);
        }

        if (copyWsBtn) {
            copyWsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (navigator.clipboard && wsIdText) {
                    navigator.clipboard.writeText(wsIdText);
                    const origHtml = copyWsBtn.innerHTML;
                    copyWsBtn.innerHTML = `<span>Copied!</span>`;
                    setTimeout(() => {
                        copyWsBtn.innerHTML = origHtml;
                    }, 1800);
                }
            });
        }

        if (switchAccBtn) {
            switchAccBtn.addEventListener('click', () => {
                dropdown.classList.remove('show');
                openAccountSwitcherModal(user);
            });
        }

        if (logoutBtn) {
            logoutBtn.addEventListener('click', async () => {
                if (await showAlert.confirm('Are you sure you want to log out?<br>You will need to sign in again to access your account.', 'Log Out')) {
                    await authService.logout();
                    window.location.href = '/index.html';
                }
            });
        }

        // Global fallback delegate for Critical Board opener
        if (!window.__cbGlobalListenerAttached) {
            window.__cbGlobalListenerAttached = true;
            document.addEventListener('click', (e) => {
                const cbTrigger = e.target.closest('#topbar-open-critical-board-btn, #nav-item-critical-board, [data-action="open-critical-board"], .open-critical-board-btn');
                if (cbTrigger) {
                    e.preventDefault();
                    e.stopPropagation();
                    const dd = document.getElementById('topbar-profile-dropdown-menu');
                    if (dd) dd.classList.remove('show');
                    if (typeof window.openCriticalBoard === 'function') {
                        window.openCriticalBoard('font');
                    } else if (typeof openCriticalBoardModal === 'function') {
                        openCriticalBoardModal('font');
                    }
                }
            });
        }
    }

    // Login Modal Logic
    const loginModal = document.getElementById('login-modal-container');
    
    document.querySelectorAll('.open-login-modal').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            if (loginModal) loginModal.style.display = 'flex';
        });
    });

    const closeLoginModal = document.getElementById('close-login-modal');
    if (closeLoginModal) {
        closeLoginModal.addEventListener('click', () => {
            if (loginModal) loginModal.style.display = 'none';
        });
    }

    // Modal Google Login Button (Production Google OAuth)
    
    // Modal Email/Password Login Option
    const modalEmailForm = document.getElementById('modal-email-login-form');
    if (modalEmailForm) {
        // Pre-fill remembered email
        try {
            const rememberedEmail = localStorage.getItem('pricelister_remembered_email');
            const emailInput = document.getElementById('modal-login-email');
            const rememberChk = document.getElementById('modal-login-remember-me');
            if (rememberedEmail && emailInput) {
                emailInput.value = rememberedEmail;
                if (rememberChk) rememberChk.checked = true;
            }
        } catch (e) {}

        modalEmailForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const emailInput = document.getElementById('modal-login-email');
            const pwdInput = document.getElementById('modal-login-password');
            const rememberChk = document.getElementById('modal-login-remember-me');
            const submitBtn = document.getElementById('modal-email-submit-btn');
            const email = emailInput ? emailInput.value.trim() : '';
            const password = pwdInput ? pwdInput.value : '';

            if (!email || !password) {
                showAlert.error('Please enter both email and password.');
                return;
            }

            // Save or clear remembered email
            try {
                if (rememberChk && rememberChk.checked) {
                    localStorage.setItem('pricelister_remembered_email', email);
                } else {
                    localStorage.removeItem('pricelister_remembered_email');
                }
            } catch (e) {}

            try {
                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.innerHTML = '<span class="spinner-sm" style="display:inline-block; margin-right:6px;"></span> Signing in...';
                }
                await authService.loginWithEmail(email, password);
                showAlert.success('Signed in successfully.');
                if (loginModal) loginModal.style.display = 'none';
                try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(e) {}
                setTimeout(() => {
                    window.location.href = '/index.html?view=connection';
                }, 200);
            } catch (err) {
                console.error("Modal email sign-in error:", err);
                showAlert.error(err.message || 'Incorrect email or password. Please try again.');
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.innerHTML = '<span>Sign In with Email</span> &rarr;';
                }
            }
        });
    }

    // Modal Password Visibility Toggle
    const modalPwdToggle = document.getElementById('modal-login-pwd-toggle');
    if (modalPwdToggle) {
        modalPwdToggle.addEventListener('click', () => {
            const pwdInput = document.getElementById('modal-login-password');
            if (!pwdInput) return;
            const eyeOpen = modalPwdToggle.querySelector('.eye-open');
            const eyeClosed = modalPwdToggle.querySelector('.eye-closed');
            if (pwdInput.type === 'password') {
                pwdInput.type = 'text';
                if (eyeOpen) eyeOpen.style.display = 'none';
                if (eyeClosed) eyeClosed.style.display = 'block';
            } else {
                pwdInput.type = 'password';
                if (eyeOpen) eyeOpen.style.display = 'block';
                if (eyeClosed) eyeClosed.style.display = 'none';
            }
        });
    }

    const modalGoogleBtn = document.getElementById('modal-google-login-btn');
    if (modalGoogleBtn) {
        modalGoogleBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            modalGoogleBtn.disabled = true;
            modalGoogleBtn.innerHTML = 'Connecting to Google...';
            
            try {
                await authService.loginWithGoogle(true);
                showAlert.success('Google sign-in successful.');
                if (loginModal) loginModal.style.display = 'none';
                try { sessionStorage.removeItem('pricelister_stay_on_home'); } catch(e) {}
                setTimeout(() => {
                    window.location.href = '/index.html?view=connection';
                }, 200);
            } catch (error) {
                showAlert.error('Sign-in couldn\'t be completed. Please try again.');
                modalGoogleBtn.disabled = false;
                modalGoogleBtn.innerHTML = 'Continue with Google';
            }
        });
    }

    // Modal Test Enter Button (Demo UI Sandbox)
    const modalTestBtn = document.getElementById('modal-test-login-btn');
    if (modalTestBtn) {
        modalTestBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            modalTestBtn.disabled = true;
            modalTestBtn.innerHTML = '<span class="spinner-sm" style="display:inline-block; margin-right:6px;"></span> Preparing Demo Sandbox...';
            
            try {
                await authService.loginAsGuest();
                showAlert.success('Entering Demo UI Sandbox with complete test data.');
                if (loginModal) loginModal.style.display = 'none';
                setTimeout(() => {
                    window.location.href = '/app.html';
                }, 150);
            } catch (error) {
                console.error("Test Entry Error:", error);
                showAlert.error('Test sign-in failed.');
                modalTestBtn.disabled = false;
                modalTestBtn.innerHTML = 'Test Enter &bull; Demo UI Sandbox';
            }
        });
    }

    // Workspace Setup Form (Create Workspace)
    const setupForm = document.getElementById('workspace-setup-form');
    if (setupForm) {
        const wsCurrInput = document.getElementById('ws-currency');
        const wsCurrPreview = document.getElementById('ws-currency-preview');
        const wsCountrySelect = document.getElementById('ws-country');
        const wsRegionInput = document.getElementById('ws-region');
        const wsCurrencySelect = document.getElementById('ws-currency-select');

        // Populate Countries (Name, Flag, Code)
        if (wsCountrySelect) {
            wsCountrySelect.innerHTML = '<option value="">Select country...</option>';
            COUNTRIES_LIST.forEach(country => {
                const opt = document.createElement('option');
                opt.value = country.name;
                opt.textContent = `${country.flag} ${country.name} (${country.code})`;
                opt.dataset.countryCode = country.code;
                opt.dataset.defaultCurrency = country.defaultCurrency;
                opt.dataset.defaultSymbol = country.defaultSymbol;
                opt.dataset.region = country.region || '';
                wsCountrySelect.appendChild(opt);
            });
        }

        // Populate Currencies (Code, Full Name, Symbol, Flag)
        if (wsCurrencySelect) {
            wsCurrencySelect.innerHTML = '<option value="">Select currency...</option>';
            CURRENCY_LIST.forEach(curr => {
                const opt = document.createElement('option');
                opt.value = curr.code;
                opt.textContent = `${curr.flag} ${curr.code} — ${curr.name} (${curr.symbol})`;
                opt.dataset.currencyCode = curr.code;
                opt.dataset.currencyName = curr.name;
                opt.dataset.currencySymbol = curr.symbol;
                wsCurrencySelect.appendChild(opt);
            });
        }

        // Workspace Logo Handling
        let selectedWsLogoFile = null;
        let wsLogoDataUrl = '';
        const wsLogoFileInput = document.getElementById('ws-logo-file-input');
        const wsLogoUrlInput = document.getElementById('ws-logo-url-input');
        const btnWsChooseLogo = document.getElementById('btn-ws-choose-logo');
        const btnWsRemoveLogo = document.getElementById('btn-ws-remove-logo');
        const wsLogoImgPreview = document.getElementById('ws-logo-img-preview');
        const wsLogoEmptyState = document.getElementById('ws-logo-empty-state');
        const wsLogoBox = document.getElementById('ws-logo-preview-box');
        const wsLogoDropzone = document.getElementById('ws-logo-dropzone');
        const dropPrompt = document.getElementById('ws-logo-drop-prompt');

        // Workspace Banner Handling
        let selectedWsBannerFile = null;
        let wsBannerDataUrl = '';
        const wsBannerFileInput = document.getElementById('ws-banner-file-input');
        const wsBannerUrlInput = document.getElementById('ws-banner-url-input');
        const btnWsChooseBanner = document.getElementById('btn-ws-choose-banner');
        const btnWsRemoveBanner = document.getElementById('btn-ws-remove-banner');
        const btnWsPickInternetBanner = document.getElementById('btn-ws-pick-internet-banner');
        const wsBannerDropzone = document.getElementById('ws-banner-dropzone');
        const bannerDropPrompt = document.getElementById('ws-banner-drop-prompt');

        const processImageFile = (file, maxDim = 1200) => {
            return new Promise((resolve, reject) => {
                if (!file || !file.type.startsWith('image/')) {
                    reject(new Error('Please select a valid image file (PNG, JPG, WEBP).'));
                    return;
                }

                const reader = new FileReader();
                reader.onload = (e) => {
                    const img = new Image();
                    img.onload = () => {
                        let w = img.width;
                        let h = img.height;

                        if (w > maxDim || h > maxDim) {
                            if (w > h) {
                                h = Math.round((h * maxDim) / w);
                                w = maxDim;
                            } else {
                                w = Math.round((w * maxDim) / h);
                                h = maxDim;
                            }
                        }

                        const canvas = document.createElement('canvas');
                        canvas.width = w;
                        canvas.height = h;
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, w, h);

                        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
                        canvas.toBlob((blob) => {
                            if (blob) {
                                const optimizedFile = new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".jpg", {
                                    type: 'image/jpeg',
                                    lastModified: Date.now()
                                });
                                resolve({ file: optimizedFile, dataUrl });
                            } else {
                                resolve({ file, dataUrl: e.target.result });
                            }
                        }, 'image/jpeg', 0.88);
                    };
                    img.onerror = () => {
                        resolve({ file, dataUrl: e.target.result });
                    };
                    img.src = e.target.result;
                };
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
        };

        const handleLogoSelection = async (file) => {
            if (!file) return;
            try {
                if (dropPrompt) dropPrompt.innerHTML = `<strong>Processing logo...</strong>`;
                const { file: optimizedFile, dataUrl } = await processImageFile(file, 800);
                selectedWsLogoFile = optimizedFile;
                wsLogoDataUrl = dataUrl;

                if (wsLogoImgPreview) {
                    wsLogoImgPreview.src = wsLogoDataUrl;
                    wsLogoImgPreview.style.display = 'block';
                }
                // Sync dynamic top-left logo in setup card header
                const headerLogoImg = document.getElementById('setup-header-logo-img');
                const headerLogoDefault = document.getElementById('setup-header-logo-default-icon');
                if (headerLogoImg) {
                    headerLogoImg.src = wsLogoDataUrl;
                    headerLogoImg.style.display = 'block';
                }
                if (headerLogoDefault) {
                    headerLogoDefault.style.display = 'none';
                }

                if (wsLogoEmptyState) wsLogoEmptyState.style.display = 'none';
                if (btnWsRemoveLogo) btnWsRemoveLogo.style.display = 'inline-block';
                if (btnWsChooseLogo) btnWsChooseLogo.textContent = 'Change';
                if (dropPrompt) dropPrompt.innerHTML = `<strong>Logo selected:</strong> ${file.name}`;
                if (wsLogoUrlInput) wsLogoUrlInput.value = '';
            } catch (err) {
                console.error("Logo processing error:", err);
                showAlert.error(err.message || 'Failed to process logo.');
            }
        };

        const handleBannerSelection = async (file) => {
            if (!file) return;
            try {
                if (bannerDropPrompt) bannerDropPrompt.innerHTML = `<strong>Processing banner...</strong>`;
                const { file: optimizedFile, dataUrl } = await processImageFile(file, 1920);
                selectedWsBannerFile = optimizedFile;
                wsBannerDataUrl = dataUrl;

                if (wsBannerDropzone) {
                    wsBannerDropzone.style.background = `url('${dataUrl}') center/cover no-repeat, #18181b`;
                }
                if (btnWsRemoveBanner) btnWsRemoveBanner.style.display = 'inline-block';
                if (btnWsChooseBanner) btnWsChooseBanner.textContent = 'Change';
                if (bannerDropPrompt) bannerDropPrompt.innerHTML = `<strong>Banner selected:</strong> ${file.name}`;
                if (wsBannerUrlInput) wsBannerUrlInput.value = '';
            } catch (err) {
                console.error("Banner processing error:", err);
                showAlert.error(err.message || 'Failed to process banner.');
            }
        };

        // Logo File Picker Events
        btnWsChooseLogo?.addEventListener('click', (e) => { e.stopPropagation(); wsLogoFileInput?.click(); });
        wsLogoBox?.addEventListener('click', (e) => { e.stopPropagation(); wsLogoFileInput?.click(); });
        wsLogoFileInput?.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) handleLogoSelection(file);
        });

        wsLogoUrlInput?.addEventListener('input', (e) => {
            const val = e.target.value.trim();
            if (val) {
                selectedWsLogoFile = null;
                wsLogoDataUrl = val;
                if (wsLogoImgPreview) {
                    wsLogoImgPreview.src = val;
                    wsLogoImgPreview.style.display = 'block';
                }
                const headerLogoImg = document.getElementById('setup-header-logo-img');
                const headerLogoDefault = document.getElementById('setup-header-logo-default-icon');
                if (headerLogoImg) {
                    headerLogoImg.src = val;
                    headerLogoImg.style.display = 'block';
                }
                if (headerLogoDefault) {
                    headerLogoDefault.style.display = 'none';
                }
                if (wsLogoEmptyState) wsLogoEmptyState.style.display = 'none';
                if (btnWsRemoveLogo) btnWsRemoveLogo.style.display = 'inline-block';
            }
        });

        btnWsRemoveLogo?.addEventListener('click', (e) => {
            e.stopPropagation();
            selectedWsLogoFile = null;
            wsLogoDataUrl = '';
            if (wsLogoFileInput) wsLogoFileInput.value = '';
            if (wsLogoUrlInput) wsLogoUrlInput.value = '';
            if (wsLogoImgPreview) {
                wsLogoImgPreview.src = '';
                wsLogoImgPreview.style.display = 'none';
            }
            const headerLogoImg = document.getElementById('setup-header-logo-img');
            const headerLogoDefault = document.getElementById('setup-header-logo-default-icon');
            if (headerLogoImg) {
                headerLogoImg.src = '';
                headerLogoImg.style.display = 'none';
            }
            if (headerLogoDefault) {
                headerLogoDefault.style.display = 'block';
            }
            if (wsLogoEmptyState) wsLogoEmptyState.style.display = 'flex';
            btnWsRemoveLogo.style.display = 'none';
            if (btnWsChooseLogo) btnWsChooseLogo.textContent = 'Upload File';
            if (dropPrompt) dropPrompt.innerHTML = 'Drag & drop square logo, or enter URL below.';
        });

        // Banner File & Presets Picker Events
        btnWsChooseBanner?.addEventListener('click', (e) => { e.stopPropagation(); wsBannerFileInput?.click(); });
        wsBannerFileInput?.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) handleBannerSelection(file);
        });

        btnWsPickInternetBanner?.addEventListener('click', (e) => {
            e.stopPropagation();
            openBannerPickerModal(wsBannerUrlInput?.value || wsBannerDataUrl, (chosenUrl) => {
                selectedWsBannerFile = null;
                wsBannerDataUrl = chosenUrl;
                if (wsBannerUrlInput) wsBannerUrlInput.value = chosenUrl;
                if (wsBannerDropzone) {
                    wsBannerDropzone.style.background = `url('${chosenUrl}') center/cover no-repeat, #18181b`;
                }
                if (btnWsRemoveBanner) btnWsRemoveBanner.style.display = 'inline-block';
                if (bannerDropPrompt) bannerDropPrompt.innerHTML = `<strong>Preset selected:</strong> Ready for workspace`;
                showAlert.success("Preset banner applied!");
            });
        });

        wsBannerUrlInput?.addEventListener('input', (e) => {
            const val = e.target.value.trim();
            if (val) {
                selectedWsBannerFile = null;
                wsBannerDataUrl = val;
                if (wsBannerDropzone) {
                    wsBannerDropzone.style.background = `url('${val}') center/cover no-repeat, #18181b`;
                }
                if (btnWsRemoveBanner) btnWsRemoveBanner.style.display = 'inline-block';
            }
        });

        btnWsRemoveBanner?.addEventListener('click', (e) => {
            e.stopPropagation();
            selectedWsBannerFile = null;
            wsBannerDataUrl = '';
            if (wsBannerFileInput) wsBannerFileInput.value = '';
            if (wsBannerUrlInput) wsBannerUrlInput.value = '';
            if (wsBannerDropzone) {
                wsBannerDropzone.style.background = 'linear-gradient(135deg, #18181b 0%, #27272a 100%)';
            }
            btnWsRemoveBanner.style.display = 'none';
            if (btnWsChooseBanner) btnWsChooseBanner.textContent = 'Upload';
            if (bannerDropPrompt) bannerDropPrompt.innerHTML = '<span style="font-size:0.74rem; font-weight:700;">Drag & drop banner or choose from library</span>';
        });

        const updateWsCurrPreview = (val) => {
            const sym = (val || '€').trim().substring(0, 4) || '€';
            if (wsCurrPreview) {
                const separator = /^[A-Za-z]+$/.test(sym) ? ' ' : '';
                wsCurrPreview.textContent = `${sym}${separator}1,250.00`;
            }
        };

        // Initialize Defaults (Example: United Kingdom country + EUR currency)
        if (wsCountrySelect) {
            const ukOption = Array.from(wsCountrySelect.options).find(o => o.value === 'United Kingdom');
            if (ukOption) {
                wsCountrySelect.value = 'United Kingdom';
                if (wsRegionInput && !wsRegionInput.value) {
                    wsRegionInput.value = 'England';
                }
            } else if (wsCountrySelect.options.length > 1) {
                wsCountrySelect.selectedIndex = 1;
            }

            wsCountrySelect.addEventListener('change', () => {
                const selectedOpt = wsCountrySelect.options[wsCountrySelect.selectedIndex];
                if (!selectedOpt) return;
                const defReg = selectedOpt.dataset.region || '';
                if (wsRegionInput && !wsRegionInput.value && defReg) {
                    wsRegionInput.value = defReg;
                }
            });
        }

        if (wsCurrencySelect) {
            // Default currency EUR per explicit user prompt requirement
            const eurOption = Array.from(wsCurrencySelect.options).find(o => o.value === 'EUR');
            if (eurOption) {
                wsCurrencySelect.value = 'EUR';
                if (wsCurrInput) wsCurrInput.value = '€';
                updateWsCurrPreview('€');
            } else if (wsCurrencySelect.options.length > 1) {
                wsCurrencySelect.selectedIndex = 1;
                const opt = wsCurrencySelect.options[wsCurrencySelect.selectedIndex];
                if (wsCurrInput) wsCurrInput.value = opt.dataset.currencySymbol || '$';
                updateWsCurrPreview(opt.dataset.currencySymbol || '$');
            }

            wsCurrencySelect.addEventListener('change', () => {
                const opt = wsCurrencySelect.options[wsCurrencySelect.selectedIndex];
                if (opt && opt.dataset.currencySymbol && wsCurrInput) {
                    wsCurrInput.value = opt.dataset.currencySymbol;
                    updateWsCurrPreview(opt.dataset.currencySymbol);
                }
            });
        }

        if (wsCurrInput) {
            wsCurrInput.addEventListener('input', (e) => {
                updateWsCurrPreview(e.target.value);
            });
        }

        setupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const currentUser = authService.getCurrentUser();
            if (!currentUser) return;

            const termsBox = document.getElementById('ws-terms-agreement');
            if (termsBox && !termsBox.checked) {
                showAlert.error('Please accept the Terms & Conditions and Privacy Policy to create your workspace.');
                termsBox.focus();
                return;
            }
            
            const btn = setupForm.querySelector('button[type="submit"]');
            btn.disabled = true;
            btn.textContent = 'Creating Workspace...';
            
            const wsName = (document.getElementById('ws-name')?.value || "").trim();
            const wsTradeName = (document.getElementById('ws-trade-name')?.value || wsName).trim();
            const wsIndustry = (document.getElementById('ws-industry')?.value || "General Commercial").trim();
            const descInput = document.getElementById('ws-desc');
            
            // Country & Region (Independent)
            const selectedCountryName = wsCountrySelect?.value || "United Kingdom";
            const matchedCountry = COUNTRIES_LIST.find(c => c.name === selectedCountryName) || {
                code: 'GB', name: 'United Kingdom', flag: '🇬🇧', region: 'England'
            };
            const regionVal = (document.getElementById('ws-region')?.value || matchedCountry.region || "").trim();
            const saleGeographyVal = document.querySelector('input[name="ws-sale-geography"]:checked')?.value === 'MULTI_COUNTRY'
                ? 'MULTI_COUNTRY'
                : 'SINGLE_COUNTRY';

            // Currency & Symbol (Independent)
            const selectedCurrCode = wsCurrencySelect?.value || "EUR";
            const matchedCurr = CURRENCY_LIST.find(c => c.code === selectedCurrCode) || {
                code: 'EUR', name: 'Euro', symbol: '€'
            };
            const chosenSymbol = (wsCurrInput?.value || matchedCurr.symbol || "€").trim().substring(0, 4) || "€";

            let finalLogoUrl = (wsLogoUrlInput?.value || wsLogoDataUrl || '').trim();
            let finalBannerUrl = (wsBannerUrlInput?.value || wsBannerDataUrl || '').trim();

            if (selectedWsLogoFile) {
                try {
                    btn.textContent = 'Uploading Workspace Logo...';
                    finalLogoUrl = await storageService.uploadImage(selectedWsLogoFile, currentUser.uid);
                } catch (uploadErr) {
                    console.warn("Logo storage upload failed, saving local data url:", uploadErr);
                    finalLogoUrl = wsLogoDataUrl || '';
                }
            }

            if (selectedWsBannerFile) {
                try {
                    btn.textContent = 'Uploading Workspace Banner...';
                    finalBannerUrl = await storageService.uploadImage(selectedWsBannerFile, currentUser.uid);
                } catch (uploadErr) {
                    console.warn("Banner storage upload failed, saving local data url:", uploadErr);
                    finalBannerUrl = wsBannerDataUrl || '';
                }
            }

            const workspaceData = {
                name: wsName,
                tradeName: wsTradeName,
                industry: wsIndustry,
                tagline: (descInput?.value || "Build • Manage • Sell • Scale").trim(),
                description: (descInput?.value || "Main").trim(),
                phone: (document.getElementById('ws-phone')?.value || "").trim(),
                supportPhone: (document.getElementById('ws-support-phone')?.value || "").trim(),
                website: (document.getElementById('ws-website')?.value || "").trim(),
                taxId: (document.getElementById('ws-tax-id')?.value || "").trim(),
                address: (document.getElementById('ws-address')?.value || "").trim(),
                businessAddress: (document.getElementById('ws-address')?.value || "").trim(),
                email: (document.getElementById('ws-email')?.value || currentUser.email || "").trim(),
                adminName: currentUser.displayName || wsName || "Admin",
                adminEmail: currentUser.email || "",
                
                // Explicit Country and Region
                country: selectedCountryName,
                countryName: selectedCountryName,
                countryCode: matchedCountry.code,
                operatedCountry: selectedCountryName,
                region: regionVal,
                saleGeography: saleGeographyVal,

                // Explicit Currency fields
                currencyCode: matchedCurr.code,
                currencyName: matchedCurr.name,
                currencySymbol: chosenSymbol,
                currency: chosenSymbol,

                // Authority System: Role 1 Administrator
                workspaceRole: 1,
                role: 'CREATOR_ADMIN',
                roleTag: 'Admin',
                workspaceStatus: 'Active',

                logoUrl: finalLogoUrl,
                logo: finalLogoUrl,
                bannerUrl: finalBannerUrl,
                banner: finalBannerUrl
            };
            
            try {
                btn.textContent = 'Finalizing Workspace...';
                setAppCurrencySymbol(chosenSymbol);
                await firestoreService.createWorkspace(currentUser.uid, currentUser.email, workspaceData);
                showAlert.success('Workspace created successfully!');
                window.location.href = '/app.html';
            } catch (error) {
                console.error("Create Workspace Error:", error);
                showAlert.error('Failed to create workspace. Please try again.');
                btn.disabled = false;
                btn.textContent = 'Initialize Workspace & Launch Console →';
            }
        });
    }

    // Logout Button
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            const confirmed = await showAlert.confirm(
                'Are you sure you want to log out?<br>You will need to sign in again to access your account.',
                'Log Out',
                { confirmText: 'Log Out', cancelText: 'Cancel' }
            );
            if (confirmed) {
                try {
                    await authService.logout();
                    window.location.href = '/index.html';
                } catch (error) {
                    showAlert.error('An error occurred while logging out.');
                }
            }
        });
    }

    // Change Account Buttons (Opens Rapid Account Switcher Modal)
    const attachAccountSwitcherTriggers = () => {
        const triggers = [
            document.getElementById('sidebar-switch-account-btn'),
            document.getElementById('launcher-change-account-btn'),
            document.getElementById('setup-change-account-btn')
        ];

        triggers.forEach(btn => {
            if (btn) {
                btn.onclick = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const user = authService.getCurrentUser();
                    if (btn.id === 'setup-change-account-btn') {
                        showAlert.info('Choose an account to switch to.');
                    }
                    openAccountSwitcherModal(user);
                };
            }
        });

        // Also make bottom-left user info card clickable to view profile / switch account
        const userCard = document.getElementById('sidebar-user-card');
        if (userCard) {
            userCard.onclick = () => {
                window.location.hash = '#/profile';
            };
        }
    };

    attachAccountSwitcherTriggers();
};

/**
 * Universal Color Theme Applier (Glow Red, Glow Blue, Glow Green)
 */
export function applyTheme(themeName) {
    const valid = ['red', 'blue', 'green', 'enterprise', 'monochrome'].includes(themeName) ? themeName : 'enterprise';
    if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.setAttribute('data-theme', valid);
    }
    try {
        localStorage.setItem('pricelister_theme', valid);
    } catch (e) {}
    if (typeof window !== 'undefined') {
        window.__activeTheme = valid;
        window.dispatchEvent(new CustomEvent('themechange', { detail: { theme: valid } }));
    }
}

// Auto-apply theme immediately on file import
try {
    const savedTheme = localStorage.getItem('pricelister_theme') || 'enterprise';
    applyTheme(savedTheme);
} catch (e) {}


