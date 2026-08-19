import { faker } from '@faker-js/faker';
import { v5 as uuidv5 } from 'uuid';
import { kgToQuantity } from './creditBatchSplit.js';
import { resolveScenario } from './scenarios.js';

const ID_NAMESPACE = '00000000-0000-4000-8000-000000000001';

function seededId(prefix, seed, index) {
  const raw = uuidv5(`${seed}:${prefix}:${index}`, ID_NAMESPACE).replace(/-/g, '');
  return `${prefix}_${raw.slice(0, 26)}`;
}

function isoDate(daysAgo = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString();
}

/**
 * Build initial in-memory state for a scenario (entities only — mutations via repository).
 */
export function seedMockData(config) {
  const { seed = 42, scenario = 'C' } = config;
  faker.seed(seed);

  const { key: scenarioKey, config: counts } = resolveScenario(scenario);

  const organisation = {
    id: seededId('org', seed, 0),
    name: faker.company.name(),
    domain: faker.internet.domainName(),
  };

  const supplier = {
    id: seededId('sup', seed, 0),
    name: `${organisation.name} Supplier`,
    organisation,
  };

  const store = {
    seed,
    scenario: scenarioKey,
    organisation,
    supplier,
    projects: new Map(),
    issuances: new Map(),
    creditBatches: new Map(),
    retirements: new Map(),
    deliveries: new Map(),
    transfers: new Map(),
    orders: new Map(),
    transferees: new Map(),
    beneficiaries: new Map(),
    removals: new Map(),
    retirementBatchLinks: new Map(),
    transferBatchLinks: new Map(),
    deliveryBatchLinks: new Map(),
    _idCounter: 0,
  };

  seedReferenceEntities(store, seed);

  if (counts.projects === 0) {
    return store;
  }

  const batchesPerIssuance = Math.max(1, Math.ceil(counts.batches / Math.max(counts.issuances, 1)));
  let batchIndex = 0;
  let issuanceIndex = 0;

  for (let p = 0; p < counts.projects; p++) {
    const projectId = seededId('prj', seed, p);
    const project = {
      id: projectId,
      name: faker.company.catchPhrase(),
      supplier,
      supplier_id: supplier.id,
      status: 'ACTIVE',
      location: {
        country_code: faker.location.countryCode(),
        country_name: faker.location.country(),
        latitude: faker.location.latitude(),
        longitude: faker.location.longitude(),
      },
      pathway: faker.helpers.arrayElement(['biomass_carbon_removal', 'direct_air_capture', 'enhanced_weathering']),
    };
    store.projects.set(projectId, project);

    if (p < counts.removals) {
      const removalId = seededId('rml', seed, p);
      store.removals.set(removalId, {
        id: removalId,
        project_id: projectId,
        status: 'VERIFIED',
        co2e_removed_kg: faker.number.int({ min: 500, max: 50000 }),
        created_at: isoDate(faker.number.int({ min: 30, max: 365 })),
      });
    }

    const issuancesForProject = Math.max(1, Math.round(counts.issuances / counts.projects));
    for (let i = 0; i < issuancesForProject && issuanceIndex < counts.issuances; i++, issuanceIndex++) {
      const issuanceId = seededId('iss', seed, issuanceIndex);
      const creditKg = faker.number.int({ min: 1000, max: 50000 });
      const qty = kgToQuantity(creditKg);
      const issuance = {
        id: issuanceId,
        issued_at: isoDate(faker.number.int({ min: 10, max: 300 })),
        supplier,
        project_id: projectId,
        supplier_credit_batch_size_total: qty,
        buffer_pool_credit_batch_size_total: kgToQuantity(0),
        credit_batch_size_total: qty,
      };
      store.issuances.set(issuanceId, issuance);

      for (let b = 0; b < batchesPerIssuance && batchIndex < counts.batches; b++, batchIndex++) {
        const batchId = seededId('ctb', seed, batchIndex);
        const batchKg = Math.max(1000, Math.round(creditKg / batchesPerIssuance));
        const batch = {
          id: batchId,
          serial_number: `ISO-${seed}-${batchIndex}`,
          status: 'ACTIVE',
          size: kgToQuantity(batchKg),
          issued_at: issuance.issued_at,
          sequestered_on: issuance.issued_at.slice(0, 10),
          country_of_issue: project.location.country_code,
          supplier_id: supplier.id,
          project_id: projectId,
          owner: organisation,
          _issuance_id: issuanceId,
        };
        store.creditBatches.set(batchId, batch);
      }
    }
  }

  for (let o = 0; o < counts.orders; o++) {
    const orderId = seededId('ord', seed, o);
    const orderKg = faker.number.int({ min: 1000, max: 20000 });
    store.orders.set(orderId, {
      id: orderId,
      effective_contract_date: isoDate(faker.number.int({ min: 5, max: 90 })),
      buyer_organisation: organisation,
      supplier,
      status: faker.helpers.arrayElement(['PLACED', 'IN_PROGRESS', 'COMPLETED']),
      credits_ordered: kgToQuantity(orderKg),
      credits_delivered: kgToQuantity(0),
    });
  }

  return store;
}

