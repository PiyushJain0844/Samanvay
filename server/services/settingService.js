import mongoose from 'mongoose';
import { Setting } from '../models/Setting.js';
import { UNIT_CODES } from '../config/units.js';
import { NOTIFICATION_TYPES } from '../models/Notification.js';
import { safeRecordAuditLog } from './auditService.js';

export const DEFAULT_SETTINGS = Object.freeze({
  key: 'global',
  organisation: Object.freeze({
    organisationName: 'Samanvay Manufacturing Industries',
    plantName: 'Main Manufacturing Plant',
    address: 'Industrial Estate, Phase II',
    contactEmail: 'operations@samanvay.local',
    contactPhone: '+91 20 0000 0000',
  }),
  operational: Object.freeze({
    defaultWarehouse: 'MAIN',
    supportedMaterialUnits: Object.freeze([...UNIT_CODES]),
    purchaseOrderNumbering: Object.freeze({
      prefix: 'PO',
      separator: '-',
      includeYear: true,
      sequenceDigits: 4,
    }),
    goodsReceiptNumbering: Object.freeze({
      prefix: 'GRN',
      separator: '-',
      includeYear: true,
      sequenceDigits: 4,
    }),
    requireDualControlForPoApproval: true,
    autoRecalculateReadinessOnStockChange: true,
  }),
  notifications: Object.freeze({
    inAppEnabled: true,
    enabledCategories: Object.freeze([...NOTIFICATION_TYPES]),
    pollingIntervalSeconds: 30,
    lowStockAlertThresholdPercent: 100,
  }),
  application: Object.freeze({
    dateFormat: 'DD/MM/YYYY',
    timeZone: 'Asia/Kolkata',
    defaultPaginationSize: 20,
  }),
});

function canQueryDb(Model, methodName) {
  return (
    mongoose.connection?.readyState === 1 ||
    typeof Model?.[methodName]?.getMockImplementation === 'function' ||
    Boolean(Model?.[methodName]?.mock)
  );
}

/**
 * Explicit allowlist serializer ensuring environment secrets, credentials,
 * or Mongoose internal properties are never exposed via APIs.
 */
export function serializeSettings(doc) {
  const src = doc && typeof doc.toObject === 'function' ? doc.toObject() : doc || {};
  const org = src.organisation || {};
  const ops = src.operational || {};
  const notif = src.notifications || {};
  const app = src.application || {};

  return {
    id: src.id ?? (src._id ? String(src._id) : 'global'),
    key: src.key || 'global',
    organisation: {
      organisationName: org.organisationName ?? DEFAULT_SETTINGS.organisation.organisationName,
      plantName: org.plantName ?? DEFAULT_SETTINGS.organisation.plantName,
      address: org.address ?? DEFAULT_SETTINGS.organisation.address,
      contactEmail: org.contactEmail ?? DEFAULT_SETTINGS.organisation.contactEmail,
      contactPhone: org.contactPhone ?? DEFAULT_SETTINGS.organisation.contactPhone,
    },
    operational: {
      defaultWarehouse: ops.defaultWarehouse ?? DEFAULT_SETTINGS.operational.defaultWarehouse,
      supportedMaterialUnits: Array.isArray(ops.supportedMaterialUnits)
        ? [...ops.supportedMaterialUnits]
        : [...DEFAULT_SETTINGS.operational.supportedMaterialUnits],
      purchaseOrderNumbering: {
        prefix:
          ops.purchaseOrderNumbering?.prefix ??
          DEFAULT_SETTINGS.operational.purchaseOrderNumbering.prefix,
        separator:
          ops.purchaseOrderNumbering?.separator ??
          DEFAULT_SETTINGS.operational.purchaseOrderNumbering.separator,
        includeYear:
          ops.purchaseOrderNumbering?.includeYear ??
          DEFAULT_SETTINGS.operational.purchaseOrderNumbering.includeYear,
        sequenceDigits:
          ops.purchaseOrderNumbering?.sequenceDigits ??
          DEFAULT_SETTINGS.operational.purchaseOrderNumbering.sequenceDigits,
      },
      goodsReceiptNumbering: {
        prefix:
          ops.goodsReceiptNumbering?.prefix ??
          DEFAULT_SETTINGS.operational.goodsReceiptNumbering.prefix,
        separator:
          ops.goodsReceiptNumbering?.separator ??
          DEFAULT_SETTINGS.operational.goodsReceiptNumbering.separator,
        includeYear:
          ops.goodsReceiptNumbering?.includeYear ??
          DEFAULT_SETTINGS.operational.goodsReceiptNumbering.includeYear,
        sequenceDigits:
          ops.goodsReceiptNumbering?.sequenceDigits ??
          DEFAULT_SETTINGS.operational.goodsReceiptNumbering.sequenceDigits,
      },
      requireDualControlForPoApproval:
        ops.requireDualControlForPoApproval ??
        DEFAULT_SETTINGS.operational.requireDualControlForPoApproval,
      autoRecalculateReadinessOnStockChange:
        ops.autoRecalculateReadinessOnStockChange ??
        DEFAULT_SETTINGS.operational.autoRecalculateReadinessOnStockChange,
    },
    notifications: {
      inAppEnabled: notif.inAppEnabled ?? DEFAULT_SETTINGS.notifications.inAppEnabled,
      enabledCategories: Array.isArray(notif.enabledCategories)
        ? [...notif.enabledCategories]
        : [...DEFAULT_SETTINGS.notifications.enabledCategories],
      pollingIntervalSeconds:
        notif.pollingIntervalSeconds ?? DEFAULT_SETTINGS.notifications.pollingIntervalSeconds,
      lowStockAlertThresholdPercent:
        notif.lowStockAlertThresholdPercent ??
        DEFAULT_SETTINGS.notifications.lowStockAlertThresholdPercent,
    },
    application: {
      dateFormat: app.dateFormat ?? DEFAULT_SETTINGS.application.dateFormat,
      timeZone: app.timeZone ?? DEFAULT_SETTINGS.application.timeZone,
      defaultPaginationSize:
        app.defaultPaginationSize ?? DEFAULT_SETTINGS.application.defaultPaginationSize,
    },
    updatedBy: src.updatedBy ? String(src.updatedBy._id ?? src.updatedBy) : null,
    updatedAt: src.updatedAt ?? null,
    createdAt: src.createdAt ?? null,
  };
}

