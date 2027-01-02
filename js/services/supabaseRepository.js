import { getSupabaseClient, withSupabaseAuthRetry } from '../../supabase/supabase-config.js';

/**
 * Exact Android-Parity Supabase Repository & Server RPC Bridge for PriceLister Web Console.
 * Combines Android's `SupabaseDatabaseRepository.kt` and `WorkspaceServerRepository.kt`.
 *
 * Security Rules:
 * - Every call rides on the verified Firebase ID token via Supabase Third-Party Auth.
 * - Never trusts client-side role or quota flags; Supabase RLS & SECURITY DEFINER RPCs are authoritative.
 * - Uses `.update()` (never `.upsert()`) on `workspaces` to avoid NOT NULL `workspace_id` errors.
 * - Filters soft-deleted rows (`deleted_at IS NULL`).
 */

function cleanError(err, fallback = 'Server request failed') {
    const raw = err?.message || err?.error_description || '';
    if (!raw) return fallback;
    const cleaned = String(raw).replace(/^.*message":"/, '').split('"')[0].trim();
    return cleaned || raw || fallback;
}

function isActiveRow(row) {
    return row && (row.deleted_at === null || row.deleted_at === undefined);
}

// ── COLLECTION ↔ SUPABASE TABLE / ENTITY MAPPING ────────────────────────────────
export const SUPABASE_ENTITY_MAP = {
    Products:          { table: 'products',          entityType: 'product',          keyCol: 'unique_id' },
    Categories:        { table: 'categories',        entityType: 'category',         keyCol: 'unique_id' },
    Invoices:          { table: 'invoices',          entityType: 'invoice',          keyCol: 'unique_id' },
    CustomerInvoices:  { table: 'invoices',          entityType: 'invoice',          keyCol: 'unique_id' },
    BusinessInvoices:  { table: 'invoices',          entityType: 'invoice',          keyCol: 'unique_id' },
    BusinessProfiles:  { table: 'business_profiles', entityType: 'business_profile', keyCol: 'id' },
    Businesses:        { table: 'business_profiles', entityType: 'business_profile', keyCol: 'id' },
    ClientProfiles:    { table: 'client_profiles',   entityType: 'client_profile',   keyCol: 'id' },
    Clients:           { table: 'client_profiles',   entityType: 'client_profile',   keyCol: 'id' },
    Customers:         { table: 'client_profiles',   entityType: 'client_profile',   keyCol: 'id' }
};

export function resolveEntityMapping(collectionName) {
    return SUPABASE_ENTITY_MAP[collectionName] || null;
}

