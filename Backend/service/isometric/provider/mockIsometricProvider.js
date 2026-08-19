import { InMemoryIsometricRepository } from '../repository/inMemoryRepository.js';
import { applyScenarioMutations } from '../mock/seeder.js';
import {
  validateOutbound,
  IsometricPaginatedCreditBatchSchema,
  IsometricCreditBalanceSchema,
  IsometricCreditBatchSchema,
} from '../contract/schemas.js';
import { assertMockAuth } from '../mock/validation.js';
import { IsometricApiError } from '../contract/errors.js';

export class MockIsometricProvider {
  static isMock = true;

  /** @param {{ seed?: number, scenario?: string, persistPath?: string }} config */
  constructor(config = {}) {
    this.config = { seed: 42, scenario: 'C', ...config };
    this.repository = new InMemoryIsometricRepository(this.config);
    if (!this.repository.loadedFromPersist) {
      applyScenarioMutations(this.repository, this.config);
    }
    this.isMock = true;
  }

  getHealthStats() {
    return this.repository.getStats();
  }

  async testConnection(options = {}) {
    assertMockAuth(options);
    const org = this.repository.getOrganisation();
    return {
      success: true,
      organisation: org,
      message: `Connected to ${org.name}`,
    };
  }

  async getCurrentSupplier(_options = {}) {
    return this.repository.getSupplier();
  }

  async getProjects(params = {}, _options = {}) {
    return this.repository.listProjects(params);
  }

  async getProject(projectId, _options = {}) {
    return this.repository.getProject(projectId);
  }

  async getSupplierProjects(supplierId, params = {}, _options = {}) {
    return this.repository.listProjectsForSupplier(supplierId, params);
  }

  async getIssuances(params = {}, _options = {}) {
    return this.repository.listIssuances(params);
  }

  async getSupplierIssuances(supplierId, params = {}, _options = {}) {
    return this.repository.listIssuancesForSupplier(supplierId, params);
  }

  async getIssuance(issuanceId, _options = {}) {
    return this.repository.getIssuance(issuanceId);
  }

  async getIssuanceCreditBatches(issuanceId, _options = {}) {
    return validateOutbound(
      IsometricPaginatedCreditBatchSchema,
      this.repository.listIssuanceCreditBatches(issuanceId),
    );
  }

  async getCreditBatch(batchId, _options = {}) {
    return validateOutbound(IsometricCreditBatchSchema, this.repository.getCreditBatch(batchId));
  }

  async getOrganisationCreditBalance(orgId, _options = {}) {
    return validateOutbound(IsometricCreditBalanceSchema, this.repository.getOrganisationCreditBalance(orgId));
  }

  async getOrganisationCreditBatches(orgId, params = {}, _options = {}) {
    return validateOutbound(
      IsometricPaginatedCreditBatchSchema,
      this.repository.listOrganisationCreditBatches(orgId, params),
    );
  }

  async getDeliveries(params = {}, _options = {}) {
    return this.repository.listDeliveries(params);
  }

  async getDelivery(deliveryId, _options = {}) {
    return this.repository.getDelivery(deliveryId);
  }

  async getDeliveryCreditBatches(deliveryId, _options = {}) {
    return validateOutbound(
      IsometricPaginatedCreditBatchSchema,
      this.repository.listDeliveryCreditBatches(deliveryId),
    );
  }

  async createDelivery(body, _options = {}) {
    return this.repository.createDelivery(body);
  }

  async getRetirements(params = {}, _options = {}) {
    return this.repository.listRetirements(params);
  }

  async getRetirement(retirementId, _options = {}) {
    return this.repository.getRetirement(retirementId);
  }

  async getRetirementCreditBatches(retirementId, _options = {}) {
    return validateOutbound(
      IsometricPaginatedCreditBatchSchema,
      this.repository.listRetirementCreditBatches(retirementId),
    );
  }

  async createRetirement(body, _options = {}) {
    return this.repository.createRetirement(body);
  }

  async createTransfer(body, _options = {}) {
    return this.repository.createTransfer(body);
  }

  async getTransfer(transferId, _options = {}) {
    return this.repository.getTransfer(transferId);
  }

  async getTransferCreditBatches(transferId, _options = {}) {
    return validateOutbound(
      IsometricPaginatedCreditBatchSchema,
      this.repository.listTransferCreditBatches(transferId),
    );
  }

  async getTransferees(params = {}, _options = {}) {
    return this.repository.listTransferees(params);
  }

  async getBeneficiaries(params = {}, _options = {}) {
    return this.repository.listBeneficiaries(params);
  }

  async getTransfers(params = {}, _options = {}) {
    return this.repository.listTransfers(params);
  }

  async getOrganisationOrders(orgId, params = {}, _options = {}) {
    return this.repository.listOrders(orgId, params);
  }

  async getStripeConfig(_options = {}) {
    return this.repository.getStripeConfig();
  }

  async createStripeCheckout(body, _options = {}) {
    return this.repository.createStripeCheckout(body);
  }

  async getRemovals(params = {}, _options = {}) {
    return this.repository.listRemovals(params);
  }

  async createRetirementFromOldest(body, _options = {}) {
    const conn = await this.testConnection();
    const batches = await this.getOrganisationCreditBatches(conn.organisation.id, { first: 100 });
    const oldest = [...batches.nodes]
      .filter((b) => b.status === 'ACTIVE')
      .sort((a, b) => String(a.issued_at || a.id).localeCompare(String(b.issued_at || b.id)))[0];
    if (!oldest) {
      throw IsometricApiError.validation('No active credit batches available');
    }
    const qty = body?.credit_quantity_kg || oldest.size.credit_kgs;
    return this.createRetirement({
      ...body,
      credit_batch_quantities: [{ credit_batch_id: oldest.id, credit_quantity_kg: qty }],
    });
  }
}
