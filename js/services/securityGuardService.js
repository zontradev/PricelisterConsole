/**
 * PriceLister — Workspace Security Guard & Historical Audit Trail Service
 *
 * Implements:
 * 1. 2-Level Workspace Deletion Verification (Admin only; Co-Admin blocked):
 *    - Step 1: Standard "Are you sure?" confirmation detailing real workspace assets.
 *    - Step 2: Final permanent modal (reference style) requiring "DELETE-WORKSPACE" + checkbox.
 * 2. Role-specific Worker Removal (INDEPENDENT of Type Verify toggle):
 *    - Co-Admin removing worker: MUST type "Remove-Worker" (always required).
 *    - Admin removing worker: Simple confirmation only (no typed check).
 * 3. Workspace Security Layer — "Type Verify for Deletion" toggle:
 *    - Default: ENABLED (true), scope: "workers_only" | "workers_and_coadmins".
 *    - When applicable, deleting ANY Category / Invoice / Product / Linked Alternative
 *      requires typing "REMOVE" with confirm button labeled "Remove".
 * 4. Historical Audit Trail Tree:
 *    - Date-grouped tree showing exact Who (Role + email), What (action + diff), When (date + time).
 *    - Stored locally immediately and mirrored to Firestore `Workspaces/{adminUid}/AuditLogs`.
 */

import { showAlert } from '../alert-handler.js';
import { getUserRestrictions } from '../auth-handler.js';
import { escapeHtml, formatDateByPattern } from '../utilities.js';
import {
    generateWorkspaceDeleteChallenge,
    generateItemDeleteChallenge,
    generateWorkerRemovalChallenge,
    verifySecurityCodeExact
} from './securityCodeEngine.js';
import { supabaseRepository } from './supabaseRepository.js';
import { getFirestore, collection, addDoc, getDocs, query, orderBy, limit } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
import { firebaseApp } from '../../firebase/firebase-config.js';

const db = getFirestore(firebaseApp);

const POLICY_STORAGE_PREFIX = 'pricelister_security_policy_';
const AUDIT_STORAGE_PREFIX = 'pricelister_audit_trail_';
const MAX_LOCAL_AUDIT_ENTRIES = 500;
const STYLE_ID = 'pl-security-guard-styles';

function resolveWsId(workspaceId) {
    return (
        workspaceId ||
        (typeof window !== 'undefined' && (window.__activeWorkspace?.adminUid || window.__activeWorkspace?.workspaceId || window.__activeWorkspace?.id)) ||
        localStorage.getItem('pricelister_active_ws') ||
        'default'
    );
}

