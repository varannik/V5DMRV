import { z } from 'zod';

export const IsometricCreditQuantitySchema = z.object({
  credits: z.number(),
  credit_kgs: z.number(),
});

export const IsometricOrganisationRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  domain: z.string().optional(),
});

export const IsometricCreditBatchStatusSchema = z.enum(['ACTIVE', 'SPLIT', 'RETIRED', 'DELIVERED']);

export const IsometricCreditBatchSchema = z.object({
  id: z.string(),
  serial_number: z.string().optional(),
  status: IsometricCreditBatchStatusSchema.or(z.string()),
  size: IsometricCreditQuantitySchema,
  issued_at: z.string().optional(),
  retired_at: z.string().optional(),
  delivered_at: z.string().optional(),
  sequestered_on: z.string().optional(),
  country_of_issue: z.string().optional(),
  supplier_id: z.string().optional(),
  project_id: z.string().optional(),
  owner: IsometricOrganisationRefSchema.optional(),
  left_child_id: z.string().optional(),
  right_child_id: z.string().optional(),
});

export const IsometricPageInfoSchema = z.object({
  has_previous_page: z.boolean(),
  has_next_page: z.boolean(),
  start_cursor: z.string().optional(),
  end_cursor: z.string().optional(),
});

export const IsometricPaginatedCreditBatchSchema = z.object({
  nodes: z.array(IsometricCreditBatchSchema),
  total_count: z.number().optional(),
  page_info: IsometricPageInfoSchema.optional(),
});

export const IsometricCreditBalanceSchema = z.object({
  total: z.object({
    active_credits_total: IsometricCreditQuantitySchema,
    retired_credits_total: IsometricCreditQuantitySchema,
  }),
  supplier_balances: z.array(z.unknown()).optional(),
  project_balances: z.array(z.unknown()).optional(),
});

export function paginatedSchema(itemSchema) {
  return z.object({
    nodes: z.array(itemSchema),
    total_count: z.number().optional(),
    page_info: IsometricPageInfoSchema.optional(),
  });
}

/** Validate outbound response in dev/CI when strict mode enabled. */
export function validateOutbound(schema, data, label = 'response') {
  if (process.env.ISOMETRIC_MOCK_STRICT_VALIDATE === 'false') return data;
  return schema.parse(data);
}