function seedReferenceEntities(store, seed) {
  const transfereeCount = store.scenario === 'empty' ? 2 : 5;
  for (let i = 0; i < transfereeCount; i++) {
    const id = seededId('org', seed, 100 + i);
    store.transferees.set(id, {
      id,
      name: faker.company.name(),
      domain: faker.internet.domainName(),
    });
  }
  for (let i = 0; i < 5; i++) {
    const id = seededId('org', seed, 200 + i);
    store.beneficiaries.set(id, {
      id,
      name: faker.company.name(),
    });
  }
}

/** Apply seeded historical mutations after repository is constructed. */
export function applyScenarioMutations(repository, config) {
  const { seed = 42, scenario = 'C' } = config;
  const { config: counts } = resolveScenario(scenario);
  if (counts.retirements === 0 && counts.deliveries === 0 && counts.transfers === 0) return;

  faker.seed(seed + 999);

  const activeBatches = () => [...repository.store.creditBatches.values()].filter((b) => b.status === 'ACTIVE');
  const beneficiaries = [...repository.store.beneficiaries.values()];
  const orders = [...repository.store.orders.values()];
  const transferees = [...repository.store.transferees.values()];

  for (let r = 0; r < counts.retirements; r++) {
    const batches = activeBatches();
    if (!batches.length || !beneficiaries.length) break;
    const batch = batches[r % batches.length];
    const retireKg = Math.min(batch.size.credit_kgs, faker.number.int({ min: 500, max: batch.size.credit_kgs }));
    try {
      repository.createRetirement({
        beneficiary_organisation_id: beneficiaries[r % beneficiaries.length].id,
        retirement_purposes: ['corporate_targets'],
        notes: 'Seeded retirement',
        credit_batch_quantities: [{ credit_batch_id: batch.id, credit_quantity_kg: retireKg }],
      });
    } catch { /* skip if batch already consumed */ }
  }

  for (let d = 0; d < counts.deliveries; d++) {
    const batches = activeBatches();
    if (!batches.length || !orders.length) break;
    const deliverKg = Math.min(batches[d % batches.length].size.credit_kgs, 1000);
    try {
      repository.createDelivery({
        order_id: orders[d % orders.length].id,
        notes: 'Seeded delivery',
        credit_batch_quantities: [{ credit_batch_id: batches[d % batches.length].id, credit_quantity_kg: deliverKg }],
      });
    } catch { /* skip */ }
  }

  for (let t = 0; t < counts.transfers; t++) {
    const batches = activeBatches();
    if (!batches.length || !transferees.length) break;
    const transferKg = Math.min(batches[t % batches.length].size.credit_kgs, 500);
    try {
      repository.createTransfer({
        to_organisation_id: transferees[t % transferees.length].id,
        notes: 'Seeded transfer',
        credit_batch_quantities: [{ credit_batch_id: batches[t % batches.length].id, credit_quantity_kg: transferKg }],
      });
    } catch { /* skip */ }
  }
}
