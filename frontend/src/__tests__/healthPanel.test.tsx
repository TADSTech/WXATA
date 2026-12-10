import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HealthPanel, type Health } from '../components/HealthPanel';
import { DASHBOARD_VERSION } from '../version';

const base: Health = {
  version: DASHBOARD_VERSION, load1: 0.5, cpuSteal: 5, memUsedMb: 400, memTotalMb: 956,
  rssMb: 120, decryptFailures: 0, reconnects: 0, watchdogRestarts: 0,
};

describe('HealthPanel', () => {
  it('renders nothing before the first status event', () => {
    const { container } = render(<HealthPanel health={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('warns when the host steals CPU', () => {
    render(<HealthPanel health={{ ...base, cpuSteal: 80 }} />);
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getByText(/host is throttling/i)).toBeInTheDocument();
  });

  it('hides CPU steal off Linux (null)', () => {
    render(<HealthPanel health={{ ...base, cpuSteal: null }} />);
    expect(screen.queryByText('CPU steal')).not.toBeInTheDocument();
  });

  it('flags a server older than the dashboard', () => {
    render(<HealthPanel health={{ ...base, version: '0.0.1' }} />);
    expect(screen.queryByText(/Redeploy the backend/i)).toBeInTheDocument();
  });
});
