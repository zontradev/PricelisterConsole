-- ============================================================================
-- PriceLister — Server-Side Workspace Plan Shift RPC (Admin Only)
-- ============================================================================
-- Allows ONLY the verified workspace Admin (owner UID/email or role = 1) to
-- switch the workspace's active subscription plan on the server.
-- Co-Admins and Workers are strictly rejected.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.rpc_shift_workspace_plan(
    p_admin_uid TEXT,
    p_plan_code TEXT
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
    v_plan_code     TEXT;
    v_plan_name     TEXT;
    v_is_admin      BOOLEAN := false;
    v_uid_match     BOOLEAN := false;
    v_email_match   BOOLEAN := false;
    v_role_admin    BOOLEAN := false;
    v_plan_id       UUID;
BEGIN
    v_jwt := auth.jwt();
    v_jwt_sub := COALESCE(NULLIF(v_jwt ->> 'sub', ''), NULLIF(v_jwt ->> 'user_id', ''), '');
    v_jwt_email := LOWER(COALESCE(NULLIF(v_jwt ->> 'email', ''), ''));
    v_plan_code := LOWER(TRIM(COALESCE(p_plan_code, '')));

    IF v_jwt_sub = '' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'UNAUTHENTICATED',
            'message', 'Authentication required to change workspace plan.'
        );
    END IF;

    IF v_plan_code = '' THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'INVALID_PLAN',
            'message', 'A valid plan code is required.'
        );
    END IF;

    -- 1. Verify workspace exists
    SELECT *
    INTO v_ws
    FROM public.workspaces
    WHERE admin_uid = p_admin_uid
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'WORKSPACE_NOT_FOUND',
            'message', 'Workspace not found.'
        );
    END IF;

    -- 2. Strict Admin-only verification (Co-Admins & Workers rejected)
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

    v_is_admin := (v_uid_match AND v_email_match) OR (v_role_admin AND v_uid_match);

    IF NOT v_is_admin THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'ADMIN_ONLY',
            'message', 'Forbidden: Only the workspace Admin can access or change plans.'
        );
    END IF;

    -- 3. Resolve plan metadata from subscription_plans if the table exists
    v_plan_name := INITCAP(REPLACE(v_plan_code, '_', ' '));
    BEGIN
        SELECT sp.id, COALESCE(sp.display_name, v_plan_name)
        INTO v_plan_id, v_plan_name
        FROM public.subscription_plans sp
        WHERE LOWER(sp.plan_code) = v_plan_code
          AND COALESCE(sp.is_archived, false) = false
        LIMIT 1;
    EXCEPTION WHEN undefined_table THEN
        v_plan_id := NULL;
    END;

    -- 4. Update workspace row plan_code (if column exists)
    BEGIN
        EXECUTE format(
            'UPDATE public.workspaces SET plan_code = $1, updated_at = $2 WHERE admin_uid = $3'
        )
        USING v_plan_code, (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT, p_admin_uid;
    EXCEPTION WHEN undefined_column THEN
        NULL;
    END;

    -- 5. Update subscriptions table if present
    BEGIN
        IF v_plan_id IS NOT NULL THEN
            UPDATE public.subscriptions s
            SET plan_id = v_plan_id,
                plan_code = v_plan_code,
                status = 'active',
                updated_at = now()
            WHERE s.admin_uid = p_admin_uid
               OR s.user_uid = v_jwt_sub;
        END IF;
    EXCEPTION WHEN undefined_table OR undefined_column THEN
        NULL;
    END;

    RETURN jsonb_build_object(
        'success', true,
        'code', 'PLAN_SHIFTED',
        'plan_code', v_plan_code,
        'display_name', v_plan_name,
        'admin_uid', p_admin_uid,
        'message', format('Workspace plan shifted to %s.', v_plan_name)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_shift_workspace_plan(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_shift_workspace_plan(TEXT, TEXT) TO authenticated;
