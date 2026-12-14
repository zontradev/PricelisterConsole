import { getSupabaseClient } from '../../supabase/supabase-config.js';
import { indexedDbStore } from './indexedDbStore.js';

const CACHE_TTL_MS = 300_000;
let syncRunning = false;
let realtimeChannel = null;

export const supabaseSyncService = {
    async ensureUserProfile(firebaseUser) {
        const client = getSupabaseClient();
        if (!client || !firebaseUser) return null;
        const { data, error } = await client.rpc('rpc_ensure_user_profile', {
            p_uid: firebaseUser.uid,
            p_email: firebaseUser.email || '',
            p_name: firebaseUser.displayName || '',
            p_photo_url: firebaseUser.photoURL || ''
        });
        if (error) {
            console.warn('[Sync] ensureUserProfile failed:', error.message);
            return null;
        }
        return data;
    },

    async checkIsPlatformAdmin() {
        const client = getSupabaseClient();
        if (!client) return false;
        const { data, error } = await client.rpc('is_platform_admin', { p_uid: null });
        if (error) return false;
        return !!data;
    },

    async getSubscriptionOverview({ force = false, workspaceId = null, expectedConfigVersion = null } = {}) {
        const client = getSupabaseClient();
        const cached = await indexedDbStore.getEntitlementCache('web', workspaceId || 'none').catch(() => null);
        const now = Date.now();
        const isStale = !cached || (now - (cached.cachedAt || 0)) > CACHE_TTL_MS;
        const versionOutdated = expectedConfigVersion && (!cached?.overview || expectedConfigVersion > (cached.overview.configVersion || 0));

        if (!force && cached?.overview && !isStale && !versionOutdated) {
            return { overview: cached.overview, isCached: true, isUnavailable: false, error: null };
        }

        if (!client) {
            return {
                overview: cached?.overview || null,
                isCached: !!cached?.overview,
                isUnavailable: !cached?.overview,
                error: 'Supabase client not initialized'
            };
        }

        const { data, error } = await client.rpc('rpc_get_subscription_overview', {
            p_platform: 'web',
            p_workspace_id: workspaceId || null
        });

        if (error || !data) {
            return {
                overview: cached?.overview || null,
                isCached: !!cached?.overview,
                isUnavailable: !cached?.overview,
                error: error?.message || 'Subscription configuration unavailable'
            };
        }

        await indexedDbStore.saveEntitlementCache('web', workspaceId || 'none', data).catch(() => {});
        return { overview: data, isCached: false, isUnavailable: false, error: null };
    },

    async enqueueAndSync(workspaceUuid, entityType, entityId, operationType, payload, baseVersion = null) {
        const mutationId = await indexedDbStore.putEntityAndMutation(
            workspaceUuid, entityType, entityId, operationType, payload, baseVersion
        );
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            this.runSyncCycle(workspaceUuid).catch(() => {});
        }
        return mutationId;
    },

    async runSyncCycle(workspaceUuid) {
        if (syncRunning || !workspaceUuid) return null;
        const client = getSupabaseClient();
        if (!client) return null;

        syncRunning = true;
        try {
            let pushed = 0;
            let conflicts = 0;
            let rejected = 0;

            while (true) {
                const batch = await indexedDbStore.getPendingMutations(50);
                if (!batch.length) break;

                const { data, error } = await client.rpc('rpc_sync_push', {
                    p_platform: 'web',
                    p_workspace_id: workspaceUuid,
                    p_mutations: batch.map(m => ({
                        mutationId: m.mutationId,
                        entityType: m.entityType,
                        entityId: m.entityId,
                        operationType: m.operationType,
                        baseVersion: m.baseVersion,
                        payload: m.payload
                    }))
                });

                if (error || !data || data.authorized === false) break;

                for (const res of (data.results || [])) {
                    if (res.status === 'APPLIED') {
                        await indexedDbStore.updateMutationStatus(res.mutationId, 'SYNCED', '');
                        pushed++;
                    } else if (res.status === 'CONFLICT') {
                        await indexedDbStore.updateMutationStatus(res.mutationId, 'CONFLICT', res.errorMessage || 'Version conflict');
                        conflicts++;
                    } else {
                        await indexedDbStore.updateMutationStatus(res.mutationId, 'REJECTED', res.errorMessage || 'Rejected by server');
                        rejected++;
                    }
                }
                if (batch.length < 50) break;
            }

            let state = await indexedDbStore.getSyncState(workspaceUuid);
            let pulled = 0;
            let keepPulling = true;
            while (keepPulling) {
                const { data: pullRes, error: pullErr } = await client.rpc('rpc_sync_pull', {
                    p_workspace_id: workspaceUuid,
                    p_since_seq: state.lastChangeSeq || 0,
                    p_limit: 200,
                    p_platform: 'web'
                });
                if (pullErr || !pullRes || pullRes.authorized === false) break;
                if (pullRes.requiresFullResync) {
                    state.lastChangeSeq = 0;
                    await indexedDbStore.saveSyncState(state);
                    break;
                }
                const changes = pullRes.changes || [];
                await indexedDbStore.applyPulledEntities(workspaceUuid, changes);
                pulled += changes.length;
                state = {
                    workspaceId: workspaceUuid,
                    lastChangeSeq: pullRes.nextSeq || state.lastChangeSeq || 0,
                    configVersion: pullRes.configVersion || state.configVersion || 1,
                    lastSyncedAt: Date.now()
                };
                await indexedDbStore.saveSyncState(state);
                keepPulling = !!pullRes.hasMore && changes.length > 0;

                if (pullRes.configVersion) {
                    await this.getSubscriptionOverview({
                        force: false,
                        workspaceId: workspaceUuid,
                        expectedConfigVersion: pullRes.configVersion
                    });
                }
            }

            return { pushed, pulled, conflicts, rejected, configVersion: state.configVersion };
        } finally {
            syncRunning = false;
        }
    },

    subscribeRealtimeInvalidation(workspaceUuid, onConfigUpdate, onWorkspaceChange) {
        const client = getSupabaseClient();
        if (!client || typeof client.channel !== 'function') return;
        if (realtimeChannel) {
            try { client.removeChannel(realtimeChannel); } catch (_) {}
        }
        realtimeChannel = client
            .channel(`pl_sync_${workspaceUuid || 'global'}`)
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'subscription_config' }, (payload) => {
                if (onConfigUpdate) onConfigUpdate(payload?.new?.version);
            });

        if (workspaceUuid) {
            realtimeChannel = realtimeChannel.on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'sync_changes', filter: `workspace_uuid=eq.${workspaceUuid}` },
                (payload) => {
                    if (onWorkspaceChange) onWorkspaceChange(payload?.new);
                }
            );
        }

        realtimeChannel.subscribe();
    }
};
