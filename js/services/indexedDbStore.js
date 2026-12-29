/**
 * Persistent Offline-First IndexedDB Store for PriceLister Web Console.
 * Matches Android Room `SyncOutboxDao` durability & coalescing guarantees:
 * - Atomic entity + outbox writes
 * - Coalescing rapid offline edits (CREATE+UPDATE, UPDATE+UPDATE, UPDATE+DELETE, unsent CREATE+DELETE cancel)
 * - Active mutation shielding so pulled server rows never overwrite/resurrect unsent local changes
 * - Per-workspace monotonic sync cursors & versioned entitlement caches
 */

const DB_NAME = 'pricelister_web_offline_v1';
const DB_VERSION = 1;

let dbPromise = null;

function makeUuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return `00000000-0000-4000-8000-${Date.now().toString(16).slice(-12).padStart(12, '0')}`;
}

function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
            reject(new Error('IndexedDB unavailable'));
            return;
        }
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('entities')) {
                const ent = db.createObjectStore('entities', { keyPath: 'pk' });
                ent.createIndex('by_ws_type', ['workspaceId', 'entityType'], { unique: false });
            }
            if (!db.objectStoreNames.contains('sync_mutations')) {
                const mut = db.createObjectStore('sync_mutations', { keyPath: 'mutationId' });
                mut.createIndex('by_status_created', ['syncStatus', 'createdAt'], { unique: false });
                mut.createIndex('by_ws', 'workspaceId', { unique: false });
            }
            if (!db.objectStoreNames.contains('sync_state')) {
                db.createObjectStore('sync_state', { keyPath: 'workspaceId' });
            }
            if (!db.objectStoreNames.contains('entitlement_cache')) {
                db.createObjectStore('entitlement_cache', { keyPath: 'cacheKey' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    return dbPromise;
}

async function runTx(storeNames, mode, fn) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(storeNames, mode);
        let result;
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error);
        Promise.resolve(fn(tx)).then((r) => { result = r; }).catch(reject);
    });
}

