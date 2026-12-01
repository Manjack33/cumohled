/**
 * What an ffmpeg that *was* found cannot decode, shown beside its status in
 * Settings and on the extras setup page.
 */
import { useEffect, useState } from 'react';
import { ffmpegLacks } from '../library/api';
import { ffmpegLacksWords } from './ffmpegNotice';

/**
 * Beside "Found ffmpeg at …": the formats this one cannot decode and what
 * that costs (Fedora's ffmpeg-free, for one), or nothing. Asked once each
 * time the ffmpeg in use changes.
 */
export default function FfmpegLacks({ resolved }: { resolved: string | null }) {
  const [lacks, setLacks] = useState<{ for: string; words: string | null } | null>(null);
  useEffect(() => {
    if (resolved === null) return;
    let live = true;
    void ffmpegLacks(resolved === 'ffmpeg' ? '' : resolved)
      .then((found) => live && setLacks({ for: resolved, words: ffmpegLacksWords(found) }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [resolved]);
  // An answer about another ffmpeg than the one now in use says nothing.
  if (!lacks?.words || lacks.for !== resolved) return null;
  return <p className="settings-warn">{lacks.words}</p>;
}
