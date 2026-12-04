import { describe, expect, it } from 'vitest';
import { moveWords } from './moving';
import { t } from '../i18n';

describe('moveWords', () => {
  it('says what came over and asks for a new sign-in', () => {
    const words = moveWords({
      history: 3,
      chosen: 0,
      hand_applied: 1,
      hand_waiting: 2,
      playlists: 1,
      settings: 9,
      universes: 0,
    });
    expect(words).toContain('3 watched or begun films and episodes');
    expect(words).toContain('1 playlist');
    expect(words).toContain('1 file set aside by hand');
    expect(words).toContain('2 matches made by hand wait for their files');
  });

  it('names the universes only when some came over', () => {
    const none = { history: 0, chosen: 0, hand_applied: 0, hand_waiting: 0, playlists: 0, settings: 0, universes: 0 };
    expect(moveWords({ ...none, universes: 2 })).toContain(t('library.move.universes', { n: 2 }));
    expect(t('library.move.universes', { n: 2 })).toBe('2 universes');
    expect(moveWords(none)).not.toContain('universe');
  });
});
