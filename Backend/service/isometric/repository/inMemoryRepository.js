import { v5 as uuidv5 } from 'uuid';
import { paginate } from '../mock/relayPagination.js';
import { splitBatchForPartial, kgToQuantity } from '../mock/creditBatchSplit.js';
import {
  validateRetirementPayload,
  validateTransferPayload,
  validateDeliveryPayload,
  validateStripeCheckoutPayload,
  assertEntityExists,
} from '../mock/validation.js';
import { buildMockStripeCheckoutUrl } from '../mock/mockStripeCheckout.js';
import { buildMockCertificateUrl } from '../mock/mockCertificateUrl.js';
import { IsometricApiError } from '../contract/errors.js';
import { seedMockData } from '../mock/seeder.js';
import { loadPersistedStore, schedulePersist } from './jsonPersistence.js';

const ID_NAMESPACE = '00000000-0000-4000-8000-000000000002';

function nextId(prefix, store) {
  store._idCounter = (store._idCounter || 0) + 1;
  const raw = uuidv5(`${store.seed}:${prefix}:${store._idCounter}:${Date.now()}`, ID_NAMESPACE).replace(/-/g, '');
  return `${prefix}_${raw.slice(0, 26)}`;
}

export class InMemoryIsometricRepository {
  /** @param {{ seed?: number, scenario?: string, persistPath?: string }} config */
  constructor(config = {}) {
    this.persistPath = config.persistPath || process.env.ISOMETRIC_MOCK_PERSIST_PATH || null;
    const persisted = loadPersistedStore(this.persistPath);
    this.loadedFromPersist = !!persisted;
    this.store = persisted || seedMockData(config);
    if (!this.store._idCounter) this.store._idCounter = 0;
  }

  getStats() {
    const activeKgs = [...this.store.creditBatches.values()]
      .filter((b) => b.status === 'ACTIVE')
      .reduce((s, b) => s + b.size.credit_kgs, 0);
    return {
      provider: 'mock',
      seed: this.store.seed,
      scenario: this.store.scenario,
      projects: this.store.projects.size,
      issuances: this.store.issuances.size,
      creditBatches: this.store.creditBatches.size,
      retirements: this.store.retirements.size,
      activeCreditKgs: activeKgs,
    };
  }

  getOrganisation() {
    return this.store.organisation;
  }

  getSupplier() {
    return this.store.supplier;
  }

  listProjects(params = {}) {
    return paginate([...this.store.projects.values()], params);
  }

  getProject(projectId) {
    return assertEntityExists(this.store.projects.get(projectId), 'Project not found');
  }

  listProjectsForSupplier(supplierId, params = {}) {
    const items = [...this.store.projects.values()].filter(
      (p) => p.supplier_id === supplierId || p.supplier?.id === supplierId,
    );
    return paginate(items, params);
  }

  listIssuances(params = {}) {
    return paginate([...this.store.issuances.values()], params, (i) => i.issued_at || i.id);
  }

  listIssuancesForSupplier(supplierId, params = {}) {
    const items = [...this.store.issuances.values()].filter(
      (i) => i.supplier?.id === supplierId || i.supplier_id === supplierId,
    );
    return paginate(items, params, (i) => i.issued_at || i.id);
  }

  getIssuance(issuanceId) {
    return assertEntityExists(this.store.issuances.get(issuanceId), 'Issuance not found');
  }

  listIssuanceCreditBatches(issuanceId) {
    this.getIssuance(issuanceId);
    const items = [...this.store.creditBatches.values()].filter((b) => b._issuance_id === issuanceId);
    return paginate(items, {});
  }

  getCreditBatch(batchId) {
    return assertEntityExists(this.store.creditBatches.get(batchId), 'Credit batch not found');
  }

  listOrganisationCreditBatches(orgId, params = {}) {
    const items = [...this.store.creditBatches.values()].filter(
      (b) => b.owner?.id === orgId || this.store.organisation.id === orgId,
    );
    return paginate(items, params, (b) => b.issued_at || b.id);
  }

  getOrganisationCreditBalance(orgId) {
    if (orgId !== this.store.organisation.id) {
      throw IsometricApiError.notFound('Organisation not found');
    }
    let activeKgs = 0;
    let retiredKgs = 0;
    for (const batch of this.store.creditBatches.values()) {
      if (batch.status === 'ACTIVE') activeKgs += batch.size.credit_kgs;
      if (batch.status === 'RETIRED') retiredKgs += batch.size.credit_kgs;
    }
    const projectBalances = [...this.store.projects.values()].map((project) => {
      let pk = 0;
      for (const batch of this.store.creditBatches.values()) {
        if (batch.project_id === project.id && batch.status === 'ACTIVE') {
          pk += batch.size.credit_kgs;
        }
      }
      return { project_id: project.id, active_credits_total: kgToQuantity(pk) };
    });
    return {
      total: {
        active_credits_total: kgToQuantity(activeKgs),
        retired_credits_total: kgToQuantity(retiredKgs),
      },
      supplier_balances: [{
        supplier_id: this.store.supplier.id,
        active_credits_total: kgToQuantity(activeKgs),
      }],
      project_balances: projectBalances,
    };
  }

  listDeliveries(params = {}) {
    return paginate([...this.store.deliveries.values()], params, (d) => d.delivered_at || d.id);
  }

  getDelivery(deliveryId) {
    return assertEntityExists(this.store.deliveries.get(deliveryId), 'Delivery not found');
  }

  listDeliveryCreditBatches(deliveryId) {
    this.getDelivery(deliveryId);
    const ids = this.store.deliveryBatchLinks.get(deliveryId) || [];
    const nodes = ids.map((id) => this.store.creditBatches.get(id)).filter(Boolean);
    return paginate(nodes, {});
  }

