import { createRepository } from '../../firebase/firestore.js';
import { generateUniqueId } from '../utils/idGenerator.js';
import { Region, COUNTRIES_LIST } from '../../DataModel.js';
import { validateCountryPreset } from '../schemas/regionSchema.js';

/**
 * Smart unique name generator:
 * - "Paris 2" -> "Paris 3" (never "Paris 22"), skipping any already-taken numbers
 * - "Paris A" -> "Paris B" (preserving case), skipping any already-taken letters
 * - "Paris"   -> "Paris 2" (or next free number)
 */
export const suggestNextUniqueName = (rawInput, existingNames = []) => {
    const clean = String(rawInput || '').trim();
    const existingSet = new Set((existingNames || []).map(n => String(n || '').trim().toLowerCase()).filter(Boolean));
    if (!clean) return '';

    // 1. Trailing number: "Paris 2", "Paris2", "Zone-4"
    const numMatch = clean.match(/^(.+?)([\s_-]*)(\d+)$/);
    if (numMatch) {
        const [, prefix, sep, numStr] = numMatch;
        let nextNum = parseInt(numStr, 10) + 1;
        let candidate = `${prefix}${sep}${nextNum}`;
        while (existingSet.has(candidate.toLowerCase())) {
            nextNum += 1;
            candidate = `${prefix}${sep}${nextNum}`;
        }
        return candidate;
    }

    // 2. Trailing single letter after separator: "Paris A", "Paris a", "Zone-B"
    const letterMatch = clean.match(/^(.+?[\s_-]+)([A-Za-z])$/);
    if (letterMatch) {
        const [, prefix, ch] = letterMatch;
        let code = ch.charCodeAt(0);
        const isUpper = code >= 65 && code <= 90;
        const maxCode = isUpper ? 90 : 122;
        code += 1;
        while (code <= maxCode) {
            const candidate = `${prefix}${String.fromCharCode(code)}`;
            if (!existingSet.has(candidate.toLowerCase())) return candidate;
            code += 1;
        }
    }

    // 3. Plain name: "Paris" -> "Paris 2", "Paris 3", ...
    let n = 2;
    let candidate = `${clean} ${n}`;
    while (existingSet.has(candidate.toLowerCase())) {
        n += 1;
        candidate = `${clean} ${n}`;
    }
    return candidate;
};

const makeDuplicateGeoError = (kind, inputName, existingMatch, existingNames, scopeLabel) => {
    const suggestion = suggestNextUniqueName(inputName, existingNames);
    const err = new Error(
        `"${inputName}" already exists in ${scopeLabel} (matches "${existingMatch}"). Use a unique name like "${suggestion}".`
    );
    err.code = 'DUPLICATE_GEO_NAME';
    err.kind = kind;
    err.inputName = inputName;
    err.existingMatch = existingMatch;
    err.suggestion = suggestion;
    return err;
};

export const findCountryMeta = (countryNameOrCode) => {
    const q = String(countryNameOrCode || '').trim().toLowerCase();
    if (!q) return { code: '', name: '', flag: '', region: '' };
    return (
        COUNTRIES_LIST.find(
            c => c.name.toLowerCase() === q || c.code.toLowerCase() === q
        ) || { code: '', name: String(countryNameOrCode), flag: '', region: '' }
    );
};

export const getWorkspaceGeoContext = (workspaceId = null) => {
    let ws = (typeof window !== 'undefined' && window.__activeWorkspace) ? { ...window.__activeWorkspace } : {};
    try {
        const mockRaw = localStorage.getItem('pricelister_mock_settings');
        if (mockRaw && (workspaceId === 'ws_dev_mock' || ws.id === 'ws_dev_mock' || ws.isTestData)) {
            ws = { ...ws, ...JSON.parse(mockRaw) };
        }
        if (workspaceId) {
            const offRaw = localStorage.getItem('pricelister_offline_settings_' + workspaceId);
            if (offRaw) {
                ws = { ...ws, ...JSON.parse(offRaw) };
            }
        }
    } catch (e) {}

    const country = ws.country || ws.countryName || ws.operatedCountry || 'United Kingdom';
    const meta = findCountryMeta(country);
    const saleGeography = ws.saleGeography === 'MULTI_COUNTRY' ? 'MULTI_COUNTRY' : 'SINGLE_COUNTRY';

    return {
        country: meta.name || country,
        countryCode: ws.countryCode || meta.code || 'GB',
        flag: meta.flag || '🌍',
        region: ws.region || meta.region || '',
        saleGeography
    };
};

