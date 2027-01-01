/**
 * Application Utilities
 */

export const generateUniqueId = (prefix = 'ID') => {
    return `${prefix}-${Math.random().toString(36).substr(2, 9).toUpperCase()}-${Date.now().toString(36)}`;
};

export const getAppCurrencySymbol = () => {
    try {
        return (localStorage.getItem('pricelister_currency_symbol') || '$').substring(0, 3);
    } catch (e) {
        return '$';
    }
};

export const setAppCurrencySymbol = (symbol) => {
    try {
        const clean = (symbol || '$').trim().substring(0, 3) || '$';
        localStorage.setItem('pricelister_currency_symbol', clean);
        window.dispatchEvent(new CustomEvent('pricelister-currency-changed', { detail: { currency: clean } }));
        return clean;
    } catch (e) {
        return '$';
    }
};

export const formatCurrency = (amount, customSymbol = null) => {
    const sym = (customSymbol !== null ? customSymbol : getAppCurrencySymbol()).trim().substring(0, 3) || '$';
    const num = Number(amount) || 0;
    const formattedNum = num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const separator = /^[A-Za-z]+$/.test(sym) ? ' ' : '';
    return `${sym}${separator}${formattedNum}`;
};

export const DATE_FORMAT_OPTIONS = [
    { value: 'DMY', group: 'Standard Order', label: 'DMY — Day-Month-Year (DD-MM-YYYY)', shortLabel: 'DMY', pattern: 'DD-MM-YYYY', example: '31-01-2027', aliases: 'dd-mm-yyyy, dd.mm.yyyy, dd/mm/yyyy, dd-mm-yy' },
    { value: 'MDY', group: 'Standard Order', label: 'MDY — Month-Day-Year (MM-DD-YYYY)', shortLabel: 'MDY', pattern: 'MM-DD-YYYY', example: '01-31-2027', aliases: 'mm-dd-yyyy, mm.dd.yyyy, mm/dd/yyyy, mm-dd-yy' },
    { value: 'YMD', group: 'Standard Order', label: 'YMD — Year-Month-Day (YYYY-MM-DD)', shortLabel: 'YMD', pattern: 'YYYY-MM-DD', example: '2027-01-31', aliases: 'yyyy-mm-dd, yyyy.mm.dd, yyyy/mm/dd, yyyy-dd-mm' }
];

const COUNTRY_DEFAULT_DATE_ORDER_MAP = {
    US: 'MDY', PH: 'MDY',
    JP: 'YMD', KR: 'YMD', CN: 'YMD', TW: 'YMD',
    CA: 'YMD', SE: 'YMD', HU: 'YMD', ZA: 'YMD'
};

/**
 * Auto-detects and normalizes any date format string (e.g. "mm.dd.yyyy", "mm/dd/yyyy",
 * "dd.mm.yy", "yyyy/mm/dd", "yyyy-dd-mm") into one of the 3 canonical orders: DMY, MDY, or YMD.
 */
export const normalizeDateOrder = (raw = '') => {
    const clean = String(raw || '').trim().toUpperCase().replace(/[./\s]+/g, '-');
    if (!clean) return 'DMY';
    if (clean === 'DMY' || clean === 'MDY' || clean === 'YMD') return clean;
    if (/^M{1,2}-D{1,2}-Y{2,4}$/.test(clean)) return 'MDY';
    if (/^Y{2,4}-(M{1,2}-D{1,2}|D{1,2}-M{1,2})$/.test(clean)) return 'YMD';
    if (/^D{1,2}-M{1,2}-Y{2,4}$/.test(clean)) return 'DMY';
    if (clean.startsWith('MM')) return 'MDY';
    if (clean.startsWith('YY')) return 'YMD';
    return 'DMY';
};

export const getPatternForDateOrder = (order = 'DMY') => {
    const norm = normalizeDateOrder(order);
    if (norm === 'MDY') return 'MM-DD-YYYY';
    if (norm === 'YMD') return 'YYYY-MM-DD';
    return 'DD-MM-YYYY';
};

