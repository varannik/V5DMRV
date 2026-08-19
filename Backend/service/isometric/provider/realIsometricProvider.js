import isometricClient from '../../isometricApiClient.js';

/**
 * Thin adapter over isometricApiClient — used when switching to real sandbox.
 */
export class RealIsometricProvider {
  static isMock = false;

  constructor(client = isometricClient) {
    this.client = client;
    this.isMock = false;
  }

  async testConnection(options = {}) {
    return this.client.testConnection({
      accessToken: options.accessToken,
      clientSecret: options.clientSecret,
    });
  }

  async getCurrentSupplier(options = {}) {
    return this.client.getCurrentSupplier(options);
  }

  async getProjects(params = {}, options = {}) {
    return this.client.getProjects(params, options);
  }

  async getProject(projectId, options = {}) {
    return this.client.getProject(projectId, options);
  }

  async getSupplierProjects(supplierId, params = {}, options = {}) {
    return this.client.getSupplierProjects(supplierId, params, options);
  }

  async getIssuances(params = {}, options = {}) {
    return this.client.getIssuances(params, options);
  }

  async getSupplierIssuances(supplierId, params = {}, options = {}) {
    return this.client.getSupplierIssuances(supplierId, params, options);
  }

  async getIssuance(issuanceId, options = {}) {
    return this.client.getIssuance(issuanceId, options);
  }

  async getIssuanceCreditBatches(issuanceId, options = {}) {
    return this.client.getIssuanceCreditBatches(issuanceId, options);
  }

  async getCreditBatch(batchId, options = {}) {
    return this.client.getCreditBatch(batchId, options);
  }

  async getOrganisationCreditBalance(orgId, options = {}) {
    return this.client.getOrganisationCreditBalance(orgId, options);
  }

  async getOrganisationCreditBatches(orgId, params = {}, options = {}) {
    return this.client.getOrganisationCreditBatches(orgId, params, options);
  }

  async getDeliveries(params = {}, options = {}) {
    return this.client.getDeliveries(params, options);
  }

  async getDelivery(deliveryId, options = {}) {
    return this.client.getDelivery(deliveryId, options);
  }

  async getDeliveryCreditBatches(deliveryId, options = {}) {
    return this.client.getDeliveryCreditBatches(deliveryId, options);
  }

  async createDelivery(body, options = {}) {
    return this.client.createDelivery(body, options);
  }

  async getRetirements(params = {}, options = {}) {
    return this.client.getRetirements(params, options);
  }

  async getRetirement(retirementId, options = {}) {
    return this.client.getRetirement(retirementId, options);
  }

  async getRetirementCreditBatches(retirementId, options = {}) {
    return this.client.getRetirementCreditBatches(retirementId, options);
  }

  async createRetirement(body, options = {}) {
    return this.client.createRetirement(body, options);
  }

  async createTransfer(body, options = {}) {
    return this.client.createTransfer(body, options);
  }

  async getTransfer(transferId, options = {}) {
    return this.client.getTransfer(transferId, options);
  }

  async getTransferCreditBatches(transferId, options = {}) {
    return this.client.getTransferCreditBatches(transferId, options);
  }

  async getTransferees(params = {}, options = {}) {
    return this.client.getTransferees(params, options);
  }

  async getBeneficiaries(params = {}, options = {}) {
    return this.client.getBeneficiaries(params, options);
  }

  async getTransfers(params = {}, options = {}) {
    return this.client.getTransfers(params, options);
  }

  async getOrganisationOrders(orgId, params = {}, options = {}) {
    return this.client.getOrganisationOrders(orgId, params, options);
  }

  async getStripeConfig(options = {}) {
    return this.client.getStripeConfig(options);
  }

  async createStripeCheckout(body, options = {}) {
    return this.client.createStripeCheckout(body, options);
  }

  async getRemovals(params = {}, options = {}) {
    return this.client.getRemovals(params, options);
  }

  async createRetirementFromOldest(body, options = {}) {
    return this.client.createRetirementFromOldest(body, options);
  }
}

export default RealIsometricProvider;
