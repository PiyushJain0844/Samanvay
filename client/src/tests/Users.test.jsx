import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { UsersPage } from '../pages/users/UsersPage.jsx';
import { userService } from '../services/userService.js';

vi.mock('../services/userService.js', () => ({
  userService: {
    list: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateStatus: vi.fn(),
  },
}));

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    user: {
      id: 'u-admin',
      fullName: 'Vikram Deshmukh',
      email: 'vikram@samanvay.example',
      role: 'admin',
      isActive: true,
    },
  }),
}));

const SAMPLE_USERS = [
  {
    id: 'u-admin',
    fullName: 'Vikram Deshmukh',
    email: 'vikram@samanvay.example',
    employeeId: 'EMP-001',
    phoneNumber: '+91 9000000001',
    role: 'admin',
    department: 'administration',
    isActive: true,
    lastLoginAt: '2026-03-08T10:00:00.000Z',
  },
  {
    id: 'u-pm',
    fullName: 'Meera Joshi',
    email: 'meera@samanvay.example',
    employeeId: 'EMP-014',
    phoneNumber: '+91 9000000014',
    role: 'purchase_manager',
    department: 'procurement',
    isActive: true,
    lastLoginAt: null,
  },
];

describe('User Management UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists users, filters by role, creates a new user, and edits a user', async () => {
    userService.list.mockResolvedValue({
      users: SAMPLE_USERS,
      pagination: { page: 1, limit: 15, total: 2, totalPages: 1 },
    });
    userService.create.mockResolvedValueOnce({
      id: 'u-new',
      fullName: 'Karan Mehta',
      email: 'karan@samanvay.example',
      role: 'gate_staff',
      isActive: true,
    });
    userService.update.mockResolvedValueOnce({
      ...SAMPLE_USERS[1],
      role: 'plant_manager',
    });

    render(
      <MemoryRouter>
        <UsersPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Vikram Deshmukh')).toBeInTheDocument();
    expect(screen.getByText('Meera Joshi')).toBeInTheDocument();

    // Open Add User form and create
    fireEvent.click(screen.getByRole('button', { name: /Add User/i }));
    fireEvent.change(screen.getByLabelText(/^Full Name/i), { target: { value: 'Karan Mehta' } });
    fireEvent.change(screen.getByLabelText(/^Work Email/i), {
      target: { value: 'karan@samanvay.example' },
    });
    fireEvent.change(screen.getByLabelText(/^Assigned Role/i), {
      target: { value: 'gate_staff' },
    });
    fireEvent.change(screen.getByLabelText(/^Initial Password/i), {
      target: { value: 'StrongPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create User/i }));

    await waitFor(() => {
      expect(userService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'Karan Mehta',
          email: 'karan@samanvay.example',
          role: 'gate_staff',
        })
      );
    });

    // Open Edit modal on Meera Joshi (2nd row)
    const editButtons = screen.getAllByRole('button', { name: /^Edit$/i });
    fireEvent.click(editButtons[1]);
    fireEvent.change(screen.getByLabelText(/Assigned Role/i), {
      target: { value: 'plant_manager' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(userService.update).toHaveBeenCalledWith(
        'u-pm',
        expect.objectContaining({ role: 'plant_manager' })
      );
    });
  });

  it('opens user detail view and confirms account deactivation', async () => {
    userService.list.mockResolvedValue({
      users: SAMPLE_USERS,
      pagination: { page: 1, limit: 15, total: 2, totalPages: 1 },
    });
    userService.updateStatus.mockResolvedValueOnce({ ...SAMPLE_USERS[1], isActive: false });

    render(
      <MemoryRouter>
        <UsersPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Meera Joshi')).toBeInTheDocument();

    // View detail modal
    const viewButtons = screen.getAllByRole('button', { name: /^View$/i });
    fireEvent.click(viewButtons[1]);
    expect(await screen.findByRole('button', { name: /Edit User/i })).toBeInTheDocument();
    expect(screen.getAllByText('meera@samanvay.example').length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));

    // Trigger Deactivate confirm dialog on Meera
    const deactivateButtons = screen.getAllByRole('button', { name: /^Deactivate$/i });
    fireEvent.click(deactivateButtons[1]);

    expect(await screen.findByText('Deactivate Meera Joshi?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Deactivate Account/i }));

    await waitFor(() => {
      expect(userService.updateStatus).toHaveBeenCalledWith(
        'u-pm',
        expect.objectContaining({ isActive: false })
      );
    });
  });
});
