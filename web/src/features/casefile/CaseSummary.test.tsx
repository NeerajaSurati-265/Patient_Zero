import { MockedProvider } from '@apollo/client/testing';
import { createCache } from '../../app/apollo';
import { render, screen } from '@testing-library/react';
import { CASE_SUMMARY_QUERY } from '../../graphql/documents';
import { caseSummaryMock } from '../../test/mocks';
import { CaseSummary } from './CaseSummary';

describe('CaseSummary', () => {
  it('shows a skeleton while loading', () => {
    render(
      <MockedProvider mocks={[caseSummaryMock('1', 0)]} cache={createCache()}>
        <CaseSummary snapshotId={1} />
      </MockedProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Loading case summary');
  });

  it('renders the calm verdict before the attack', async () => {
    render(
      <MockedProvider mocks={[caseSummaryMock('1', 0)]} cache={createCache()}>
        <CaseSummary snapshotId={1} />
      </MockedProvider>,
    );
    expect(await screen.findByTestId('verdict')).toHaveTextContent('No encryption detected');
    expect(screen.getByTestId('stat-files-affected')).toHaveTextContent('0');
  });

  it('renders big numbers and per-department meters during an outbreak', async () => {
    render(
      <MockedProvider mocks={[caseSummaryMock('3', 250)]} cache={createCache()}>
        <CaseSummary snapshotId={3} />
      </MockedProvider>,
    );
    expect(await screen.findByTestId('verdict')).toHaveTextContent('Active outbreak in 2 of 3');
    expect(screen.getByTestId('stat-files-affected')).toHaveTextContent('250');
    expect(screen.getByRole('meter', { name: 'finance encrypted share' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    expect(screen.getByText('30 h')).toBeInTheDocument();
  });

  it('shows an error with a retry button', async () => {
    render(
      <MockedProvider
        mocks={[
          {
            request: { query: CASE_SUMMARY_QUERY, variables: { snapshotId: '1' } },
            error: new Error('boom'),
          },
        ]}
        cache={createCache()}
      >
        <CaseSummary snapshotId={1} />
      </MockedProvider>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('boom');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});
