// @ts-check
/**
 * Secured Android SQLite Backup Importer (DownloadUtils.kt Parity)
 * Protections:
 * - Malware & binary header signature rejection (blocks EXE/ELF/Mach-O/HTML/SVG/PHP/JS)
 * - Exact 16-byte SQLite 3 magic + page size sanity check
 * - Strict 50 MB size cap & read-only table allowlist (never runs SQL from file)
 * - Image blob MIME magic verification (PNG/JPEG/WEBP only)
 * - Duplicate & double-data protection (in-file dedup + skip or remake_id vs workspace)
 * - Supports: Product Only, Custom Tables, All Data Backup
 */

import { generateUniqueId } from './idGenerator.js';

/** @typedef {import('../../types/backup').BackupImportMode} BackupImportMode */
/** @typedef {import('../../types/backup').BackupSelection} BackupSelection */
/** @typedef {import('../../types/backup').BackupTableKey} BackupTableKey */
/** @typedef {import('../../types/backup').DuplicateStrategy} DuplicateStrategy */
/** @typedef {import('../../types/backup').BackupSecurityReport} BackupSecurityReport */
/** @typedef {import('../../types/backup').NormalizedBackupBundle} NormalizedBackupBundle */

const MAX_BACKUP_BYTES = 50 * 1024 * 1024; // 50 MB hard cap
const MIN_BACKUP_BYTES = 100; // SQLite header is 100 bytes
const SQLITE_MAGIC = 'SQLite format 3\0';
const SQLJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3';

/** @type {readonly BackupTableKey[]} */
const ALLOWED_TABLES = Object.freeze([
    'Categories',
    'Products',
    'BusinessProfiles',
    'ClientProfiles',
    'Invoices'
]);

/**
 * Strip invisible/zero-width/control characters from imported strings.
 * @param {unknown} val
 * @param {string} fallback
 * @param {number} maxLen
 * @returns {string}
 */
export function sanitizeBackupText(val, fallback = '', maxLen = 500) {
    if (val === null || val === undefined) return fallback;
    const cleaned = String(val)
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, '')
        .trim();
    if (!cleaned) return fallback;
    return cleaned.length > maxLen ? cleaned.slice(0, maxLen) : cleaned;
}

/**
 * @param {unknown} val
 * @param {number} fallback
 * @returns {number}
 */
function safeNumber(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
}

/**
 * Detect disallowed executable/script signatures before loading into SQLite engine.
 * @param {Uint8Array} bytes
 * @returns {string | null}
 */
function detectDangerousSignature(bytes) {
    if (bytes.length < 4) return 'File is too small to be a valid backup.';
    // PE/EXE/DLL (MZ)
    if (bytes[0] === 0x4d && bytes[1] === 0x5a) return 'Blocked executable file signature (PE/EXE).';
    // ELF
    if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) return 'Blocked executable file signature (ELF).';
    // Mach-O
    if (bytes[0] === 0xcf && bytes[1] === 0xfa && bytes[2] === 0xed && bytes[3] === 0xfe) return 'Blocked executable file signature (Mach-O).';
    // ZIP/JAR/APK
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) return 'Blocked archive/executable container (ZIP/APK).';

    // Text-based script / markup check in first 128 bytes
    const headText = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 128)).trim().toLowerCase();
    if (
        headText.startsWith('<!doctype') ||
        headText.startsWith('<html') ||
        headText.startsWith('<script') ||
        headText.startsWith('<svg') ||
        headText.startsWith('<?php') ||
        headText.startsWith('#!/')
    ) {
        return 'Blocked script or markup content disguised as a backup file.';
    }
    return null;
}

/**
 * Verify exact 16-byte SQLite 3 magic header & page size constraints.
 * @param {Uint8Array} bytes
 * @returns {{ valid: boolean, reason: string, pageSize: number }}
 */
