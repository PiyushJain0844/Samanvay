import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import App from '../App.jsx';

describe('Samanvay client baseline', () => {
  it('renders the Samanvay starter shell', () => {
    render(<App />);

    expect(screen.getByText('Samanvay')).toBeInTheDocument();
    expect(screen.getByText('Project Structure Ready')).toBeInTheDocument();
    expect(screen.getByText('1. Purchase Order')).toBeInTheDocument();
    expect(screen.getByText('7. Production Readiness')).toBeInTheDocument();
  });
});
