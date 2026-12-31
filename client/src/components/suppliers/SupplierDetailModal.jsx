import { Edit2, Power } from 'lucide-react';
import { Button, Modal, StatusBadge } from '../ui/index.js';
import { formatSupplierCategory } from '../../utils/suppliers.js';

function DetailRow({ label, value }) {
  return (
    <div className="grid grid-cols-3 gap-3 py-2.5">
      <dt className="text-xs font-medium text-ink-muted">{label}</dt>
      <dd className="col-span-2 text-sm text-ink-primary break-words">{value || '—'}</dd>
    </div>
  );
}

export function SupplierDetailModal({
  open,
  onClose,
  supplier,
  canManage = false,
  onEdit,
  onToggleStatus,
}) {
  if (!supplier) return null;
  const isActive = supplier.status === 'active';
  const locationParts = [supplier.city, supplier.state, supplier.postalCode, supplier.country]
    .filter(Boolean)
    .join(', ');

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={supplier.companyName}
      description={`Code: ${supplier.supplierCode} • ${formatSupplierCategory(supplier.supplierCategory)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          {canManage && (
            <>
              <Button
                variant={isActive ? 'dangerOutline' : 'secondary'}
                leftIcon={Power}
                onClick={() => onToggleStatus?.(supplier)}
              >
                {isActive ? 'Deactivate' : 'Activate'}
              </Button>
              <Button leftIcon={Edit2} onClick={() => onEdit?.(supplier)}>
                Edit Supplier
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            status={isActive ? 'ACTIVE' : 'INACTIVE'}
            label={isActive ? 'Active' : 'Inactive'}
          />
          <StatusBadge status="ISSUED" dot={false} label={formatSupplierCategory(supplier.supplierCategory)} />
        </div>

        <dl className="divide-y divide-surface-border border-t border-b border-surface-border">
          <DetailRow label="Supplier Code" value={supplier.supplierCode} />
          <DetailRow label="Contact Person" value={supplier.contactPerson} />
          <DetailRow label="Email" value={supplier.email} />
          <DetailRow label="Phone Number" value={supplier.phoneNumber} />
          <DetailRow label="Alternate Phone" value={supplier.alternatePhone} />
          <DetailRow label="Address" value={supplier.address} />
          <DetailRow label="Location" value={locationParts} />
          {'taxIdentificationNumber' in supplier && (
            <DetailRow label="Tax ID" value={supplier.taxIdentificationNumber} />
          )}
          {'paymentTerms' in supplier && (
            <DetailRow label="Payment Terms" value={supplier.paymentTerms} />
          )}
          <DetailRow
            label="Material Categories"
            value={
              supplier.materialCategories?.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {supplier.materialCategories.map((cat) => (
                    <span
                      key={cat}
                      className="rounded border border-surface-border bg-slate-50 px-2 py-0.5 text-xs text-ink-secondary"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              ) : (
                '—'
              )
            }
          />
          <DetailRow label="Notes" value={supplier.notes} />
          <DetailRow
            label="Created At"
            value={supplier.createdAt ? new Date(supplier.createdAt).toLocaleString() : '—'}
          />
          <DetailRow
            label="Last Updated"
            value={supplier.updatedAt ? new Date(supplier.updatedAt).toLocaleString() : '—'}
          />
        </dl>

        {!isActive && (
          <p className="rounded-control border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            This supplier is inactive and cannot be selected for new purchase orders. Historical purchase order records remain intact.
          </p>
        )}
      </div>
    </Modal>
  );
}