export function verifySqliteBinaryHeader(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length < MIN_BACKUP_BYTES) {
        return { valid: false, reason: 'File is corrupted or incomplete (smaller than 100 bytes).', pageSize: 0 };
    }
    if (bytes.length > MAX_BACKUP_BYTES) {
        return { valid: false, reason: 'File exceeds the 50 MB maximum safety limit.', pageSize: 0 };
    }
    const danger = detectDangerousSignature(bytes);
    if (danger) {
        return { valid: false, reason: danger, pageSize: 0 };
    }
    const magic = new TextDecoder('ascii').decode(bytes.subarray(0, 16));
    if (magic !== SQLITE_MAGIC) {
        return { valid: false, reason: 'Invalid file format. Expected an authentic PriceLister SQLite backup file.', pageSize: 0 };
    }
    const rawPageSize = (bytes[16] << 8) | bytes[17];
    const pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
    const isPowerOfTwo = pageSize >= 512 && pageSize <= 65536 && (pageSize & (pageSize - 1)) === 0;
    if (!isPowerOfTwo) {
        return { valid: false, reason: 'Corrupted SQLite header (invalid page size).', pageSize: 0 };
    }
    return { valid: true, reason: 'Verified SQLite 3 backup structure.', pageSize };
}

/**
 * Validate image blob magic bytes (PNG, JPEG, WEBP only; blocks SVG/HTML/JS payloads).
 * @param {Uint8Array | null | undefined} blob
 * @returns {string | null}
 */
function safeBlobToDataUrl(blob) {
    if (!blob || !(blob instanceof Uint8Array) || blob.length < 12) return null;
    if (blob.length > 2 * 1024 * 1024) return null; // 2 MB cap per embedded image

    let mime = '';
    if (blob[0] === 0x89 && blob[1] === 0x50 && blob[2] === 0x4e && blob[3] === 0x47) {
        mime = 'image/png';
    } else if (blob[0] === 0xff && blob[1] === 0xd8 && blob[2] === 0xff) {
        mime = 'image/jpeg';
    } else if (
        blob[0] === 0x52 && blob[1] === 0x49 && blob[2] === 0x46 && blob[3] === 0x46 &&
        blob[8] === 0x57 && blob[9] === 0x45 && blob[10] === 0x42 && blob[11] === 0x50
    ) {
        mime = 'image/webp';
    } else {
        return null; // Reject unknown or dangerous blobs
    }

    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < blob.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, Array.from(blob.subarray(i, i + chunkSize)));
    }
    return `data:${mime};base64,${btoa(binary)}`;
}

/**
 * Lazy-load sql.js WebAssembly engine only when user inspects/imports a backup.
 * @returns {Promise<any>}
 */
async function loadSqlJs() {
    const win = /** @type {any} */ (window);
    if (win.__plSqlJsInstance) return win.__plSqlJsInstance;

    if (typeof win.initSqlJs !== 'function') {
        await new Promise((resolve, reject) => {
            const existing = document.getElementById('pl-sqljs-loader');
            if (existing) {
                existing.addEventListener('load', () => resolve(true));
                existing.addEventListener('error', () => reject(new Error('Could not load SQLite reader library.')));
                return;
            }
            const script = document.createElement('script');
            script.id = 'pl-sqljs-loader';
            script.src = `${SQLJS_CDN}/sql-wasm.js`;
            script.async = true;
            script.onload = () => resolve(true);
            script.onerror = () => reject(new Error('Could not load SQLite reader library. Please check your connection.'));
            document.head.appendChild(script);
        });
    }

    const SQL = await win.initSqlJs({
        locateFile: (/** @type {string} */ file) => `${SQLJS_CDN}/${file}`
    });
    win.__plSqlJsInstance = SQL;
    return SQL;
}

/**
 * Read a fixed table safely into row objects without ever executing file-supplied SQL.
 * @param {any} db
 * @param {string} tableName
 * @returns {Array<Record<string, any>>}
 */