// ── ROW MAPPERS (Supabase snake_case ↔ Web/Android camelCase) ───────────────────
export function mapRowToClient(entityType, row) {
    if (!row || typeof row !== 'object') return null;

    switch (entityType) {
        case 'product': {
            const uid = row.unique_id || row.uniqueId || row.id || '';
            return {
                ...row,
                id: row.unique_id || row.id || uid,
                uniqueId: uid,
                name: row.name || '',
                sizeWeight: row.size_weight ?? row.sizeWeight ?? '',
                quantity: Number(row.quantity ?? 0),
                price: Number(row.price ?? row.price_num ?? 0),
                salePrice: Number(row.sale_price ?? row.salePrice ?? row.sale_price_num ?? 0),
                basePrice: Number(row.base_price ?? row.basePrice ?? row.base_price_num ?? 0),
                mrp: Number(row.mrp ?? row.mrp_num ?? 0),
                mfgDate: row.mfg_date ?? row.mfgDate ?? '',
                expDate: row.exp_date ?? row.expDate ?? '',
                note: row.note ?? '',
                category: row.category || 'Uncategorized',
                upcCode: row.upc_code ?? row.upcCode ?? '',
                labelColor: row.label_color ?? row.labelColor ?? '',
                imageUri: row.image_uri ?? row.imageUri ?? '',
                creatorId: row.creator_id ?? row.creatorId ?? '',
                workspaceId: row.workspace_id ?? row.workspaceId ?? '',
                variations: Array.isArray(row.variations) ? row.variations : [],
                alternative: Array.isArray(row.alternative) ? row.alternative : [],
                isArchive: Boolean(row.is_archive ?? row.isArchive ?? false),
                timestamp: Number(row.timestamp ?? Date.now()),
                updatedTimestamp: Number(row.updated_timestamp ?? row.updatedTimestamp ?? row.timestamp ?? Date.now()),
                recordVersion: Number(row.record_version ?? row.recordVersion ?? 1)
            };
        }

        case 'category': {
            const uid = row.unique_id || row.uniqueId || row.id || '';
            return {
                ...row,
                id: row.unique_id || row.id || uid,
                uniqueId: uid,
                name: row.name || '',
                color: row.color || '#FFFFFF',
                creatorId: row.creator_id ?? row.creatorId ?? '',
                timestamp: Number(row.timestamp ?? Date.now()),
                recordVersion: Number(row.record_version ?? row.recordVersion ?? 1)
            };
        }

        case 'invoice': {
            const uid = row.unique_id || row.uniqueId || row.id || '';
            return {
                ...row,
                id: row.unique_id || row.id || uid,
                uniqueId: uid,
                isBusinessInvoice: Boolean(row.is_business_invoice ?? row.isBusinessInvoice ?? false),
                isArchive: Boolean(row.is_archive ?? row.isArchive ?? false),
                isFinalized: Boolean(row.is_finalized ?? row.isFinalized ?? false),
                invoiceNumber: row.invoice_number ?? row.invoiceNumber ?? '',
                busInvNumber: row.bus_inv_number ?? row.busInvNumber ?? '',
                title: row.title || '',
                customerName: row.customer_name ?? row.customerName ?? '',
                customerNumber: row.customer_number ?? row.customerNumber ?? '',
                items: Array.isArray(row.items) ? row.items : [],
                discountPercent: Number(row.discount_percent ?? row.discountPercent ?? row.discount_percent_num ?? 0),
                additionalCut: Number(row.additional_cut ?? row.additionalCut ?? row.additional_cut_num ?? 0),
                taxPercent: Number(row.tax_percent ?? row.taxPercent ?? row.tax_percent_num ?? 0),
                shippingCost: Number(row.shipping_cost ?? row.shippingCost ?? row.shipping_cost_num ?? 0),
                totalPrice: Number(row.total_price ?? row.totalPrice ?? row.total_price_num ?? 0),
                totalProfit: Number(row.total_profit ?? row.totalProfit ?? row.total_profit_num ?? 0),
                status: row.status || 'Unpaid',
                note: row.note ?? '',
                creatorId: row.creator_id ?? row.creatorId ?? '',
                businessId: row.business_id ?? row.businessId ?? '',
                clientId: row.client_id ?? row.clientId ?? '',
                businessName: row.business_name ?? row.businessName ?? '',
                businessAddress: row.business_address ?? row.businessAddress ?? '',
                businessPhone: row.business_phone ?? row.businessPhone ?? '',
                businessEmail: row.business_email ?? row.businessEmail ?? '',
                clientAddress: row.client_address ?? row.clientAddress ?? '',
                clientPhone: row.client_phone ?? row.clientPhone ?? '',
                clientEmail: row.client_email ?? row.clientEmail ?? '',
                timestamp: Number(row.timestamp ?? Date.now()),
                recordVersion: Number(row.record_version ?? row.recordVersion ?? 1)
            };
        }

        case 'business_profile': {
            const id = row.id || row.unique_id || row.uniqueId || '';
            return {
                ...row,
                id,
                uniqueId: row.unique_id || row.uniqueId || id,
                isPrimary: Boolean(row.is_primary ?? row.isPrimary ?? false),
                name: row.name || '',
                address: row.address || '',
                phone: row.phone || '',
                email: row.email || '',
                imageUri: row.image_uri ?? row.imageUri ?? '',
                status: row.status || 'Active',
                tag: row.tag || '',
                creatorId: row.creator_id ?? row.creatorId ?? '',
                timestamp: Number(row.timestamp ?? Date.now()),
                recordVersion: Number(row.record_version ?? row.recordVersion ?? 1)
            };
        }

        case 'client_profile': {
            const id = row.id || row.unique_id || row.uniqueId || '';
            return {
                ...row,
                id,
                uniqueId: row.unique_id || row.uniqueId || id,
                isClient: Boolean(row.is_client ?? row.isClient ?? false),
                name: row.name || '',
                phone: row.phone || '',
                address: row.address || '',
                email: row.email || '',
                imageUri: row.image_uri ?? row.imageUri ?? '',
                status: row.status || 'Active',
                tag: row.tag || '',
                creatorId: row.creator_id ?? row.creatorId ?? '',
                timestamp: Number(row.timestamp ?? Date.now()),
                recordVersion: Number(row.record_version ?? row.recordVersion ?? 1)
            };
        }

        default:
            return { ...row };
    }
}

