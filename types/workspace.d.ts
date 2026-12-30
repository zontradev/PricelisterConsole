/**
 * Strict TypeScript domain and security contracts for the PriceLister Web Console.
 * Enables safe incremental migration from native ES modules to TypeScript
 * without breaking the zero-build browser runtime.
 */

export type PlanTier = 'free' | 'basic' | 'small_business' | 'large' | 'max';

export type WorkspaceRole = 'CREATOR_ADMIN' | 'ADMIN' | 'CREATOR' | 'CO_ADMIN' | 'WORKER' | 'VISITOR';

export type MemberStatus = 'JOINED' | 'PENDING' | 'SUSPENDED' | 'REVOKED';

/** Branded type representing a URL validated against javascript:/vbscript:/svg-data XSS. */
export type SafeAssetUrl = string & { readonly __brand: 'SafeAssetUrl' };

/** Branded type representing HTML-escaped user content safe for template insertion. */
export type EscapedText = string & { readonly __brand: 'EscapedText' };

export interface PlanThemeConfig {
    readonly tier: PlanTier;
    readonly rank: number;
    readonly metalLabel: string;
    readonly displayName: string;
    readonly primary: string;
    readonly secondary: string;
    readonly highlight: string;
    readonly accentSoft: string;
    readonly glow: string;
    readonly frameBorder: string;
    readonly frameShadow: string;
    readonly avatarBorder: string;
    readonly pillBg: string;
    readonly pillBorder: string;
    readonly pillText: string;
    readonly overlayBg: string;
    readonly artFilter: string;
    readonly particles: readonly string[];
}

export interface DesignerWallpaper {
    readonly id: string;
    readonly label: string;
    readonly subtitle: string;
    readonly url: SafeAssetUrl;
    readonly breakSurface: boolean;
}

export interface MemberPermissions {
    readonly cannotSeeCost: boolean;
    readonly cannotSeeProfit: boolean;
    readonly disableAdd: boolean;
    readonly disableUpdateOthers: boolean;
    readonly disableDeleteOthers: boolean;
    readonly accessRevoked: boolean;
    readonly isAccessBlocked: boolean;
    readonly revokeStart?: number | string | null;
    readonly revokeEnd?: number | string | null;
}

export interface WorkspaceSecurityPolicy {
    readonly allowedImageMimeTypes: readonly ['image/png', 'image/jpeg', 'image/webp'];
    readonly maxWallpaperBytes: number;
    readonly allowInlineEventHandlers: false;
    readonly serverAuthoritativeRoles: true;
}

export interface WorkspaceInfo {
    readonly id: string;
    readonly workspaceId?: string;
    readonly name: string;
    readonly description?: string;
    readonly address?: string;
    readonly industry?: string;
    readonly adminEmail?: string;
    readonly adminName?: string;
    readonly updatedByEmail?: string;
    readonly currencySymbol?: string;
    readonly logoUrl?: string;
    readonly logo?: string;
    readonly bannerUrl?: string;
    readonly banner?: string;
    readonly role?: WorkspaceRole;
    readonly subscriptionPlan?: string;
    readonly planTier?: string;
    readonly planCode?: string;
    readonly createdAt?: number | string;
    readonly updatedAt?: number | string;
    readonly timestamp?: number;
}

export interface WorkspaceMember extends Partial<MemberPermissions> {
    readonly id?: string;
    readonly uid?: string;
    readonly workerUid?: string;
    readonly appWorkerId?: string;
    readonly workerId?: string;
    readonly email: string;
    readonly name?: string;
    readonly displayName?: string;
    readonly photoURL?: string;
    readonly photo?: string;
    readonly role: WorkspaceRole;
    readonly roleTag?: string;
    readonly status?: MemberStatus;
    readonly isCreator?: boolean;
    readonly isRestricted?: boolean;
    readonly joinedAt?: number | string;
    readonly assetsUsage?: number;
    readonly totalUsage?: number;
}

export interface ActivationCompareRow {
    readonly label: string;
    readonly prev: string;
    readonly next: string;
    readonly delta: string;
}

export interface ActivationBenefit {
    readonly title: string;
    readonly detail: string;
}

export interface ActivationEventPayload {
    readonly id?: string | null;
    readonly eventType: 'workspace_created' | 'subscription_upgrade';
    readonly fromPlanCode?: PlanTier | string;
    readonly toPlanCode?: PlanTier | string;
    readonly toPlanName?: string;
    readonly workspaceName?: string;
    readonly workspaceLogo?: string;
    readonly benefits?: readonly ActivationBenefit[] | null;
    readonly compare?: readonly ActivationCompareRow[] | null;
    readonly animationTier?: PlanTier | string;
}
