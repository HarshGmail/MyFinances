import type { UseQueryResult } from '@tanstack/react-query';

type FeedQuery = Pick<UseQueryResult<unknown>, 'data' | 'isError' | 'fetchStatus' | 'refetch'>;

export interface DataFeed {
  label: string;
  query: FeedQuery;
  needed?: boolean;
}

export interface PriceAvailability {
  unavailableFeeds: string[];
  unpricedHoldings: string[];
  hasGaps: boolean;
  retry: () => void;
}

function isNeeded(feed: DataFeed): boolean {
  return feed.needed ?? true;
}

function gaveUpWithoutData(query: FeedQuery): boolean {
  return query.data === undefined && (query.isError || query.fetchStatus === 'paused');
}

export function isFeedSettled(feed: DataFeed): boolean {
  return !isNeeded(feed) || feed.query.data !== undefined || gaveUpWithoutData(feed.query);
}

export function isFeedUnavailable(feed: DataFeed): boolean {
  return isNeeded(feed) && gaveUpWithoutData(feed.query);
}

export function buildPriceAvailability(
  feeds: DataFeed[],
  unpricedHoldings: string[],
  retryAlso: FeedQuery[] = []
): PriceAvailability {
  const unavailable = feeds.filter(isFeedUnavailable);
  const unavailableFeeds = unavailable.map((feed) => feed.label);
  return {
    unavailableFeeds,
    unpricedHoldings,
    hasGaps: unavailableFeeds.length > 0 || unpricedHoldings.length > 0,
    retry: () => {
      new Set([...unavailable.map((feed) => feed.query), ...retryAlso]).forEach((query) => {
        query.refetch();
      });
    },
  };
}

export function describePriceGaps(availability: PriceAvailability): string {
  const missing = [...availability.unavailableFeeds, ...availability.unpricedHoldings];
  return `Unavailable right now: ${missing.join(', ')}. Totals leave them out.`;
}
