/**
 * Strict TypeScript contracts for Android SQLite Backup Import
 * Parity with PriceLister DownloadUtils.kt
 */

export type BackupImportMode = 'product_only' | 'custom' | 'all_data';

export type DuplicateStrategy = 'skip' | 'remake_id';

export type BackupTableKey =
    | 'Categories'
    | 'Products'
    | 'BusinessProfiles'
    | 'ClientProfiles'
    | 'Invoices';

export interface BackupSelection {
    readonly Categories: boolean;
    readonly Products: boolean;
    readonly BusinessProfiles: boolean;
    readonly ClientProfiles: boolean;
    readonly Invoices: boolean;
}

export interface BackupSecurityReport {
    readonly valid: boolean;
    readonly reason: string;
    readonly fileSizeBytes: number;
    readonly sqlitePageSize: number;
    readonly tablesFound: readonly BackupTableKey[];
    readonly counts: Record<BackupTableKey, number>;
    readonly threatsBlocked: readonly string[];
}

export interface NormalizedAlternativeLink {
    uniqueId: string;
    colorMark: string;
    temporaryRange: number;
}

export interface NormalizedBackupBundle {
    readonly categories: Array<Record<string, any>>;
    readonly products: Array<Record<string, any>>;
    readonly businesses: Array<Record<string, any>>;
    readonly clients: Array<Record<string, any>>;
    readonly invoices: Array<Record<string, any>>;
    readonly duplicatesSkipped: number;
    readonly idsRemade: number;
    readonly blockedBlobs: number;
}
