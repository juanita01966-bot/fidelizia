import type { SupabaseAdminClient } from '@/lib/supabase/server';
import type { Database, Json } from '@/types/database';
import type {
  BillingEvent,
  BillingInvoice,
  BillingInvoiceStatus,
  BillingProvider,
  Merchant,
  SecurityAuditLog,
  SecurityAuditSeverity,
  SubscriptionStatus,
} from '@/types/domain';
import { mapMerchantRow } from './merchantRepo';

export interface CreateBillingInvoiceInput {
  merchantId: string;
  reference: string;
  amountCop: number;
  currency?: string;
  status?: BillingInvoiceStatus;
  provider?: BillingProvider;
  paymentMethod?: string | null;
  providerTxId?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  paidAt?: string | null;
  isSimulated?: boolean;
  recordedBy?: string | null;
  notes?: string | null;
  metadata?: Record<string, unknown>;
}

export interface UpdateBillingInvoiceInput {
  status?: BillingInvoiceStatus;
  provider?: BillingProvider;
  paymentMethod?: string | null;
  providerTxId?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  paidAt?: string | null;
  notes?: string | null;
  metadata?: Record<string, unknown>;
}

export interface RecordBillingEventInput {
  provider: BillingProvider;
  eventId: string;
  eventType: string;
  merchantId?: string | null;
  invoiceId?: string | null;
  signatureVerified?: boolean;
  payload?: Record<string, unknown>;
}

export interface UpdateMerchantSubscriptionInput {
  subscription_status?: SubscriptionStatus;
  plan_price_cop?: number;
  trial_ends_at?: string;
  current_period_end?: string | null;
  grace_until?: string | null;
  suspended_reason?: string | null;
  billing_provider?: BillingProvider;
  is_active?: boolean;
}

export interface UpdatePaymentSourceInput {
  billingProvider: BillingProvider;
  paymentSourceId: string | null;
  customerEmail: string | null;
  cardBrand: string | null;
  cardLast4: string | null;
  cardExp: string | null;
}

export interface CreateSecurityAuditLogInput {
  actorType: string;
  actorId?: string | null;
  merchantId?: string | null;
  action: string;
  severity?: SecurityAuditSeverity;
  ipHash?: string | null;
  uaHash?: string | null;
  details?: Record<string, unknown>;
}

function isUniqueViolationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === '23505') return true;
  const msg = String(error.message ?? '').toLowerCase();
  return msg.includes('duplicate key') || msg.includes('uq_billing_events_provider_event');
}

