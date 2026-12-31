/**
 * PriceLister Web Console — Nested Cubes Catalog Layout
 * Ported from Android `NestedCubesEngine.kt` & `NestedCubesView.kt`.
 *
 * Modes:
 * - nested_cubes: Bento rhythm with a featured 2x2 hero item, 2x2 nested folder mosaics, and singles
 * - mini_grids:   Uniform mosaic folder cubes for grouped products and clean singles
 * - all_in_one:   All items packed cleanly by cluster without hero span
 *
 * Groupings:
 * - smart:    Prefix-based smart clusters + singles (Android default bento seed)
 * - alpha:    Name (A-Z) sections with nested similar-prefix sub-folders
 * - category: Grouped cleanly by category
 */

import { escapeHtml, sanitizeAssetUrl } from '../utils/security.js';

const STYLE_ID = 'pl-nested-cubes-styles';
const MODE_KEY = 'pl_nested_cubes_mode';
const GROUP_KEY = 'pl_nested_cubes_group';
const ZOOM_KEY = 'pl_nested_cubes_zoom';
const CUSTOM_KEY = 'pl_nested_cubes_custom_nodes';

const PASTEL_PALETTE = [
    '#E8F1FA', '#E9F5EC', '#FFF4E3', '#F6ECF4',
    '#E4F4F5', '#FBF5DE', '#FCE9EC', '#EEF2E1'
];

function hashSeed(str) {
    let h = 0;
    const s = String(str || 'p');
    for (let i = 0; i < s.length; i++) {
        h = ((h << 5) - h) + s.charCodeAt(i);
        h |= 0;
    }
    return Math.abs(h);
}

function getPastelBg(product) {
    const seed = product?.uniqueId || product?.id || product?.name || 'p';
    return PASTEL_PALETTE[hashSeed(seed) % PASTEL_PALETTE.length];
}

function getProductKey(product) {
    return String(product?.uniqueId || product?.id || '');
}

function resolveCategoryName(catValue, categoriesList = []) {
    if (!catValue) return 'General';
    const hit = categoriesList.find(
        (c) => c && (c.uniqueId === catValue || c.id === catValue || c.name === catValue)
    );
    return hit?.name || String(catValue);
}

function clusterBySimilarPrefix(products) {
    const byToken = new Map();
    const singletons = [];

    for (const p of products) {
        const clean = String(p?.name || '').trim();
        const firstToken = clean
            .split(/[\s\-_/,]+/)
            .find((tok) => tok.length >= 3);
        const norm = firstToken ? firstToken.replace(/[^A-Za-z0-9]/g, '').toLowerCase() : '';
        if (norm) {
            if (!byToken.has(norm)) byToken.set(norm, []);
            byToken.get(norm).push(p);
        } else {
            singletons.push(p);
        }
    }

    const clusters = [];
    for (const [token, items] of byToken.entries()) {
        if (items.length >= 2) {
            const label = token.charAt(0).toUpperCase() + token.slice(1);
            items.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
            clusters.push({ title: label, items, isFolder: true });
        } else {
            singletons.push(...items);
        }
    }

    for (const s of singletons) {
        clusters.push({ title: String(s?.name || 'Product'), items: [s], isFolder: false });
    }
    return clusters;
}

function buildInitialBentoNodes(products) {
    const clusters = clusterBySimilarPrefix(products);
    const singles = clusters.filter((c) => !c.isFolder);
    const folders = clusters
        .filter((c) => c.isFolder)
        .sort((a, b) => b.items.length - a.items.length);

    const nodes = [];
    let singleIdx = 0;
    let folderIdx = 0;

    if (singles.length > 0) {
        nodes.push({
            id: `hero_${getProductKey(singles[0].items[0])}`,
            title: singles[0].title,
            items: singles[0].items,
            isFolder: false,
            isHero: true
        });
        singleIdx = 1;
    }

    while (singleIdx < singles.length || folderIdx < folders.length) {
        for (let k = 0; k < 2 && singleIdx < singles.length; k++) {
            const s = singles[singleIdx++];
            nodes.push({
                id: `s_${getProductKey(s.items[0])}`,
                title: s.title,
                items: s.items,
                isFolder: false,
                isHero: false
            });
        }
        if (folderIdx < folders.length) {
            const f = folders[folderIdx++];
            nodes.push({
                id: `f_${f.title.toLowerCase().replace(/\s+/g, '_')}_${folderIdx}`,
                title: f.title,
                items: f.items,
                isFolder: true,
                isHero: false
            });
        }
    }
    return nodes;
}