export async function getSettings() {
  if (!canQueryDb(Setting, 'findOne')) {
    return serializeSettings(DEFAULT_SETTINGS);
  }

  const doc = await Setting.findOne({ key: 'global' });
  if (!doc) {
    return serializeSettings(DEFAULT_SETTINGS);
  }

  return serializeSettings(doc);
}

export async function updateSettings(payload, actor) {
  let doc = await Setting.findOne({ key: 'global' });
  const beforeSnapshot = serializeSettings(doc || DEFAULT_SETTINGS);

  if (!doc) {
    doc = new Setting({
      key: 'global',
      organisation: { ...DEFAULT_SETTINGS.organisation },
      operational: {
        ...DEFAULT_SETTINGS.operational,
        supportedMaterialUnits: [...DEFAULT_SETTINGS.operational.supportedMaterialUnits],
        purchaseOrderNumbering: { ...DEFAULT_SETTINGS.operational.purchaseOrderNumbering },
        goodsReceiptNumbering: { ...DEFAULT_SETTINGS.operational.goodsReceiptNumbering },
      },
      notifications: {
        ...DEFAULT_SETTINGS.notifications,
        enabledCategories: [...DEFAULT_SETTINGS.notifications.enabledCategories],
      },
      application: { ...DEFAULT_SETTINGS.application },
    });
  }

  const previousValues = {};
  const newValues = {};

  for (const section of ['organisation', 'operational', 'notifications', 'application']) {
    if (payload[section] && Object.keys(payload[section]).length > 0) {
      previousValues[section] = beforeSnapshot[section];
      doc[section] = {
        ...beforeSnapshot[section],
        ...payload[section],
      };
      newValues[section] = payload[section];
    }
  }

  doc.updatedBy = actor?.id ?? actor?._id ?? actor?.userId ?? null;
  await doc.save();

  const updated = serializeSettings(doc);

  await safeRecordAuditLog({
    eventType: 'system',
    module: 'settings',
    action: 'SETTINGS_UPDATED',
    actor,
    entityType: 'Setting',
    entityId: updated.id,
    entityReference: 'global',
    previousValues,
    newValues,
    description: `Global application settings updated (${Object.keys(newValues).join(', ')}).`,
  });

  return updated;
}
