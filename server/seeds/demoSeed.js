import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { env } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { USER_ROLES } from '../config/roles.js';
import { hashPassword } from '../utils/password.js';
import { User } from '../models/User.js';
import { Supplier } from '../models/Supplier.js';
import { Material } from '../models/Material.js';
import { WarehouseLocation } from '../models/WarehouseLocation.js';
import { PurchaseOrder } from '../models/PurchaseOrder.js';
import { PurchaseOrderEvent } from '../models/PurchaseOrderEvent.js';
import { SupplierDispatch } from '../models/SupplierDispatch.js';
import { GateArrival } from '../models/GateArrival.js';
import { GateVerification } from '../models/GateVerification.js';
import { GoodsReceipt } from '../models/GoodsReceipt.js';
import { QualityInspection } from '../models/QualityInspection.js';
import { MaterialDiscrepancy } from '../models/MaterialDiscrepancy.js';
import { Inventory } from '../models/Inventory.js';
import { StockReservation } from '../models/StockReservation.js';
import { ProductionRequirement } from '../models/ProductionRequirement.js';
import { MaterialShortage } from '../models/MaterialShortage.js';
import { Notification } from '../models/Notification.js';

import { createSupplier, updateSupplierStatus } from '../services/supplierService.js';
import { createMaterial, updateMaterialStatus } from '../services/materialService.js';
import {
  createPurchaseOrder,
  submitPurchaseOrder,
  approvePurchaseOrder,
} from '../services/purchaseOrderService.js';
import { createDispatch, markDispatchInTransit } from '../services/dispatchService.js';
import {
  createGateArrival,
  verifyGateArrival,
  forwardArrivalToWarehouse,
} from '../services/gateVerificationService.js';
import { createGoodsReceipt, postGoodsReceipt } from '../services/goodsReceiptService.js';
import { createQualityInspection } from '../services/qualityInspectionService.js';
import { createDiscrepancy } from '../services/discrepancyService.js';
import {
  createWarehouseLocation,
  createManualAdjustment,
  transferInventoryBetweenLocations,
} from '../services/inventoryService.js';
import { createReservation } from '../services/reservationService.js';
import {
  createRequirement,
  submitRequirement,
  approveRequirement,
} from '../services/productionRequirementService.js';
import { recalculateRequirementReadiness } from '../services/productionReadinessService.js';
import {
  syncShortagesFromReadiness,
  updateShortageStatus,
} from '../services/materialShortageService.js';

export const DEMO_USERS_SPEC = Object.freeze([
  {
    key: 'admin',
    fullName: 'Aditi Rao (Demo Admin)',
    email: 'admin.demo@samanvay.local',
    employeeId: 'DEMO-EMP-001',
    phoneNumber: '+91 9820000001',
    role: USER_ROLES.ADMIN,
    department: 'administration',
  },
  {
    key: 'purchase_manager',
    fullName: 'Meera Joshi (Demo Procurement)',
    email: 'pm.demo@samanvay.local',
    employeeId: 'DEMO-EMP-002',
    phoneNumber: '+91 9820000002',
    role: USER_ROLES.PURCHASE_MANAGER,
    department: 'procurement',
  },
  {
    key: 'gate_staff',
    fullName: 'Karan Patel (Demo Gate)',
    email: 'gate.demo@samanvay.local',
    employeeId: 'DEMO-EMP-003',
    phoneNumber: '+91 9820000003',
    role: USER_ROLES.GATE_STAFF,
    department: 'security',
  },
  {
    key: 'warehouse_staff',
    fullName: 'Arjun Nair (Demo Warehouse)',
    email: 'warehouse.demo@samanvay.local',
    employeeId: 'DEMO-EMP-004',
    phoneNumber: '+91 9820000004',
    role: USER_ROLES.WAREHOUSE_STAFF,
    department: 'warehouse',
  },
  {
    key: 'production_manager',
    fullName: 'Rohan Kulkarni (Demo Production)',
    email: 'production.demo@samanvay.local',
    employeeId: 'DEMO-EMP-005',
    phoneNumber: '+91 9820000005',
    role: USER_ROLES.PRODUCTION_MANAGER,
    department: 'production',
  },
  {
    key: 'plant_manager',
    fullName: 'Suresh Iyer (Demo Plant Head)',
    email: 'plant.demo@samanvay.local',
    employeeId: 'DEMO-EMP-006',
    phoneNumber: '+91 9820000006',
    role: USER_ROLES.PLANT_MANAGER,
    department: 'management',
  },
]);

function toActor(userDoc) {
  return {
    id: String(userDoc._id ?? userDoc.id),
    fullName: userDoc.fullName,
    email: userDoc.email,
    role: userDoc.role,
  };
}

function daysFromNow(offsetDays) {
  return new Date(Date.now() + offsetDays * 86400000).toISOString();
}

