import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DeliverabilityPanel } from '@app/components/deliverability-panel';
import { QuarantinePreview } from '@app/components/quarantine-preview';
import { AppAdminPanel } from '@app/components/app-admin-panel';
import { BillingPanel } from '@app/components/billing-panel';
import { expectNoA11yViolations } from './axe';

describe('DeliverabilityPanel (UI-RISK-12 / UI-RISK-15)', () => {
  it('shows a text/table with spam-rate breach in text (no fake score, no colour-only)', async () => {
    const { container } = render(
      <DeliverabilityPanel
        asOf="2026-06-29"
        rows={[
          {
            stream: 'transactional',
            delivered: 1000,
            bounced: 5,
            complaints: 1,
            dmarcAligned: true,
          },
          {
            stream: 'marketing',
            delivered: 1000,
            bounced: 20,
            complaints: 10,
            dmarcAligned: false,
          },
        ]}
      />,
    );
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(/over 0.3% threshold/)).toBeInTheDocument();
    expect(screen.getByText(/no single .reputation score/i)).toBeInTheDocument();
    expect(screen.getByText(/may lag/i)).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});

describe('QuarantinePreview (UI-RISK-13)', () => {
  it('sanitises the preview and confirms Release/Deny separately', () => {
    const onRelease = vi.fn();
    const onDeny = vi.fn();
    render(
      <QuarantinePreview
        subject="Suspicious invoice"
        rawHtml={'<p>pay now</p><script>steal()</script>'}
        onRelease={onRelease}
        onDeny={onDeny}
      />,
    );
    const preview = screen.getByLabelText('Sandboxed message preview (read-only)');
    expect(preview.querySelector('script')).toBeNull();
    expect(preview.textContent).toContain('pay now');

    fireEvent.click(screen.getByRole('button', { name: 'Deny (keep blocked)' }));
    expect(onDeny).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm deny' }));
    expect(onDeny).toHaveBeenCalled();
    expect(onRelease).not.toHaveBeenCalled();
  });
});

describe('AppAdminPanel (UI-ADM-004) + BillingPanel (UI-ADM-006) role-gating', () => {
  it('hides actionable controls from users without permission', () => {
    render(
      <AppAdminPanel
        canManage={false}
        initial={{
          autoAssign: false,
          slaHours: 8,
          businessHours: { start: '09:00', end: '17:00' },
        }}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Save app settings' })).not.toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('permission');
  });

  it('lets permitted admins edit and save app settings', () => {
    const onSave = vi.fn();
    render(
      <AppAdminPanel
        canManage
        onSave={onSave}
        initial={{
          autoAssign: false,
          slaHours: 8,
          businessHours: { start: '09:00', end: '17:00' },
        }}
      />,
    );
    fireEvent.click(screen.getByLabelText(/Auto-assign/));
    fireEvent.click(screen.getByRole('button', { name: 'Save app settings' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ autoAssign: true }));
  });

  it('gates billing behind permission and renders seats over licence', () => {
    const { rerender } = render(<BillingPanel canView={false} rows={[]} />);
    expect(screen.getByRole('note')).toBeInTheDocument();
    rerender(
      <BillingPanel
        canView
        rows={[{ org: 'Acme', plan: 'Business', seatsUsed: 12, seatsLicensed: 10 }]}
      />,
    );
    expect(screen.getByText(/over licence/)).toBeInTheDocument();
  });
});