  createDelivery(body) {
    validateDeliveryPayload(body, this.store);
    const deliveryId = nextId('dlv', this.store);
    const now = new Date().toISOString();
    const consumed = this.applyBatchQuantities(body.credit_batch_quantities, 'DELIVERED', now);
    const order = this.store.orders.get(body.order_id);
    const delivery = {
      id: deliveryId,
      delivered_at: now,
      order_id: body.order_id,
      from_supplier: this.store.supplier,
      to_organisation: order?.buyer_organisation || this.store.organisation,
      credit_batch_size_total: kgToQuantity(
        body.credit_batch_quantities.reduce((s, q) => s + q.credit_quantity_kg, 0),
      ),
      notes: body.notes,
      url: buildMockCertificateUrl('delivery', deliveryId),
    };
    this.store.deliveries.set(deliveryId, delivery);
    this.store.deliveryBatchLinks.set(deliveryId, consumed.map((b) => b.id));
    this.persist();
    return delivery;
  }

  listRetirements(params = {}) {
    return paginate([...this.store.retirements.values()], params, (r) => r.retired_at || r.id);
  }

  getRetirement(retirementId) {
    return assertEntityExists(this.store.retirements.get(retirementId), 'Retirement not found');
  }

  listRetirementCreditBatches(retirementId) {
    this.getRetirement(retirementId);
    const ids = this.store.retirementBatchLinks.get(retirementId) || [];
    const nodes = ids.map((id) => this.store.creditBatches.get(id)).filter(Boolean);
    return paginate(nodes, {});
  }

  createRetirement(body) {
    validateRetirementPayload(body, this.store);
    const retirementId = nextId('rtm', this.store);
    const now = new Date().toISOString();
    const consumed = this.applyBatchQuantities(body.credit_batch_quantities, 'RETIRED', now);
    const beneficiary = this.store.beneficiaries.get(body.beneficiary_organisation_id)
      || { id: body.beneficiary_organisation_id, name: 'Beneficiary' };
    const retirement = {
      id: retirementId,
      retired_at: now,
      beneficiary_organisation: beneficiary,
      retirement_purposes: body.retirement_purposes,
      notes: body.notes,
      url: buildMockCertificateUrl('retirement', retirementId),
    };
    this.store.retirements.set(retirementId, retirement);
    this.store.retirementBatchLinks.set(retirementId, consumed.map((b) => b.id));
    this.persist();
    return retirement;
  }

  createTransfer(body) {
    validateTransferPayload(body, this.store);
    const transferId = nextId('trf', this.store);
    const now = new Date().toISOString();
    const consumed = this.applyBatchQuantities(body.credit_batch_quantities, 'RETIRED', now);
    const toOrg = this.store.transferees.get(body.to_organisation_id)
      || { id: body.to_organisation_id, name: 'Transferee' };
    const transfer = {
      id: transferId,
      transferred_at: now,
      from_organisation: this.store.organisation,
      to_organisation: toOrg,
      notes: body.notes,
      url: buildMockCertificateUrl('transfer', transferId),
    };
    this.store.transfers.set(transferId, transfer);
    this.store.transferBatchLinks.set(transferId, consumed.map((b) => b.id));
    this.persist();
    return transfer;
  }

  getTransfer(transferId) {
    return assertEntityExists(this.store.transfers.get(transferId), 'Transfer not found');
  }

  listTransferCreditBatches(transferId) {
    this.getTransfer(transferId);
    const ids = this.store.transferBatchLinks.get(transferId) || [];
    const nodes = ids.map((id) => this.store.creditBatches.get(id)).filter(Boolean);
    return paginate(nodes, {});
  }

  listTransfers(params = {}) {
    return paginate([...this.store.transfers.values()], params, (t) => t.transferred_at || t.id);
  }

  listTransferees(params = {}) {
    return paginate([...this.store.transferees.values()], params);
  }

  listBeneficiaries(params = {}) {
    return paginate([...this.store.beneficiaries.values()], params);
  }

  listOrders(orgId, params = {}) {
    const items = [...this.store.orders.values()].filter(
      (o) => o.buyer_organisation?.id === orgId || this.store.organisation.id === orgId,
    );
    return paginate(items, params);
  }

  listRemovals(params = {}) {
    let items = [...this.store.removals.values()];
    if (params.project_id) {
      items = items.filter((r) => r.project_id === params.project_id);
    }
    return paginate(items, params);
  }

  getStripeConfig() {
    return {
      enabled: true,
      publishable_key: 'pk_mock_isometric_test',
    };
  }

  createStripeCheckout(body) {
    validateStripeCheckoutPayload(body);
    const sessionId = nextId('cs', this.store);
    return {
      url: buildMockStripeCheckoutUrl(body, sessionId),
    };
  }

  applyBatchQuantities(quantities, consumedStatus, now) {
    const consumed = [];
    for (const item of quantities) {
      const batch = this.store.creditBatches.get(item.credit_batch_id);
      const result = splitBatchForPartial(batch, item.credit_quantity_kg, consumedStatus, now);
      this.store.creditBatches.set(batch.id, result.parent);
      if (result.leftChild) this.store.creditBatches.set(result.leftChild.id, result.leftChild);
      if (result.rightChild) this.store.creditBatches.set(result.rightChild.id, result.rightChild);
      consumed.push(result.consumedChild || result.parent);
    }
    return consumed;
  }

  persist() {
    schedulePersist(this.store, this.persistPath);
  }
}
