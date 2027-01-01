// @ts-check
/// <reference path="../types/cdn-modules.d.ts" />
/**
 * Find Workspace — Secured, Public-Only, View-Only Lookup Controller
 *
 * Security guarantees:
 * - Strictly projects ONLY allowed public fields via `publicWorkspaceLookup.js`:
 *   bannerUrl, logoUrl, name, tagline, workspaceId, adminName, adminEmailMasked,
 *   membersCount, planTierLabel, workspaceStatus, industry, country.
 * - NEVER exposes internal backend IDs, admin UIDs, workspace UUIDs, tokens,
 *   billing data, operational counts, or member lists/records.
 * - Removes unbounded Firestore full-collection deep scans.
 */

import {
    lookupPublicWorkspaceInSupabase,
    normalizeLookupKey,
    projectPublicWorkspace
} from './utils/publicWorkspaceLookup.js';
import { firebaseApp } from '../firebase/firebase-config.js';
import {
    getFirestore,
    collection,
    query,
    where,
    getDocs
} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';

const db = getFirestore(firebaseApp);

/**
 * Fallback exact-match Firestore lookup (NO full-collection scan, strict allowlist projection).
 * @param {string} cleanKey
 */
async function lookupPublicWorkspaceFallback(cleanKey) {
    const variants = Array.from(new Set([cleanKey, cleanKey.toUpperCase()]));
    for (const val of variants) {
        try {
            const qWs = query(collection(db, 'Workspaces'), where('workspaceId', '==', val));
            const snap = await getDocs(qWs);
            if (!snap.empty) {
                return projectPublicWorkspace(snap.docs[0].data(), val);
            }
        } catch (_) {
            // Gracefully ignore permission/offline errors on fallback
        }
    }
    return null;
}

/**
 * Check for Demo Sandbox ID safely without touching any backend.
 * @param {string} cleanKey
 */
function lookupDemoPublicPreview(cleanKey) {
    if (cleanKey.toUpperCase() !== 'DEMO-SANDBOX-01') return null;
    return projectPublicWorkspace({
        workspace_id: 'DEMO-SANDBOX-01',
        name: 'PriceLister Demo Enterprise',
        tagline: 'Public demonstration catalog and pricing workspace.',
        banner_url: '',
        logo_url: '/Pricelister.png',
        admin_name: 'Demo Admin',
        admin_email: 'developer@local.test',
        workers_count: 5,
        plan_tier: 'Max Business',
        workspace_status: 'Active',
        industry: 'E-commerce',
        country: 'United Kingdom'
    }, 'DEMO-SANDBOX-01');
}

