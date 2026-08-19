import { test, describe, it, expect, beforeEach } from 'vitest';
import {
  IsometricPaginatedCreditBatchSchema,
  IsometricCreditBalanceSchema,
} from '../../../service/isometric/contract/schemas.js';
import { MockIsometricProvider } from '../../../service/isometric/provider/mockIsometricProvider.js';

/**
 * Shared contract test harness for Isometric provider implementations.
 */
export function describeProvider(name, factory) {
  describe(name, () => {
    let provider;

    beforeEach(() => {
      provider = factory();
    });

    it('testConnection returns organisation', async () => {
      const conn = await provider.testConnection();
      expect(conn.success).toBe(true);
      expect(conn.organisation?.id).toMatch(/^org_/);
    });

    it('returns paginated credit batches matching schema', async () => {
      const conn = await provider.testConnection();
      const page = await provider.getOrganisationCreditBatches(conn.organisation.id, { first: 10 });
      expect(() => IsometricPaginatedCreditBatchSchema.parse(page)).not.toThrow();
      expect(Array.isArray(page.nodes)).toBe(true);
    });

    it('returns credit balance matching schema', async () => {
      const conn = await provider.testConnection();
      const balance = await provider.getOrganisationCreditBalance(conn.organisation.id);
      expect(() => IsometricCreditBalanceSchema.parse(balance)).not.toThrow();
    });

    it('paginates with stable cursors', async () => {
      const conn = await provider.testConnection();
      const page1 = await provider.getOrganisationCreditBatches(conn.organisation.id, { first: 5 });
      if (!page1.page_info?.has_next_page) return;
      const page2 = await provider.getOrganisationCreditBatches(conn.organisation.id, {
        first: 5,
        after: page1.page_info.end_cursor,
      });
      const ids1 = page1.nodes.map((n) => n.id);
      const ids2 = page2.nodes.map((n) => n.id);
      expect(ids1.some((id) => ids2.includes(id))).toBe(false);
    });

    it('404 for missing credit batch', async () => {
      await expect(provider.getCreditBatch('ctb_nonexistent')).rejects.toMatchObject({
        status: 404,
      });
    });
  });
}

describeProvider('MockIsometricProvider', () => new MockIsometricProvider({ seed: 42, scenario: 'B' }));

describe('MockIsometricProvider lifecycle', () => {
  it('splits batch on partial retirement', async () => {
    const provider = new MockIsometricProvider({ seed: 42, scenario: 'B' });
    const conn = await provider.testConnection();
    const batches = await provider.getOrganisationCreditBatches(conn.organisation.id, { first: 10 });
    const parent = batches.nodes.find((b) => b.status === 'ACTIVE');
    expect(parent).toBeDefined();

    const retireKg = Math.min(300, parent.size.credit_kgs - 1);
    const beneficiary = (await provider.getBeneficiaries({ first: 1 })).nodes[0];

    await provider.createRetirement({
      beneficiary_organisation_id: beneficiary.id,
      retirement_purposes: ['corporate_targets'],
      credit_batch_quantities: [{ credit_batch_id: parent.id, credit_quantity_kg: retireKg }],
    });

    const updatedParent = await provider.getCreditBatch(parent.id);
    expect(updatedParent.status).toBe('SPLIT');
    expect(updatedParent.left_child_id).toBeDefined();
    expect(updatedParent.right_child_id).toBeDefined();

    const leftChild = await provider.getCreditBatch(updatedParent.left_child_id);
    const rightChild = await provider.getCreditBatch(updatedParent.right_child_id);
    expect(leftChild.status).toBe('ACTIVE');
    expect(rightChild.status).toBe('RETIRED');
    expect(leftChild.size.credit_kgs + rightChild.size.credit_kgs).toBe(parent.size.credit_kgs);
  });

  it('422 for insufficient credits', async () => {
    const provider = new MockIsometricProvider({ seed: 42, scenario: 'B' });
    const conn = await provider.testConnection();
    const batches = await provider.getOrganisationCreditBatches(conn.organisation.id, { first: 1 });
    const batch = batches.nodes[0];
    const beneficiary = (await provider.getBeneficiaries({ first: 1 })).nodes[0];

    await expect(
      provider.createRetirement({
        beneficiary_organisation_id: beneficiary.id,
        retirement_purposes: ['corporate_targets'],
        credit_batch_quantities: [{
          credit_batch_id: batch.id,
          credit_quantity_kg: batch.size.credit_kgs + 1,
        }],
      }),
    ).rejects.toMatchObject({ status: 422 });
  });
});

describe('MockIsometricProvider empty scenario', () => {
  it('returns empty batch list with valid page_info', async () => {
    const provider = new MockIsometricProvider({ seed: 42, scenario: 'A' });
    const conn = await provider.testConnection();
    const page = await provider.getOrganisationCreditBatches(conn.organisation.id, { first: 10 });
    expect(page.nodes).toHaveLength(0);
    expect(page.page_info).toBeDefined();
    expect(page.page_info.has_next_page).toBe(false);
  });
});

describe('MockIsometricProvider pagination scenario C', () => {
  it('honors first param and reports total_count', async () => {
    const provider = new MockIsometricProvider({ seed: 42, scenario: 'C' });
    const conn = await provider.testConnection();
    const page = await provider.getOrganisationCreditBatches(conn.organisation.id, { first: 10 });
    expect(page.nodes.length).toBeLessThanOrEqual(10);
    expect(page.total_count).toBeGreaterThan(0);
    expect(page.page_info?.has_next_page).toBe(true);
  });
});
