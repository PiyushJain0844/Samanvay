import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  Pagination,
  PasswordInput,
  SearchFilterBar,
  StatusBadge,
} from '../components/ui/index.js';

describe('Samanvay design system components', () => {
  it('renders Button variants, disabled, and loading states', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Save</Button>);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button loading onClick={onClick}>
        Saving
      </Button>
    );
    const btn = screen.getByRole('button', { name: 'Saving' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
  });

  it('links Input label and displays accessible error alert', () => {
    render(<Input label="Supplier Code" required error="Code is required" />);
    const input = screen.getByLabelText(/Supplier Code/);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Code is required');
  });

  it('toggles PasswordInput visibility', () => {
    render(<PasswordInput label="Password" />);
    const input = screen.getByLabelText('Password');
    expect(input).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');

    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('maps domain statuses in StatusBadge', () => {
    render(
      <>
        <StatusBadge status="POSTED" />
        <StatusBadge status="IN_TRANSIT" />
        <StatusBadge status="NOT_READY" />
      </>
    );

    expect(screen.getByText('Posted')).toBeInTheDocument();
    expect(screen.getByText('In Transit')).toBeInTheDocument();
    expect(screen.getByText('Not Ready')).toBeInTheDocument();
  });

  it('opens and closes Modal via Escape key', () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Test Modal">
        Modal body
      </Modal>
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('fires ConfirmDialog confirmation callback', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        onClose={onClose}
        onConfirm={onConfirm}
        tone="danger"
        title="Delete draft?"
        message="This cannot be undone."
        confirmLabel="Delete"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('handles Pagination bounds and callbacks', () => {
    const onPageChange = vi.fn();
    render(
      <Pagination page={1} totalPages={3} totalItems={50} pageSize={20} onPageChange={onPageChange} />
    );

    expect(screen.getByText('Showing 1–20 of 50')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('supports SearchFilterBar clear and reset actions', () => {
    const onSearchChange = vi.fn();
    const onReset = vi.fn();
    render(
      <SearchFilterBar searchValue="steel" onSearchChange={onSearchChange} onReset={onReset} />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onSearchChange).toHaveBeenCalledWith('');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('renders LoadingState, EmptyState, and ErrorState with retry', () => {
    const onRetry = vi.fn();
    render(
      <>
        <LoadingState label="Loading inventory..." />
        <EmptyState title="No items" description="Add records to begin." />
        <ErrorState title="Failed" message="Try again" onRetry={onRetry} />
      </>
    );

    expect(screen.getByRole('status')).toHaveTextContent('Loading inventory...');
    expect(screen.getByText('No items')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