function reqPromise(req) {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

export const indexedDbStore = {
    async putEntityAndMutation(workspaceId, entityType, entityId, operationType, payload, baseVersion = null) {
        const normalizedOp = String(operationType || 'UPSERT').trim().toUpperCase();
        const normalizedType = String(entityType || '').trim().toLowerCase();
        const normalizedId = String(entityId || '');
        const now = Date.now();
        const pk = `${workspaceId}:${normalizedType}:${normalizedId}`;

        return runTx(['entities', 'sync_mutations'], 'readwrite', async (tx) => {
            const entStore = tx.objectStore('entities');
            const mutStore = tx.objectStore('sync_mutations');

            // 1. Update local entity cache atomically
            if (normalizedOp === 'DELETE') {
                entStore.delete(pk);
            } else {
                entStore.put({
                    pk,
                    workspaceId,
                    entityType: normalizedType,
                    entityId: normalizedId,
                    payload,
                    recordVersion: Number(baseVersion || payload?.recordVersion || 1),
                    updatedAt: now
                });
            }

            // 2. Coalesce with any unsent PENDING mutation for the exact same entity
            const wsIdx = mutStore.index('by_ws');
            const wsMutations = (await reqPromise(wsIdx.getAll(IDBKeyRange.only(workspaceId)))) || [];
            const matching = wsMutations.filter(
                (m) => m.entityType === normalizedType && m.entityId === normalizedId
            );
            const lastUnsent = matching
                .filter((m) => m.syncStatus === 'PENDING')
                .sort((a, b) => a.createdAt - b.createdAt)
                .pop();
            const hasInFlight = matching.some((m) => m.syncStatus === 'SYNCING');

            if (lastUnsent && !hasInFlight) {
                const prevOp = String(lastUnsent.operationType || '').toUpperCase();

                // Created offline & deleted offline before ever sending -> cancel cleanly
                if (prevOp === 'CREATE' && normalizedOp === 'DELETE' && (lastUnsent.retryCount || 0) === 0) {
                    mutStore.delete(lastUnsent.mutationId);
                    return null;
                }

                // CREATE + (CREATE/UPDATE/UPSERT) -> single CREATE with latest payload
                if (prevOp === 'CREATE' && ['CREATE', 'UPDATE', 'UPSERT'].includes(normalizedOp)) {
                    const newId = makeUuid();
                    mutStore.delete(lastUnsent.mutationId);
                    mutStore.put({
                        mutationId: newId,
                        workspaceId,
                        entityType: normalizedType,
                        entityId: normalizedId,
                        operationType: 'CREATE',
                        payload,
                        baseVersion: null,
                        createdAt: lastUnsent.createdAt,
                        retryCount: 0,
                        syncStatus: 'PENDING',
                        lastError: ''
                    });
                    return newId;
                }

                // UPDATE/UPSERT + UPDATE/UPSERT -> single mutation keeping original baseVersion
                if (['UPDATE', 'UPSERT'].includes(prevOp) && ['UPDATE', 'UPSERT'].includes(normalizedOp)) {
                    const newId = makeUuid();
                    mutStore.delete(lastUnsent.mutationId);
                    mutStore.put({
                        mutationId: newId,
                        workspaceId,
                        entityType: normalizedType,
                        entityId: normalizedId,
                        operationType: normalizedOp,
                        payload,
                        baseVersion: lastUnsent.baseVersion ?? baseVersion,
                        createdAt: lastUnsent.createdAt,
                        retryCount: 0,
                        syncStatus: 'PENDING',
                        lastError: ''
                    });
                    return newId;
                }

                // UPDATE/UPSERT + DELETE -> collapse straight to DELETE
                if (['UPDATE', 'UPSERT'].includes(prevOp) && normalizedOp === 'DELETE') {
                    const newId = makeUuid();
                    mutStore.delete(lastUnsent.mutationId);
                    mutStore.put({
                        mutationId: newId,
                        workspaceId,
                        entityType: normalizedType,
                        entityId: normalizedId,
                        operationType: 'DELETE',
                        payload,
                        baseVersion: null,
                        createdAt: lastUnsent.createdAt,
                        retryCount: 0,
                        syncStatus: 'PENDING',
                        lastError: ''
                    });
                    return newId;
                }
            }

            const mutationId = makeUuid();
            mutStore.put({
                mutationId,
                workspaceId,
                entityType: normalizedType,
                entityId: normalizedId,
                operationType: normalizedOp,
                payload,
                baseVersion: (normalizedOp === 'DELETE' || normalizedOp === 'CREATE') ? null : baseVersion,
                createdAt: now,
                retryCount: 0,
                syncStatus: 'PENDING',
                lastError: ''
            });
            return mutationId;
        });
    },

    async putEntitiesSnapshot(workspaceId, entityType, items = [], keyFn = (x) => x.uniqueId || x.id) {
        if (!workspaceId || !entityType || !Array.isArray(items)) return;
        const normalizedType = String(entityType).trim().toLowerCase();
        await runTx(['entities', 'sync_mutations'], 'readwrite', async (tx) => {
            const entStore = tx.objectStore('entities');
            const mutStore = tx.objectStore('sync_mutations');
            const wsMutations = (await reqPromise(mutStore.index('by_ws').getAll(IDBKeyRange.only(workspaceId)))) || [];
            const shielded = new Set(
                wsMutations
                    .filter((m) => m.entityType === normalizedType && (m.syncStatus === 'PENDING' || m.syncStatus === 'SYNCING'))
                    .map((m) => m.entityId)
            );
            const now = Date.now();
            for (const item of items) {
                const entityId = String(keyFn(item) || '');
                if (!entityId || shielded.has(entityId)) continue;
                entStore.put({
                    pk: `${workspaceId}:${normalizedType}:${entityId}`,
                    workspaceId,
                    entityType: normalizedType,
                    entityId,
                    payload: item,
                    recordVersion: Number(item?.recordVersion || item?.record_version || 1),
                    updatedAt: now
                });
            }
        });
    },

    async getEntitiesByWorkspace(workspaceId, entityType) {
        const normalizedType = String(entityType).trim().toLowerCase();
        return runTx(['entities'], 'readonly', async (tx) => {
            const idx = tx.objectStore('entities').index('by_ws_type');
            const rows = await reqPromise(idx.getAll(IDBKeyRange.only([workspaceId, normalizedType])));
            return (rows || []).map((r) => r.payload);
        });
    },

    async getActiveEntityIds(workspaceId, entityType = null) {
        return runTx(['sync_mutations'], 'readonly', async (tx) => {
            const rows = workspaceId
                ? (await reqPromise(tx.objectStore('sync_mutations').index('by_ws').getAll(IDBKeyRange.only(workspaceId)))) || []
                : (await reqPromise(tx.objectStore('sync_mutations').getAll())) || [];
            const active = new Set();
            for (const m of rows) {
                if (m.syncStatus === 'PENDING' || m.syncStatus === 'SYNCING') {
                    if (!entityType || m.entityType === entityType.toLowerCase()) {
                        active.add(m.entityId);
                    }
                }
            }
            return active;
        });
    },

    async applyPulledEntities(workspaceId, changes = []) {
        if (!changes.length) return { applied: 0, shielded: 0 };
        return runTx(['entities', 'sync_mutations'], 'readwrite', async (tx) => {
            const store = tx.objectStore('entities');
            const mutStore = tx.objectStore('sync_mutations');
            const wsMutations = (await reqPromise(mutStore.index('by_ws').getAll(IDBKeyRange.only(workspaceId)))) || [];
            const shielded = new Set(
                wsMutations
                    .filter((m) => m.syncStatus === 'PENDING' || m.syncStatus === 'SYNCING')
                    .map((m) => `${m.entityType}:${m.entityId}`)
            );

            let applied = 0;
            let skipped = 0;
            for (const c of changes) {
                const key = `${c.entityType}:${c.entityId}`;
                if (shielded.has(key)) {
                    skipped++;
                    continue;
                }
                const pk = `${workspaceId}:${key}`;
                if (c.operationType === 'DELETE') {
                    store.delete(pk);
                    applied++;
                } else if (c.payload) {
                    store.put({
                        pk,
                        workspaceId,
                        entityType: c.entityType,
                        entityId: c.entityId,
                        payload: c.payload,
                        recordVersion: Number(c.recordVersion || 1),
                        updatedAt: Date.now()
                    });
                    applied++;
                }
            }
            return { applied, shielded: skipped };
        });
    },

    async getPendingMutations(limit = 50, workspaceId = null) {
        return runTx(['sync_mutations'], 'readonly', async (tx) => {
            const idx = tx.objectStore('sync_mutations').index('by_status_created');
            const rows = (await reqPromise(
                idx.getAll(IDBKeyRange.bound(['PENDING', 0], ['PENDING', Number.MAX_SAFE_INTEGER]))
            )) || [];
            const filtered = workspaceId ? rows.filter((m) => m.workspaceId === workspaceId) : rows;
            return filtered.slice(0, limit);
        });
    },

    async markMutationsSyncing(mutationIds = []) {
        if (!mutationIds.length) return;
        await runTx(['sync_mutations'], 'readwrite', async (tx) => {
            const store = tx.objectStore('sync_mutations');
            for (const id of mutationIds) {
                const cur = await reqPromise(store.get(id));
                if (cur && cur.syncStatus === 'PENDING') {
                    cur.syncStatus = 'SYNCING';
                    store.put(cur);
                }
            }
        });
    },

    async resetToPending(mutationIds = [], lastError = '') {
        if (!mutationIds.length) return;
        await runTx(['sync_mutations'], 'readwrite', async (tx) => {
            const store = tx.objectStore('sync_mutations');
            for (const id of mutationIds) {
                const cur = await reqPromise(store.get(id));
                if (cur) {
                    cur.syncStatus = 'PENDING';
                    cur.lastError = lastError;
                    cur.retryCount = (cur.retryCount || 0) + 1;
                    store.put(cur);
                }
            }
        });
    },

    async resetAllStuckSyncing() {
        await runTx(['sync_mutations'], 'readwrite', async (tx) => {
            const store = tx.objectStore('sync_mutations');
            const all = (await reqPromise(store.getAll())) || [];
            for (const cur of all) {
                if (cur.syncStatus === 'SYNCING') {
                    cur.syncStatus = 'PENDING';
                    store.put(cur);
                }
            }
        });
    },

    async deleteMutation(mutationId) {
        if (!mutationId) return;
        await runTx(['sync_mutations'], 'readwrite', async (tx) => {
            tx.objectStore('sync_mutations').delete(mutationId);
        });
    },

    async deleteAllSynced() {
        await runTx(['sync_mutations'], 'readwrite', async (tx) => {
            const store = tx.objectStore('sync_mutations');
            const all = (await reqPromise(store.getAll())) || [];
            for (const m of all) {
                if (m.syncStatus === 'SYNCED') store.delete(m.mutationId);
            }
        });
    },

    async advanceBaseVersionForEntity(workspaceId, entityType, entityId, newVersion) {
        if (!newVersion) return;
        await runTx(['entities', 'sync_mutations'], 'readwrite', async (tx) => {
            const entStore = tx.objectStore('entities');
            const pk = `${workspaceId}:${entityType}:${entityId}`;
            const ent = await reqPromise(entStore.get(pk));
            if (ent && newVersion > (ent.recordVersion || 0)) {
                ent.recordVersion = newVersion;
                if (ent.payload && typeof ent.payload === 'object') {
                    ent.payload.recordVersion = newVersion;
                }
                entStore.put(ent);
            }

            const mutStore = tx.objectStore('sync_mutations');
            const wsMuts = (await reqPromise(mutStore.index('by_ws').getAll(IDBKeyRange.only(workspaceId)))) || [];
            for (const m of wsMuts) {
                if (m.entityType === entityType && m.entityId === entityId && m.syncStatus === 'PENDING') {
                    m.baseVersion = newVersion;
                    mutStore.put(m);
                }
            }
        });
    },

    async retryProblemMutations(workspaceId = null) {
        return runTx(['sync_mutations'], 'readwrite', async (tx) => {
            const store = tx.objectStore('sync_mutations');
            const all = (await reqPromise(store.getAll())) || [];
            let count = 0;
            for (const m of all) {
                if (workspaceId && m.workspaceId !== workspaceId) continue;
                if (m.syncStatus === 'CONFLICT' || m.syncStatus === 'REJECTED' || m.syncStatus === 'SYNCING') {
                    m.syncStatus = 'PENDING';
                    m.lastError = '';
                    store.put(m);
                    count++;
                }
            }
            return count;
        });
    },

    async discardProblemMutations(workspaceId = null) {
        return runTx(['sync_mutations'], 'readwrite', async (tx) => {
            const store = tx.objectStore('sync_mutations');
            const all = (await reqPromise(store.getAll())) || [];
            let count = 0;
            for (const m of all) {
                if (workspaceId && m.workspaceId !== workspaceId) continue;
                if (m.syncStatus === 'CONFLICT' || m.syncStatus === 'REJECTED') {
                    store.delete(m.mutationId);
                    count++;
                }
            }
            return count;
        });
    },

    async getAllOutboxStats(workspaceId = null) {
        return runTx(['sync_mutations'], 'readonly', async (tx) => {
            const all = (await reqPromise(tx.objectStore('sync_mutations').getAll())) || [];
            const filtered = workspaceId ? all.filter((m) => m.workspaceId === workspaceId) : all;
            return {
                pending: filtered.filter((m) => m.syncStatus === 'PENDING' || m.syncStatus === 'SYNCING').length,
                conflicts: filtered.filter((m) => m.syncStatus === 'CONFLICT'),
                rejected: filtered.filter((m) => m.syncStatus === 'REJECTED')
            };
        });
    },

    async updateMutationStatus(mutationId, syncStatus, lastError = '') {
        await runTx(['sync_mutations'], 'readwrite', async (tx) => {
            const store = tx.objectStore('sync_mutations');
            const cur = await reqPromise(store.get(mutationId));
            if (cur) {
                cur.syncStatus = syncStatus;
                cur.lastError = lastError;
                cur.retryCount = (cur.retryCount || 0) + 1;
                store.put(cur);
            }
        });
    },

    async getSyncState(workspaceId) {
        return runTx(['sync_state'], 'readonly', async (tx) => {
            return (await reqPromise(tx.objectStore('sync_state').get(workspaceId))) || {
                workspaceId,
                lastChangeSeq: 0,
                configVersion: 0,
                lastSyncedAt: 0
            };
        });
    },

    async saveSyncState(state) {
        await runTx(['sync_state'], 'readwrite', async (tx) => {
            tx.objectStore('sync_state').put(state);
        });
    },

    async getEntitlementCache(platform, workspaceId = 'none') {
        const cacheKey = `${platform}:${workspaceId || 'none'}`;
        return runTx(['entitlement_cache'], 'readonly', async (tx) => {
            return await reqPromise(tx.objectStore('entitlement_cache').get(cacheKey));
        });
    },

    async saveEntitlementCache(platform, workspaceId = 'none', overview) {
        const cacheKey = `${platform}:${workspaceId || 'none'}`;
        await runTx(['entitlement_cache'], 'readwrite', async (tx) => {
            tx.objectStore('entitlement_cache').put({
                cacheKey,
                overview,
                cachedAt: Date.now()
            });
        });
    }
};