function readTableRowsSafe(db, tableName) {
    try {
        const res = db.exec(`SELECT * FROM "${tableName.replace(/"/g, '')}"`);
        if (!Array.isArray(res) || res.length === 0) return [];
        const { columns, values } = res[0];
        return values.map((/** @type {any[]} */ row) => {
            /** @type {Record<string, any>} */
            const obj = {};
            columns.forEach((/** @type {string} */ col, /** @type {number} */ idx) => {
                obj[col] = row[idx];
            });
            return obj;
        });
    } catch (_) {
        return [];
    }
}

/**
 * Inspect an uploaded SQLite backup file and produce a security & structure report.
 * @param {File} file
 * @returns {Promise<{ report: BackupSecurityReport, bytes: Uint8Array | null }>}
 */
export async function inspectSqliteBackupFile(file) {
    /** @type {Record<BackupTableKey, number>} */
    const emptyCounts = {
        Categories: 0,
        Products: 0,
        BusinessProfiles: 0,
        ClientProfiles: 0,
        Invoices: 0
    };

    if (!file) {
        return {
            bytes: null,
            report: { valid: false, reason: 'No file selected.', fileSizeBytes: 0, sqlitePageSize: 0, tablesFound: [], counts: emptyCounts, threatsBlocked: [] }
        };
    }

    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const headerCheck = verifySqliteBinaryHeader(bytes);
    if (!headerCheck.valid) {
        return {
            bytes: null,
            report: {
                valid: false,
                reason: headerCheck.reason,
                fileSizeBytes: bytes.length,
                sqlitePageSize: 0,
                tablesFound: [],
                counts: emptyCounts,
                threatsBlocked: [headerCheck.reason]
            }
        };
    }

    const SQL = await loadSqlJs();
    let db = null;
    try {
        db = new SQL.Database(bytes);
        const masterRes = db.exec("SELECT type, name FROM sqlite_master WHERE type IN ('table','trigger','view')");
        const threats = [];
        /** @type {Set<string>} */
        const presentTables = new Set();

        if (Array.isArray(masterRes) && masterRes[0]?.values) {
            for (const [objType, objName] of masterRes[0].values) {
                if (objType === 'trigger' || objType === 'view') {
                    threats.push(`Ignored unexpected SQL ${objType}: ${sanitizeBackupText(objName, 'unknown', 40)}`);
                    continue;
                }
                if (typeof objName === 'string') presentTables.add(objName);
            }
        }

        const tablesFound = ALLOWED_TABLES.filter((t) => presentTables.has(t));
        if (tablesFound.length === 0) {
            return {
                bytes: null,
                report: {
                    valid: false,
                    reason: 'This SQLite file does not contain any recognized PriceLister backup tables.',
                    fileSizeBytes: bytes.length,
                    sqlitePageSize: headerCheck.pageSize,
                    tablesFound: [],
                    counts: emptyCounts,
                    threatsBlocked: threats
                }
            };
        }

        const counts = { ...emptyCounts };
        for (const t of tablesFound) {
            const cRes = db.exec(`SELECT COUNT(*) FROM "${t}"`);
            counts[t] = Number(cRes?.[0]?.values?.[0]?.[0] || 0);
        }

        return {
            bytes,
            report: {
                valid: true,
                reason: 'Verified authentic PriceLister SQLite backup.',
                fileSizeBytes: bytes.length,
                sqlitePageSize: headerCheck.pageSize,
                tablesFound,
                counts,
                threatsBlocked: threats
            }
        };
    } catch (_) {
        return {
            bytes: null,
            report: {
                valid: false,
                reason: 'The backup file is corrupted or unreadable.',
                fileSizeBytes: bytes.length,
                sqlitePageSize: headerCheck.pageSize,
                tablesFound: [],
                counts: emptyCounts,
                threatsBlocked: ['Corrupted SQLite schema']
            }
        };
    } finally {
        try { db?.close(); } catch (_) {}
    }
}

/**
 * Extract, sanitize, and deduplicate backup records strictly matching DownloadUtils.kt schema.
 * @param {Uint8Array} bytes
 * @param {BackupSelection} selection
 * @param {DuplicateStrategy} duplicateStrategy
 * @param {{
 *   categories?: Array<any>,
 *   products?: Array<any>,
 *   businesses?: Array<any>,
 *   clients?: Array<any>,
 *   invoices?: Array<any>
 * }} existingData
 * @returns {Promise<NormalizedBackupBundle>}
 */