function resolveDemoPassword(explicitPassword) {
  const candidate = (explicitPassword || process.env.DEMO_USER_PASSWORD || '').trim();
  if (candidate) {
    if (candidate.length < 8) {
      throw new Error('DEMO_USER_PASSWORD must be at least 8 characters long.');
    }
    return { password: candidate, generated: false };
  }
  return {
    password: `Demo#${crypto.randomBytes(4).toString('hex')}9!`,
    generated: true,
  };
}

function assertNotProduction(nodeEnv = env.NODE_ENV) {
  if (nodeEnv === 'production') {
    throw new Error(
      'Demo seed script is disabled in NODE_ENV=production to protect live operational data.'
    );
  }
}

async function ensureDemoUsers(passwordHash) {
  const actors = {};
  let createdCount = 0;

  for (const spec of DEMO_USERS_SPEC) {
    let doc = await User.findOne({ email: spec.email });
    if (!doc) {
      doc = await User.create({
        fullName: spec.fullName,
        email: spec.email,
        passwordHash,
        employeeId: spec.employeeId,
        phoneNumber: spec.phoneNumber,
        role: spec.role,
        department: spec.department,
        isActive: true,
      });
      createdCount += 1;
    }
    actors[spec.key] = toActor(doc);
  }

  return { actors, createdCount };
}

async function ensureLocation(payload, actor) {
  const existing = await WarehouseLocation.findOne({ locationCode: payload.locationCode });
  if (existing) return existing;
  return createWarehouseLocation(payload, actor);
}

async function ensureSupplier(payload, actorId, targetStatus = 'active') {
  const existing = await Supplier.findOne({ supplierCode: payload.supplierCode });
  if (existing) return existing;
  const created = await createSupplier(payload, actorId);
  if (targetStatus === 'inactive') {
    await updateSupplierStatus(created.id, 'inactive', actorId);
  }
  return Supplier.findOne({ supplierCode: payload.supplierCode });
}

async function ensureMaterial(payload, actorId, targetStatus = 'active') {
  const existing = await Material.findOne({ materialCode: payload.materialCode });
  if (existing) return existing;
  const created = await createMaterial(payload, actorId);
  if (targetStatus === 'inactive') {
    await updateMaterialStatus(created.id, 'inactive', actorId);
  }
  return Material.findOne({ materialCode: payload.materialCode });
}

/**
 * Seeds realistic, relationship-consistent demonstration records using Samanvay's
 * actual domain services. Safe to rerun without creating duplicates or touching
 * existing non-demo user data.
 */
