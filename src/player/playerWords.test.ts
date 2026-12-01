/** The player's words in another language, and the logic that must not read them. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { showLanguageForTest, t } from '../i18n';
import { describeDelay } from './audioDelay';
import { waitWords } from './buffering';
import { chapterName } from './chapters';
import type { Track } from './engine';
import { coverageNote, describeOffer, subtitleTitle, type Offer } from './onlineSubtitles';
import { stoppedMessage } from './overlay';
import { saveFailureNotice } from './progressFailure';
import { discFailedMessage, loadFailedMessage } from './session';
import { skipLabel, type ActiveSkip } from './skip';
import { describeLevel } from './soundLevel';
import { isSoundLostNotice, soundLostNotice } from './soundWatch';
import { appliedSubDelay, describeSubDelay, subDelayLabel } from './subDelay';
import { describeFinding, describeOffer as describeTiming, type TimingFinding } from './subTiming';
import { chooseTracks, clearTrackReasons, setTrackReason } from './trackChoice';
import { describeTrack, describeTracks, isPictureSubtitle } from './tracks';
import { isTvFullscreenNotice, tvFullscreenNotice } from './useScreen';
import { trackRows } from './stats';

beforeEach(() => showLanguageForTest('cs'));
afterEach(() => {
  clearTrackReasons();
  showLanguageForTest('en');
});

const track = (over: Partial<Track>) => ({ id: 1, type: 'sub', ...over }) as Track;

describe('tracks in Czech', () => {
  it('tells picture subtitles by their codec, whatever language the words are in', () => {
    expect(isPictureSubtitle(track({ codec: 'xsub' }))).toBe(true);
    expect(isPictureSubtitle(track({ codec: 'text' }))).toBe(false);
    const lines = describeTracks([
      track({ id: 1, lang: 'de', codec: 'xsub' }),
      track({ id: 2, lang: 'de', codec: 'text' }),
    ]);
    expect(lines.get(1)).toBe('Němčina · obrázkové titulky');
    expect(lines.get(2)).toBe('Němčina · textové titulky');
  });

  it('describes a track, and numbers one that says nothing', () => {
    const audio = track({ type: 'audio', lang: 'en', channels: 3, codec: 'aac', visualImpaired: true });
    expect(describeTrack(audio)).toBe('Angličtina · Zvukový popis · 3 kanály · AAC');
    expect(describeTrack(track({ id: 4 }))).toBe('Stopa 4');
  });

  it('says why a track plays in the language of the moment it is read', () => {
    const choice = chooseTracks([], null, { audio: 'original', subs: 'off', forced: true });
    expect(choice.why!.sub).toBe('titulky jsou v Nastavení vypnuté');
    showLanguageForTest('en');
    expect(choice.why!.sub).toBe('subtitles off in Settings');
  });

  it('keeps the details panel’s values English, with the reason in Czech', () => {
    const choice = chooseTracks([], null, { audio: 'original', subs: 'off', forced: true });
    setTrackReason('sub', {
      get track() {
        return t('player.track.off');
      },
      get why() {
        return choice.why!.sub;
      },
    });
    expect(trackRows()).toEqual([
      { label: 'Subtitles', value: 'off', why: 'titulky jsou v Nastavení vypnuté' },
    ]);
  });
});

describe('notices the player recognises', () => {
  it('knows its sound-lost notice by what it said, not by its wording', () => {
    const said = soundLostNotice(null);
    expect(said).toBe(
      'Zvukový výstup přestal být dostupný, proto je film pozastavený. Pokračujte tlačítkem Přehrát.'
    );
    showLanguageForTest('en');
    expect(isSoundLostNotice(said)).toBe(true);
    expect(isSoundLostNotice('something else')).toBe(false);
  });

  it('knows the full-screen word for TV mode the same way', () => {
    const said = tvFullscreenNotice();
    expect(said).toBe('V režimu pro TV je obraz vždy na celé obrazovce');
    showLanguageForTest('en');
    expect(isTvFullscreenNotice(said)).toBe(true);
    expect(isTvFullscreenNotice('something else')).toBe(false);
  });
});

describe('the player’s sentences in Czech', () => {
  it('the sound level and delay', () => {
    expect(describeLevel({ levelling: 'most', dialogue: true })).toBe(
      'Dialogy zvýrazněné, nejsilnější vyrovnání hlasitosti'
    );
    expect(describeLevel({ levelling: 'off', dialogue: false })).toBe(
      'Zvuk podle filmu, bez vyrovnání hlasitosti'
    );
    expect(describeDelay(40)).toBe('Zvuk zpožděný o 40 ms');
    expect(describeDelay(-20)).toBe('Zvuk o 20 ms dříve');
    expect(describeDelay(0)).toBe('Zvuk bez posunu');
  });

  it('the subtitle timing, with a decimal comma', () => {
    expect(appliedSubDelay().ms).toBe(0);
    expect(describeSubDelay(-2300)).toBe('Titulky o 2,3 s dříve');
    expect(describeSubDelay(1000)).toBe('Titulky o 1 s později');
    expect(describeSubDelay(0)).toBe('Titulky bez posunu');
    expect(subDelayLabel(500)).toBe('+0,5 s');
    const found: TimingFinding = {
      outcome: 'in_time',
      delay_secs: 2.3,
      speed: 1,
      from_fps: 25,
      to_fps: 23.976,
      agree: 5,
      usable: 6,
      checks: 6,
      reference: 'speech',
      millis: 1,
    };
    expect(describeFinding(found)).toBe('Titulky už sedí — shoda v 5 z 6 kontrol. Nic se neměnilo.');
    expect(describeFinding({ ...found, outcome: 'fixed', speed: 25 / 23.976 })).toBe(
      'Titulky o 2,3 s později, zpomalené podle filmu (vytvořené pro 25 sn./s; film má 23,976) — shoda v 5 z 6 kontrol, porovnáno s řečí.'
    );
    expect(describeTiming({ ...found, speed: 1.04 })).toBe(
      'Na titulcích něco nesedí: jsou o 2,3 s napřed a jsou vytvořené pro jinou snímkovou frekvenci.'
    );
  });

  it('online subtitles', () => {
    const offer = {
      file_id: 1,
      language: 'en',
      release: '',
      matches_file: true,
      hearing_impaired: true,
      translated: true,
    } as Offer;
    expect(describeOffer(offer)).toBe(
      'Angličtina · načasované pro tento soubor · SDH · strojový překlad — bez názvu vydání'
    );
    expect(coverageNote({ cues: 10, first_secs: 0, last_secs: 600 }, 1200)).toBe(
      'Končí v čase 10:00, soubor má 20:00: nejspíš jsou pro jinou verzi nebo jen pro její část.'
    );
    expect(subtitleTitle(true, 'X')).toBe('Vynucené · OpenSubtitles · X');
  });

  it('skipping, chapters and waiting', () => {
    const at = (kind: string, toScene = false) => ({ kind, toScene }) as ActiveSkip;
    expect(skipLabel(at('intro'))).toBe('Přeskočit úvod');
    expect(skipLabel(at('recap'))).toBe('Přeskočit rekapitulaci');
    expect(skipLabel(at('credits', true))).toBe('Přeskočit na scénu po titulcích');
    expect(skipLabel(at('credits'))).toBe('Další díl ›');
    expect(skipLabel(at('credits'), false)).toBe('Další ›');
    expect(chapterName({ time: 0, title: null }, 1)).toBe('Kapitola 2');
    expect(waitWords('D:\\a.mkv', 40)).toBe('Čeká se, až disk načte další část filmu — 40 %');
  });

  it('what went wrong', () => {
    expect(loadFailedMessage(undefined, 'empty')).toBe(
      'Soubor se nepodařilo přehrát: je prázdný (0 bajtů).'
    );
    expect(discFailedMessage({ protection: 'AACS', said: [] })).toBe(
      'Tento disk je šifrovaný (AACS) a Skrin přehraje jen nešifrované disky Blu-ray.'
    );
    expect(saveFailureNotice('database or disk is full')).toBe(
      'Pozici ve filmu teď nejde uložit: disk je plný. Skrin to zkouší dál a uloží ji, jakmile bude místo.'
    );
    expect(stoppedMessage(false)).toBe(
      'Skrin teď nemůže zobrazit ovládání přes film.\nFilm hraje dál a klávesy fungují.'
    );
  });
});