function isDemoWorkspace(workspaceId) {
    const id = resolveWsId(workspaceId);
    return (
        id === 'ws_dev_mock' ||
        id === 'dev-mock-uid' ||
        (typeof localStorage !== 'undefined' && localStorage.getItem('pricelister_demo_mode') === 'true') ||
        (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelister_explicit_demo') === 'true')
    );
}

function injectSecurityDialogStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        @keyframes plSecFade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes plSecPop {
            from { opacity: 0; transform: translateY(10px) scale(0.96); }
            to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .pl-sec-overlay {
            position: fixed;
            inset: 0;
            z-index: 100060;
            background: rgba(15, 23, 42, 0.52);
            backdrop-filter: blur(6px);
            -webkit-backdrop-filter: blur(6px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
            animation: plSecFade 180ms ease forwards;
        }
        .pl-sec-dialog {
            position: relative;
            width: min(510px, calc(100vw - 24px));
            max-height: calc(100dvh - 32px);
            overflow-y: auto;
            background: #ffffff;
            color: #111827;
            border: 1px solid #e5e7eb;
            border-radius: 16px;
            padding: 22px 24px 20px;
            box-shadow: 0 28px 70px -16px rgba(15, 23, 42, 0.32);
            animation: plSecPop 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
            box-sizing: border-box;
            font-family: inherit;
        }
        .pl-sec-top {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 14px;
        }
        .pl-sec-icon {
            width: 38px;
            height: 38px;
            border-radius: 999px;
            background: #dc2626;
            color: #ffffff;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-weight: 900;
            font-size: 1.15rem;
            flex-shrink: 0;
            box-shadow: 0 6px 16px -4px rgba(220, 38, 38, 0.42);
        }
        .pl-sec-icon.orange {
            background: #d9461f;
            box-shadow: 0 6px 16px -4px rgba(217, 70, 31, 0.4);
        }
        .pl-sec-close {
            width: 34px;
            height: 34px;
            min-height: 34px !important;
            border-radius: 8px;
            border: 1px solid transparent;
            background: transparent;
            color: #64748b;
            font-size: 1.35rem;
            line-height: 1;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
        }
        .pl-sec-close:hover {
            background: #f1f5f9;
            color: #111827;
        }
        .pl-sec-title {
            margin: 0 0 8px 0;
            font-size: 1.24rem;
            font-weight: 800;
            letter-spacing: -0.02em;
            color: #111827;
            line-height: 1.28;
        }
        .pl-sec-desc {
            margin: 0 0 14px 0;
            font-size: 0.88rem;
            line-height: 1.52;
            color: #374151;
        }
        .pl-sec-warning {
            display: flex;
            align-items: flex-start;
            gap: 9px;
            padding: 11px 13px;
            border-radius: 10px;
            background: #fff8eb;
            border: 1px solid #f5d89a;
            color: #6b4511;
            font-size: 0.82rem;
            line-height: 1.46;
            margin-bottom: 16px;
        }
        .pl-sec-label {
            display: block;
            font-size: 0.84rem;
            font-weight: 600;
            color: #1f2937;
            margin-bottom: 7px;
        }
        .pl-sec-input {
            width: 100%;
            height: 44px;
            padding: 0 12px;
            border: 1.5px solid #cbd5e1;
            border-radius: 9px;
            font-size: 0.92rem;
            font-weight: 600;
            color: #111827;
            background: #ffffff;
            outline: none;
            box-sizing: border-box;
            transition: border-color 150ms ease, box-shadow 150ms ease;
            font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        }
        .pl-sec-input:focus {
            border-color: #64748b;
            box-shadow: 0 0 0 3px rgba(100, 116, 139, 0.14);
        }
        .pl-sec-input.valid {
            border-color: #16a34a;
            box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.12);
        }
        .pl-sec-check-row {
            display: flex;
            align-items: flex-start;
            gap: 9px;
            margin-top: 13px;
            font-size: 0.82rem;
            color: #1f2937;
            line-height: 1.42;
            cursor: pointer;
            user-select: none;
        }
        .pl-sec-check-row input {
            width: 16px;
            height: 16px;
            margin-top: 2px;
            accent-color: #111827;
            flex-shrink: 0;
        }
        .pl-sec-footer {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 10px;
            margin-top: 20px;
            flex-wrap: wrap;
        }
        .pl-sec-btn-cancel {
            height: 40px;
            padding: 0 16px;
            border-radius: 9px;
            border: 1px solid #d1d5db;
            background: #ffffff;
            color: #111827;
            font-size: 0.86rem;
            font-weight: 700;
            cursor: pointer;
            font-family: inherit;
        }
        .pl-sec-btn-cancel:hover {
            background: #f9fafb;
        }
        .pl-sec-btn-danger {
            height: 40px;
            padding: 0 18px;
            border-radius: 9px;
            border: 1px solid #b91c1c;
            background: #c82333;
            color: #ffffff;
            font-size: 0.86rem;
            font-weight: 700;
            display: inline-flex;
            align-items: center;
            gap: 7px;
            cursor: pointer;
            font-family: inherit;
            transition: opacity 140ms ease, background-color 140ms ease;
        }
        .pl-sec-btn-danger:hover:not(:disabled) {
            background: #a71d2a;
        }
        .pl-sec-btn-danger:disabled {
            opacity: 0.42;
            cursor: not-allowed;
        }
        @media (max-width: 480px) {
            .pl-sec-dialog { padding: 18px 16px 16px; }
            .pl-sec-footer { flex-direction: column-reverse; align-items: stretch; }
            .pl-sec-btn-cancel, .pl-sec-btn-danger { width: 100%; justify-content: center; height: 44px; }
        }
    `;
    document.head.appendChild(style);
}

/**
 * Resolve current user's workspace governance role: 'ADMIN' | 'CO_ADMIN' | 'WORKER'
 */
export function getActorRole(workspaceId, currentUser = null) {
    const ws = (typeof window !== 'undefined' && window.__activeWorkspace) || {};
    const restrictions = getUserRestrictions() || {};
    const uid = currentUser?.uid || '';
    const email = (currentUser?.email || '').trim().toLowerCase();

    const isOwner = Boolean(
        restrictions.isCreator ||
        isDemoWorkspace(workspaceId) ||
        (uid && ws.adminUid && ws.adminUid === uid) ||
        (uid && ws.workspaceId && ws.workspaceId === uid) ||
        (email && ws.adminEmail && ws.adminEmail.toLowerCase() === email)
    );

    if (isOwner) return 'ADMIN';

    const roleUpper = String(ws.myRole || restrictions.role || '').trim().toUpperCase();
    if (
        restrictions.isCoAdmin ||
        roleUpper === 'CO-ADMIN' ||
        roleUpper === 'CO_ADMIN' ||
        roleUpper === 'COADMIN' ||
        ws.myWorkspaceRole === 2
    ) {
        return 'CO_ADMIN';
    }

    if (roleUpper === 'ADMIN' || roleUpper === 'ADMINISTRATOR' || ws.myWorkspaceRole === 1) {
        return 'ADMIN';
    }

    return 'WORKER';
}

export function getRoleDisplayLabel(role) {
    if (role === 'ADMIN') return 'Admin';
    if (role === 'CO_ADMIN') return 'Co-Admin';
    return 'Worker';
}

/**
 * Workspace Security Layer policy (Type Verify for Deletion).
 * Default: enabled = true, scope = 'workers_only'.
 */
export function getSecurityPolicy(workspaceId) {
    const wsId = resolveWsId(workspaceId);
    const ws = (typeof window !== 'undefined' && window.__activeWorkspace) || {};

    if (typeof ws.typeVerifyEnabled === 'boolean') {
        return {
            typeVerifyEnabled: ws.typeVerifyEnabled,
            typeVerifyScope: ws.typeVerifyScope === 'workers_and_coadmins' ? 'workers_and_coadmins' : 'workers_only',
            difficultTypo: Boolean(ws.difficultTypo)
        };
    }

    try {
        const raw = localStorage.getItem(POLICY_STORAGE_PREFIX + wsId);
        if (raw) {
            const parsed = JSON.parse(raw);
            return {
                typeVerifyEnabled: parsed?.typeVerifyEnabled !== false,
                typeVerifyScope: parsed?.typeVerifyScope === 'workers_and_coadmins' ? 'workers_and_coadmins' : 'workers_only',
                difficultTypo: Boolean(parsed?.difficultTypo)
            };
        }
    } catch (_) {}

    return {
        typeVerifyEnabled: true,
        typeVerifyScope: 'workers_only',
        difficultTypo: false
    };
}

export function saveSecurityPolicyLocal(workspaceId, policy) {
    const wsId = resolveWsId(workspaceId);
    const normalized = {
        typeVerifyEnabled: Boolean(policy?.typeVerifyEnabled),
        typeVerifyScope: policy?.typeVerifyScope === 'workers_and_coadmins' ? 'workers_and_coadmins' : 'workers_only',
        difficultTypo: Boolean(policy?.difficultTypo)
    };
    try {
        localStorage.setItem(POLICY_STORAGE_PREFIX + wsId, JSON.stringify(normalized));
    } catch (_) {}
    if (typeof window !== 'undefined' && window.__activeWorkspace) {
        window.__activeWorkspace.typeVerifyEnabled = normalized.typeVerifyEnabled;
        window.__activeWorkspace.typeVerifyScope = normalized.typeVerifyScope;
        window.__activeWorkspace.difficultTypo = normalized.difficultTypo;
    }
    return normalized;
}

export function shouldRequireTypeVerifyForItemDelete(workspaceId, currentUser = null) {
    const policy = getSecurityPolicy(workspaceId);
    if (!policy.typeVerifyEnabled) return false;
    const role = getActorRole(workspaceId, currentUser);
    if (role === 'WORKER') return true;
    if (role === 'CO_ADMIN' && policy.typeVerifyScope === 'workers_and_coadmins') return true;
    return false;
}

/**
 * Prototype-styled typed confirmation dialog (matches reference screenshot).
 */
export function openTypedVerifyDialog({
    title = 'Confirm Permanent Action',
    description = '',
    warningText = '',
    confirmPhrase = 'REMOVE',
    placeholder = '',
    confirmButtonText = 'Remove',
    cancelButtonText = 'Cancel',
    requireCheckbox = false,
    checkboxLabel = 'I understand that this data is irreversible and cannot be recovered.',
    accent = 'orange',
    caseSensitive = true,
    blockPaste = false
} = {}) {
    return new Promise((resolve) => {
        injectSecurityDialogStyles();
        const existing = document.getElementById('pl-sec-verify-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'pl-sec-verify-overlay';
        overlay.className = 'pl-sec-overlay';
        overlay.innerHTML = `
            <div class="pl-sec-dialog" role="alertdialog" aria-modal="true" aria-labelledby="pl-sec-dlg-title">
                <div class="pl-sec-top">
                    <span class="pl-sec-icon ${accent === 'orange' ? 'orange' : ''}" aria-hidden="true">!</span>
                    <button type="button" class="pl-sec-close" id="pl-sec-close-btn" aria-label="Close">&times;</button>
                </div>
                <h2 class="pl-sec-title" id="pl-sec-dlg-title">${escapeHtml(title)}</h2>
                ${description ? `<p class="pl-sec-desc">${description}</p>` : ''}
                ${warningText ? `
                    <div class="pl-sec-warning">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" style="flex-shrink:0; margin-top:2px;"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                        <div>${warningText}</div>
                    </div>
                ` : ''}
                <label class="pl-sec-label" for="pl-sec-phrase-input">
                    To confirm, type <strong style="user-select:none; -webkit-user-select:none; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:5px; padding:1px 6px; color:#111827;">${escapeHtml(confirmPhrase)}</strong> in the box below:
                </label>
                <input type="text" id="pl-sec-phrase-input" class="pl-sec-input" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="${escapeHtml(placeholder || 'Type exact code here')}" />
                <div style="font-size:0.72rem; color:#64748b; margin-top:5px;">
                    ${caseSensitive ? 'Exact case-sensitive match required (A ≠ a).' : ''}${blockPaste ? ' Manual typing required.' : ''}
                </div>
                ${requireCheckbox ? `
                    <label class="pl-sec-check-row">
                        <input type="checkbox" id="pl-sec-agree-chk" />
                        <span>${escapeHtml(checkboxLabel)}</span>
                    </label>
                ` : ''}
                <div class="pl-sec-footer">
                    <button type="button" class="pl-sec-btn-cancel" id="pl-sec-cancel-btn">${escapeHtml(cancelButtonText)}</button>
                    <button type="button" class="pl-sec-btn-danger" id="pl-sec-confirm-btn" disabled>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>
                        <span>${escapeHtml(confirmButtonText)}</span>
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const inputEl = overlay.querySelector('#pl-sec-phrase-input');
        const chkEl = overlay.querySelector('#pl-sec-agree-chk');
        const confirmBtn = overlay.querySelector('#pl-sec-confirm-btn');

        let settled = false;
        const finish = (val) => {
            if (settled) return;
            settled = true;
            document.removeEventListener('keydown', onKey);
            if (overlay.__plOverlayId && window.__mobileDialogEngine) {
                const oid = overlay.__plOverlayId;
                overlay.__plOverlayId = null;
                window.__mobileDialogEngine.unregister(oid, { skipHistoryBack: true });
            }
            overlay.remove();
            resolve(val);
        };

        const onKey = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                finish(false);
            } else if (e.key === 'Enter' && confirmBtn && !confirmBtn.disabled) {
                e.preventDefault();
                finish(true);
            }
        };
        document.addEventListener('keydown', onKey);

        if (window.__mobileDialogEngine && typeof window.__mobileDialogEngine.register === 'function') {
            overlay.__plOverlayId = window.__mobileDialogEngine.register({
                type: 'dialog',
                el: overlay.querySelector('.pl-sec-dialog') || overlay,
                lockScroll: true,
                pushHistory: true,
                close: () => finish(false)
            });
        }

        const validate = () => {
            const rawVal = inputEl?.value || '';
            const matches = caseSensitive
                ? verifySecurityCodeExact(rawVal, confirmPhrase)
                : verifySecurityCodeExact(rawVal.trim().toLowerCase(), String(confirmPhrase).trim().toLowerCase());
            const agreed = requireCheckbox ? Boolean(chkEl?.checked) : true;
            if (inputEl) inputEl.classList.toggle('valid', matches);
            if (confirmBtn) confirmBtn.disabled = !(matches && agreed);
        };

        if (blockPaste && inputEl) {
            inputEl.addEventListener('paste', (e) => e.preventDefault());
            inputEl.addEventListener('drop', (e) => e.preventDefault());
        }

        inputEl?.addEventListener('input', validate);
        chkEl?.addEventListener('change', validate);
        overlay.querySelector('#pl-sec-close-btn')?.addEventListener('click', () => finish(false));
        overlay.querySelector('#pl-sec-cancel-btn')?.addEventListener('click', () => finish(false));
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) finish(false);
        });
        confirmBtn?.addEventListener('click', () => {
            if (!confirmBtn.disabled) finish(true);
        });

        setTimeout(() => inputEl?.focus(), 60);
    });
}

