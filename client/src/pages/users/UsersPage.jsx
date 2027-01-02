import { useCallback, useEffect, useState } from 'react';
import {
  UserPlus,
  Users,
  Eye,
  Pencil,
  UserCheck,
  UserX,
  RefreshCw,
} from 'lucide-react';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormLabel,
  Input,
  LoadingState,
  Modal,
  Pagination,
  PasswordInput,
  SearchFilterBar,
  Select,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../components/ui/index.js';
import { PageContainer } from '../../layouts/PageContainer.jsx';
import { userService } from '../../services/userService.js';
import { extractApiError } from '../../services/apiClient.js';
import { useAuth } from '../../hooks/useAuth.js';
import {
  USER_ROLE_OPTIONS,
  DEPARTMENT_OPTIONS,
  formatDepartmentLabel,
} from '../../utils/roles.js';

const STATUS_OPTIONS = [
  { value: 'true', label: 'Active Only' },
  { value: 'false', label: 'Inactive Only' },
];

const INITIAL_CREATE_FORM = {
  fullName: '',
  email: '',
  password: '',
  role: 'warehouse_staff',
  department: 'warehouse',
  employeeId: '',
  phoneNumber: '',
  isActive: true,
};

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [detailUser, setDetailUser] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState(INITIAL_CREATE_FORM);
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  const [editUser, setEditUser] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [statusTarget, setStatusTarget] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const fetchUsers = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError('');
      try {
        const res = await userService.list({
          page,
          limit: pagination.limit,
          search,
          role: roleFilter,
          department: departmentFilter,
          isActive: statusFilter,
        });
        setUsers(res.users || []);
        setPagination(res.pagination || { page: 1, limit: 15, total: 0, totalPages: 1 });
      } catch (err) {
        setError(extractApiError(err).message || 'Failed to load user directory.');
      } finally {
        setLoading(false);
      }
    },
    [pagination.limit, search, roleFilter, departmentFilter, statusFilter]
  );

  useEffect(() => {
    fetchUsers(1);
  }, [fetchUsers]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSearch(searchInput.trim());
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setSearch('');
    setRoleFilter('');
    setDepartmentFilter('');
    setStatusFilter('');
  };

  const openEditModal = (target) => {
    setEditUser(target);
    setEditForm({
      fullName: target.fullName || '',
      email: target.email || '',
      role: target.role || 'warehouse_staff',
      department: target.department || '',
      employeeId: target.employeeId || '',
      phoneNumber: target.phoneNumber || '',
    });
    setEditError('');
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setCreateError('');
    setCreating(true);
    try {
      const payload = {
        fullName: createForm.fullName.trim(),
        email: createForm.email.trim(),
        password: createForm.password,
        role: createForm.role,
        ...(createForm.department ? { department: createForm.department } : {}),
        ...(createForm.employeeId.trim() ? { employeeId: createForm.employeeId.trim().toUpperCase() } : {}),
        ...(createForm.phoneNumber.trim() ? { phoneNumber: createForm.phoneNumber.trim() } : {}),
        isActive: Boolean(createForm.isActive),
      };
      await userService.create(payload);
      setShowCreateModal(false);
      setCreateForm(INITIAL_CREATE_FORM);
      await fetchUsers(1);
    } catch (err) {
      setCreateError(extractApiError(err).message || 'Failed to create user account.');
    } finally {
      setCreating(false);
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editUser) return;
    setEditError('');
    setSavingEdit(true);
    try {
      const isSelf = currentUser && String(currentUser.id) === String(editUser.id);
      const payload = {
        fullName: editForm.fullName.trim(),
        email: editForm.email.trim(),
        department: editForm.department || null,
        employeeId: editForm.employeeId.trim() ? editForm.employeeId.trim().toUpperCase() : null,
        phoneNumber: editForm.phoneNumber.trim() || null,
        ...(isSelf ? {} : { role: editForm.role }),
      };
      await userService.update(editUser.id, payload);
      setEditUser(null);
      await fetchUsers(pagination.page);
    } catch (err) {
      setEditError(extractApiError(err).message || 'Failed to update user account.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTarget) return;
    setStatusError('');
    setUpdatingStatus(true);
    try {
      const nextActive = !statusTarget.isActive;
      await userService.updateStatus(statusTarget.id, {
        isActive: nextActive,
        reason: nextActive
          ? 'Account activated by administrator.'
          : 'Account deactivated by administrator.',
      });
      setStatusTarget(null);
      setDetailUser(null);
      await fetchUsers(pagination.page);
    } catch (err) {
      setStatusError(extractApiError(err).message || 'Unable to update account status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const isEditingSelf = Boolean(
    editUser && currentUser && String(currentUser.id) === String(editUser.id)
  );

  return (
    <PageContainer
      title="User Management"
      description="Administer internal Samanvay user accounts, department assignments, role privileges, and account lifecycle states."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => fetchUsers(pagination.page)}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              setCreateError('');
              setCreateForm(INITIAL_CREATE_FORM);
              setShowCreateModal(true);
            }}
          >
            <UserPlus className="h-4 w-4" />
            Add User
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Card className="p-4">
          <form onSubmit={handleSearchSubmit} className="space-y-3">
            <SearchFilterBar
              searchValue={searchInput}
              onSearchChange={(val) => {
                setSearchInput(val);
                if (!val) setSearch('');
              }}
              searchPlaceholder="Search by full name, email, employee ID, or phone..."
              onReset={handleResetFilters}
              hasActiveFilters={Boolean(
                search || roleFilter || departmentFilter || statusFilter
              )}
              filters={
                <Button type="submit" size="sm" variant="secondary">
                  Apply Search
                </Button>
              }
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Select
                aria-label="Filter by role"
                placeholder="All Roles"
                options={USER_ROLE_OPTIONS}
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              />
              <Select
                aria-label="Filter by department"
                placeholder="All Departments"
                options={DEPARTMENT_OPTIONS}
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
              />
              <Select
                aria-label="Filter by account status"
                placeholder="All Account Statuses"
                options={STATUS_OPTIONS}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              />
            </div>
          </form>
        </Card>

        {statusError ? (
          <Card className="border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
            {statusError}
          </Card>
        ) : null}

        <Card className="overflow-hidden p-0">
          {loading ? (
            <LoadingState label="Loading user directory..." />
          ) : error ? (
            <ErrorState message={error} onRetry={() => fetchUsers(pagination.page)} />
          ) : users.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No users found"
              description="No internal user accounts match the selected filters."
            />
          ) : (
            <>
              <TableContainer>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>User</TableHeaderCell>
                      <TableHeaderCell>Employee ID &amp; Contact</TableHeaderCell>
                      <TableHeaderCell>Role</TableHeaderCell>
                      <TableHeaderCell>Department</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Last Login</TableHeaderCell>
                      <TableHeaderCell align="right">Actions</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {users.map((entry) => {
                      const isSelf = currentUser && String(currentUser.id) === String(entry.id);
                      return (
                        <TableRow key={entry.id}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-ink-primary">{entry.fullName}</span>
                              {isSelf ? (
                                <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">
                                  You
                                </span>
                              ) : null}
                            </div>
                            <div className="text-xs text-ink-muted">{entry.email}</div>
                          </TableCell>
                          <TableCell>
                            <div className="text-xs font-medium text-ink-primary">
                              {entry.employeeId || '—'}
                            </div>
                            <div className="text-xs text-ink-muted">
                              {entry.phoneNumber || '—'}
                            </div>
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={entry.role} />
                          </TableCell>
                          <TableCell className="text-xs text-ink-secondary">
                            {formatDepartmentLabel(entry.department)}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={entry.isActive ? 'active' : 'inactive'} />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-ink-muted">
                            {entry.lastLoginAt
                              ? new Date(entry.lastLoginAt).toLocaleString()
                              : 'Never'}
                          </TableCell>
                          <TableCell align="right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setDetailUser(entry)}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                View
                              </Button>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => openEditModal(entry)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant={entry.isActive ? 'danger' : 'primary'}
                                disabled={isSelf && entry.isActive}
                                title={
                                  isSelf && entry.isActive
                                    ? 'You cannot deactivate your own Admin account.'
                                    : undefined
                                }
                                onClick={() => {
                                  setStatusError('');
                                  setStatusTarget(entry);
                                }}
                              >
                                {entry.isActive ? (
                                  <>
                                    <UserX className="h-3.5 w-3.5" />
                                    Deactivate
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="h-3.5 w-3.5" />
                                    Activate
                                  </>
                                )}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>

              <Pagination
                page={pagination.page}
                totalPages={pagination.totalPages}
                total={pagination.total}
                limit={pagination.limit}
                onPageChange={(nextPage) => fetchUsers(nextPage)}
              />
            </>
          )}
        </Card>
      </div>

      {/* Add User Modal */}
      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Add Internal User"
        description="Provision a role-scoped Samanvay account with a strong initial password."
        size="lg"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {createError ? (
            <div className="rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {createError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <FormLabel htmlFor="create-fullName" required>
                Full Name
              </FormLabel>
              <Input
                id="create-fullName"
                required
                value={createForm.fullName}
                onChange={(e) => setCreateForm((f) => ({ ...f, fullName: e.target.value }))}
                placeholder="e.g. Rohan Deshpande"
              />
            </div>

            <div>
              <FormLabel htmlFor="create-email" required>
                Work Email
              </FormLabel>
              <Input
                id="create-email"
                type="email"
                required
                value={createForm.email}
                onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="rohan@samanvay.example"
              />
            </div>

            <div>
              <FormLabel htmlFor="create-role" required>
                Assigned Role
              </FormLabel>
              <Select
                id="create-role"
                required
                options={USER_ROLE_OPTIONS}
                value={createForm.role}
                onChange={(e) => setCreateForm((f) => ({ ...f, role: e.target.value }))}
              />
            </div>

            <div>
              <FormLabel htmlFor="create-department">Department</FormLabel>
              <Select
                id="create-department"
                placeholder="Select department"
                options={DEPARTMENT_OPTIONS}
                value={createForm.department}
                onChange={(e) => setCreateForm((f) => ({ ...f, department: e.target.value }))}
              />
            </div>

            <div>
              <FormLabel htmlFor="create-employeeId">Employee ID</FormLabel>
              <Input
                id="create-employeeId"
                value={createForm.employeeId}
                onChange={(e) => setCreateForm((f) => ({ ...f, employeeId: e.target.value }))}
                placeholder="e.g. EMP-1042"
              />
            </div>

            <div>
              <FormLabel htmlFor="create-phone">Phone Number</FormLabel>
              <Input
                id="create-phone"
                value={createForm.phoneNumber}
                onChange={(e) => setCreateForm((f) => ({ ...f, phoneNumber: e.target.value }))}
                placeholder="+91 9876543210"
              />
            </div>
          </div>

          <div>
            <FormLabel htmlFor="create-password" required>
              Initial Password
            </FormLabel>
            <PasswordInput
              id="create-password"
              required
              value={createForm.password}
              onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
              placeholder="Min 8 chars, upper, lower, number & symbol"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-ink-secondary">
            <input
              type="checkbox"
              checked={createForm.isActive}
              onChange={(e) => setCreateForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="h-4 w-4 rounded border-surface-borderStrong text-brand-600"
            />
            Activate account immediately
          </label>

          <div className="flex justify-end gap-2 border-t border-surface-border pt-3">
            <Button type="button" variant="secondary" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={creating}>
              Create User
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        title={editUser ? `Edit User: ${editUser.fullName}` : 'Edit User'}
        size="lg"
      >
        {editUser ? (
          <form onSubmit={handleEditSubmit} className="space-y-4">
            {editError ? (
              <div className="rounded-control border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {editError}
              </div>
            ) : null}

            {isEditingSelf ? (
              <div className="rounded-control border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                You are editing your own account. Self-role modification is locked by security
                policy.
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <FormLabel htmlFor="edit-fullName" required>
                  Full Name
                </FormLabel>
                <Input
                  id="edit-fullName"
                  required
                  value={editForm.fullName || ''}
                  onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
                />
              </div>

              <div>
                <FormLabel htmlFor="edit-email" required>
                  Work Email
                </FormLabel>
                <Input
                  id="edit-email"
                  type="email"
                  required
                  value={editForm.email || ''}
                  onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>

              <div>
                <FormLabel htmlFor="edit-role" required>
                  Assigned Role
                </FormLabel>
                <Select
                  id="edit-role"
                  disabled={isEditingSelf}
                  options={USER_ROLE_OPTIONS}
                  value={editForm.role || ''}
                  onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
                />
              </div>

              <div>
                <FormLabel htmlFor="edit-department">Department</FormLabel>
                <Select
                  id="edit-department"
                  placeholder="Select department"
                  options={DEPARTMENT_OPTIONS}
                  value={editForm.department || ''}
                  onChange={(e) => setEditForm((f) => ({ ...f, department: e.target.value }))}
                />
              </div>

              <div>
                <FormLabel htmlFor="edit-employeeId">Employee ID</FormLabel>
                <Input
                  id="edit-employeeId"
                  value={editForm.employeeId || ''}
                  onChange={(e) => setEditForm((f) => ({ ...f, employeeId: e.target.value }))}
                />
              </div>

              <div>
                <FormLabel htmlFor="edit-phone">Phone Number</FormLabel>
                <Input
                  id="edit-phone"
                  value={editForm.phoneNumber || ''}
                  onChange={(e) => setEditForm((f) => ({ ...f, phoneNumber: e.target.value }))}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-surface-border pt-3">
              <Button type="button" variant="secondary" onClick={() => setEditUser(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={savingEdit}>
                Save Changes
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* User Detail Modal */}
      <Modal
        open={Boolean(detailUser)}
        onClose={() => setDetailUser(null)}
        title={detailUser ? detailUser.fullName : 'User Details'}
        size="md"
      >
        {detailUser ? (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detailUser.role} />
              <StatusBadge status={detailUser.isActive ? 'active' : 'inactive'} />
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-card border border-surface-border bg-surface-subtle p-3.5 sm:grid-cols-2">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">Email</p>
                <p className="font-medium text-ink-primary">{detailUser.email}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">Department</p>
                <p className="font-medium text-ink-primary">
                  {formatDepartmentLabel(detailUser.department)}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">Employee ID</p>
                <p className="font-medium text-ink-primary">{detailUser.employeeId || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">Phone</p>
                <p className="font-medium text-ink-primary">{detailUser.phoneNumber || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">Last Login</p>
                <p className="text-xs text-ink-secondary">
                  {detailUser.lastLoginAt
                    ? new Date(detailUser.lastLoginAt).toLocaleString()
                    : 'Never'}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-wider text-ink-muted">Created</p>
                <p className="text-xs text-ink-secondary">
                  {detailUser.createdAt ? new Date(detailUser.createdAt).toLocaleString() : '—'}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-surface-border pt-3">
              <Button
                variant="secondary"
                onClick={() => {
                  const u = detailUser;
                  setDetailUser(null);
                  openEditModal(u);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit User
              </Button>
              <Button variant="primary" onClick={() => setDetailUser(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Activate / Deactivate Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        onConfirm={handleConfirmStatusChange}
        loading={updatingStatus}
        tone={statusTarget?.isActive ? 'danger' : 'primary'}
        title={
          statusTarget?.isActive
            ? `Deactivate ${statusTarget.fullName}?`
            : `Activate ${statusTarget?.fullName}?`
        }
        message={
          statusTarget?.isActive
            ? `Deactivating ${statusTarget.email} will immediately revoke active sessions and prevent login until reactivated.`
            : `Activating ${statusTarget?.email} will allow the user to sign in with their assigned "${statusTarget?.role}" permissions.`
        }
        confirmLabel={statusTarget?.isActive ? 'Deactivate Account' : 'Activate Account'}
      />
    </PageContainer>
  );
}