/**
 * Normalizes both chained Country-Hierarchy docs and any legacy flat region docs
 * into 1 unified CountryPreset document per Country.
 */
export const normalizeCountryPresets = (rawDocs = [], workspaceId = null) => {
    const geoCtx = getWorkspaceGeoContext(workspaceId);
    const byCountry = new Map();

    (rawDocs || []).forEach(doc => {
        if (!doc || !doc.country) return;
        const cName = doc.country.trim();
        const cKey = cName.toLowerCase();
        const cMeta = findCountryMeta(cName);
        const isNative = cKey === geoCtx.country.toLowerCase();

        let entry = byCountry.get(cKey);
        if (!entry) {
            const resolvedDocId = doc.id || doc.uniqueId || null;
            entry = {
                id: resolvedDocId,
                uniqueId: doc.uniqueId || generateUniqueId(),
                country: cMeta.name || cName,
                countryCode: doc.countryCode || cMeta.code || '',
                isNative,
                creatorId: doc.creatorId || 'SYSTEM',
                timestamp: Number(doc.timestamp) || Date.now(),
                updateTimestamp: Number(doc.updateTimestamp || doc.updatedTimestamp) || Date.now(),
                regions: [],
                _rawDocIds: [resolvedDocId].filter(Boolean)
            };
            byCountry.set(cKey, entry);
        } else {
            const resolvedDocId = doc.id || doc.uniqueId || null;
            if (resolvedDocId && !entry._rawDocIds.includes(resolvedDocId)) entry._rawDocIds.push(resolvedDocId);
            if (Array.isArray(doc.regions) && !entry.id && resolvedDocId) entry.id = resolvedDocId;
        }

        const mergeRegion = (rName, rId, subItems = []) => {
            const cleanR = String(rName || '').trim();
            if (!cleanR) return;
            let regObj = entry.regions.find(r => r.name.toLowerCase() === cleanR.toLowerCase());
            if (!regObj) {
                regObj = {
                    regionId: rId || generateUniqueId(),
                    name: cleanR,
                    subRegions: []
                };
                entry.regions.push(regObj);
            }
            (subItems || []).forEach(sr => {
                const sn = String(typeof sr === 'string' ? sr : (sr?.name || sr?.subRegion || '')).trim();
                if (!sn) return;
                if (!regObj.subRegions.some(x => x.name.toLowerCase() === sn.toLowerCase())) {
                    regObj.subRegions.push({
                        subRegionId: (typeof sr === 'object' && sr.subRegionId) ? sr.subRegionId : generateUniqueId(),
                        name: sn
                    });
                }
            });
        };

        if (Array.isArray(doc.regions)) {
            doc.regions.forEach(r => mergeRegion(r?.name || r?.region, r?.regionId, r?.subRegions || []));
        } else if (doc.region) {
            mergeRegion(doc.region, doc.id || doc.uniqueId, doc.subRegion ? [doc.subRegion] : []);
        }
    });

    return Array.from(byCountry.values()).sort((a, b) => {
        if (a.isNative && !b.isNative) return -1;
        if (!a.isNative && b.isNative) return 1;
        return (a.country || '').localeCompare(b.country || '');
    });
};

/**
 * Flattens CountryPreset list into selectable rows for dropdowns/filters/counters.
 */
export const flattenRegionsHierarchy = (countryPresets = []) => {
    const out = [];
    (countryPresets || []).forEach(cp => {
        (cp.regions || []).forEach(r => {
            if (!r.subRegions || r.subRegions.length === 0) {
                out.push({
                    id: r.regionId,
                    countryDocId: cp.id,
                    regionId: r.regionId,
                    subRegionId: '',
                    country: cp.country,
                    region: r.name,
                    subRegion: ''
                });
            } else {
                r.subRegions.forEach(sr => {
                    out.push({
                        id: sr.subRegionId || r.regionId,
                        countryDocId: cp.id,
                        regionId: r.regionId,
                        subRegionId: sr.subRegionId,
                        country: cp.country,
                        region: r.name,
                        subRegion: sr.name
                    });
                });
            }
        });
    });
    return out;
};

