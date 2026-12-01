/**
 * The mini-player's controls (useMiniPlayer.ts): back and forward 10
 * seconds, play/pause, the volume, and Restore, along the bottom of the
 * small window. A remote walks them with Left and Right and presses OK; Back
 * or Escape restores (usePlayerKeys.ts); a mouse clicks them. The picture
 * above them moves the window when dragged, and a double click restores.
 */
import FocusButton from '../ui/FocusButton';
import FocusGroup from '../ui/FocusGroup';
import { MINI_PLAY_KEY } from './focusKeys';
import { BackTenIcon, ForwardTenIcon, PauseIcon, PlayIcon, RestoreIcon } from './icons';
import VolumeControl from './VolumeControl';
import { t } from '../i18n';

interface Props {
  paused: boolean;
  volume: number;
  volumeMax: number;
  muted: boolean;
  receiver: boolean;
  onSeekBy: (seconds: number) => void;
  onTogglePause: () => void;
  onVolumeChange: (delta: number) => void;
  onVolumeSet: (level: number, save: boolean) => void;
  onToggleMute: () => void;
  onRestore: () => void;
}

export default function MiniControls({
  paused,
  volume,
  volumeMax,
  muted,
  receiver,
  onSeekBy,
  onTogglePause,
  onVolumeChange,
  onVolumeSet,
  onToggleMute,
  onRestore,
}: Props) {
  return (
    <>
      {/* Windows moves the window by this, as by a title bar
          (`data-tauri-drag-region`); a double click on it restores. */}
      <div className="mini-drag" data-tauri-drag-region onDoubleClick={onRestore} />
      <FocusGroup kind="row" className="mini-controls" current={MINI_PLAY_KEY}>
        <FocusButton
          className="icon-button"
          label={t('player.controls.back10')}
          title={t('player.controls.back10')}
          onSelect={() => onSeekBy(-10)}
        >
          <BackTenIcon />
        </FocusButton>
        <FocusButton
          focusKey={MINI_PLAY_KEY}
          className="icon-button play-button"
          label={t(paused ? 'common.play' : 'player.controls.pause')}
          title={t(paused ? 'player.controls.playKey' : 'player.controls.pauseKey')}
          onSelect={onTogglePause}
        >
          {paused ? <PlayIcon /> : <PauseIcon />}
        </FocusButton>
        <FocusButton
          className="icon-button"
          label={t('player.controls.forward10')}
          title={t('player.controls.forward10')}
          onSelect={() => onSeekBy(10)}
        >
          <ForwardTenIcon />
        </FocusButton>
        <VolumeControl
          level={volume}
          max={volumeMax}
          muted={muted}
          receiver={receiver}
          onChange={onVolumeChange}
          onSet={onVolumeSet}
          onToggleMute={onToggleMute}
        />
        <FocusButton
          className="icon-button mini-restore"
          label={t('player.controls.restore')}
          title={t('player.controls.restoreKey')}
          onSelect={onRestore}
        >
          <RestoreIcon />
        </FocusButton>
      </FocusGroup>
    </>
  );
}