/**
 * 2-Level Workspace Deletion Verification + Supabase Server Verification Gate (Admin only).
 * Always uses a fresh random exact-match (A/a) challenge independent of `difficultTypo`.
 */
export async function confirmWorkspaceDeleteTwoStep({
    workspaceId = '',
    currentUser = null,
    workspaceName = 'this workspace',
    productsCount = 0,
    invoicesCount = 0,
    categoriesCount = 0,
    contactsCount = 0,
    membersCount = 0
} = {}) {
    // Level 1: Standard Are You Sure?
    const step1 = await showAlert.confirm(
        `Are you sure you want to delete "${workspaceName}"? This will remove all synced PriceLister records including ${productsCount} product(s), ${invoicesCount} invoice(s), ${categoriesCount} category(ies), and ${contactsCount} contact profile(s).`,
        'Step 1 of 2 — Confirm Deletion',
        { confirmText: 'Continue to Verification', cancelText: 'Cancel', isDestructive: true }
    );
    if (!step1) return false;

    // Server-side Supabase Verification Gate (pauses deletion if identity/role/members check fails)
    if (!isDemoWorkspace(workspaceId)) {
        const wsAdminUid = (typeof window !== 'undefined' && window.__activeWorkspace?.adminUid) || workspaceId;
        const verifyRes = await supabaseRepository.verifyWorkspaceDeleteIdentity(wsAdminUid, currentUser);
        if (!verifyRes?.verified) {
            showAlert.error(verifyRes?.reason || 'Supabase could not verify your admin identity. Workspace deletion is paused.');
            return false;
        }
    }

    // Level 2: Final Permanent Alert with random exact-match (A/a) anti-bot challenge
    const challenge = generateWorkspaceDeleteChallenge();
    return await openTypedVerifyDialog({
        title: `Delete Workspace "${workspaceName}"?`,
        description: `This action is permanent and cannot be undone. All <strong>${productsCount}</strong> product(s), <strong>${invoicesCount}</strong> invoice(s), <strong>${categoriesCount}</strong> category(ies), <strong>${contactsCount}</strong> customer/client/business profile(s), receipts, and workspace settings will be permanently removed from PriceLister servers.`,
        warningText: `<strong>Server Verified:</strong> Deleting this workspace will immediately disconnect ${membersCount > 0 ? `${membersCount} team member(s) and ` : ''}all linked PriceLister Android and web sessions, clearing synced backups and media assets.`,
        confirmPhrase: challenge.code,
        placeholder: 'Type exact code shown above',
        confirmButtonText: 'Delete Workspace',
        cancelButtonText: 'Cancel',
        requireCheckbox: true,
        checkboxLabel: 'I understand that this data is irreversible and cannot be recovered.',
        accent: 'orange',
        caseSensitive: true,
        blockPaste: challenge.blockPaste
    });
}

