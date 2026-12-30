import { getSupabaseClient } from '../../supabase/supabase-config.js';
import { showAlert } from '../alert-handler.js';

/**
 * Plan Control — Strictly restricted to authorized administrators.
 * Non-admin users are silently redirected without revealing this screen exists.
 */

const FRIENDLY_LABELS = {
    'products.max_count': 'Products',
    'invoices.max_count': 'Invoices',
    'members.max_count': 'Workspace Members',
    'workspaces.max_count': 'Workspaces',
    'storage.max_bytes': 'Cloud Storage',
    'uploads.max_file_bytes': 'Upload File Size',
    'uploads.max_count': 'Monthly Uploads',
    'reports.advanced': 'Advanced Reports',
    'reports.export': 'Data Export',
    'features.barcode': 'Barcode Tools',
    'features.finance_tracker': 'Finance Tracker',
    'features.cloud_backup': 'Cloud Backup',
    'features.bulk_operations': 'Bulk Actions',
    'api.requests_per_minute': 'Request Allowance',
    'backup.retention_days': 'Backup History'
};

function friendlyLabel(key) {
    if (FRIENDLY_LABELS[key]) return FRIENDLY_LABELS[key];
    return String(key || '')
        .split('.')
        .map((part) => part.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '))
        .join(' ');
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export async function renderPlatformAdmin(container) {
    const client = getSupabaseClient();
    if (!client) {
        window.location.hash = '#/overview';
        return;
    }

    container.innerHTML = `
        <div style="max-width:1160px;display:flex;flex-direction:column;gap:16px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;padding-bottom:12px;border-bottom:1px solid var(--border-color,#e4e4e7);">
                <div>
                    <h2 style="margin:0;font-size:20px;font-weight:800;letter-spacing:-0.02em;color:var(--text-primary,#09090b);">Plan Control</h2>
                    <p style="margin:4px 0 0;color:var(--text-secondary,#64748b);font-size:13px;">Manage subscription models, limits, and active accounts.</p>
                </div>
                <div style="display:flex;gap:8px;">
                    <a href="#/subscription" class="btn btn-outline" style="text-decoration:none;">Usage and Limit</a>
                    <button type="button" id="pa-reload-btn" class="btn btn-outline">Refresh</button>
                </div>
            </div>
            <div id="pa-root" style="font-size:13px;color:var(--text-secondary,#64748b);">Loading plans...</div>
        </div>
    `;

    const root = container.querySelector('#pa-root');
    let selectedPlatform = 'web';
    let selectedPlanId = null;
    let catalog = { plans: [], auditLogs: [] };
    let subscribers = [];

    const renderView = () => {
        const filteredPlans = (catalog.plans || []).filter((p) => p.platform === selectedPlatform);
        if (!filteredPlans.some((p) => p.id === selectedPlanId)) {
            selectedPlanId = filteredPlans[0]?.id || null;
        }
        const activePlan = filteredPlans.find((p) => p.id === selectedPlanId);

        const planTabs = filteredPlans.map((p) => `
            <button type="button" class="btn ${p.id === selectedPlanId ? 'btn-primary' : 'btn-outline'} pa-plan-tab" data-plan-id="${p.id}" style="text-align:left;display:flex;justify-content:space-between;gap:10px;width:100%;">
                <span><strong>${escapeHtml(p.displayName)}</strong></span>
                <span>${Number(p.priceAmount) <= 0 ? 'Free' : `${escapeHtml(p.currencyCode)} ${Number(p.priceAmount).toFixed(2)}`}</span>
            </button>
        `).join('');

        const entRows = (activePlan?.entitlements || []).map((ent) => {
            const v = ent.value || {};
            return `
                <tr data-ent-key="${escapeHtml(ent.key)}">
                    <td style="padding:10px 8px;border-bottom:1px solid var(--border-color);font-weight:600;">${escapeHtml(friendlyLabel(ent.key))}</td>
                    <td style="padding:10px 8px;border-bottom:1px solid var(--border-color);">
                        <input type="checkbox" class="pa-ent-enabled" ${v.enabled ? 'checked' : ''} />
                    </td>
                    <td style="padding:10px 8px;border-bottom:1px solid var(--border-color);">
                        <input type="checkbox" class="pa-ent-unlimited" ${v.unlimited ? 'checked' : ''} />
                    </td>
                    <td style="padding:10px 8px;border-bottom:1px solid var(--border-color);">
                        <input type="number" step="any" class="pa-ent-limit" value="${v.limit ?? ''}" placeholder="Not set" style="width:110px;padding:5px 8px;border:1px solid var(--border-color);border-radius:6px;" />
                    </td>
                    <td style="padding:10px 8px;border-bottom:1px solid var(--border-color);">
                        <select class="pa-ent-unit" style="padding:5px 8px;border:1px solid var(--border-color);border-radius:6px;">
                            ${['records', 'members', 'workspaces', 'bytes', 'files', 'requests', 'days', 'boolean'].map((u) =>
                                `<option value="${u}" ${v.unit === u ? 'selected' : ''}>${u.charAt(0).toUpperCase() + u.slice(1)}</option>`
                            ).join('')}
                        </select>
                    </td>
                    <td style="padding:10px 8px;border-bottom:1px solid var(--border-color);">
                        <button type="button" class="btn btn-outline pa-save-ent-btn" style="padding:4px 10px;font-size:0.78rem;">Save</button>
                    </td>
                </tr>
            `;
        }).join('');

        const subRows = (subscribers || []).slice(0, 25).map((s) => `
            <tr>
                <td style="padding:8px;border-bottom:1px solid var(--border-color);">${escapeHtml(s.workspaceName || s.userEmail || 'Account')}</td>
                <td style="padding:8px;border-bottom:1px solid var(--border-color);">${escapeHtml(String(s.platform || '').toUpperCase())}</td>
                <td style="padding:8px;border-bottom:1px solid var(--border-color);">${escapeHtml(s.displayName)}</td>
                <td style="padding:8px;border-bottom:1px solid var(--border-color);">${escapeHtml(s.status)}</td>
            </tr>
        `).join('');

        const auditRows = (catalog.auditLogs || []).slice(0, 15).map((a) => `
            <tr>
                <td style="padding:8px;border-bottom:1px solid var(--border-color);">${escapeHtml(new Date(a.createdAt).toLocaleString())}</td>
                <td style="padding:8px;border-bottom:1px solid var(--border-color);">${escapeHtml(friendlyLabel(a.action))}</td>
                <td style="padding:8px;border-bottom:1px solid var(--border-color);">${escapeHtml(a.entitlementKey ? friendlyLabel(a.entitlementKey) : 'Plan Details')}</td>
            </tr>
        `).join('');

        root.innerHTML = `
            <div class="card" style="padding:14px 16px;border:1px solid var(--border-color);border-radius:12px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
                <div style="display:flex;gap:8px;align-items:center;">
                    <strong style="font-size:13px;">Catalog:</strong>
                    ${['web', 'mobile', 'desktop'].map((pl) => `
                        <button type="button" class="btn ${selectedPlatform === pl ? 'btn-primary' : 'btn-outline'} pa-platform-btn" data-platform="${pl}">
                            ${pl.charAt(0).toUpperCase() + pl.slice(1)}
                        </button>
                    `).join('')}
                </div>
                <span style="font-size:12px;color:var(--text-secondary,#64748b);">Updates apply immediately for all users.</span>
            </div>

            <div style="display:grid;grid-template-columns:minmax(240px,280px) 1fr;gap:14px;align-items:start;">
                <div class="card" style="padding:14px;border:1px solid var(--border-color);border-radius:12px;display:flex;flex-direction:column;gap:8px;">
                    <h4 style="margin:0 0 4px;font-size:13px;">${selectedPlatform.charAt(0).toUpperCase() + selectedPlatform.slice(1)} Models</h4>
                    ${planTabs || '<div style="font-size:12px;color:var(--text-secondary);">No plans found.</div>'}
                    <hr style="margin:8px 0;border-color:var(--border-color);" />
                    <form id="pa-new-plan-form" style="display:flex;flex-direction:column;gap:6px;">
                        <strong style="font-size:12px;">Add New Model</strong>
                        <input id="pa-np-code" placeholder="Model code" required style="padding:6px 8px;border:1px solid var(--border-color);border-radius:6px;" />
                        <input id="pa-np-name" placeholder="Display Name" required style="padding:6px 8px;border:1px solid var(--border-color);border-radius:6px;" />
                        <input id="pa-np-price" type="number" step="0.01" placeholder="Price" value="0" style="padding:6px 8px;border:1px solid var(--border-color);border-radius:6px;" />
                        <button type="submit" class="btn btn-outline">Add Model</button>
                    </form>
                </div>

                <div style="display:flex;flex-direction:column;gap:14px;">
                    ${activePlan ? `
                        <div class="card" style="padding:16px;border:1px solid var(--border-color);border-radius:12px;">
                            <h4 style="margin:0 0 10px;font-size:14px;">${escapeHtml(activePlan.displayName)} Details</h4>
                            <form id="pa-edit-plan-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;align-items:end;">
                                <label style="font-size:12px;">Name<input id="pa-ep-name" value="${escapeHtml(activePlan.displayName || '')}" style="width:100%;padding:6px 8px;margin-top:4px;border:1px solid var(--border-color);border-radius:6px;" /></label>
                                <label style="font-size:12px;">Price<input id="pa-ep-price" type="number" step="0.01" value="${activePlan.priceAmount ?? 0}" style="width:100%;padding:6px 8px;margin-top:4px;border:1px solid var(--border-color);border-radius:6px;" /></label>
                                <label style="font-size:12px;">Billing Cycle
                                    <select id="pa-ep-interval" style="width:100%;padding:6px 8px;margin-top:4px;border:1px solid var(--border-color);border-radius:6px;">
                                        ${['free', 'month', 'year', 'lifetime'].map((iv) => `<option value="${iv}" ${activePlan.billingInterval === iv ? 'selected' : ''}>${iv.charAt(0).toUpperCase() + iv.slice(1)}</option>`).join('')}
                                    </select>
                                </label>
                                <label style="font-size:12px;">Order<input id="pa-ep-sort" type="number" value="${activePlan.sortOrder ?? 0}" style="width:100%;padding:6px 8px;margin-top:4px;border:1px solid var(--border-color);border-radius:6px;" /></label>
                                <label style="font-size:12px;display:flex;gap:6px;align-items:center;"><input id="pa-ep-active" type="checkbox" ${activePlan.isActive ? 'checked' : ''} /> Active</label>
                                <label style="font-size:12px;display:flex;gap:6px;align-items:center;"><input id="pa-ep-archived" type="checkbox" ${activePlan.isArchived ? 'checked' : ''} /> Archived</label>
                                <label style="grid-column:1 / -1;font-size:12px;">Description<input id="pa-ep-desc" value="${escapeHtml(activePlan.description || '')}" style="width:100%;padding:6px 8px;margin-top:4px;border:1px solid var(--border-color);border-radius:6px;" /></label>
                                <button type="submit" class="btn btn-primary">Save Changes</button>
                            </form>
                        </div>

                        <div class="card" style="padding:16px;border:1px solid var(--border-color);border-radius:12px;overflow:auto;">
                            <h4 style="margin:0 0 10px;font-size:14px;">Usage and Limit Rules</h4>
                            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                                <thead>
                                    <tr style="text-align:left;background:var(--surface-50);">
                                        <th style="padding:8px;">Item</th>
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
                                <input id="pa-ae-key" placeholder="New limit key" style="flex:1;min-width:200px;padding:6px 8px;border:1px solid var(--border-color);border-radius:6px;" required />
                                <input id="pa-ae-limit" type="number" placeholder="Limit" style="width:110px;padding:6px 8px;border:1px solid var(--border-color);border-radius:6px;" />
                                <button type="submit" class="btn btn-outline">Add Rule</button>
                            </form>
                        </div>
                    ` : '<div class="card" style="padding:16px;">Select a plan model on the left.</div>'}

                    <div class="card" style="padding:16px;border:1px solid var(--border-color);border-radius:12px;overflow:auto;">
                        <h4 style="margin:0 0 8px;font-size:14px;">Active Accounts</h4>
                        <table style="width:100%;border-collapse:collapse;font-size:12px;">
                            <thead><tr style="text-align:left;"><th>Workspace or User</th><th>Platform</th><th>Plan</th><th>Status</th></tr></thead>
                            <tbody>${subRows || '<tr><td colspan="4" style="padding:8px;color:var(--text-secondary);">No active accounts yet.</td></tr>'}</tbody>
                        </table>
                    </div>

                    <div class="card" style="padding:16px;border:1px solid var(--border-color);border-radius:12px;overflow:auto;">
                        <h4 style="margin:0 0 8px;font-size:14px;">Recent Changes</h4>
                        <table style="width:100%;border-collapse:collapse;font-size:12px;">
                            <thead><tr style="text-align:left;"><th>Time</th><th>Change</th><th>Target</th></tr></thead>
                            <tbody>${auditRows || '<tr><td colspan="3" style="padding:8px;color:var(--text-secondary);">No recent changes.</td></tr>'}</tbody>
                        </table>
                    </div>
                </div>
            </div>
        `;

        root.querySelectorAll('.pa-platform-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                selectedPlatform = btn.dataset.platform;
                selectedPlanId = null;
                renderView();
            });
        });

        root.querySelectorAll('.pa-plan-tab').forEach((btn) => {
            btn.addEventListener('click', () => {
                selectedPlanId = btn.dataset.planId;
                renderView();
            });
        });

        root.querySelector('#pa-edit-plan-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!confirm('Save plan changes? Updates take effect immediately.')) return;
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

        root.querySelectorAll('.pa-save-ent-btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const tr = btn.closest('tr');
                const key = tr.dataset.entKey;
                const enabled = tr.querySelector('.pa-ent-enabled').checked;
                const unlimited = tr.querySelector('.pa-ent-unlimited').checked;
                const rawLimit = tr.querySelector('.pa-ent-limit').value;
                const limit = rawLimit === '' ? null : Number(rawLimit);
                const unit = tr.querySelector('.pa-ent-unit').value;

                if (!confirm(`Save rule for "${friendlyLabel(key)}"? Existing user data is always preserved.`)) {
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
            window.location.hash = '#/overview';
            return;
        }
        catalog = data || { plans: [], auditLogs: [] };
        const { data: subs } = await client.rpc('rpc_admin_list_subscribers', { p_limit: 50 });
        subscribers = subs || [];
        renderView();
    };

    container.querySelector('#pa-reload-btn')?.addEventListener('click', loadAll);
    await loadAll();
}
