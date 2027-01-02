import { ACT_NAMES } from './actCopy';
import { ActRail } from './ActRail';
import { ActSection, actHeadingId } from './ActSection';
import { ArchiveWords, CoreWords, GatewayWords, OpenWords, SystemWords } from './ActWords';
import { ACTS, type Act } from './acts';
import { filmFacts, reportAddresses } from './filmFacts';
import { FilmStage } from './FilmStage';
import { LANDING_CSS, LANDING_STYLE_HREF, LANDING_STYLE_PRECEDENCE } from './landingStylesheet';
import { MotionControl } from './MotionControl';
import { PaintAhead } from './PaintAhead';

const FACTS = filmFacts();
const ADDRESSES = reportAddresses();
const RAIL_ITEMS = ACTS.map(({ id }) => ({ id, name: ACT_NAMES[id] }));

function Words({ act }: { act: Act }) {
  const headingId = actHeadingId(act);
  switch (act.id) {
    case 'open':
      return <OpenWords headingId={headingId} />;
    case 'chimera':
      return <CoreWords headingId={headingId} />;
    case 'gateway':
      return <GatewayWords headingId={headingId} />;
    case 'this-site':
      return <ArchiveWords system={act.id} headingId={headingId} />;
    default:
      return <SystemWords system={act.id} headingId={headingId} />;
  }
}

/**
 * The landing: twelve acts of one film, served as twelve real sections. The
 * page is finished as it arrives, on stills; where the device can carry it
 * the film fades in over them and takes the words with it (FilmStage).
 */
export function LandingFilm() {
  return (
    <div className="landing" data-landing="">
      <style href={LANDING_STYLE_HREF} precedence={LANDING_STYLE_PRECEDENCE}>
        {LANDING_CSS}
      </style>
      <div className="landing-header-shade" aria-hidden="true" />
      <FilmStage facts={FACTS} addresses={ADDRESSES} />
      <PaintAhead />
      {ACTS.map((act) => (
        <ActSection key={act.id} act={act}>
          <Words act={act} />
        </ActSection>
      ))}
      <ActRail items={RAIL_ITEMS} />
      <MotionControl />
    </div>
  );
}
