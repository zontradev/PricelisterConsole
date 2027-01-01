/**
 * DataModel.js - Single source of truth for frontend data structures.
 * Based on existing Android application data concepts.
 */

// Base64 + Timestamp Model (Android Kotlin equivalent)
// Yields exactly 13-character strings like VQI0vLEl3waPb
const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function generateUniqueId() {
    let t = Date.now();
    let id = '';
    
    // First 7 characters based on timestamp (64^7 covers ~139 years of ms)
    for (let i = 0; i < 7; i++) {
        id = BASE64_CHARS.charAt(t % 64) + id;
        t = Math.floor(t / 64);
    }
    
    // Remaining 6 characters of randomness (64^6 = ~68 billion combinations)
    for (let i = 0; i < 6; i++) {
        id += BASE64_CHARS.charAt(Math.floor(Math.random() * 64));
    }
    
    return id;
}

export function generateInvoiceUniqueId() {
    return generateUniqueId();
}

// --- Base34 14-Character Generator (Android ProductViewModel.kt Parity) ---
export function generateWorkspaceId() {
    const chars = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    let time = Date.now();
    const timeSb = [];
    while (time > 0) {
        timeSb.push(chars[time % 34]);
        time = Math.floor(time / 34);
    }
    const timestampPart = timeSb.reverse().join("");
    const randomLen = Math.max(14 - timestampPart.length, 4);
    let randomPart = "";
    for (let i = 0; i < randomLen; i++) {
        randomPart += chars[Math.floor(Math.random() * chars.length)];
    }
    return (timestampPart + randomPart).substring(0, 14);
}

// --- Worker ID Generator (Android ProductViewModel.kt Parity) ---
export function generateWorkerId() {
    const timestampPart = Date.now().toString(36).toUpperCase();
    const chars = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    let randomPart = "";
    for (let i = 0; i < 6; i++) {
        randomPart += chars[Math.floor(Math.random() * chars.length)];
    }
    return timestampPart + randomPart;
}

