import { firebaseApp } from './firebase-config.js';
import { 
    getFirestore, doc, getDoc, setDoc, serverTimestamp,
    collection, addDoc, updateDoc, deleteDoc, query, where, getDocs, onSnapshot, increment,
    enableMultiTabIndexedDbPersistence
} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import { CONFIG } from '../config.js';
import { storageService } from '../supabase/storage.js';
import { getInitialDemoData } from './demoData.js';
import { WORKSPACE_ROLES, getRoleLevel, getRoleMeta } from '../DataModel.js';
import {
    supabaseRepository,
    resolveEntityMapping,
    mapRowToClient,
    mapWorkspaceRowToClient,
    mapMemberRowToClient
} from '../js/services/supabaseRepository.js';
import { supabaseSyncService } from '../js/services/supabaseSyncService.js';
import { indexedDbStore } from '../js/services/indexedDbStore.js';

// Helper to resolve canonical Supabase workspace UUID for the active workspace
async function resolveWorkspaceUuid(workspaceId) {
    if (typeof window !== 'undefined') {
        const aw = window.__activeWorkspace;
        if (aw?.workspaceUuid && (aw.id === workspaceId || aw.adminUid === workspaceId || !workspaceId)) {
            return aw.workspaceUuid;
        }
    }
    if (!workspaceId || workspaceId === 'ws_dev_mock') return null;
    try {
        const wsRow = await supabaseRepository.fetchWorkspace(workspaceId);
        if (wsRow?.id) {
            if (typeof window !== 'undefined' && window.__activeWorkspace && window.__activeWorkspace.id === workspaceId) {
                window.__activeWorkspace.workspaceUuid = wsRow.id;
            }
            return wsRow.id;
        }
        const conn = await supabaseRepository.fetchConnection(workspaceId);
        if (conn?.workspace_uuid) return conn.workspace_uuid;
    } catch (_) {}
    return null;
}

function attachSupabaseWorkspaceSync(wsClient) {
    if (!wsClient?.workspaceUuid) return;
    supabaseSyncService.setActiveWorkspace(wsClient.workspaceUuid);
    supabaseSyncService.subscribeRealtimeInvalidation(
        wsClient.workspaceUuid,
        (cfgVersion) => {
            supabaseSyncService.getSubscriptionOverview({
                force: true,
                workspaceId: wsClient.workspaceUuid,
                expectedConfigVersion: cfgVersion
            }).catch(() => {});
        },
        null
    );
    supabaseSyncService.runSyncCycle(wsClient.workspaceUuid).catch(() => {});
}

const db = getFirestore(firebaseApp);
const auth = getAuth(firebaseApp);

// Global Demo Sandbox Store
let demoDB = null;

export const getDemoStore = (collectionName) => {
    if (!demoDB) {
        try {
            const saved = localStorage.getItem('pricelister_demo_db_v2');
            if (saved) {
                demoDB = JSON.parse(saved);
            }
        } catch (e) {}
        if (!demoDB) {
            demoDB = getInitialDemoData();
            try {
                localStorage.setItem('pricelister_demo_db_v2', JSON.stringify(demoDB));
            } catch (e) {}
        }
    }
    
    // Normalize aliases
    let targetKey = collectionName;
    if (collectionName === 'Invoices' || collectionName === 'CustomerInvoices') {
        targetKey = (demoDB && demoDB['Invoices']) ? 'Invoices' : 'CustomerInvoices';
    } else if (collectionName === 'BusinessProfiles' || collectionName === 'Businesses') {
        targetKey = (demoDB && demoDB['BusinessProfiles']) ? 'BusinessProfiles' : 'Businesses';
    } else if (collectionName === 'ClientProfiles' || collectionName === 'Clients' || collectionName === 'Customers') {
        targetKey = (demoDB && demoDB['ClientProfiles']) ? 'ClientProfiles' : 'Clients';
    }

    if (!demoDB[targetKey]) {
        demoDB[targetKey] = [];
    }
    return demoDB[targetKey];
};

export const saveDemoStore = () => {
    if (demoDB) {
        try {
            localStorage.setItem('pricelister_demo_db_v2', JSON.stringify(demoDB));
        } catch (e) {}
    }
};

export const resetDemoSandbox = () => {
    demoDB = getInitialDemoData();
    saveDemoStore();
};

// Enable local cache (offline persistence) for buttery smooth reloads
enableMultiTabIndexedDbPersistence(db).catch((err) => {
    if (err.code === 'failed-precondition') {
        console.warn('Multiple tabs open, persistence can only be enabled in one tab at a time unless multi-tab is supported.');
    } else if (err.code === 'unimplemented') {
        console.warn('The current browser does not support all of the features required to enable persistence.');
    } else {
        console.error('Firestore persistence error:', err);
    }
});

// Test Mode namespace isolation strategy
const getCollectionName = (baseName) => {
    return CONFIG.APP_MODE === 'test' ? `test_${baseName}` : baseName;
};