export async function extractBackupBundle(bytes, selection, duplicateStrategy = 'skip', existingData = {}) {
    const SQL = await loadSqlJs();
    const db = new SQL.Database(bytes);
    let duplicatesSkipped = 0;
    let idsRemade = 0;
    let blockedBlobs = 0;

    try {
        /** @type {Set<string>} */
        const usedCatIds = new Set((existingData.categories || []).map((c) => String(c.uniqueId || c.id || '').trim()).filter(Boolean));
        const usedCatNames = new Set((existingData.categories || []).map((c) => String(c.name || '').trim().toLowerCase()).filter(Boolean));
        /** @type {Set<string>} */
        const usedPrdIds = new Set((existingData.products || []).map((p) => String(p.uniqueId || p.id || '').trim()).filter(Boolean));
        const usedPrdKeys = new Set((existingData.products || []).map((p) => `${String(p.name || '').trim().toLowerCase()}|${String(p.upcCode || '').trim().toLowerCase()}`));
        /** @type {Set<string>} */
        const usedBusIds = new Set((existingData.businesses || []).map((b) => String(b.uniqueId || b.id || '').trim()).filter(Boolean));
        /** @type {Set<string>} */
        const usedCliIds = new Set((existingData.clients || []).map((c) => String(c.uniqueId || c.id || '').trim()).filter(Boolean));
        /** @type {Set<string>} */
        const usedInvIds = new Set((existingData.invoices || []).map((i) => String(i.uniqueId || i.id || '').trim()).filter(Boolean));

        /** @type {Array<Record<string, any>>} */
        const categories = [];
        /** @type {Array<Record<string, any>>} */
        const products = [];
        /** @type {Array<Record<string, any>>} */
        const businesses = [];
        /** @type {Array<Record<string, any>>} */
        const clients = [];
        /** @type {Array<Record<string, any>>} */
        const invoices = [];

        if (selection.Categories) {
            const rows = readTableRowsSafe(db, 'Categories');
            for (const r of rows) {
                const name = sanitizeBackupText(r.name, '', 100);
                if (!name) continue;
                let uid = sanitizeBackupText(r.uniqueId, '', 48) || generateUniqueId();
                const nameKey = name.toLowerCase();
                if (usedCatIds.has(uid) || usedCatNames.has(nameKey)) {
                    if (duplicateStrategy === 'skip') {
                        duplicatesSkipped++;
                        continue;
                    }
                    uid = generateUniqueId();
                    idsRemade++;
                }
                usedCatIds.add(uid);
                usedCatNames.add(nameKey);
                categories.push({
                    uniqueId: uid,
                    name,
                    color: sanitizeBackupText(r.color, '#64748b', 20)
                });
            }
        }

        if (selection.Products) {
            const rows = readTableRowsSafe(db, 'Products');
            const allVars = readTableRowsSafe(db, 'ProductVariations');
            const allAlts = readTableRowsSafe(db, 'ProductAlternatives');

            /** @type {Map<string, Array<{sizeFlavor: string, upcCode: string}>>} */
            const varMap = new Map();
            for (const v of allVars) {
                const pid = String(v.product_id ?? '');
                if (!pid) continue;
                const list = varMap.get(pid) || [];
                list.push({
                    sizeFlavor: sanitizeBackupText(v.sizeFlavor, '', 80),
                    upcCode: sanitizeBackupText(v.upcCode, '', 80)
                });
                varMap.set(pid, list);
            }

            /** @type {Map<string, Array<{uniqueId: string, colorMark: string, temporaryRange: number}>>} */
            const altMap = new Map();
            for (const a of allAlts) {
                const pid = String(a.product_id ?? '');
                const altUid = sanitizeBackupText(a.uniqueId, '', 48);
                if (!pid || !altUid) continue;
                const list = altMap.get(pid) || [];
                if (!list.some((x) => x.uniqueId === altUid)) {
                    list.push({
                        uniqueId: altUid,
                        colorMark: sanitizeBackupText(a.colorMark, '', 20),
                        temporaryRange: Math.max(0, Math.floor(safeNumber(a.temporaryRange, 0)))
                    });
                }
                altMap.set(pid, list);
            }

            for (const r of rows) {
                const name = sanitizeBackupText(r.name, '', 200);
                if (!name) continue;
                const upcCode = sanitizeBackupText(r.upcCode, '', 80);
                let uid = sanitizeBackupText(r.uniqueId, '', 48) || generateUniqueId();
                const prdKey = `${name.toLowerCase()}|${upcCode.toLowerCase()}`;

                if (usedPrdIds.has(uid) || (upcCode && usedPrdKeys.has(prdKey))) {
                    if (duplicateStrategy === 'skip') {
                        duplicatesSkipped++;
                        continue;
                    }
                    uid = generateUniqueId();
                    idsRemade++;
                }
                usedPrdIds.add(uid);
                usedPrdKeys.add(prdKey);

                let imageUri = '';
                if (r.image_blob instanceof Uint8Array && r.image_blob.length > 0) {
                    const converted = safeBlobToDataUrl(r.image_blob);
                    if (converted) imageUri = converted;
                    else blockedBlobs++;
                }

                const localId = String(r.id ?? '');
                const qtyRaw = Math.floor(safeNumber(r.quantity, 0));

                products.push({
                    uniqueId: uid,
                    name,
                    sizeWeight: sanitizeBackupText(r.sizeWeight, '', 80),
                    quantity: Math.max(0, qtyRaw),
                    price: Math.max(0, safeNumber(r.price, 0)),
                    salePrice: Math.max(0, safeNumber(r.salePrice, 0)),
                    basePrice: Math.max(0, safeNumber(r.basePrice, 0)),
                    mrp: Math.max(0, safeNumber(r.mrp, 0)),
                    mfgDate: sanitizeBackupText(r.mfgDate, '', 30),
                    expDate: sanitizeBackupText(r.expDate, '', 30),
                    note: sanitizeBackupText(r.note, '', 1000),
                    category: sanitizeBackupText(r.category, 'Uncategorized', 100),
                    upcCode,
                    labelColor: sanitizeBackupText(r.labelColor, '', 20),
                    imageUri,
                    timestamp: Math.max(0, Math.floor(safeNumber(r.timestamp, Date.now()))),
                    variations: varMap.get(localId) || [],
                    alternative: altMap.get(localId) || []
                });
            }
        }

        if (selection.BusinessProfiles) {
            for (const r of readTableRowsSafe(db, 'BusinessProfiles')) {
                const name = sanitizeBackupText(r.name, '', 160);
                if (!name) continue;
                let uid = sanitizeBackupText(r.uniqueId || r.id, '', 48) || generateUniqueId();
                if (usedBusIds.has(uid)) {
                    if (duplicateStrategy === 'skip') { duplicatesSkipped++; continue; }
                    uid = generateUniqueId();
                    idsRemade++;
                }
                usedBusIds.add(uid);
                businesses.push({
                    id: uid,
                    uniqueId: uid,
                    name,
                    address: sanitizeBackupText(r.address, '', 300),
                    phone: sanitizeBackupText(r.phone, '', 60),
                    email: sanitizeBackupText(r.email, '', 160),
                    imageUri: sanitizeBackupText(r.imageUri, '', 500),
                    status: sanitizeBackupText(r.status, 'Active', 40),
                    tag: sanitizeBackupText(r.tag, '', 80),
                    isPrimary: Number(r.isPrimary) === 1,
                    timestamp: Math.max(0, Math.floor(safeNumber(r.timestamp, Date.now())))
                });
            }
        }

        if (selection.ClientProfiles) {
            for (const r of readTableRowsSafe(db, 'ClientProfiles')) {
                const name = sanitizeBackupText(r.name, '', 160);
                if (!name) continue;
                let uid = sanitizeBackupText(r.uniqueId || r.id, '', 48) || generateUniqueId();
                if (usedCliIds.has(uid)) {
                    if (duplicateStrategy === 'skip') { duplicatesSkipped++; continue; }
                    uid = generateUniqueId();
                    idsRemade++;
                }
                usedCliIds.add(uid);
                clients.push({
                    id: uid,
                    uniqueId: uid,
                    isClient: Number(r.isClient) === 1,
                    name,
                    phone: sanitizeBackupText(r.phone, '', 60),
                    address: sanitizeBackupText(r.address, '', 300),
                    email: sanitizeBackupText(r.email, '', 160),
                    imageUri: sanitizeBackupText(r.imageUri, '', 500),
                    status: sanitizeBackupText(r.status, 'Active', 40),
                    tag: sanitizeBackupText(r.tag, '', 80),
                    timestamp: Math.max(0, Math.floor(safeNumber(r.timestamp, Date.now())))
                });
            }
        }

        if (selection.Invoices) {
            for (const r of readTableRowsSafe(db, 'Invoices')) {
                let uid = sanitizeBackupText(r.uniqueId, '', 48) || generateUniqueId();
                if (usedInvIds.has(uid)) {
                    if (duplicateStrategy === 'skip') { duplicatesSkipped++; continue; }
                    uid = generateUniqueId();
                    idsRemade++;
                }
                usedInvIds.add(uid);

                let items = [];
                try {
                    const parsed = typeof r.items_json === 'string' ? JSON.parse(r.items_json) : [];
                    if (Array.isArray(parsed)) items = parsed.slice(0, 500);
                } catch (_) {
                    items = [];
                }

                invoices.push({
                    uniqueId: uid,
                    customerName: sanitizeBackupText(r.customerName, 'Customer', 160),
                    customerNumber: sanitizeBackupText(r.customerNumber, '', 60),
                    items,
                    discountPercent: Math.max(0, Math.min(100, safeNumber(r.discountPercent, 0))),
                    additionalCut: safeNumber(r.additionalCut, 0),
                    totalPrice: Math.max(0, safeNumber(r.totalPrice, 0)),
                    totalProfit: safeNumber(r.totalProfit, 0),
                    status: sanitizeBackupText(r.status, 'Paid', 40),
                    timestamp: Math.max(0, Math.floor(safeNumber(r.timestamp, Date.now()))),
                    invoiceNumber: sanitizeBackupText(r.invoiceNumber, '', 60),
                    title: sanitizeBackupText(r.title, '', 160),
                    businessName: sanitizeBackupText(r.businessName, '', 160),
                    businessId: sanitizeBackupText(r.businessId, '', 60),
                    clientId: sanitizeBackupText(r.clientId, '', 60),
                    taxPercent: Math.max(0, Math.min(100, safeNumber(r.taxPercent, 0))),
                    shippingCost: Math.max(0, safeNumber(r.shippingCost, 0)),
                    note: sanitizeBackupText(r.note, '', 1000),
                    busInvNumber: sanitizeBackupText(r.busInvNumber, '', 60),
                    isBusinessInvoice: Number(r.isBusinessInvoice) === 1,
                    businessAddress: sanitizeBackupText(r.businessAddress, '', 300),
                    businessPhone: sanitizeBackupText(r.businessPhone, '', 60),
                    businessEmail: sanitizeBackupText(r.businessEmail, '', 160),
                    clientAddress: sanitizeBackupText(r.clientAddress, '', 300),
                    clientPhone: sanitizeBackupText(r.clientPhone, '', 60),
                    clientEmail: sanitizeBackupText(r.clientEmail, '', 160)
                });
            }
        }

        return {
            categories,
            products,
            businesses,
            clients,
            invoices,
            duplicatesSkipped,
            idsRemade,
            blockedBlobs
        };
    } finally {
        try { db.close(); } catch (_) {}
    }
}
