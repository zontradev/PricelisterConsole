// @ts-check
import { getSupabaseClient } from '../../supabase/supabase-config.js';

/**
 * @typedef {import('../../types/publicWorkspace').PublicWorkspacePreview} PublicWorkspacePreview
 * @typedef {import('../../types/publicWorkspace').PublicPlanTierLabel} PublicPlanTierLabel
 * @typedef {import('../../types/publicWorkspace').PublicWorkspaceStatus} PublicWorkspaceStatus
 */

/** @type {Readonly<Record<string, PublicPlanTierLabel>>} */
const PLAN_TIER_LABELS = Object.freeze({
    free: 'Free',
    basic: 'Basic',
    silver: 'Basic',
    small: 'Small Business',
    small_business: 'Small Business',
    platinum: 'Small Business',
    large: 'Large Business',
    large_business: 'Large Business',
    gold: 'Large Business',
    max: 'Max Business',
    max_business: 'Max Business',
    enterprise: 'Max Business'
});

/**
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeLookupKey(raw) {
    if (typeof raw !== 'string') return '';
    return raw
        .trim()
        .replace(/^['"]|['"]$/g, '')
        .replace(/^#\s*/, '')
        .replace(/^ID:\s*/i, '')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .trim()
        .slice(0, 64);
}

/**
 * @param {unknown} rawEmail
 * @returns {string}
 */
export function maskEmail(rawEmail) {
    if (typeof rawEmail !== 'string') return 'Hidden';
    const clean = rawEmail.trim().toLowerCase();
    const at = clean.indexOf('@');
    if (at <= 0 || at >= clean.length - 1) return 'Hidden';
    const local = clean.slice(0, at);
    const domain = clean.slice(at + 1);
    const prefix = local.length <= 2 ? local.charAt(0) : local.slice(0, 2);
    return `${prefix}***@${domain}`;
}

/**
 * @param {unknown} rawUrl
 * @param {string} fallback
 * @returns {string}
 */
function safePublicImageUrl(rawUrl, fallback = '') {
    if (typeof rawUrl !== 'string') return fallback;
    const trimmed = rawUrl.trim();
    if (!trimmed) return fallback;
    if (trimmed.startsWith('/')) return trimmed;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return parsed.href;
        }
    } catch {
        return fallback;
    }
    return fallback;
}

/**
 * @param {unknown} rawPlan
 * @returns {PublicPlanTierLabel}
 */
export function normalizePlanLabel(rawPlan) {
    if (typeof rawPlan !== 'string') return 'Free';
    const key = rawPlan.trim().toLowerCase().replace(/[\s-]+/g, '_');
    return PLAN_TIER_LABELS[key] || 'Free';
}

/**
 * @param {unknown} rawStatus
 * @returns {PublicWorkspaceStatus}
 */
function normalizeStatus(rawStatus) {
    if (typeof rawStatus !== 'string') return 'Active';
    const upper = rawStatus.trim().toUpperCase();
    if (upper === 'PAUSED' || upper === 'INACTIVE') return 'Paused';
    if (upper === 'RESTRICTED' || upper === 'SUSPENDED') return 'Restricted';
    return 'Active';
}

/**
 * Strict allowlist projection: drops ALL backend/internal fields
 * (admin_uid, id, workspaceUuid, tax_id, revoke flags, counts, members, etc.).
 *
 * @param {Record<string, unknown> | null | undefined} row
 * @param {string} fallbackId
 * @returns {Readonly<PublicWorkspacePreview> | null}
 */
export function projectPublicWorkspace(row, fallbackId = '') {
    if (!row || typeof row !== 'object') return null;

    const workspaceId = String(row.workspace_id ?? row.workspaceId ?? fallbackId ?? '').trim();
    if (!workspaceId) return null;

    const name = String(row.name ?? row.trade_name ?? row.tradeName ?? 'PriceLister Workspace').trim() || 'PriceLister Workspace';
    const tagline = String(row.tagline ?? row.description ?? 'Public workspace overview').trim() || 'Public workspace overview';
    const bannerUrl = safePublicImageUrl(row.banner_url ?? row.bannerUrl ?? row.banner, '');
    const logoUrl = safePublicImageUrl(row.logo_url ?? row.logoUrl ?? row.logo, '/Pricelister.png');
    const adminName = String(row.admin_name ?? row.adminName ?? row.creatorName ?? 'Administrator').trim() || 'Administrator';
    const adminEmailMasked = maskEmail(row.admin_email ?? row.adminEmail ?? row.email ?? '');
    const rawCount = Number(row.workers_count ?? row.workersCount ?? row.memberCount ?? 1);
    const membersCount = Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 1;
    const planTierLabel = normalizePlanLabel(row.plan_tier ?? row.planTier ?? row.subscription_tier ?? row.plan ?? 'free');
    const workspaceStatus = normalizeStatus(row.workspace_status ?? row.workspaceStatus ?? 'Active');
    const industry = String(row.industry ?? 'General Trading').trim() || 'General Trading';
    const country = String(row.country ?? row.country_name ?? row.countryName ?? row.originCountry ?? 'Global').trim() || 'Global';

    return Object.freeze({
        workspaceId,
        name,
        tagline,
        bannerUrl,
        logoUrl,
        adminName,
        adminEmailMasked,
        membersCount,
        planTierLabel,
        workspaceStatus,
        industry,
        country
    });
}

/**
 * Column-projected public Supabase lookup (no select('*'), no full-table scans).
 *
 * @param {string} rawKey
 * @returns {Promise<Readonly<PublicWorkspacePreview> | null>}
 */
export async function lookupPublicWorkspaceInSupabase(rawKey) {
    const key = normalizeLookupKey(rawKey);
    if (key.length < 3) return null;

    const client = getSupabaseClient();
    if (!client) return null;

    const PUBLIC_COLUMNS = [
        'workspace_id',
        'name',
        'trade_name',
        'tagline',
        'description',
        'banner_url',
        'logo_url',
        'admin_name',
        'admin_email',
        'workers_count',
        'workspace_status',
        'industry',
        'country',
        'plan_tier'
    ].join(',');

    const variants = Array.from(new Set([key, key.toUpperCase(), key.toLowerCase()]));
    for (const candidate of variants) {
        try {
            const { data, error } = await client
                .from('workspaces')
                .select(PUBLIC_COLUMNS)
                .eq('workspace_id', candidate)
                .limit(1);

            if (!error && Array.isArray(data) && data[0]) {
                return projectPublicWorkspace(/** @type {Record<string, unknown>} */ (data[0]), candidate);
            }
        } catch {
            // Fall through safely to next variant / fallback
        }
    }
    return null;
}