export function mapWorkspaceRowToClient(row, role = 'CREATOR_ADMIN', memberRow = null) {
    if (!row) return null;
    const isCreator = role === 'CREATOR_ADMIN' || role === 'CREATOR';
    const isCoAdmin = role === 'CO_ADMIN' || role === 'COADMIN';
    const isPrivileged = isCreator || isCoAdmin;
    const mem = memberRow || {};
    const now = Date.now();
    let isAccessBlocked = false;
    if (!isPrivileged && mem.access_revoked) {
        const start = Number(mem.revoke_start) || 0;
        const end = Number(mem.revoke_end) || Infinity;
        isAccessBlocked = now >= start && now <= end;
    }

    return {
        id: row.admin_uid,
        adminUid: row.admin_uid,
        workspaceUuid: row.id,
        workspaceId: row.workspace_id || '',
        name: row.name || '',
        tradeName: row.trade_name || '',
        industry: row.industry || 'General Trading',
        tagline: row.tagline || '',
        description: row.description || '',
        website: row.website || '',
        taxId: row.tax_id || '',
        phone: row.phone || '',
        supportPhone: row.support_phone || '',
        address: row.address || '',
        country: row.country || '',
        countryName: row.country || '',
        operatedCountry: row.operated_country || row.country || '',
        region: row.region || '',
        email: row.email || '',
        adminEmail: row.admin_email || '',
        adminName: row.admin_name || '',
        adminId: row.admin_id || '',
        role: isCreator ? 'CREATOR_ADMIN' : (mem.role || role),
        roleTag: row.role_tag || mem.role_tag || (isCreator ? 'Administrator' : 'Member'),
        workspaceStatus: row.workspace_status || 'Active',
        createdAt: Number(row.created_at || 0),
        updatedAt: Number(row.updated_at || 0),
        schemaVersion: row.schema_version || '2.0.0',
        isProtected: Boolean(row.is_protected ?? true),
        currencyCode: row.currency_code || 'USD',
        currency: row.currency_symbol || '$',
        currencySymbol: row.currency_symbol || '$',
        logoUrl: row.logo_url || '',
        bannerUrl: row.banner_url || '',
        workersCount: Number(row.workers_count || 0),
        maxMembers: Number(row.max_members || 5),
        adminProductCount: Number(row.admin_product_count || 0),
        adminInvoiceCount: Number(row.admin_invoice_count || 0),
        adminCategoryCount: Number(row.admin_category_count || 0),
        adminBusinessCount: Number(row.admin_business_count || 0),
        adminClientCount: Number(row.admin_client_count || 0),
        cannotSeeCost: isPrivileged ? false : Boolean(mem.cannot_see_cost),
        cannotSeeProfit: isPrivileged ? false : Boolean(mem.cannot_see_profit),
        disableAdd: isPrivileged ? false : Boolean(mem.disable_add),
        disableUpdate: isPrivileged ? false : Boolean(mem.disable_update),
        disableDelete: isPrivileged ? false : Boolean(mem.disable_delete),
        disableDeleteOthers: isPrivileged ? false : Boolean(mem.disable_delete_others ?? mem.disable_delete),
        disableUpdateOthers: isPrivileged ? false : Boolean(mem.disable_update_others ?? mem.disable_update),
        isRestricted: isPrivileged ? false : Boolean(
            mem.is_restricted || mem.cannot_see_cost || mem.cannot_see_profit ||
            mem.disable_add || mem.disable_update || mem.disable_delete
        ),
        accessRevoked: isPrivileged ? false : Boolean(mem.access_revoked),
        revokeStart: isPrivileged ? null : (mem.revoke_start || null),
        revokeEnd: isPrivileged ? null : (mem.revoke_end || null),
        revokeReason: isPrivileged ? null : (mem.revoke_reason || 'Temporary Access Blocked by Workspace Administrator'),
        isAccessBlocked: isPrivileged ? false : isAccessBlocked,
        myAppWorkerId: mem.app_worker_id || (isCreator ? row.admin_id : '')
    };
}

export function mapMemberRowToClient(row) {
    if (!row) return null;
    const now = Date.now();
    const revokeStart = Number(row.revoke_start || 0) || null;
    const revokeEnd = Number(row.revoke_end || 0) || null;
    const isBlocked = Boolean(row.access_revoked) && revokeStart && revokeEnd && now >= revokeStart && now <= revokeEnd;
    const rawRole = String(row.role || (row.is_creator ? 'CREATOR_ADMIN' : 'WORKER')).trim().toUpperCase();
    const roleLabelMap = {
        CREATOR_ADMIN: 'Creator Admin',
        ADMIN: 'Creator Admin',
        CREATOR: 'Creator Admin',
        CO_ADMIN: 'Co-Admin',
        'CO-ADMIN': 'Co-Admin',
        COADMIN: 'Co-Admin',
        WORKER: 'Worker',
        VISITOR: 'Visitor'
    };
    const rawTag = String(row.role_tag || '').trim();
    const displayRoleTag = (!rawTag || rawTag.toUpperCase() === rawRole || rawTag.toUpperCase() === 'CO_ADMIN')
        ? (roleLabelMap[rawRole] || 'Worker')
        : rawTag;
    return {
        id: row.email,
        email: row.email || '',
        name: row.name || '',
        status: row.status || 'Pending',
        workerUid: row.worker_uid || null,
        photoUrl: row.photo_url || '',
        photoURL: row.photo_url || '',
        role: rawRole,
        workspaceRole: Number(row.workspace_role ?? (rawRole === 'CREATOR_ADMIN' ? 1 : ((rawRole === 'CO_ADMIN' || rawRole === 'CO-ADMIN') ? 2 : 3))),
        roleTag: displayRoleTag,
        isCreator: Boolean(row.is_creator),
        canViewProfit: Boolean(row.can_view_profit ?? !row.cannot_see_profit),
        cannotSeeCost: Boolean(row.cannot_see_cost),
        cannotSeeProfit: Boolean(row.cannot_see_profit),
        isRestricted: Boolean(row.is_restricted),
        disableDelete: Boolean(row.disable_delete),
        disableUpdate: Boolean(row.disable_update),
        disableAdd: Boolean(row.disable_add),
        appWorkerId: row.app_worker_id || '',
        productAdded: Number(row.product_added || 0),
        invoiceAdded: Number(row.invoice_added || 0),
        categoryAdded: Number(row.category_added || 0),
        businessAdded: Number(row.business_added || 0),
        clientAdded: Number(row.client_added || 0),
        totalUpdated: Number(row.total_updated || 0),
        totalDeletedCount: Number(row.total_deleted_count || 0),
        addedAt: Number(row.added_at || 0),
        joinedAt: Number(row.joined_at || 0),
        accessRevoked: Boolean(row.access_revoked),
        revokeStart,
        revokeEnd,
        revokeReason: row.revoke_reason || '',
        isAccessBlocked: isBlocked
    };
}

