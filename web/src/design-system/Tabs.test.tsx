import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { TabPanel, Tabs } from './Tabs';

function Harness() {
  const [v, setV] = useState<'a' | 'b' | 'c'>('a');
  const items = [
    { id: 'a' as const, label: 'Alpha' },
    { id: 'b' as const, label: 'Beta' },
    { id: 'c' as const, label: 'Gamma', alert: true },
  ];
  return (
    <>
      <Tabs items={items} value={v} onChange={setV} label="Sections" idPrefix="t" />
      {items.map((i) => (
        <TabPanel key={i.id} id={i.id} idPrefix="t" active={v === i.id}>
          {i.label} body
        </TabPanel>
      ))}
    </>
  );
}

describe('Tabs', () => {
  it('follows the WAI-ARIA keyboard pattern', async () => {
    render(<Harness />);
    const user = userEvent.setup();
    const alpha = screen.getByRole('tab', { name: 'Alpha' });
    expect(alpha).toHaveAttribute('aria-selected', 'true');
    alpha.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Beta' })).toHaveFocus();
    expect(screen.getByText('Beta body')).toBeVisible();
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Gamma' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Alpha' })).toHaveFocus();
  });

  it('links tabs and panels for screen readers', () => {
    render(<Harness />);
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('aria-labelledby', 't-tab-a');
  });
});
