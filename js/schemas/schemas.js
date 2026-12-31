/**
 * schemas.js
 * Unified, hardened source of truth for entity validation across PriceLister.
 * Consolidates: business, category, client, customer, customerPanel,
 * invoice, invoiceItem, order, product, and region schemas.
 */

import { COUNTRIES_LIST } from '../../DataModel.js';

const assertObject = (data, label) => {
    if (!data || typeof data !== 'object') {
        throw new Error(`${label} data must be a valid object.`);
    }
};

const isFiniteNumber = (v) => typeof v === 'number' && Number.isFinite(v);

const throwIfErrors = (errors) => {
    if (errors.length > 0) {
        throw new Error(errors.join(' '));
    }
    return true;
};

/* ==========================================================================
   CUSTOMER
   ========================================================================== */
export const validateCustomer = (data) => {
    assertObject(data, 'Customer');
    const errors = [];

    if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') {
        errors.push('Customer Name is required.');
    }
    if (data.phone && typeof data.phone !== 'string') errors.push('Phone must be text.');
    if (data.email && typeof data.email !== 'string') errors.push('Email must be text.');
    if (data.address && typeof data.address !== 'string') errors.push('Address must be text.');
    if (data.country && typeof data.country !== 'string') errors.push('Country must be text.');
    if (data.region && typeof data.region !== 'string') errors.push('Region must be text.');
    if (data.subRegion && typeof data.subRegion !== 'string') errors.push('Sub-region must be text.');

    return throwIfErrors(errors);
};

/* ==========================================================================
   BUSINESS
   ========================================================================== */
export const validateBusiness = (data) => {
    assertObject(data, 'Business');
    const errors = [];

    if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') {
        errors.push('Business Name is required.');
    }
    if (data.phone && typeof data.phone !== 'string') errors.push('Business Phone must be text.');
    if (data.email && typeof data.email !== 'string') errors.push('Business Email must be text.');
    if (data.address && typeof data.address !== 'string') errors.push('Business Address must be text.');
    if (data.country && typeof data.country !== 'string') errors.push('Country must be text.');
    if (data.region && typeof data.region !== 'string') errors.push('Region must be text.');
    if (data.subRegion && typeof data.subRegion !== 'string') errors.push('Sub-region must be text.');

    return throwIfErrors(errors);
};

/* ==========================================================================
   CLIENT
   ========================================================================== */
export const validateClient = (data) => {
    assertObject(data, 'Client');
    const errors = [];

    if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') {
        errors.push('Client Name is required.');
    }
    if (data.isClient !== undefined && typeof data.isClient !== 'boolean') {
        errors.push('isClient must be a boolean.');
    }
    if (data.phone && typeof data.phone !== 'string') errors.push('Phone must be text.');
    if (data.email && typeof data.email !== 'string') errors.push('Email must be text.');
    if (data.address && typeof data.address !== 'string') errors.push('Address must be text.');
    if (data.country && typeof data.country !== 'string') errors.push('Country must be text.');
    if (data.region && typeof data.region !== 'string') errors.push('Region must be text.');
    if (data.subRegion && typeof data.subRegion !== 'string') errors.push('Sub-region must be text.');

    return throwIfErrors(errors);
};

/* ==========================================================================
   CATEGORY
   ========================================================================== */
export const validateCategory = (data, existingCategories, isUpdate = false) => {
    assertObject(data, 'Category');
    const errors = [];
    const hasValidName = typeof data.name === 'string' && data.name.trim() !== '';

    if (!hasValidName) {
        errors.push('Category Name is required.');
    } else if (data.name.trim().length > 100) {
        errors.push('Category Name is too long.');
    }

    if (data.color && typeof data.color !== 'string') {
        errors.push('Color must be text.');
    }

    // Fixed: guard duplicate check behind hasValidName to prevent TypeError on missing name
    if (hasValidName && Array.isArray(existingCategories)) {
        const nameLower = data.name.trim().toLowerCase();
        const isDuplicate = existingCategories.some(cat =>
            cat && typeof cat.name === 'string' &&
            cat.name.trim().toLowerCase() === nameLower &&
            (!isUpdate || cat.uniqueId !== data.uniqueId)
        );
        if (isDuplicate) {
            errors.push('A category with this name already exists.');
        }
    }

    return throwIfErrors(errors);
};

/* ==========================================================================
   PRODUCT
   ========================================================================== */
