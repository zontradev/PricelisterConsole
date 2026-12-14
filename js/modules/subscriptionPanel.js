import { supabaseSyncService } from '../services/supabaseSyncService.js';

function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const kb = 1024;
    const mb = kb * 1024;
    const gb = mb * 1024;
    if (bytes >= gb) return `${(bytes / gb).toFixed(2)} GB`;
    if (bytes >= mb) return `${(bytes / mb).toFixed(1)} MB`;
    if (bytes >= kb) return `${(bytes / kb).toFixed(1)} KB`;
    return `${Math.round(bytes)} B`;
}

function formatEntitlementName(key) {
    return key.split('.').map(p => p.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')).join(' / ');
}

function formatMetric(val, unit) {
    if (unit === 'bytes') return formatBytes(Number(val || 0));
    return `${val ?? 0} ${unit || ''}`.trim();
}

export async function renderSubscriptionPanel(container, workspaceId) {
    container.innerHTML = `
        <div class="module-header" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
            <div>
                <h2>Subscription &amp; Entitlement Quotas</h2>
                <p style="color:var(--text-secondary);font-size:0.9rem;">Server-authoritative Web Console plan, usage, and storage limits from Supabase.</p>
            </div>
            <button id="btn-refresh-sub-panel" class="btn btn-outline">Refresh from Server</button>
        </div>
        <div id="sub-panel-body" style="padding:1rem 0;">Loading configuration from Supabase...</div>
    `;

    const bodyEl = container.querySelector('#sub-panel-body');

    const load = async (force = false) => {
        bodyEl.innerHTML = `<div style="padding:1rem;color:var(--text-secondary);">Fetching live entitlements from Supabase...</div>`;
        const { overview, isCached, isUnavailable, error } = await supabaseSyncService.getSubscriptionOverview({
            force,
            workspaceId: workspaceId && workspaceId.includes('-') ? workspaceId : null
        });

        if (isUnavailable || !overview) {
            bodyEl.innerHTML = `
                <div class="card" style="padding:1.25rem;border:1px solid #dc2626;border-radius:14px;">
                    <strong style="color:#dc2626;">Configuration Unavailable</strong>
                    <p style="margin:0.5rem 0 0;color:var(--text-secondary);">${error || 'Could not reach Supabase entitlement service.'}</p>
                </div>`;
            return;
        }

        const entitlements = overview.entitlements || [];
        const plans = overview.catalogPlans || [];

        const cacheBanner = isCached ? `
            <div class="card" style="padding:0.85rem 1rem;margin-bottom:1rem;border:1px solid #d97706;background:rgba(217,119,6,0.08);border-radius:12px;">
                <strong style="color:#b45309;">Cached Entitlements Active</strong> — Showing cached configuration (Config v${overview.configVersion}). Server remains authoritative.
            </div>` : '';

        const statusColor = (st) => {
            if (st === 'available' || st === 'active' || st === 'trialing') return '#15803d';
            if (st === 'limit_reached' || st === 'grace_period') return '#b45309';
            if (st === 'expired' || st === 'canceled') return '#b91c1c';
            return '#64748b';
        };

        const entCards = entitlements.map(item => {
            const v = item.value || {};
            const isBool = v.unit === 'boolean';
            const limitText = v.unlimited ? 'Unlimited' : (v.limit !== null && v.limit !== undefined ? formatMetric(v.limit, v.unit) : 'Unconfigured');
            const usedText = formatMetric(item.used || 0, v.unit);
            const remText = v.unlimited ? 'Unlimited' : (item.remaining !== null && item.remaining !== undefined ? formatMetric(item.remaining, v.unit) : '—');
            const pct = (!v.unlimited && v.limit > 0) ? Math.min(100, Math.round(((item.used || 0) / v.limit) * 100)) : 0;

            return `
                <div class="card" style="padding:1rem;border:1px solid var(--border-color);border-radius:12px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                        <strong style="font-size:0.92rem;">${formatEntitlementName(item.key)}</strong>
                        <span style="font-size:0.72rem;font-weight:700;padding:3px 8px;border-radius:999px;background:${statusColor(item.status)}1A;color:${statusColor(item.status)};">
                            ${(item.status || 'disabled').replace('_', ' ').toUpperCase()}
                        </span>
                    </div>
                    ${!isBool ? `
                        <div style="margin-top:0.55rem;font-size:0.82rem;color:var(--text-secondary);">
                            Used: <strong>${usedText}</strong> &bull; Limit: <strong>${limitText}</strong> &bull; Remaining: <strong>${remText}</strong>
                        </div>
                        ${(!v.unlimited && v.limit > 0) ? `
                            <div style="margin-top:0.5rem;height:6px;background:var(--border-color);border-radius:999px;overflow:hidden;">
                                <div style="width:${pct}%;height:100%;background:${statusColor(item.status)};"></div>
                            </div>
                        ` : ''}
                    ` : ''}
                </div>
            `;
        }).join('');

        const planCards = plans.map(p => `
            <div class="card" style="padding:1rem;border:${p.planCode === overview.planCode ? '2px solid #18181b' : '1px solid var(--border-color)'};border-radius:12px;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <div>
                        <strong>${p.displayName}</strong>
                        <div style="font-size:0.8rem;color:var(--text-secondary);">${p.description || ''}</div>
                    </div>
                    <div style="text-align:right;">
                        <strong>${Number(p.priceAmount) <= 0 ? 'Free' : `${p.currencyCode} ${Number(p.priceAmount).toFixed(2)}/${p.billingInterval}`}</strong>
                        ${p.planCode === overview.planCode ? '<div style="font-size:0.72rem;font-weight:700;">CURRENT PLAN</div>' : ''}
                    </div>
                </div>
            </div>
        `).join('');

        bodyEl.innerHTML = `
            ${cacheBanner}
            <div class="card" style="padding:1.25rem;border:1px solid var(--border-color);border-radius:14px;margin-bottom:1.25rem;">
                <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
                    <div>
                        <div style="font-size:0.75rem;font-weight:700;color:var(--text-secondary);">ACTIVE PLAN (${(overview.platform || 'web').toUpperCase()})</div>
                        <h3 style="margin:0.25rem 0;">${overview.displayName}</h3>
                        <div style="font-size:0.84rem;color:var(--text-secondary);">
                            Billing: ${overview.billingProvider || 'free_default'} &bull; Storage Used: <strong>${formatBytes(overview.storageUsedBytes || 0)}</strong> &bull; Config v${overview.configVersion || 1}
                        </div>
                    </div>
                    <span style="padding:5px 12px;border-radius:999px;font-size:0.78rem;font-weight:700;background:${statusColor(overview.subscriptionStatus)}1A;color:${statusColor(overview.subscriptionStatus)};">
                        ${(overview.subscriptionStatus || 'active').toUpperCase()}
                    </span>
                </div>
            </div>

            <h3 style="margin:0 0 0.75rem;">Entitlements &amp; Resource Quotas</h3>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:0.85rem;margin-bottom:1.5rem;">
                ${entCards || '<p>No entitlements configured.</p>'}
            </div>

            <h3 style="margin:0 0 0.75rem;">Web Console Plan Catalog</h3>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:0.85rem;">
                ${planCards || '<p>No active plans.</p>'}
            </div>
        `;
    };

    container.querySelector('#btn-refresh-sub-panel')?.addEventListener('click', () => load(true));
    await load(true);
}
