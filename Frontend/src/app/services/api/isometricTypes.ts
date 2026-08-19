/**
 * Isometric Registry API v0 — shared TypeScript types for Ledger + DMRV.
 * Batch status uses uppercase enums per Registry API responses.
 */

export type IsometricCreditBatchStatus = "ACTIVE" | "SPLIT" | "RETIRED" | "DELIVERED";

export type IsometricOrderStatus = "PLACED" | "IN_PROGRESS" | "COMPLETED";

export type IsometricRetirementPurpose =
  | "corporate_targets"
  | "product_and_services"
  | "events"
  | "business_operations"
  | "other";

export type IsometricCheckoutFrequency = "one_time" | "monthly" | "yearly";

export interface IsometricCreditQuantity {
  credits: number;
  credit_kgs: number;
}

export interface IsometricCreditBatchQuantity {
  credit_batch_id: string;
  credit_quantity_kg: number;
}

export interface IsometricOrganisationRef {
  id: string;
  name: string;
  domain?: string;
}

export interface IsometricSupplierRef {
  id: string;
  name?: string;
  organisation?: IsometricOrganisationRef;
}

export interface IsometricCreditBatch {
  id: string;
  serial_number?: string;
  status: IsometricCreditBatchStatus | string;
  size: IsometricCreditQuantity;
  issued_at?: string;
  retired_at?: string;
  delivered_at?: string;
  sequestered_on?: string;
  country_of_issue?: string;
  supplier_id?: string;
  project_id?: string;
  owner?: IsometricOrganisationRef;
  left_child_id?: string;
  right_child_id?: string;
}

export interface IsometricCreditBalance {
  total: {
    active_credits_total: IsometricCreditQuantity;
    retired_credits_total: IsometricCreditQuantity;
  };
  supplier_balances?: unknown[];
  project_balances?: unknown[];
}

export interface IsometricTransferee {
  id: string;
  name: string;
  domain?: string;
}

export interface IsometricBeneficiary {
  id: string;
  name: string;
}

export interface IsometricTransfer {
  id: string;
  transferred_at?: string;
  from_organisation?: IsometricOrganisationRef;
  to_organisation?: IsometricOrganisationRef;
  notes?: string;
  url?: string;
}

export interface IsometricDelivery {
  id: string;
  delivered_at?: string;
  order_id?: string;
  from_supplier?: IsometricSupplierRef;
  to_organisation?: IsometricOrganisationRef;
  credit_batch_size_total?: IsometricCreditQuantity;
  url?: string;
  notes?: string;
}

export interface IsometricRetirement {
  id: string;
  retired_at?: string;
  beneficiary_organisation?: IsometricOrganisationRef;
  retirement_purposes?: IsometricRetirementPurpose[];
  notes?: string;
  url?: string;
}

export interface IsometricOrder {
  id: string;
  effective_contract_date?: string;
  fulfilled_at?: string;
  buyer_organisation?: IsometricOrganisationRef;
  supplier?: IsometricSupplierRef;
  status?: IsometricOrderStatus | string;
  credits_ordered?: IsometricCreditQuantity;
  credits_delivered?: IsometricCreditQuantity;
}

export interface IsometricPageInfo {
  has_previous_page: boolean;
  start_cursor?: string;
  has_next_page: boolean;
  end_cursor?: string;
}

export interface IsometricPaginatedResponse<T> {
  nodes: T[];
  total_count?: number;
  page_info?: IsometricPageInfo;
}

export interface CreateIsometricDeliveryPayload {
  order_id: string;
  notes?: string;
  credit_batch_quantities: IsometricCreditBatchQuantity[];
}

export interface CreateIsometricTransferPayload {
  to_organisation_id: string;
  notes?: string;
  credit_batch_quantities: IsometricCreditBatchQuantity[];
}

export interface CreateIsometricRetirementPayload {
  beneficiary_organisation_id: string;
  retirement_purposes: IsometricRetirementPurpose[];
  notes?: string;
  credit_batch_quantities: IsometricCreditBatchQuantity[];
}

export interface CreateIsometricCheckoutPayload {
  quantity_kg: number;
  frequency: IsometricCheckoutFrequency;
  isometric_terms_and_conditions_accepted: boolean;
  supplier_terms_and_conditions_accepted: boolean;
}

export interface IsometricStripeCheckoutResult {
  url: string;
}

/** Map legacy lowercase batch status to Registry uppercase enum. */
export function normalizeIsometricBatchStatus(
  status: string | undefined | null,
): IsometricCreditBatchStatus | string {
  if (!status) return "ACTIVE";
  const upper = status.toUpperCase();
  if (upper === "ACTIVE" || upper === "SPLIT" || upper === "RETIRED" || upper === "DELIVERED") {
    return upper;
  }
  return upper;
}
