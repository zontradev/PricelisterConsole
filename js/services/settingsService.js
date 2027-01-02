import { getFirestore, doc, getDoc, setDoc, collection, getDocs, query, where, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
import { firebaseApp } from '../../firebase/firebase-config.js';
import { setAppCurrencySymbol, setAppDateFormat, getDefaultDateFormatForCountry, isValidDateFormat, normalizeDateOrder } from '../utilities.js';
import { authService } from '../../firebase/auth.js';
import { supabaseRepository } from './supabaseRepository.js';

const db = getFirestore(firebaseApp);

export const getSettingsService = (workspaceId) => {
    const isExplicitDemo = (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelister_explicit_demo') === 'true') ||
                           (typeof localStorage !== 'undefined' && localStorage.getItem('pricelister_demo_mode') === 'true') ||
                           (typeof window !== 'undefined' && window.location.href.toLowerCase().includes('demo=true'));

    const currentUser = typeof authService !== 'undefined' && authService.getCurrentUser ? authService.getCurrentUser() : null;

    // Recognize demo testing if explicitly in demo, using demo workspace id, or logged in as dev-mock-uid
    const isMock = workspaceId === 'ws_dev_mock' || 
                   workspaceId === 'demo' || 
                   workspaceId === 'dev-mock-uid' || 
                   workspaceId === 'DEMO-SANDBOX-01' ||
                   currentUser?.uid === 'dev-mock-uid' ||
                   Boolean(currentUser?.isDemo) ||
                   isExplicitDemo;

    const parseDateSafe = (val) => {
        if (!val) return null;
        if (typeof val?.toDate === 'function') {
            try { return val.toDate(); } catch (e) {}
        }
        if (val?.seconds) return new Date(val.seconds * 1000);
        try {
            const d = new Date(val);
            return isNaN(d.getTime()) ? null : d;
        } catch (e) {
            return null;
        }
    };

    return {
        getWorkspaceSettings: async () => {
            if (isMock) {
                let mockSaved = {};
                try {
                    const raw = localStorage.getItem('pricelister_mock_settings');
                    if (raw) mockSaved = JSON.parse(raw) || {};
                } catch (e) {}

                const baseCurrency = mockSaved.currencySymbol || mockSaved.currency || '$';
                setAppCurrencySymbol(baseCurrency);

                const defaultDemoSettings = {
                    enableVending: true,
                    shopName: 'PriceLister Demo Enterprise',
                    tradeName: 'PriceLister Global Commerce',
                    country: 'United Kingdom',
                    countryCode: 'GB',
                    countryName: 'United Kingdom',
                    operatedCountry: 'United Kingdom',
                    region: 'England',
                    saleGeography: 'SINGLE_COUNTRY',
                    industry: 'Retail & Supermarket',
                    tagline: 'Leading Wholesale and Retail Supply Ecosystem',
                    description: 'Leading Wholesale and Retail Supply Ecosystem',
                    website: 'https://pricelister.app',
                    taxId: 'TAX-UK-GB9948201',
                    address: '100 Regent Street, London W1B 5SR, United Kingdom',
                    phone: '+44 20 7946 0912',
                    supportPhone: '+44 20 7946 0915',
                    endMessage: 'Thank you for choosing PriceLister Enterprise!',
                    customerName: true,
                    customerNumber: true,
                    name: 'PriceLister Demo Enterprise',
                    email: 'developer@local.test',
                    currencySymbol: '€',
                    currency: 'EUR',
                    currencyCode: 'EUR',
                    currencyName: 'Euro',
                    logoUrl: '',
                    bannerUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1920&q=80',
                    createdAt: Date.now() - 86400000 * 30,
                    createdTimestamp: new Date(Date.now() - 86400000 * 30).toISOString(),
                    createdDate: '1 month ago',
                    creatorEmail: 'developer@local.test',
                    creatorName: 'Demo Admin',
                    updatedAt: Date.now(),
                    updateTimestamp: new Date().toISOString(),
                    updatedDate: 'Just now',
                    updatorEmail: 'developer@local.test',
                    updatorName: 'Demo Admin',
                    updatorRole: 'CREATOR_ADMIN'
                };

                return {
                    ...defaultDemoSettings,
                    ...mockSaved
                };
            }

            try {
                let receiptSnap = null;
                let wsSnap = null;
                // Priority 1: Check in-memory active workspace to resolve the true Firestore doc ID
                let targetDocId = (typeof window !== 'undefined' && window.__activeWorkspace?.id) || workspaceId;
                let wsData = (typeof window !== 'undefined' && window.__activeWorkspace) ? { ...window.__activeWorkspace } : {};

                try {
                    const wsRef = doc(db, 'Workspaces', targetDocId);
                    wsSnap = await getDoc(wsRef);
                    if (wsSnap && wsSnap.exists()) {
                        wsData = { ...wsData, ...wsSnap.data() };
                        targetDocId = wsSnap.id;
                    }
                } catch (e) {}

                // If not found by direct doc id, search by workspaceId field
                if ((!wsSnap || !wsSnap.exists()) && workspaceId && workspaceId !== targetDocId) {
                    try {
                        const wsRef = doc(db, 'Workspaces', workspaceId);
                        const directSnap = await getDoc(wsRef);
                        if (directSnap && directSnap.exists()) {
                            wsSnap = directSnap;
                            wsData = { ...wsData, ...directSnap.data() };
                            targetDocId = directSnap.id;
                        } else {
                            const qWs = query(collection(db, 'Workspaces'), where('workspaceId', '==', workspaceId));
                            const qSnap = await getDocs(qWs);
                            if (!qSnap.empty) {
                                wsSnap = qSnap.docs[0];
                                wsData = { ...wsData, ...wsSnap.data() };
                                targetDocId = wsSnap.id;
                            }
                        }
                    } catch (e) {}
                }

                try {
                    receiptSnap = await getDoc(doc(db, 'ReceiptData', targetDocId));
                } catch (e) {}
                if (!receiptSnap || !receiptSnap.exists()) {
                    try {
                        receiptSnap = await getDoc(doc(db, 'ReceiptData', workspaceId));
                    } catch (e) {}
                }

                const receiptData = receiptSnap && receiptSnap.exists() ? receiptSnap.data() : {};

                // Check local offline fallback if Firestore had no data
                let localOffline = {};
                try {
                    const rawOff = localStorage.getItem(`pricelister_offline_settings_${workspaceId}`);
                    if (rawOff) localOffline = JSON.parse(rawOff) || {};
                } catch (e) {}

                const localCurrency = localStorage.getItem('pricelister_currency_symbol') || '$';
                const resolvedCurrency = receiptData["Currency"] || wsData.currency || wsData.currencySymbol || localCurrency;
                setAppCurrencySymbol(resolvedCurrency);

                const resolvedCountry = wsData.country || wsData.operatedCountry || receiptData["Country"] || 'United Kingdom';
                const resolvedCountryCode = wsData.countryCode || receiptData["CountryCode"] || 'GB';
                const candidateDateFormat =
                    wsData.dateFormat ||
                    wsData.date_format ||
                    receiptData["DateFormat"] ||
                    receiptData["dateFormat"] ||
                    localOffline.dateFormat ||
                    localOffline.DateFormat ||
                    localStorage.getItem('pricelister_date_format') ||
                    '';
                const resolvedDateFormat = isValidDateFormat(candidateDateFormat)
                    ? normalizeDateOrder(candidateDateFormat)
                    : getDefaultDateFormatForCountry(resolvedCountryCode || resolvedCountry);
                setAppDateFormat(resolvedDateFormat);

                const resolvedTypeVerifyEnabled =
                    wsData.typeVerifyEnabled !== undefined ? Boolean(wsData.typeVerifyEnabled)
                    : (receiptData["TypeVerifyEnabled"] !== undefined ? Boolean(receiptData["TypeVerifyEnabled"])
                    : (localOffline.typeVerifyEnabled !== undefined ? Boolean(localOffline.typeVerifyEnabled) : true));
                const resolvedTypeVerifyScope =
                    (wsData.typeVerifyScope === 'workers_and_coadmins' || receiptData["TypeVerifyScope"] === 'workers_and_coadmins' || localOffline.typeVerifyScope === 'workers_and_coadmins')
                        ? 'workers_and_coadmins'
                        : 'workers_only';
                const resolvedDifficultTypo =
                    wsData.difficultTypo !== undefined ? Boolean(wsData.difficultTypo)
                    : (receiptData["TypeVerifyDifficultTypo"] !== undefined ? Boolean(receiptData["TypeVerifyDifficultTypo"])
                    : (localOffline.difficultTypo !== undefined ? Boolean(localOffline.difficultTypo) : false));

                const cDate = parseDateSafe(wsData.createdAt);
                const uDate = parseDateSafe(wsData.updatedAt);

                return {
                    enableVending: receiptData["Vending"] !== undefined ? Boolean(receiptData["Vending"]) : (wsData.enableVending !== undefined ? Boolean(wsData.enableVending) : false),
                    dateFormat: resolvedDateFormat,
                    typeVerifyEnabled: resolvedTypeVerifyEnabled,
                    typeVerifyScope: resolvedTypeVerifyScope,
                    difficultTypo: resolvedDifficultTypo,
                    shopName: receiptData["Shop Name"] || wsData.tradeName || wsData.shopName || wsData.name || '',
                    tradeName: wsData.tradeName || receiptData["Shop Name"] || wsData.name || '',
                    country: wsData.country || wsData.operatedCountry || receiptData["Country"] || 'United Kingdom',
                    countryCode: wsData.countryCode || receiptData["CountryCode"] || 'GB',
                    countryName: wsData.countryName || wsData.country || receiptData["Country"] || 'United Kingdom',
                    operatedCountry: wsData.operatedCountry || wsData.country || receiptData["Country"] || 'United Kingdom',
                    region: wsData.region || receiptData["Region"] || 'England',
                    saleGeography: wsData.saleGeography === 'MULTI_COUNTRY' ? 'MULTI_COUNTRY' : 'SINGLE_COUNTRY',
                    industry: wsData.industry || wsData.category || 'General Trading',
                    tagline: wsData.tagline || wsData.description || '',
                    description: wsData.description || wsData.tagline || 'Main',
                    website: wsData.website || '',
                    taxId: wsData.taxId || wsData.vatNumber || receiptData["Tax Id"] || '',
                    address: receiptData["Address / Subtitle"] || wsData.address || '',
                    phone: receiptData["Phone Number"] || wsData.phone || '',
                    supportPhone: wsData.supportPhone || '',
                    endMessage: receiptData["End Massage"] || '',
                    customerName: receiptData["Customer Name"] !== undefined ? receiptData["Customer Name"] : true,
                    customerNumber: receiptData["Customer number"] !== undefined ? receiptData["Customer number"] : true,
                    name: wsData.name || '',
                    email: wsData.email || '',
                    currencySymbol: resolvedCurrency,
                    currency: resolvedCurrency,
                    currencyCode: (wsData.currencyCode || receiptData["CurrencyCode"] || 'EUR').toUpperCase(),
                    currencyName: wsData.currencyName || receiptData["CurrencyName"] || 'Euro',
                    logoUrl: wsData.logoUrl || wsData.logo || receiptData["Logo Url"] || '',
                    bannerUrl: wsData.bannerUrl || wsData.banner || receiptData["Banner Url"] || '',

                    // Creation & Audit Trail Data Model (Safe timestamps)
                    createdAt: wsData.createdAt || null,
                    createdTimestamp: wsData.createdTimestamp || receiptData["created_timestamp"] || (cDate ? cDate.toISOString() : ''),
                    createdDate: wsData.createdDate || receiptData["created_date"] || (cDate ? cDate.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''),
                    creatorEmail: wsData.creatorEmail || wsData.adminEmail || '',
                    creatorName: wsData.creatorName || wsData.adminName || '',
                    
                    updatedAt: wsData.updatedAt || null,
                    updateTimestamp: wsData.updateTimestamp || receiptData["updated_timestamp"] || (uDate ? uDate.toISOString() : ''),
                    updatedDate: wsData.updatedDate || (uDate ? uDate.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''),
                    updatorEmail: wsData.updatorEmail || receiptData["updated_by_email"] || '',
                    updatorName: wsData.updatorName || '',
                    updatorRole: wsData.updatorRole || ''
                };
            } catch (err) {
                console.error("Error fetching workspace settings:", err);
                return {
                    enableVending: false,
                    shopName: '',
                    tradeName: '',
                    industry: 'General Trading',
                    tagline: '',
                    website: '',
                    taxId: '',
                    address: '',
                    phone: '',
                    supportPhone: '',
                    endMessage: '',
                    customerName: true,
                    customerNumber: true,
                    name: '',
                    email: '',
                    currencySymbol: localStorage.getItem('pricelister_currency_symbol') || '$',
                    currency: localStorage.getItem('pricelister_currency_symbol') || '$',
                    logoUrl: '',
                    bannerUrl: ''
                };
            }
        },

        saveWorkspaceSettings: async (settings) => {
            const cleanCurrency = (settings.currencySymbol || settings.currency || '$').trim().substring(0, 3) || '$';
            setAppCurrencySymbol(cleanCurrency);

            if (isMock) {
                let existing = {};
                try {
                    const raw = localStorage.getItem('pricelister_mock_settings');
                    if (raw) existing = JSON.parse(raw) || {};
                } catch (e) {}

                const updatedMock = {
                    ...existing,
                    ...settings,
                    name: settings.name || settings.shopName || existing.name || 'PriceLister Demo Enterprise',
                    shopName: settings.shopName || settings.tradeName || settings.name || existing.shopName || 'PriceLister Demo Enterprise',
                    tradeName: settings.tradeName || settings.shopName || settings.name || existing.tradeName || 'PriceLister Global Commerce',
                    industry: settings.industry || existing.industry || 'Retail & Supermarket',
                    tagline: settings.tagline || settings.description || existing.tagline || '',
                    description: settings.description || settings.tagline || existing.description || 'Main',
                    website: settings.website || existing.website || '',
                    taxId: settings.taxId || existing.taxId || '',
                    address: settings.address || existing.address || '',
                    phone: settings.phone || existing.phone || '',
                    supportPhone: settings.supportPhone || existing.supportPhone || '',
                    country: settings.country || settings.countryName || existing.country || 'United Kingdom',
                    countryCode: settings.countryCode || existing.countryCode || 'GB',
                    countryName: settings.countryName || settings.country || existing.countryName || 'United Kingdom',
                    operatedCountry: settings.operatedCountry || settings.country || existing.operatedCountry || 'United Kingdom',
                    region: settings.region !== undefined ? settings.region : (existing.region || 'England'),
                    saleGeography: settings.saleGeography || existing.saleGeography || 'SINGLE_COUNTRY',
                    currencyCode: (settings.currencyCode || existing.currencyCode || 'EUR').toUpperCase(),
                    currencyName: settings.currencyName || existing.currencyName || 'Euro',
                    logoUrl: settings.logoUrl !== undefined ? settings.logoUrl : (existing.logoUrl || ''),
                    bannerUrl: settings.bannerUrl !== undefined ? settings.bannerUrl : (existing.bannerUrl || ''),
                    currency: cleanCurrency,
                    currencySymbol: cleanCurrency,
                    updatedAt: Date.now(),
                    updateTimestamp: new Date().toISOString(),
                    updatedDate: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
                    updatorEmail: 'developer@local.test',
                    updatorName: 'Demo Admin',
                    updatorRole: 'CREATOR_ADMIN'
                };

                try {
                    localStorage.setItem('pricelister_mock_settings', JSON.stringify(updatedMock));
                    localStorage.setItem('pricelister_currency_symbol', cleanCurrency);
                } catch (e) {}

                if (window.__activeWorkspace) {
                    Object.assign(window.__activeWorkspace, updatedMock);
                }
                return true;
            }

            const currentUser = authService.getCurrentUser();
            const now = new Date();
            const nowEpoch = now.getTime();
            const nowIso = now.toISOString();
            const nowFormatted = now.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
            const updatorEmail = currentUser?.email || settings.email || '';
            const updatorUid = currentUser?.uid || '';
            const updatorName = currentUser?.displayName || (updatorEmail ? updatorEmail.split('@')[0] : 'Admin');

            // Resolve document ID: Priority 1 is window.__activeWorkspace.id
            let targetWsDocId = (typeof window !== 'undefined' && window.__activeWorkspace?.id) || workspaceId;
            try {
                const directCheck = await getDoc(doc(db, 'Workspaces', targetWsDocId));
                if (directCheck.exists()) {
                    targetWsDocId = directCheck.id;
                } else if (workspaceId && workspaceId !== targetWsDocId) {
                    const fallbackCheck = await getDoc(doc(db, 'Workspaces', workspaceId));
                    if (fallbackCheck.exists()) {
                        targetWsDocId = fallbackCheck.id;
                    } else {
                        const qWs = query(collection(db, 'Workspaces'), where('workspaceId', '==', workspaceId));
                        const qSnap = await getDocs(qWs);
                        if (!qSnap.empty) {
                            targetWsDocId = qSnap.docs[0].id;
                        }
                    }
                }
            } catch (e) {}

            const receiptRef = doc(db, 'ReceiptData', targetWsDocId);
            const wsRef = doc(db, 'Workspaces', targetWsDocId);

            const resolvedSaveDateFormat = isValidDateFormat(settings.dateFormat)
                ? normalizeDateOrder(settings.dateFormat)
                : getDefaultDateFormatForCountry(settings.countryCode || settings.country || '');

            const resolvedTypeVerifyEnabled = settings.typeVerifyEnabled !== undefined ? Boolean(settings.typeVerifyEnabled) : true;
            const resolvedTypeVerifyScope = settings.typeVerifyScope === 'workers_and_coadmins' ? 'workers_and_coadmins' : 'workers_only';
            const resolvedDifficultTypo = Boolean(settings.difficultTypo);

            const receiptPayload = {
                "Vending": Boolean(settings.enableVending),
                "DateFormat": resolvedSaveDateFormat,
                "TypeVerifyEnabled": resolvedTypeVerifyEnabled,
                "TypeVerifyScope": resolvedTypeVerifyScope,
                "TypeVerifyDifficultTypo": resolvedDifficultTypo,
                "Shop Name": settings.shopName || settings.tradeName || settings.name || '',
                "Address / Subtitle": settings.address || '',
                "Phone Number": settings.phone || '',
                "End Massage": settings.endMessage || '',
                "Customer Name": settings.customerName !== undefined ? settings.customerName : true,
                "Customer number": settings.customerNumber !== undefined ? settings.customerNumber : true,
                "Country": settings.country || settings.countryName || '',
                "CountryCode": settings.countryCode || '',
                "Region": settings.region || '',
                "Currency": cleanCurrency,
                "CurrencyCode": (settings.currencyCode || 'USD').toUpperCase(),
                "CurrencyName": settings.currencyName || '',
                "updated_by_email": updatorEmail,
                "updated_timestamp": nowIso,
                "last_updated": now
            };

            if (settings.taxId !== undefined) {
                receiptPayload["Tax Id"] = settings.taxId;
            }
            if (settings.logoUrl !== undefined) {
                receiptPayload["Logo Url"] = settings.logoUrl;
            }
            if (settings.bannerUrl !== undefined) {
                receiptPayload["Banner Url"] = settings.bannerUrl;
            }

            const wsPayload = {
                name: settings.name || settings.shopName || '',
                tradeName: settings.tradeName || settings.shopName || settings.name || '',
                industry: settings.industry || 'General Trading',
                tagline: settings.tagline || settings.description || '',
                description: settings.description || settings.tagline || 'Main',
                website: settings.website || '',
                taxId: settings.taxId || '',
                email: settings.email || '',
                phone: settings.phone || '',
                supportPhone: settings.supportPhone || '',
                address: settings.address || '',
                country: settings.country || settings.countryName || '',
                countryCode: settings.countryCode || '',
                countryName: settings.countryName || settings.country || '',
                operatedCountry: settings.operatedCountry || settings.country || '',
                region: settings.region || '',
                saleGeography: settings.saleGeography === 'MULTI_COUNTRY' ? 'MULTI_COUNTRY' : 'SINGLE_COUNTRY',
                currency: cleanCurrency,
                currencySymbol: cleanCurrency,
                currencyCode: (settings.currencyCode || 'USD').toUpperCase(),
                currencyName: settings.currencyName || '',
                enableVending: Boolean(settings.enableVending),
                dateFormat: resolvedSaveDateFormat,
                typeVerifyEnabled: resolvedTypeVerifyEnabled,
                typeVerifyScope: resolvedTypeVerifyScope,
                difficultTypo: resolvedDifficultTypo,

                // Audit Trail
                updatedAt: nowEpoch,
                updateTimestamp: nowIso,
                updatedDate: nowFormatted,
                updatorEmail: updatorEmail,
                updatorUid: updatorUid,
                updatorName: updatorName,
                updatorRole: settings.userRole || 'ADMIN'
            };

            if (settings.logoUrl !== undefined) {
                wsPayload.logoUrl = settings.logoUrl;
                wsPayload.logo = settings.logoUrl;
            }
            if (settings.bannerUrl !== undefined) {
                wsPayload.bannerUrl = settings.bannerUrl;
                wsPayload.banner = settings.bannerUrl;
            }

            // Save local cache mirror immediately
            try {
                localStorage.setItem(`pricelister_offline_settings_${workspaceId}`, JSON.stringify({ ...receiptPayload, ...wsPayload }));
                localStorage.setItem('pricelister_currency_symbol', cleanCurrency);
                setAppDateFormat(resolvedSaveDateFormat);
            } catch (e) {}

            if (window.__activeWorkspace) {
                Object.assign(window.__activeWorkspace, wsPayload);
            }

            // Clean undefined values to prevent Firestore serialization crashes
            const cleanFirestorePayload = (obj) => {
                const res = {};
                for (const [k, v] of Object.entries(obj)) {
                    if (v !== undefined) {
                        res[k] = v;
                    }
                }
                return res;
            };

            receiptPayload["last_updated"] = serverTimestamp();

            const cleanReceiptPayload = cleanFirestorePayload(receiptPayload);
            const cleanWsPayload = cleanFirestorePayload(wsPayload);

            const targetAdminUid = window.__activeWorkspace?.adminUid || targetWsDocId;
            const sbPayload = {
                name: settings.name || settings.shopName || '',
                trade_name: settings.tradeName || settings.shopName || settings.name || '',
                industry: settings.industry || 'General Trading',
                tagline: settings.tagline || settings.description || '',
                description: settings.description || settings.tagline || 'Main',
                website: settings.website || '',
                tax_id: settings.taxId || '',
                email: settings.email || '',
                phone: settings.phone || '',
                support_phone: settings.supportPhone || '',
                address: settings.address || '',
                country: settings.country || settings.countryName || '',
                operated_country: settings.operatedCountry || settings.country || '',
                region: settings.region || '',
                currency_code: (settings.currencyCode || 'USD').toUpperCase(),
                currency_symbol: cleanCurrency,
                date_format: resolvedSaveDateFormat
            };
            if (settings.logoUrl !== undefined) {
                sbPayload.logo_url = settings.logoUrl;
            }
            if (settings.bannerUrl !== undefined) {
                sbPayload.banner_url = settings.bannerUrl;
            }

            let supabaseSynced = false;
            let supabaseErr = null;
            if (targetAdminUid && !isMock) {
                try {
                    await supabaseRepository.updateWorkspaceFields(targetAdminUid, sbPayload);
                    supabaseSynced = true;
                } catch (sbError) {
                    const errMsg = String(sbError?.message || '');
                    // If the date_format column hasn't been added to Postgres yet, retry cleanly without dropping other settings
                    if (/date_format/i.test(errMsg) && 'date_format' in sbPayload) {
                        const fallbackSbPayload = { ...sbPayload };
                        delete fallbackSbPayload.date_format;
                        try {
                            await supabaseRepository.updateWorkspaceFields(targetAdminUid, fallbackSbPayload);
                            supabaseSynced = true;
                            console.warn("Supabase saved without date_format column (add workspaces.date_format TEXT to enable DB column sync).");
                        } catch (retryErr) {
                            supabaseErr = retryErr;
                            console.warn("Supabase workspace settings update notice:", retryErr?.message);
                        }
                    } else {
                        supabaseErr = sbError;
                        console.warn("Supabase workspace settings update notice:", sbError?.message);
                    }
                }
            }

            if (supabaseSynced) {
                // Best-effort legacy mirror write (never fails the save if blocked by old rules)
                try {
                    await setDoc(wsRef, cleanWsPayload, { merge: true });
                } catch (_) {}
                try {
                    await setDoc(receiptRef, cleanReceiptPayload, { merge: true });
                } catch (_) {}
                localStorage.setItem('pricelister_active_ws', targetAdminUid);
                return { success: true, syncedWithServer: true };
            }

            try {
                // Legacy fallback write
                await setDoc(wsRef, cleanWsPayload, { merge: true });

                // Supplementary ReceiptData write (gracefully swallowed if blocked by security rules)
                try {
                    await setDoc(receiptRef, cleanReceiptPayload, { merge: true });
                } catch (recErr) {
                    console.warn("ReceiptData write notice:", recErr.message);
                }

                localStorage.setItem('pricelister_active_ws', workspaceId);
                return { success: true, syncedWithServer: true };
            } catch (cloudErr) {
                console.error("Settings cloud write error:", cloudErr);
                const msg = supabaseErr?.message || cloudErr.message || 'Permission denied';
                throw new Error("Could not save settings to server: " + msg);
            }
        },

        isVendingEnabled: async () => {
            if (isMock) return true;
            try {
                const receiptRef = doc(db, 'ReceiptData', workspaceId);
                const snap = await getDoc(receiptRef);
                if (snap && snap.exists() && snap.data()["Vending"] !== undefined) {
                    return Boolean(snap.data()["Vending"]);
                }
                const wsRef = doc(db, 'Workspaces', workspaceId);
                const wsSnap = await getDoc(wsRef);
                if (wsSnap && wsSnap.exists() && wsSnap.data().enableVending !== undefined) {
                    return Boolean(wsSnap.data().enableVending);
                }
            } catch (e) {
                console.warn("Failed to check vending status:", e);
            }
            return false;
        },

        getCustomerPanelSettings: async (overrideUid = null) => {
            if (isMock) {
                return {
                    isPublished: true,
                    enabled: true,
                    storeName: 'PriceLister Demo Enterprise',
                    announcement: 'Welcome to our online demo catalog! Browse items and calculate total or place orders.',
                    termsAndConditions: '• Prices are subject to change without prior notice.\n• Stock availability is updated in real time.\n• For questions or orders, please contact us.',
                    categorySelectionMode: 'ALL',
                    allowedCategories: [],
                    showMrp: true,
                    showStockBadge: true,
                    whatsappNumber: '+1 (555) 019-2834',
                    phone: '+1 (555) 019-2834',
                    email: 'developer@local.test',
                    address: '100 Silicon Way, Suite 400, San Jose, CA',
                    closedMessage: 'Temporary Closed\nShop is temporarily suspended, may start early.',
                    currencySymbol: '$',
                    publishedAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                    uid: 'dev-mock-uid'
                };
            }

            try {
                const uid = overrideUid || authService?.getCurrentUser()?.uid || workspaceId;
                
                // Read from subfield: Workspaces/{workspaceId}/CustomerPanel/{uid}
                const subfieldRef = doc(db, 'Workspaces', workspaceId, 'CustomerPanel', uid);
                const subfieldGlobalRef = doc(db, 'Workspaces', workspaceId, 'CustomerPanel', 'settings');
                const receiptRef = doc(db, 'ReceiptData', workspaceId);
                const wsRef = doc(db, 'Workspaces', workspaceId);
                const panelRef = doc(db, 'CustomerPanelSettings', workspaceId);

                const [subfieldSnap, subfieldGlobalSnap, receiptSnap, wsSnap, panelSnap] = await Promise.all([
                    getDoc(subfieldRef).catch(() => null),
                    getDoc(subfieldGlobalRef).catch(() => null),
                    getDoc(receiptRef).catch(() => null),
                    getDoc(wsRef).catch(() => null),
                    getDoc(panelRef).catch(() => null)
                ]);

                // Also attempt reading any document in CustomerPanel subcollection if specific UID wasn't found
                let subfieldData = (subfieldSnap && subfieldSnap.exists()) 
                    ? subfieldSnap.data() 
                    : ((subfieldGlobalSnap && subfieldGlobalSnap.exists()) ? subfieldGlobalSnap.data() : null);

                if (!subfieldData) {
                    try {
                        const subColRef = collection(db, 'Workspaces', workspaceId, 'CustomerPanel');
                        const subColSnap = await getDocs(subColRef).catch(() => null);
                        if (subColSnap && !subColSnap.empty) {
                            subfieldData = subColSnap.docs[0].data();
                        }
                    } catch (e) {}
                }

                const receiptData = receiptSnap && receiptSnap.exists() ? receiptSnap.data() : {};
                const panelData = panelSnap && panelSnap.exists() ? panelSnap.data() : {};
                const wsData = wsSnap && wsSnap.exists() ? wsSnap.data() : {};
                const embeddedData = wsData.customerPanel || receiptData.customerPanel || {};

                // Local cache fallback
                let localCached = {};
                try {
                    const raw = localStorage.getItem(`pricelister_customer_panel_${workspaceId}`);
                    if (raw) localCached = JSON.parse(raw) || {};
                } catch (e) {}

                // Merge data giving priority to subfield > embedded ws/receiptData > standalone collection > local cache
                const merged = { ...localCached, ...embeddedData, ...panelData, ...(subfieldData || {}) };

                const defaultStoreName = merged.storeName || wsData.name || receiptData["Shop Name"] || 'PriceLister Store';
                const defaultCurrency = wsData.currency || wsData.currencySymbol || receiptData["Currency"] || localStorage.getItem('pricelister_currency_symbol') || '$';

                // isPublished / enabled flag
                const isPublished = merged.isPublished !== undefined 
                    ? Boolean(merged.isPublished) 
                    : (merged.enabled !== undefined ? Boolean(merged.enabled) : (receiptData.customerPanelPublished !== undefined ? Boolean(receiptData.customerPanelPublished) : false));

                return {
                    isPublished: isPublished,
                    enabled: isPublished,
                    brandingMode: merged.brandingMode || 'PRICELISTER', // 'PRICELISTER', 'CUSTOM', 'WORKSPACE'
                    storeName: defaultStoreName,
                    storeLogo: merged.storeLogo || '',
                    workspaceLogo: merged.workspaceLogo || wsData.logoUrl || wsData.imageUri || receiptData["Logo Url"] || '',
                    customSlug: merged.customSlug || '',
                    deployCountry: merged.deployCountry || 'Global',
                    announcement: merged.announcement || 'Welcome to our online catalog! Browse items and add to cart to calculate total or order directly.',
                    termsAndConditions: merged.termsAndConditions || '• Prices are subject to change without prior notice.\n• Stock availability is updated in real time.\n• For questions or orders, please contact us.',
                    categorySelectionMode: merged.categorySelectionMode || 'ALL', // 'ALL' or 'SPECIFIC'
                    allowedCategories: Array.isArray(merged.allowedCategories) ? merged.allowedCategories : [],
                    showMrp: merged.showMrp !== undefined ? Boolean(merged.showMrp) : true,
                    showStockBadge: merged.showStockBadge !== undefined ? Boolean(merged.showStockBadge) : true,
                    whatsappNumber: merged.whatsappNumber || wsData.phone || receiptData["Phone Number"] || '',
                    phone: merged.phone || wsData.phone || receiptData["Phone Number"] || '',
                    email: merged.email || wsData.email || '',
                    address: merged.address || wsData.address || receiptData["Address / Subtitle"] || '',
                    closedMessage: merged.closedMessage || 'Temporary Closed\nShop is temporarily suspended, may start early.',
                    currencySymbol: merged.currencySymbol || defaultCurrency,
                    publishedAt: merged.publishedAt || null,
                    updatedAt: merged.updatedAt || null,
                    uid: uid
                };
            } catch (err) {
                console.error("Error loading customer panel settings:", err);
                return {
                    isPublished: false,
                    enabled: false,
                    brandingMode: 'PRICELISTER',
                    storeName: 'PriceLister Store',
                    storeLogo: '',
                    workspaceLogo: '',
                    customSlug: '',
                    deployCountry: 'Global',
                    announcement: 'Welcome to our online catalog!',
                    termsAndConditions: '• Prices are subject to change without prior notice.',
                    categorySelectionMode: 'ALL',
                    allowedCategories: [],
                    showMrp: true,
                    showStockBadge: true,
                    whatsappNumber: '',
                    phone: '',
                    email: '',
                    address: '',
                    closedMessage: 'Temporary Closed\nShop is temporarily suspended, may start early.',
                    currencySymbol: '$',
                    publishedAt: null,
                    updatedAt: null
                };
            }
        },

        saveCustomerPanelSettings: async (panelSettings, overrideUid = null) => {
            const uid = overrideUid || authService?.getCurrentUser()?.uid || workspaceId;
            const isPublished = panelSettings.isPublished !== undefined ? Boolean(panelSettings.isPublished) : Boolean(panelSettings.enabled);

            const payload = {
                isPublished: isPublished,
                enabled: isPublished,
                brandingMode: panelSettings.brandingMode || 'PRICELISTER',
                storeName: (panelSettings.storeName || '').trim(),
                storeLogo: (panelSettings.storeLogo || '').trim(),
                workspaceLogo: (panelSettings.workspaceLogo || '').trim(),
                customSlug: (panelSettings.customSlug || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, ''),
                deployCountry: (panelSettings.deployCountry || 'Global').trim(),
                announcement: (panelSettings.announcement || '').trim(),
                termsAndConditions: (panelSettings.termsAndConditions || '').trim(),
                categorySelectionMode: panelSettings.categorySelectionMode === 'SPECIFIC' ? 'SPECIFIC' : 'ALL',
                allowedCategories: Array.isArray(panelSettings.allowedCategories) ? panelSettings.allowedCategories : [],
                showMrp: Boolean(panelSettings.showMrp),
                showStockBadge: Boolean(panelSettings.showStockBadge),
                whatsappNumber: (panelSettings.whatsappNumber || '').trim(),
                phone: (panelSettings.phone || '').trim(),
                email: (panelSettings.email || '').trim(),
                address: (panelSettings.address || '').trim(),
                closedMessage: (panelSettings.closedMessage || 'Temporary Closed\nShop is temporarily suspended, may start early.').trim(),
                currencySymbol: (panelSettings.currencySymbol || '$').trim(),
                updatedAt: new Date().toISOString(),
                publishedAt: isPublished ? (panelSettings.publishedAt || new Date().toISOString()) : null,
                publishedBy: uid
            };

            // 1. Immediately persist locally so state is never lost in this browser/session
            try {
                localStorage.setItem(`pricelister_customer_panel_${workspaceId}`, JSON.stringify(payload));
                localStorage.setItem(`pricelister_customer_panel_published_${workspaceId}`, isPublished ? 'true' : 'false');
            } catch (e) {
                console.warn("Could not save customer panel to localStorage cache:", e);
            }

            if (isMock) {
                return true;
            }


            // Target 1: Workspaces/{workspaceId}/CustomerPanel/{uid} (Primary user subfield)
            const subfieldRef = doc(db, 'Workspaces', workspaceId, 'CustomerPanel', uid);
            // Target 2: Workspaces/{workspaceId}/CustomerPanel/settings (Universal workspace subfield)
            const subfieldGlobalRef = doc(db, 'Workspaces', workspaceId, 'CustomerPanel', 'settings');
            // Target 3: ReceiptData/{workspaceId} (Standard workspace data doc, accessible to all admins/co-admins)
            const receiptRef = doc(db, 'ReceiptData', workspaceId);
            // Target 4: Workspaces/{workspaceId} (Embedded workspace field)
            const wsRef = doc(db, 'Workspaces', workspaceId);
            // Target 5: CustomerPanelSettings/{workspaceId} (Public root collection mirror)
            const panelRef = doc(db, 'CustomerPanelSettings', workspaceId);

            const writeTasks = [
                setDoc(subfieldRef, payload, { merge: true }).catch(err => {
                    console.warn("CustomerPanel subfield write notice:", err.message);
                    return { error: err, target: 'subfieldRef' };
                }),
                setDoc(subfieldGlobalRef, payload, { merge: true }).catch(err => {
                    console.warn("CustomerPanel global subfield write notice:", err.message);
                    return { error: err, target: 'subfieldGlobalRef' };
                }),
                setDoc(receiptRef, { customerPanel: payload, customerPanelPublished: isPublished }, { merge: true }).catch(err => {
                    console.warn("ReceiptData write notice:", err.message);
                    return { error: err, target: 'receiptRef' };
                }),
                setDoc(wsRef, { customerPanel: payload }, { merge: true }).catch(err => {
                    console.warn("Workspaces write notice:", err.message);
                    return { error: err, target: 'wsRef' };
                }),
                setDoc(panelRef, payload, { merge: true }).catch(err => {
                    console.warn("CustomerPanelSettings write notice:", err.message);
                    return { error: err, target: 'panelRef' };
                })
            ];

            const results = await Promise.all(writeTasks);
            const successfulWrites = results.filter(r => !r || !r.error);

            if (successfulWrites.length === 0) {
                console.warn("Firestore cloud write restricted by security rules; stored in offline local storage mirror.");
            }

            return true;
        }
    };
};

