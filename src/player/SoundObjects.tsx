/**
 * The stats panel's Sound objects tab: where each Atmos object is, the room
 * seen from above and from the side, a dot per object sized by its loudness.
 * Read from the film's own metadata a few seconds ahead (objectWindow.ts);
 * drawn at the playhead, between mpv's answers by the clock. Nothing in it
 * takes the ring: the tab row is the only stop, as in the other tabs.
 */
import { useEffect, useRef, useState } from 'react';
import FocusButton from '../ui/FocusButton';
import { readProperty } from './engine';
import {
  closeObjects,
  dotRadius,
  project,
  momentAt,
  needsRead,
  OBJECTS_SIZE_EVENT,
  readObjects,
  type Moment,
  type ObjectWindow,
} from './objectWindow';

type State =
  | { kind: 'reading' }
  | { kind: 'cannot' }
  | { kind: 'failed'; error: string }
  | { kind: 'ready'; window: ObjectWindow };

/** How often mpv is asked where the playhead is; the clock fills in between. */
const ASK_EVERY_MS = 500;

export default function SoundObjects() {
  const [state, setState] = useState<State>({ kind: 'reading' });
  const [moment, setMoment] = useState<Moment | null>(null);
  // Larger: the tab grows up over the picture, with the flat views beside.
  const [big, setBig] = useState(false);
  useEffect(() => {
    const flip = () => setBig((b) => !b);
    window.addEventListener(OBJECTS_SIZE_EVENT, flip);
    return () => window.removeEventListener(OBJECTS_SIZE_EVENT, flip);
  }, []);
  const have = useRef<ObjectWindow | null>(null);

  useEffect(() => {
    let gone = false;
    let reading = false;
    // Once a film's track cannot be read, it is not asked again (another
    // track or film is).
    let givenUp: string | null = null;
    let readingFor: string | null = null;
    let clock = { t: 0, at: performance.now(), paused: true };
    let frame = 0;

    const ask = async () => {
      const [path, stream, t, paused] = await Promise.all([
        readProperty<string>('path', 'string'),
        readProperty<number>('current-tracks/audio/ff-index', 'int64'),
        readProperty<number>('time-pos', 'double'),
        readProperty<boolean>('pause', 'flag'),
      ]);
      if (gone || t === null) return;
      clock = { t, at: performance.now(), paused: paused ?? false };
      const which = `${path}|${stream}`;
      if (which !== readingFor) have.current = null;
      if (reading || which === givenUp || !needsRead(have.current, t)) return;
      if (!path || stream === null) {
        givenUp = which;
        setState({ kind: 'cannot' });
        return;
      }
      reading = true;
      readingFor = which;
      try {
        const got = await readObjects(path, stream, Math.max(0, t - 0.5));
        if (gone) return;
        if (!got) {
          givenUp = which;
          setState({ kind: 'cannot' });
          return;
        }
        have.current = got;
        setState({ kind: 'ready', window: got });
      } catch (e) {
        givenUp = which;
        if (!gone) setState({ kind: 'failed', error: String(e) });
      } finally {
        reading = false;
        // Closed while it read: the read opened the file again.
        if (gone) void closeObjects();
      }
    };

    const draw = () => {
      const t = clock.paused ? clock.t : clock.t + (performance.now() - clock.at) / 1000;
      const w = have.current;
      const m = w ? momentAt(w.moments, t) : null;
      setMoment((old) => (old === m ? old : m));
      frame = requestAnimationFrame(draw);
    };

    void ask();
    const timer = window.setInterval(() => void ask(), ASK_EVERY_MS);
    frame = requestAnimationFrame(draw);
    return () => {
      gone = true;
      window.clearInterval(timer);
      cancelAnimationFrame(frame);
      void closeObjects();
    };
  }, []);

  if (state.kind !== 'ready') {
    return (
      <div className="sw-objects-tab">
        <p className="sw-objects-say">
          {state.kind === 'reading'
            ? 'Reading where the sound objects are…'
            : state.kind === 'cannot'
              ? 'Skrin reads sound objects from Dolby TrueHD or Dolby Digital Plus in an MKV file on this computer or a mapped drive. This film is not one of those, so they cannot be shown.'
              : `The sound objects could not be read: ${state.error}`}
        </p>
      </div>
    );
  }

  const { objects, beds } = state.window;
  const sounding = moment?.p.filter((p) => p !== null).length ?? 0;
  if (objects === 0) {
    return (
      <div className="sw-objects-tab">
        <p className="sw-objects-say">
          This track carries no sound objects here: it is channels only, not Atmos. Read from the track itself.
        </p>
      </div>
    );
  }
  return (
    <div className={`sw-objects-tab ${big ? 'big' : ''}`}>
      <Room3D moment={moment} />
      {big && (
        <div className="sw-objects-flat">
          <Room view="above" moment={moment} />
          <Room view="side" moment={moment} />
        </div>
      )}
      <div className="sw-objects-say">
        <p>
          {objects} {objects === 1 ? 'object' : 'objects'}
          {beds > 0 ? ` and ${beds} fixed ${beds === 1 ? 'channel' : 'channels'}` : ''}; {sounding} sounding now.
        </p>
        <p className="sw-objects-dim">
          The room from behind your seat, the screen ahead. A dot is an object, larger when louder; its line drops to the
          floor beneath it. Read from the film's own sound, a few seconds ahead, only while this tab is open.
        </p>
        <FocusButton className="sw-objects-size" onSelect={() => setBig((b) => !b)}>
          {big ? 'Smaller (or its number again)' : 'Larger, with the room from above and the side (or its number again)'}
        </FocusButton>
      </div>
    </div>
  );
}

