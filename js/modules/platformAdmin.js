import { getSupabaseClient } from '../../supabase/supabase-config.js';
import { showAlert } from '../alert-handler.js';

export async function renderPlatformAdmin(container) {
    container.innerHTML = `
        <div class="module-header" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
            <div>
                <h2>Platform Subscription Administration</h2>
                <p style="color:var(--text-secondary);font-size:0.9rem;">Server-controlled Mobile &amp; Web plan catalogs, limits, feature gates, subscribers &amp; audit history.</p>
            </div>
            <button id="pa-reload-btn" class="btn btn-outline">Reload Catalog</button>
        </div>
        <div id="pa-root" style="padding:1rem 0;">Verifying Platform Admin privileges on Supabase...</div>
    `;

    const root = container.querySelector('#pa-root');
    const client = getSupabaseClient();
    if (!client) {
        root.innerHTML = `<div class="card" style="padding:1rem;">Supabase client not initialized.</div>`;
        return;
    }

    let selectedPlatform = 'mobile';
    let selectedPlanId = null;
    let catalog = { plans: [], auditLogs: [], configVersion: 1 };
    let subscribers = [];

    const renderView = () => {
        const filteredPlans = (catalog.plans || []).filter(p => p.platform === selectedPlatform);
        if (!filteredPlans.some(p => p.id === selectedPlanId)) {
            selectedPlanId = filteredPlans[0]?.id || null;
        }
        const activePlan = filteredPlans.find(p => p.id === selectedPlanId);

        const planTabs = filteredPlans.map(p => `
            <button class="btn ${p.id === selectedPlanId ? 'btn-primary' : 'btn-outline'} pa-plan-tab" data-plan-id="${p.id}" style="text-align:left;display:flex;justify-content:space-between;gap:10px;width:100%;">
                <span><strong>${p.displayName}</strong> <small>(${p.planCode})</small></span>
                <span>${p.currencyCode} ${Number(p.priceAmount).toFixed(2)} &bull; ${p.subscriberCount || 0} subs</span>
            </button>
        `).join('');

        const entRows = (activePlan?.entitlements || []).map(ent => {
            const v = ent.value || {};
            return `
                <tr data-ent-key="${ent.key}">
                    <td style="padding:8px;border-bottom:1px solid var(--border-color);font-weight:600;">${ent.key}</td>
                    <td style="padding:8px;border-bottom:1px solid var(--border-color);">
                        <input type="checkbox" class="pa-ent-enabled" ${v.enabled ? 'checked' : ''} />
                    </td>
                    <td style="padding:8px;border-bottom:1px solid var(--border-color);">
                        <input type="checkbox" class="pa-ent-unlimited" ${v.unlimited ? 'checked' : ''} />
                    </td>
                    <td style="padding:8px;border-bottom:1px solid var(--border-color);">
                        <input type="number" step="any" class="pa-ent-limit" value="${v.limit ?? ''}" placeholder="null" style="width:110px;padding:4px 6px;" />
                    </td>
                    <td style="padding:8px;border-bottom:1px solid var(--border-color);">
                        <select class="pa-ent-unit" style="padding:4px 6px;">
                            ${['records', 'members', 'workspaces', 'bytes', 'files', 'requests', 'days', 'boolean'].map(u =>
                                `<option value="${u}" ${v.unit === u ? 'selected' : ''}>${u}</option>`
                            ).join('')}
                        </select>
                    </td>
                    <td style="padding:8px;border-bottom:1px solid var(--border-color);">
                        <button class="btn btn-outline pa-save-ent-btn" style="padding:4px 10px;font-size:0.78rem;">Save</button>
                    </td>
                </tr>
            `;
        }).join('');

        const subRows = (subscribers || []).slice(0, 25).map(s => `
            <tr>
                <td style="padding:6px 8px;border-bottom:1px solid var(--border-color);">${s.workspaceName || s.userEmail || s.userUid}</td>
                <td style="padding:6px 8px;border-bottom:1px solid var(--border-color);">${s.platform}</td>
                <td style="padding:6px 8px;border-bottom:1px solid var(--border-color);">${s.displayName} (${s.planCode})</td>
                <td style="padding:6px 8px;border-bottom:1px solid var(--border-color);">${s.status}</td>
                <td style="padding:6px 8px;border-bottom:1px solid var(--border-color);">${s.billingProvider}</td>
            </tr>
        `).join('');

        const auditRows = (catalog.auditLogs || []).slice(0, 20).map(a => `
            <tr>
                <td style="padding:6px 8px;border-bottom:1px solid var(--border-color);">${new Date(a.createdAt).toLocaleString()}</td>
                <td style="padding:6px 8px;border-bottom:1px solid var(--border-color);">${a.action}</td>
                <td style="padding:6px 8px;border-bottom:1px solid var(--border-color);">${a.entitlementKey || 'Plan Metadata'}</td>
                <td style="padding:6px 8px;border-bottom:1px solid var(--border-color);font-size:0.76rem;">${JSON.stringify(a.newValue || {})}</td>
            </tr>
        `).join('');

        root.innerHTML = `
            <div class="card" style="padding:1rem;border:1px solid var(--border-color);border-radius:14px;margin-bottom:1rem;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
                <div style="display:flex;gap:8px;align-items:center;">
                    <strong>Platform Catalog:</strong>
                    ${['mobile', 'web', 'desktop'].map(pl => `
                        <button class="btn ${selectedPlatform === pl ? 'btn-primary' : 'btn-outline'} pa-platform-btn" data-platform="${pl}">
                            ${pl.toUpperCase()}
                        </button>
                    `).join('')}
                </div>
                <div style="font-size:0.85rem;color:var(--text-secondary);">
                    Global Config Version: <strong>v${catalog.configVersion || 1}</strong> &bull; Live Instant Rollout Enabled
                </div>
            </div>

            <div style="display:grid;grid-template-columns:300px 1fr;gap:1rem;align-items:start;">
                <div class="card" style="padding:1rem;border:1px solid var(--border-color);border-radius:14px;display:flex;flex-direction:column;gap:8px;">
                    <h4 style="margin:0 0 6px;">${selectedPlatform.toUpperCase()} Plans</h4>
                    ${planTabs}
                    <hr style="margin:8px 0;border-color:var(--border-color);" />
                    <form id="pa-new-plan-form" style="display:flex;flex-direction:column;gap:6px;">
                        <strong style="font-size:0.82rem;">Create / Add Plan</strong>
                        <input id="pa-np-code" placeholder="plan_code (e.g. enterprise)" required style="padding:6px;" />
                        <input id="pa-np-name" placeholder="Display Name" required style="padding:6px;" />
                        <input id="pa-np-price" type="number" step="0.01" placeholder="Price Amount" value="0" style="padding:6px;" />
                        <button type="submit" class="btn btn-outline">Create Plan</button>
                    </form>
                </div>

                <div style="display:flex;flex-direction:column;gap:1rem;">
                    ${activePlan ? `
                        <div class="card" style="padding:1rem;border:1px solid var(--border-color);border-radius:14px;">
                            <h4 style="margin:0 0 10px;">Edit Plan: ${activePlan.displayName} (${activePlan.planCode})</h4>
                            <form id="pa-edit-plan-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;align-items:end;">
                                <label>Display Name<input id="pa-ep-name" value="${activePlan.displayName || ''}" style="width:100%;padding:6px;" /></label>
                                <label>Price Amount<input id="pa-ep-price" type="number" step="0.01" value="${activePlan.priceAmount ?? 0}" style="width:100%;padding:6px;" /></label>
                                <label>Interval
                                    <select id="pa-ep-interval" style="width:100%;padding:6px;">
                                        ${['free', 'month', 'year', 'lifetime'].map(iv => `<option value="${iv}" ${activePlan.billingInterval === iv ? 'selected' : ''}>${iv}</option>`).join('')}
                                    </select>
                                </label>
                                <label>Sort Order<input id="pa-ep-sort" type="number" value="${activePlan.sortOrder ?? 0}" style="width:100%;padding:6px;" /></label>
                                <label><input id="pa-ep-active" type="checkbox" ${activePlan.isActive ? 'checked' : ''} /> Active</label>
                                <label><input id="pa-ep-archived" type="checkbox" ${activePlan.isArchived ? 'checked' : ''} /> Archived</label>
                                <label style="grid-column:1 / -1;">Description<input id="pa-ep-desc" value="${activePlan.description || ''}" style="width:100%;padding:6px;" /></label>
                                <button type="submit" class="btn btn-primary">Save Plan Changes</button>
                            </form>
                        </div>

                        <div class="card" style="padding:1rem;border:1px solid var(--border-color);border-radius:14px;overflow:auto;">
                            <h4 style="margin:0 0 10px;">Entitlement &amp; Quota Editor</h4>
                            <table style="width:100%;border-collapse:collapse;font-size:0.85rem;">
                                <thead>
                                    <tr style="text-align:left;background:var(--surface-50);">
                                        <th style="padding:8px;">Entitlement Key</th>
                                        <th style="padding:8px;">Enabled</th>
                                        <th style="padding:8px;">Unlimited</th>
                                        <th style="padding:8px;">Limit</th>
                                        <th style="padding:8px;">Unit</th>
                                        <th style="padding:8px;">Action</th>
                                    </tr>
                                </thead>
                                <tbody>${entRows}</tbody>
                            </table>
                            <form id="pa-add-ent-form" style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
                                <input id="pa-ae-key" placeholder="New entitlement key (e.g. pos.terminals_max)" style="flex:1;min-width:200px;padding:6px;" required />
                                <input id="pa-ae-limit" type="number" placeholder="Limit" style="width:110px;padding:6px;" />
                                <button type="submit" class="btn btn-outline">Add Entitlement</button>
                            </form>
                        </div>
                    ` : '<div class="card" style="padding:1rem;">Select a plan on the left.</div>'}

                    <div class="card" style="padding:1rem;border:1px solid var(--border-color);border-radius:14px;overflow:auto;">
                        <h4 style="margin:0 0 8px;">Active Subscribers</h4>
                        <table style="width:100%;border-collapse:collapse;font-size:0.82rem;">
                            <thead><tr style="text-align:left;"><th>Workspace / User</th><th>Platform</th><th>Plan</th><th>Status</th><th>Provider</th></tr></thead>
                            <tbody>${subRows || '<tr><td colspan="5">No subscribers yet.</td></tr>'}</tbody>
                        </table>
                    </div>

                    <div class="card" style="padding:1rem;border:1px solid var(--border-color);border-radius:14px;overflow:auto;">
                        <h4 style="margin:0 0 8px;">Subscription Configuration Audit Log</h4>
                        <table style="width:100%;border-collapse:collapse;font-size:0.8rem;">
                            <thead><tr style="text-align:left;"><th>Time</th><th>Action</th><th>Entitlement</th><th>New Value</th></tr></thead>
                            <tbody>${auditRows || '<tr><td colspan="4">No audit entries yet.</td></tr>'}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;

        root.querySelectorAll('.pa-platform-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                selectedPlatform = btn.dataset.platform;
                selectedPlanId = null;
                renderView();
            });
        });

        root.querySelectorAll('.pa-plan-tab').forEach(btn => {
            btn.addEventListener('click', () => {
                selectedPlanId = btn.dataset.planId;
                renderView();
            });
        });

        root.querySelector('#pa-edit-plan-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!confirm('Save plan configuration changes to Supabase? Changes take effect immediately for all clients.')) return;
            const { error } = await client.rpc('rpc_admin_upsert_plan', {
                p_plan_id: activePlan.id,
                p_platform: activePlan.platform,
                p_plan_code: activePlan.planCode,
                p_display_name: root.querySelector('#pa-ep-name').value,
                p_description: root.querySelector('#pa-ep-desc').value,
                p_is_active: root.querySelector('#pa-ep-active').checked,
                p_is_archived: root.querySelector('#pa-ep-archived').checked,
                p_sort_order: parseInt(root.querySelector('#pa-ep-sort').value || '0', 10),
                p_billing_interval: root.querySelector('#pa-ep-interval').value,
                p_currency_code: activePlan.currencyCode || 'USD',
                p_price_amount: parseFloat(root.querySelector('#pa-ep-price').value || '0')
            });
            if (error) {
                showAlert?.error ? showAlert.error(error.message) : alert(error.message);
                return;
            }
            await loadAll();
        });

        root.querySelector('#pa-new-plan-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const { error } = await client.rpc('rpc_admin_upsert_plan', {
                p_plan_id: null,
                p_platform: selectedPlatform,
                p_plan_code: root.querySelector('#pa-np-code').value,
                p_display_name: root.querySelector('#pa-np-name').value,
                p_description: '',
                p_is_active: false,
                p_is_archived: false,
                p_sort_order: filteredPlans.length + 1,
                p_billing_interval: 'month',
                p_currency_code: 'USD',
                p_price_amount: parseFloat(root.querySelector('#pa-np-price').value || '0')
            });
            if (error) return alert(error.message);
            await loadAll();
        });

        root.querySelectorAll('.pa-save-ent-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                const tr = btn.closest('tr');
                const key = tr.dataset.entKey;
                const enabled = tr.querySelector('.pa-ent-enabled').checked;
                const unlimited = tr.querySelector('.pa-ent-unlimited').checked;
                const rawLimit = tr.querySelector('.pa-ent-limit').value;
                const limit = rawLimit === '' ? null : Number(rawLimit);
                const unit = tr.querySelector('.pa-ent-unit').value;

                if (!confirm(`Apply entitlement "${key}" (${unlimited ? 'Unlimited' : (limit ?? 'Unconfigured')})? Existing customer data will always be preserved.`)) {
                    return;
                }

                const { error } = await client.rpc('rpc_admin_upsert_entitlement', {
                    p_plan_id: activePlan.id,
                    p_entitlement_key: key,
                    p_enabled: enabled,
                    p_limit: limit,
                    p_unit: unit,
                    p_unlimited: unlimited,
                    p_reset_period: key === 'api.requests_per_minute' ? 'minute' : null
                });
                if (error) return alert(error.message);
                await loadAll();
            });
        });

        root.querySelector('#pa-add-ent-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const key = root.querySelector('#pa-ae-key').value.trim();
            const rawLim = root.querySelector('#pa-ae-limit').value;
            const { error } = await client.rpc('rpc_admin_upsert_entitlement', {
                p_plan_id: activePlan.id,
                p_entitlement_key: key,
                p_enabled: true,
                p_limit: rawLim === '' ? null : Number(rawLim),
                p_unit: 'records',
                p_unlimited: false,
                p_reset_period: null
            });
            if (error) return alert(error.message);
            await loadAll();
        });
    };

    const loadAll = async () => {
        const { data, error } = await client.rpc('rpc_admin_list_subscription_catalog');
        if (error) {
            root.innerHTML = `
                <div class="card" style="padding:1.25rem;border:1px solid #dc2626;border-radius:14px;">
                    <strong style="color:#dc2626;">Access Denied — Platform Admin Only</strong>
                    <p style="margin:0.5rem 0 0;color:var(--text-secondary);">Your Firebase UID is not authorized in <code>public.platform_admins</code>. Ordinary workspace owners cannot edit global plans.</p>
                </div>`;
            return;
        }
        catalog = data || { plans: [], auditLogs: [], configVersion: 1 };
        const { data: subs } = await client.rpc('rpc_admin_list_subscribers', { p_limit: 50 });
        subscribers = subs || [];
        renderView();
    };

    container.querySelector('#pa-reload-btn')?.addEventListener('click', loadAll);
    await loadAll();
}