// ── NORMALIZE OUTGOING PAYLOAD FOR `rpc_sync_push` ──────────────────────────────
export function normalizePayloadForPush(entityType, data = {}) {
    const clean = { ...data };
    delete clean.record_version;
    if (entityType === 'product') {
        return {
            uniqueId: String(clean.uniqueId || clean.unique_id || clean.id || ''),
            name: String(clean.name || 'Unnamed').slice(0, 200),
            sizeWeight: String(clean.sizeWeight ?? clean.size_weight ?? ''),
            quantity: Math.max(0, Math.round(Number(clean.quantity ?? 0) || 0)),
            price: Math.max(0, Number(clean.price ?? 0) || 0),
            salePrice: Math.max(0, Number(clean.salePrice ?? clean.sale_price ?? 0) || 0),
            basePrice: Math.max(0, Number(clean.basePrice ?? clean.base_price ?? 0) || 0),
            mrp: Math.max(0, Number(clean.mrp ?? 0) || 0),
            mfgDate: String(clean.mfgDate ?? clean.mfg_date ?? ''),
            expDate: String(clean.expDate ?? clean.exp_date ?? ''),
            note: String(clean.note ?? ''),
            category: String(clean.category || 'Uncategorized'),
            upcCode: String(clean.upcCode ?? clean.upc_code ?? ''),
            labelColor: String(clean.labelColor ?? clean.label_color ?? ''),
            imageUri: clean.imageUri ?? clean.image_uri ?? '',
            creatorId: String(clean.creatorId ?? clean.creator_id ?? ''),
            variations: Array.isArray(clean.variations) ? clean.variations : [],
            alternative: Array.isArray(clean.alternative) ? clean.alternative : [],
            isArchive: Boolean(clean.isArchive ?? clean.is_archive ?? false),
            timestamp: Number(clean.timestamp || Date.now()),
            updatedTimestamp: Number(clean.updatedTimestamp || Date.now())
        };
    }
    if (entityType === 'category') {
        return {
            uniqueId: String(clean.uniqueId || clean.unique_id || clean.id || ''),
            name: String(clean.name || 'Unnamed'),
            color: String(clean.color || '#FFFFFF'),
            creatorId: String(clean.creatorId ?? clean.creator_id ?? ''),
            timestamp: Number(clean.timestamp || Date.now())
        };
    }
    if (entityType === 'invoice') {
        return {
            uniqueId: String(clean.uniqueId || clean.unique_id || clean.id || ''),
            isBusinessInvoice: Boolean(clean.isBusinessInvoice ?? clean.is_business_invoice ?? false),
            isArchive: Boolean(clean.isArchive ?? clean.is_archive ?? false),
            invoiceNumber: String(clean.invoiceNumber ?? clean.invoice_number ?? ''),
            busInvNumber: String(clean.busInvNumber ?? clean.bus_inv_number ?? ''),
            title: String(clean.title ?? ''),
            customerName: String(clean.customerName ?? clean.customer_name ?? ''),
            customerNumber: String(clean.customerNumber ?? clean.customer_number ?? ''),
            items: Array.isArray(clean.items) ? clean.items.slice(0, 500) : [],
            discountPercent: Math.min(100, Math.max(0, Number(clean.discountPercent ?? clean.discount_percent ?? 0) || 0)),
            additionalCut: Math.max(0, Number(clean.additionalCut ?? clean.additional_cut ?? 0) || 0),
            taxPercent: Math.min(100, Math.max(0, Number(clean.taxPercent ?? clean.tax_percent ?? 0) || 0)),
            shippingCost: Math.max(0, Number(clean.shippingCost ?? clean.shipping_cost ?? clean.shippingFee ?? 0) || 0),
            status: String(clean.status || 'Unpaid'),
            note: String(clean.note ?? ''),
            creatorId: String(clean.creatorId ?? clean.creator_id ?? ''),
            businessId: String(clean.businessId ?? clean.business_id ?? ''),
            clientId: String(clean.clientId ?? clean.client_id ?? ''),
            businessName: String(clean.businessName ?? clean.business_name ?? ''),
            businessAddress: String(clean.businessAddress ?? clean.business_address ?? ''),
            businessPhone: String(clean.businessPhone ?? clean.business_phone ?? ''),
            businessEmail: String(clean.businessEmail ?? clean.business_email ?? ''),
            clientAddress: String(clean.clientAddress ?? clean.client_address ?? ''),
            clientPhone: String(clean.clientPhone ?? clean.client_phone ?? ''),
            clientEmail: String(clean.clientEmail ?? clean.client_email ?? ''),
            timestamp: Number(clean.timestamp || Date.now())
        };
    }
    if (entityType === 'business_profile') {
        const id = String(clean.id || clean.uniqueId || clean.unique_id || '');
        return {
            id,
            uniqueId: String(clean.uniqueId || clean.unique_id || id),
            isPrimary: Boolean(clean.isPrimary ?? clean.is_primary ?? false),
            name: String(clean.name || 'Business'),
            address: String(clean.address ?? ''),
            phone: String(clean.phone ?? ''),
            email: String(clean.email ?? ''),
            imageUri: clean.imageUri ?? clean.image_uri ?? '',
            status: String(clean.status || 'Active'),
            tag: String(clean.tag ?? ''),
            creatorId: String(clean.creatorId ?? clean.creator_id ?? ''),
            timestamp: Number(clean.timestamp || Date.now())
        };
    }
    if (entityType === 'client_profile') {
        const id = String(clean.id || clean.uniqueId || clean.unique_id || '');
        return {
            id,
            uniqueId: String(clean.uniqueId || clean.unique_id || id),
            isClient: Boolean(clean.isClient ?? clean.is_client ?? false),
            name: String(clean.name || 'Client'),
            phone: String(clean.phone ?? ''),
            address: String(clean.address ?? ''),
            email: String(clean.email ?? ''),
            imageUri: clean.imageUri ?? clean.image_uri ?? '',
            status: String(clean.status || 'Active'),
            tag: String(clean.tag ?? ''),
            creatorId: String(clean.creatorId ?? clean.creator_id ?? ''),
            timestamp: Number(clean.timestamp || Date.now())
        };
    }
    return clean;
}