/**
 * The room in perspective (objectWindow.ts `project`): floor, walls and
 * ceiling as lines, the screen on the front wall, and each object as a dot
 * with a line down to its shadow on the floor, so where it is in height and
 * in depth both read at a glance. Far ones are drawn first.
 */
function Room3D({ moment }: { moment: Moment | null }) {
  const W = 160;
  const H = 100;
  const at = (x: number, y: number, z: number) => project(x, y, z, W, H);
  const line = (a: [number, number, number], b: [number, number, number], cls: string, key: string) => {
    const p = at(...a);
    const q = at(...b);
    return <line key={key} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={cls} />;
  };
  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const edges = corners.flatMap(([x, y], i) => {
    const [nx, ny] = corners[(i + 1) % 4];
    return [
      line([x, y, 0], [nx, ny, 0], 'sw-room-floor', `f${i}`),
      line([x, y, 1], [nx, ny, 1], 'sw-room-ceiling', `c${i}`),
      line([x, y, 0], [x, y, 1], 'sw-room-wall', `v${i}`),
    ];
  });
  // The floor's grid, faint, so a shadow's place can be read.
  const grid = [-0.5, 0, 0.5].flatMap((v) => [
    line([v, -1, 0], [v, 1, 0], 'sw-room-grid', `gx${v}`),
    line([-1, v, 0], [1, v, 0], 'sw-room-grid', `gy${v}`),
  ]);
  const screen = [at(-0.6, 1, 0.2), at(0.6, 1, 0.2), at(0.6, 1, 0.75), at(-0.6, 1, 0.75)];
  const seat = at(0, 0, 0);
  // The drawing fits the room's eight corners, whatever the angle.
  const box = corners.flatMap(([x, y]) => [at(x, y, 0), at(x, y, 1)]);
  // Room for the largest dot at the nearest corner, so it is never cut.
  const pad = 1 + dotRadius(0, 4.2) * Math.max(...box.map((b) => b.scale));
  const left = Math.min(...box.map((b) => b.x)) - pad;
  const top = Math.min(...box.map((b) => b.y)) - pad;
  const width = Math.max(...box.map((b) => b.x)) + pad - left;
  const height = Math.max(...box.map((b) => b.y)) + pad - top;
  const dots = (moment?.p ?? [])
    .map((p, i) => (p ? { i, p, top: at(p[0], p[1], Math.max(0, p[2])), floor: at(p[0], p[1], 0) } : null))
    .filter((d) => d !== null)
    .sort((a, b) => b.top.depth - a.top.depth);
  return (
    <figure className="sw-objects-room sw-objects-3d">
      <svg viewBox={`${left} ${top} ${width} ${height}`} role="img" aria-label="Sound objects in the room">
        {grid}
        {edges}
        <polygon points={screen.map((s) => `${s.x},${s.y}`).join(' ')} className="sw-objects-screen-3d" />
        <ellipse cx={seat.x} cy={seat.y} rx={3 * seat.scale} ry={1.4 * seat.scale} className="sw-room-seat" />
        {dots.map(({ i, p, top, floor }) => (
          <g key={i}>
            <ellipse cx={floor.x} cy={floor.y} rx={1.6 * floor.scale} ry={0.7 * floor.scale} className="sw-object-shadow" />
            <line x1={floor.x} y1={floor.y} x2={top.x} y2={top.y} className="sw-object-drop" />
            <circle
              cx={top.x}
              cy={top.y}
              r={dotRadius(p[3], 4.2) * top.scale}
              className={`sw-object-dot ${p[2] > 0.5 ? 'high' : ''}`}
            />
          </g>
        ))}
      </svg>
    </figure>
  );
}

/** The room: from above (left–right, front–back) or from the side (front–back, floor–ceiling). */
function Room({ view, moment }: { view: 'above' | 'side'; moment: Moment | null }) {
  // 0..100 across, 0..64 down; front at the top (above) or on the left (side).
  const W = 100;
  const H = 64;
  const pad = 6;
  const place = (p: NonNullable<Moment['p'][number]>): [number, number] => {
    const [x, y, z] = p;
    if (view === 'above') return [pad + ((x + 1) / 2) * (W - 2 * pad), pad + ((1 - y) / 2) * (H - 2 * pad)];
    return [pad + ((1 - y) / 2) * (W - 2 * pad), H - pad - Math.max(0, z) * (H - 2 * pad)];
  };
  return (
    <figure className="sw-objects-room">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={view === 'above' ? 'Sound objects from above' : 'Sound objects from the side'}>
        <rect x={pad / 2} y={pad / 2} width={W - pad} height={H - pad} rx="5" className="sw-room-wall" />
        {view === 'above' ? (
          <>
            <line x1={W * 0.3} y1={pad / 2} x2={W * 0.7} y2={pad / 2} className="sw-objects-screen" />
            <circle cx={W / 2} cy={H / 2} r="2.2" className="sw-room-seat" />
          </>
        ) : (
          <>
            <line x1={pad / 2} y1={H * 0.3} x2={pad / 2} y2={H - pad} className="sw-objects-screen" />
            <circle cx={W / 2} cy={H - pad - 4} r="2.2" className="sw-room-seat" />
          </>
        )}
        {moment?.p.map((p, i) => {
          if (!p) return null;
          const [cx, cy] = place(p);
          return <circle key={i} cx={cx} cy={cy} r={dotRadius(p[3])} className="sw-object-dot" />;
        })}
      </svg>
      <figcaption>{view === 'above' ? 'From above' : 'From the side'}</figcaption>
    </figure>
  );
}