export async function seedDemoData(options = {}) {
  assertNotProduction(options.nodeEnv ?? env.NODE_ENV);
  const log = options.logger ?? console.log;

  const { password, generated } = resolveDemoPassword(options.password);
  const passwordHash = await hashPassword(password);
  const { actors, createdCount: usersCreated } = await ensureDemoUsers(passwordHash);

  const pmActor = actors.purchase_manager;
  const gateActor = actors.gate_staff;
  const whActor = actors.warehouse_staff;
  const prodActor = actors.production_manager;
  const plantActor = actors.plant_manager;

  // 1. Structured Warehouse Locations
  await ensureLocation(
    {
      locationCode: 'MAIN',
      warehouse: 'MAIN',
      zone: 'Z1',
      rack: 'R1',
      shelf: 'S1',
      bin: 'B1',
      description: 'Primary Raw Steel & Bulk Sheet Bay',
      maxCapacity: 5000,
    },
    whActor
  );
  await ensureLocation(
    {
      locationCode: 'WH-B',
      warehouse: 'WH-B',
      zone: 'Z2',
      rack: 'R3',
      shelf: 'S2',
      bin: 'B4',
      description: 'Secondary Machining Staging Store',
      maxCapacity: 2500,
    },
    whActor
  );
  await ensureLocation(
    {
      locationCode: 'COMP',
      warehouse: 'COMP',
      zone: 'Z1',
      rack: 'R4',
      shelf: 'S1',
      bin: 'B2',
      description: 'Precision Bearings & Component Crib',
      maxCapacity: 2000,
    },
    whActor
  );

  // 2. Suppliers (active + 1 inactive)
  const supSteel = await ensureSupplier(
    {
      supplierCode: 'SUP-DEMO-01',
      companyName: 'Bharat Precision Steels Pvt Ltd',
      contactPerson: 'Vikramaditya Deshpande',
      email: 'dispatch@bharatsteels.demo.local',
      phoneNumber: '+91 9820112233',
      city: 'Pune',
      state: 'Maharashtra',
      country: 'India',
      paymentTerms: 'Net 30',
      supplierCategory: 'raw_material',
      materialCategories: ['raw_material'],
      notes: 'Primary alloy rod and CRCA steel sheet vendor.',
    },
    pmActor.id
  );
  const supBearings = await ensureSupplier(
    {
      supplierCode: 'SUP-DEMO-02',
      companyName: 'Kalyani Industrial Bearings Ltd',
      contactPerson: 'Neha Kulkarni',
      email: 'orders@kalyanibearings.demo.local',
      phoneNumber: '+91 9845112244',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      paymentTerms: 'Net 45',
      supplierCategory: 'components',
      materialCategories: ['component'],
    },
    pmActor.id
  );
  const supPackaging = await ensureSupplier(
    {
      supplierCode: 'SUP-DEMO-03',
      companyName: 'Sahyadri Polymers & Packaging',
      contactPerson: 'Prakash Nair',
      email: 'logistics@sahyadripack.demo.local',
      phoneNumber: '+91 9823009988',
      city: 'Nashik',
      state: 'Maharashtra',
      country: 'India',
      paymentTerms: 'Net 15',
      supplierCategory: 'packaging',
      materialCategories: ['packaging'],
    },
    pmActor.id
  );
  await ensureSupplier(
    {
      supplierCode: 'SUP-DEMO-04',
      companyName: 'Deccan Legacy Fasteners (Inactive)',
      contactPerson: 'Ramesh Verma',
      email: 'legacy@deccanfasteners.demo.local',
      phoneNumber: '+91 9811007766',
      city: 'Chennai',
      state: 'Tamil Nadu',
      country: 'India',
      supplierCategory: 'components',
    },
    pmActor.id,
    'inactive'
  );

  // 3. Materials across categories, UoMs, thresholds & inactive safeguard
  const matSteel = await ensureMaterial(
    {
      materialCode: 'MAT-DEMO-STL01',
      materialName: 'EN24 Alloy Steel Bar 50mm',
      description: 'High-tensile alloy steel round bar for drive shafts.',
      category: 'raw_material',
      unitOfMeasurement: 'KG',
      specifications: [
        { key: 'Grade', value: 'EN24 / BS 970' },
        { key: 'Diameter', value: '50mm' },
        { key: 'Inspection', value: 'Ultrasonic Tested' },
      ],
      minimumStockLevel: 100,
      reorderLevel: 250,
      standardUnitPrice: 240,
      preferredSupplier: String(supSteel._id),
    },
    pmActor.id
  );
  const matSheet = await ensureMaterial(
    {
      materialCode: 'MAT-DEMO-SHT02',
      materialName: 'CRCA Sheet Grade-A 2.0mm',
      description: 'Cold rolled close annealed sheet for enclosure panels.',
      category: 'raw_material',
      unitOfMeasurement: 'KG',
      minimumStockLevel: 150,
      reorderLevel: 200,
      standardUnitPrice: 115,
      preferredSupplier: String(supSteel._id),
    },
    pmActor.id
  );
  const matBearing = await ensureMaterial(
    {
      materialCode: 'MAT-DEMO-BRG03',
      materialName: 'Deep Groove Bearing 6205-2RS',
      description: 'Double-sealed high-speed spindle bearing.',
      category: 'component',
      unitOfMeasurement: 'PCS',
      minimumStockLevel: 80,
      reorderLevel: 150,
      standardUnitPrice: 185,
      preferredSupplier: String(supBearings._id),
    },
    pmActor.id
  );
  const matBox = await ensureMaterial(
    {
      materialCode: 'MAT-DEMO-BOX04',
      materialName: 'Heavy-Duty Corrugated Box 400mm',
      description: '5-ply export shipping carton.',
      category: 'packaging',
      unitOfMeasurement: 'BOX',
      minimumStockLevel: 50,
      reorderLevel: 120,
      standardUnitPrice: 65,
      preferredSupplier: String(supPackaging._id),
    },
    pmActor.id
  );
  await ensureMaterial(
    {
      materialCode: 'MAT-DEMO-LUB05',
      materialName: 'Legacy Mineral Coolant VG-68 (Inactive)',
      category: 'consumable',
      unitOfMeasurement: 'LTR',
      minimumStockLevel: 40,
      reorderLevel: 100,
      standardUnitPrice: 310,
    },
    pmActor.id,
    'inactive'
  );

  // 4. Scenario A: Full flow PO-DEMO-2026-001 -> Posted GRN (with rejected, damaged & excess) -> Inventory
  let po1 = await PurchaseOrder.findOne({ poNumber: 'PO-DEMO-2026-001' });
  if (!po1) {
    const createdPo = await createPurchaseOrder(
      {
        poNumber: 'PO-DEMO-2026-001',
        supplier: String(supSteel._id),
        orderDate: daysFromNow(-10),
        expectedDeliveryDate: daysFromNow(-2),
        deliveryAddress: 'Plant 1 Receiving Bay, Chakan MIDC, Pune',
        items: [
          { material: String(matSteel._id), orderedQuantity: 500, unitPrice: 240, taxPercentage: 18 },
          { material: String(matSheet._id), orderedQuantity: 200, unitPrice: 115, taxPercentage: 18 },
        ],
        notes: 'Batch procurement for Gearbox & Panel assemblies.',
      },
      pmActor
    );
    await submitPurchaseOrder(createdPo.id, pmActor, { comment: 'Ready for plant approval.' });
    await approvePurchaseOrder(createdPo.id, plantActor, { comment: 'Approved against April schedule.' });

    const dsp1 = await createDispatch(
      {
        dispatchNumber: 'DSP-DEMO-001',
        purchaseOrder: createdPo.id,
        supplier: String(supSteel._id),
        dispatchDate: daysFromNow(-7),
        expectedArrivalDate: daysFromNow(-4),
        transporterName: 'Sahyadri Freight Carriers',
        vehicleNumber: 'MH12TR4490',
        driverName: 'Suresh Pawar',
        driverPhone: '+91 9822334455',
        invoiceNumber: 'INV-BPS-2026-881',
        invoiceDate: daysFromNow(-7),
        totalPackages: 14,
        items: [
          { material: String(matSteel._id), dispatchedQuantity: 500, packageCount: 10 },
          { material: String(matSheet._id), dispatchedQuantity: 200, packageCount: 4 },
        ],
      },
      pmActor
    );
    await markDispatchInTransit(dsp1.id, pmActor, { comment: 'Vehicle left Chakan depot.' });

    const ga1 = await createGateArrival(
      {
        gateEntryNumber: 'GATE-DEMO-001',
        dispatch: dsp1.id,
        arrivalDateTime: daysFromNow(-4),
        dockAssigned: 'DOCK-A1',
        securityRemarks: 'Seal intact on arrival.',
        vehicleCondition: 'good',
        documentReferences: { invoiceNumber: 'INV-BPS-2026-881', challanNumber: 'DC-BPS-441' },
      },
      gateActor
    );
    await verifyGateArrival(
      ga1.id,
      {
        vehicleNumberVerified: true,
        supplierVerified: true,
        dispatchRefVerified: true,
        purchaseOrderRefVerified: true,
        driverDetailsVerified: true,
        arrivalDateTimeVerified: true,
        documentsVerified: {
          invoiceAvailable: true,
          challanAvailable: true,
          eWayBillApplicable: true,
          eWayBillAvailable: true,
        },
        packageCount: 14,
        conditionRemarks: 'All 14 bundles verified against challan.',
        verificationStatus: 'verified',
      },
      gateActor
    );
    await forwardArrivalToWarehouse(ga1.id, { dockAssigned: 'DOCK-A1' }, gateActor);

    const grn1 = await createGoodsReceipt(
      {
        grnNumber: 'GRN-DEMO-001',
        gateArrival: ga1.id,
        receivedDate: daysFromNow(-3),
        items: [
          {
            material: String(matSteel._id),
            currentReceivedQuantity: 500,
            acceptedQuantity: 480,
            rejectedQuantity: 15,
            damagedQuantity: 5,
            shortQuantity: 0,
            excessQuantity: 0,
            remarks: '15 KG failed hardness; 5 KG bent bar ends quarantined.',
          },
          {
            material: String(matSheet._id),
            currentReceivedQuantity: 210,
            acceptedQuantity: 210,
            rejectedQuantity: 0,
            damagedQuantity: 0,
            shortQuantity: 0,
            excessQuantity: 10,
            remarks: '10 KG excess sheet length delivered within tolerance.',
          },
        ],
        remarks: 'Verified count and segregated defective bar stock.',
      },
      whActor
    );

    await createQualityInspection(
      {
        inspectionNumber: 'QI-DEMO-001',
        goodsReceipt: grn1.id,
        material: String(matSteel._id),
        inspectedQuantity: 500,
        acceptedQuantity: 480,
        rejectedQuantity: 15,
        damagedQuantity: 5,
        inspectionType: 'incoming',
        inspectionCriteria: ['Spectrometer grade check', 'Rockwell hardness', 'Dimensional OD'],
        inspectionResult: 'partially_passed',
        defectDetails: [
          { defectType: 'Hardness failure', description: '15 KG failed HRC tolerance band.', severity: 'high', quantity: 15 },
          { defectType: 'Bent edge', description: '5 KG suffered transit bend damage.', severity: 'medium', quantity: 5 },
        ],
        remarks: 'Accepted 480 KG; quarantined 20 KG.',
      },
      whActor
    );
    await createQualityInspection(
      {
        inspectionNumber: 'QI-DEMO-002',
        goodsReceipt: grn1.id,
        material: String(matSheet._id),
        inspectedQuantity: 210,
        acceptedQuantity: 210,
        rejectedQuantity: 0,
        damagedQuantity: 0,
        inspectionType: 'incoming',
        inspectionCriteria: ['Gauge thickness 2.0mm', 'Surface flatness'],
        inspectionResult: 'passed',
        remarks: 'Zero defects across entire 210 KG lot.',
      },
      whActor
    );

    await createDiscrepancy(
      {
        discrepancyNumber: 'DISC-DEMO-001',
        goodsReceipt: grn1.id,
        material: String(matSteel._id),
        discrepancyType: 'quality_failure',
        expectedQuantity: 500,
        actualQuantity: 480,
        affectedQuantity: 20,
        severity: 'high',
        description: '15 KG failed hardness check and 5 KG damaged in transit on GRN-DEMO-001.',
      },
      whActor
    );

    await postGoodsReceipt(grn1.id, { warehouseLocation: 'MAIN' }, whActor);

    // Inventory adjustments & atomic cross-location transfer for multi-warehouse demo visibility
    await createManualAdjustment(
      {
        material: String(matSteel._id),
        warehouseLocation: 'MAIN',
        transactionType: 'adjustment_in',
        quantity: 20,
        referenceNumber: 'ADJ-DEMO-001',
        remarks: 'Opening cycle-count reconciliation credit.',
        idempotencyKey: 'DEMO-SEED-ADJ-STL01',
      },
      whActor
    );
    await transferInventoryBetweenLocations(
      {
        material: String(matSteel._id),
        fromLocation: 'MAIN',
        toLocation: 'WH-B',
        quantity: 50,
        remarks: 'Stage EN24 bar stock at Line-A machining bay.',
        idempotencyKey: 'DEMO-SEED-TRF-STL01',
      },
      whActor
    );

    po1 = await PurchaseOrder.findOne({ poNumber: 'PO-DEMO-2026-001' });
  }

  // 5. Scenario B: Partial Receipt PO-DEMO-2026-002 (Bearings with Short Quantity -> Low Stock)
  let po2 = await PurchaseOrder.findOne({ poNumber: 'PO-DEMO-2026-002' });
  if (!po2) {
    const createdPo2 = await createPurchaseOrder(
      {
        poNumber: 'PO-DEMO-2026-002',
        supplier: String(supBearings._id),
        orderDate: daysFromNow(-6),
        expectedDeliveryDate: daysFromNow(3),
        deliveryAddress: 'Component Crib, Plant 1',
        items: [
          { material: String(matBearing._id), orderedQuantity: 300, unitPrice: 185, taxPercentage: 18 },
        ],
      },
      pmActor
    );
    await submitPurchaseOrder(createdPo2.id, pmActor, {});
    await approvePurchaseOrder(createdPo2.id, plantActor, { comment: 'Urgent bearing replenishment.' });

    const dsp2 = await createDispatch(
      {
        dispatchNumber: 'DSP-DEMO-002',
        purchaseOrder: createdPo2.id,
        supplier: String(supBearings._id),
        dispatchDate: daysFromNow(-4),
        expectedArrivalDate: daysFromNow(-2),
        vehicleNumber: 'KA01AB7810',
        driverName: 'Manoj Gowda',
        invoiceNumber: 'INV-KIB-2026-312',
        invoiceDate: daysFromNow(-4),
        totalPackages: 6,
        items: [{ material: String(matBearing._id), dispatchedQuantity: 150, packageCount: 6 }],
      },
      pmActor
    );
    await markDispatchInTransit(dsp2.id, pmActor, {});

    const ga2 = await createGateArrival(
      {
        gateEntryNumber: 'GATE-DEMO-002',
        dispatch: dsp2.id,
        arrivalDateTime: daysFromNow(-2),
        dockAssigned: 'DOCK-B2',
        isPartialDelivery: true,
        documentReferences: { invoiceNumber: 'INV-KIB-2026-312' },
      },
      gateActor
    );
    await verifyGateArrival(
      ga2.id,
      {
        vehicleNumberVerified: true,
        supplierVerified: true,
        dispatchRefVerified: true,
        purchaseOrderRefVerified: true,
        driverDetailsVerified: true,
        arrivalDateTimeVerified: true,
        documentsVerified: {
          invoiceAvailable: true,
          challanAvailable: true,
          eWayBillApplicable: false,
          eWayBillAvailable: false,
        },
        packageCount: 6,
        conditionRemarks: 'Cartons intact; partial lot.',
        verificationStatus: 'verified',
      },
      gateActor
    );
    await forwardArrivalToWarehouse(ga2.id, { dockAssigned: 'DOCK-B2' }, gateActor);

    const grn2 = await createGoodsReceipt(
      {
        grnNumber: 'GRN-DEMO-002',
        gateArrival: ga2.id,
        receivedDate: daysFromNow(-1),
        items: [
          {
            material: String(matBearing._id),
            currentReceivedQuantity: 130,
            acceptedQuantity: 130,
            rejectedQuantity: 0,
            damagedQuantity: 0,
            shortQuantity: 20,
            excessQuantity: 0,
            remarks: '20 PCS short against vendor packing slip (150 dispatched).',
          },
        ],
      },
      whActor
    );
    await createQualityInspection(
      {
        inspectionNumber: 'QI-DEMO-003',
        goodsReceipt: grn2.id,
        material: String(matBearing._id),
        inspectedQuantity: 130,
        acceptedQuantity: 130,
        rejectedQuantity: 0,
        damagedQuantity: 0,
        inspectionType: 'incoming',
        inspectionResult: 'passed',
        remarks: 'All 130 received bearings passed runout check.',
      },
      whActor
    );
    await createDiscrepancy(
      {
        discrepancyNumber: 'DISC-DEMO-002',
        goodsReceipt: grn2.id,
        material: String(matBearing._id),
        discrepancyType: 'quantity_shortage',
        expectedQuantity: 150,
        actualQuantity: 130,
        affectedQuantity: 20,
        severity: 'medium',
        description: 'Vendor carton shortage of 20 bearings reported on GRN-DEMO-002.',
      },
      whActor
    );
    await postGoodsReceipt(grn2.id, { warehouseLocation: 'COMP' }, whActor);
    po2 = await PurchaseOrder.findOne({ poNumber: 'PO-DEMO-2026-002' });
  }

  // 6. Scenario C: Unposted Draft GRN (PO-DEMO-2026-003) + Pending Gate Verification (PO-DEMO-2026-004) + Approval Queue (PO-DEMO-2026-005)
  let po3 = await PurchaseOrder.findOne({ poNumber: 'PO-DEMO-2026-003' });
  if (!po3) {
    const createdPo3 = await createPurchaseOrder(
      {
        poNumber: 'PO-DEMO-2026-003',
        supplier: String(supPackaging._id),
        orderDate: daysFromNow(-4),
        expectedDeliveryDate: daysFromNow(2),
        items: [{ material: String(matBox._id), orderedQuantity: 200, unitPrice: 65, taxPercentage: 18 }],
      },
      pmActor
    );
    await submitPurchaseOrder(createdPo3.id, pmActor, {});
    await approvePurchaseOrder(createdPo3.id, plantActor, {});
    const dsp3 = await createDispatch(
      {
        dispatchNumber: 'DSP-DEMO-003',
        purchaseOrder: createdPo3.id,
        supplier: String(supPackaging._id),
        dispatchDate: daysFromNow(-2),
        expectedArrivalDate: daysFromNow(1),
        vehicleNumber: 'MH15PK9012',
        driverName: 'Ganesh Jadhav',
        invoiceNumber: 'INV-SPP-2026-109',
        invoiceDate: daysFromNow(-2),
        totalPackages: 8,
        items: [{ material: String(matBox._id), dispatchedQuantity: 200, packageCount: 8 }],
      },
      pmActor
    );
    await markDispatchInTransit(dsp3.id, pmActor, {});
    const ga3 = await createGateArrival(
      {
        gateEntryNumber: 'GATE-DEMO-003',
        dispatch: dsp3.id,
        arrivalDateTime: daysFromNow(-1),
        dockAssigned: 'DOCK-C1',
        documentReferences: { invoiceNumber: 'INV-SPP-2026-109' },
      },
      gateActor
    );
    await verifyGateArrival(
      ga3.id,
      {
        vehicleNumberVerified: true,
        supplierVerified: true,
        documentsVerified: { invoiceAvailable: true, challanAvailable: true, eWayBillApplicable: false, eWayBillAvailable: false },
        packageCount: 8,
        verificationStatus: 'verified',
      },
      gateActor
    );
    await forwardArrivalToWarehouse(ga3.id, { dockAssigned: 'DOCK-C1' }, gateActor);
    // Intentionally left in DRAFT status to demonstrate unposted GRN does NOT add inventory
    await createGoodsReceipt(
      {
        grnNumber: 'GRN-DEMO-003',
        gateArrival: ga3.id,
        receivedDate: new Date().toISOString(),
        items: [{ material: String(matBox._id), currentReceivedQuantity: 200, acceptedQuantity: 200, rejectedQuantity: 0, damagedQuantity: 0 }],
        remarks: 'Awaiting warehouse posting sign-off.',
      },
      whActor
    );
    po3 = await PurchaseOrder.findOne({ poNumber: 'PO-DEMO-2026-003' });
  }

  if (!(await PurchaseOrder.findOne({ poNumber: 'PO-DEMO-2026-004' }))) {
    const createdPo4 = await createPurchaseOrder(
      {
        poNumber: 'PO-DEMO-2026-004',
        supplier: String(supBearings._id),
        orderDate: daysFromNow(-2),
        expectedDeliveryDate: daysFromNow(4),
        items: [{ material: String(matBearing._id), orderedQuantity: 200, unitPrice: 185, taxPercentage: 18 }],
      },
      pmActor
    );
    await submitPurchaseOrder(createdPo4.id, pmActor, {});
    await approvePurchaseOrder(createdPo4.id, plantActor, {});
    const dsp4 = await createDispatch(
      {
        dispatchNumber: 'DSP-DEMO-004',
        purchaseOrder: createdPo4.id,
        supplier: String(supBearings._id),
        dispatchDate: daysFromNow(-1),
        expectedArrivalDate: daysFromNow(2),
        vehicleNumber: 'KA05MK5521',
        driverName: 'Ravi Kumar',
        invoiceNumber: 'INV-KIB-2026-410',
        invoiceDate: daysFromNow(-1),
        totalPackages: 4,
        items: [{ material: String(matBearing._id), dispatchedQuantity: 100, packageCount: 4 }],
      },
      pmActor
    );
    await markDispatchInTransit(dsp4.id, pmActor, {});
    // Pending Gate Verification record
    await createGateArrival(
      {
        gateEntryNumber: 'GATE-DEMO-004',
        dispatch: dsp4.id,
        arrivalDateTime: new Date().toISOString(),
        dockAssigned: 'GATE-LANE-2',
        securityRemarks: 'Awaiting security document inspection.',
      },
      gateActor
    );
  }

  if (!(await PurchaseOrder.findOne({ poNumber: 'PO-DEMO-2026-005' }))) {
    const createdPo5 = await createPurchaseOrder(
      {
        poNumber: 'PO-DEMO-2026-005',
        supplier: String(supSteel._id),
        orderDate: new Date().toISOString(),
        expectedDeliveryDate: daysFromNow(10),
        items: [{ material: String(matSteel._id), orderedQuantity: 150, unitPrice: 240, taxPercentage: 18 }],
        notes: 'Awaiting plant manager approval for May buffer stock.',
      },
      pmActor
    );
    await submitPurchaseOrder(createdPo5.id, pmActor, { comment: 'Submitted for demo approval workflow.' });
  }

  // 7. Scenario D & E: Production Requirements, Reservation, Readiness & Material Shortages
  let pr1 = await ProductionRequirement.findOne({ requirementNumber: 'PR-DEMO-2026-001' });
  if (!pr1) {
    const createdPr1 = await createRequirement(
      {
        requirementNumber: 'PR-DEMO-2026-001',
        productionOrderNumber: 'PRO-DEMO-GEAR-01',
        productName: 'Industrial Gearbox Housing',
        productionLine: 'Line A — CNC Bay',
        plannedStartDate: daysFromNow(2),
        plannedEndDate: daysFromNow(7),
        plannedProductionQuantity: 40,
        priority: 'high',
        materialRequirements: [
          { material: String(matSteel._id), requiredQuantity: 300 },
          { material: String(matSheet._id), requiredQuantity: 100 },
        ],
        notes: 'Fully backed by verified accepted inventory.',
      },
      prodActor
    );
    await submitRequirement(createdPr1.id, {}, prodActor);
    await approveRequirement(createdPr1.id, {}, plantActor);
    await createReservation(
      {
        reservationNumber: 'RES-DEMO-001',
        material: String(matSteel._id),
        productionRequirement: createdPr1.id,
        reservedQuantity: 120,
        warehouseLocation: 'MAIN',
        remarks: 'Allocated EN24 shaft stock for first batch.',
        idempotencyKey: 'DEMO-SEED-RES-001',
      },
      prodActor
    );
    await recalculateRequirementReadiness(createdPr1.id, prodActor);
    pr1 = await ProductionRequirement.findOne({ requirementNumber: 'PR-DEMO-2026-001' });
  }

  let pr2 = await ProductionRequirement.findOne({ requirementNumber: 'PR-DEMO-2026-002' });
  if (!pr2) {
    const createdPr2 = await createRequirement(
      {
        requirementNumber: 'PR-DEMO-2026-002',
        productionOrderNumber: 'PRO-DEMO-SPDL-02',
        productName: 'High-Torque Spindle Drive',
        productionLine: 'Line B — Precision Assembly',
        plannedStartDate: daysFromNow(1),
        plannedEndDate: daysFromNow(6),
        plannedProductionQuantity: 60,
        priority: 'urgent',
        materialRequirements: [
          { material: String(matBearing._id), requiredQuantity: 250 },
          { material: String(matBox._id), requiredQuantity: 80 },
        ],
        notes: 'Partial shortage expected until remaining bearings & boxes are posted.',
      },
      prodActor
    );
    await submitRequirement(createdPr2.id, {}, prodActor);
    await approveRequirement(createdPr2.id, {}, plantActor);
    await recalculateRequirementReadiness(createdPr2.id, prodActor);
    const shortages = await syncShortagesFromReadiness(createdPr2.id, prodActor);

    for (const shg of shortages) {
      const targetPo = shg.material === String(matBearing._id) ? po2._id : po3._id;
      await updateShortageStatus(
        shg.id,
        {
          shortageStatus: 'procurement_initiated',
          linkedPurchaseOrder: String(targetPo),
          resolutionAction: 'follow_up_existing_po',
          remarks: 'Linked active PO pipeline — waiting for warehouse posting to resolve shortage.',
        },
        prodActor
      );
    }
    pr2 = await ProductionRequirement.findOne({ requirementNumber: 'PR-DEMO-2026-002' });
  }

  const summary = {
    usersCreated,
    demoEmails: DEMO_USERS_SPEC.map((u) => ({ role: u.role, email: u.email })),
    generatedRandomPassword: generated ? password : null,
    counts: {
      suppliers: await Supplier.countDocuments({ supplierCode: /^SUP-DEMO-/ }),
      materials: await Material.countDocuments({ materialCode: /^MAT-DEMO-/ }),
      purchaseOrders: await PurchaseOrder.countDocuments({ poNumber: /^PO-DEMO-/ }),
      dispatches: await SupplierDispatch.countDocuments({ dispatchNumber: /^DSP-DEMO-/ }),
      gateArrivals: await GateArrival.countDocuments({ gateEntryNumber: /^GATE-DEMO-/ }),
      goodsReceipts: await GoodsReceipt.countDocuments({ grnNumber: /^GRN-DEMO-/ }),
      inspections: await QualityInspection.countDocuments({ inspectionNumber: /^QI-DEMO-/ }),
      discrepancies: await MaterialDiscrepancy.countDocuments({ discrepancyNumber: /^DISC-DEMO-/ }),
      inventoryBalances: await Inventory.countDocuments({ materialCodeSnapshot: /^MAT-DEMO-/ }),
      reservations: await StockReservation.countDocuments({ reservationNumber: /^RES-DEMO-/ }),
      productionRequirements: await ProductionRequirement.countDocuments({ requirementNumber: /^PR-DEMO-/ }),
      shortages: await MaterialShortage.countDocuments({ requirementNumberSnapshot: /^PR-DEMO-/ }),
    },
  };

  log('Samanvay demo seed completed:', JSON.stringify(summary.counts));
  if (generated) {
    log(`Demo account password generated for this local run: ${password}`);
  } else {
    log('Demo accounts initialized using configured DEMO_USER_PASSWORD.');
  }

  return summary;
}

