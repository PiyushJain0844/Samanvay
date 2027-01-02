import mongoose from 'mongoose';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { recalculateRequirementReadiness } from './productionReadinessService.js';
import { syncShortagesFromReadiness } from './materialShortageService.js';

/**
 * Re-evaluates readiness and synchronizes material shortage records for all
 * approved/pending production requirements affected by stock changes in `materialIds`.
 *
 * Strictly uses live Inventory balances; POs, dispatches, gate arrivals,
 * and draft GRNs never trigger readiness resolution.
 */
export async function syncImpactedReadinessForMaterials(
  materialIds = [],
  actor = { id: null, fullName: 'System Sync', role: 'system' },
  { requireConnectedDb = false } = {}
) {
  const uniqueIds = [...new Set(materialIds.filter(Boolean).map(String))];
  if (uniqueIds.length === 0) return [];

  if (requireConnectedDb && mongoose.connection?.readyState !== 1) {
    return [];
  }

  const canQueryReq =
    mongoose.connection?.readyState === 1 ||
    typeof ProductionRequirement?.find?.getMockImplementation === 'function' ||
    Boolean(ProductionRequirement?.find?.mock);
  if (!canQueryReq) return [];

  const impacted = await ProductionRequirement.find({
    status: { $in: ['approved', 'material_pending', 'ready_for_production'] },
    'materialRequirements.material': { $in: uniqueIds },
  }).select('_id');

  const outcomes = [];
  for (const reqDoc of impacted || []) {
    try {
      const readiness = await recalculateRequirementReadiness(String(reqDoc._id), actor);
      const shortages = await syncShortagesFromReadiness(String(reqDoc._id), actor);
      outcomes.push({
        requirementId: String(reqDoc._id),
        readinessStatus: readiness.readinessStatus,
        shortagesSynced: shortages.length,
      });
    } catch (err) {
      if (process.env.NODE_ENV !== 'test') {
        console.error(
          `[WORKFLOW_SYNC_ERROR] req=${reqDoc._id}: ${err?.message || 'Readiness sync failed'}`
        );
      }
    }
  }
  return outcomes;
}
