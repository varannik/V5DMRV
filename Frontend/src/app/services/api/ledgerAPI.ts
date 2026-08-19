import apiClient from '../schema';
import type { RegistryCode } from '@/app/ledger/types/normalizedCredit';
import type {
  CreateIsometricCheckoutPayload,
  CreateIsometricDeliveryPayload,
  CreateIsometricRetirementPayload,
  CreateIsometricTransferPayload,
  IsometricCheckoutFrequency,
} from './isometricTypes';

type QueryParams = Record<string, string | undefined>;

function withEnvironment(params?: QueryParams): QueryParams {
  if (typeof window === 'undefined') return params || {};
  const environment = localStorage.getItem('isometricEnvironment') || 'sandbox';
  return { ...params, environment };
}

function ledgerPath(registry: RegistryCode, suffix: string): string {
  return `ledger/${registry}/${suffix}`;
}

export const getConnectedRegistries = () =>
  apiClient<{ success: boolean; data: unknown[] }>('ledger/connected', { method: 'GET' });

export const getLedgerSummary = (params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `ledger/summary${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerBalance = (registry: RegistryCode, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, 'balance')}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerCreditBatches = (registry: RegistryCode, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, 'batches')}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerOrders = (registry: RegistryCode, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, 'orders')}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerTransferees = (registry: RegistryCode, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, 'transferees')}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerBeneficiaries = (registry: RegistryCode, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, 'beneficiaries')}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerTransfers = (registry: RegistryCode, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, 'transfers')}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerTransfer = (registry: RegistryCode, transferId: string, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, `transfers/${transferId}`)}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerTransferCreditBatches = (
  registry: RegistryCode,
  transferId: string,
  params?: QueryParams,
) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, `transfers/${transferId}/credit-batches`)}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerCreditBatch = (registry: RegistryCode, batchId: string, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, `credit-batches/${batchId}`)}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerDeliveries = (registry: RegistryCode, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, 'deliveries')}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerDelivery = (registry: RegistryCode, deliveryId: string, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, `deliveries/${deliveryId}`)}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerRetirements = (registry: RegistryCode, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, 'retirements')}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const getLedgerRetirement = (registry: RegistryCode, retirementId: string, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, `retirements/${retirementId}`)}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export const createLedgerDelivery = (registry: RegistryCode, body: CreateIsometricDeliveryPayload) => {
  const environment = typeof window !== 'undefined' ? localStorage.getItem('isometricEnvironment') || 'sandbox' : 'sandbox';
  return apiClient<{ success: boolean; data: unknown }>(ledgerPath(registry, 'deliveries'), {
    method: 'POST',
    body: JSON.stringify({ ...body, environment }),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const createLedgerTransfer = (registry: RegistryCode, body: CreateIsometricTransferPayload) => {
  const environment = typeof window !== 'undefined' ? localStorage.getItem('isometricEnvironment') || 'sandbox' : 'sandbox';
  return apiClient<{ success: boolean; data: unknown }>(ledgerPath(registry, 'transfers'), {
    method: 'POST',
    body: JSON.stringify({ ...body, environment }),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const createLedgerRetirement = (registry: RegistryCode, body: CreateIsometricRetirementPayload) => {
  const environment = typeof window !== 'undefined' ? localStorage.getItem('isometricEnvironment') || 'sandbox' : 'sandbox';
  return apiClient<{ success: boolean; data: unknown }>(ledgerPath(registry, 'retirements'), {
    method: 'POST',
    body: JSON.stringify({ ...body, environment }),
    headers: { 'Content-Type': 'application/json' },
  });
};

export const getLedgerStripeConfig = (registry: RegistryCode, params?: QueryParams) => {
  const query = new URLSearchParams(withEnvironment(params) as Record<string, string>).toString();
  return apiClient<{ success: boolean; data: unknown }>(
    `${ledgerPath(registry, 'stripe/config')}${query ? `?${query}` : ''}`,
    { method: 'GET' },
  );
};

export type LedgerCheckoutBody = Omit<
  CreateIsometricCheckoutPayload,
  'isometric_terms_and_conditions_accepted' | 'supplier_terms_and_conditions_accepted'
> & {
  frequency: IsometricCheckoutFrequency;
};

export const createLedgerCheckout = (registry: RegistryCode, body: LedgerCheckoutBody) =>
  apiClient<{ success: boolean; data: { url?: string } }>(ledgerPath(registry, 'stripe/checkout'), {
    method: 'POST',
    body: JSON.stringify({
      ...body,
      isometric_terms_and_conditions_accepted: true,
      supplier_terms_and_conditions_accepted: true,
      environment: typeof window !== 'undefined' ? localStorage.getItem('isometricEnvironment') || 'sandbox' : 'sandbox',
    }),
    headers: { 'Content-Type': 'application/json' },
  });