export const firestoreService = {
    checkWorkspaceExists: async (uid, email = null) => {
        const isExplicitDemo = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelister_explicit_demo') === 'true') ||
                               (typeof localStorage !== 'undefined' && localStorage.getItem('pricelister_demo_mode') === 'true') ||
                               (typeof window !== 'undefined' && window.location.href.toLowerCase().includes('demo=true'));

        // Purely local mock session or explicit demo request bypass (Only for dev-mock-uid or explicit demo)
        if (uid === 'dev-mock-uid' && isExplicitDemo) {
            let mockSaved = {};
            try {
                const raw = localStorage.getItem('pricelister_mock_settings');
                if (raw) mockSaved = JSON.parse(raw) || {};
            } catch (e) {}

            return {
                id: 'ws_dev_mock',
                workspaceId: 'DEMO-SANDBOX-01',
                name: mockSaved.name || mockSaved.shopName || 'PriceLister Demo Enterprise',
                description: mockSaved.description || mockSaved.tagline || 'UI Testing Sandbox',
                email: email || mockSaved.email || 'developer@local.test',
                adminEmail: 'developer@local.test',
                role: 'CREATOR_ADMIN',
                currency: mockSaved.currencySymbol || mockSaved.currency || '$',
                currencySymbol: mockSaved.currencySymbol || mockSaved.currency || '$',
                phone: mockSaved.phone || '+1 (555) 019-2834',
                address: mockSaved.address || '100 Silicon Way, Suite 400, San Jose, CA',
                country: mockSaved.country || 'United Kingdom',
                countryCode: mockSaved.countryCode || 'GB',
                saleGeography: mockSaved.saleGeography || 'SINGLE_COUNTRY',
                isTestData: true,
                ...mockSaved
            };
        }

        const activeWsKey = localStorage.getItem('pricelister_active_ws');

        // ── PRIMARY: SUPABASE (RLS + Firebase JWT Third-Party Auth, exact Android parity) ──
        if (uid && uid !== 'dev-mock-uid') {
            try {
                // Check owner workspace first
                const ownRow = await supabaseRepository.fetchWorkspace(uid);
                if (ownRow) {
                    const wsClient = mapWorkspaceRowToClient(ownRow, 'CREATOR_ADMIN', null);
                    try { localStorage.setItem('pricelister_active_ws', wsClient.adminUid || uid); } catch (_) {}
                    attachSupabaseWorkspaceSync(wsClient);
                    return wsClient;
                }
                // Check worker connection (supports both admin_uid and workspace_uuid)
                const connRow = await supabaseRepository.fetchConnection(uid);
                if (connRow?.admin_uid || connRow?.workspace_uuid) {
                    let wsRow = connRow.admin_uid ? await supabaseRepository.fetchWorkspace(connRow.admin_uid) : null;
                    if (!wsRow && connRow.workspace_uuid) {
                        wsRow = await supabaseRepository.fetchWorkspaceByUuid(connRow.workspace_uuid);
                    }
                    if (wsRow) {
                        const targetAdminUid = wsRow.admin_uid || connRow.admin_uid;
                        const cleanEmail = (email || auth.currentUser?.email || '').toLowerCase();
                        const memRow = cleanEmail && targetAdminUid
                            ? await supabaseRepository.fetchWorkspaceMember(targetAdminUid, cleanEmail)
                            : null;
                        const role = memRow?.role || connRow.role || 'WORKER';
                        const wsClient = mapWorkspaceRowToClient(wsRow, role, memRow);
                        try { localStorage.setItem('pricelister_active_ws', targetAdminUid || uid); } catch (_) {}
                        attachSupabaseWorkspaceSync(wsClient);
                        return wsClient;
                    }
                }
            } catch (sbErr) {
                console.warn('[Supabase] checkWorkspaceExists fallback:', sbErr?.message);
            }
        }

        try {
            // Helper to build workspace payload with rock-solid permission protections
            const buildWorkspacePayload = (wsId, wsData, role, memberData = null) => {
                const isCreator = role === 'CREATOR_ADMIN' || wsData.role === 'CREATOR_ADMIN';
                const isCoAdmin = role === 'CO_ADMIN' || role === 'COADMIN' || wsData.role === 'CO_ADMIN' || wsData.role === 'COADMIN';
                const isPrivileged = isCreator || isCoAdmin;
                const mem = memberData || {};
                
                // Temporary Access Revocation evaluation:
                // Check if accessRevoked is active and current time is within revokeStart and revokeEnd
                const now = Date.now();
                let isAccessBlocked = false;
                if (!isPrivileged && mem.accessRevoked) {
                    const start = Number(mem.revokeStart) || 0;
                    const end = Number(mem.revokeEnd) || Infinity;
                    if (now >= start && now <= end) {
                        isAccessBlocked = true;
                    }
                }

                return {
                    id: wsId,
                    ...wsData,
                    role: isCreator ? 'CREATOR_ADMIN' : role,
                    // Safety: Creator Admin & Co-Admin are ALWAYS completely unrestricted
                    cannotSeeCost: isPrivileged ? false : Boolean(mem.cannotSeeCost),
                    cannotSeeProfit: isPrivileged ? false : Boolean(mem.cannotSeeProfit),
                    disableAdd: isPrivileged ? false : Boolean(mem.disableAdd),
                    disableDeleteOthers: isPrivileged ? false : Boolean(mem.disableDeleteOthers),
                    disableUpdateOthers: isPrivileged ? false : Boolean(mem.disableUpdateOthers),
                    disableUpdate: isPrivileged ? false : Boolean(mem.disableUpdate),
                    disableDelete: isPrivileged ? false : Boolean(mem.disableDelete),
                    isRestricted: isPrivileged ? false : Boolean(mem.isRestricted || mem.cannotSeeCost || mem.cannotSeeProfit || mem.disableAdd || mem.disableDeleteOthers || mem.disableUpdateOthers || mem.disableUpdate || mem.disableDelete),

                    // Temporary Access Revoke payload
                    accessRevoked: isPrivileged ? false : Boolean(mem.accessRevoked),
                    revokeStart: isPrivileged ? null : (mem.revokeStart || null),
                    revokeEnd: isPrivileged ? null : (mem.revokeEnd || null),
                    revokeStartFormatted: isPrivileged ? null : (mem.revokeStartFormatted || (mem.revokeStart ? new Date(mem.revokeStart).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')),
                    revokeEndFormatted: isPrivileged ? null : (mem.revokeEndFormatted || (mem.revokeEnd ? new Date(mem.revokeEnd).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')),
                    revokeReason: isPrivileged ? null : (mem.revokeReason || 'Temporary Access Blocked by Workspace Administrator'),
                    isAccessBlocked: isPrivileged ? false : isAccessBlocked
                };
            };

            // 1. If user previously switched to a specific active workspace, load it first
            if (activeWsKey && activeWsKey !== 'ws_dev_mock' && activeWsKey !== 'demo') {
                try {
                    const activeDocRef = doc(db, 'Workspaces', activeWsKey);
                    const activeSnap = await getDoc(activeDocRef);
                    if (activeSnap.exists()) {
                        const wsData = activeSnap.data();
                        let realRole = 'WORKER';
                        let memberData = null;
                        if (activeWsKey === uid || wsData.adminUid === uid || (wsData.email && wsData.email.toLowerCase() === (email || '').toLowerCase()) || (wsData.adminEmail && wsData.adminEmail.toLowerCase() === (email || '').toLowerCase())) {
                            realRole = 'CREATOR_ADMIN';
                        } else if (email) {
                            try {
                                const memberRef = doc(db, `Workspaces/${activeWsKey}/Members`, email.toLowerCase());
                                const memberSnap = await getDoc(memberRef);
                                if (memberSnap.exists()) {
                                    memberData = memberSnap.data();
                                    if (memberData.role) realRole = memberData.role;
                                }
                            } catch (mErr) {
                                console.warn("Member role check warning:", mErr);
                            }
                        }
                        return buildWorkspacePayload(activeSnap.id, wsData, realRole, memberData);
                    }
                } catch (activeErr) {
                    console.warn("Could not load requested active workspace, falling back to default:", activeErr);
                    localStorage.removeItem('pricelister_active_ws');
                }
            }

            // 2. Check if user is an Admin (Workspace ID == UID)
            if (uid) {
                const wsRef = doc(db, 'Workspaces', uid);
                const wsSnap = await getDoc(wsRef);
                if (wsSnap.exists()) {
                    return buildWorkspacePayload(wsSnap.id, wsSnap.data(), 'CREATOR_ADMIN', null);
                }

                // 3. If not admin, check if they are a Verified Worker in Connections
                const connRef = doc(db, 'Connections', uid);
                const connSnap = await getDoc(connRef);
                if (connSnap.exists() && connSnap.data().adminUid) {
                    const adminUid = connSnap.data().adminUid;
                    const workerWsRef = doc(db, 'Workspaces', adminUid);
                    const workerWsSnap = await getDoc(workerWsRef);
                    if (workerWsSnap.exists()) {
                        let realRole = connSnap.data().role || 'WORKER';
                        let memberData = null;
                        if (email) {
                            try {
                                const memberRef = doc(db, `Workspaces/${adminUid}/Members`, email.toLowerCase());
                                const memberSnap = await getDoc(memberRef);
                                if (memberSnap.exists()) {
                                    memberData = memberSnap.data();
                                    if (memberData.role) realRole = memberData.role;
                                }
                            } catch (err) {
                                console.error("Error fetching member real role:", err);
                            }
                        }
                        return buildWorkspacePayload(workerWsSnap.id, workerWsSnap.data(), realRole, memberData);
                    }
                }
            }

            // 4. Query by email if uid is not passed or no direct UID match
            if (email) {
                try {
                    const cleanEmail = email.trim().toLowerCase();
                    const wsQuery = query(collection(db, 'Workspaces'), where('email', '==', cleanEmail));
                    const wsSnap = await getDocs(wsQuery);
                    if (!wsSnap.empty) {
                        return buildWorkspacePayload(wsSnap.docs[0].id, wsSnap.docs[0].data(), 'CREATOR_ADMIN', null);
                    }
                    const adminQuery = query(collection(db, 'Workspaces'), where('adminEmail', '==', cleanEmail));
                    const adminSnap = await getDocs(adminQuery);
                    if (!adminSnap.empty) {
                        return buildWorkspacePayload(adminSnap.docs[0].id, adminSnap.docs[0].data(), 'CREATOR_ADMIN', null);
                    }
                } catch (e) {
                    console.warn("Could not query workspace by email:", e);
                }
            }

            return null;
        } catch (error) {
            console.error("Error checking workspace:", error);
            throw error;
        }
    },

    checkUserHasWorkspace: async (email) => {
        if (!email || email === 'developer@local.test') return false;
        try {
            const cleanEmail = email.trim().toLowerCase();
            const wsQuery = query(collection(db, 'Workspaces'), where('email', '==', cleanEmail));
            const wsSnap = await getDocs(wsQuery);
            if (!wsSnap.empty) return true;

            const adminQuery = query(collection(db, 'Workspaces'), where('adminEmail', '==', cleanEmail));
            const adminSnap = await getDocs(adminQuery);
            return !adminSnap.empty;
        } catch (e) {
            console.warn("checkUserHasWorkspace query warning:", e);
            return false;
        }
    },
    
    createWorkspace: async (uid, email, workspaceData) => {
        // Purely local mock session bypass
        if (uid === 'dev-mock-uid') {
            return 'ws_dev_mock';
        }

        try {
            // ── PRIMARY: SUPABASE `rpc_create_workspace` (server generates IDs & enforces limits) ──
            const currentUser = auth.currentUser || { uid, email, displayName: workspaceData.adminName || '' };
            if (currentUser?.uid) {
                try {
                    const rpcRes = await supabaseRepository.createWorkspace(currentUser, workspaceData);
                    if (rpcRes?.workspaceId) {
                        if (rpcRes.workspaceUuid) {
                            supabaseSyncService.setActiveWorkspace(rpcRes.workspaceUuid);
                        }
                        if (rpcRes.status === 'created' && typeof window !== 'undefined') {
                            try {
                                window.dispatchEvent(new CustomEvent('pl:workspace-created', { detail: rpcRes }));
                            } catch (_) {}
                        }
                        return rpcRes.workspaceId;
                    }
                } catch (sbErr) {
                    console.warn('[Supabase] rpc_create_workspace fallback notice:', sbErr?.message);
                    // Only throw if Supabase rejected due to business/security rule
                    if (sbErr?.message && /must be|limit|forbidden|restricted|authentication/i.test(sbErr.message)) {
                        throw sbErr;
                    }
                }
            }

            // According to Android rules: isWorkspaceAdmin(workspaceId) means document ID == uid
            const documentId = uid; 
            
            // Base34 14-Character Generator (Android ProductViewModel.kt Parity)
            const chars = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";
            let time = Date.now();
            const timeSb = [];
            while (time > 0) {
                timeSb.push(chars[time % 34]);
                time = Math.floor(time / 34);
            }
            const timestampPart = timeSb.reverse().join("");
            const randomLen = Math.max(14 - timestampPart.length, 4);
            let randomPart = "";
            for (let i = 0; i < randomLen; i++) {
                randomPart += chars[Math.floor(Math.random() * chars.length)];
            }
            const newWorkspaceId = (timestampPart + randomPart).substring(0, 14);

            // Generate Worker/Admin ID (Android Parity)
            const adminWorkerId = Date.now().toString(36).toUpperCase() + Math.random().toString(36).substring(2, 8).toUpperCase();
            
            const now = new Date();
            const nowEpoch = now.getTime();
            const nowIso = now.toISOString();
            const nowFormatted = now.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
            const adminNameResolved = workspaceData.adminName || (email ? email.split('@')[0] : "Admin");

            // 1. Create Workspace Doc matching schema with creation timestamps and audit info
            const workspaceRef = doc(db, 'Workspaces', documentId);
            const wsDocData = {
                workspaceId: newWorkspaceId,
                name: (workspaceData.name || "").trim(),
                tradeName: (workspaceData.tradeName || workspaceData.shopName || workspaceData.name || "").trim(),
                industry: workspaceData.industry || "General",
                tagline: (workspaceData.tagline || workspaceData.description || "").trim(),
                description: (workspaceData.description || workspaceData.tagline || "Main").trim(),
                website: (workspaceData.website || "").trim(),
                taxId: (workspaceData.taxId || "").trim(),
                phone: workspaceData.phone || "",
                supportPhone: workspaceData.supportPhone || "",
                address: workspaceData.address || "",
                country: (workspaceData.country || workspaceData.countryName || "").trim(),
                countryCode: (workspaceData.countryCode || "").trim(),
                countryName: (workspaceData.countryName || workspaceData.country || "").trim(),
                operatedCountry: (workspaceData.operatedCountry || workspaceData.countryName || workspaceData.country || "").trim(),
                region: (workspaceData.region || "").trim(),
                saleGeography: workspaceData.saleGeography === 'MULTI_COUNTRY' ? 'MULTI_COUNTRY' : 'SINGLE_COUNTRY',
                email: workspaceData.email || email || "",
                adminEmail: email || workspaceData.adminEmail || "",
                adminName: adminNameResolved,
                adminId: workspaceData.adminId || adminWorkerId,
                workspaceRole: 1,
                roleTag: (workspaceData.roleTag || "Admin").trim(),
                workspaceStatus: "Active",
                
                // Creation Metadata
                createdAt: nowEpoch,
                createdTimestamp: nowIso,
                createdDate: nowFormatted,
                creatorEmail: email || "",
                creatorUid: uid,
                creatorName: adminNameResolved,

                // Last Updated Audit Info
                updatedAt: nowEpoch,
                updateTimestamp: nowIso,
                updatedDate: nowFormatted,
                updatorEmail: email || "",
                updatorUid: uid,
                updatorName: adminNameResolved,
                updatorRole: 'CREATOR_ADMIN',

                // Security & Versioning
                schemaVersion: '2.0.0',
                securityVersion: 2,
                isProtected: true,

                workersCount: 1,
                adminProductCount: 0,
                adminInvoiceCount: 0,
                adminCategoryCount: 0,
                adminBusinessCount: 0,
                adminClientCount: 0,
                adminTotalDeleted: 0,
                adminTotalDeletedCount: 0,
                currencyCode: (workspaceData.currencyCode || "USD").trim().toUpperCase(),
                currencyName: (workspaceData.currencyName || "").trim(),
                currency: (workspaceData.currency || workspaceData.currencySymbol || "$").trim().substring(0, 3) || "$",
                currencySymbol: (workspaceData.currencySymbol || workspaceData.currency || "$").trim().substring(0, 3) || "$",
                logoUrl: workspaceData.logoUrl || workspaceData.logo || "",
                logo: workspaceData.logoUrl || workspaceData.logo || "",
                bannerUrl: workspaceData.bannerUrl || workspaceData.banner || "",
                banner: workspaceData.bannerUrl || workspaceData.banner || ""
            };

            await setDoc(workspaceRef, wsDocData);

            // 2. Add Creator Member Record in Members subcollection
            if (email) {
                const adminMemberRef = doc(db, `Workspaces/${documentId}/Members`, email.toLowerCase());
                await setDoc(adminMemberRef, {
                    status: "Joined",
                    workerUid: uid,
                    appWorkerId: adminWorkerId,
                    joinedAt: nowEpoch,
                    name: adminNameResolved,
                    email: email.toLowerCase(),
                    role: "ADMIN",
                    workspaceRole: 1,
                    roleTag: (workspaceData.roleTag || "Admin").trim(),
                    isCreator: true,
                    canViewProfit: true,
                    isRestricted: false,
                    disableDelete: false,
                    disableUpdate: false,
                    disableAdd: false,
                    productAdded: 0,
                    invoiceAdded: 0
                }, { merge: true });
            }
            
            // 3. Initialize ReceiptData with Currency & Shop Details
            const receiptRef = doc(db, 'ReceiptData', documentId);
            await setDoc(receiptRef, {
                "Vending": false,
                "Shop Name": (workspaceData.tradeName || workspaceData.name || "").trim(),
                "Address / Subtitle": workspaceData.address || "",
                "Phone Number": workspaceData.phone || "",
                "End Massage": "",
                "Customer Name": true,
                "Customer number": true,
                "Country": (workspaceData.country || workspaceData.countryName || "").trim(),
                "Currency": (workspaceData.currency || workspaceData.currencySymbol || "$").trim().substring(0, 3) || "$",
                "CurrencyCode": (workspaceData.currencyCode || "USD").trim().toUpperCase(),
                "CurrencyName": (workspaceData.currencyName || "").trim(),
                "Logo Url": workspaceData.logoUrl || workspaceData.logo || "",
                "Banner Url": workspaceData.bannerUrl || workspaceData.banner || "",
                "created_timestamp": nowIso,
                "created_date": nowFormatted,
                "updated_timestamp": nowIso,
                "updated_by_email": email || "",
                "last_updated": now
            }, { merge: true });

            // 4. Update User Profile in userCollection
            const userRef = doc(db, 'userCollection', uid);
            await setDoc(userRef, {
                email: email,
                role: 'CREATOR_ADMIN',
                workspaceRole: 1,
                roleTag: (workspaceData.roleTag || "Admin").trim(),
                createdAt: serverTimestamp()
            }, { merge: true });
            
            return newWorkspaceId;
        } catch (error) {
            console.error("Error creating workspace:", error);
            throw error;
        }
    },

    // ---------------------------------------------
    // REALTIME ROLE LISTENER
    // ---------------------------------------------
    listenToUserRole: (uid, email, onRoleChange) => {
        if (!uid) return () => {};
        if (uid === 'dev-mock-uid') {
            if (typeof onRoleChange === 'function') {
                onRoleChange('CREATOR_ADMIN', { role: 'CREATOR_ADMIN', name: 'Demo Admin (Testing)', email: 'developer@local.test' });
            }
            return () => {};
        }

        let stopped = false;
        let unsubWs = null;
        let unsubMember = null;
        let unsubConn = null;
        let sbPollTimer = null;

        const verifySupabaseRole = async () => {
            try {
                const ownRow = await supabaseRepository.fetchWorkspace(uid);
                if (ownRow) {
                    return {
                        found: true,
                        role: 'CREATOR_ADMIN',
                        data: mapWorkspaceRowToClient(ownRow, 'CREATOR_ADMIN', null)
                    };
                }
                const connRow = await supabaseRepository.fetchConnection(uid);
                if (connRow?.admin_uid) {
                    const wsRow = await supabaseRepository.fetchWorkspace(connRow.admin_uid);
                    if (wsRow) {
                        const cleanEmail = (email || auth.currentUser?.email || '').toLowerCase().trim();
                        const memRow = cleanEmail
                            ? await supabaseRepository.fetchWorkspaceMember(connRow.admin_uid, cleanEmail)
                            : null;
                        const role = memRow?.role || connRow.role || 'WORKER';
                        const mapped = mapWorkspaceRowToClient(wsRow, role, memRow);
                        const isBlocked = Boolean(
                            mapped.isAccessBlocked ||
                            memRow?.is_access_blocked ||
                            memRow?.access_revoked ||
                            memRow?.isAccessBlocked ||
                            memRow?.accessRevoked ||
                            memRow?.status === 'revoked' ||
                            memRow?.status === 'blocked'
                        );
                        return {
                            found: true,
                            role,
                            data: { ...mapped, isAccessBlocked: isBlocked }
                        };
                    }
                }
                return { found: false, role: null, data: null };
            } catch (err) {
                console.warn('[Supabase] listenToUserRole check error:', err?.message);
                return { found: false, error: err, role: null, data: null };
            }
        };

        const attachFirestoreFallback = () => {
            if (stopped) return;
            const wsRef = doc(db, 'Workspaces', uid);
            unsubWs = onSnapshot(wsRef, (snap) => {
                if (stopped) return;
                if (snap.exists()) {
                    onRoleChange('CREATOR_ADMIN', snap.data());
                } else {
                    const connRef = doc(db, 'Connections', uid);
                    if (unsubConn) unsubConn();
                    unsubConn = onSnapshot(connRef, async (connSnap) => {
                        if (stopped) return;
                        if (connSnap.exists()) {
                            const connData = connSnap.data();
                            const adminUid = connData.adminUid;
                            const role = connData.role || 'WORKER';

                            if (email && adminUid) {
                                const cleanEmail = email.toLowerCase().trim();
                                const memberRef = doc(db, `Workspaces/${adminUid}/Members`, cleanEmail);

                                if (unsubMember) unsubMember();
                                unsubMember = onSnapshot(memberRef, async (memberSnap) => {
                                    if (stopped) return;
                                    if (!memberSnap.exists()) {
                                        const sbCheck = await verifySupabaseRole();
                                        if (stopped) return;
                                        if (sbCheck.found) {
                                            onRoleChange(sbCheck.role, sbCheck.data);
                                        } else if (!sbCheck.error) {
                                            console.warn("[Realtime Security] Member document removed from workspace");
                                            onRoleChange(null, null);
                                        }
                                    } else {
                                        const mData = memberSnap.data();
                                        const isBlocked = Boolean(mData.isAccessBlocked || mData.accessRevoked || mData.status === 'revoked' || mData.status === 'blocked');
                                        onRoleChange(mData.role || role, {
                                            ...connData,
                                            ...mData,
                                            isAccessBlocked: isBlocked
                                        });
                                    }
                                }, (mErr) => {
                                    console.warn("Member snapshot error:", mErr);
                                    onRoleChange(role, connData);
                                });
                            } else {
                                onRoleChange(role, connData);
                            }
                        } else {
                            // Double-check Supabase before ejecting a user who has no legacy Firestore doc
                            const sbCheck = await verifySupabaseRole();
                            if (stopped) return;
                            if (sbCheck.found) {
                                onRoleChange(sbCheck.role, sbCheck.data);
                            } else if (!sbCheck.error) {
                                onRoleChange(null, null);
                            }
                        }
                    }, (err) => console.warn("Conn listen error:", err));
                }
            }, (err) => console.warn("Ws listen error:", err));
        };

        // Primary: Check Supabase workspace/connection first so real Supabase users
        // are never falsely ejected by missing legacy Firestore docs.
        (async () => {
            const initial = await verifySupabaseRole();
            if (stopped) return;
            if (initial.found) {
                onRoleChange(initial.role, initial.data);
                sbPollTimer = setInterval(async () => {
                    if (stopped) return;
                    const recheck = await verifySupabaseRole();
                    if (stopped) return;
                    if (recheck.found) {
                        onRoleChange(recheck.role, recheck.data);
                    } else if (!recheck.error) {
                        // Also check Firestore before declaring disconnected
                        attachFirestoreFallback();
                        if (sbPollTimer) {
                            clearInterval(sbPollTimer);
                            sbPollTimer = null;
                        }
                    }
                }, 45000);
            } else {
                attachFirestoreFallback();
            }
        })();

        return () => {
            stopped = true;
            if (sbPollTimer) clearInterval(sbPollTimer);
            if (unsubWs) unsubWs();
            if (unsubConn) unsubConn();
            if (unsubMember) unsubMember();
        };
    },

    // ---------------------------------------------
    // INVITATION SYSTEM (Mailbox Parity)
    // ---------------------------------------------
    getPendingInvites: async (email) => {
        if (!email || email === 'developer@local.test') return [];
        const cleanEmail = email.trim().toLowerCase();
        try {
            const sbInvites = await supabaseRepository.fetchInvitesForEmail(cleanEmail);
            if (Array.isArray(sbInvites) && sbInvites.length > 0) {
                return sbInvites.map((inv) => ({
                    id: inv.id,
                    adminUid: inv.admin_uid,
                    adminEmail: inv.admin_email || '',
                    workerEmail: inv.worker_email || cleanEmail,
                    workspaceName: inv.workspace_name || 'Workspace',
                    workspaceId: inv.workspace_id || '',
                    workspaceUuid: inv.workspace_uuid || null,
                    type: inv.type || 'Invite',
                    timestamp: Number(inv.timestamp || Date.now()),
                    source: 'supabase'
                }));
            }
        } catch (sbErr) {
            console.warn('[Supabase] fetchInvitesForEmail warning:', sbErr?.message);
        }
        try {
            const q = query(collection(db, 'Invites'), where('workerEmail', '==', cleanEmail));
            const snap = await getDocs(q);
            return snap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch (error) {
            console.error("Error fetching invites:", error);
            return [];
        }
    },
    
    acceptWorkspaceInvite: async (invite, user) => {
        try {
            // ── PRIMARY: SUPABASE `rpc_accept_workspace_invite` (atomic server validation) ──
            if (invite?.source === 'supabase' || invite?.workspaceUuid) {
                const res = await supabaseRepository.acceptWorkspaceInvite(user, invite.id, invite.adminUid);
                try {
                    localStorage.setItem('pricelister_active_ws', res.adminUid || invite.adminUid);
                    localStorage.removeItem('pricelister_last_workspace_id');
                    sessionStorage.removeItem('pricelister_stay_on_home');
                } catch (_) {}
                return res;
            }

            // Hardcoded Security Guard: A Head Administrator cannot join another workspace
            const ownWsSnap = await getDoc(doc(db, 'Workspaces', user.uid)).catch(() => null);
            if (ownWsSnap && ownWsSnap.exists()) {
                throw new Error("You are the Head Administrator of an active workspace. You cannot join another workspace without first deleting your own organization.");
            }

            // Security Guard: Clean up any old connection if user was in a different workspace
            const existingConnSnap = await getDoc(doc(db, 'Connections', user.uid)).catch(() => null);
            if (existingConnSnap && existingConnSnap.exists()) {
                const connData = existingConnSnap.data();
                if (connData && connData.adminUid && connData.adminUid !== invite.adminUid) {
                    try {
                        await firestoreService.leaveWorkspace(connData.adminUid, user);
                    } catch (leaveErr) {
                        console.warn("Auto leave previous workspace error:", leaveErr);
                    }
                }
            }

            const workerId = user.uid.substring(0, 8); // Simple worker ID generation
            const roleLevel = invite.workspaceRole !== undefined ? Number(invite.workspaceRole) : getRoleLevel(invite.role || 'WORKER');
            const roleMeta = getRoleMeta(roleLevel);
            const roleTagResolved = invite.roleTag || roleMeta.defaultTag;

            // 1. Create Connection Document
            await setDoc(doc(db, 'Connections', user.uid), {
                adminUid: invite.adminUid,
                adminEmail: invite.adminEmail || '',
                role: roleMeta.id,
                workspaceRole: roleLevel,
                roleTag: roleTagResolved
            });

            // 2. Add User to Workspace Members Collection
            await setDoc(doc(db, `Workspaces/${invite.adminUid}/Members`, user.email.toLowerCase()), {
                status: "Joined",
                workerUid: user.uid,
                appWorkerId: workerId,
                joinedAt: Date.now(),
                name: user.displayName || user.email,
                email: user.email.toLowerCase(),
                role: roleMeta.id,
                workspaceRole: roleLevel,
                roleTag: roleTagResolved,
                canViewProfit: !Boolean(invite.cannotSeeProfit),
                cannotSeeCost: Boolean(invite.cannotSeeCost),
                cannotSeeProfit: Boolean(invite.cannotSeeProfit),
                isRestricted: Boolean(invite.isRestricted || invite.cannotSeeCost || invite.cannotSeeProfit),
                disableDelete: Boolean(invite.disableDelete),
                disableUpdate: Boolean(invite.disableUpdate),
                disableAdd: Boolean(invite.disableAdd),
                productAdded: 0,
                invoiceAdded: 0
            }, { merge: true });

            // 3. Increment workersCount
            await updateDoc(doc(db, 'Workspaces', invite.adminUid), {
                workersCount: increment(1)
            });

            // 4. Delete the invite
            await deleteDoc(doc(db, 'Invites', invite.id));

            // 5. Update local session storage
            try {
                localStorage.setItem('pricelister_active_ws', invite.adminUid);
                localStorage.removeItem('pricelister_last_workspace_id');
                sessionStorage.removeItem('pricelister_stay_on_home');
            } catch (e) {}
            
        } catch (error) {
            console.error("Error accepting invite:", error);
            throw error;
        }
    },

    rejectWorkspaceInvite: async (inviteId) => {
        try {
            await supabaseRepository.deleteInvite(inviteId).catch(() => {});
            await deleteDoc(doc(db, 'Invites', inviteId)).catch(() => {});
        } catch (error) {
            console.error("Error rejecting invite:", error);
            throw error;
        }
    },

    listenUserInvites: (email, callback) => {
        if (!email || email === 'developer@local.test') {
            if (typeof callback === 'function') callback([]);
            return () => {};
        }
        const q = query(collection(db, 'Invites'), where('workerEmail', '==', email.toLowerCase()));
        return onSnapshot(q, (snap) => {
            const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            callback(list);
        }, (err) => console.warn("Invites listen error:", err));
    },

    checkUserWorkspaceConnection: async (user) => {
        if (!user || (!user.uid && !user.email)) return { isConnected: false };
        const uid = user.uid;
        const email = (user.email || '').toLowerCase();
        
        // Demo mode check
        if (uid === 'dev-mock-uid' || email === 'developer@local.test') {
            return { isConnected: true, workspaceId: 'DEMO-SANDBOX-01', role: 'CREATOR_ADMIN' };
        }

        try {
            // Check if user is creator/admin of a workspace
            if (uid) {
                const adminWs = await getDoc(doc(db, 'Workspaces', uid));
                if (adminWs.exists()) {
                    return { isConnected: true, workspaceId: adminWs.data().workspaceId || uid, role: 'ADMIN' };
                }
            }

            // Check if user has an active connection document
            if (uid) {
                const connSnap = await getDoc(doc(db, 'Connections', uid));
                if (connSnap.exists() && connSnap.data()?.adminUid) {
                    return { isConnected: true, workspaceId: connSnap.data().adminUid, role: connSnap.data().role || 'WORKER' };
                }
            }

            // Check if user is in any demo local connections
            const demoConn = localStorage.getItem('pricelister_demo_connection_' + (email || uid));
            if (demoConn) {
                const parsed = JSON.parse(demoConn);
                if (parsed && parsed.workspaceId) {
                    return { isConnected: true, workspaceId: parsed.workspaceId, role: parsed.role || 'WORKER' };
                }
            }

            return { isConnected: false };
        } catch (e) {
            console.warn("Connection check failed:", e);
            return { isConnected: false };
        }
    },

    createJoinRequest: async (workspaceDocId, user) => {
        if (!user || !user.email) throw new Error("A valid email address is required to request joining.");
        const email = user.email.toLowerCase();
        const requestData = {
            uid: user.uid || ('req_' + Date.now()),
            email: email,
            displayName: user.displayName || user.name || email.split('@')[0],
            photoURL: user.photoURL || '',
            requestedAt: Date.now(),
            status: 'PENDING',
            workspaceDocId: workspaceDocId
        };

        // Try Firestore
        try {
            await setDoc(doc(db, `Workspaces/${workspaceDocId}/JoinRequests`, email), requestData, { merge: true });
        } catch (e) {
            console.warn("Firestore join request save failed, using local/demo store:", e);
        }

        // Always save to demo/local store for seamless local and offline testing
        try {
            const key = `pricelister_join_requests_${workspaceDocId}`;
            const existing = JSON.parse(localStorage.getItem(key) || '[]');
            const filtered = existing.filter(r => (r.email || '').toLowerCase() !== email);
            filtered.unshift(requestData);
            localStorage.setItem(key, JSON.stringify(filtered));
        } catch (err) {}

        return requestData;
    },

    listenJoinRequests: (workspaceDocId, callback) => {
        if (!workspaceDocId) return () => {};

        const localKey = `pricelister_join_requests_${workspaceDocId}`;
        const readLocal = () => {
            try {
                const list = JSON.parse(localStorage.getItem(localKey) || '[]');
                return list.filter(r => r.status === 'PENDING');
            } catch (e) { return []; }
        };

        // If in mock or offline
        if (workspaceDocId === 'ws_dev_mock' || workspaceDocId === 'DEMO-SANDBOX-01' || workspaceDocId === 'dev-mock-uid') {
            callback(readLocal());
            const interval = setInterval(() => callback(readLocal()), 2000);
            return () => clearInterval(interval);
        }

        try {
            const q = collection(db, `Workspaces/${workspaceDocId}/JoinRequests`);
            return onSnapshot(q, (snap) => {
                const firestoreList = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.status === 'PENDING');
                const localList = readLocal();
                const mergedMap = new Map();
                firestoreList.forEach(item => mergedMap.set(item.email.toLowerCase(), item));
                localList.forEach(item => {
                    if (!mergedMap.has(item.email.toLowerCase())) {
                        mergedMap.set(item.email.toLowerCase(), item);
                    }
                });
                callback(Array.from(mergedMap.values()));
            }, (err) => {
                console.warn("Join requests listener fallback to local:", err);
                callback(readLocal());
            });
        } catch (e) {
            callback(readLocal());
            return () => {};
        }
    },

    approveJoinRequest: async (workspaceDocId, request) => {
        if (!workspaceDocId || !request || !request.email) throw new Error("Invalid request");
        const email = request.email.toLowerCase();
        const workerId = (request.uid || 'usr_' + Date.now()).substring(0, 8);

        // 1. Add to Members subcollection
        const memberData = {
            status: "Joined",
            workerUid: request.uid || ('uid_' + Date.now()),
            appWorkerId: workerId,
            joinedAt: Date.now(),
            name: request.displayName || email.split('@')[0],
            email: email,
            photoURL: request.photoURL || '',
            role: "WORKER",
            workspaceRole: 3,
            roleTag: "Worker",
            canViewProfit: false,
            cannotSeeCost: false,
            cannotSeeProfit: false,
            isRestricted: false,
            disableDelete: false,
            disableUpdate: false,
            disableAdd: false,
            productAdded: 0,
            invoiceAdded: 0
        };

        try {
            await setDoc(doc(db, `Workspaces/${workspaceDocId}/Members`, email), memberData, { merge: true });
            
            // 2. Create Connection doc
            if (request.uid) {
                await setDoc(doc(db, 'Connections', request.uid), {
                    adminUid: workspaceDocId,
                    role: 'WORKER',
                    workspaceRole: 3,
                    roleTag: 'Worker',
                    email: email,
                    name: memberData.name
                }, { merge: true });
            }

            // 3. Update JoinRequest status or remove
            await deleteDoc(doc(db, `Workspaces/${workspaceDocId}/JoinRequests`, email)).catch(() => {});
            
            // 4. Increment workersCount
            await updateDoc(doc(db, 'Workspaces', workspaceDocId), {
                workersCount: increment(1)
            }).catch(() => {});
        } catch (e) {
            console.warn("Firestore approve failed, updating local/demo state:", e);
        }

        // Update local/demo storage
        try {
            const key = `pricelister_join_requests_${workspaceDocId}`;
            const existing = JSON.parse(localStorage.getItem(key) || '[]');
            const updated = existing.filter(r => (r.email || '').toLowerCase() !== email);
            localStorage.setItem(key, JSON.stringify(updated));

            // Mark connection locally
            localStorage.setItem('pricelister_demo_connection_' + email, JSON.stringify({
                workspaceId: workspaceDocId,
                role: 'WORKER'
            }));
            if (request.uid) {
                localStorage.setItem('pricelister_demo_connection_' + request.uid, JSON.stringify({
                    workspaceId: workspaceDocId,
                    role: 'WORKER'
                }));
            }
        } catch (err) {}

        return memberData;
    },

    rejectJoinRequest: async (workspaceDocId, requestEmail) => {
        if (!workspaceDocId || !requestEmail) return;
        const email = requestEmail.toLowerCase();
        try {
            await deleteDoc(doc(db, `Workspaces/${workspaceDocId}/JoinRequests`, email)).catch(() => {});
        } catch (e) {}

        try {
            const key = `pricelister_join_requests_${workspaceDocId}`;
            const existing = JSON.parse(localStorage.getItem(key) || '[]');
            const updated = existing.filter(r => (r.email || '').toLowerCase() !== email);
            localStorage.setItem(key, JSON.stringify(updated));
        } catch (err) {}
    },

    leaveWorkspace: async (adminUid, currentUser = null) => {
        const user = currentUser || auth.currentUser;
        if (!user || !user.uid) throw new Error("No authenticated user.");
        
        if (adminUid === user.uid) {
            throw new Error("Workspace creators cannot leave their own workspace. If you wish to destroy this workspace, use Delete Workspace.");
        }

        const email = (user.email || '').trim().toLowerCase();

        // ── PRIMARY: SUPABASE `rpc_leave_workspace` ──
        try {
            await supabaseRepository.leaveWorkspace(user);
            supabaseSyncService.unsubscribeRealtime();
        } catch (sbErr) {
            console.warn('[Supabase] rpc_leave_workspace notice:', sbErr?.message);
        }

        // 1. Delete user connection
        await deleteDoc(doc(db, 'Connections', user.uid)).catch(e => console.warn("Conn delete error:", e));

        // 2. Remove member doc in workspace
        if (email) {
            await deleteDoc(doc(db, `Workspaces/${adminUid}/Members`, email)).catch(e => console.warn("Member doc delete error:", e));
        }

        // 3. Decrement workersCount in workspace
        await updateDoc(doc(db, 'Workspaces', adminUid), {
            workersCount: increment(-1)
        }).catch(e => console.warn("Workers count update error:", e));

        // Clear local storage cache
        try {
            localStorage.removeItem('pricelister_last_workspace_id');
        } catch(e) {}
    },

    deleteEntireWorkspace: async (adminUid, currentUser = null) => {
        const user = currentUser || auth.currentUser;
        if (!user || !user.uid) throw new Error("No authenticated user.");

        if (adminUid !== user.uid) {
            throw new Error("Only the primary workspace admin/creator can delete this workspace.");
        }

        // ── PRIMARY: SUPABASE `rpc_delete_workspace` (strict server gate — never bypass) ──
        try {
            await supabaseRepository.deleteWorkspace(user, false);
            supabaseSyncService.unsubscribeRealtime();
        } catch (sbErr) {
            console.error('[Supabase] rpc_delete_workspace blocked deletion:', sbErr?.message);
            throw new Error(sbErr?.message || 'Supabase could not verify workspace deletion. Deletion paused.');
        }

        // 1. Check member count - MUST be 0 members (except the admin themselves)
        const membersRef = collection(db, `Workspaces/${adminUid}/Members`);
        const membersSnap = await getDocs(membersRef);
        const activeOtherMembers = membersSnap.docs.filter(d => {
            const m = d.data();
            const mEmail = (m.email || d.id || '').toLowerCase();
            const isSelf = mEmail === (user.email || '').toLowerCase() || m.workerUid === user.uid;
            return !isSelf;
        });

        if (activeOtherMembers.length > 0) {
            throw new Error(`Cannot delete workspace. There are still ${activeOtherMembers.length} active member(s) connected. Please remove all members first from the Workers tab.`);
        }

        // 2. Delete all subcollections: Products, Invoices, BusinessInvoices, Categories, ClientProfiles, BusinessProfiles, CustomerProfiles, Members, AppSettings, ReceiptData
        const subcollections = [
            'Products',
            'Invoices',
            'BusinessInvoices',
            'Categories',
            'Regions',
            'ClientProfiles',
            'BusinessProfiles',
            'CustomerProfiles',
            'Members',
            'AppSettings',
            'ReceiptData',
            'Templates',
            'CodeTemplates',
            'CodeSequences',
            'CodeReservations',
            'CodeHistory',
            'CodeBatches',
            'FinanceAccounts',
            'FinanceTransactions',
            'EmiAccounts',
            'EmiPayments'
        ];

        for (const sub of subcollections) {
            try {
                const subRef = collection(db, `Workspaces/${adminUid}/${sub}`);
                const snap = await getDocs(subRef);
                const deletePromises = snap.docs.map(d => deleteDoc(d.ref));
                await Promise.all(deletePromises);
            } catch (err) {
                console.warn(`Error clearing subcollection ${sub}:`, err);
            }
        }

        // 3. Delete any pending invites sent for this workspace
        try {
            const invitesQ = query(collection(db, 'Invites'), where('adminUid', '==', adminUid));
            const invitesSnap = await getDocs(invitesQ);
            const inviteDeletes = invitesSnap.docs.map(d => deleteDoc(d.ref));
            await Promise.all(inviteDeletes);
        } catch (err) {
            console.warn("Error deleting workspace invites:", err);
        }

        // 4. Delete Supabase assets folder for this workspace
        try {
            await storageService.deleteWorkspaceAssets(adminUid);
        } catch (err) {
            console.warn("Error deleting Supabase workspace assets:", err);
        }

        // 5. Delete the main Workspace document
        await deleteDoc(doc(db, 'Workspaces', adminUid));

        // 6. Update user role in userCollection
        try {
            await updateDoc(doc(db, 'userCollection', user.uid), {
                role: 'USER',
                workspaceId: null
            });
        } catch(e) {}

        // Clear local storage cache
        try {
            localStorage.removeItem('pricelister_last_workspace_id');
        } catch(e) {}
    },

    // ---------------------------------------------
    // EMAIL SENDER & USER MAILBOX NOTIFICATIONS
    // ---------------------------------------------
    sendEmailNotification: async ({ to, subject, html, text, type = 'general', metadata = {} }) => {
        if (!to) return;
        try {
            const cleanEmail = to.trim().toLowerCase();
            const emailDoc = {
                to: [cleanEmail],
                message: {
                    subject: subject,
                    html: html || '',
                    text: text || (html ? html.replace(/<[^>]*>/g, '') : '')
                },
                type: type,
                metadata: metadata,
                createdAt: Date.now(),
                createdIso: new Date().toISOString()
            };

            // 1. Standard Firebase Trigger Email collection ('mail')
            await addDoc(collection(db, 'mail'), emailDoc).catch(e => console.warn("Firestore mail write warning:", e));

            // 2. User Mailbox Notifications subcollection for immediate in-app visibility
            await addDoc(collection(db, `userMailbox/${cleanEmail}/messages`), {
                subject,
                body: text || (html ? html.replace(/<[^>]*>/g, '') : ''),
                html: html || '',
                type,
                metadata,
                read: false,
                timestamp: Date.now(),
                dateFormatted: new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
            }).catch(e => console.warn("userMailbox write warning:", e));
        } catch (err) {
            console.warn("sendEmailNotification error:", err);
        }
    },

    notifyWorkerRemoved: async (workspaceName, workerEmail, adminEmail) => {
        const wsName = workspaceName || 'PriceLister Workspace';
        const subject = `"${wsName}" Administrator removed you from their Workspace`;
        const html = `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1.5px solid #e4e4e7; border-radius: 16px; background: #ffffff;">
                <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 16px;">
                    <div style="width: 36px; height: 36px; border-radius: 10px; background: #fee2e2; color: #dc2626; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 18px;">&times;</div>
                    <h2 style="margin: 0; font-size: 1.25rem; font-weight: 800; color: #09090b;">Workspace Removal Notice</h2>
                </div>
                <p style="color: #27272a; font-size: 0.95rem; line-height: 1.5; margin-bottom: 14px;">
                    This is an automated notification to inform you that the administrator of <strong>${wsName}</strong> (${adminEmail || 'Administrator'}) has removed you from their workspace.
                </p>
                <div style="background: #f4f4f5; border: 1px solid #e4e4e7; border-radius: 10px; padding: 12px 16px; margin-bottom: 18px;">
                    <div style="font-size: 0.78rem; font-weight: 700; color: #71717a; text-transform: uppercase; letter-spacing: 0.05em;">Status</div>
                    <div style="font-size: 0.88rem; font-weight: 800; color: #dc2626; margin-top: 2px;">Session Terminated and Privileges Revoked</div>
                </div>
                <p style="color: #71717a; font-size: 0.82rem; line-height: 1.5; margin-bottom: 0;">
                    Your workspace membership and active session have been cleared. If you believe this action was made in error, please contact the workspace administrator directly.
                </p>
                <div style="margin-top: 24px; padding-top: 14px; border-top: 1px solid #f1f5f9; font-size: 0.76rem; color: #a1a1aa; display: flex; justify-content: space-between;">
                    <span>PriceLister Security System</span>
                    <span>${new Date().toLocaleDateString()}</span>
                </div>
            </div>
        `;
        return firestoreService.sendEmailNotification({
            to: workerEmail,
            subject,
            html,
            text: `"${wsName}" Administrator removed you from their Workspace. Your access has been revoked.`,
            type: 'worker_removed',
            metadata: { workspaceName: wsName, adminEmail, removedAt: Date.now() }
        });
    },

    getUserMailboxMessages: async (email) => {
        if (!email || email === 'developer@local.test') return [];
        try {
            const cleanEmail = email.trim().toLowerCase();
            const coll = collection(db, `userMailbox/${cleanEmail}/messages`);
            const snap = await getDocs(coll);
            const messages = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            return messages.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        } catch (e) {
            console.warn("getUserMailboxMessages error:", e);
            return [];
        }
    },

    getWorkspaceMembers: async (adminUid) => {
        if (adminUid === 'ws_dev_mock' || adminUid === 'dev-mock-uid' || !adminUid) {
            try {
                const rawMock = localStorage.getItem('pricelister_mock_members');
                if (rawMock) {
                    const parsed = JSON.parse(rawMock);
                    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
                }
            } catch (e) {}

            const defaultMockMembers = [
                {
                    email: 'developer@local.test',
                    name: 'Demo Admin (Testing)',
                    role: 'ADMIN',
                    workspaceRole: 1,
                    roleTag: 'Admin',
                    status: 'Joined',
                    isCreator: true,
                    canViewProfit: true,
                    isRestricted: false,
                    joinedAt: Date.now() - 86400000 * 30,
                    productAdded: 14,
                    invoiceAdded: 22,
                    totalDeleted: 0
                },
                {
                    email: 'sarah.coadmin@pricelister.app',
                    name: 'Sarah Jenkins',
                    role: 'CO_ADMIN',
                    workspaceRole: 2,
                    roleTag: 'Co-Admin',
                    status: 'Joined',
                    isCreator: false,
                    canViewProfit: true,
                    isRestricted: false,
                    joinedAt: Date.now() - 86400000 * 15,
                    productAdded: 8,
                    invoiceAdded: 9,
                    totalDeleted: 1
                },
                {
                    email: 'marcus.manager@pricelister.app',
                    name: 'Marcus Vance',
                    role: 'WORKER',
                    workspaceRole: 3,
                    roleTag: 'Worker',
                    status: 'Joined',
                    isCreator: false,
                    canViewProfit: false,
                    isRestricted: false,
                    joinedAt: Date.now() - 86400000 * 10,
                    productAdded: 5,
                    invoiceAdded: 14,
                    totalDeleted: 0
                },
                {
                    email: 'alex.worker@pricelister.app',
                    name: 'Alex Taylor',
                    role: 'WORKER',
                    workspaceRole: 3,
                    roleTag: 'Worker',
                    status: 'Joined',
                    isCreator: false,
                    canViewProfit: false,
                    isRestricted: false,
                    joinedAt: Date.now() - 86400000 * 5,
                    productAdded: 2,
                    invoiceAdded: 6,
                    totalDeleted: 0
                },
                {
                    email: 'olivia.visitor@pricelister.app',
                    name: 'Olivia Guest',
                    role: 'VISITOR',
                    workspaceRole: 4,
                    roleTag: 'Visitor',
                    status: 'Joined',
                    isCreator: false,
                    canViewProfit: false,
                    isRestricted: true,
                    disableAdd: true,
                    disableUpdate: true,
                    disableDelete: true,
                    joinedAt: Date.now() - 86400000 * 2,
                    productAdded: 0,
                    invoiceAdded: 0,
                    totalDeleted: 0
                }
            ];

            try {
                localStorage.setItem('pricelister_mock_members', JSON.stringify(defaultMockMembers));
            } catch (e) {}

            return defaultMockMembers;
        }
        // ── PRIMARY: SUPABASE `workspace_members` (RLS protected) ──
        try {
            const sbRows = await supabaseRepository.fetchWorkspaceMembers(adminUid);
            if (Array.isArray(sbRows) && sbRows.length > 0) {
                return sbRows.map(mapMemberRowToClient).filter(Boolean);
            }
        } catch (sbErr) {
            console.warn('[Supabase] fetchWorkspaceMembers fallback:', sbErr?.message);
        }
        try {
            const membersRef = collection(db, `Workspaces/${adminUid}/Members`);
            const snap = await getDocs(membersRef);
            return snap.docs.map(d => ({ email: d.id, ...d.data() }));
        } catch (e) {
            console.warn("Error fetching workspace members:", e);
            return [];
        }
    },

    updateWorkspaceMember: async (workspaceDocUid, memberEmail, updates = {}) => {
        if (!workspaceDocUid || !memberEmail) return false;
        const cleanEmail = memberEmail.toLowerCase().trim();

        // 1. Mock support
        if (workspaceDocUid === 'ws_dev_mock' || workspaceDocUid === 'dev-mock-uid') {
            try {
                const rawMock = localStorage.getItem('pricelister_mock_members');
                if (rawMock) {
                    const parsed = JSON.parse(rawMock);
                    const idx = parsed.findIndex(m => (m.email || '').toLowerCase() === cleanEmail);
                    if (idx >= 0) {
                        parsed[idx] = { ...parsed[idx], ...updates };
                        localStorage.setItem('pricelister_mock_members', JSON.stringify(parsed));
                    }
                }
            } catch (e) {}
            return true;
        }

        // ── PRIMARY: SUPABASE `rpc_update_member_permissions` / table update ──
        try {
            const caller = auth.currentUser;
            if (caller && (updates.role !== undefined || updates.isRestricted !== undefined || updates.disableAdd !== undefined || updates.disableUpdate !== undefined || updates.disableDelete !== undefined || updates.accessRevoked !== undefined)) {
                await supabaseRepository.updateMemberPermissions(caller, workspaceDocUid, cleanEmail, {
                    role: updates.role || 'WORKER',
                    isRestricted: updates.isRestricted,
                    disableDelete: updates.disableDelete,
                    disableUpdate: updates.disableUpdate,
                    disableAdd: updates.disableAdd,
                    accessRevoked: updates.accessRevoked,
                    revokeReason: updates.revokeReason
                });
            }
            const snakePatch = {};
            if (updates.roleTag !== undefined) snakePatch.role_tag = updates.roleTag;
            if (updates.name !== undefined) snakePatch.name = updates.name;
            if (updates.cannotSeeCost !== undefined) snakePatch.cannot_see_cost = Boolean(updates.cannotSeeCost);
            if (updates.cannotSeeProfit !== undefined) snakePatch.cannot_see_profit = Boolean(updates.cannotSeeProfit);
            if (updates.canViewProfit !== undefined) snakePatch.can_view_profit = Boolean(updates.canViewProfit);
            if (Object.keys(snakePatch).length > 0) {
                await supabaseRepository.updateWorkspaceMemberFields(workspaceDocUid, cleanEmail, snakePatch);
            }
            return true;
        } catch (sbErr) {
            console.warn('[Supabase] updateWorkspaceMember fallback:', sbErr?.message);
        }

        // 2. Real Firestore
        try {
            const memberRef = doc(db, `Workspaces/${workspaceDocUid}/Members`, cleanEmail);
            await setDoc(memberRef, updates, { merge: true });

            // ONLY sync root Workspace doc IF the member being updated IS genuinely the Admin!
            // Non-admin workers and invited team members can NEVER overwrite the workspace adminName or AdminUri!
            try {
                const wsRef = doc(db, 'Workspaces', workspaceDocUid);
                const wsSnap = await getDoc(wsRef);
                if (wsSnap.exists()) {
                    const wsData = wsSnap.data();
                    const adminEmail = (wsData.adminEmail || wsData.email || '').toLowerCase().trim();
                    const isTargetAdmin = (adminEmail && cleanEmail === adminEmail) || updates.isAdmin === true || updates.isCreator === true;
                    const isCallerAdmin = auth.currentUser && (auth.currentUser.uid === workspaceDocUid || (auth.currentUser.email || '').toLowerCase() === adminEmail);

                    if (isTargetAdmin && isCallerAdmin) {
                        const rootWsUpdates = {};
                        if (updates.roleTag) rootWsUpdates.adminRoleTag = updates.roleTag;
                        if (updates.photoURL) {
                            rootWsUpdates.adminPhotoURL = updates.photoURL;
                            rootWsUpdates.adminUri = updates.photoURL;
                            rootWsUpdates.AdminUri = updates.photoURL;
                        }
                        if (updates.name) rootWsUpdates.adminName = updates.name;

                        if (Object.keys(rootWsUpdates).length > 0) {
                            await setDoc(wsRef, rootWsUpdates, { merge: true });
                        }
                    }
                }
            } catch (e) {
                console.warn("Could not sync admin details to workspace doc:", e);
            }
            return true;
        } catch (err) {
            console.warn("Error updating workspace member in Firestore:", err);
            return false;
        }
    },

    updateMetricsCounter: async (workspaceDocUid, type, isAdding, itemCreatorId = null, count = 1) => {
        if (!workspaceDocUid || workspaceDocUid === 'ws_dev_mock') return;
        const currentUser = auth.currentUser;
        if (!currentUser) return;
        
        try {
            const userEmail = currentUser.email ? currentUser.email.toLowerCase() : '';
            const isWorker = workspaceDocUid !== currentUser.uid;

            const field = (() => {
                switch (type) {
                    case 'product': return isWorker ? 'productAdded' : 'adminProductCount';
                    case 'invoice': return isWorker ? 'invoiceAdded' : 'adminInvoiceCount';
                    case 'category': return isWorker ? 'categoryAdded' : 'adminCategoryCount';
                    case 'client': return isWorker ? 'clientAdded' : 'adminClientCount';
                    case 'business': return isWorker ? 'businessAdded' : 'adminBusinessCount';
                    case 'customer': return isWorker ? 'clientAdded' : 'adminClientCount';
                    default: return null;
                }
            })();
            if (!field) return;

            const targetRef = isWorker
                ? doc(db, `Workspaces/${workspaceDocUid}/Members`, userEmail)
                : doc(db, 'Workspaces', workspaceDocUid);

            const updates = {};
            const qty = Number(count) || 1;
            if (isAdding) {
                updates[field] = increment(qty);
            } else {
                const delField = isWorker ? 'totalDeleted' : 'adminTotalDeleted';
                updates[delField] = increment(qty);
                // Decrement creation field if user created it or creator matches
                updates[field] = increment(-qty);
            }

            await updateDoc(targetRef, updates).catch(async (err) => {
                if (err.code === 'not-found') {
                    await setDoc(targetRef, updates, { merge: true });
                } else {
                    console.warn("Could not update metrics counter:", err);
                }
            });
        } catch (e) {
            console.warn("Metrics counter update error:", e);
        }
    },

    listenMemberMetrics: (workspaceDocUid, email, onUpdate) => {
        if (!workspaceDocUid) return () => {};
        if (workspaceDocUid === 'ws_dev_mock') {
            if (typeof onUpdate === 'function') {
                onUpdate({
                    adminProductCount: 12,
                    adminInvoiceCount: 16,
                    adminCategoryCount: 4,
                    adminClientCount: 6,
                    adminBusinessCount: 4,
                    workersCount: 1
                }, true);
            }
            return () => {};
        }
        const currentUser = auth.currentUser;
        const isWorker = currentUser ? (workspaceDocUid !== currentUser.uid) : false;
        
        if (isWorker && email) {
            const memberRef = doc(db, `Workspaces/${workspaceDocUid}/Members`, email.toLowerCase());
            return onSnapshot(memberRef, (snap) => {
                if (snap.exists()) {
                    onUpdate(snap.data(), false);
                }
            }, (err) => console.warn("Member metrics listen error:", err));
        } else {
            const wsRef = doc(db, 'Workspaces', workspaceDocUid);
            return onSnapshot(wsRef, (snap) => {
                if (snap.exists()) {
                    onUpdate(snap.data(), true);
                }
            }, (err) => console.warn("Workspace metrics listen error:", err));
        }
    },

    updateWorkspacePrimaryBusiness: async (workspaceDocUid, primaryBusinessId, primaryBusinessName = '') => {
        if (!workspaceDocUid) return false;
        if (workspaceDocUid === 'ws_dev_mock' || workspaceDocUid === 'dev-mock-uid') {
            try {
                const dbObj = JSON.parse(localStorage.getItem('pricelister_demo_db_v2') || '{}');
                if (!dbObj.Workspaces) dbObj.Workspaces = {};
                if (!dbObj.Workspaces[workspaceDocUid]) dbObj.Workspaces[workspaceDocUid] = {};
                dbObj.Workspaces[workspaceDocUid].primaryBusinessId = primaryBusinessId;
                dbObj.Workspaces[workspaceDocUid].primaryBusinessName = primaryBusinessName;
                localStorage.setItem('pricelister_demo_db_v2', JSON.stringify(dbObj));
            } catch(e) {}
            return true;
        }

        try {
            const wsRef = doc(db, 'Workspaces', workspaceDocUid);
            await setDoc(wsRef, {
                primaryBusinessId,
                primaryBusinessName,
                primaryBusinessUpdatedAt: Date.now()
            }, { merge: true });
            return true;
        } catch(e) {
            console.warn("Could not update workspace primary business:", e);
            return false;
        }
    }
};


// High-speed Session, LocalStorage & In-Memory Snapshot Cache to guarantee instant UI rendering without flicker
const firestoreRepoCache = new Map();

export const getRepoCache = (key) => {
    if (firestoreRepoCache.has(key)) return firestoreRepoCache.get(key);
    try {
        const raw = sessionStorage.getItem(`pl_fs_snap_${key}`) || localStorage.getItem(`pl_fs_snap_${key}`);
        if (raw) {
            const data = JSON.parse(raw);
            firestoreRepoCache.set(key, data);
            return data;
        }
    } catch(e) {}
    return null;
};

export const setRepoCache = (key, data) => {
    firestoreRepoCache.set(key, data);
    try {
        const raw = JSON.stringify(data);
        sessionStorage.setItem(`pl_fs_snap_${key}`, raw);
        localStorage.setItem(`pl_fs_snap_${key}`, raw);
    } catch(e) {}
};

// Modular Repository Factory
export const createRepository = (collectionName, workspaceId) => {
    const cacheKey = `${workspaceId || 'default'}:${collectionName}`;

    // For local dev / UI testing sandbox
    if (workspaceId === 'ws_dev_mock') {
        return {
            getAll: async () => {
                const store = getDemoStore(collectionName);
                return JSON.parse(JSON.stringify(store));
            },
            listenAll: (callback, additionalConditions = [], onError = null) => {
                const store = getDemoStore(collectionName);
                callback(JSON.parse(JSON.stringify(store)));
                return () => {}; // mock unsubscribe
            },
            getById: async (id) => {
                const store = getDemoStore(collectionName);
                const item = store.find(i => i.id === id || i.uniqueId === id);
                return item ? JSON.parse(JSON.stringify(item)) : null;
            },
            add: async (data) => {
                const store = getDemoStore(collectionName);
                const id = data.id || `demo_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
                const item = { ...data, id, uniqueId: data.uniqueId || id, createdAt: data.createdAt || new Date().toISOString() };
                store.push(item);
                saveDemoStore();
                return id;
            },
            update: async (id, data) => {
                const store = getDemoStore(collectionName);
                const idx = store.findIndex(i => i.id === id || i.uniqueId === id);
                if (idx >= 0) {
                    store[idx] = { ...store[idx], ...data, updatedTimestamp: Date.now() };
                    saveDemoStore();
                }
            },
            delete: async (id) => {
                const store = getDemoStore(collectionName);
                const idx = store.findIndex(i => i.id === id || i.uniqueId === id);
                if (idx >= 0) {
                    store.splice(idx, 1);
                    saveDemoStore();
                }
            }
        };
    }

    // ── SUPABASE-FIRST OFFLINE-SYNC REPOSITORY FOR CORE ANDROID-PARITY TABLES ──
    const sbMap = resolveEntityMapping(collectionName);
    if (sbMap) {
        const { table, entityType, keyCol } = sbMap;
        const filterInvoiceChannel = (items) => {
            if (collectionName === 'CustomerInvoices') return items.filter((i) => !i.isBusinessInvoice);
            if (collectionName === 'BusinessInvoices') return items.filter((i) => !!i.isBusinessInvoice);
            return items;
        };

        const loadMergedFromSupabase = async () => {
            const wsUuid = await resolveWorkspaceUuid(workspaceId);
            const activeIds = wsUuid
                ? await indexedDbStore.getActiveEntityIds(wsUuid, entityType).catch(() => new Set())
                : new Set();
            const localItems = wsUuid
                ? await indexedDbStore.getEntitiesByWorkspace(wsUuid, entityType).catch(() => [])
                : [];
            const remoteRows = await supabaseRepository.fetchTableRows(table, workspaceId);
            if (remoteRows === null) {
                return filterInvoiceChannel(localItems.length ? localItems : (getRepoCache(cacheKey) || []));
            }
            const mappedRemote = remoteRows.map((r) => mapRowToClient(entityType, r)).filter(Boolean);

            // Shield any item with an active PENDING/SYNCING mutation (no update bounce-back / delete resurrection!)
            const mergedMap = new Map();
            for (const item of mappedRemote) {
                const k = String(item.uniqueId || item.id || '');
                if (k && !activeIds.has(k)) mergedMap.set(k, item);
            }
            for (const local of localItems) {
                const k = String(local.uniqueId || local.id || '');
                if (k && activeIds.has(k)) mergedMap.set(k, local);
            }
            const merged = Array.from(mergedMap.values());
            if (wsUuid) {
                await indexedDbStore.putEntitiesSnapshot(wsUuid, entityType, merged).catch(() => {});
            }
            setRepoCache(cacheKey, merged);
            return filterInvoiceChannel(merged);
        };

        return {
            getAll: async () => {
                const cached = getRepoCache(cacheKey);
                try {
                    const fetchPromise = loadMergedFromSupabase();
                    if (cached !== null && cached.length > 0) {
                        return await Promise.race([
                            fetchPromise,
                            new Promise((resolve) => setTimeout(() => resolve(filterInvoiceChannel(cached)), 900))
                        ]);
                    }
                    return await fetchPromise;
                } catch (err) {
                    console.warn(`[SupabaseRepo] getAll(${collectionName}) fallback:`, err?.message);
                    return filterInvoiceChannel(cached || []);
                }
            },

            listenAll: (callback, _additionalConditions = [], onError = null) => {
                const deliver = (list) => {
                    try { callback(filterInvoiceChannel(list)); } catch (e) { console.warn('listenAll callback error:', e); }
                };
                const cached = getRepoCache(cacheKey);
                if (cached !== null) deliver(cached);

                // Initial Supabase pull
                loadMergedFromSupabase()
                    .then((fresh) => deliver(fresh))
                    .catch((err) => { if (typeof onError === 'function') onError(err); });

                // Realtime invalidation listener driven by Supabase `sync_changes`
                const unsub = supabaseSyncService.subscribeRemoteChanges(async (detail) => {
                    if (!detail?.touchedTypes || detail.touchedTypes.includes(entityType)) {
                        const wsUuid = await resolveWorkspaceUuid(workspaceId);
                        if (wsUuid) {
                            const updated = await indexedDbStore.getEntitiesByWorkspace(wsUuid, entityType).catch(() => null);
                            if (updated) {
                                setRepoCache(cacheKey, updated);
                                deliver(updated);
                                return;
                            }
                        }
                        loadMergedFromSupabase().then(deliver).catch(() => {});
                    }
                });

                return () => {
                    if (typeof unsub === 'function') unsub();
                };
            },

            getById: async (id) => {
                const key = String(id || '');
                if (!key) return null;
                const cached = getRepoCache(cacheKey) || [];
                const foundLocal = cached.find((i) => i.id === key || i.uniqueId === key);
                const row = await supabaseRepository.fetchTableRowByKey(table, workspaceId, keyCol, key);
                if (row) return mapRowToClient(entityType, row);
                return foundLocal || null;
            },

            add: async (data) => {
                const id = String(data.uniqueId || data.id || `pl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
                const payload = { ...data, id, uniqueId: data.uniqueId || id, timestamp: data.timestamp || Date.now(), updatedTimestamp: Date.now() };
                const cached = getRepoCache(cacheKey) || [];
                const next = [payload, ...cached.filter((i) => (i.uniqueId || i.id) !== id)];
                setRepoCache(cacheKey, next);

                const wsUuid = await resolveWorkspaceUuid(workspaceId);
                if (wsUuid) {
                    await supabaseSyncService.enqueueAndSync(wsUuid, entityType, id, 'CREATE', payload, null);
                }
                return id;
            },

            update: async (id, data) => {
                const key = String(id || '');
                if (!key) return;
                const cached = getRepoCache(cacheKey) || [];
                const existing = cached.find((i) => i.id === key || i.uniqueId === key) || {};
                const merged = { ...existing, ...data, id: key, uniqueId: existing.uniqueId || data.uniqueId || key, updatedTimestamp: Date.now() };
                const next = existing.id || existing.uniqueId
                    ? cached.map((i) => ((i.id === key || i.uniqueId === key) ? merged : i))
                    : [merged, ...cached];
                setRepoCache(cacheKey, next);

                const wsUuid = await resolveWorkspaceUuid(workspaceId);
                if (wsUuid) {
                    await supabaseSyncService.enqueueAndSync(
                        wsUuid,
                        entityType,
                        key,
                        'UPDATE',
                        merged,
                        existing.recordVersion ?? null
                    );
                }
            },

            delete: async (id) => {
                const key = String(id || '');
                if (!key) return;
                const cached = getRepoCache(cacheKey) || [];
                setRepoCache(cacheKey, cached.filter((i) => i.id !== key && i.uniqueId !== key));

                const wsUuid = await resolveWorkspaceUuid(workspaceId);
                if (wsUuid) {
                    await supabaseSyncService.enqueueAndSync(wsUuid, entityType, key, 'DELETE', { uniqueId: key, id: key }, null);
                }
            }
        };
    }

    // Real Firestore implementation (legacy web-only auxiliary collections)
    const baseCollectionPath = `Workspaces/${workspaceId}/${collectionName}`;
    const collRef = collection(db, baseCollectionPath);

    return {
        getAll: async (additionalConditions = []) => {
            let q = query(collRef);
            if (additionalConditions.length > 0) {
                q = query(collRef, ...additionalConditions);
            }
            try {
                // If conditions are standard and cached data exists, race network with fast fallback to avoid hanging
                const cached = additionalConditions.length === 0 ? getRepoCache(cacheKey) : null;
                const fetchPromise = getDocs(q).then(snap => {
                    const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                    if (additionalConditions.length === 0) {
                        setRepoCache(cacheKey, data);
                    }
                    return data;
                });

                if (cached !== null) {
                    // Fast fallback: if network doesn't respond in 900ms, immediately return cache and let background refresh
                    return await Promise.race([
                        fetchPromise,
                        new Promise(resolve => setTimeout(() => resolve(cached), 900))
                    ]);
                }

                return await fetchPromise;
            } catch (err) {
                console.warn(`Error reading ${baseCollectionPath}:`, err);
                const cached = getRepoCache(cacheKey);
                if (additionalConditions.length === 0 && cached !== null) {
                    return cached;
                }
                throw err;
            }
        },
        
        listenAll: (callback, additionalConditions = [], onError = null) => {
            let q = query(collRef);
            if (additionalConditions.length > 0) {
                q = query(collRef, ...additionalConditions);
            } else {
                const cached = getRepoCache(cacheKey);
                if (cached !== null) {
                    // Immediately deliver cached snapshot so UI renders instantly with zero waiting
                    try {
                        callback(cached);
                    } catch (e) {
                        console.warn("Cached data delivery warning:", e);
                    }
                }
            }

            return onSnapshot(q, (snap) => {
                const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                if (additionalConditions.length === 0) {
                    setRepoCache(cacheKey, data);
                }
                callback(data);
            }, (err) => {
                console.warn(`Error listening to ${baseCollectionPath}:`, err);
                if (typeof onError === 'function') {
                    onError(err);
                }
            });
        },
        
        getById: async (id) => {
            const docRef = doc(db, baseCollectionPath, id);
            const snap = await getDoc(docRef);
            return snap.exists() ? { id: snap.id, ...snap.data() } : null;
        },
        
        add: async (data) => {
            // If data has an explicit id, use that document id to ensure consistency
            const docRef = data.id ? doc(collRef, String(data.id)) : doc(collRef);
            
            // Explicitly attach the id to the payload if not present, matching Android's structure
            if (data.id === null || data.id === undefined) {
                data.id = docRef.id;
            }

            await setDoc(docRef, data);
            return docRef.id;
        },
        
        update: async (id, data) => {
            const docRef = doc(db, baseCollectionPath, String(id));
            try {
                await updateDoc(docRef, {
                    ...data,
                    updatedTimestamp: serverTimestamp()
                });
            } catch (err) {
                // If the document does not exist yet (e.g. "No document to update"), use setDoc with merge: true
                if (err && (err.code === 'not-found' || (err.message && err.message.includes('No document to update')))) {
                    await setDoc(docRef, {
                        ...data,
                        id: String(id),
                        updatedTimestamp: serverTimestamp()
                    }, { merge: true });
                } else {
                    throw err;
                }
            }
        },
        
        delete: async (id) => {
            const docRef = doc(db, baseCollectionPath, id);
            await deleteDoc(docRef);
        }
    };
};
