/**
 * Persistent Offline-First IndexedDB Store for PriceLister Web Console.
 * Stores business entities, persistent outbox mutations, sync cursors, and
 * versioned entitlement overview caches across page reloads and offline sessions.
 */

const DB_NAME = 'pricelister_web_offline_v1';
const DB_VERSION = 1;

let dbPromise = null;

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
        const mutationId = (typeof crypto !== 'undefined' && crypto.randomUUID)
            ? crypto.randomUUID()
            : `mut_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        const now = Date.now();
        const pk = `${workspaceId}:${entityType}:${entityId}`;

        await runTx(['entities', 'sync_mutations'], 'readwrite', async (tx) => {
            const entStore = tx.objectStore('entities');
            const mutStore = tx.objectStore('sync_mutations');
            if (operationType === 'DELETE') {
                entStore.delete(pk);
            } else {
                entStore.put({
                    pk,
                    workspaceId,
                    entityType,
                    entityId,
                    payload,
                    recordVersion: baseVersion || 1,
                    updatedAt: now
                });
            }
            mutStore.put({
                mutationId,
                workspaceId,
                entityType,
                entityId,
                operationType,
                payload,
                baseVersion,
                createdAt: now,
                retryCount: 0,
                syncStatus: 'PENDING',
                lastError: ''
            });
        });

        return mutationId;
    },

    async getEntitiesByWorkspace(workspaceId, entityType) {
        return runTx(['entities'], 'readonly', async (tx) => {
            const idx = tx.objectStore('entities').index('by_ws_type');
            const rows = await reqPromise(idx.getAll(IDBKeyRange.only([workspaceId, entityType])));
            return (rows || []).map(r => r.payload);
        });
    },

    async applyPulledEntities(workspaceId, changes = []) {
        if (!changes.length) return;
        await runTx(['entities'], 'readwrite', async (tx) => {
            const store = tx.objectStore('entities');
            for (const c of changes) {
                const pk = `${workspaceId}:${c.entityType}:${c.entityId}`;
                if (c.operationType === 'DELETE') {
                    store.delete(pk);
                } else if (c.payload) {
                    store.put({
                        pk,
                        workspaceId,
                        entityType: c.entityType,
                        entityId: c.entityId,
                        payload: c.payload,
                        recordVersion: c.recordVersion || 1,
                        updatedAt: Date.now()
                    });
                }
            }
        });
    },

    async getPendingMutations(limit = 50) {
        return runTx(['sync_mutations'], 'readonly', async (tx) => {
            const idx = tx.objectStore('sync_mutations').index('by_status_created');
            const rows = await reqPromise(idx.getAll(IDBKeyRange.bound(['PENDING', 0], ['PENDING', Number.MAX_SAFE_INTEGER])));
            return (rows || []).slice(0, limit);
        });
    },

    async getAllOutboxStats() {
        return runTx(['sync_mutations'], 'readonly', async (tx) => {
            const all = await reqPromise(tx.objectStore('sync_mutations').getAll()) || [];
            return {
                pending: all.filter(m => m.syncStatus === 'PENDING' || m.syncStatus === 'SYNCING').length,
                conflicts: all.filter(m => m.syncStatus === 'CONFLICT'),
                rejected: all.filter(m => m.syncStatus === 'REJECTED')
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
            return await reqPromise(tx.objectStore('sync_state').get(workspaceId)) || {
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