/**
 * Role-specific Worker Removal Verification (INDEPENDENT of Type Verify toggle).
 * - Co-Admin: Uses `Remove-Worker` (or random difficult code when Difficult Typo is enabled).
 * - Admin: Simple "Are you sure?" confirm (no typing required).
 */
export async function confirmWorkerRemoval({ workspaceId, currentUser, targetEmail = '', targetName = '' } = {}) {
    const role = getActorRole(workspaceId, currentUser);
    const displayTarget = targetName || targetEmail || 'this worker';

    if (role === 'CO_ADMIN') {
        const policy = getSecurityPolicy(workspaceId);
        const challenge = generateWorkerRemovalChallenge(Boolean(policy.difficultTypo));
        return await openTypedVerifyDialog({
            title: `Remove "${displayTarget}"?`,
            description: `Removing <strong>${escapeHtml(targetEmail || displayTarget)}</strong> immediately revokes their access to this workspace across PriceLister Android and Web Console.`,
            warningText: `<strong>Co-Admin Verification Required:</strong> Enter the exact security code below to confirm removing a team member.`,
            confirmPhrase: challenge.code,
            placeholder: 'Type exact code shown above',
            confirmButtonText: 'Remove Worker',
            cancelButtonText: 'Cancel',
            requireCheckbox: false,
            accent: 'orange',
            caseSensitive: true,
            blockPaste: challenge.blockPaste
        });
    }

    // Admin: Simple confirm only (no type verification)
    return await showAlert.confirm(
        `Are you sure you want to remove ${displayTarget}${targetEmail && targetName ? ` (${targetEmail})` : ''}? They will lose access to this workspace immediately.`,
        'Remove Worker',
        { confirmText: 'Remove', cancelText: 'Cancel', isDestructive: true }
    );
}