export const validateProduct = (data, isPartial = false) => {
    assertObject(data, 'Product');
    const errors = [];

    if (!isPartial) {
        if (!data.name || typeof data.name !== 'string' || data.name.trim() === '') {
            errors.push('Product Name is required.');
        }
        if (data.salePrice === undefined || data.salePrice === null || !isFiniteNumber(data.salePrice) || data.salePrice < 0) {
            errors.push('Sale Price must be a valid non-negative number.');
        }
        if (!data.category || typeof data.category !== 'string' || data.category.trim() === '') {
            errors.push('Category is required.');
        }
        if (data.quantity !== undefined && data.quantity !== null && (!isFiniteNumber(data.quantity) || data.quantity < 0 || !Number.isInteger(data.quantity))) {
            errors.push('Quantity must be a valid non-negative integer.');
        }
    } else {
        if (data.name !== undefined && (!data.name || typeof data.name !== 'string' || data.name.trim() === '')) {
            errors.push('Product Name is required.');
        }
        if (data.salePrice !== undefined && (data.salePrice === null || !isFiniteNumber(data.salePrice) || data.salePrice < 0)) {
            errors.push('Sale Price must be a valid non-negative number.');
        }
        if (data.category !== undefined && (!data.category || typeof data.category !== 'string' || data.category.trim() === '')) {
            errors.push('Category is required.');
        }
        if (data.quantity !== undefined && data.quantity !== null && (!isFiniteNumber(data.quantity) || data.quantity < 0 || !Number.isInteger(data.quantity))) {
            errors.push('Quantity must be a valid non-negative integer.');
        }
    }

    if (data.price !== undefined && data.price !== null && (!isFiniteNumber(data.price) || data.price < 0)) {
        errors.push('Cost Price must be a valid non-negative number.');
    }
    if (data.basePrice !== undefined && data.basePrice !== null && (!isFiniteNumber(data.basePrice) || data.basePrice < 0)) {
        errors.push('Base Price must be a valid non-negative number.');
    }
    if (data.mrp !== undefined && data.mrp !== null && (!isFiniteNumber(data.mrp) || data.mrp < 0)) {
        errors.push('MRP must be a valid non-negative number.');
    }

    if (data.sizeWeight && typeof data.sizeWeight !== 'string') errors.push('Size/Weight must be text.');
    if (data.mfgDate && typeof data.mfgDate !== 'string') errors.push('Manufacturing Date must be text.');
    if (data.expDate && typeof data.expDate !== 'string') errors.push('Expiration Date must be text.');

    if (typeof data.mfgDate === 'string' && /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(data.mfgDate.trim())) {
        errors.push('Manufacturing Date cannot be YYYY-MM-DD. Use DD-MM-YYYY or MM-DD-YYYY.');
    }
    if (typeof data.expDate === 'string' && /^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(data.expDate.trim())) {
        errors.push('Expiration Date cannot be YYYY-MM-DD. Use DD-MM-YYYY or MM-DD-YYYY.');
    }

    if (data.note && typeof data.note !== 'string') errors.push('Note must be text.');
    if (data.upcCode && typeof data.upcCode !== 'string') errors.push('UPC Code must be text.');
    if (data.color && typeof data.color !== 'string') errors.push('Color must be text.');

    return throwIfErrors(errors);
};

/* ==========================================================================
   INVOICE ITEM & INVOICE
   ========================================================================== */
export const validateInvoiceItem = (data) => {
    assertObject(data, 'Invoice item');
    const errors = [];

    if (data.productId === undefined || data.productId === null || (typeof data.productId !== 'string' && typeof data.productId !== 'number')) {
        errors.push('Product ID is required.');
    }
    if (data.productName === undefined || data.productName === null || typeof data.productName !== 'string') {
        errors.push('Product Name snapshot is required.');
    }
    if (data.quantity === undefined || data.quantity === null || !isFiniteNumber(data.quantity) || data.quantity <= 0) {
        errors.push('Item quantity must be a positive number.');
    }
    if (data.unitPrice === undefined || data.unitPrice === null || !isFiniteNumber(data.unitPrice) || data.unitPrice < 0) {
        errors.push('Unit Price must be a valid non-negative number.');
    }
    if (data.totalPrice !== undefined && !isFiniteNumber(data.totalPrice)) {
        errors.push('Total Price must be a valid number.');
    }
    if (data.unitCost !== undefined && !isFiniteNumber(data.unitCost)) {
        errors.push('Unit Cost must be a valid number.');
    }
    if (data.itemProfit !== undefined && !isFiniteNumber(data.itemProfit)) {
        errors.push('Item Profit must be a valid number.');
    }

    return throwIfErrors(errors);
};

