/**
 * The stats panel's graphs (statsGraph.ts): bitrate, and an HDR film's
 * brightness against the screen's peak, over the last five minutes. Last in
 * the panel, a fixed height from the moment it opens, so no row above moves.
 * A stop for a remote's ring like each group; nothing happens on OK.
 */
import { useFocusLeaf } from '../ui/focusGroups';
import { bitrate } from './stats';
import {
  GRAPH_SAMPLES,
  brightnessGap,
  describeEvent,
  hasAny,
  latest,
  linePath,
  niceCeil,
  peakSource,
  signedTop,
  timingEvents,
  totalBps,
  type GraphSample,
} from './statsGraph';

const W = 300;
const H = 64;

interface Series {
  key: string;
  label: string;
  pick: (s: GraphSample) => number | null;
  format: (v: number) => string;
  dashed?: boolean;
}

const mbps = (v: number) => bitrate(v);
const nits = (v: number) => `${Math.round(v)} nits`;

export default function StatsGraphs({
  samples,
  only,
}: {
  samples: GraphSample[];
  /** One graph, where a tab of the wide panel shows only its own. */
  only?: 'bitrate' | 'brightness' | 'timing';
}) {
  const { ref, focused, navProps } = useFocusLeaf<HTMLElement>({});
  const bitrateSeries: Series[] = [
    { key: 'video', label: 'Video', pick: (s) => s.videoBps, format: mbps },
    { key: 'total', label: 'Video + sound', pick: totalBps, format: mbps },
  ];
  const gap = brightnessGap(samples);
  const brightnessSeries: Series[] = [
    { key: 'peak', label: 'Picture peak', pick: (s) => s.peakNits, format: nits },
    { key: 'average', label: 'Picture average', pick: (s) => s.averageNits, format: nits },
    {
      key: 'dv',
      label: 'Dolby Vision scene peak',
      pick: (s) => s.dvPeakNits,
      format: nits,
      dashed: true,
    },
    {
      key: 'hdr10plus',
      label: 'HDR10+ scene peak',
      pick: (s) => s.hdr10PlusPeakNits,
      format: nits,
      dashed: true,
    },
  ];
  const screen = latest(samples, (s) => s.screenPeak);
  return (
    <section
      ref={ref}
      {...navProps}
      className={`stats-group stats-graphs ${focused ? 'focused' : ''}`}
    >
      <h3>Over time · last 5 min</h3>
      {only === 'timing' && <TimingGraph samples={samples} />}
      {(only === undefined || only === 'bitrate') && <Graph
        title="Bitrate"
        samples={samples}
        series={bitrateSeries}
        empty={hasAny(samples, (s) => s.videoBps) ? null : 'reading… (mpv gives it after a few seconds)'}
      />}
      {(only === undefined || only === 'brightness') && <Graph
        title="Brightness"
        samples={samples}
        series={brightnessSeries}
        empty={gap}
        reference={screen?.nits ?? null}
        referenceLabel={
          screen
            ? `Screen’s peak ${nits(screen.nits)}${
                screen.corrected
                  ? ` (corrected by you${screen.reported ? `; the screen says ${nits(screen.reported)}` : ''})`
                  : ''
              }`
            : null
        }
        note={gap ? null : `Picture peak ${peakSource(samples)}`}
      />}
    </section>
  );
}

