/**
 * PriceLister — TypeScript Security Code & Entropy Engine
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

export type ChallengeKind = 'workspace_delete' | 'item_delete' | 'worker_remove';

export interface SecurityChallenge {
    readonly kind: ChallengeKind;
    readonly code: string;
    readonly caseSensitive: true;
    readonly blockPaste: boolean;
    readonly createdAt: number;
}

const WORKSPACE_PREFIXES: readonly string[] = ['', '@', '#', '!', '~'];
const WORKSPACE_VERBS: readonly string[] = ['Remove', 'Delete', 'Purge'];
const WORKSPACE_SEPARATORS: readonly string[] = ['-', '/', '_'];
const WORKSPACE_TARGET = 'Workspace';

const ITEM_PREFIXES: readonly string[] = ['@', '#', '!'];
const ITEM_VERBS: readonly string[] = ['Remove', 'Delete'];

const WORKER_PREFIXES: readonly string[] = ['@', '#', '!'];
const WORKER_VERBS: readonly string[] = ['Remove', 'Revoke'];
const WORKER_SEPARATORS: readonly string[] = ['-', '/', '_'];
const WORKER_TARGETS: readonly string[] = ['Member', 'Worker'];

/**
 * Unbiased cryptographic integer in [0, max).
 */
function secureRandomInt(max: number): number {
    if (max <= 1) return 0;
    const cryptoObj: Crypto | undefined =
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

    // Minimal non-crypto fallback for headless environments lacking Web Crypto
    return Math.floor(Math.random() * max);
}

function pickRandom<T>(items: readonly T[]): T {
    return items[secureRandomInt(items.length)];
}

/**
 * Randomizes casing per alphabetic character while guaranteeing a mix of
 * uppercase and lowercase letters so trivial lowercase/uppercase typing fails.
 */
function randomizeMixedCase(word: string): string {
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

    const alphaIndices: number[] = [];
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
export function generateWorkspaceDeleteChallenge(): SecurityChallenge {
    const prefix = pickRandom(WORKSPACE_PREFIXES);
    const verb = randomizeMixedCase(pickRandom(WORKSPACE_VERBS));
    const sep = pickRandom(WORKSPACE_SEPARATORS);
    const target = randomizeMixedCase(WORKSPACE_TARGET);

    return {
        kind: 'workspace_delete',
        code: `${prefix}${verb}${sep}${target}`,
        caseSensitive: true,
        blockPaste: true,
        createdAt: Date.now()
    };
}

/**
 * Generates an item deletion verification challenge (Category / Invoice / Product / Linked Product).
 * - When `difficultTypo` is false: returns standard "REMOVE".
 * - When `difficultTypo` is true: returns a randomized difficult phrase (e.g. "@ReMoVE").
 */
export function generateItemDeleteChallenge(difficultTypo: boolean): SecurityChallenge {
    if (!difficultTypo) {
        return {
            kind: 'item_delete',
            code: 'REMOVE',
            caseSensitive: true,
            blockPaste: false,
            createdAt: Date.now()
        };
    }

    const prefix = pickRandom(ITEM_PREFIXES);
    const verb = randomizeMixedCase(pickRandom(ITEM_VERBS));
    return {
        kind: 'item_delete',
        code: `${prefix}${verb}`,
        caseSensitive: true,
        blockPaste: true,
        createdAt: Date.now()
    };
}

/**
 * Generates a Co-Admin worker removal verification challenge.
 * - When `difficultTypo` is false: returns "Remove-Worker".
 * - When `difficultTypo` is true: returns a randomized difficult phrase (e.g. "@REmoVE-MEmber").
 */
export function generateWorkerRemovalChallenge(difficultTypo: boolean): SecurityChallenge {
    if (!difficultTypo) {
        return {
            kind: 'worker_remove',
            code: 'Remove-Worker',
            caseSensitive: true,
            blockPaste: false,
            createdAt: Date.now()
        };
    }

    const prefix = pickRandom(WORKER_PREFIXES);
    const verb = randomizeMixedCase(pickRandom(WORKER_VERBS));
    const sep = pickRandom(WORKER_SEPARATORS);
    const target = randomizeMixedCase(pickRandom(WORKER_TARGETS));

    return {
        kind: 'worker_remove',
        code: `${prefix}${verb}${sep}${target}`,
        caseSensitive: true,
        blockPaste: true,
        createdAt: Date.now()
    };
}

/**
 * Case-sensitive exact comparison without early return on mismatching content.
 */
export function verifySecurityCodeExact(typed: string, expected: string): boolean {
    const a = String(typed ?? '');
    const b = String(expected ?? '');
    if (a.length === 0 || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < b.length; i++) {
        diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
}