function buildSections(products, groupMode, categoriesList) {
    if (!products.length) return [];

    if (groupMode === 'alpha') {
        const sorted = [...products].sort((a, b) =>
            String(a?.name || '').localeCompare(String(b?.name || ''))
        );
        const byLetter = new Map();
        for (const p of sorted) {
            const ch = String(p?.name || '').trim().charAt(0).toUpperCase();
            const letter = ch >= 'A' && ch <= 'Z' ? ch : '#';
            if (!byLetter.has(letter)) byLetter.set(letter, []);
            byLetter.get(letter).push(p);
        }
        const keys = [...byLetter.keys()].sort((a, b) => {
            if (a === '#') return 1;
            if (b === '#') return -1;
            return a.localeCompare(b);
        });
        return keys.map((letter) => {
            const items = byLetter.get(letter);
            const clusters = clusterBySimilarPrefix(items);
            const nodes = clusters.map((c, idx) => ({
                id: `alpha_${letter}_${idx}`,
                title: c.title,
                items: c.items,
                isFolder: c.isFolder,
                isHero: false
            }));
            const folderCount = nodes.filter((n) => n.isFolder).length;
            return {
                id: `alpha_${letter}`,
                title: letter,
                subtitle: folderCount > 0 ? `${items.length} items • ${folderCount} groups` : `${items.length} items`,
                nodes
            };
        });
    }

    if (groupMode === 'category') {
        const byCat = new Map();
        for (const p of products) {
            const cat = resolveCategoryName(p?.category, categoriesList);
            if (!byCat.has(cat)) byCat.set(cat, []);
            byCat.get(cat).push(p);
        }
        const entries = [...byCat.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        return entries.map(([catName, items], idx) => {
            const clusters = clusterBySimilarPrefix(items);
            const nodes = clusters.map((c, cIdx) => ({
                id: `cat_${idx}_${cIdx}`,
                title: c.title,
                items: c.items,
                isFolder: c.isFolder,
                isHero: false
            }));
            const folderCount = nodes.filter((n) => n.isFolder).length;
            return {
                id: `cat_${idx}`,
                title: catName,
                subtitle: folderCount > 0 ? `${items.length} items • ${folderCount} groups` : `${items.length} items`,
                nodes
            };
        });
    }

    const smartNodes = buildInitialBentoNodes(products);
    const folderCount = smartNodes.filter((n) => n.isFolder).length;
    return [{
        id: 'smart_root',
        title: 'Smart Cubes',
        subtitle: `${products.length} items • ${folderCount} nested group${folderCount === 1 ? '' : 's'}`,
        nodes: smartNodes
    }];
}

function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .nc-wrap {
            display: flex;
            flex-direction: column;
            gap: 1.1rem;
            width: 100%;
            box-sizing: border-box;
        }
        .nc-toolbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.75rem;
            flex-wrap: wrap;
        }
        .nc-strip {
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
            padding: 3px;
            border-radius: 11px;
            background: #F4F5F6;
            border: 1px solid #e4e6e9;
            overflow-x: auto;
            max-width: 100%;
            scrollbar-width: none;
        }
        .nc-strip::-webkit-scrollbar { display: none; }
        .nc-pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            height: 30px;
            padding: 0 11px;
            border-radius: 8px;
            border: 1px solid transparent;
            background: transparent;
            color: #52525b;
            font-size: 0.74rem;
            font-weight: 600;
            white-space: nowrap;
            cursor: pointer;
            transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
        }
        .nc-pill:hover { color: #09090b; }
        .nc-pill.active {
            background: #ffffff;
            border-color: #cbd5e1;
            color: #09090b;
            font-weight: 700;
        }
        .nc-divider {
            width: 1px;
            height: 18px;
            background: #d4d4d8;
            flex-shrink: 0;
            margin: 0 2px;
        }
        .nc-zoom-ctrl {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            font-size: 0.72rem;
            font-weight: 700;
            color: #64748b;
            padding: 4px 10px;
            border-radius: 9px;
            background: #F4F5F6;
            border: 1px solid #e4e6e9;
        }
        .nc-zoom-ctrl input[type="range"] {
            width: 82px;
            accent-color: #3f3f46;
            cursor: pointer;
        }
        .nc-section {
            display: flex;
            flex-direction: column;
            gap: 0.7rem;
        }
        .nc-section-head {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 0.6rem;
            padding: 0 2px;
        }
        .nc-section-title {
            font-size: 0.92rem;
            font-weight: 800;
            color: var(--text-primary, #09090b);
            letter-spacing: -0.015em;
        }
        .nc-section-sub {
            font-size: 0.74rem;
            font-weight: 600;
            color: #64748b;
        }
        .nc-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(var(--nc-cell, 152px), 1fr));
            gap: 12px;
            grid-auto-flow: dense;
        }
        .nc-grid.is-mini {
            grid-template-columns: repeat(auto-fill, minmax(var(--nc-mini-cell, 128px), 1fr));
            gap: 10px;
        }
        .nc-tile {
            position: relative;
            border-radius: 16px;
            border: 1px solid #e4e6e9;
            background: #ffffff;
            padding: 10px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            cursor: pointer;
            text-align: left;
            overflow: hidden;
            transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.18s ease, box-shadow 0.18s ease;
            box-sizing: border-box;
        }
        .nc-tile:hover {
            transform: translateY(-2px);
            border-color: #cbd5e1;
            box-shadow: 0 10px 24px rgba(15, 23, 42, 0.06);
        }
        .nc-tile.is-selected {
            border-color: #cbd5e1;
            background: #F4F5F6;
            box-shadow: inset 0 0 0 1.5px #3f3f46;
        }
        .nc-tile.is-hero {
            grid-column: span 2;
            grid-row: span 2;
            padding: 14px;
            background: linear-gradient(160deg, #ffffff 0%, #F4F5F6 100%);
        }
        .nc-media {
            position: relative;
            width: 100%;
            aspect-ratio: 1 / 1;
            border-radius: 11px;
            overflow: hidden;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .nc-media img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .nc-mosaic {
            width: 100%;
            aspect-ratio: 1 / 1;
            border-radius: 12px;
            padding: 6px;
            background: #F4F5F6;
            border: 1px solid #e6e8ec;
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            grid-template-rows: repeat(2, minmax(0, 1fr));
            gap: 5px;
            box-sizing: border-box;
        }
        .nc-mosaic-cell {
            border-radius: 7px;
            overflow: hidden;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 0.72rem;
            font-weight: 800;
            color: #334155;
        }
        .nc-mosaic-cell img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .nc-initial {
            font-size: 1.55rem;
            font-weight: 800;
            color: #334155;
            letter-spacing: -0.03em;
        }
        .nc-tile.is-hero .nc-initial {
            font-size: 3rem;
        }
        .nc-chk-wrap {
            position: absolute;
            top: 8px;
            left: 8px;
            z-index: 3;
            background: rgba(255, 255, 255, 0.9);
            border-radius: 6px;
            padding: 3px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            border: 1px solid rgba(15, 23, 42, 0.12);
        }
        .nc-count-badge {
            position: absolute;
            top: 8px;
            right: 8px;
            z-index: 3;
            padding: 2px 7px;
            border-radius: 999px;
            background: #ffffff;
            border: 1px solid #cbd5e1;
            color: #09090b;
            font-size: 0.66rem;
            font-weight: 800;
        }
        .nc-meta {
            display: flex;
            flex-direction: column;
            gap: 2px;
            min-width: 0;
        }
        .nc-title {
            font-size: 0.8rem;
            font-weight: 700;
            color: #09090b;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .nc-tile.is-hero .nc-title {
            font-size: 1.05rem;
            white-space: normal;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
        }
        .nc-sub-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            font-size: 0.72rem;
            color: #64748b;
            font-weight: 600;
        }
        .nc-price {
            font-weight: 800;
            color: #09090b;
            font-size: 0.78rem;
            font-variant-numeric: tabular-nums;
        }
        .nc-tile.is-hero .nc-price {
            font-size: 1.15rem;
        }
        .nc-stock-low { color: #b45309; }
        .nc-stock-out { color: #dc2626; }
        .nc-stock-ok { color: #059669; }

        /* Expanded Nested Folder Modal */
        .nc-modal-backdrop {
            position: fixed;
            inset: 0;
            z-index: 100040;
            background: rgba(15, 23, 42, 0.44);
            backdrop-filter: blur(6px);
            -webkit-backdrop-filter: blur(6px);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 1rem;
        }
        .nc-modal {
            width: min(94vw, 760px);
            max-height: 84vh;
            background: #ffffff;
            border: 1px solid #e4e6e9;
            border-radius: 20px;
            box-shadow: 0 28px 70px rgba(15, 23, 42, 0.22);
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        .nc-modal-head {
            padding: 1rem 1.25rem;
            background: #F4F5F6;
            border-bottom: 1px solid #e4e6e9;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.75rem;
        }
        .nc-modal-title {
            font-size: 1.05rem;
            font-weight: 800;
            color: #09090b;
        }
        .nc-modal-sub {
            font-size: 0.75rem;
            color: #64748b;
            font-weight: 600;
            margin-top: 2px;
        }
        .nc-modal-close {
            width: 34px;
            height: 34px;
            border-radius: 9px;
            border: 1px solid #cbd5e1;
            background: #ffffff;
            color: #09090b;
            cursor: pointer;
            font-size: 1.15rem;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .nc-modal-body {
            padding: 1.1rem 1.25rem 1.25rem;
            overflow-y: auto;
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
            gap: 10px;
        }
        @media (max-width: 640px) {
            .nc-grid {
                grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
                gap: 9px;
            }
            .nc-tile.is-hero {
                grid-column: span 2;
                grid-row: span 1;
            }
            .nc-zoom-ctrl { display: none; }
        }
        /* Move / Organize Mode Styles */
        .nc-right-controls {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }
        .nc-move-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            height: 34px;
            padding: 0 13px;
            border-radius: 9px;
            border: 1px solid #cbd5e1;
            background: #F4F5F6;
            color: #09090b;
            font-size: 0.74rem;
            font-weight: 700;
            cursor: pointer;
            transition: background-color 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
        }
        .nc-move-btn:hover {
            background: #ECEEF0;
            border-color: #94a3b8;
        }
        .nc-move-btn.active {
            background: #ffffff;
            border-color: #64748b;
            box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
        }
        .nc-move-hint {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            padding: 9px 13px;
            border-radius: 10px;
            background: #F4F5F6;
            border: 1px solid #e4e6e9;
            font-size: 0.75rem;
            font-weight: 600;
            color: #334155;
        }
        .nc-tile.is-move-mode {
            cursor: grab;
            border-style: dashed;
            border-color: #cbd5e1;
        }
        .nc-tile.is-move-mode:active {
            cursor: grabbing;
        }
        .nc-tile.is-dragging {
            opacity: 0.42;
            transform: scale(0.96);
        }
        .nc-tile.drop-before {
            box-shadow: -4px 0 0 #3f3f46;
        }
        .nc-tile.drop-after {
            box-shadow: 4px 0 0 #3f3f46;
        }
        .nc-tile.drop-merge {
            background: #F4F5F6;
            border-style: solid;
            border-color: #3f3f46;
            box-shadow: inset 0 0 0 1.5px #3f3f46;
            transform: scale(1.03);
        }
        .nc-drag-label {
            position: absolute;
            top: 8px;
            left: 8px;
            z-index: 3;
            width: 22px;
            height: 22px;
            border-radius: 6px;
            background: rgba(255, 255, 255, 0.92);
            border: 1px solid #cbd5e1;
            color: #3f3f46;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            pointer-events: none;
        }
        .nc-modal-item-wrap {
            position: relative;
            display: flex;
            flex-direction: column;
        }
        .nc-modal-eject-btn {
            position: absolute;
            top: 8px;
            right: 8px;
            z-index: 4;
            padding: 3px 8px;
            border-radius: 6px;
            border: 1px solid #cbd5e1;
            background: rgba(255, 255, 255, 0.94);
            color: #334155;
            font-size: 0.66rem;
            font-weight: 700;
            cursor: pointer;
        }
        .nc-modal-eject-btn:hover {
            background: #F4F5F6;
            border-color: #64748b;
            color: #09090b;
        }
        .nc-modal-rename-input {
            font-size: 0.95rem;
            font-weight: 800;
            color: #09090b;
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            background: #ffffff;
            padding: 4px 8px;
            width: min(260px, 60vw);
        }
    `;
    document.head.appendChild(style);
}

function loadCustomNodes() {
    try {
        const raw = JSON.parse(localStorage.getItem(CUSTOM_KEY) || 'null');
        if (!Array.isArray(raw)) return null;
        return raw.filter((n) => n && n.id && Array.isArray(n.productIds) && n.productIds.length > 0);
    } catch {
        return null;
    }
}

function saveCustomNodes(nodes) {
    try {
        if (!nodes) localStorage.removeItem(CUSTOM_KEY);
        else localStorage.setItem(CUSTOM_KEY, JSON.stringify(nodes));
    } catch (_) {}
}

function reconcileCustomNodes(savedNodes, products) {
    const byKey = new Map();
    products.forEach((p) => byKey.set(getProductKey(p), p));
    const seen = new Set();
    const result = [];

    for (const n of (savedNodes || [])) {
        const ids = n.productIds.filter((id) => byKey.has(id) && !seen.has(id));
        if (ids.length === 0) continue;
        ids.forEach((id) => seen.add(id));
        const items = ids.map((id) => byKey.get(id));
        if (n.isFolder && items.length >= 2) {
            result.push({
                id: n.id,
                title: String(n.title || 'Group'),
                items,
                isFolder: true,
                isHero: Boolean(n.isHero)
            });
        } else {
            for (const it of items) {
                result.push({
                    id: `s_${getProductKey(it)}`,
                    title: String(it.name || 'Product'),
                    items: [it],
                    isFolder: false,
                    isHero: Boolean(n.isHero) && items.length === 1
                });
            }
        }
    }

    for (const p of products) {
        const k = getProductKey(p);
        if (!seen.has(k)) {
            seen.add(k);
            result.push({
                id: `s_${k}`,
                title: String(p.name || 'Product'),
                items: [p],
                isFolder: false,
                isHero: false
            });
        }
    }
    return result;
}

function serializeNodes(nodes) {
    return nodes.map((n) => ({
        id: n.id,
        title: n.title,
        isFolder: Boolean(n.isFolder),
        isHero: Boolean(n.isHero),
        productIds: n.items.map((it) => getProductKey(it))
    }));
}

function openFolderModal({ title, items, categoriesList, formatCurrency, onOpenProduct, moveMode = false, onRename = null, onRemoveItem = null }) {
    const existing = document.getElementById('nc-folder-modal-backdrop');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.id = 'nc-folder-modal-backdrop';
    backdrop.className = 'nc-modal-backdrop';
    backdrop.innerHTML = `
        <div class="nc-modal" role="dialog" aria-label="${escapeHtml(title)}">
            <div class="nc-modal-head">
                <div>
                    ${moveMode
                        ? `<input type="text" class="nc-modal-rename-input" id="nc-modal-rename-input" value="${escapeHtml(title)}" aria-label="Rename group">`
                        : `<div class="nc-modal-title">${escapeHtml(title)}</div>`}
                    <div class="nc-modal-sub">${items.length} product${items.length === 1 ? '' : 's'} in this cube</div>
                </div>
                <button type="button" class="nc-modal-close" id="nc-modal-close-btn" aria-label="Close">&times;</button>
            </div>
            <div class="nc-modal-body">
                ${items.map((prd) => {
                    const img = sanitizeAssetUrl(prd?.imageUri || prd?.imageUrl || '');
                    const bg = getPastelBg(prd);
                    const qty = Number(prd?.quantity) || 0;
                    const stockCls = qty <= 0 ? 'nc-stock-out' : (qty <= 5 ? 'nc-stock-low' : 'nc-stock-ok');
                    const cat = resolveCategoryName(prd?.category, categoriesList);
                    return `
                        <div class="nc-modal-item-wrap">
                            ${moveMode ? `<button type="button" class="nc-modal-eject-btn" data-nc-eject-key="${escapeHtml(getProductKey(prd))}">Remove</button>` : ''}
                            <button type="button" class="nc-tile" data-nc-open-id="${escapeHtml(prd.id)}">
                                <div class="nc-media" style="background:${bg};">
                                    ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(prd.name)}">` : `<span class="nc-initial">${escapeHtml(String(prd.name || 'P').charAt(0).toUpperCase())}</span>`}
                                </div>
                                <div class="nc-meta">
                                    <div class="nc-title">${escapeHtml(prd.name)}</div>
                                    <div class="nc-sub-row"><span>${escapeHtml(cat)}</span></div>
                                    <div class="nc-sub-row" style="margin-top:2px;">
                                        <span class="nc-price">${escapeHtml(formatCurrency(prd.salePrice || 0))}</span>
                                        <span class="${stockCls}">${qty <= 0 ? 'Out' : `${qty} left`}</span>
                                    </div>
                                </div>
                            </button>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    `;

    const close = () => {
        const renameInput = backdrop.querySelector('#nc-modal-rename-input');
        if (renameInput && typeof onRename === 'function') {
            const nextTitle = renameInput.value.trim();
            if (nextTitle && nextTitle !== title) onRename(nextTitle);
        }
        backdrop.remove();
        window.removeEventListener('keydown', onKey);
    };
    const onKey = (e) => {
        if (e.key === 'Escape') close();
    };
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) close();
    });
    backdrop.querySelector('#nc-modal-close-btn')?.addEventListener('click', close);
    backdrop.querySelectorAll('[data-nc-eject-key]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const key = btn.getAttribute('data-nc-eject-key');
            close();
            if (typeof onRemoveItem === 'function') onRemoveItem(key);
        });
    });
    backdrop.querySelectorAll('[data-nc-open-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-nc-open-id');
            close();
            if (typeof onOpenProduct === 'function') onOpenProduct(id);
        });
    });
    window.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
}

export function renderNestedCubesCatalog(mountEl, {
    products = [],
    categoriesList = [],
    formatCurrency = (v) => String(v),
    onOpenProduct = null
} = {}) {
    if (!mountEl) return;
    injectStyles();

    let mode = localStorage.getItem(MODE_KEY) || 'nested_cubes';
    let groupMode = localStorage.getItem(GROUP_KEY) || 'smart';
    let zoom = Number(localStorage.getItem(ZOOM_KEY) || '1');
    if (!Number.isFinite(zoom) || zoom < 0.75 || zoom > 1.55) zoom = 1;
    let moveMode = false;
    let draggedNodeId = null;

    const getCurrentSmartNodes = () => {
        const saved = loadCustomNodes();
        if (saved && saved.length > 0) {
            return reconcileCustomNodes(saved, products);
        }
        return buildInitialBentoNodes(products);
    };

    const persistSmartNodes = (nodes) => {
        saveCustomNodes(serializeNodes(nodes));
    };

    const applyMoveOperation = (srcId, targetId, dropZone) => {
        if (!srcId || !targetId || srcId === targetId) return;
        const nodes = [...getCurrentSmartNodes()];
        const srcIdx = nodes.findIndex((n) => n.id === srcId);
        const tgtIdx = nodes.findIndex((n) => n.id === targetId);
        if (srcIdx < 0 || tgtIdx < 0) return;

        const srcNode = nodes[srcIdx];
        const tgtNode = nodes[tgtIdx];

        if (dropZone === 'merge') {
            // Merge into nested folder cube (or add into existing folder)
            const combinedItems = [...tgtNode.items, ...srcNode.items];
            const folderTitle = tgtNode.isFolder
                ? tgtNode.title
                : (clusterBySimilarPrefix(combinedItems)[0]?.title || tgtNode.title.split(' ')[0] || 'Group');
            const updatedTarget = {
                id: tgtNode.isFolder ? tgtNode.id : `folder_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                title: folderTitle,
                items: combinedItems,
                isFolder: true,
                isHero: false
            };
            nodes[tgtIdx] = updatedTarget;
            nodes.splice(srcIdx, 1);
        } else {
            // Reorder before / after target cube
            const [moved] = nodes.splice(srcIdx, 1);
            let insertAt = nodes.findIndex((n) => n.id === targetId);
            if (dropZone === 'after') insertAt += 1;
            nodes.splice(Math.max(0, insertAt), 0, moved);
        }

        groupMode = 'smart';
        try { localStorage.setItem(GROUP_KEY, 'smart'); } catch (_) {}
        persistSmartNodes(nodes);
        draw();
    };

    const dragIconSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="15 19 12 22 9 19"/><polyline points="19 9 22 12 19 15"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/></svg>`;

    const draw = () => {
        const hasCustom = Boolean(loadCustomNodes());
        const sections = groupMode === 'smart'
            ? (() => {
                const nodes = getCurrentSmartNodes();
                const folderCount = nodes.filter((n) => n.isFolder).length;
                return [{
                    id: 'smart_root',
                    title: hasCustom ? 'Custom Cubes' : 'Smart Cubes',
                    subtitle: `${products.length} items • ${folderCount} nested group${folderCount === 1 ? '' : 's'}`,
                    nodes
                }];
            })()
            : buildSections(products, groupMode, categoriesList);

        const cellPx = Math.round(148 * zoom);
        const miniPx = Math.round(122 * zoom);

        mountEl.innerHTML = `
            <div class="nc-wrap" style="--nc-cell:${cellPx}px; --nc-mini-cell:${miniPx}px;">
                <div class="nc-toolbar">
                    <div class="nc-strip" role="tablist" aria-label="Nested cube options">
                        <button type="button" class="nc-pill ${mode === 'nested_cubes' && groupMode === 'smart' ? 'active' : ''}" data-nc-action="mode:nested_cubes">Nested Cubes</button>
                        <button type="button" class="nc-pill ${mode === 'mini_grids' && groupMode === 'smart' ? 'active' : ''}" data-nc-action="mode:mini_grids">Mini Grids</button>
                        <button type="button" class="nc-pill ${mode === 'all_in_one' && groupMode === 'smart' ? 'active' : ''}" data-nc-action="mode:all_in_one">All-in-One</button>
                        <span class="nc-divider" aria-hidden="true"></span>
                        <button type="button" class="nc-pill ${groupMode === 'alpha' ? 'active' : ''}" data-nc-action="group:alpha">Name (A-Z)</button>
                        <button type="button" class="nc-pill ${groupMode === 'category' ? 'active' : ''}" data-nc-action="group:category">Category Grouping</button>
                    </div>
                    <div class="nc-right-controls">
                        <label class="nc-zoom-ctrl" title="Adjust cube size">
                            <span>Size</span>
                            <input type="range" min="0.8" max="1.45" step="0.05" value="${zoom.toFixed(2)}" id="nc-zoom-range">
                        </label>
                        <button type="button" class="nc-move-btn ${moveMode ? 'active' : ''}" id="nc-move-toggle-btn" title="Move and group cubes">
                            ${dragIconSvg}
                            <span>${moveMode ? 'Done' : 'Move'}</span>
                        </button>
                    </div>
                </div>

                ${moveMode ? `
                    <div class="nc-move-hint">
                        <span>Drag a cube edge to reorder, or drop onto the center of another cube to group them together. Tap a folder to rename or remove items.</span>
                        ${hasCustom ? `<button type="button" class="nc-pill active" id="nc-reset-order-btn" style="height:26px;">Reset Order</button>` : ''}
                    </div>
                ` : ''}

                ${sections.map((sec) => {
                    const useHero = mode === 'nested_cubes' && groupMode === 'smart' && !moveMode;
                    return `
                        <section class="nc-section">
                            <div class="nc-section-head">
                                <span class="nc-section-title">${escapeHtml(sec.title)}</span>
                                <span class="nc-section-sub">${escapeHtml(sec.subtitle)}</span>
                            </div>
                            <div class="nc-grid ${mode === 'mini_grids' ? 'is-mini' : ''}">
                                ${sec.nodes.map((node) => {
                                    const dragAttrs = moveMode ? `draggable="true" data-nc-node-id="${escapeHtml(node.id)}"` : `data-nc-node-id="${escapeHtml(node.id)}"`;
                                    if (node.isFolder) {
                                        const previewItems = node.items.slice(0, 4);
                                        const previewSlots = [0, 1, 2, 3].map((slotIdx) => {
                                            const it = previewItems[slotIdx];
                                            if (!it) return `<div class="nc-mosaic-cell" style="background:#e9ebee;"></div>`;
                                            const img = sanitizeAssetUrl(it.imageUri || it.imageUrl || '');
                                            const bg = getPastelBg(it);
                                            return `<div class="nc-mosaic-cell" style="background:${bg};">${img ? `<img src="${escapeHtml(img)}" alt="">` : escapeHtml(String(it.name || 'P').charAt(0).toUpperCase())}</div>`;
                                        }).join('');
                                        return `
                                            <div class="nc-tile ${moveMode ? 'is-move-mode' : ''}" data-nc-folder="${escapeHtml(node.id)}" ${dragAttrs} role="button" tabindex="0" aria-label="Open ${escapeHtml(node.title)} group">
                                                ${moveMode ? `<span class="nc-drag-label">${dragIconSvg}</span>` : ''}
                                                <span class="nc-count-badge">${node.items.length}</span>
                                                <div class="nc-mosaic">${previewSlots}</div>
                                                <div class="nc-meta">
                                                    <div class="nc-title">${escapeHtml(node.title)}</div>
                                                    <div class="nc-sub-row"><span>${node.items.length} items</span><span>${moveMode ? 'Edit' : 'Open'}</span></div>
                                                </div>
                                            </div>
                                        `;
                                    }

                                    const prd = node.items[0];
                                    if (!prd) return '';
                                    const img = sanitizeAssetUrl(prd.imageUri || prd.imageUrl || '');
                                    const bg = getPastelBg(prd);
                                    const qty = Number(prd.quantity) || 0;
                                    const stockCls = qty <= 0 ? 'nc-stock-out' : (qty <= 5 ? 'nc-stock-low' : 'nc-stock-ok');
                                    const heroCls = (useHero && node.isHero) ? 'is-hero' : '';
                                    return `
                                        <div class="nc-tile ${heroCls} ${moveMode ? 'is-move-mode' : ''}" data-nc-product-id="${escapeHtml(prd.id)}" ${dragAttrs} role="button" tabindex="0">
                                            ${moveMode ? `<span class="nc-drag-label">${dragIconSvg}</span>` : ''}
                                            <div class="nc-media" style="background:${bg};">
                                                ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(prd.name)}">` : `<span class="nc-initial">${escapeHtml(String(prd.name || 'P').charAt(0).toUpperCase())}</span>`}
                                            </div>
                                            <div class="nc-meta">
                                                <div class="nc-title">${escapeHtml(prd.name)}</div>
                                                <div class="nc-sub-row">
                                                    <span class="nc-price">${escapeHtml(formatCurrency(prd.salePrice || 0))}</span>
                                                    <span class="${stockCls}">${qty <= 0 ? 'Out' : `${qty} left`}</span>
                                                </div>
                                            </div>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </section>
                    `;
                }).join('')}
            </div>
        `;

        // Store folder lookup
        const folderMap = new Map();
        sections.forEach((sec) => {
            sec.nodes.forEach((n) => {
                if (n.isFolder) folderMap.set(n.id, n);
            });
        });

        mountEl.querySelector('#nc-move-toggle-btn')?.addEventListener('click', () => {
            moveMode = !moveMode;
            if (moveMode && groupMode !== 'smart') {
                groupMode = 'smart';
                try { localStorage.setItem(GROUP_KEY, 'smart'); } catch (_) {}
            }
            draw();
        });

        mountEl.querySelector('#nc-reset-order-btn')?.addEventListener('click', () => {
            saveCustomNodes(null);
            draw();
        });

        mountEl.querySelectorAll('[data-nc-action]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const [kind, val] = btn.getAttribute('data-nc-action').split(':');
                if (kind === 'mode') {
                    mode = val;
                    groupMode = 'smart';
                    try {
                        localStorage.setItem(MODE_KEY, mode);
                        localStorage.setItem(GROUP_KEY, groupMode);
                    } catch (_) {}
                } else if (kind === 'group') {
                    groupMode = groupMode === val ? 'smart' : val;
                    moveMode = false;
                    try { localStorage.setItem(GROUP_KEY, groupMode); } catch (_) {}
                }
                draw();
            });
        });

        const zoomInput = mountEl.querySelector('#nc-zoom-range');
        zoomInput?.addEventListener('input', (e) => {
            zoom = Number(e.target.value) || 1;
            const wrap = mountEl.querySelector('.nc-wrap');
            if (wrap) {
                wrap.style.setProperty('--nc-cell', `${Math.round(148 * zoom)}px`);
                wrap.style.setProperty('--nc-mini-cell', `${Math.round(122 * zoom)}px`);
            }
            try { localStorage.setItem(ZOOM_KEY, zoom.toFixed(2)); } catch (_) {}
        });

        // HTML5 Drag & Drop when Move Mode is active
        if (moveMode) {
            const tiles = mountEl.querySelectorAll('.nc-tile[data-nc-node-id]');
            const clearDropVisuals = () => {
                tiles.forEach((t) => t.classList.remove('drop-before', 'drop-after', 'drop-merge'));
            };
            const getDropZone = (ev, tileEl) => {
                const rect = tileEl.getBoundingClientRect();
                const relX = (ev.clientX - rect.left) / Math.max(1, rect.width);
                if (relX < 0.25) return 'before';
                if (relX > 0.75) return 'after';
                return 'merge';
            };

            tiles.forEach((tile) => {
                tile.addEventListener('dragstart', (ev) => {
                    draggedNodeId = tile.getAttribute('data-nc-node-id');
                    tile.classList.add('is-dragging');
                    try {
                        ev.dataTransfer.effectAllowed = 'move';
                        ev.dataTransfer.setData('text/plain', draggedNodeId || '');
                    } catch (_) {}
                });
                tile.addEventListener('dragend', () => {
                    tile.classList.remove('is-dragging');
                    draggedNodeId = null;
                    clearDropVisuals();
                });
                tile.addEventListener('dragover', (ev) => {
                    const targetId = tile.getAttribute('data-nc-node-id');
                    if (!draggedNodeId || draggedNodeId === targetId) return;
                    ev.preventDefault();
                    clearDropVisuals();
                    const zone = getDropZone(ev, tile);
                    tile.classList.add(zone === 'before' ? 'drop-before' : (zone === 'after' ? 'drop-after' : 'drop-merge'));
                });
                tile.addEventListener('dragleave', () => {
                    tile.classList.remove('drop-before', 'drop-after', 'drop-merge');
                });
                tile.addEventListener('drop', (ev) => {
                    const targetId = tile.getAttribute('data-nc-node-id');
                    ev.preventDefault();
                    const srcId = draggedNodeId || ev.dataTransfer?.getData('text/plain');
                    const zone = getDropZone(ev, tile);
                    clearDropVisuals();
                    draggedNodeId = null;
                    applyMoveOperation(srcId, targetId, zone);
                });
            });
        }

        mountEl.querySelectorAll('[data-nc-folder]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const folderId = btn.getAttribute('data-nc-folder');
                const node = folderMap.get(folderId);
                if (!node) return;
                openFolderModal({
                    title: node.title,
                    items: node.items,
                    categoriesList,
                    formatCurrency,
                    onOpenProduct,
                    moveMode,
                    onRename: (nextTitle) => {
                        const nodes = getCurrentSmartNodes();
                        const target = nodes.find((n) => n.id === folderId);
                        if (target) {
                            target.title = nextTitle;
                            persistSmartNodes(nodes);
                            draw();
                        }
                    },
                    onRemoveItem: (productKeyToRemove) => {
                        const nodes = [...getCurrentSmartNodes()];
                        const idx = nodes.findIndex((n) => n.id === folderId);
                        if (idx < 0) return;
                        const folder = nodes[idx];
                        const removed = folder.items.find((it) => getProductKey(it) === productKeyToRemove);
                        const remaining = folder.items.filter((it) => getProductKey(it) !== productKeyToRemove);
                        if (!removed) return;
                        if (remaining.length >= 2) {
                            nodes[idx] = { ...folder, items: remaining };
                        } else if (remaining.length === 1) {
                            nodes[idx] = {
                                id: `s_${getProductKey(remaining[0])}`,
                                title: String(remaining[0].name || 'Product'),
                                items: remaining,
                                isFolder: false,
                                isHero: false
                            };
                        } else {
                            nodes.splice(idx, 1);
                        }
                        nodes.push({
                            id: `s_${getProductKey(removed)}`,
                            title: String(removed.name || 'Product'),
                            items: [removed],
                            isFolder: false,
                            isHero: false
                        });
                        persistSmartNodes(nodes);
                        draw();
                    }
                });
            });
        });

        mountEl.querySelectorAll('[data-nc-product-id]').forEach((tile) => {
            tile.addEventListener('click', () => {
                if (moveMode) return;
                const id = tile.getAttribute('data-nc-product-id');
                if (id && typeof onOpenProduct === 'function') {
                    onOpenProduct(id);
                }
            });
            tile.addEventListener('keydown', (e) => {
                if (moveMode) return;
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    const id = tile.getAttribute('data-nc-product-id');
                    if (id && typeof onOpenProduct === 'function') onOpenProduct(id);
                }
            });
        });
    };

    draw();
}
