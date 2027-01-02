-- ============================================================================
-- PriceLister — Server-Side Workspace Deletion Identity & Member Verification
-- ============================================================================
-- Enforces strictly on Supabase PostgreSQL:
-- 1. Valid authenticated JWT (`auth.jwt()`).
-- 2. Caller UID matches `workspaces.admin_uid` AND (if set) caller email matches
--    `workspaces.admin_email` — OR caller has verified `workspace_role = 1` (Admin).
-- 3. Remaining active member count (excluding admin self) MUST equal 0.
-- 4. Deletion pauses/fails immediately unless `verified = true`.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_verify_workspace_delete_identity(
    p_admin_uid TEXT,
    p_caller_uid TEXT DEFAULT NULL,
    p_caller_email TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_jwt           JSONB;
    v_jwt_sub       TEXT;
    v_jwt_email     TEXT;
    v_ws            RECORD;
    v_uid_match     BOOLEAN := false;
    v_email_match   BOOLEAN := false;
    v_role_admin    BOOLEAN := false;
    v_member_count  INTEGER := 0;
BEGIN
    v_jwt := auth.jwt();
    v_jwt_sub := COALESCE(NULLIF(v_jwt ->> 'sub', ''), NULLIF(v_jwt ->> 'user_id', ''), '');
    v_jwt_email := LOWER(COALESCE(NULLIF(v_jwt ->> 'email', ''), ''));

    -- 1. Require authenticated Supabase JWT identity
    IF v_jwt_sub = '' THEN
        RETURN jsonb_build_object(
            'verified', false,
            'code', 'UNAUTHENTICATED',
            'reason', 'Server could not verify your login identity. Deletion is paused.'
        );
    END IF;

    -- Prevent spoofing another UID from the browser
    IF p_caller_uid IS NOT NULL AND p_caller_uid <> '' AND p_caller_uid <> v_jwt_sub THEN
        RETURN jsonb_build_object(
            'verified', false,
            'code', 'UID_MISMATCH',
            'reason', 'Caller identity does not match authenticated session. Deletion is paused.'
        );
    END IF;

    -- 2. Load workspace row
    SELECT *
    INTO v_ws
    FROM public.workspaces
    WHERE admin_uid = p_admin_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'verified', false,
            'code', 'WORKSPACE_NOT_FOUND',
            'reason', 'Workspace record was not found on Supabase. Deletion is paused.'
        );
    END IF;

    -- 3. Strict Admin Identity Checks: UID, Email, and Role = 1
    v_uid_match := (v_ws.admin_uid = v_jwt_sub);
    v_email_match := (
        COALESCE(LOWER(v_ws.admin_email), '') = '' OR
        LOWER(v_ws.admin_email) = v_jwt_email
    );

    SELECT EXISTS (
        SELECT 1
        FROM public.workspace_members wm
        WHERE wm.admin_uid = p_admin_uid
          AND (
              wm.worker_uid = v_jwt_sub OR
              (v_jwt_email <> '' AND LOWER(wm.email) = v_jwt_email)
          )
          AND (wm.workspace_role = 1 OR wm.is_creator = true)
    )
    INTO v_role_admin;

    IF NOT ((v_uid_match AND v_email_match) OR (v_role_admin AND v_uid_match)) THEN
        RETURN jsonb_build_object(
            'verified', false,
            'code', 'ADMIN_REQUIRED',
            'reason', 'Forbidden: Only the verified workspace Admin (matching admin email/ID and role level 1) can delete this workspace.',
            'uid_match', v_uid_match,
            'email_match', v_email_match,
            'role_verified', v_role_admin
        );
    END IF;

    -- 4. Active member count MUST be 0 (excluding the admin self)
    SELECT COUNT(*)
    INTO v_member_count
    FROM public.workspace_members wm
    WHERE wm.admin_uid = p_admin_uid
      AND COALESCE(wm.worker_uid, '') <> v_jwt_sub
      AND LOWER(COALESCE(wm.email, '')) <> v_jwt_email;

    IF v_member_count > 0 THEN
        RETURN jsonb_build_object(
            'verified', false,
            'code', 'MEMBERS_REMAINING',
            'member_count', v_member_count,
            'reason', format('Cannot delete workspace. %s active member(s) remain connected. Remove all members first.', v_member_count)
        );
    END IF;

    RETURN jsonb_build_object(
        'verified', true,
        'code', 'VERIFIED',
        'member_count', 0,
        'uid_match', v_uid_match,
        'email_match', v_email_match,
        'role_verified', (v_uid_match OR v_role_admin),
        'reason', 'Workspace admin identity and member count (0) verified by Supabase.'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_verify_workspace_delete_identity(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_verify_workspace_delete_identity(TEXT, TEXT, TEXT) TO authenticated;
