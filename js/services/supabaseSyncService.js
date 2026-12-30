import { getSupabaseClient, getSupabaseConfig, withSupabaseAuthRetry } from '../../supabase/supabase-config.js';
import { indexedDbStore } from './indexedDbStore.js';
import { mapRowToClient, normalizePayloadForPush } from './supabaseRepository.js';

const CACHE_TTL_MS = 300_000;
const MAX_LOG_ENTRIES = 60;

let syncRunning = false;
let activeWorkspaceUuid = null;
let realtimeChannel = null;
let realtimeConnected = false;
let autoRetryTimer = null;
let onlineListenersBound = false;

const statusSubscribers = new Set();
const changeSubscribers = new Set();
const syncLog = [];

const syncState = {
    state: 'idle', // 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'conflict'
    isOnline: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
    pendingCount: 0,
    conflictCount: 0,
    rejectedCount: 0,
    conflicts: [],
    rejected: [],
    lastSyncedAt: 0,
    lastError: '',
    configVersion: 0,
    workspaceUuid: null,
    realtimeConnected: false,
    rlsActive: true
};

function logEvent(level, message, meta = '') {
    syncLog.unshift({
        ts: Date.now(),
        level, // 'info' | 'ok' | 'warn' | 'error'
        message,
        meta
    });
    if (syncLog.length > MAX_LOG_ENTRIES) syncLog.length = MAX_LOG_ENTRIES;
}

function emitStatus() {
    const cfg = getSupabaseConfig();
    const snapshot = {
        ...syncState,
        hasJwt: cfg.hasJwt,
        realtimeConnected,
        supabaseInitialized: cfg.isInitialized,
        rlsActive: true
    };
    for (const cb of statusSubscribers) {
        try { cb(snapshot); } catch (_) {}
    }
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('pl:sync-status', { detail: snapshot }));
    }
}

async function refreshOutboxCounts(wsUuid = activeWorkspaceUuid) {
    try {
        const stats = await indexedDbStore.getAllOutboxStats(wsUuid || null);
        syncState.pendingCount = stats.pending;
        syncState.conflictCount = stats.conflicts.length;
        syncState.rejectedCount = stats.rejected.length;
        syncState.conflicts = stats.conflicts;
        syncState.rejected = stats.rejected;
        if (!syncRunning) {
            if (!syncState.isOnline) syncState.state = 'offline';
            else if (stats.conflicts.length > 0 || stats.rejected.length > 0) syncState.state = 'conflict';
            else if (syncState.lastError) syncState.state = 'error';
            else if (stats.pending > 0) syncState.state = 'syncing';
            else if (syncState.lastSyncedAt > 0) syncState.state = 'synced';
            else syncState.state = 'idle';
        }
        emitStatus();
    } catch (_) {}
}

function bindNetworkListeners() {
    if (onlineListenersBound || typeof window === 'undefined') return;
    onlineListenersBound = true;

    window.addEventListener('online', () => {
        syncState.isOnline = true;
        logEvent('ok', 'Connection restored — resuming super-sync');
        emitStatus();
        if (activeWorkspaceUuid) {
            supabaseSyncService.runSyncCycle(activeWorkspaceUuid).catch(() => {});
        }
    });

    window.addEventListener('offline', () => {
        syncState.isOnline = false;
        syncState.state = 'offline';
        logEvent('warn', 'Offline mode — mutations safely queued in IndexedDB');
        emitStatus();
    });
}

function scheduleRetry(wsUuid, delayMs = 6000) {
    if (autoRetryTimer) clearTimeout(autoRetryTimer);
    autoRetryTimer = setTimeout(() => {
        autoRetryTimer = null;
        if (wsUuid && syncState.isOnline && !syncRunning) {
            supabaseSyncService.runSyncCycle(wsUuid).catch(() => {});
        }
    }, delayMs);
}

