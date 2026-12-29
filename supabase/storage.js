import { getSupabaseClient, forceRefreshSupabaseSession, isAuthTokenError } from './supabase-config.js';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
const ALLOWED_MIME_TYPES = new Set([
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/svg+xml'
]);

const BUCKET_NAME = 'product_images';

/**
 * Helper to convert browser File/Blob to optimized Base64 Data URL (offline fallback).
 */
export const fileToDataUrl = (file) => {
    return new Promise((resolve, reject) => {
        if (!file) return resolve('');
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(file);
    });
};

/**
 * Sanitize path segment to prevent path traversal in Supabase Storage.
 */
function sanitizeSegment(seg, fallback = 'default') {
    const clean = String(seg || fallback).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    return clean || fallback;
}

/**
 * RLS-Authenticated Supabase Storage Service.
 * Uses the active Firebase JWT via `getSupabaseClient()`, validates MIME/size,
 * registers storage usage on the server, and falls back gracefully when offline.
 */
export const storageService = {
    fileToDataUrl,

    validateImageFile: (file, maxBytes = MAX_UPLOAD_BYTES) => {
        if (!file) return { valid: false, reason: 'No file selected' };
        if (typeof file.size === 'number' && file.size > maxBytes) {
            return { valid: false, reason: `Image exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit.` };
        }
        const mime = (file.type || '').toLowerCase();
        if (mime && !ALLOWED_MIME_TYPES.has(mime)) {
            return { valid: false, reason: `Unsupported image type: ${mime}` };
        }
        return { valid: true, reason: '' };
    },

    uploadImage: async (file, workspaceDocUid = 'default', prefix = 'asset') => {
        if (!file) return '';

        const validation = storageService.validateImageFile(file);
        if (!validation.valid) {
            throw new Error(validation.reason);
        }

        let ext = 'jpg';
        if (file.name && file.name.includes('.')) {
            const rawExt = file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '');
            if (rawExt) ext = rawExt;
        } else if (file.type) {
            ext = file.type.split('/')[1] || 'jpg';
            if (ext === 'svg+xml') ext = 'svg';
            if (ext === 'jpeg') ext = 'jpg';
        }

        const mimeType = file.type || (
            ext === 'png' ? 'image/png' :
            ext === 'svg' ? 'image/svg+xml' :
            ext === 'webp' ? 'image/webp' :
            ext === 'gif' ? 'image/gif' :
            'image/jpeg'
        );

        const client = getSupabaseClient();
        if (client && client.storage) {
            const safeWs = sanitizeSegment(workspaceDocUid, 'default');
            const safePrefix = sanitizeSegment(prefix, 'asset');
            const randPart = (typeof crypto !== 'undefined' && crypto.randomUUID)
                ? crypto.randomUUID().slice(0, 8)
                : Math.random().toString(36).substring(2, 10);
            const fileName = `${safePrefix}_${Date.now()}_${randPart}.${ext}`;
            const filePath = `${safeWs}/${fileName}`;

            const doUpload = async () => client.storage
                .from(BUCKET_NAME)
                .upload(filePath, file, {
                    cacheControl: '3600',
                    upsert: false,
                    contentType: mimeType
                });

            try {
                let { error } = await doUpload();
                if (error && isAuthTokenError(error)) {
                    const refreshed = await forceRefreshSupabaseSession();
                    if (refreshed) {
                        ({ error } = await doUpload());
                    }
                }

                if (!error) {
                    // Best-effort server quota accounting
                    try {
                        const wsUuid = (typeof window !== 'undefined' && window.__activeWorkspace?.workspaceUuid) || null;
                        if (wsUuid) {
                            await client.rpc('rpc_register_storage_upload', {
                                p_workspace_id: wsUuid,
                                p_object_path: filePath,
                                p_file_bytes: Number(file.size || 0),
                                p_mime_type: mimeType
                            });
                        }
                    } catch (_) {}

                    const { data: publicUrlData } = client.storage
                        .from(BUCKET_NAME)
                        .getPublicUrl(filePath);

                    if (publicUrlData && publicUrlData.publicUrl) {
                        return publicUrlData.publicUrl;
                    }
                } else {
                    console.warn('[Storage] Supabase upload returned error, using local fallback:', error.message);
                }
            } catch (err) {
                console.warn('[Storage] Supabase upload exception, falling back to data URL:', err?.message || err);
            }
        }

        // Resilient offline fallback
        return await fileToDataUrl(file);
    },

    deleteImage: async (url) => {
        const client = getSupabaseClient();
        if (!client || !client.storage || !url || url.startsWith('data:')) return;
        try {
            const marker = `/${BUCKET_NAME}/`;
            const idx = url.indexOf(marker);
            if (idx === -1) return;
            const filePath = decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
            if (!filePath || filePath.includes('..')) return;

            let { error } = await client.storage.from(BUCKET_NAME).remove([filePath]);
            if (error && isAuthTokenError(error)) {
                const refreshed = await forceRefreshSupabaseSession();
                if (refreshed) {
                    ({ error } = await client.storage.from(BUCKET_NAME).remove([filePath]));
                }
            }
            if (error) {
                console.warn('[Storage] Delete error:', error.message);
            }
        } catch (e) {
            console.warn('[Storage] Failed to delete image:', e?.message || e);
        }
    },

    deleteWorkspaceAssets: async (workspaceDocUid) => {
        const client = getSupabaseClient();
        if (!client || !client.storage || !workspaceDocUid) return;
        const safeWs = sanitizeSegment(workspaceDocUid, '');
        if (!safeWs) return;
        try {
            const { data: files, error: listErr } = await client.storage
                .from(BUCKET_NAME)
                .list(safeWs);
            if (listErr) {
                console.warn('[Storage] Could not list workspace assets:', listErr.message);
                return;
            }
            if (files && files.length > 0) {
                const paths = files.map(f => `${safeWs}/${f.name}`);
                const { error: removeErr } = await client.storage
                    .from(BUCKET_NAME)
                    .remove(paths);
                if (removeErr) {
                    console.warn('[Storage] Could not delete workspace assets:', removeErr.message);
                }
            }
        } catch (e) {
            console.warn('[Storage] deleteWorkspaceAssets error:', e?.message || e);
        }
    }
};
