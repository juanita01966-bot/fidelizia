-- ============================================================================
-- FIDELIZIA · MASTER CONTROL 3FA, ZERO-TRUST AUDIT & SAAS BILLING MIGRATION
-- Target: PostgreSQL 15 / 16 (Supabase)
-- Additive & idempotent: safe to run on existing production databases.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. MERCHANTS: SUBSCRIPTION & BILLING COLUMNS (ADDITIVE)
-- ============================================================================

ALTER TABLE public.merchants
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'trialing',
  ADD COLUMN IF NOT EXISTS plan_price_cop INT NOT NULL DEFAULT 300000,
  ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc'::text, now()) + INTERVAL '7 days'),
  ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS grace_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
  ADD COLUMN IF NOT EXISTS billing_provider TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS wompi_payment_source_id TEXT,
  ADD COLUMN IF NOT EXISTS wompi_customer_email TEXT,
  ADD COLUMN IF NOT EXISTS card_brand TEXT,
  ADD COLUMN IF NOT EXISTS card_last4 VARCHAR(4),
  ADD COLUMN IF NOT EXISTS card_exp VARCHAR(7);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_merchants_subscription_status'
  ) THEN
    ALTER TABLE public.merchants
      ADD CONSTRAINT chk_merchants_subscription_status
      CHECK (subscription_status IN ('trialing', 'active', 'past_due', 'suspended', 'cancelled'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_merchants_plan_price_cop'
  ) THEN
    ALTER TABLE public.merchants
      ADD CONSTRAINT chk_merchants_plan_price_cop
      CHECK (plan_price_cop >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_merchants_billing_provider'
  ) THEN
    ALTER TABLE public.merchants
      ADD CONSTRAINT chk_merchants_billing_provider
      CHECK (billing_provider IN ('manual', 'wompi', 'simulator'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_merchants_subscription_lifecycle
  ON public.merchants (subscription_status, current_period_end, trial_ends_at, grace_until);

-- ============================================================================
-- 2. NEW BILLING & SECURITY TABLES (STRICT SERVICE_ROLE ONLY RLS)
-- ============================================================================

-- 2.1 Billing Invoices (real & simulated)
CREATE TABLE IF NOT EXISTS public.billing_invoices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  reference VARCHAR(80) NOT NULL UNIQUE,
  amount_cop INT NOT NULL CHECK (amount_cop >= 0),
  currency VARCHAR(3) NOT NULL DEFAULT 'COP',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'void')),
  provider TEXT NOT NULL DEFAULT 'manual' CHECK (provider IN ('manual', 'wompi', 'simulator')),
  payment_method TEXT,
  provider_tx_id TEXT,
  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  is_simulated BOOLEAN NOT NULL DEFAULT false,
  recorded_by TEXT,
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_billing_invoices_merchant_created
  ON public.billing_invoices (merchant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_billing_invoices_status_created
  ON public.billing_invoices (status, created_at DESC);

-- 2.2 Billing Events (strict idempotency on provider + event_id)
CREATE TABLE IF NOT EXISTS public.billing_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  provider TEXT NOT NULL CHECK (provider IN ('wompi', 'simulator', 'manual')),
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  merchant_id UUID REFERENCES public.merchants(id) ON DELETE SET NULL,
  invoice_id UUID REFERENCES public.billing_invoices(id) ON DELETE SET NULL,
  signature_verified BOOLEAN NOT NULL DEFAULT false,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT uq_billing_events_provider_event UNIQUE (provider, event_id)
);

CREATE INDEX IF NOT EXISTS idx_billing_events_merchant_created
  ON public.billing_events (merchant_id, created_at DESC);

-- 2.3 Master 3FA Anti-Replay Challenges (single-use, TTL 120s)
CREATE TABLE IF NOT EXISTS public.master_auth_challenges (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  nonce_hash TEXT NOT NULL UNIQUE,
  question_index SMALLINT NOT NULL CHECK (question_index BETWEEN 0 AND 4),
  ip_hash TEXT,
  ua_hash TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_master_auth_challenges_expires
  ON public.master_auth_challenges (expires_at);

-- 2.4 Persistent Auth Lockouts (Master 3FA + POS PIN)
CREATE TABLE IF NOT EXISTS public.auth_lockouts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  scope TEXT NOT NULL,
  subject_key TEXT NOT NULL UNIQUE,
  failed_attempts INT NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until TIMESTAMPTZ,
  last_failed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_auth_lockouts_scope_locked
  ON public.auth_lockouts (scope, locked_until);

-- 2.5 Security & Billing Audit Logs (immutable operational trail, zero secrets)
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_type TEXT NOT NULL,
  actor_id TEXT,
  merchant_id UUID REFERENCES public.merchants(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warn', 'critical')),
  ip_hash TEXT,
  ua_hash TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_created
  ON public.security_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_merchant_created
  ON public.security_audit_logs (merchant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_action_created
  ON public.security_audit_logs (action, created_at DESC);

-- ============================================================================
-- 3. STRICT RLS ON NEW TABLES (SERVICE_ROLE ONLY, ZERO ANON/AUTHENTICATED)
-- ============================================================================

ALTER TABLE public.billing_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_auth_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_lockouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_all_billing_invoices" ON public.billing_invoices;
DROP POLICY IF EXISTS "service_role_all_billing_events" ON public.billing_events;
DROP POLICY IF EXISTS "service_role_all_master_auth_challenges" ON public.master_auth_challenges;
DROP POLICY IF EXISTS "service_role_all_auth_lockouts" ON public.auth_lockouts;
DROP POLICY IF EXISTS "service_role_all_security_audit_logs" ON public.security_audit_logs;

CREATE POLICY "service_role_all_billing_invoices"
  ON public.billing_invoices FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "service_role_all_billing_events"
  ON public.billing_events FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "service_role_all_master_auth_challenges"
  ON public.master_auth_challenges FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "service_role_all_auth_lockouts"
  ON public.auth_lockouts FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE POLICY "service_role_all_security_audit_logs"
  ON public.security_audit_logs FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ============================================================================
-- 4. DEFENSE-IN-DEPTH: SUBSCRIPTION GUARD INSIDE ATOMIC POS RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.process_pos_scan(
    p_merchant_id UUID,
    p_employee_id UUID,
    p_pass_serial_number VARCHAR(100),
    p_ticket_number VARCHAR(60),
    p_amount NUMERIC,
    p_scanner_lat DOUBLE PRECISION DEFAULT NULL,
    p_scanner_lng DOUBLE PRECISION DEFAULT NULL,
    p_location_id UUID DEFAULT NULL,
    p_stamps_to_add INT DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_merchant RECORD;
    v_employee RECORD;
    v_customer_id UUID;
    v_pass RECORD;
    v_customer RECORD;
    v_last_tx RECORD;
    v_location RECORD;
    v_clean_ticket VARCHAR(60);
    v_ticket_lower TEXT;
    v_cooldown_interval INTERVAL;
    v_distance_meters DOUBLE PRECISION;
    v_discount_pct NUMERIC(5,2);
    v_original_amount NUMERIC(12,2);
    v_final_amount NUMERIC(12,2);
    v_new_stamps INT;
    v_new_visits INT;
    v_reward_ready BOOLEAN := false;
    v_tx_id UUID;
BEGIN
    v_clean_ticket := UPPER(TRIM(COALESCE(p_ticket_number, '')));
    v_ticket_lower := LOWER(v_clean_ticket);

    IF LENGTH(v_clean_ticket) < 2 THEN
        RAISE EXCEPTION 'INVALID_TICKET_NUMBER: El número de ticket es obligatorio';
    END IF;

    IF p_stamps_to_add IS NULL OR p_stamps_to_add < 1 OR p_stamps_to_add > 10 THEN
        RAISE EXCEPTION 'INVALID_STAMPS_AMOUNT: La cantidad de sellos debe estar entre 1 y 10';
    END IF;

    IF p_amount IS NULL OR p_amount < 0 THEN
        RAISE EXCEPTION 'INVALID_AMOUNT: El monto no puede ser negativo';
    END IF;

    -- 1. Validate active merchant & operational subscription
    SELECT * INTO v_merchant
    FROM public.merchants
    WHERE id = p_merchant_id AND is_active = true;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'MERCHANT_INACTIVE_OR_NOT_FOUND';
    END IF;

    IF v_merchant.subscription_status IN ('suspended', 'cancelled')
       OR (v_merchant.subscription_status = 'trialing' AND v_merchant.trial_ends_at < now())
       OR (v_merchant.subscription_status = 'past_due' AND (v_merchant.grace_until IS NULL OR v_merchant.grace_until < now())) THEN
        RAISE EXCEPTION 'SUBSCRIPTION_SUSPENDED: Plan suspendido o vencido. Regulariza el pago en /admin/billing';
    END IF;

    -- 2. Validate active employee belonging to merchant
    SELECT * INTO v_employee
    FROM public.employees
    WHERE id = p_employee_id
      AND merchant_id = p_merchant_id
      AND is_active = true;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'EMPLOYEE_INACTIVE_OR_NOT_FOUND';
    END IF;

    -- 3. Resolve pass owner without locking, then lock customer FIRST -> active passes ORDER BY id ASC -> target pass
    SELECT customer_id INTO v_customer_id
    FROM public.wallet_passes
    WHERE pass_serial_number = p_pass_serial_number
      AND merchant_id = p_merchant_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PASS_NOT_FOUND';
    END IF;

    SELECT * INTO v_customer
    FROM public.customers
    WHERE id = v_customer_id
      AND merchant_id = p_merchant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'CUSTOMER_NOT_FOUND';
    END IF;

    PERFORM 1
    FROM public.wallet_passes
    WHERE customer_id = v_customer.id
      AND merchant_id = p_merchant_id
      AND status = 'active'
    ORDER BY id ASC
    FOR UPDATE;

    SELECT * INTO v_pass
    FROM public.wallet_passes
    WHERE pass_serial_number = p_pass_serial_number
      AND merchant_id = p_merchant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PASS_NOT_FOUND';
    END IF;

    IF v_pass.status <> 'active' THEN
        RAISE EXCEPTION 'PASS_SUSPENDED_OR_REVOKED';
    END IF;

    -- 5. Case-insensitive, trimmed ticket deduplication BEFORE mutating state
    IF EXISTS (
        SELECT 1 FROM public.transactions
        WHERE merchant_id = p_merchant_id
          AND LOWER(TRIM(ticket_number)) = v_ticket_lower
    ) THEN
        RAISE EXCEPTION 'TICKET_ALREADY_USED: El ticket % ya fue canjeado previamente', v_clean_ticket;
    END IF;

    -- 6. Cooldown check
    v_cooldown_interval := make_interval(hours => v_merchant.cooldown_hours);
    SELECT * INTO v_last_tx
    FROM public.transactions
    WHERE customer_id = v_customer.id
      AND merchant_id = p_merchant_id
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_last_tx.id IS NOT NULL AND (now() - v_last_tx.created_at) < v_cooldown_interval THEN
        RAISE EXCEPTION 'COOLDOWN_ACTIVE: Espera % horas entre visitas', v_merchant.cooldown_hours;
    END IF;

    -- 7. Multi-location resolution & Geofence check
    IF p_location_id IS NOT NULL THEN
        SELECT * INTO v_location
        FROM public.locations
        WHERE id = p_location_id
          AND merchant_id = p_merchant_id
          AND is_active = true;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'LOCATION_NOT_FOUND: Sucursal inválida o inactiva';
        END IF;
    ELSIF p_scanner_lat IS NOT NULL AND p_scanner_lng IS NOT NULL THEN
        SELECT * INTO v_location
        FROM public.locations
        WHERE merchant_id = p_merchant_id
          AND is_active = true
        ORDER BY (point(longitude, latitude) <-> point(p_scanner_lng, p_scanner_lat))
        LIMIT 1;
    ELSE
        SELECT * INTO v_location
        FROM public.locations
        WHERE merchant_id = p_merchant_id
          AND is_active = true
        ORDER BY created_at ASC
        LIMIT 1;
    END IF;

    IF v_location.id IS NOT NULL AND p_scanner_lat IS NOT NULL AND p_scanner_lng IS NOT NULL THEN
        v_distance_meters := 6371000 * 2 * ASIN(LEAST(1.0, SQRT(
            POWER(SIN(RADIANS(p_scanner_lat - v_location.latitude) / 2), 2) +
            COS(RADIANS(v_location.latitude)) * COS(RADIANS(p_scanner_lat)) *
            POWER(SIN(RADIANS(p_scanner_lng - v_location.longitude) / 2), 2)
        )));

        IF v_distance_meters > v_merchant.scanner_geofence_meters THEN
            RAISE EXCEPTION 'GEOFENCE_BREACH: El escáner está a %m del local (límite %m)',
                ROUND(v_distance_meters::numeric), v_merchant.scanner_geofence_meters;
        END IF;
    END IF;

    -- 8. VIP discount computation
    v_discount_pct := COALESCE(v_customer.discount_percentage, 0);
    v_original_amount := ROUND(COALESCE(p_amount, 0)::numeric, 2);
    v_final_amount := CASE
        WHEN v_discount_pct > 0 THEN ROUND((v_original_amount * (1 - v_discount_pct / 100.0))::numeric, 2)
        ELSE v_original_amount
    END;

    -- 9. Atomic balances, RFM update & persistence
    v_new_stamps := v_pass.current_stamps + p_stamps_to_add;
    v_new_visits := v_pass.total_visits + 1;
    v_reward_ready := v_new_stamps >= v_merchant.stamps_needed;

    INSERT INTO public.transactions (
        merchant_id,
        location_id,
        employee_id,
        customer_id,
        pass_id,
        ticket_number,
        amount,
        original_amount,
        discount_applied_percent,
        stamps_awarded,
        balance_after,
        client_latitude,
        client_longitude
    ) VALUES (
        p_merchant_id,
        v_location.id,
        p_employee_id,
        v_customer.id,
        v_pass.id,
        v_clean_ticket,
        v_final_amount,
        v_original_amount,
        NULLIF(v_discount_pct, 0),
        p_stamps_to_add,
        v_new_stamps,
        p_scanner_lat,
        p_scanner_lng
    ) RETURNING id INTO v_tx_id;

    UPDATE public.wallet_passes
    SET
        current_stamps = v_new_stamps,
        total_visits = v_new_visits,
        last_visit_at = now(),
        updated_at = now()
    WHERE customer_id = v_customer.id
      AND merchant_id = p_merchant_id
      AND status = 'active';

    UPDATE public.customers
    SET
        rfm_segment = CASE
            WHEN v_new_visits >= 8 THEN 'champion'::rfm_segment
            WHEN v_new_visits >= 4 THEN 'loyal'::rfm_segment
            ELSE rfm_segment
        END,
        updated_at = now()
    WHERE id = v_customer.id;

    RETURN jsonb_build_object(
        'success', true,
        'transaction_id', v_tx_id,
        'customer_id', v_customer.id,
        'customer_name', v_customer.full_name,
        'pass_id', v_pass.id,
        'pass_serial_number', v_pass.pass_serial_number,
        'pass_type', v_pass.pass_type,
        'location_id', v_location.id,
        'stamps_current', v_new_stamps,
        'stamps_needed', v_merchant.stamps_needed,
        'reward_ready', v_reward_ready,
        'reward_description', COALESCE(NULLIF(TRIM(v_customer.custom_reward), ''), v_merchant.reward_description),
        'custom_reward', v_customer.custom_reward,
        'loyalty_tier', v_customer.loyalty_tier,
        'ticket_number', v_clean_ticket,
        'original_amount', v_original_amount,
        'discount_applied_percent', v_discount_pct,
        'final_amount', v_final_amount
    );
END;
$$;

REVOKE ALL ON FUNCTION public.process_pos_scan(UUID, UUID, VARCHAR, VARCHAR, NUMERIC, DOUBLE PRECISION, DOUBLE PRECISION, UUID, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_pos_scan(UUID, UUID, VARCHAR, VARCHAR, NUMERIC, DOUBLE PRECISION, DOUBLE PRECISION, UUID, INT) TO service_role;

CREATE OR REPLACE FUNCTION public.redeem_reward(
    p_merchant_id UUID,
    p_pass_serial_number VARCHAR(100),
    p_manager_id UUID,
    p_stamps_to_deduct INT DEFAULT NULL,
    p_reward_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_merchant RECORD;
    v_manager RECORD;
    v_customer_id UUID;
    v_pass RECORD;
    v_customer RECORD;
    v_stamps_to_deduct INT;
    v_new_stamps INT;
    v_new_redeemed INT;
    v_reward_name TEXT;
    v_new_tier TEXT;
    v_silver_min INT;
    v_gold_min INT;
    v_champion_min INT;
    v_redemption_id UUID;
BEGIN
    -- 1. Validate active merchant & operational subscription
    SELECT * INTO v_merchant
    FROM public.merchants
    WHERE id = p_merchant_id AND is_active = true;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'MERCHANT_INACTIVE_OR_NOT_FOUND';
    END IF;

    IF v_merchant.subscription_status IN ('suspended', 'cancelled')
       OR (v_merchant.subscription_status = 'trialing' AND v_merchant.trial_ends_at < now())
       OR (v_merchant.subscription_status = 'past_due' AND (v_merchant.grace_until IS NULL OR v_merchant.grace_until < now())) THEN
        RAISE EXCEPTION 'SUBSCRIPTION_SUSPENDED: Plan suspendido o vencido. Regulariza el pago en /admin/billing';
    END IF;

    -- 2. Validate active manager or admin belonging to merchant
    SELECT * INTO v_manager
    FROM public.employees
    WHERE id = p_manager_id
      AND merchant_id = p_merchant_id
      AND is_active = true
      AND role IN ('manager', 'admin');

    IF NOT FOUND THEN
        RAISE EXCEPTION 'MANAGER_UNAUTHORIZED: Se requiere autorización activa de gerente o administrador';
    END IF;

    -- 3. Resolve pass owner without locking, then lock customer FIRST -> active passes ORDER BY id ASC -> target pass
    SELECT customer_id INTO v_customer_id
    FROM public.wallet_passes
    WHERE pass_serial_number = p_pass_serial_number
      AND merchant_id = p_merchant_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PASS_NOT_FOUND';
    END IF;

    SELECT * INTO v_customer
    FROM public.customers
    WHERE id = v_customer_id
      AND merchant_id = p_merchant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'CUSTOMER_NOT_FOUND';
    END IF;

    PERFORM 1
    FROM public.wallet_passes
    WHERE customer_id = v_customer.id
      AND merchant_id = p_merchant_id
      AND status = 'active'
    ORDER BY id ASC
    FOR UPDATE;

    SELECT * INTO v_pass
    FROM public.wallet_passes
    WHERE pass_serial_number = p_pass_serial_number
      AND merchant_id = p_merchant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'PASS_NOT_FOUND';
    END IF;

    IF v_pass.status <> 'active' THEN
        RAISE EXCEPTION 'PASS_SUSPENDED_OR_REVOKED';
    END IF;

    -- 5. Resolve stamps to deduct (default to merchant.stamps_needed)
    v_stamps_to_deduct := COALESCE(p_stamps_to_deduct, v_merchant.stamps_needed);
    IF v_stamps_to_deduct <= 0 THEN
        RAISE EXCEPTION 'INVALID_STAMPS_TO_DEDUCT';
    END IF;

    IF v_pass.current_stamps < v_stamps_to_deduct THEN
        RAISE EXCEPTION 'INSUFFICIENT_STAMPS: Se requieren % sellos (actuales: %)',
            v_stamps_to_deduct, v_pass.current_stamps;
    END IF;

    -- 6. Compute new balances and loyalty tier
    v_new_stamps := v_pass.current_stamps - v_stamps_to_deduct;
    v_new_redeemed := GREATEST(COALESCE(v_customer.total_rewards_redeemed, 0), COALESCE(v_pass.total_rewards_redeemed, 0)) + 1;
    v_reward_name := COALESCE(
        NULLIF(TRIM(p_reward_name), ''),
        NULLIF(TRIM(v_customer.custom_reward), ''),
        v_merchant.reward_description
    );

    v_silver_min := COALESCE((v_merchant.tier_config->>'silverMin')::int, 2);
    v_gold_min := COALESCE((v_merchant.tier_config->>'goldMin')::int, 5);
    v_champion_min := COALESCE((v_merchant.tier_config->>'championMin')::int, 10);

    v_new_tier := CASE
        WHEN v_new_redeemed >= v_champion_min THEN 'champion'
        WHEN v_new_redeemed >= v_gold_min THEN 'gold'
        WHEN v_new_redeemed >= v_silver_min THEN 'silver'
        ELSE 'bronze'
    END;

    -- 7. Update all active passes for customer
    UPDATE public.wallet_passes
    SET
        current_stamps = v_new_stamps,
        total_rewards_redeemed = v_new_redeemed,
        updated_at = now()
    WHERE customer_id = v_customer.id
      AND merchant_id = p_merchant_id
      AND status = 'active';

    -- 8. Update customer cumulative redemptions and tier
    UPDATE public.customers
    SET
        total_rewards_redeemed = v_new_redeemed,
        loyalty_tier = v_new_tier,
        updated_at = now()
    WHERE id = v_customer.id;

    -- 9. Record redemption audit row
    INSERT INTO public.redemptions (
        merchant_id,
        customer_id,
        employee_id,
        pass_id,
        stamps_deducted,
        reward_name,
        authorized_by_manager_id
    ) VALUES (
        p_merchant_id,
        v_customer.id,
        p_manager_id,
        v_pass.id,
        v_stamps_to_deduct,
        v_reward_name,
        p_manager_id
    ) RETURNING id INTO v_redemption_id;

    RETURN jsonb_build_object(
        'success', true,
        'redemption_id', v_redemption_id,
        'customer_id', v_customer.id,
        'customer_name', v_customer.full_name,
        'pass_id', v_pass.id,
        'pass_serial_number', v_pass.pass_serial_number,
        'pass_type', v_pass.pass_type,
        'reward_name', v_reward_name,
        'stamps_deducted', v_stamps_to_deduct,
        'stamps_remaining', v_new_stamps,
        'total_rewards_redeemed', v_new_redeemed,
        'loyalty_tier', v_new_tier
    );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_reward(UUID, VARCHAR, UUID, INT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_reward(UUID, VARCHAR, UUID, INT, TEXT) TO service_role;