export const billingRepo = {
  async createInvoice(
    client: SupabaseAdminClient,
    input: CreateBillingInvoiceInput
  ): Promise<BillingInvoice> {
    const insertPayload: Database['public']['Tables']['billing_invoices']['Insert'] = {
      merchant_id: input.merchantId,
      reference: input.reference,
      amount_cop: Math.max(0, Math.round(input.amountCop)),
      currency: input.currency ?? 'COP',
      status: input.status ?? 'pending',
      provider: input.provider ?? 'manual',
      payment_method: input.paymentMethod ?? null,
      provider_tx_id: input.providerTxId ?? null,
      period_start: input.periodStart ?? null,
      period_end: input.periodEnd ?? null,
      paid_at: input.paidAt ?? null,
      is_simulated: Boolean(input.isSimulated),
      recorded_by: input.recordedBy ?? null,
      notes: input.notes ?? null,
      metadata: (input.metadata ?? {}) as unknown as Json,
    };

    const { data, error } = await client
      .from('billing_invoices')
      .insert(insertPayload)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`[billingRepo.createInvoice] ${error?.message ?? 'Insert failed'}`);
    }
    return data as BillingInvoice;
  },

  async updateInvoice(
    client: SupabaseAdminClient,
    invoiceId: string,
    patch: UpdateBillingInvoiceInput
  ): Promise<BillingInvoice> {
    const updatePayload: Database['public']['Tables']['billing_invoices']['Update'] = {
      updated_at: new Date().toISOString(),
    };

    if (patch.status !== undefined) updatePayload.status = patch.status;
    if (patch.provider !== undefined) updatePayload.provider = patch.provider;
    if (patch.paymentMethod !== undefined) updatePayload.payment_method = patch.paymentMethod;
    if (patch.providerTxId !== undefined) updatePayload.provider_tx_id = patch.providerTxId;
    if (patch.periodStart !== undefined) updatePayload.period_start = patch.periodStart;
    if (patch.periodEnd !== undefined) updatePayload.period_end = patch.periodEnd;
    if (patch.paidAt !== undefined) updatePayload.paid_at = patch.paidAt;
    if (patch.notes !== undefined) updatePayload.notes = patch.notes;
    if (patch.metadata !== undefined) updatePayload.metadata = patch.metadata as unknown as Json;

    const { data, error } = await client
      .from('billing_invoices')
      .update(updatePayload)
      .eq('id', invoiceId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`[billingRepo.updateInvoice] ${error?.message ?? 'Invoice not found'}`);
    }
    return data as BillingInvoice;
  },

  async getInvoiceByReference(
    client: SupabaseAdminClient,
    reference: string
  ): Promise<BillingInvoice | null> {
    const cleanRef = reference.trim();
    if (!cleanRef) return null;

    const { data, error } = await client
      .from('billing_invoices')
      .select('*')
      .eq('reference', cleanRef)
      .maybeSingle();

    if (error) {
      throw new Error(`[billingRepo.getInvoiceByReference] ${error.message}`);
    }
    return (data as BillingInvoice | null) ?? null;
  },

  async listInvoicesByMerchant(
    client: SupabaseAdminClient,
    merchantId: string,
    limit = 50
  ): Promise<BillingInvoice[]> {
    const { data, error } = await client
      .from('billing_invoices')
      .select('*')
      .eq('merchant_id', merchantId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(`[billingRepo.listInvoicesByMerchant] ${error.message}`);
    }
    return (data ?? []) as BillingInvoice[];
  },

  async listRecentInvoices(client: SupabaseAdminClient, limit = 100): Promise<BillingInvoice[]> {
    const { data, error } = await client
      .from('billing_invoices')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(`[billingRepo.listRecentInvoices] ${error.message}`);
    }
    return (data ?? []) as BillingInvoice[];
  },

  /**
   * Idempotent event ingestion backed by UNIQUE (provider, event_id).
   * Returns { inserted: false, event: null } when the event was already processed.
   */
  async recordEventIfNew(
    client: SupabaseAdminClient,
    input: RecordBillingEventInput
  ): Promise<{ inserted: boolean; event: BillingEvent | null }> {
    const insertPayload: Database['public']['Tables']['billing_events']['Insert'] = {
      provider: input.provider,
      event_id: input.eventId,
      event_type: input.eventType,
      merchant_id: input.merchantId ?? null,
      invoice_id: input.invoiceId ?? null,
      signature_verified: Boolean(input.signatureVerified),
      payload: (input.payload ?? {}) as unknown as Json,
    };

    const { data, error } = await client
      .from('billing_events')
      .insert(insertPayload)
      .select('*')
      .single();

    if (error) {
      if (isUniqueViolationError(error)) {
        return { inserted: false, event: null };
      }
      throw new Error(`[billingRepo.recordEventIfNew] ${error.message}`);
    }

    return { inserted: true, event: data as BillingEvent };
  },

  async listEventsByMerchant(
    client: SupabaseAdminClient,
    merchantId: string,
    limit = 50
  ): Promise<BillingEvent[]> {
    const { data, error } = await client
      .from('billing_events')
      .select('*')
      .eq('merchant_id', merchantId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      throw new Error(`[billingRepo.listEventsByMerchant] ${error.message}`);
    }
    return (data ?? []) as BillingEvent[];
  },

  async updateMerchantSubscription(
    client: SupabaseAdminClient,
    merchantId: string,
    patch: UpdateMerchantSubscriptionInput
  ): Promise<Merchant> {
    const updatePayload: Database['public']['Tables']['merchants']['Update'] = {
      updated_at: new Date().toISOString(),
    };

    if (patch.subscription_status !== undefined) {
      updatePayload.subscription_status = patch.subscription_status;
    }
    if (patch.plan_price_cop !== undefined) {
      updatePayload.plan_price_cop = Math.max(0, Math.round(patch.plan_price_cop));
    }
    if (patch.trial_ends_at !== undefined) {
      updatePayload.trial_ends_at = patch.trial_ends_at;
    }
    if (patch.current_period_end !== undefined) {
      updatePayload.current_period_end = patch.current_period_end;
    }
    if (patch.grace_until !== undefined) {
      updatePayload.grace_until = patch.grace_until;
    }
    if (patch.suspended_reason !== undefined) {
      updatePayload.suspended_reason = patch.suspended_reason;
    }
    if (patch.billing_provider !== undefined) {
      updatePayload.billing_provider = patch.billing_provider;
    }
    if (patch.is_active !== undefined) {
      updatePayload.is_active = patch.is_active;
    }

    const { data, error } = await client
      .from('merchants')
      .update(updatePayload)
      .eq('id', merchantId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(
        `[billingRepo.updateMerchantSubscription] ${error?.message ?? 'Merchant not found'}`
      );
    }

    return mapMerchantRow(data);
  },

  async updateMerchantPaymentSource(
    client: SupabaseAdminClient,
    merchantId: string,
    input: UpdatePaymentSourceInput
  ): Promise<Merchant> {
    const { data, error } = await client
      .from('merchants')
      .update({
        billing_provider: input.billingProvider,
        wompi_payment_source_id: input.paymentSourceId,
        wompi_customer_email: input.customerEmail,
        card_brand: input.cardBrand,
        card_last4: input.cardLast4 ? input.cardLast4.slice(-4) : null,
        card_exp: input.cardExp,
        updated_at: new Date().toISOString(),
      })
      .eq('id', merchantId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(
        `[billingRepo.updateMerchantPaymentSource] ${error?.message ?? 'Merchant not found'}`
      );
    }

    return mapMerchantRow(data);
  },

  async listSecurityAuditLogs(
    client: SupabaseAdminClient,
    options?: { merchantId?: string; limit?: number }
  ): Promise<SecurityAuditLog[]> {
    const limit = options?.limit ?? 100;
    let query = client
      .from('security_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (options?.merchantId) {
      query = query.eq('merchant_id', options.merchantId);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`[billingRepo.listSecurityAuditLogs] ${error.message}`);
    }
    return (data ?? []) as SecurityAuditLog[];
  },

  async recordSecurityAuditLog(
    client: SupabaseAdminClient,
    input: CreateSecurityAuditLogInput
  ): Promise<void> {
    const { error } = await client.from('security_audit_logs').insert({
      actor_type: input.actorType,
      actor_id: input.actorId ?? null,
      merchant_id: input.merchantId ?? null,
      action: input.action,
      severity: input.severity ?? 'info',
      ip_hash: input.ipHash ?? null,
      ua_hash: input.uaHash ?? null,
      details: (input.details ?? {}) as unknown as Json,
    });

    if (error) {
      throw new Error(`[billingRepo.recordSecurityAuditLog] ${error.message}`);
    }
  },
};