export const getDefaultDateFormatForCountry = (countryOrCode = '') => {
    const raw = String(countryOrCode || '').trim();
    const upper = raw.toUpperCase();
    if (upper.length === 2 && COUNTRY_DEFAULT_DATE_ORDER_MAP[upper]) {
        return COUNTRY_DEFAULT_DATE_ORDER_MAP[upper];
    }
    const lower = raw.toLowerCase();
    if (lower.includes('united states') || lower === 'usa' || lower.includes('philippines')) return 'MDY';
    if (lower.includes('japan') || lower.includes('korea') || lower.includes('china') || lower.includes('taiwan') || lower.includes('canada') || lower.includes('sweden') || lower.includes('hungary') || lower.includes('south africa')) return 'YMD';
    return 'DMY';
};

export const getDateOrderFromFormat = (fmt = 'DMY') => {
    return normalizeDateOrder(fmt);
};

export const isValidDateFormat = (fmt) => {
    if (!fmt) return false;
    const clean = String(fmt).trim().toUpperCase().replace(/[./\s]+/g, '-');
    return (
        clean === 'DMY' || clean === 'MDY' || clean === 'YMD' ||
        /^(D{1,2}-M{1,2}-Y{2,4}|M{1,2}-D{1,2}-Y{2,4}|Y{2,4}-(M{1,2}-D{1,2}|D{1,2}-M{1,2}))$/.test(clean)
    );
};

export const getAppDateFormat = () => {
    try {
        const wsFmt = (typeof window !== 'undefined' && (window.__activeWorkspace?.dateFormat || window.__activeWorkspace?.date_format)) || '';
        if (wsFmt && isValidDateFormat(wsFmt)) return normalizeDateOrder(wsFmt);
        const stored = localStorage.getItem('pricelister_date_format');
        if (stored && isValidDateFormat(stored)) return normalizeDateOrder(stored);
        const wsCountry = (typeof window !== 'undefined' && (window.__activeWorkspace?.countryCode || window.__activeWorkspace?.country || window.__activeWorkspace?.operatedCountry)) || '';
        if (wsCountry) return getDefaultDateFormatForCountry(wsCountry);
    } catch (e) {}
    return 'DMY';
};

export const setAppDateFormat = (fmt) => {
    const clean = isValidDateFormat(fmt) ? normalizeDateOrder(fmt) : 'DMY';
    try {
        localStorage.setItem('pricelister_date_format', clean);
        if (typeof window !== 'undefined' && window.__activeWorkspace) {
            window.__activeWorkspace.dateFormat = clean;
        }
        window.dispatchEvent(new CustomEvent('pricelister-date-format-changed', { detail: { dateFormat: clean } }));
    } catch (e) {}
    return clean;
};

export const formatDateByPattern = (val, pattern = null) => {
    if (!val && val !== 0) return '';
    let dateObj = null;
    if (val instanceof Date) {
        dateObj = val;
    } else if (typeof val?.toDate === 'function') {
        dateObj = val.toDate();
    } else if (typeof val === 'number') {
        dateObj = new Date(val);
    } else {
        dateObj = parseProductDate(val);
    }
    if (!dateObj || isNaN(dateObj.getTime())) return String(val);

    const activeOrder = (pattern && isValidDateFormat(pattern)) ? normalizeDateOrder(pattern) : getAppDateFormat();
    const fmt = getPatternForDateOrder(activeOrder);
    const dd = String(dateObj.getDate()).padStart(2, '0');
    const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
    const yyyy = String(dateObj.getFullYear());

    return fmt
        .replace('YYYY', yyyy)
        .replace('MM', mm)
        .replace('DD', dd);
};

export const formatDate = (timestamp) => {
    if (!timestamp) return '';
    return formatDateByPattern(timestamp);
};

export const formatExactTimestamp = (val) => {
    if (!val) return 'N/A';
    const date = (typeof val?.toDate === 'function') ? val.toDate() : new Date(val);
    if (isNaN(date.getTime())) return String(val);
    const day = String(date.getDate()).padStart(2, '0');
    const month = date.toLocaleString('en-US', { month: 'long' });
    const year = date.getFullYear();
    let hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'pm' : 'am';
    hours = hours % 12;
    hours = hours ? hours : 12;
    return `${day} (${month}) ${year} ${hours}:${minutes} ${ampm}`;
};