export const COUNTRIES_LIST = [
    // Europe & UK (DMY)
    { code: 'GB', name: 'United Kingdom', flag: '🇬🇧', iso: 'gb', defaultCurrency: 'GBP', defaultCurrencyName: 'British Pound', defaultSymbol: '£', region: 'England', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'IE', name: 'Ireland', flag: '🇮🇪', iso: 'ie', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'DE', name: 'Germany', flag: '🇩🇪', iso: 'de', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD.MM.YYYY' },
    { code: 'FR', name: 'France', flag: '🇫🇷', iso: 'fr', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'IT', name: 'Italy', flag: '🇮🇹', iso: 'it', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'ES', name: 'Spain', flag: '🇪🇸', iso: 'es', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'PT', name: 'Portugal', flag: '🇵🇹', iso: 'pt', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'NL', name: 'Netherlands', flag: '🇳🇱', iso: 'nl', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'BE', name: 'Belgium', flag: '🇧🇪', iso: 'be', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'AT', name: 'Austria', flag: '🇦🇹', iso: 'at', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD.MM.YYYY' },
    { code: 'CH', name: 'Switzerland', flag: '🇨🇭', iso: 'ch', defaultCurrency: 'CHF', defaultCurrencyName: 'Swiss Franc', defaultSymbol: 'CHF', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD.MM.YYYY' },
    { code: 'PL', name: 'Poland', flag: '🇵🇱', iso: 'pl', defaultCurrency: 'PLN', defaultCurrencyName: 'Polish Zloty', defaultSymbol: 'zł', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD.MM.YYYY' },
    { code: 'GR', name: 'Greece', flag: '🇬🇷', iso: 'gr', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'CZ', name: 'Czech Republic', flag: '🇨🇿', iso: 'cz', defaultCurrency: 'CZK', defaultCurrencyName: 'Czech Koruna', defaultSymbol: 'Kč', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD.MM.YYYY' },
    { code: 'NO', name: 'Norway', flag: '🇳🇴', iso: 'no', defaultCurrency: 'NOK', defaultCurrencyName: 'Norwegian Krone', defaultSymbol: 'kr', region: 'Scandinavia', dateOrder: 'DMY', defaultDateFormat: 'DD.MM.YYYY' },
    { code: 'DK', name: 'Denmark', flag: '🇩🇰', iso: 'dk', defaultCurrency: 'DKK', defaultCurrencyName: 'Danish Krone', defaultSymbol: 'kr', region: 'Scandinavia', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'FI', name: 'Finland', flag: '🇫🇮', iso: 'fi', defaultCurrency: 'EUR', defaultCurrencyName: 'Euro', defaultSymbol: '€', region: 'Scandinavia', dateOrder: 'DMY', defaultDateFormat: 'DD.MM.YYYY' },
    { code: 'SE', name: 'Sweden', flag: '🇸🇪', iso: 'se', defaultCurrency: 'SEK', defaultCurrencyName: 'Swedish Krona', defaultSymbol: 'kr', region: 'Scandinavia', dateOrder: 'YMD', defaultDateFormat: 'YYYY-MM-DD' },
    { code: 'HU', name: 'Hungary', flag: '🇭🇺', iso: 'hu', defaultCurrency: 'HUF', defaultCurrencyName: 'Hungarian Forint', defaultSymbol: 'Ft', region: 'Europe', dateOrder: 'YMD', defaultDateFormat: 'YYYY-MM-DD' },
    { code: 'RO', name: 'Romania', flag: '🇷🇴', iso: 'ro', defaultCurrency: 'RON', defaultCurrencyName: 'Romanian Leu', defaultSymbol: 'lei', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD.MM.YYYY' },
    { code: 'UA', name: 'Ukraine', flag: '🇺🇦', iso: 'ua', defaultCurrency: 'UAH', defaultCurrencyName: 'Ukrainian Hryvnia', defaultSymbol: '₴', region: 'Europe', dateOrder: 'DMY', defaultDateFormat: 'DD.MM.YYYY' },
    { code: 'TR', name: 'Turkey', flag: '🇹🇷', iso: 'tr', defaultCurrency: 'TRY', defaultCurrencyName: 'Turkish Lira', defaultSymbol: '₺', region: 'Eurasia', dateOrder: 'DMY', defaultDateFormat: 'DD.MM.YYYY' },

    // North America (MDY / YMD)
    { code: 'US', name: 'United States', flag: '🇺🇸', iso: 'us', defaultCurrency: 'USD', defaultCurrencyName: 'US Dollar', defaultSymbol: '$', region: 'North America', dateOrder: 'MDY', defaultDateFormat: 'MM-DD-YYYY' },
    { code: 'CA', name: 'Canada', flag: '🇨🇦', iso: 'ca', defaultCurrency: 'CAD', defaultCurrencyName: 'Canadian Dollar', defaultSymbol: 'CA$', region: 'North America', dateOrder: 'YMD', defaultDateFormat: 'YYYY-MM-DD' },
    { code: 'MX', name: 'Mexico', flag: '🇲🇽', iso: 'mx', defaultCurrency: 'MXN', defaultCurrencyName: 'Mexican Peso', defaultSymbol: 'MX$', region: 'Latin America', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },

    // South & Southeast Asia (DMY / MDY)
    { code: 'BD', name: 'Bangladesh', flag: '🇧🇩', iso: 'bd', defaultCurrency: 'BDT', defaultCurrencyName: 'Bangladeshi Taka', defaultSymbol: '৳', region: 'South Asia', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'IN', name: 'India', flag: '🇮🇳', iso: 'in', defaultCurrency: 'INR', defaultCurrencyName: 'Indian Rupee', defaultSymbol: '₹', region: 'South Asia', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'PK', name: 'Pakistan', flag: '🇵🇰', iso: 'pk', defaultCurrency: 'PKR', defaultCurrencyName: 'Pakistani Rupee', defaultSymbol: '₨', region: 'South Asia', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'LK', name: 'Sri Lanka', flag: '🇱🇰', iso: 'lk', defaultCurrency: 'LKR', defaultCurrencyName: 'Sri Lankan Rupee', defaultSymbol: 'Rs', region: 'South Asia', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'NP', name: 'Nepal', flag: '🇳🇵', iso: 'np', defaultCurrency: 'NPR', defaultCurrencyName: 'Nepalese Rupee', defaultSymbol: 'Rs', region: 'South Asia', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'SG', name: 'Singapore', flag: '🇸🇬', iso: 'sg', defaultCurrency: 'SGD', defaultCurrencyName: 'Singapore Dollar', defaultSymbol: 'S$', region: 'Southeast Asia', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'MY', name: 'Malaysia', flag: '🇲🇾', iso: 'my', defaultCurrency: 'MYR', defaultCurrencyName: 'Malaysian Ringgit', defaultSymbol: 'RM', region: 'Southeast Asia', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'ID', name: 'Indonesia', flag: '🇮🇩', iso: 'id', defaultCurrency: 'IDR', defaultCurrencyName: 'Indonesian Rupiah', defaultSymbol: 'Rp', region: 'Southeast Asia', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'TH', name: 'Thailand', flag: '🇹🇭', iso: 'th', defaultCurrency: 'THB', defaultCurrencyName: 'Thai Baht', defaultSymbol: '฿', region: 'Southeast Asia', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'VN', name: 'Vietnam', flag: '🇻🇳', iso: 'vn', defaultCurrency: 'VND', defaultCurrencyName: 'Vietnamese Dong', defaultSymbol: '₫', region: 'Southeast Asia', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'PH', name: 'Philippines', flag: '🇵🇭', iso: 'ph', defaultCurrency: 'PHP', defaultCurrencyName: 'Philippine Peso', defaultSymbol: '₱', region: 'Southeast Asia', dateOrder: 'MDY', defaultDateFormat: 'MM/DD/YYYY' },

    // East Asia (YMD)
    { code: 'JP', name: 'Japan', flag: '🇯🇵', iso: 'jp', defaultCurrency: 'JPY', defaultCurrencyName: 'Japanese Yen', defaultSymbol: '¥', region: 'East Asia', dateOrder: 'YMD', defaultDateFormat: 'YYYY-MM-DD' },
    { code: 'KR', name: 'South Korea', flag: '🇰🇷', iso: 'kr', defaultCurrency: 'KRW', defaultCurrencyName: 'South Korean Won', defaultSymbol: '₩', region: 'East Asia', dateOrder: 'YMD', defaultDateFormat: 'YYYY-MM-DD' },
    { code: 'CN', name: 'China', flag: '🇨🇳', iso: 'cn', defaultCurrency: 'CNY', defaultCurrencyName: 'Chinese Yuan', defaultSymbol: '¥', region: 'East Asia', dateOrder: 'YMD', defaultDateFormat: 'YYYY-MM-DD' },
    { code: 'HK', name: 'Hong Kong', flag: '🇭🇰', iso: 'hk', defaultCurrency: 'HKD', defaultCurrencyName: 'Hong Kong Dollar', defaultSymbol: 'HK$', region: 'East Asia', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'TW', name: 'Taiwan', flag: '🇹🇼', iso: 'tw', defaultCurrency: 'TWD', defaultCurrencyName: 'New Taiwan Dollar', defaultSymbol: 'NT$', region: 'East Asia', dateOrder: 'YMD', defaultDateFormat: 'YYYY-MM-DD' },

    // Middle East (DMY)
    { code: 'AE', name: 'United Arab Emirates', flag: '🇦🇪', iso: 'ae', defaultCurrency: 'AED', defaultCurrencyName: 'UAE Dirham', defaultSymbol: 'د.إ', region: 'Middle East', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'SA', name: 'Saudi Arabia', flag: '🇸🇦', iso: 'sa', defaultCurrency: 'SAR', defaultCurrencyName: 'Saudi Riyal', defaultSymbol: '﷼', region: 'Middle East', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'QA', name: 'Qatar', flag: '🇶🇦', iso: 'qa', defaultCurrency: 'QAR', defaultCurrencyName: 'Qatari Riyal', defaultSymbol: '﷼', region: 'Middle East', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'KW', name: 'Kuwait', flag: '🇰🇼', iso: 'kw', defaultCurrency: 'KWD', defaultCurrencyName: 'Kuwaiti Dinar', defaultSymbol: 'KD', region: 'Middle East', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'OM', name: 'Oman', flag: '🇴🇲', iso: 'om', defaultCurrency: 'OMR', defaultCurrencyName: 'Omani Rial', defaultSymbol: 'OMR', region: 'Middle East', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'BH', name: 'Bahrain', flag: '🇧🇭', iso: 'bh', defaultCurrency: 'BHD', defaultCurrencyName: 'Bahraini Dinar', defaultSymbol: 'BD', region: 'Middle East', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'JO', name: 'Jordan', flag: '🇯🇴', iso: 'jo', defaultCurrency: 'JOD', defaultCurrencyName: 'Jordanian Dinar', defaultSymbol: 'JD', region: 'Middle East', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },
    { code: 'EG', name: 'Egypt', flag: '🇪🇬', iso: 'eg', defaultCurrency: 'EGP', defaultCurrencyName: 'Egyptian Pound', defaultSymbol: 'E£', region: 'Middle East', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },

    // Oceania (DMY)
    { code: 'AU', name: 'Australia', flag: '🇦🇺', iso: 'au', defaultCurrency: 'AUD', defaultCurrencyName: 'Australian Dollar', defaultSymbol: 'AU$', region: 'Oceania', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'NZ', name: 'New Zealand', flag: '🇳🇿', iso: 'nz', defaultCurrency: 'NZD', defaultCurrencyName: 'New Zealand Dollar', defaultSymbol: 'NZ$', region: 'Oceania', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },

    // South America (DMY)
    { code: 'BR', name: 'Brazil', flag: '🇧🇷', iso: 'br', defaultCurrency: 'BRL', defaultCurrencyName: 'Brazilian Real', defaultSymbol: 'R$', region: 'South America', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'AR', name: 'Argentina', flag: '🇦🇷', iso: 'ar', defaultCurrency: 'ARS', defaultCurrencyName: 'Argentine Peso', defaultSymbol: 'AR$', region: 'South America', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'CO', name: 'Colombia', flag: '🇨🇴', iso: 'co', defaultCurrency: 'COP', defaultCurrencyName: 'Colombian Peso', defaultSymbol: 'CO$', region: 'South America', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'CL', name: 'Chile', flag: '🇨🇱', iso: 'cl', defaultCurrency: 'CLP', defaultCurrencyName: 'Chilean Peso', defaultSymbol: 'CL$', region: 'South America', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' },

    // Africa (DMY / YMD)
    { code: 'ZA', name: 'South Africa', flag: '🇿🇦', iso: 'za', defaultCurrency: 'ZAR', defaultCurrencyName: 'South African Rand', defaultSymbol: 'R', region: 'Africa', dateOrder: 'YMD', defaultDateFormat: 'YYYY/MM/DD' },
    { code: 'NG', name: 'Nigeria', flag: '🇳🇬', iso: 'ng', defaultCurrency: 'NGN', defaultCurrencyName: 'Nigerian Naira', defaultSymbol: '₦', region: 'Africa', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'KE', name: 'Kenya', flag: '🇰🇪', iso: 'ke', defaultCurrency: 'KES', defaultCurrencyName: 'Kenyan Shilling', defaultSymbol: 'KSh', region: 'Africa', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'GH', name: 'Ghana', flag: '🇬🇭', iso: 'gh', defaultCurrency: 'GHS', defaultCurrencyName: 'Ghanaian Cedi', defaultSymbol: 'GH₵', region: 'Africa', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },
    { code: 'MA', name: 'Morocco', flag: '🇲🇦', iso: 'ma', defaultCurrency: 'MAD', defaultCurrencyName: 'Moroccan Dirham', defaultSymbol: 'MAD', region: 'Africa', dateOrder: 'DMY', defaultDateFormat: 'DD/MM/YYYY' },

    // Global Fallback
    { code: 'GL', name: 'Global / International', flag: '🌐', iso: 'un', defaultCurrency: 'USD', defaultCurrencyName: 'US Dollar', defaultSymbol: '$', region: 'Global', dateOrder: 'DMY', defaultDateFormat: 'DD-MM-YYYY' }
];

export const WORKSPACE_ROLE_LEVELS = {
    ADMIN: 0,
    CO_ADMIN: 1,
    MANAGER: 2,
    WORKER: 3,
    VISITOR: 4
};

export const PERMISSIONS = {
    WORKSPACE_VIEW: 'workspace.view',
    WORKSPACE_UPDATE_IDENTITY: 'workspace.update_identity',
    WORKSPACE_UPDATE_COUNTRY_CURRENCY: 'workspace.update_country_currency',
    WORKSPACE_MANAGE_MEMBERS: 'workspace.manage_members',
    WORKSPACE_MANAGE_ROLE_TAGS: 'workspace.manage_role_tags',
    WORKSPACE_PROMOTE_MEMBERS: 'workspace.promote_members',
    WORKSPACE_DEMOTE_MEMBERS: 'workspace.demote_members',
    BUSINESS_CREATE: 'business.create',
    BUSINESS_EDIT: 'business.edit',
    INVOICE_CREATE: 'invoice.create',
    INVOICE_EDIT: 'invoice.edit',
    INVOICE_DELETE: 'invoice.delete',
    REPORTS_VIEW: 'reports.view',
    REPORTS_VIEW_PROFIT: 'reports.view_profit',
    DATA_EXPORT: 'data.export',
    DATA_IMPORT: 'data.import'
};

export const WORKSPACE_ROLES = {
    0: {
        level: 0,
        id: 'MARKET_ADMIN',
        name: 'Market Admin (future)',
        defaultTag: 'Market Admin',
        allowedTags: ['Market Admin'],
        canBeRestricted: false,
        canManageMembers: true,
        canChangeSettings: true,
        canViewProfit: true,
        canCreateEdit: true,
        description: 'Global Market Administrator. Platform supreme authority (future capability).',
        permissions: Object.values(PERMISSIONS)
    },
    1: {
        level: 1,
        id: 'ADMIN',
        name: 'Administrator',
        defaultTag: 'Admin',
        allowedTags: ['Admin', 'Owner', 'Leader', 'Author', 'Administrator', 'Boss', 'Founder', 'Director'],
        canBeRestricted: false,
        canManageMembers: true,
        canChangeSettings: true,
        canViewProfit: true,
        canCreateEdit: true,
        description: 'Supreme authority over the workspace. Manages settings, identity, country, currency, invitations, promotions, demotions & role tags.',
        permissions: Object.values(PERMISSIONS)
    },
    2: {
        level: 2,
        id: 'CO_ADMIN',
        name: 'Co-Admin',
        defaultTag: 'Co-Admin',
        allowedTags: ['Co-Admin', 'Manager', 'Assistant', 'Co-Operator', 'Supervisor', 'Coordinator', 'Director', 'Deputy'],
        canBeRestricted: false,
        canManageMembers: true,
        canChangeSettings: false, // Protected workspace ownership/identity restricted to Admin
        canViewProfit: true,
        canCreateEdit: true,
        description: 'Elevated workspace administration. Handles Workers and Visitors. Cannot modify Admin or protected workspace ownership.',
        permissions: [
            PERMISSIONS.WORKSPACE_VIEW,
            PERMISSIONS.WORKSPACE_MANAGE_MEMBERS,
            PERMISSIONS.WORKSPACE_MANAGE_ROLE_TAGS,
            PERMISSIONS.WORKSPACE_PROMOTE_MEMBERS,
            PERMISSIONS.WORKSPACE_DEMOTE_MEMBERS,
            PERMISSIONS.BUSINESS_CREATE,
            PERMISSIONS.BUSINESS_EDIT,
            PERMISSIONS.INVOICE_CREATE,
            PERMISSIONS.INVOICE_EDIT,
            PERMISSIONS.INVOICE_DELETE,
            PERMISSIONS.REPORTS_VIEW,
            PERMISSIONS.REPORTS_VIEW_PROFIT,
            PERMISSIONS.DATA_EXPORT,
            PERMISSIONS.DATA_IMPORT
        ]
    },
    3: {
        level: 3,
        id: 'WORKER',
        name: 'Worker',
        defaultTag: 'Worker',
        allowedTags: ['Worker', 'Staff', 'Employee', 'Member', 'Associate', 'Specialist', 'Operator'],
        canBeRestricted: true,
        canManageMembers: false,
        canChangeSettings: false,
        canViewProfit: false, // Default: profit hidden unless explicitly authorized
        canCreateEdit: true,
        description: 'Standard operator for sales and inventory. Can be restricted from add, update, or delete. Cannot view profit.',
        permissions: [
            PERMISSIONS.WORKSPACE_VIEW,
            PERMISSIONS.INVOICE_CREATE,
            PERMISSIONS.INVOICE_EDIT,
            PERMISSIONS.BUSINESS_CREATE,
            PERMISSIONS.BUSINESS_EDIT
        ]
    },
    4: {
        level: 4,
        id: 'VISITOR',
        name: 'Visitor',
        defaultTag: 'Visitor',
        allowedTags: ['Visitor', 'Observer', 'Guest', 'Auditor'],
        canBeRestricted: true,
        isDefaultRestricted: true,
        canManageMembers: false,
        canChangeSettings: false,
        canViewProfit: false,
        canCreateEdit: false,
        description: 'Read-only observer. Restricted from editing or adding data and strictly cannot view profit.',
        permissions: [
            PERMISSIONS.WORKSPACE_VIEW
        ]
    }
};

export function getRoleLevel(role) {
    if (typeof role === 'number') return Math.max(0, Math.min(4, Math.floor(role)));
    const r = String(role || '').toUpperCase().trim();
    if (r === 'MARKET_ADMIN' || r === '0') return 0;
    if (r === 'ADMIN' || r === 'ADMINISTRATOR' || r === 'CREATOR_ADMIN' || r === 'CREATOR' || r === 'FOUNDER' || r === '1') return 1;
    if (r === 'CO_ADMIN' || r === 'CO-ADMIN' || r === 'COADMIN' || r === '2') return 2;
    if (r === 'WORKER' || r === 'STAFF' || r === 'EMPLOYEE' || r === 'MANAGER' || r === 'STORE_MANAGER' || r === '3') return 3;
    if (r === 'VISITOR' || r === 'GUEST' || r === 'OBSERVER' || r === '4') return 4;
    return 3;
}

export function getRoleMeta(role) {
    const level = getRoleLevel(role);
    return WORKSPACE_ROLES[level] || WORKSPACE_ROLES[3];
}

/**
 * Centralized authorization check
 * @param {Object|number|string} userOrRole - Current member object, role level, or role string
 * @param {string} permission - The required permission string from PERMISSIONS
 * @returns {boolean}
 */
export function hasPermission(userOrRole, permission) {
    if (!userOrRole && userOrRole !== 0) return false;
    
    let level = 3;
    let memberData = null;
    
    if (typeof userOrRole === 'object') {
        memberData = userOrRole;
        level = memberData.workspaceRole !== undefined ? getRoleLevel(memberData.workspaceRole) : getRoleLevel(memberData.role);
    } else {
        level = getRoleLevel(userOrRole);
    }

    // Role 0 (Market Admin) and Role 1 (Administrator) have unrestricted power
    if (level <= 1) return true;

    // Check base permissions of the role
    const roleMeta = WORKSPACE_ROLES[level] || WORKSPACE_ROLES[3];
    let granted = roleMeta.permissions.includes(permission);

    // Apply specific member restrictions if present
    if (memberData) {
        // Profit view override
        if (permission === PERMISSIONS.REPORTS_VIEW_PROFIT) {
            if (memberData.canViewProfit === true) granted = true;
            if (memberData.canViewProfit === false && level !== 0) granted = false;
        }

        // Action restriction overrides (disableAdd, disableUpdate, disableDelete)
        if (memberData.disableAdd && (permission === PERMISSIONS.BUSINESS_CREATE || permission === PERMISSIONS.INVOICE_CREATE || permission === 'product.create')) {
            granted = false;
        }
        if (memberData.disableUpdate && (permission === PERMISSIONS.BUSINESS_EDIT || permission === PERMISSIONS.INVOICE_EDIT || permission === 'product.edit')) {
            granted = false;
        }
        if (memberData.disableDelete && (permission === PERMISSIONS.INVOICE_DELETE || permission === 'product.delete')) {
            granted = false;
        }
        if (level === 4) {
            // Visitors strictly cannot edit or add
            if (permission !== PERMISSIONS.WORKSPACE_VIEW) granted = false;
        }
    }

    return granted;
}

/**
 * Hierarchy Authority Rule: Can the actor manage the target?
 * - Role 0 (Admin) can manage anyone (except another action that removes the last admin).
 * - Role 1 (Co-Admin) can manage roles 2, 3, 4. Cannot manage Role 0 or another Role 1.
 * - Roles 2, 3, 4 cannot manage any member.
 */
export function canManageMember(actingRole, targetRole) {
    const actorLevel = getRoleLevel(actingRole);
    const targetLevel = getRoleLevel(targetRole);

    if (actorLevel === 0) return true;
    if (actorLevel === 1) {
        return targetLevel > 1; // Can manage 2, 3, 4
    }
    return false;
}

/**
 * Can the actor edit the target's role tag?
 * - Members cannot change their own tag unless authorized:
 *   - Admin can change their own and anyone else's tag.
 *   - Co-Admin can change their own and roles 2, 3, 4 tags.
 *   - Lower roles cannot change any tag.
 */
export function canChangeRoleTag(actingRole, targetRole, isSelf = false) {
    const actorLevel = getRoleLevel(actingRole);
    if (actorLevel === 0) return true;
    if (actorLevel === 1) {
        if (isSelf) return true;
        const targetLevel = getRoleLevel(targetRole);
        return targetLevel > 1;
    }
    return false;
}

/**
 * Can the actor promote or demote a target to a target role level?
 * - Actor level 0 (Admin): can set any level 1..4 (cannot demote last admin).
 * - Actor level 1 (Co-Admin): can only promote/demote between 2, 3, 4. Cannot touch 0 or 1, and cannot promote anyone to 0 or 1.
 * - Lower roles cannot promote/demote.
 */
export function canPromoteDemote(actingRole, fromRole, toRoleLevel) {
    const actorLevel = getRoleLevel(actingRole);
    const targetLevel = getRoleLevel(fromRole);
    const newLevel = getRoleLevel(toRoleLevel);

    if (actorLevel === 0) {
        return newLevel >= 0 && newLevel <= 4;
    }
    if (actorLevel === 1) {
        // Co-admin cannot modify role 0 or 1, and cannot promote to role 0 or 1
        if (targetLevel <= 1) return false;
        if (newLevel <= 1) return false;
        return true;
    }
    return false;
}

export class WorkspaceInfo {
    constructor(data = {}) {
        this.workspaceId = data.workspaceId || generateWorkspaceId();
        this.name = data.name || "";
        this.tradeName = data.tradeName || data.shopName || "";
        
        // Independent Country and Region
        this.country = data.country || data.operatedCountry || "United Kingdom";
        this.operatedCountry = data.operatedCountry || data.country || "United Kingdom";
        this.countryCode = data.countryCode || "GB";
        this.region = data.region || "";
        this.saleGeography = data.saleGeography === 'MULTI_COUNTRY' ? 'MULTI_COUNTRY' : 'SINGLE_COUNTRY';
        this.saleGeography = data.saleGeography === 'MULTI_COUNTRY' ? 'MULTI_COUNTRY' : 'SINGLE_COUNTRY';

        // Independent Currency fields
        this.currencyCode = data.currencyCode || "EUR";
        this.currencyName = data.currencyName || "Euro";
        this.currencySymbol = data.currencySymbol || data.currency || "€";
        this.currency = this.currencySymbol;

        this.industry = data.industry || data.category || "General Commercial";
        this.tagline = data.tagline || data.description || "";
        this.description = data.description || data.tagline || "Main";
        this.website = data.website || "";
        this.taxId = data.taxId || data.vatNumber || "";
        this.phone = data.phone || "";
        this.supportPhone = data.supportPhone || "";
        this.email = data.email || data.adminEmail || "";
        this.address = data.address || data.businessAddress || "";
        this.businessAddress = this.address;
        this.logoUrl = data.logoUrl || data.logo || "";
        this.logo = this.logoUrl;
        this.bannerUrl = data.bannerUrl || data.banner || "";
        this.banner = this.bannerUrl;
        this.adminEmail = data.adminEmail || data.email || "";
        this.adminName = data.adminName || "";
        this.adminId = data.adminId || generateWorkerId();
        
        // System Role & Role Tag
        this.role = data.role || "CREATOR_ADMIN";
        this.workspaceRole = data.workspaceRole !== undefined ? Number(data.workspaceRole) : getRoleLevel(data.role);
        this.roleTag = data.roleTag || data.customTag || (this.workspaceRole === 0 ? "Founder" : "Administrator");
        this.workspaceStatus = data.workspaceStatus || "Active";
        
        this.createdAt = Number(data.createdAt) || Date.now();
        this.workersCount = Number(data.workersCount) || 0;
        this.adminProductCount = Number(data.adminProductCount) || 0;
        this.adminInvoiceCount = Number(data.adminInvoiceCount) || 0;
        this.adminCategoryCount = Number(data.adminCategoryCount) || 0;
        this.adminBusinessCount = Number(data.adminBusinessCount) || 0;
        this.adminClientCount = Number(data.adminClientCount) || 0;
        this.adminTotalDeleted = Number(data.adminTotalDeleted) || 0;
        this.adminTotalDeletedCount = Number(data.adminTotalDeletedCount) || 0;
    }
}

export class Invoice {
    constructor(data = {}) {
        this.additionalCut = Number(data.additionalCut) || 0.0;
        this.busInvNumber = data.busInvNumber || data.invoiceNumber || "";
        this.businessAddress = data.businessAddress || "";
        this.businessEmail = data.businessEmail || "";
        this.businessId = data.businessId || "";
        this.businessName = data.businessName || "";
        this.businessPhone = data.businessPhone || "";
        this.clientAddress = data.clientAddress || "";
        this.clientEmail = data.clientEmail || "";
        this.clientPhone = data.clientPhone || "";
        this.clientId = data.clientId || "";
        this.creatorId = data.creatorId || "";
        this.customerId = data.customerId || "";
        this.customerName = data.customerName || "";
        this.customerNumber = data.customerNumber !== undefined ? String(data.customerNumber) : "";
        this.discountPercent = Number(data.discountPercent) || 0.0;
        this.invoiceNumber = data.invoiceNumber || data.busInvNumber || "";
        this.isBusinessInvoice = data.isBusinessInvoice !== undefined ? Boolean(data.isBusinessInvoice) : false;
        this.items = (data.items || []).map((item, index) => {
            const rawProdId = item.productRefId || (typeof item.productId === 'string' && isNaN(Number(item.productId)) ? item.productId : null);
            const intId = (item.productId !== null && item.productId !== undefined && !isNaN(Number(item.productId)))
                ? Math.trunc(Number(item.productId))
                : (index + 1);
            return new InvoiceItem({
                ...item,
                productId: intId,
                productRefId: rawProdId || item.productRefId || null
            });
        });
        this.note = data.note !== undefined ? String(data.note) : "";
        this.shippingCost = Number(data.shippingCost) || 0.0;
        this.status = data.status || "Paid"; // "Paid", "Unpaid", "Draft"
        this.taxPercent = Number(data.taxPercent) || 0.0;
        this.timestamp = Number(data.timestamp) || Date.now();
        this.title = data.title || "Invoice";
        this.totalPrice = Number(data.totalPrice) || 0.0;
        this.totalProfit = Number(data.totalProfit) || 0.0;
        this.uniqueId = data.uniqueId || generateInvoiceUniqueId();
    }
}

export class InvoiceItem {
    constructor(data = {}) {
        let pId = data.productId;
        if (pId !== null && pId !== undefined && pId !== '' && !isNaN(Number(pId)) && typeof pId !== 'boolean') {
            const num = Number(pId);
            pId = Math.trunc(num);
        } else if (pId === undefined) {
            pId = null;
        }

        this.itemProfit = Number(data.itemProfit) !== undefined && !isNaN(Number(data.itemProfit)) 
            ? Number(data.itemProfit) 
            : 0.0;
        this.productId = pId;
        this.productRefId = data.productRefId || (typeof data.productId === 'string' && isNaN(Number(data.productId)) ? data.productId : null);
        this.productName = data.productName || "";
        this.quantity = Number(data.quantity) || 1;
        this.totalPrice = Number(data.totalPrice) !== undefined && !isNaN(Number(data.totalPrice)) 
            ? Number(data.totalPrice) 
            : (this.quantity * (Number(data.unitPrice) || 0.0));
        this.unitCost = Number(data.unitCost) || 0.0;
        this.unitPrice = Number(data.unitPrice) || 0.0;
    }
}

export class Product {
    constructor(data = {}) {
        this.id = data.id || null; // Firebase document ID
        this.uniqueId = data.uniqueId || generateUniqueId();
        this.name = data.name || "";
        this.sizeWeight = data.sizeWeight || "";
        this.quantity = data.quantity || 0;
        this.price = data.price || 0.0; // cost price
        this.salePrice = data.salePrice || 0.0;
        this.basePrice = data.basePrice || 0.0;
        this.mrp = data.mrp || 0.0;
        this.mfgDate = data.mfgDate || "";
        this.expDate = data.expDate || "";
        this.note = data.note || "";
        this.category = data.category || ""; // Maps to Category ID
        this.upcCode = data.upcCode || "";
        this.imageUri = data.imageUri || "";
        this.variations = data.variations || []; 
        this.labelColor = data.labelColor || data.color || ""; // REPLACED: color -> labelColor
        this.timestamp = data.timestamp || Date.now();
        this.updatedTimestamp = data.updatedTimestamp || Date.now();
        this.creatorId = data.creatorId || "";
        this.workspaceId = data.workspaceId || "";
        // Note: isArchive is kept for web UI functionality. If Android crashes, we can remove it.
        this.isArchive = data.isArchive !== undefined ? data.isArchive : false;
    }
}

export class BusinessProfile {
    constructor(data = {}) {
        this.address = data.address || "";
        this.email = data.email || "";
        this.id = data.id || null;
        this.invoiceCount = Number(data.invoiceCount) || 0;
        this.name = data.name || "";
        this.phone = data.phone || "";
        this.imageUrl = data.imageUrl || data.imageUri || "";
        this.imageUri = data.imageUri || data.imageUrl || "";
        this.tags = Array.isArray(data.tags) ? data.tags : (data.tags ? String(data.tags).split(',').map(s => s.trim()) : []);
        this.notes = data.notes || data.note || "";
        this.status = data.status || "Active";
        this.timestamp = Number(data.timestamp) || Date.now();
        this.uniqueId = data.uniqueId || generateInvoiceUniqueId();
        this.updatedTimestamp = data.updatedTimestamp || Date.now();
        this.creatorId = data.creatorId || "";
        this.isPrimary = Boolean(data.isPrimary) || false;
        this.country = data.country || "";
        this.region = data.region || "";
        this.subRegion = data.subRegion || "";
        this.regionId = data.regionId || "";
    }
}

export class ClientProfile {
    constructor(data = {}) {
        this.id = data.id || null;
        this.workspaceId = data.workspaceId || "";
        this.uniqueId = data.uniqueId || generateInvoiceUniqueId();
        this.isClient = data.isClient !== undefined ? data.isClient : true;
        this.name = data.name || "";
        this.phone = data.phone || "";
        this.address = data.address || "";
        this.email = data.email || "";
        this.country = data.country || "";
        this.region = data.region || "";
        this.subRegion = data.subRegion || "";
        this.regionId = data.regionId || "";
        this.imageUrl = data.imageUrl || data.imageUri || "";
        this.imageUri = data.imageUri || data.imageUrl || "";
        this.tags = Array.isArray(data.tags) ? data.tags : (data.tags ? String(data.tags).split(',').map(s => s.trim()) : []);
        this.notes = data.notes || data.note || "";
        this.status = data.status || "Active";
        this.creatorId = data.creatorId || "";
        this.timestamp = data.timestamp || Date.now();
    }
}

export class CustomerProfile {
    constructor(data = {}) {
        this.id = data.id || null;
        this.workspaceId = data.workspaceId || "";
        this.uniqueId = data.uniqueId || generateInvoiceUniqueId();
        this.isClient = data.isClient !== undefined ? data.isClient : false; // Required by Android
        this.name = data.name || "";
        this.phone = data.phone || "";
        this.address = data.address || "";
        this.email = data.email || "";
        this.country = data.country || "";
        this.region = data.region || "";
        this.subRegion = data.subRegion || "";
        this.regionId = data.regionId || "";
        this.imageUrl = data.imageUrl || data.imageUri || "";
        this.imageUri = data.imageUri || data.imageUrl || "";
        this.tags = Array.isArray(data.tags) ? data.tags : (data.tags ? String(data.tags).split(',').map(s => s.trim()) : []);
        this.notes = data.notes || data.note || "";
        this.status = data.status || "Active";
        this.creatorId = data.creatorId || "";
        this.timestamp = data.timestamp || Date.now();
    }
}

export class Region {
    constructor(data = {}) {
        this.id = data.id || null;
        this.country = data.country || "";
        this.countryCode = data.countryCode || "";
        this.isNative = Boolean(data.isNative);
        // Chained hierarchy: 1 Country preset holds multiple Regions, each holding multiple Sub-Regions
        this.regions = Array.isArray(data.regions)
            ? data.regions.map(r => ({
                regionId: r.regionId || generateUniqueId(),
                name: String(r.name || r.region || "").trim(),
                subRegions: Array.isArray(r.subRegions)
                    ? r.subRegions.map(sr => ({
                        subRegionId: sr.subRegionId || generateUniqueId(),
                        name: String(typeof sr === 'string' ? sr : (sr.name || sr.subRegion || "")).trim()
                    })).filter(sr => sr.name)
                    : []
            })).filter(r => r.name)
            : (data.region ? [{
                regionId: data.regionId || generateUniqueId(),
                name: String(data.region).trim(),
                subRegions: data.subRegion ? [{ subRegionId: generateUniqueId(), name: String(data.subRegion).trim() }] : []
            }] : []);
        this.creatorId = data.creatorId || "";
        this.uniqueId = data.uniqueId || generateUniqueId();
        this.timestamp = Number(data.timestamp) || Date.now();
        this.updateTimestamp = Number(data.updateTimestamp || data.updatedTimestamp) || Date.now();
        this.updatedTimestamp = this.updateTimestamp;
    }
}

export class Category {
    constructor(data = {}) {
        this.id = data.id || null;
        this.uniqueId = data.uniqueId || generateInvoiceUniqueId(); // standardizing internal ID naming
        this.name = data.name || data.displayName || ""; // standardizing name
        this.color = data.color || "#cccccc"; // NEW: color
        this.timestamp = data.timestamp || Date.now();
        this.updatedTimestamp = data.updatedTimestamp || Date.now(); // NEW: updatedTimestamp
        this.creatorId = data.creatorId || null;
    }
}

export class UserRole {
    static CREATOR_ADMIN = 'CREATOR_ADMIN';
    static CO_ADMIN = 'CO_ADMIN';
    static WORKER = 'WORKER';
}

export class WorkerPermission {
    constructor(data = {}) {
        this.isRestricted = data.isRestricted || false;
        this.disableAdd = data.disableAdd || false;
        this.disableUpdate = data.disableUpdate || false;
        this.disableDelete = data.disableDelete || false;
    }
}

export class WorkspaceMember {
    constructor(data = {}) {
        this.membershipId = data.membershipId || generateUniqueId();
        this.workspaceId = data.workspaceId || "";
        this.userId = data.userId || data.workerUid || "";
        this.email = (data.email || "").toLowerCase();
        this.name = data.name || (this.email ? this.email.split('@')[0] : "Member");
        this.workspaceRole = data.workspaceRole !== undefined ? getRoleLevel(data.workspaceRole) : getRoleLevel(data.role || 3);
        const roleMeta = getRoleMeta(this.workspaceRole);
        this.role = roleMeta.id;
        this.roleTag = data.roleTag || data.customTag || roleMeta.defaultTag;
        this.membershipStatus = data.membershipStatus || data.status || "Joined";
        this.status = this.membershipStatus;
        this.isRestricted = Boolean(data.isRestricted);
        this.disableAdd = Boolean(data.disableAdd);
        this.disableUpdate = Boolean(data.disableUpdate);
        this.disableDelete = Boolean(data.disableDelete);
        this.canViewProfit = data.canViewProfit !== undefined ? Boolean(data.canViewProfit) : (this.workspaceRole <= 1);
        this.invitedBy = data.invitedBy || data.adminEmail || "";
        this.joinedAt = data.joinedAt || data.timestamp || Date.now();
        this.updatedAt = data.updatedAt || Date.now();
    }
}

export class Order {
    constructor(data = {}) {
        this.id = data.id || null;
        this.orderNumber = data.orderNumber || ('ORD-' + Math.floor(100000 + Math.random() * 900000));
        this.uniqueId = data.uniqueId || generateUniqueId();
        this.customerName = (data.customerName || '').trim();
        this.customerPhone = (data.customerPhone || '').trim();
        this.customerAddress = (data.customerAddress || '').trim();
        this.orderNote = (data.orderNote || '').trim();
        this.items = (data.items || []).map(item => ({
            productId: item.productId || item.id || null,
            productName: item.productName || item.name || '',
            quantity: Number(item.quantity) || 1,
            unitPrice: Number(item.unitPrice || item.price || item.salePrice) || 0.0,
            totalPrice: Number(item.totalPrice) || ((Number(item.quantity) || 1) * (Number(item.unitPrice || item.price || item.salePrice) || 0.0)),
            imageUri: item.imageUri || item.imageUrl || '',
            sizeWeight: item.sizeWeight || '',
            mrp: Number(item.mrp) || 0.0
        }));
        this.subtotal = Number(data.subtotal) || 0.0;
        this.shippingCost = Number(data.shippingCost) || 0.0;
        this.totalAmount = Number(data.totalAmount) || 0.0;
        this.currencySymbol = data.currencySymbol || '$';
        this.status = data.status || 'PENDING'; // 'PENDING', 'CONFIRMED', 'PROCESSING', 'SHIPPED', 'COMPLETED', 'CANCELLED'
        this.paymentMethod = data.paymentMethod || 'COD';
        this.source = data.source || 'CUSTOMER_PANEL';
        this.workspaceId = data.workspaceId || '';
        this.createdAt = Number(data.createdAt) || Date.now();
        this.updatedAt = Number(data.updatedAt) || Date.now();
        this.isArchive = Boolean(data.isArchive);
    }
}

export class CustomerPanelConfig {
    constructor(data = {}) {
        this.isPublished = Boolean(data.isPublished || data.enabled);
        this.enabled = this.isPublished;
        this.brandingMode = data.brandingMode || 'PRICELISTER'; // 'PRICELISTER', 'CUSTOM', 'WORKSPACE'
        this.storeName = (data.storeName || '').trim() || 'PriceLister Store';
        this.storeLogo = data.storeLogo || data.logoUrl || '';
        this.workspaceLogo = data.workspaceLogo || '';
        this.customSlug = (data.customSlug || '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
        this.deployCountry = data.deployCountry || 'Global';
        this.whatsappNumber = (data.whatsappNumber || '').trim();
        this.phone = (data.phone || '').trim();
        this.email = (data.email || '').trim();
        this.address = (data.address || '').trim();
        this.announcement = (data.announcement || '').trim();
        this.termsAndConditions = (data.termsAndConditions || '').trim();
        this.categorySelectionMode = data.categorySelectionMode === 'SPECIFIC' ? 'SPECIFIC' : 'ALL';
        this.allowedCategories = Array.isArray(data.allowedCategories) ? data.allowedCategories : [];
        this.showMrp = data.showMrp !== undefined ? Boolean(data.showMrp) : true;
        this.showStockBadge = data.showStockBadge !== undefined ? Boolean(data.showStockBadge) : true;
        this.closedMessage = data.closedMessage || 'Temporary Closed\nShop is temporarily suspended, may start early.';
        this.currencySymbol = data.currencySymbol || '$';
        this.publishedAt = data.publishedAt || null;
        this.updatedAt = data.updatedAt || null;
        this.uid = data.uid || null;
    }
}