export const validateInvoice = (data) => {
    assertObject(data, 'Invoice');
    const errors = [];

    if (data.isBusinessInvoice !== undefined && typeof data.isBusinessInvoice !== 'boolean') {
        errors.push('isBusinessInvoice must be a boolean.');
    }
    if (!data.businessId || typeof data.businessId !== 'string' || data.businessId.trim() === '') {
        errors.push('Issuer Business is required.');
    }

    if (data.isBusinessInvoice) {
        if (!data.clientId || typeof data.clientId !== 'string' || data.clientId.trim() === '') {
            errors.push('Client (Billed To) is required for a Business Invoice.');
        }
        if (!data.title || typeof data.title !== 'string' || data.title.trim() === '') {
            errors.push('Invoice Title is required.');
        }
        const invNum = data.invoiceNumber || data.busInvNumber;
        if (!invNum || typeof invNum !== 'string' || invNum.trim() === '') {
            errors.push('Business Invoice Number is required.');
        }
    } else {
        if (!data.customerName || typeof data.customerName !== 'string' || data.customerName.trim() === '') {
            errors.push('Customer Name is required.');
        }
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
        errors.push('Invoice must contain at least one item.');
    } else {
        data.items.forEach((item, index) => {
            try {
                validateInvoiceItem(item);
            } catch (err) {
                errors.push(`Item ${index + 1}: ${err.message}`);
            }
        });
    }

    if (data.discountPercent !== undefined && (!isFiniteNumber(data.discountPercent) || data.discountPercent < 0 || data.discountPercent > 100)) {
        errors.push('Discount Percent must be a number between 0 and 100.');
    }
    if (data.additionalCut !== undefined && !isFiniteNumber(data.additionalCut)) {
        errors.push('Additional Cut must be a valid number.');
    }
    if (data.taxPercent !== undefined && (!isFiniteNumber(data.taxPercent) || data.taxPercent < 0 || data.taxPercent > 100)) {
        errors.push('Tax Percent must be a number between 0 and 100.');
    }
    if (data.shippingCost !== undefined && (!isFiniteNumber(data.shippingCost) || data.shippingCost < 0)) {
        errors.push('Shipping Cost must be a valid non-negative number.');
    }

    return throwIfErrors(errors);
};

/* ==========================================================================
   ORDER
   ========================================================================== */
export const validateOrder = (data) => {
    assertObject(data, 'Order');
    const errors = [];

    if (!data.customerName || typeof data.customerName !== 'string' || data.customerName.trim().length < 2) {
        errors.push('Customer Name is required (minimum 2 characters).');
    }
    if (!data.customerPhone || typeof data.customerPhone !== 'string' || data.customerPhone.trim().length < 5) {
        errors.push('Customer Phone is required (minimum 5 digits).');
    }
    if (!data.customerAddress || typeof data.customerAddress !== 'string' || data.customerAddress.trim().length < 3) {
        errors.push('Delivery Address is required.');
    }

    if (!Array.isArray(data.items) || data.items.length === 0) {
        errors.push('Order must contain at least one product.');
    } else {
        data.items.forEach((item, index) => {
            if (!item || typeof item !== 'object') {
                errors.push(`Item #${index + 1}: Invalid item entry.`);
                return;
            }
            if (!item.productName || typeof item.productName !== 'string' || item.productName.trim() === '') {
                errors.push(`Item #${index + 1}: Product name is required.`);
            }
            if (!isFiniteNumber(item.quantity) || item.quantity <= 0) {
                errors.push(`Item #${index + 1}: Quantity must be a positive number.`);
            }
            if (!isFiniteNumber(item.unitPrice) || item.unitPrice < 0) {
                errors.push(`Item #${index + 1}: Unit price must be a non-negative number.`);
            }
        });
    }

    return throwIfErrors(errors);
};

/* ==========================================================================
   CUSTOMER PANEL SETTINGS
   ========================================================================== */
export const VALID_DEPLOY_COUNTRIES = [
    'Global', 'United States', 'Bangladesh', 'India', 'Canada',
    'United Kingdom', 'Australia', 'Germany', 'France', 'United Arab Emirates',
    'Saudi Arabia', 'Singapore', 'Malaysia', 'Japan', 'Italy', 'Spain',
    'Brazil', 'Mexico', 'Netherlands', 'South Africa', 'Pakistan',
    'Indonesia', 'Turkey', 'Sweden', 'Switzerland', 'Qatar'
];

export const VALID_BRANDING_MODES = ['PRICELISTER', 'CUSTOM', 'WORKSPACE'];

export const validateCustomerPanelSettings = (data) => {
    assertObject(data, 'Customer panel settings');
    const errors = [];

    if (data.storeName && typeof data.storeName === 'string' && data.storeName.trim().length === 0) {
        errors.push('Store Title cannot be empty.');
    }
    if (data.brandingMode && !VALID_BRANDING_MODES.includes(data.brandingMode)) {
        errors.push(`Branding mode must be one of: ${VALID_BRANDING_MODES.join(', ')}.`);
    }
    if (data.deployCountry && typeof data.deployCountry === 'string' && !VALID_DEPLOY_COUNTRIES.includes(data.deployCountry)) {
        if (!data.deployCountry.includes(',') && !data.deployCountry.includes('Global')) {
            errors.push('Please select a valid deploy country from the supported list.');
        }
    }
    if (data.customSlug && typeof data.customSlug === 'string') {
        const sanitized = data.customSlug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
        if (data.customSlug.trim() !== '' && sanitized.length < 2) {
            errors.push('Custom link slug must be at least 2 characters long.');
        }
    }

    return throwIfErrors(errors);
};

/* ==========================================================================
   COUNTRY / REGION PRESET
   ========================================================================== */
export const validateCountryPreset = (data, existingPresets = [], isUpdate = false, currentId = null) => {
    assertObject(data, 'Country preset');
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

    return throwIfErrors(errors);
};