function Graph({
  title,
  samples,
  series,
  empty,
  reference = null,
  referenceLabel = null,
  note = null,
}: {
  title: string;
  samples: GraphSample[];
  series: Series[];
  /** Words instead of the graph, or null to draw it. */
  empty: string | null;
  reference?: number | null;
  referenceLabel?: string | null;
  note?: string | null;
}) {
  const shown = series.filter((s) => hasAny(samples, s.pick));
  const t1 = samples.length > 0 ? samples[samples.length - 1].t : 0;
  const t0 = t1 - GRAPH_SAMPLES;
  let max = reference ?? 0;
  for (const s of samples) for (const line of shown) max = Math.max(max, line.pick(s) ?? 0);
  const top = niceCeil(max);
  const unit = shown[0]?.format ?? ((v: number) => String(v));
  return (
    <div className="stats-graph" data-graph={title.toLowerCase()}>
      <div className="stats-graph-head">
        <span>{title}</span>
        {!empty && <span className="stats-graph-top">top {unit(top)}</span>}
      </div>
      {empty ? (
        <div className="stats-graph-empty">{empty}</div>
      ) : (
        <>
          <svg
            className="stats-graph-plot"
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={title}
          >
            {reference !== null && reference > 0 && (
              <path
                className="stats-graph-ref"
                d={linePath(
                  [
                    { t: t0, v: reference },
                    { t: t1, v: reference },
                  ],
                  t0,
                  t1,
                  top,
                  W,
                  H
                )}
              />
            )}
            {shown.map((line) => (
              <path
                key={line.key}
                className={`stats-graph-line line-${line.key} ${line.dashed ? 'dashed' : ''}`}
                d={linePath(
                  samples.map((s) => ({ t: s.t, v: line.pick(s) })),
                  t0,
                  t1,
                  top,
                  W,
                  H
                )}
              />
            ))}
          </svg>
          <div className="stats-graph-legend">
            {shown.map((line) => {
              const now = latest(samples, line.pick);
              return (
                <span key={line.key} className={`line-${line.key}`}>
                  <i aria-hidden="true" />
                  {line.label} {now === null ? '—' : line.format(now)}
                </span>
              );
            })}
            {referenceLabel && (
              <span className="line-ref">
                <i aria-hidden="true" />
                {referenceLabel}
              </span>
            )}
          </div>
          {note && <div className="stats-graph-note">{note}</div>}
        </>
      )}
    </div>
  );
}

/** Events listed under the timing graph; older ones are still counted above. */
const EVENTS_SHOWN = 3;

/**
 * A/V sync over time, centred on zero, with a mark where frames were dropped
 * (red) or shown late (amber) — mpv stats.lua's sync page, at one read a
 * second — and the last few of those in words, saying when.
 */
function TimingGraph({ samples }: { samples: GraphSample[] }) {
  const pick = (s: GraphSample) => s.avsyncMs ?? null;
  const t1 = samples.length > 0 ? samples[samples.length - 1].t : 0;
  const t0 = t1 - GRAPH_SAMPLES;
  const events = timingEvents(samples);
  if (!hasAny(samples, pick) && events.length === 0) {
    return (
      <div className="stats-graph" data-graph="timing">
        <div className="stats-graph-head">
          <span>A/V sync</span>
        </div>
        <div className="stats-graph-empty">reading…</div>
      </div>
    );
  }
  // ±20 ms at least: sound within that of the picture is not heard as off.
  const top = signedTop(samples, pick, 20);
  const x = (t: number) => ((t - t0) / (t1 - t0 || 1)) * W;
  const now = latest(samples, pick);
  return (
    <div className="stats-graph" data-graph="timing">
      <div className="stats-graph-head">
        <span>A/V sync</span>
        <span className="stats-graph-top">±{top} ms</span>
      </div>
      <svg
        className="stats-graph-plot"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="A/V sync"
      >
        <path className="stats-graph-zero" d={`M0 ${H / 2}H${W}`} />
        {events.map((e, i) => (
          <path
            key={i}
            className={`stats-graph-mark mark-${e.kind === 'dropped' || e.kind === 'late' ? e.kind : 'change'}`}
            d={`M${x(e.t).toFixed(1)} 0V${H}`}
          />
        ))}
        <path
          className="stats-graph-line line-sync"
          d={linePath(
            samples.map((s) => ({ t: s.t, v: pick(s) === null ? null : (pick(s) as number) + top })),
            t0,
            t1,
            top * 2,
            W,
            H
          )}
        />
      </svg>
      <div className="stats-graph-legend">
        <span className="line-sync">
          <i aria-hidden="true" />
          Sound vs picture {now === null ? '—' : `${now >= 0 ? '+' : ''}${now.toFixed(1)} ms`}
        </span>
        <span className="mark-dropped">
          <i aria-hidden="true" />
          Dropped
        </span>
        <span className="mark-late">
          <i aria-hidden="true" />
          Late
        </span>
        {events.some((e) => e.kind !== 'dropped' && e.kind !== 'late') && (
          <span className="mark-change">
            <i aria-hidden="true" />
            Change
          </span>
        )}
      </div>
      <div className="stats-graph-note" data-events={events.length}>
        {events.length === 0
          ? 'No frame dropped or late, and no mode, sound or step change, while this panel has been open.'
          : events
              .slice(-EVENTS_SHOWN)
              .reverse()
              .map((e) => describeEvent(e))
              .join(' · ')}
      </div>
    </div>
  );
}
