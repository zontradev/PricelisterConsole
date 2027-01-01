export type PublicPlanTierLabel =
    | 'Free'
    | 'Basic'
    | 'Small Business'
    | 'Large Business'
    | 'Max Business';

export type PublicWorkspaceStatus = 'Active' | 'Paused' | 'Restricted';

/**
 * Strictly public, view-only workspace snapshot exposed to Find Workspace.
 * Never includes internal UUIDs, admin_uid, backend flags, billing ids,
 * member records, or catalog/invoice counts.
 */
export interface PublicWorkspacePreview {
    readonly workspaceId: string;
    readonly name: string;
    readonly tagline: string;
    readonly bannerUrl: string;
    readonly logoUrl: string;
    readonly adminName: string;
    readonly adminEmailMasked: string;
    readonly membersCount: number;
    readonly planTierLabel: PublicPlanTierLabel;
    readonly workspaceStatus: PublicWorkspaceStatus;
    readonly industry: string;
    readonly country: string;
}
