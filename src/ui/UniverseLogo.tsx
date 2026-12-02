import './universes.css';
import { reportBrokenLogo } from '../universes/logos';

/**
 * The universe's logo in the reference tile (size defined in universes.css,
 * `.universe-logo`): card poster height x Marvel logo aspect ratio.
 *
 * Rule for every universe: all logos get this same tile size. A logo with the
 * reference ratio (Marvel's) fills it exactly; any other shape is placed in it
 * with `object-fit: contain` and the leftover space is filled with the logo's
 * background colour (`logoBackground` in the preset). Never cropped or stretched.
 */
export default function UniverseLogo({
  logo,
  background,
  name,
}: {
  logo: string;
  background?: string;
  name: string;
}) {
  return (
    <div className="universe-logo" style={background ? { background } : undefined}>
      <img src={logo} alt={name} draggable={false} onError={() => reportBrokenLogo(logo)} />
    </div>
  );
}