export function initFindWorkspace() {
    const form = /** @type {HTMLFormElement | null} */ (document.getElementById('find-workspace-form'));
    const inputId = /** @type {HTMLInputElement | null} */ (document.getElementById('workspace-id-input'));
    const btn = /** @type {HTMLButtonElement | null} */ (document.getElementById('find-workspace-btn'));
    const loadingState = document.getElementById('find-loading');
    const notFoundState = document.getElementById('find-not-found');
    const errorState = document.getElementById('find-error');
    const errorMessage = document.getElementById('find-error-message');
    const resultState = document.getElementById('find-result');

    // Public-only result elements
    const resWsBanner = document.getElementById('result-ws-banner');
    const resWsLogo = /** @type {HTMLImageElement | null} */ (document.getElementById('result-ws-logo'));
    const resWsName = document.getElementById('result-ws-name');
    const resWsId = document.getElementById('result-ws-id');
    const resWsDesc = document.getElementById('result-ws-desc');
    const resWsPlan = document.getElementById('result-ws-plan');
    const resWsType = document.getElementById('result-ws-type');
    const resWsStatus = document.getElementById('result-ws-status');
    const resAdminName = document.getElementById('result-admin-name');
    const resAdminEmail = document.getElementById('result-admin-email');
    const resWsMembersCount = document.getElementById('result-ws-members-count');
    const resWsCountry = document.getElementById('result-ws-country');
    const resWsIndustry = document.getElementById('result-ws-industry');

    if (!form || !inputId) return;

    const setViewState = (/** @type {'idle' | 'loading' | 'not_found' | 'error' | 'result'} */ mode) => {
        if (loadingState) loadingState.style.display = mode === 'loading' ? 'block' : 'none';
        if (notFoundState) notFoundState.style.display = mode === 'not_found' ? 'block' : 'none';
        if (errorState) errorState.style.display = mode === 'error' ? 'block' : 'none';
        if (resultState) resultState.style.display = mode === 'result' ? 'block' : 'none';
    };

    /**
     * Render ONLY public-allowed fields using safe DOM text/property assignment.
     * @param {import('../types/publicWorkspace').PublicWorkspacePreview} preview
     */
    const renderPublicPreview = (preview) => {
        if (resWsBanner) {
            if (preview.bannerUrl) {
                resWsBanner.style.backgroundImage = `url("${preview.bannerUrl.replace(/"/g, '%22')}")`;
                resWsBanner.style.backgroundSize = 'cover';
                resWsBanner.style.backgroundPosition = 'center';
            } else {
                resWsBanner.style.backgroundImage = 'linear-gradient(135deg, #f4f5f6 0%, #e4e6e9 100%)';
            }
        }
        if (resWsLogo) {
            resWsLogo.src = preview.logoUrl || '/Pricelister.png';
            resWsLogo.alt = preview.name;
        }
        if (resWsName) resWsName.textContent = preview.name;
        if (resWsId) resWsId.textContent = preview.workspaceId;
        if (resWsDesc) resWsDesc.textContent = preview.tagline;
        if (resWsPlan) resWsPlan.textContent = preview.planTierLabel;
        if (resWsType) resWsType.textContent = preview.planTierLabel;
        if (resWsStatus) {
            resWsStatus.textContent = preview.workspaceStatus;
            resWsStatus.style.color = preview.workspaceStatus === 'Active'
                ? '#065f46'
                : (preview.workspaceStatus === 'Restricted' ? '#b91c1c' : '#92400e');
        }
        if (resAdminName) resAdminName.textContent = preview.adminName;
        if (resAdminEmail) resAdminEmail.textContent = preview.adminEmailMasked;
        if (resWsMembersCount) {
            resWsMembersCount.textContent = `${preview.membersCount} ${preview.membersCount === 1 ? 'Member' : 'Members'}`;
        }
        if (resWsCountry) resWsCountry.textContent = preview.country;
        if (resWsIndustry) resWsIndustry.textContent = preview.industry;
    };

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const rawValue = inputId.value || '';
        const cleanKey = normalizeLookupKey(rawValue);

        if (!cleanKey) {
            setViewState('error');
            if (errorMessage) {
                errorMessage.textContent = 'Please enter a valid Workspace ID (3 to 64 characters).';
            }
            return;
        }

        const btnText = btn?.querySelector('.btn-text');
        const spinner = btn?.querySelector('.spinner-sm');
        if (btn) btn.disabled = true;
        if (btnText) btnText.textContent = 'Searching...';
        if (spinner instanceof HTMLElement) spinner.style.display = 'inline-block';
        setViewState('loading');

        try {
            let preview = lookupDemoPublicPreview(cleanKey);
            if (!preview) {
                preview = await lookupPublicWorkspaceInSupabase(cleanKey);
            }
            if (!preview) {
                preview = await lookupPublicWorkspaceFallback(cleanKey);
            }

            if (preview) {
                renderPublicPreview(preview);
                setViewState('result');
            } else {
                setViewState('not_found');
            }
        } catch (err) {
            console.warn('[Find Workspace] Public lookup error:', err);
            setViewState('error');
            if (errorMessage) {
                errorMessage.textContent = 'Unable to complete the lookup right now. Please try again.';
            }
        } finally {
            if (btn) btn.disabled = false;
            if (btnText) btnText.textContent = 'Find Workspace';
            if (spinner instanceof HTMLElement) spinner.style.display = 'none';
        }
    });
}
