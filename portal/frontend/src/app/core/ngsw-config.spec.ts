import config from '../../../ngsw-config.json';

// API and login answers depend on the session, a cached copy would show stale data
// or skip the redirect to the Microsoft login
describe('ngsw-config', () => {
  it('given the service worker config, when it is read, then no data group caches responses', () => {
    // given
    const groups = (config as { dataGroups?: unknown[] }).dataGroups;

    // when
    const cachesData = (groups ?? []).length > 0;

    // then
    expect(cachesData).toBe(false);
  });

  it.each(['!/api/**', '!/oauth2/**', '!/logout'])(
    'given the navigation urls, when %s is looked up, then it is excluded from the app shell',
    (pattern) => {
      // given
      const urls = config.navigationUrls;

      // when
      const excluded = urls.includes(pattern);

      // then
      expect(excluded).toBe(true);
    },
  );

  it('given a navigation, when the strategy is read, then it goes to the network first', () => {
    // given
    const strategy = config.navigationRequestStrategy;

    // when
    const networkFirst = strategy === 'freshness';

    // then
    expect(networkFirst).toBe(true);
  });
});
