import { describe, expect, it } from 'vitest';
import { keepReleasesOpen, releasesReopened, releasesToReopen } from './reopenReview';

describe('a release list left for a title’s page', () => {
  it('is kept until it is open again', () => {
    expect(releasesToReopen()).toBeNull();
    keepReleasesOpen({ list: 'missing', page: 3, item: 'movie:5' });
    expect(releasesToReopen()).toEqual({ list: 'missing', page: 3, item: 'movie:5' });
    releasesReopened();
    expect(releasesToReopen()).toBeNull();
  });
});