export const supabaseSyncService = {
    getStatus() {
        const cfg = getSupabaseConfig();
        return {
            ...syncState,
            hasJwt: cfg.hasJwt,
            realtimeConnected,
            supabaseInitialized: cfg.isInitialized
        };
    },

    getSyncLog() {
        return [...syncLog];
    },

    subscribeStatus(cb) {
        if (typeof cb !== 'function') return () => {};
        statusSubscribers.add(cb);
        try { cb(this.getStatus()); } catch (_) {}
        return () => statusSubscribers.delete(cb);
    },

    subscribeRemoteChanges(cb) {
        if (typeof cb !== 'function') return () => {};
        changeSubscribers.add(cb);
        return () => changeSubscribers.delete(cb);
    },

    setActiveWorkspace(workspaceUuid) {
        activeWorkspaceUuid = workspaceUuid || null;
        syncState.workspaceUuid = activeWorkspaceUuid;
        bindNetworkListeners();
        refreshOutboxCounts(activeWorkspaceUuid);
    },

    async ensureUserProfile(firebaseUser) {
        if (!firebaseUser) return null;
        const { data, error } = await withSupabaseAuthRetry((client) =>
            client.rpc('rpc_ensure_user_profile', {
                p_uid: firebaseUser.uid,
                p_email: firebaseUser.email || '',
                p_name: firebaseUser.displayName || '',
                p_photo_url: firebaseUser.photoURL || ''
            })
        );
        if (error) {
            logEvent('warn', 'User profile sync warning', error.message);
            console.warn('[Sync] ensureUserProfile failed:', error.message);
            return null;
        }
        logEvent('ok', 'Authenticated Firebase JWT verified by Supabase RLS', data?.workerId ? `Worker ${data.workerId}` : '');
        emitStatus();
        return data;
    },

    async checkIsPlatformAdmin() {
        const { data, error } = await withSupabaseAuthRetry((client) =>
            client.rpc('is_platform_admin', { p_uid: null })
        );
        if (error) return false;
        return !!data;
    },

    async getSubscriptionOverview({ force = false, workspaceId = null, expectedConfigVersion = null } = {}) {
        const cached = await indexedDbStore.getEntitlementCache('web', workspaceId || 'none').catch(() => null);
        const now = Date.now();
        const isStale = !cached || (now - (cached.cachedAt || 0)) > CACHE_TTL_MS;
        const versionOutdated = expectedConfigVersion && (!cached?.overview || expectedConfigVersion > (cached.overview.configVersion || 0));

        if (!force && cached?.overview && !isStale && !versionOutdated) {
            return { overview: cached.overview, isCached: true, isUnavailable: false, error: null };
        }

        const client = getSupabaseClient();
        if (!client) {
            return {
                overview: cached?.overview || null,
                isCached: !!cached?.overview,
                isUnavailable: !cached?.overview,
                error: 'Service is unavailable right now.'
            };
        }

        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_get_subscription_overview', {
                p_platform: 'web',
                p_workspace_id: workspaceId || null
            })
        );

        if (error || !data) {
            return {
                overview: cached?.overview || null,
                isCached: !!cached?.overview,
                isUnavailable: !cached?.overview,
                error: error?.message || 'Subscription configuration unavailable'
            };
        }

        await indexedDbStore.saveEntitlementCache('web', workspaceId || 'none', data).catch(() => {});
        syncState.configVersion = data.configVersion || syncState.configVersion;
        emitStatus();
        return { overview: data, isCached: false, isUnavailable: false, error: null };
    },

    async enqueueAndSync(workspaceUuid, entityType, entityId, operationType, payload, baseVersion = null) {
        bindNetworkListeners();
        if (!workspaceUuid) return null;

        const normalizedPayload = operationType === 'DELETE'
            ? (payload || { uniqueId: entityId, id: entityId })
            : normalizePayloadForPush(entityType, payload);

        const mutationId = await indexedDbStore.putEntityAndMutation(
            workspaceUuid, entityType, entityId, operationType, normalizedPayload, baseVersion
        );
        await refreshOutboxCounts(workspaceUuid);

        if (syncState.isOnline) {
            this.runSyncCycle(workspaceUuid).catch(() => {});
        } else {
            logEvent('warn', `Queued offline ${operationType} ${entityType}`, entityId);
        }
        return mutationId;
    },

    async runSyncCycle(workspaceUuid = activeWorkspaceUuid, { forceFullResync = false } = {}) {
        if (syncRunning || !workspaceUuid) return null;
        const client = getSupabaseClient();
        if (!client) return null;

        bindNetworkListeners();
        activeWorkspaceUuid = workspaceUuid;
        syncState.workspaceUuid = workspaceUuid;

        if (!syncState.isOnline) {
            syncState.state = 'offline';
            emitStatus();
            return null;
        }

        syncRunning = true;
        syncState.state = 'syncing';
        syncState.lastError = '';
        emitStatus();

        try {
            await indexedDbStore.resetAllStuckSyncing();
            await indexedDbStore.deleteAllSynced();

            let pushed = 0;
            let conflicts = 0;
            let rejected = 0;
            let hadNetworkError = false;
            let revoked = false;

            // 1. PUSH bounded idempotent batches (exact Android `OfflineSyncEngine` protocol)
            while (true) {
                const batch = await indexedDbStore.getPendingMutations(50, workspaceUuid);
                if (!batch.length) break;
                const batchIds = batch.map((m) => m.mutationId);
                await indexedDbStore.markMutationsSyncing(batchIds);

                const { data, error } = await withSupabaseAuthRetry((c) =>
                    c.rpc('rpc_sync_push', {
                        p_platform: 'web',
                        p_workspace_id: workspaceUuid,
                        p_mutations: batch.map((m) => ({
                            mutationId: m.mutationId,
                            entityType: m.entityType,
                            entityId: m.entityId,
                            operationType: m.operationType,
                            baseVersion: m.baseVersion,
                            payload: m.payload
                        }))
                    })
                );

                if (error || !data) {
                    const errMsg = error?.message || 'Network error during sync push';
                    await indexedDbStore.resetToPending(batchIds, errMsg);
                    syncState.lastError = errMsg;
                    hadNetworkError = true;
                    logEvent('error', 'Sync push deferred (kept safely in cache)', errMsg);
                    break;
                }

                if (data.authorized === false) {
                    const reason = data.reason || 'ACCESS_DENIED';
                    await indexedDbStore.resetToPending(batchIds, reason);
                    syncState.lastError = reason;
                    revoked = reason === 'MEMBER_REVOKED';
                    logEvent('error', `RLS denied sync push: ${reason}`);
                    break;
                }

                const mutMap = new Map(batch.map((m) => [m.mutationId, m]));
                const ackedIds = new Set();

                for (const res of (data.results || [])) {
                    ackedIds.add(res.mutationId);
                    const mutRecord = mutMap.get(res.mutationId);

                    if (res.status === 'APPLIED') {
                        await indexedDbStore.deleteMutation(res.mutationId);
                        if (res.serverVersion > 0 && mutRecord && mutRecord.operationType !== 'DELETE') {
                            await indexedDbStore.advanceBaseVersionForEntity(
                                workspaceUuid, mutRecord.entityType, mutRecord.entityId, res.serverVersion
                            );
                        }
                        pushed++;
                    } else if (res.status === 'CONFLICT') {
                        await indexedDbStore.updateMutationStatus(
                            res.mutationId, 'CONFLICT', res.errorMessage || res.errorCode || 'Version conflict'
                        );
                        conflicts++;
                        logEvent('warn', `Version conflict on ${mutRecord?.entityType || 'item'}`, res.errorMessage || res.errorCode);
                    } else if (res.status === 'REJECTED') {
                        await indexedDbStore.updateMutationStatus(
                            res.mutationId, 'REJECTED', res.errorMessage || res.errorCode || 'Rejected by server'
                        );
                        rejected++;
                        logEvent('error', `Server rejected ${mutRecord?.entityType || 'item'}`, res.errorMessage || res.errorCode);
                    } else {
                        await indexedDbStore.resetToPending([res.mutationId], res.errorMessage || 'Retry needed');
                        hadNetworkError = true;
                    }
                }

                // Any omitted mutation remains safely in PENDING
                const missing = batchIds.filter((id) => !ackedIds.has(id));
                if (missing.length) {
                    await indexedDbStore.resetToPending(missing, 'No server acknowledgement received');
                    hadNetworkError = true;
                }

                if (batch.length < 50) break;
            }

            // 2. PULL incremental monotonic changes
            let state = await indexedDbStore.getSyncState(workspaceUuid);
            if (forceFullResync) {
                state = { ...state, lastChangeSeq: 0 };
                await indexedDbStore.saveSyncState(state);
            }

            let pulled = 0;
            const touchedTypes = new Set();
            let keepPulling = !revoked && !hadNetworkError;

            while (keepPulling) {
                const { data: pullRes, error: pullErr } = await withSupabaseAuthRetry((c) =>
                    c.rpc('rpc_sync_pull', {
                        p_workspace_id: workspaceUuid,
                        p_since_seq: state.lastChangeSeq || 0,
                        p_limit: 200,
                        p_platform: 'web'
                    })
                );

                if (pullErr || !pullRes) {
                    syncState.lastError = pullErr?.message || 'Sync pull deferred';
                    hadNetworkError = true;
                    logEvent('warn', 'Sync pull deferred', syncState.lastError);
                    break;
                }

                if (pullRes.authorized === false) {
                    const reason = pullRes.reason || 'ACCESS_DENIED';
                    syncState.lastError = reason;
                    revoked = reason === 'MEMBER_REVOKED';
                    logEvent('error', `RLS denied sync pull: ${reason}`);
                    break;
                }

                if (pullRes.requiresFullResync) {
                    state.lastChangeSeq = 0;
                    await indexedDbStore.saveSyncState(state);
                    logEvent('info', 'Sync cursor expired — performing clean resync');
                    continue;
                }

                const rawChanges = pullRes.changes || [];
                const mappedChanges = rawChanges.map((ch) => ({
                    ...ch,
                    payload: ch.operationType === 'DELETE'
                        ? null
                        : mapRowToClient(ch.entityType, ch.payload)
                }));

                await indexedDbStore.applyPulledEntities(workspaceUuid, mappedChanges);
                for (const ch of mappedChanges) touchedTypes.add(ch.entityType);
                pulled += mappedChanges.length;

                state = {
                    workspaceId: workspaceUuid,
                    lastChangeSeq: pullRes.nextSeq ?? state.lastChangeSeq ?? 0,
                    configVersion: pullRes.configVersion ?? state.configVersion ?? 1,
                    lastSyncedAt: Date.now()
                };
                await indexedDbStore.saveSyncState(state);
                keepPulling = !!pullRes.hasMore && rawChanges.length > 0;

                if (pullRes.configVersion && pullRes.configVersion !== syncState.configVersion) {
                    syncState.configVersion = pullRes.configVersion;
                    await this.getSubscriptionOverview({
                        force: false,
                        workspaceId: workspaceUuid,
                        expectedConfigVersion: pullRes.configVersion
                    });
                }
            }

            if (!hadNetworkError && !revoked) {
                syncState.lastSyncedAt = Date.now();
                syncState.configVersion = state.configVersion || syncState.configVersion;
                if (pushed > 0 || pulled > 0) {
                    logEvent('ok', `Synced ${pushed}↑ / ${pulled}↓`, conflicts || rejected ? `${conflicts} conflicts, ${rejected} rejected` : 'RLS verified');
                }
            } else if (hadNetworkError) {
                scheduleRetry(workspaceUuid, 8000);
            }

            if (touchedTypes.size > 0 || pushed > 0) {
                const detail = { workspaceUuid, touchedTypes: Array.from(touchedTypes), pushed, pulled, conflicts, rejected };
                for (const cb of changeSubscribers) {
                    try { cb(detail); } catch (_) {}
                }
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('pl:supabase-sync-update', { detail }));
                }
            }

            return { pushed, pulled, conflicts, rejected, revoked, hadNetworkError, configVersion: state.configVersion };
        } finally {
            syncRunning = false;
            await refreshOutboxCounts(workspaceUuid);
        }
    },

    async retryFailed(workspaceUuid = activeWorkspaceUuid) {
        const count = await indexedDbStore.retryProblemMutations(workspaceUuid);
        if (count > 0) logEvent('info', `Re-queued ${count} failed mutation(s)`);
        await refreshOutboxCounts(workspaceUuid);
        return this.runSyncCycle(workspaceUuid);
    },

    async discardFailed(workspaceUuid = activeWorkspaceUuid) {
        const count = await indexedDbStore.discardProblemMutations(workspaceUuid);
        if (count > 0) logEvent('warn', `Discarded ${count} conflict/rejected mutation(s)`);
        await refreshOutboxCounts(workspaceUuid);
        return count;
    },

    subscribeRealtimeInvalidation(workspaceUuid, onConfigUpdate, onWorkspaceChange) {
        const client = getSupabaseClient();
        if (!client || typeof client.channel !== 'function') return;

        this.unsubscribeRealtime();
        activeWorkspaceUuid = workspaceUuid || activeWorkspaceUuid;

        let channel = client
            .channel(`pl_sync_${workspaceUuid || 'global'}`)
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'subscription_config' }, (payload) => {
                logEvent('info', 'Realtime: subscription policy updated');
                if (onConfigUpdate) onConfigUpdate(payload?.new?.version);
            });

        if (workspaceUuid) {
            channel = channel.on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'sync_changes', filter: `workspace_uuid=eq.${workspaceUuid}` },
                (payload) => {
                    if (onWorkspaceChange) onWorkspaceChange(payload?.new);
                    // Trigger lightweight incremental pull
                    this.runSyncCycle(workspaceUuid).catch(() => {});
                }
            );
        }

        realtimeChannel = channel.subscribe((status) => {
            realtimeConnected = status === 'SUBSCRIBED';
            syncState.realtimeConnected = realtimeConnected;
            if (status === 'SUBSCRIBED') {
                logEvent('ok', 'Realtime channel connected');
            }
            emitStatus();
        });
    },

    unsubscribeRealtime() {
        const client = getSupabaseClient();
        if (realtimeChannel && client) {
            try { client.removeChannel(realtimeChannel); } catch (_) {}
        }
        realtimeChannel = null;
        realtimeConnected = false;
        syncState.realtimeConnected = false;
        emitStatus();
    }
};
