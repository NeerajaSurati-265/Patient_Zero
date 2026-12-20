import { MockedProvider } from '@apollo/client/testing';
import { createCache } from '../../app/apollo';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { restoreMock, snapshotsMock } from '../../test/mocks';
import { RestorePanel } from './RestorePanel';

describe('RestorePanel', () => {
  it('defaults to the recommended snapshot and lists the reasoning as sentences', async () => {
    render(
      <MockedProvider mocks={[snapshotsMock, restoreMock('2', true)]} cache={createCache()}>
        <RestorePanel />
      </MockedProvider>,
    );
    const reasons = await screen.findByTestId('restore-reasoning');
    const items = within(reasons).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('last snapshot with no encrypted files');
    expect(screen.getByTestId('restore-select')).toHaveValue('2');
    expect(screen.getByTestId('restore-recovered')).toHaveTextContent('400');
    expect(screen.getByTestId('restore-lost')).toHaveTextContent('12');
    expect(screen.queryByTestId('restore-warning')).not.toBeInTheDocument();
    expect(screen.getByText('grace.o')).toBeInTheDocument();
  });

  it('warns when the chosen snapshot is already infected', async () => {
    render(
      <MockedProvider
        mocks={[snapshotsMock, restoreMock('2', true), restoreMock('3', false)]}
        cache={createCache()}
      >
        <RestorePanel />
      </MockedProvider>,
    );
    await screen.findByTestId('restore-reasoning');
    await userEvent.selectOptions(screen.getByTestId('restore-select'), '3');
    expect(await screen.findByTestId('restore-warning')).toHaveTextContent('Contaminated snapshot');
    expect(screen.getByTestId('restore-remaining')).toHaveTextContent('300');
    expect(screen.getByRole('button', { name: 'use recommendation' })).toBeInTheDocument();
  });
});