export const getRegionService = (workspaceId) => {
    const repo = createRepository('Regions', workspaceId);

    const resolveCreatorId = (explicitCreator) => {
        if (explicitCreator && explicitCreator !== 'system' && explicitCreator.length <= 28) {
            return explicitCreator;
        }
        if (typeof window !== 'undefined' && window.__activeWorkspace) {
            return window.__activeWorkspace.myAppWorkerId || window.__activeWorkspace.adminId || explicitCreator || 'SYSTEM';
        }
        return explicitCreator || 'SYSTEM';
    };

    const getNormalizedPresets = async () => {
        const raw = (await repo.getAll()) || [];
        return normalizeCountryPresets(raw, workspaceId);
    };

    /**
     * Checks how many invoices (Customer + Business) belong to contacts within the specified geo scope.
     */
    const countInvoicesInGeoScope = async ({ country = '', region = '', subRegion = '' }) => {
        const clientRepo = createRepository('ClientProfiles', workspaceId);
        const busRepo = createRepository('BusinessProfiles', workspaceId);
        const custInvRepo = createRepository('Invoices', workspaceId);
        const busInvRepo = createRepository('BusinessInvoices', workspaceId);

        const [clients, businesses, custInvs, busInvs] = await Promise.all([
            clientRepo.getAll().catch(() => []),
            busRepo.getAll().catch(() => []),
            custInvRepo.getAll().catch(() => []),
            busInvRepo.getAll().catch(() => [])
        ]);

        const normC = (country || '').trim().toLowerCase();
        const normR = (region || '').trim().toLowerCase();
        const normS = (subRegion || '').trim().toLowerCase();

        const contacts = [...(clients || []), ...(businesses || [])];
        const matchingContacts = contacts.filter(p => {
            if (!p) return false;
            const pc = (p.country || '').trim().toLowerCase();
            const pr = (p.region || '').trim().toLowerCase();
            const ps = (p.subRegion || '').trim().toLowerCase();
            if (normC && pc !== normC) return false;
            if (normR && pr !== normR) return false;
            if (normS && ps !== normS) return false;
            return true;
        });

        const contactIds = new Set();
        const contactNames = new Set();
        matchingContacts.forEach(p => {
            if (p.id) contactIds.add(String(p.id));
            if (p.uniqueId) contactIds.add(String(p.uniqueId));
            const nm = (p.name || p.businessName || '').trim().toLowerCase();
            if (nm) contactNames.add(nm);
        });

        const allInvs = [...(custInvs || []), ...(busInvs || [])];
        const linkedInvoices = allInvs.filter(inv => {
            if (!inv) return false;
            const cands = [
                inv.clientId, inv.clientUniqueId, inv.clientDocId,
                inv.customerId, inv.customerUniqueId, inv.customerDocId,
                inv.businessId, inv.businessUniqueId, inv.businessDocId,
                inv.recipientId
            ].filter(Boolean).map(String);
            if (cands.some(id => contactIds.has(id))) return true;
            const invName = (inv.customerName || inv.businessName || '').trim().toLowerCase();
            return Boolean(invName && contactNames.has(invName));
        });

        return {
            invoiceCount: linkedInvoices.length,
            contactCount: matchingContacts.length
        };
    };

    const persistCountryPreset = async (preset, creatorId) => {
        const now = Date.now();
        const cleanCreator = resolveCreatorId(creatorId);
        const cMeta = findCountryMeta(preset.country);
        const geoCtx = getWorkspaceGeoContext(workspaceId);

        const modelObj = new Region({
            id: preset.id || null,
            country: cMeta.name || preset.country,
            countryCode: cMeta.code || preset.countryCode || '',
            isNative: (cMeta.name || preset.country).toLowerCase() === geoCtx.country.toLowerCase(),
            regions: preset.regions || [],
            creatorId: preset.creatorId || cleanCreator,
            uniqueId: preset.uniqueId || generateUniqueId(),
            timestamp: preset.timestamp || now,
            updateTimestamp: now,
            updatedTimestamp: now
        });

        const payload = JSON.parse(JSON.stringify(modelObj));
        if (preset.id) {
            payload.id = preset.id;
            await repo.update(preset.id, payload);
            return { ...modelObj, id: preset.id };
        } else {
            delete payload.id;
            const newId = await repo.add(payload);
            return { ...modelObj, id: newId };
        }
    };

    return {
        getAllRegions: getNormalizedPresets,

        listenRegions: (callback, onError = null) => {
            return repo.listenAll(raw => {
                callback(normalizeCountryPresets(raw || [], workspaceId));
            }, [], onError);
        },

        ensureNativeCountryPreset: async (creatorId) => {
            const geoCtx = getWorkspaceGeoContext(workspaceId);
            const presets = await getNormalizedPresets();
            const existing = presets.find(p => p.country.toLowerCase() === geoCtx.country.toLowerCase());
            if (existing) return existing;
            return await persistCountryPreset({
                country: geoCtx.country,
                countryCode: geoCtx.countryCode,
                isNative: true,
                regions: []
            }, creatorId);
        },

        addCountryPreset: async (countryName, initialRegionName = '', initialSubRegions = [], creatorId) => {
            const geoCtx = getWorkspaceGeoContext(workspaceId);
            if (geoCtx.saleGeography === 'SINGLE_COUNTRY' && countryName.trim().toLowerCase() !== geoCtx.country.toLowerCase()) {
                throw new Error(`Single Country Mode active: You cannot add other countries besides ${geoCtx.country}. Switch to Multi Country in Workspace Settings first.`);
            }
            const presets = await getNormalizedPresets();
            const regArr = initialRegionName.trim()
                ? [{
                    regionId: generateUniqueId(),
                    name: initialRegionName.trim(),
                    subRegions: (initialSubRegions || []).map(s => String(s || '').trim()).filter(Boolean).map(s => ({
                        subRegionId: generateUniqueId(),
                        name: s
                    }))
                }]
                : [];
            validateCountryPreset({ country: countryName, regions: regArr }, presets, false, null);
            return await persistCountryPreset({ country: countryName, regions: regArr }, creatorId);
        },

        addRegionToCountry: async (countryDocId, countryName, regionName, subRegionNames = [], creatorId) => {
            const rName = String(regionName || '').trim();
            if (!rName) throw new Error('Region name is required.');
            const presets = await getNormalizedPresets();
            let preset = presets.find(p =>
                (countryDocId && p.id === countryDocId) ||
                p.country.toLowerCase() === String(countryName || '').trim().toLowerCase()
            );
            const isExistingPreset = Boolean(preset && preset.id);
            if (!preset) {
                preset = { country: countryName, regions: [] };
            }
            const nextRegions = [...(preset.regions || [])];
            const cleanSubs = (subRegionNames || []).map(s => String(s || '').trim()).filter(Boolean);

            const existingReg = nextRegions.find(r => r.name.trim().toLowerCase() === rName.toLowerCase());
            if (existingReg) {
                throw makeDuplicateGeoError(
                    'region',
                    rName,
                    existingReg.name,
                    nextRegions.map(r => r.name),
                    preset.country
                );
            }

            // Check duplicate sub-regions within initial batch
            const seenBatch = new Set();
            cleanSubs.forEach(sn => {
                const k = sn.toLowerCase();
                if (seenBatch.has(k)) {
                    throw new Error(`Duplicate Sub-Region "${sn}" in batch.`);
                }
                seenBatch.add(k);
            });

            nextRegions.push({
                regionId: generateUniqueId(),
                name: rName,
                subRegions: cleanSubs.map(sn => ({ subRegionId: generateUniqueId(), name: sn }))
            });

            validateCountryPreset({ country: preset.country, regions: nextRegions }, presets, isExistingPreset, preset.id || null);
            return await persistCountryPreset({ ...preset, regions: nextRegions }, creatorId);
        },

        updateRegionInCountry: async (countryDocId, regionId, newName, workerPermission = null) => {
            if (workerPermission && workerPermission.disableUpdate) throw new Error("You do not have permission to update regions.");
            const cleanName = String(newName || '').trim();
            if (!cleanName) throw new Error('Region name is required.');

            const presets = await getNormalizedPresets();
            const preset = presets.find(p => p.id === countryDocId);
            if (!preset) throw new Error('Country preset not found.');


            const target = preset.regions.find(r => r.regionId === regionId);
            if (!target) throw new Error('Region not found.');

            const dup = preset.regions.find(r => r.regionId !== regionId && r.name.trim().toLowerCase() === cleanName.toLowerCase());
            if (dup) {
                throw makeDuplicateGeoError(
                    'region',
                    cleanName,
                    dup.name,
                    preset.regions.map(r => r.name),
                    preset.country
                );
            }

            const nextRegions = preset.regions.map(r => r.regionId === regionId ? { ...r, name: cleanName } : r);
            validateCountryPreset({ country: preset.country, regions: nextRegions }, presets, true, preset.id);
            return await persistCountryPreset({ ...preset, regions: nextRegions });
        },

        addSubRegionsToRegion: async (countryDocId, regionId, subRegionNames = []) => {
            const cleanSubs = (subRegionNames || []).map(s => String(s || '').trim()).filter(Boolean);
            if (cleanSubs.length === 0) throw new Error('Enter at least one sub-region name.');

            const presets = await getNormalizedPresets();
            const preset = presets.find(p => p.id === countryDocId);
            if (!preset) throw new Error('Country preset not found.');


            const regObj = preset.regions.find(r => r.regionId === regionId);
            if (!regObj) throw new Error('Region not found.');

            const existingSubs = regObj.subRegions || [];
            const batchSeen = new Set();
            for (const sn of cleanSubs) {
                const key = sn.toLowerCase();
                const matchExisting = existingSubs.find(sr => sr.name.trim().toLowerCase() === key);
                if (matchExisting) {
                    throw makeDuplicateGeoError(
                        'subregion',
                        sn,
                        matchExisting.name,
                        existingSubs.map(sr => sr.name),
                        regObj.name
                    );
                }
                if (batchSeen.has(key)) {
                    throw makeDuplicateGeoError(
                        'subregion',
                        sn,
                        sn,
                        [...existingSubs.map(sr => sr.name), ...cleanSubs],
                        regObj.name
                    );
                }
                batchSeen.add(key);
            }

            const nextRegions = preset.regions.map(r => {
                if (r.regionId !== regionId) return r;
                const merged = [...(r.subRegions || [])];
                cleanSubs.forEach(sn => {
                    merged.push({ subRegionId: generateUniqueId(), name: sn });
                });
                return { ...r, subRegions: merged };
            });

            validateCountryPreset({ country: preset.country, regions: nextRegions }, presets, true, preset.id);
            return await persistCountryPreset({ ...preset, regions: nextRegions });
        },

        updateSubRegionInRegion: async (countryDocId, regionId, subRegionId, newName, workerPermission = null) => {
            if (workerPermission && workerPermission.disableUpdate) throw new Error("You do not have permission to update sub-regions.");
            const cleanName = String(newName || '').trim();
            if (!cleanName) throw new Error('Sub-region name is required.');

            const presets = await getNormalizedPresets();
            const preset = presets.find(p => p.id === countryDocId);
            if (!preset) throw new Error('Country preset not found.');
            const regObj = preset.regions.find(r => r.regionId === regionId);
            if (!regObj) throw new Error('Region not found.');
            const dup = (regObj.subRegions || []).find(sr => sr.subRegionId !== subRegionId && sr.name.trim().toLowerCase() === cleanName.toLowerCase());
            if (dup) {
                throw makeDuplicateGeoError(
                    'subregion',
                    cleanName,
                    dup.name,
                    (regObj.subRegions || []).map(sr => sr.name),
                    regObj.name
                );
            }



            const nextRegions = preset.regions.map(r => {
                if (r.regionId !== regionId) return r;
                return {
                    ...r,
                    subRegions: (r.subRegions || []).map(sr => sr.subRegionId === subRegionId ? { ...sr, name: cleanName } : sr)
                };
            });

            validateCountryPreset({ country: preset.country, regions: nextRegions }, presets, true, preset.id);
            return await persistCountryPreset({ ...preset, regions: nextRegions });
        },

        // STRICT DELETE 1: Can't delete Native Country, and can't delete Country with >= 1 invoice
        deleteCountryPreset: async (countryDocId, workerPermission = null) => {
            if (workerPermission && workerPermission.disableDelete) throw new Error("You do not have permission to delete countries.");
            const presets = await getNormalizedPresets();
            const preset = presets.find(p => p.id === countryDocId);
            if (!preset) throw new Error('Country preset not found.');


            const geoCtx = getWorkspaceGeoContext(workspaceId);
            if (preset.isNative || preset.country.toLowerCase() === geoCtx.country.toLowerCase()) {
                throw new Error(`Delete blocked: "${preset.country}" is your Workspace Native Country and cannot be deleted.`);
            }

            const { invoiceCount } = await countInvoicesInGeoScope({ country: preset.country });
            if (invoiceCount > 0) {
                throw new Error(`Delete blocked: ${invoiceCount} invoice${invoiceCount > 1 ? 's' : ''} exist under "${preset.country}". Territories with recorded invoices cannot be deleted.`);
            }

            for (const rawId of (preset._rawDocIds || [preset.id])) {
                if (rawId) await repo.delete(rawId);
            }
        },

        // STRICT DELETE 2: Can't delete Region if >= 1 invoice exists
        deleteRegionFromCountry: async (countryDocId, regionId, workerPermission = null) => {
            if (workerPermission && workerPermission.disableDelete) throw new Error("You do not have permission to delete regions.");
            const presets = await getNormalizedPresets();
            const preset = presets.find(p => p.id === countryDocId);
            if (!preset) throw new Error('Country preset not found.');


            const target = preset.regions.find(r => r.regionId === regionId);
            if (!target) throw new Error('Region not found.');

            const { invoiceCount } = await countInvoicesInGeoScope({ country: preset.country, region: target.name });
            if (invoiceCount > 0) {
                throw new Error(`Delete blocked: ${invoiceCount} invoice${invoiceCount > 1 ? 's' : ''} exist under Region "${target.name}" (${preset.country}).`);
            }

            const nextRegions = preset.regions.filter(r => r.regionId !== regionId);
            return await persistCountryPreset({ ...preset, regions: nextRegions });
        },

        // STRICT DELETE 3: Can't delete Sub-Region if >= 1 invoice exists
        deleteSubRegionFromRegion: async (countryDocId, regionId, subRegionId, workerPermission = null) => {
            if (workerPermission && workerPermission.disableDelete) throw new Error("You do not have permission to delete sub-regions.");
            const presets = await getNormalizedPresets();
            const preset = presets.find(p => p.id === countryDocId);
            if (!preset) throw new Error('Country preset not found.');


            const regObj = preset.regions.find(r => r.regionId === regionId);
            if (!regObj) throw new Error('Region not found.');
            const subObj = (regObj.subRegions || []).find(sr => sr.subRegionId === subRegionId);
            if (!subObj) throw new Error('Sub-region not found.');

            const { invoiceCount } = await countInvoicesInGeoScope({ country: preset.country, region: regObj.name, subRegion: subObj.name });
            if (invoiceCount > 0) {
                throw new Error(`Delete blocked: ${invoiceCount} invoice${invoiceCount > 1 ? 's' : ''} exist under Sub-Region "${subObj.name}" (${regObj.name}).`);
            }

            const nextRegions = preset.regions.map(r => {
                if (r.regionId !== regionId) return r;
                return {
                    ...r,
                    subRegions: (r.subRegions || []).filter(sr => sr.subRegionId !== subRegionId)
                };
            });
            return await persistCountryPreset({ ...preset, regions: nextRegions });
        },

        // Compatibility wrapper
        addRegion: async (data, creatorId) => {
            return await getRegionService(workspaceId).addRegionToCountry(
                data.countryDocId || null,
                data.country,
                data.region,
                data.subRegion ? [data.subRegion] : [],
                creatorId
            );
        }
    };
};
