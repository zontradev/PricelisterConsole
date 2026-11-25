import { COUNTRIES_LIST } from '../../DataModel.js';

/**
 * regionSchema.js
 * Source of truth for Chained Country -> Region[] -> SubRegion[] validation.
 */
export const validateCountryPreset = (data, existingPresets = [], isUpdate = false, currentId = null) => {
    const errors = [];

    if (!data.country || typeof data.country !== 'string' || data.country.trim() === '') {
        errors.push('Country selection is required from the fixed workspace country list.');
    } else {
        const matched = COUNTRIES_LIST.find(c => c.name.toLowerCase() === data.country.trim().toLowerCase());
        if (!matched) {
            errors.push('Country must be selected from the fixed workspace country list.');
        }
    }

    if (errors.length === 0 && !isUpdate) {
        const normCountry = data.country.trim().toLowerCase();
        const dup = (existingPresets || []).find(p => {
            if (!p) return false;
            return (p.country || '').trim().toLowerCase() === normCountry;
        });
        if (dup) {
            errors.push(`Country "${data.country.trim()}" already exists in Country & Region.`);
        }
    }

    if (Array.isArray(data.regions)) {
        const regNames = new Set();
        data.regions.forEach(r => {
            const rn = (r?.name || '').trim();
            if (!rn) {
                errors.push('Region name cannot be empty.');
                return;
            }
            const rnKey = rn.toLowerCase();
            if (regNames.has(rnKey)) {
                errors.push(`Duplicate region "${rn}" in ${data.country}.`);
            }
            regNames.add(rnKey);

            if (Array.isArray(r.subRegions)) {
                const srNames = new Set();
                r.subRegions.forEach(sr => {
                    const sn = (typeof sr === 'string' ? sr : (sr?.name || '')).trim();
                    if (!sn) return;
                    const snKey = sn.toLowerCase();
                    if (srNames.has(snKey)) {
                        errors.push(`Duplicate sub-region "${sn}" under "${rn}".`);
                    }
                    srNames.add(snKey);
                });
            }
        });
    }

    if (errors.length > 0) {
        throw new Error(errors.join(' '));
    }

    return true;
};
