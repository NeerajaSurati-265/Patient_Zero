import { MockedProvider } from '@apollo/client/testing';
import { createCache } from '../../app/apollo';
import { render, screen } from '@testing-library/react';
import { useTimelineStore } from '../../stores/timeline';
import { emptyDiffMock, snapshotsMock } from '../../test/mocks';
import { DiffPanel } from './DiffPanel';

describe('DiffPanel', () => {
  it('shows a skeleton, then an empty state when nothing changed', async () => {
    useTimelineStore.setState({ selectedSnapshotId: 2, compareSnapshotId: 2 });
    render(
      <MockedProvider mocks={[snapshotsMock, emptyDiffMock('2', '2')]} cache={createCache()}>
        <DiffPanel />
      </MockedProvider>,
    );
    expect(await screen.findByTestId('diff-empty')).toHaveTextContent('No files changed');
    expect(screen.getByTestId('diff-loaded')).toHaveTextContent('0 of 0 loaded');
  });
});
