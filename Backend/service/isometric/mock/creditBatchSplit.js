import { v5 as uuidv5 } from 'uuid';

const NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

/** Deterministic child batch ID from parent + suffix. */
export function childBatchId(parentId, suffix) {
  const raw = uuidv5(`${parentId}:${suffix}`, NAMESPACE).replace(/-/g, '');
  return `ctb_${raw.slice(0, 26)}`;
}

export function kgToQuantity(kg) {
  const creditKgs = Math.round(kg);
  return { credits: creditKgs / 1000, credit_kgs: creditKgs };
}

/**
 * Split a batch for partial consumption (retirement, transfer, delivery).
 * @returns {{ parent, leftChild?, rightChild?, consumedChild? }}
 */
export function splitBatchForPartial(batch, consumeKg, consumedStatus, now = new Date().toISOString()) {
  const totalKg = batch.size.credit_kgs;

  if (consumeKg > totalKg) {
    throw new Error(`Cannot consume ${consumeKg} kg from batch of ${totalKg} kg`);
  }

  if (consumeKg === totalKg) {
    const updated = {
      ...batch,
      status: consumedStatus,
      ...(consumedStatus === 'RETIRED' ? { retired_at: now } : {}),
      ...(consumedStatus === 'DELIVERED' ? { delivered_at: now } : {}),
    };
    return { parent: updated, leftChild: null, rightChild: null, consumedChild: updated };
  }

  const remainingKg = totalKg - consumeKg;
  const leftChild = {
    ...batch,
    id: childBatchId(batch.id, 'left'),
    status: 'ACTIVE',
    size: kgToQuantity(remainingKg),
    left_child_id: undefined,
    right_child_id: undefined,
    retired_at: undefined,
    delivered_at: undefined,
  };

  const rightChild = {
    ...batch,
    id: childBatchId(batch.id, 'right'),
    status: consumedStatus,
    size: kgToQuantity(consumeKg),
    left_child_id: undefined,
    right_child_id: undefined,
    ...(consumedStatus === 'RETIRED' ? { retired_at: now } : {}),
    ...(consumedStatus === 'DELIVERED' ? { delivered_at: now } : {}),
  };

  const parent = {
    ...batch,
    status: 'SPLIT',
    left_child_id: leftChild.id,
    right_child_id: rightChild.id,
  };

  return { parent, leftChild, rightChild, consumedChild: rightChild };
}