/**
 * Removes ONLY deterministic demonstration records (`@demo.samanvay.local`, `*-DEMO-*`).
 * Preserves all non-demo user data and immutable AuditLog / StockTransaction history.
 */
export async function cleanupDemoData(options = {}) {
  assertNotProduction(options.nodeEnv ?? env.NODE_ENV);
  const log = options.logger ?? console.log;

  const demoUserDocs = await User.find({ email: /\.demo@samanvay\.local$/i }).select('_id');
  const demoUserIds = demoUserDocs.map((u) => u._id);

  const deleted = {
    shortages: (await MaterialShortage.deleteMany({ requirementNumberSnapshot: /^PR-DEMO-/ })).deletedCount,
    reservations: (await StockReservation.deleteMany({ reservationNumber: /^RES-DEMO-/ })).deletedCount,
    productionRequirements: (await ProductionRequirement.deleteMany({ requirementNumber: /^PR-DEMO-/ })).deletedCount,
    inventoryBalances: (await Inventory.deleteMany({ materialCodeSnapshot: /^MAT-DEMO-/ })).deletedCount,
    discrepancies: (await MaterialDiscrepancy.deleteMany({ discrepancyNumber: /^DISC-DEMO-/ })).deletedCount,
    inspections: (await QualityInspection.deleteMany({ inspectionNumber: /^QI-DEMO-/ })).deletedCount,
    goodsReceipts: (await GoodsReceipt.deleteMany({ grnNumber: /^GRN-DEMO-/ })).deletedCount,
    gateVerifications: (
      await GateVerification.deleteMany({
        gateArrival: {
          $in: (await GateArrival.find({ gateEntryNumber: /^GATE-DEMO-/ }).select('_id')).map((g) => g._id),
        },
      })
    ).deletedCount,
    gateArrivals: (await GateArrival.deleteMany({ gateEntryNumber: /^GATE-DEMO-/ })).deletedCount,
    dispatches: (await SupplierDispatch.deleteMany({ dispatchNumber: /^DSP-DEMO-/ })).deletedCount,
    poEvents: (await PurchaseOrderEvent.deleteMany({ poNumber: /^PO-DEMO-/ })).deletedCount,
    purchaseOrders: (await PurchaseOrder.deleteMany({ poNumber: /^PO-DEMO-/ })).deletedCount,
    materials: (await Material.deleteMany({ materialCode: /^MAT-DEMO-/ })).deletedCount,
    suppliers: (await Supplier.deleteMany({ supplierCode: /^SUP-DEMO-/ })).deletedCount,
    warehouseLocations: (
      await WarehouseLocation.deleteMany({
        createdBy: { $in: demoUserIds },
        locationCode: { $in: ['MAIN', 'WH-B', 'COMP'] },
      })
    ).deletedCount,
    notifications: (await Notification.deleteMany({ recipient: { $in: demoUserIds } })).deletedCount,
    users: (await User.deleteMany({ _id: { $in: demoUserIds } })).deletedCount,
  };

  log('Samanvay demo cleanup completed:', JSON.stringify(deleted));
  return deleted;
}

async function runCli() {
  const isCleanup = process.argv.includes('--cleanup');
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI must be set before running demo seed.');
  }

  await connectDB(env.MONGODB_URI);
  try {
    if (isCleanup) {
      await cleanupDemoData();
    } else {
      await seedDemoData();
    }
  } finally {
    await disconnectDB();
  }
}

const isEntrypoint =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
  runCli().catch((err) => {
    console.error('Demo seed failed:', err?.message || err);
    process.exit(1);
  });
}