/**
 * Item Deletion Guard for Category / Invoice / Product / Linked Alternative.
 * Follows the workspace "Type Verify for Deletion", scope, and "Difficult Typo" settings.
 */
export async function confirmItemDeletion({
    workspaceId,
    currentUser,
    itemType = 'item',
    itemName = '',
    fallbackConfirmMsg = ''
} = {}) {
    const needsTypeVerify = shouldRequireTypeVerifyForItemDelete(workspaceId, currentUser);
    const label = itemName ? `"${itemName}"` : `this ${itemType.toLowerCase()}`;

    if (needsTypeVerify) {
        const policy = getSecurityPolicy(workspaceId);
        const challenge = generateItemDeleteChallenge(Boolean(policy.difficultTypo));
        return await openTypedVerifyDialog({
            title: `Remove ${itemType} ${itemName ? `"${itemName}"` : ''}?`,
            description: `This ${escapeHtml(itemType.toLowerCase())} will be removed from the workspace. Connected members and devices will reflect this change after sync.`,
            warningText: `<strong>Type Verify Enabled:</strong> Workspace security requires entering the exact code below before deleting ${escapeHtml(itemType.toLowerCase())} records.`,
            confirmPhrase: challenge.code,
            placeholder: 'Type exact code shown above',
            confirmButtonText: 'Remove',
            cancelButtonText: 'Cancel',
            requireCheckbox: false,
            accent: 'orange',
            caseSensitive: true,
            blockPaste: challenge.blockPaste
        });
    }

    return await showAlert.confirm(
        fallbackConfirmMsg || `Are you sure you want to delete ${label}?`,
        `Delete ${itemType}`,
        { confirmText: 'Remove', cancelText: 'Cancel', isDestructive: true }
    );
}

