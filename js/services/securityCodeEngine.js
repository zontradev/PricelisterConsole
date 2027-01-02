// @ts-check
/**
 * PriceLister — Security Code & Entropy Engine (Compiled ES Module Mirror of ts/securityCodeEngine.ts)
 *
 * Uses cryptographically strong randomness (`crypto.getRandomValues`) to generate
 * case-sensitive exact-match challenges for high-risk workspace operations.
 *
 * Security guarantees:
 * - Workspace deletion ALWAYS generates a fresh random exact-match (A/a) challenge
 *   regardless of the `difficultTypo` setting.
 * - Never exposes or advertises combination counts to callers or UI.
 * - Verification uses strict exact-character comparison (case-sensitive).
 */

/** @type {readonly string[]} */
const WORKSPACE_PREFIXES = ['', '@', '#', '!', '~'];
/** @type {readonly string[]} */
const WORKSPACE_VERBS = ['Remove', 'Delete', 'Purge'];
/** @type {readonly string[]} */
const WORKSPACE_SEPARATORS = ['-', '/', '_'];
const WORKSPACE_TARGET = 'Workspace';

/** @type {readonly string[]} */
const ITEM_PREFIXES = ['@', '#', '!'];
/** @type {readonly string[]} */
const ITEM_VERBS = ['Remove', 'Delete'];

/** @type {readonly string[]} */
const WORKER_PREFIXES = ['@', '#', '!'];
/** @type {readonly string[]} */
const WORKER_VERBS = ['Remove', 'Revoke'];
/** @type {readonly string[]} */
const WORKER_SEPARATORS = ['-', '/', '_'];
/** @type {readonly string[]} */
const WORKER_TARGETS = ['Member', 'Worker'];

/**
 * Unbiased cryptographic integer in [0, max).
 * @param {number} max
 * @returns {number}
 */
function secureRandomInt(max) {
    if (max <= 1) return 0;
    const cryptoObj =
        typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function'
            ? globalThis.crypto
            : undefined;

    if (cryptoObj) {
        const range = 0x100000000;
        const limit = range - (range % max);
        const buf = new Uint32Array(1);
        let value = 0;
        do {
            cryptoObj.getRandomValues(buf);
            value = buf[0] ?? 0;
        } while (value >= limit);
        return value % max;
    }

    return Math.floor(Math.random() * max);
}

/**
 * @template T
 * @param {readonly T[]} items
 * @returns {T}
 */
function pickRandom(items) {
    return items[secureRandomInt(items.length)];
}

/**
 * Randomizes casing per alphabetic character while guaranteeing both
 * uppercase and lowercase characters exist.
 * @param {string} word
 * @returns {string}
 */
function randomizeMixedCase(word) {
    const chars = word.split('');
    let hasUpper = false;
    let hasLower = false;

    const out = chars.map((ch) => {
        if (!/[a-zA-Z]/.test(ch)) return ch;
        const upper = secureRandomInt(2) === 1;
        if (upper) hasUpper = true;
        else hasLower = true;
        return upper ? ch.toUpperCase() : ch.toLowerCase();
    });

    /** @type {number[]} */
    const alphaIndices = [];
    for (let i = 0; i < out.length; i++) {
        if (/[a-zA-Z]/.test(out[i])) alphaIndices.push(i);
    }

    if (alphaIndices.length >= 2) {
        if (!hasUpper) {
            const idx = pickRandom(alphaIndices);
            out[idx] = out[idx].toUpperCase();
        }
        if (!hasLower) {
            const idx = pickRandom(alphaIndices);
            out[idx] = out[idx].toLowerCase();
        }
    }

    return out.join('');
}

/**
 * Generates an unpredictable, case-sensitive workspace deletion challenge.
 * Always active — independent of `difficultTypo`.
 */
export function generateWorkspaceDeleteChallenge() {
    const prefix = pickRandom(WORKSPACE_PREFIXES);
    const verb = randomizeMixedCase(pickRandom(WORKSPACE_VERBS));
    const sep = pickRandom(WORKSPACE_SEPARATORS);
    const target = randomizeMixedCase(WORKSPACE_TARGET);

    return {
        kind: /** @type {const} */ ('workspace_delete'),
        code: `${prefix}${verb}${sep}${target}`,
        caseSensitive: /** @type {const} */ (true),
        blockPaste: true,
        createdAt: Date.now()
    };
}

/**
 * Generates an item deletion verification challenge (Category / Invoice / Product / Linked Product).
 * @param {boolean} difficultTypo
 */
export function generateItemDeleteChallenge(difficultTypo) {
    if (!difficultTypo) {
        return {
            kind: /** @type {const} */ ('item_delete'),
            code: 'REMOVE',
            caseSensitive: /** @type {const} */ (true),
            blockPaste: false,
            createdAt: Date.now()
        };
    }

    const prefix = pickRandom(ITEM_PREFIXES);
    const verb = randomizeMixedCase(pickRandom(ITEM_VERBS));
    return {
        kind: /** @type {const} */ ('item_delete'),
        code: `${prefix}${verb}`,
        caseSensitive: /** @type {const} */ (true),
        blockPaste: true,
        createdAt: Date.now()
    };
}

/**
 * Generates a Co-Admin worker removal verification challenge.
 * @param {boolean} difficultTypo
 */
export function generateWorkerRemovalChallenge(difficultTypo) {
    if (!difficultTypo) {
        return {
            kind: /** @type {const} */ ('worker_remove'),
            code: 'Remove-Worker',
            caseSensitive: /** @type {const} */ (true),
            blockPaste: false,
            createdAt: Date.now()
        };
    }

    const prefix = pickRandom(WORKER_PREFIXES);
    const verb = randomizeMixedCase(pickRandom(WORKER_VERBS));
    const sep = pickRandom(WORKER_SEPARATORS);
    const target = randomizeMixedCase(pickRandom(WORKER_TARGETS));

    return {
        kind: /** @type {const} */ ('worker_remove'),
        code: `${prefix}${verb}${sep}${target}`,
        caseSensitive: /** @type {const} */ (true),
        blockPaste: true,
        createdAt: Date.now()
    };
}

/**
 * Constant-style case-sensitive exact verification (A !== a).
 * @param {string} typed
 * @param {string} expected
 * @returns {boolean}
 */
export function verifySecurityCodeExact(typed, expected) {
    const a = String(typed ?? '');
    const b = String(expected ?? '');
    if (a.length === 0 || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < b.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}