export const escapeHtml = (str) => {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

/**
 * Normalizes input date strings into the required standard DD-MM-YYYY format.
 * Prevents YYYY-MM-DD from ever reaching Firestore, eliminating Android crash vectors.
 * Accepts:
 *   - DD-MM-YYYY or DD/MM/YYYY
 *   - MM-DD-YYYY or MM/DD/YYYY
 *   - YYYY-MM-DD or YYYY/MM/DD (automatically reordered to DD-MM-YYYY)
 *   - Date objects
 */
export const normalizeProductDate = (raw) => {
    if (!raw) return '';
    const str = String(raw).trim();
    if (!str) return '';

    // If YYYY-MM-DD or YYYY/MM/DD
    const isoMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (isoMatch) {
        const y = isoMatch[1];
        const m = String(isoMatch[2]).padStart(2, '0');
        const d = String(isoMatch[3]).padStart(2, '0');
        return `${d}-${m}-${y}`;
    }

    // If DD-MM-YYYY or MM-DD-YYYY with hyphen or slash or dot
    const partMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (partMatch) {
        let p1 = String(partMatch[1]).padStart(2, '0');
        let p2 = String(partMatch[2]).padStart(2, '0');
        const y = partMatch[3];
        // Standardize to DD-MM-YYYY with hyphens
        return `${p1}-${p2}-${y}`;
    }

    // Attempt Date object parsing
    try {
        const dObj = new Date(str);
        if (!isNaN(dObj.getTime())) {
            const d = String(dObj.getDate()).padStart(2, '0');
            const m = String(dObj.getMonth() + 1).padStart(2, '0');
            const y = dObj.getFullYear();
            return `${d}-${m}-${y}`;
        }
    } catch (e) {}

    // Fallback: replace any slashes/dots with hyphens
    return str.replace(/[/.]/g, '-');
};

/**
 * Parses any date format (DD-MM-YYYY, DD.MM.YYYY, DD-MM-YY, MM-DD-YYYY, YYYY-MM-DD, YYYY-DD-MM)
 * into a valid JS Date, using the active workspace date format for ambiguous dates.
 */
export const parseProductDate = (raw, formatHint = null) => {
    if (!raw) return null;
    if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
    if (typeof raw?.toDate === 'function') {
        const d = raw.toDate();
        return isNaN(d.getTime()) ? null : d;
    }
    const str = String(raw).trim();
    if (!str) return null;

    const activeFmt = (formatHint && isValidDateFormat(formatHint)) ? formatHint : getAppDateFormat();
    const order = getDateOrderFromFormat(activeFmt);

    // Check 4-digit year first: YYYY-MM-DD or YYYY-DD-MM
    const ymdMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (ymdMatch) {
        const y = parseInt(ymdMatch[1], 10);
        const n1 = parseInt(ymdMatch[2], 10);
        const n2 = parseInt(ymdMatch[3], 10);
        if (n1 > 12 && n2 <= 12) return new Date(y, n2 - 1, n1); // Definitely YYYY-DD-MM
        if (n2 > 12 && n1 <= 12) return new Date(y, n1 - 1, n2); // Definitely YYYY-MM-DD
        if (order === 'YDM') return new Date(y, n2 - 1, n1);
        return new Date(y, n1 - 1, n2);
    }

    // Check DD-MM-YYYY / MM-DD-YYYY / DD-MM-YY / DD.MM.YY
    const dmyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
    if (dmyMatch) {
        const n1 = parseInt(dmyMatch[1], 10);
        const n2 = parseInt(dmyMatch[2], 10);
        let y = parseInt(dmyMatch[3], 10);
        if (dmyMatch[3].length === 2) {
            y = y >= 70 ? 1900 + y : 2000 + y;
        }

        // If n1 > 12, it is definitely DD-MM-YYYY (day is n1)
        if (n1 > 12 && n2 <= 12) {
            return new Date(y, n2 - 1, n1);
        }
        // If n2 > 12, it is MM-DD-YYYY (month is n1, day is n2)
        if (n2 > 12 && n1 <= 12) {
            return new Date(y, n1 - 1, n2);
        }
        // Respect workspace date order when ambiguous (e.g., 04-05-2027)
        if (order === 'MDY') {
            return new Date(y, n1 - 1, n2);
        }
        return new Date(y, n2 - 1, n1);
    }

    const fallback = new Date(str);
    return isNaN(fallback.getTime()) ? null : fallback;
};