// ============================================================================================
// HISTORICAL AUDIT TRAIL TREE (Who • What • When)
// ============================================================================================

function readLocalAuditLogs(wsId) {
    try {
        const raw = localStorage.getItem(AUDIT_STORAGE_PREFIX + wsId);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

function writeLocalAuditLogs(wsId, list) {
    try {
        localStorage.setItem(
            AUDIT_STORAGE_PREFIX + wsId,
            JSON.stringify((Array.isArray(list) ? list : []).slice(0, MAX_LOCAL_AUDIT_ENTRIES))
        );
    } catch (_) {}
}

export async function recordAuditLog(workspaceId, {
    action = 'Updated record',
    category = 'Settings', // 'Settings' | 'Security' | 'Team' | 'Catalog' | 'Invoices'
    target = '',
    details = '',
    actorRole = '',
    actorEmail = '',
    actorName = '',
    currentUser = null,
    timestamp = Date.now()
} = {}) {
    const wsId = resolveWsId(workspaceId);
    const resolvedRole = actorRole || getRoleDisplayLabel(getActorRole(wsId, currentUser));
    const resolvedEmail = actorEmail || currentUser?.email || (typeof window !== 'undefined' && window.__activeWorkspace?.myEmail) || 'unknown';
    const resolvedName = actorName || currentUser?.displayName || '';

    const entry = {
        id: `aud_${timestamp}_${Math.random().toString(36).slice(2, 7)}`,
        action: String(action || 'Updated record').trim(),
        category: String(category || 'Settings').trim(),
        target: String(target || '').trim(),
        details: String(details || '').trim(),
        actorRole: resolvedRole,
        actorEmail: resolvedEmail,
        actorName: resolvedName,
        timestamp: Number(timestamp) || Date.now()
    };

    // Save locally immediately so Admin sees it instantaneously
    const localList = readLocalAuditLogs(wsId);
    localList.unshift(entry);
    writeLocalAuditLogs(wsId, localList);

    // Mirror to Firestore AuditLogs subcollection when live
    if (!isDemoWorkspace(wsId)) {
        try {
            const adminUid = (typeof window !== 'undefined' && window.__activeWorkspace?.adminUid) || wsId;
            await addDoc(collection(db, 'Workspaces', adminUid, 'AuditLogs'), entry);
        } catch (err) {
            console.debug('[AuditTrail] Firestore mirror skipped:', err?.message || err);
        }
    }

    return entry;
}

export async function getAuditLogs(workspaceId, { syncRemote = true } = {}) {
    const wsId = resolveWsId(workspaceId);
    const local = readLocalAuditLogs(wsId);
    const byId = new Map();
    local.forEach((item) => {
        if (item && item.id) byId.set(item.id, item);
    });

    if (syncRemote && !isDemoWorkspace(wsId)) {
        try {
            const adminUid = (typeof window !== 'undefined' && window.__activeWorkspace?.adminUid) || wsId;
            const q = query(collection(db, 'Workspaces', adminUid, 'AuditLogs'), orderBy('timestamp', 'desc'), limit(200));
            const snap = await getDocs(q);
            snap.forEach((docSnap) => {
                const d = docSnap.data();
                const key = d?.id || docSnap.id;
                if (key && !byId.has(key)) {
                    byId.set(key, { ...d, id: key });
                }
            });
            const merged = Array.from(byId.values()).sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
            writeLocalAuditLogs(wsId, merged);
            return merged;
        } catch (err) {
            console.debug('[AuditTrail] Remote fetch skipped:', err?.message || err);
        }
    }

    return Array.from(byId.values()).sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
}

export function renderAuditTrailTreeHtml(logs, { filterCategory = 'all', searchQuery = '' } = {}) {
    const q = String(searchQuery || '').trim().toLowerCase();
    const filtered = (Array.isArray(logs) ? logs : []).filter((item) => {
        if (!item) return false;
        if (filterCategory && filterCategory !== 'all' && String(item.category || '').toLowerCase() !== filterCategory.toLowerCase()) {
            return false;
        }
        if (q) {
            const hay = `${item.action} ${item.target} ${item.details} ${item.actorRole} ${item.actorEmail} ${item.category}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    if (filtered.length === 0) {
        return `
            <div style="padding:1.5rem 1rem; text-align:center; color:#64748b; font-size:0.84rem; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:12px;">
                No audit events recorded${q || filterCategory !== 'all' ? ' for this filter' : ' yet'}. Changes to settings, team, security, and records will appear here as a dated tree.
            </div>
        `;
    }

    // Group by calendar date (YYYY-MM-DD key, preserving newest-first order)
    const groups = new Map();
    filtered.forEach((item) => {
        const dt = new Date(Number(item.timestamp) || Date.now());
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
        const label = dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        if (!groups.has(key)) groups.set(key, { label, dateMs: dt.getTime(), items: [] });
        groups.get(key).items.push(item);
    });

    return Array.from(groups.values()).map((grp) => {
        const formattedSub = formatDateByPattern(grp.dateMs);
        const nodesHtml = grp.items.map((item, idx) => {
            const dt = new Date(Number(item.timestamp) || Date.now());
            const timeStr = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            const isLast = idx === grp.items.length - 1;
            const roleLower = String(item.actorRole || '').toLowerCase();
            const rolePillStyle = roleLower.includes('co-admin')
                ? 'background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe;'
                : (roleLower.includes('admin')
                    ? 'background:#f1f5f9; color:#111827; border:1px solid #cbd5e1;'
                    : 'background:#fef3c7; color:#92400e; border:1px solid #fde68a;');

            return `
                <div style="position:relative; padding-left:22px; padding-bottom:${isLast ? '2px' : '12px'};">
                    <span style="position:absolute; left:6px; top:0; bottom:${isLast ? 'calc(100% - 14px)' : '0'}; width:1.5px; background:#cbd5e1;"></span>
                    <span style="position:absolute; left:6px; top:13px; width:12px; height:1.5px; background:#cbd5e1;"></span>
                    <div style="background:#ffffff; border:1px solid #e5e7eb; border-radius:10px; padding:10px 12px;">
                        <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                            <div style="font-size:0.86rem; font-weight:700; color:#111827;">
                                ${escapeHtml(item.action)}${item.target ? ` <span style="color:#475569; font-weight:600;">— ${escapeHtml(item.target)}</span>` : ''}
                            </div>
                            <span style="font-size:0.7rem; font-weight:700; padding:1px 7px; border-radius:999px; background:#f8fafc; border:1px solid #e2e8f0; color:#475569; flex-shrink:0;">
                                ${escapeHtml(item.category || 'Settings')} &bull; ${timeStr}
                            </span>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-top:5px; font-size:0.76rem; color:#64748b;">
                            <span>Modifier:</span>
                            <span style="font-size:0.68rem; font-weight:700; padding:1px 6px; border-radius:999px; ${rolePillStyle}">${escapeHtml(item.actorRole || 'Member')}</span>
                            <code style="font-family:monospace; font-size:0.74rem; color:#111827; font-weight:600;">'${escapeHtml(item.actorEmail || 'unknown')}'</code>
                        </div>
                        ${item.details ? `
            <div style="margin-top:6px; padding-top:6px; border-top:1px dashed #e2e8f0; font-size:0.76rem; color:#334155; display:flex; flex-direction:column; gap:3px; word-break:break-word;">
                ${String(item.details).split('\n').map(line => line.trim()).filter(Boolean).map(line => `
                    <div style="display:flex; align-items:flex-start; gap:6px; line-height:1.4;">
                        <span style="color:#2563eb; font-weight:800; line-height:1.35;">&bull;</span>
                        <span>${escapeHtml(line)}</span>
                    </div>
                `).join('')}
            </div>
        ` : ''}
                    </div>
                </div>
            `;
        }).join('');

        return `
            <details open style="margin-bottom:10px; border:1px solid #e5e7eb; border-radius:12px; background:#f8fafc; padding:10px 12px;">
                <summary style="cursor:pointer; display:flex; align-items:center; justify-content:space-between; gap:8px; list-style:none; font-size:0.84rem; font-weight:800; color:#111827;">
                    <span style="display:inline-flex; align-items:center; gap:7px;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2563eb" stroke-width="2.2"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                        <span>${escapeHtml(grp.label)}</span>
                        <span style="font-size:0.7rem; font-weight:600; color:#64748b;">(${escapeHtml(formattedSub)})</span>
                    </span>
                    <span style="font-size:0.68rem; font-weight:700; padding:2px 8px; border-radius:999px; background:#ffffff; border:1px solid #cbd5e1; color:#475569;">${grp.items.length} change${grp.items.length === 1 ? '' : 's'}</span>
                </summary>
                <div style="margin-top:10px;">${nodesHtml}</div>
            </details>
        `;
    }).join('');
}