// ── SUPABASE REPOSITORY (TABLE + SERVER RPC PARITY) ─────────────────────────────
export const supabaseRepository = {
    // ── CONNECTIONS / WORKSPACES / MEMBERS / INVITES ────────────────────────────
    async fetchConnection(uid) {
        if (!uid) return null;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from('connections').select('*').eq('uid', uid).limit(1)
        );
        if (error) return null;
        return data?.[0] || null;
    },

    async fetchWorkspace(adminUid) {
        if (!adminUid) return null;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from('workspaces').select('*').eq('admin_uid', adminUid).limit(1)
        );
        if (error) return null;
        const row = data?.[0];
        return isActiveRow(row) ? row : null;
    },

    async fetchWorkspaceByUuid(workspaceUuid) {
        if (!workspaceUuid) return null;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from('workspaces').select('*').eq('id', workspaceUuid).limit(1)
        );
        if (error) return null;
        const row = data?.[0];
        return isActiveRow(row) ? row : null;
    },

    async updateWorkspaceFields(adminUid, fields) {
        const { error } = await withSupabaseAuthRetry((c) =>
            c.from('workspaces').update({ ...fields, updated_at: Date.now() }).eq('admin_uid', adminUid)
        );
        if (error) throw new Error(cleanError(error, 'Failed to update workspace'));
        return true;
    },

    async fetchWorkspaceMembers(adminUid) {
        if (!adminUid) return [];
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from('workspace_members').select('*').eq('admin_uid', adminUid)
        );
        if (error) return [];
        return data || [];
    },

    async fetchWorkspaceMember(adminUid, email) {
        if (!adminUid || !email) return null;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from('workspace_members')
                .select('*')
                .eq('admin_uid', adminUid)
                .eq('email', email.trim().toLowerCase())
                .limit(1)
        );
        if (error) return null;
        return data?.[0] || null;
    },

    async updateWorkspaceMemberFields(adminUid, email, fields) {
        const { error } = await withSupabaseAuthRetry((c) =>
            c.from('workspace_members')
                .update(fields)
                .eq('admin_uid', adminUid)
                .eq('email', email.trim().toLowerCase())
        );
        if (error) throw new Error(cleanError(error, 'Failed to update member'));
        return true;
    },

    async deleteWorkspaceMember(adminUid, email) {
        const { error } = await withSupabaseAuthRetry((c) =>
            c.from('workspace_members')
                .delete()
                .eq('admin_uid', adminUid)
                .eq('email', email.trim().toLowerCase())
        );
        if (error) throw new Error(cleanError(error, 'Failed to delete member'));
        return true;
    },

    async fetchInvitesForEmail(workerEmail) {
        if (!workerEmail) return [];
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from('invites')
                .select('*')
                .eq('worker_email', workerEmail.trim().toLowerCase())
                .order('timestamp', { ascending: false })
        );
        if (error) return [];
        return data || [];
    },

    async deleteInvite(inviteId) {
        if (!inviteId) return;
        await withSupabaseAuthRetry((c) =>
            c.from('invites').delete().eq('id', inviteId)
        );
    },

    // ── USERS & SESSIONS ────────────────────────────────────────────────────────
    async fetchUser(uid) {
        if (!uid) return null;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from('users').select('*').eq('uid', uid).limit(1)
        );
        if (error) return null;
        return data?.[0] || null;
    },

    async upsertUser(uid, fields) {
        if (!uid) return null;
        const merged = { uid, updated_at: Date.now(), ...fields };
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from('users').upsert(merged).select().limit(1)
        );
        if (error) throw new Error(cleanError(error, 'Failed to save user profile'));
        return data?.[0] || merged;
    },

    async fetchUserSession(uid) {
        if (!uid) return null;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from('user_sessions').select('*').eq('uid', uid).limit(1)
        );
        if (error) return null;
        return data?.[0] || null;
    },

    async upsertUserSession(uid, fields) {
        if (!uid) return null;
        const merged = { uid, updated_at: Date.now(), ...fields };
        const { error } = await withSupabaseAuthRetry((c) =>
            c.from('user_sessions').upsert(merged)
        );
        if (error) console.warn('[SupabaseRepo] upsertUserSession warning:', error.message);
        return merged;
    },

    // ── ENTITY TABLES (RLS + SOFT DELETE SAFE) ──────────────────────────────────
    async fetchTableRows(table, adminUid) {
        if (!table || !adminUid) return [];
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from(table).select('*').eq('admin_uid', adminUid)
        );
        if (error) {
            console.warn(`[SupabaseRepo] fetchTableRows(${table}) warning:`, error.message);
            return null;
        }
        return (data || []).filter(isActiveRow);
    },

    async fetchTableRowByKey(table, adminUid, keyCol, keyValue) {
        if (!table || !adminUid || !keyValue) return null;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from(table).select('*').eq('admin_uid', adminUid).eq(keyCol, keyValue).limit(1)
        );
        if (error) return null;
        const row = data?.[0];
        return isActiveRow(row) ? row : null;
    },

    async fetchReceiptSettings(adminUid) {
        if (!adminUid) return null;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.from('receipt_settings').select('payload').eq('admin_uid', adminUid).limit(1)
        );
        if (error) return null;
        return data?.[0]?.payload || null;
    },

    async upsertReceiptSettings(adminUid, payload) {
        if (!adminUid) return;
        const { error } = await withSupabaseAuthRetry((c) =>
            c.from('receipt_settings').upsert({
                admin_uid: adminUid,
                payload: payload || {},
                updated_at: Date.now()
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to save receipt settings'));
    },

    // ── SERVER-AUTHORITATIVE RPC BRIDGE (Exact Android Parameter Parity) ────────
    async ensureUserProfile(user) {
        if (!user?.uid) return null;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_ensure_user_profile', {
                p_uid: user.uid,
                p_email: user.email || '',
                p_name: user.displayName || '',
                p_photo_url: user.photoURL || ''
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to ensure user profile'));
        return data;
    },

    async createWorkspace(user, wsData = {}) {
        if (!user?.uid) throw new Error('User not logged in');
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_create_workspace', {
                p_uid: user.uid,
                p_email: user.email || '',
                p_display_name: user.displayName || 'Administrator',
                p_name: wsData.name || '',
                p_trade_name: wsData.tradeName || '',
                p_tagline: wsData.tagline || '',
                p_industry: wsData.industry || 'General Trading',
                p_description: wsData.description || '',
                p_ws_email: wsData.email || user.email || '',
                p_phone: wsData.phone || '',
                p_support_phone: wsData.supportPhone || '',
                p_website: wsData.website || '',
                p_tax_id: wsData.taxId || '',
                p_country: wsData.country || 'Bangladesh',
                p_region: wsData.region || 'Asia',
                p_currency_code: wsData.currencyCode || 'USD',
                p_currency_symbol: wsData.currencySymbol || wsData.currency || '$',
                p_logo_url: wsData.logoUrl || '',
                p_banner_url: wsData.bannerUrl || ''
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to create workspace'));
        return data;
    },

    async sendWorkspaceInvite(callerUser, adminUid, workerEmail) {
        if (!callerUser?.uid) throw new Error('Must be logged in.');
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_send_workspace_invite', {
                p_caller_uid: callerUser.uid,
                p_caller_email: callerUser.email || '',
                p_admin_uid: adminUid,
                p_worker_email: String(workerEmail || '').trim().toLowerCase()
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to send invite'));
        return data;
    },

    async acceptWorkspaceInvite(workerUser, inviteId, adminUid) {
        if (!workerUser?.uid) throw new Error('Must be logged in.');
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_accept_workspace_invite', {
                p_worker_uid: workerUser.uid,
                p_worker_email: workerUser.email || '',
                p_worker_name: workerUser.displayName || '',
                p_photo_url: workerUser.photoURL || '',
                p_invite_id: inviteId || '',
                p_admin_uid: adminUid
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to join workspace'));
        return data;
    },

    async leaveWorkspace(user) {
        if (!user?.uid) throw new Error('Must be logged in.');
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_leave_workspace', {
                p_uid: user.uid,
                p_email: user.email || ''
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to leave workspace'));
        return data;
    },

    async removeWorkspaceMember(callerUser, adminUid, workerEmail) {
        if (!callerUser?.uid) throw new Error('Must be logged in.');
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_remove_workspace_member', {
                p_caller_uid: callerUser.uid,
                p_caller_email: callerUser.email || '',
                p_admin_uid: adminUid,
                p_worker_email: String(workerEmail || '').trim().toLowerCase()
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to remove member'));
        return data;
    },

    async updateMemberPermissions(callerUser, adminUid, email, opts = {}) {
        if (!callerUser?.uid) throw new Error('Must be logged in.');
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_update_member_permissions', {
                p_caller_uid: callerUser.uid,
                p_admin_uid: adminUid,
                p_email: String(email || '').trim().toLowerCase(),
                p_role: opts.role || 'WORKER',
                p_restrict: Boolean(opts.restrict ?? opts.isRestricted),
                p_del: Boolean(opts.del ?? opts.disableDelete),
                p_upd: Boolean(opts.upd ?? opts.disableUpdate),
                p_add: Boolean(opts.add ?? opts.disableAdd),
                p_access_revoked: Boolean(opts.accessRevoked),
                p_revoke_reason: String(opts.revokeReason || '')
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to update member permissions'));
        return data;
    },

    async claimWorkerSession(user, deviceId, deviceName, restrictions = {}) {
        if (!user?.uid) throw new Error('Must be logged in.');
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_claim_worker_session', {
                p_uid: user.uid,
                p_email: user.email || '',
                p_device_id: deviceId || 'web_console',
                p_device_name: deviceName || 'PriceLister Web Console',
                p_is_restricted: Boolean(restrictions.isRestricted),
                p_disable_delete: Boolean(restrictions.disableDelete),
                p_disable_update: Boolean(restrictions.disableUpdate),
                p_disable_add: Boolean(restrictions.disableAdd)
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to claim worker session'));
        return data;
    },

    async verifyWorkspaceDeleteIdentity(adminUid, user) {
        if (!user?.uid) {
            return {
                verified: false,
                code: 'UNAUTHENTICATED',
                reason: 'Server could not verify your login identity. Deletion is paused.'
            };
        }
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_verify_workspace_delete_identity', {
                p_admin_uid: adminUid,
                p_caller_uid: user.uid,
                p_caller_email: (user.email || '').toLowerCase()
            })
        );
        if (error) {
            const msg = cleanError(error, 'Supabase verification failed. Deletion is paused.');
            // If the pre-flight RPC has not been installed yet, fall back to verifying workspace row directly
            if (/rpc_verify_workspace_delete_identity|does not exist|could not find the function/i.test(msg)) {
                const ws = await supabaseRepository.fetchWorkspace(adminUid);
                if (!ws) {
                    return { verified: false, code: 'WORKSPACE_NOT_FOUND', reason: 'Workspace record not found on Supabase. Deletion is paused.' };
                }
                const uidOk = ws.admin_uid === user.uid;
                const emailOk = !ws.admin_email || ws.admin_email.toLowerCase() === (user.email || '').toLowerCase();
                if (!uidOk || !emailOk) {
                    return { verified: false, code: 'ADMIN_REQUIRED', reason: 'Forbidden: Account UID/email does not match workspace Admin on Supabase.' };
                }
                const members = await supabaseRepository.fetchWorkspaceMembers(adminUid);
                const others = (members || []).filter((m) => {
                    const mEmail = (m.email || '').toLowerCase();
                    return m.worker_uid !== user.uid && mEmail !== (user.email || '').toLowerCase();
                });
                if (others.length > 0) {
                    return {
                        verified: false,
                        code: 'MEMBERS_REMAINING',
                        member_count: others.length,
                        reason: `Cannot delete workspace. ${others.length} active member(s) remain connected.`
                    };
                }
                return { verified: true, code: 'VERIFIED_FALLBACK', member_count: 0, reason: 'Admin identity and member count (0) verified.' };
            }
            return { verified: false, code: 'VERIFICATION_ERROR', reason: msg };
        }
        return data || { verified: false, code: 'EMPTY_RESPONSE', reason: 'Supabase did not return verification status. Deletion is paused.' };
    },

    async shiftWorkspacePlan(adminUid, planCode) {
        if (!adminUid || !planCode) {
            throw new Error('Workspace ID and plan code are required.');
        }
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_shift_workspace_plan', {
                p_admin_uid: adminUid,
                p_plan_code: String(planCode).trim().toLowerCase()
            })
        );
        if (error) {
            throw new Error(cleanError(error, 'Server plan shift failed. Make sure rpc_shift_workspace_plan is installed in Supabase.'));
        }
        if (!data || data.success !== true) {
            throw new Error(data?.message || 'Server rejected workspace plan change.');
        }
        return data;
    },

    async deleteWorkspace(user, forceDelete = false) {
        if (!user?.uid) throw new Error('Not authenticated');
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_delete_workspace', {
                p_uid: user.uid,
                p_force_delete: Boolean(forceDelete)
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to delete workspace'));
        return data;
    },

    async calculateAndSyncDashboard(adminUid) {
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_calculate_and_sync_dashboard', {
                p_admin_uid: adminUid
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to sync dashboard summary'));
        return data;
    },

    async checkIsPlatformAdmin() {
        const client = getSupabaseClient();
        if (!client) return false;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('is_platform_admin', { p_uid: null })
        );
        if (error) return false;
        return !!data;
    },

    async getPendingActivationEvent() {
        const client = getSupabaseClient();
        if (!client) return null;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_get_pending_activation_event')
        );
        if (error || !data) return null;
        return data;
    },

    async ackActivationEvent(eventId) {
        if (!eventId) return false;
        const client = getSupabaseClient();
        if (!client) return false;
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_ack_activation_event', { p_event_id: eventId })
        );
        return !error && Boolean(data?.ok);
    },

    // ── SERVER-CACHED EXECUTIVE OVERVIEW & 250-ROW WINDOWED PAGINATION ──────────
    async getExecutiveOverview({ workspaceUuid = null, period = '30d', channel = 'all', forceRefresh = false } = {}) {
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_get_executive_overview', {
                p_workspace_id: workspaceUuid || null,
                p_period: String(period || '30d').toLowerCase(),
                p_channel: String(channel || 'all').toLowerCase(),
                p_force_refresh: Boolean(forceRefresh)
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to load executive overview'));
        return data;
    },

    async fetchProductsWindow({
        workspaceUuid = null,
        limit = 250,
        offset = 0,
        search = '',
        category = '',
        stockFilter = 'all',
        sort = 'newest'
    } = {}) {
        const safeLimit = Math.min(250, Math.max(1, Number(limit) || 250));
        const safeOffset = Math.max(0, Number(offset) || 0);
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_list_products_window', {
                p_workspace_id: workspaceUuid || null,
                p_limit: safeLimit,
                p_offset: safeOffset,
                p_search: String(search || ''),
                p_category: String(category || ''),
                p_stock_filter: String(stockFilter || 'all'),
                p_sort: String(sort || 'newest')
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to load products window'));
        return {
            authorized: data?.authorized !== false,
            items: Array.isArray(data?.items) ? data.items.map((r) => ({ ...mapRowToClient('product', r), _windowSummary: true })) : [],
            totalCount: Number(data?.totalCount || 0),
            limit: safeLimit,
            offset: safeOffset,
            hasMore: Boolean(data?.hasMore),
            nextOffset: Number(data?.nextOffset || (safeOffset + safeLimit))
        };
    },

    async fetchInvoicesWindow({
        workspaceUuid = null,
        limit = 250,
        offset = 0,
        channel = 'all',
        status = 'all',
        search = '',
        sort = 'newest',
        dateFromMs = 0,
        dateToMs = 0
    } = {}) {
        const safeLimit = Math.min(250, Math.max(1, Number(limit) || 250));
        const safeOffset = Math.max(0, Number(offset) || 0);
        const { data, error } = await withSupabaseAuthRetry((c) =>
            c.rpc('rpc_list_invoices_window', {
                p_workspace_id: workspaceUuid || null,
                p_limit: safeLimit,
                p_offset: safeOffset,
                p_channel: String(channel || 'all'),
                p_status: String(status || 'all'),
                p_search: String(search || ''),
                p_sort: String(sort || 'newest'),
                p_date_from_ms: Number(dateFromMs || 0),
                p_date_to_ms: Number(dateToMs || 0)
            })
        );
        if (error) throw new Error(cleanError(error, 'Failed to load invoices window'));
        return {
            authorized: data?.authorized !== false,
            items: Array.isArray(data?.items) ? data.items.map((r) => ({ ...mapRowToClient('invoice', r), _windowSummary: true })) : [],
            totalCount: Number(data?.totalCount || 0),
            limit: safeLimit,
            offset: safeOffset,
            hasMore: Boolean(data?.hasMore),
            nextOffset: Number(data?.nextOffset || (safeOffset + safeLimit))
        };
    }
};
