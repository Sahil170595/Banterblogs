import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ArrowRight, ArrowUpRight, ChevronRight, ExternalLink, type LucideIcon } from 'lucide-react';
import { Github, Linkedin } from '@/components/ui/brandIcons';
import { LivePulse } from '@/components/motion/LivePulse';
import { Reveal } from '@/components/motion/Reveal';
import { entranceItem } from '@/components/motion/entrance';
import { ButtonLink } from '@/components/ui/Button';
import { IntentLink } from '@/components/ui/IntentLink';
import { PROFILE_ITEMS_AFTER, ProfileLayout } from '@/components/ui/ProfileLayout';
import { Section } from '@/components/ui/Section';
import { TimelineFigure } from '@/components/ui/TimelineFigure';
import { cn } from '@/lib/cn';
import { collectionsWithProjects, projectHref, projectsIn, readProjectCatalog } from '@/lib/projects/catalog';
import { monthOf } from '@/lib/timeline';
import {
  CAREER_TIMELINE,
  EDUCATION,
  EXPERIENCE,
  SERVICE,
  HERO_HEADLINE,
  HERO_SUMMARY,
  NEXT_LINKS,
  PROFILE_CTA,
  PROFILE_LINKS,
  RESEARCH,
  SKILLS,
  WORK_TITLE,
  type EvidenceLink,
  type Experience,
  type ResearchItem,
  type WorkVisual,
} from '@/lib/work';

const METADATA_DESCRIPTION =
  'ML engineer and independent researcher · LLM serving and quantization safety, constitutional AI systems, upstream PyTorch/vLLM/Ollama/Triton fixes. A paper presented at an ICML 2026 workshop, technical reports, and two PyPI tools.';

export const metadata: Metadata = {
  alternates: { canonical: '/work' },
  title: 'Work',
  description: METADATA_DESCRIPTION,
  openGraph: {
    images: ['/opengraph-image.png'],
    title: 'Work | Chimeraforge',
    description: METADATA_DESCRIPTION,
    url: 'https://chimeraforge.vercel.app/work',
    type: 'profile',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Work | Chimeraforge',
    description: METADATA_DESCRIPTION,
  },
};

const SECTIONS = [
  { id: 'research', label: 'Research & Open Source' },
  { id: 'projects', label: 'Projects' },
  { id: 'experience', label: 'Experience' },
  { id: 'service', label: 'Service' },
  { id: 'education', label: 'Education' },
  { id: 'skills', label: 'Technical Skills' },
];
const PROJECT_CATALOG = readProjectCatalog();
const PROJECT_COLLECTIONS = collectionsWithProjects(PROJECT_CATALOG);
const LINK_ICONS: Record<string, LucideIcon> = { GitHub: Github, LinkedIn: Linkedin, ORCID: ExternalLink };
// the research rows that join the first-load entrance, after the rail
const ENTRANCE_ROWS = 2;
// bullets an entry shows before the rest fold away, so the page skims as
// headlines (it was 9,226px of bullets at 1440): a research entry already
// leads with its meta line and evidence, a role with the first two of its story
const RESEARCH_VISIBLE_BULLETS = 1;
const ROLE_VISIBLE_BULLETS = 2;
const CURRENT_ROLE = /Present$/;
// a role still running reaches the month the page was built in
const BUILT = monthOf(new Date());

const isExternal = (href: string) => /^https?:\/\//.test(href);
const ordinal = (index: number) => String(index + 1).padStart(2, '0');

/** a row's title as its link: ember with the row's hairline under the pointer (.row-link in globals.css) */
function TitleLink({ href, children }: { href: string; children: ReactNode }) {
  const external = isExternal(href);
  return (
    <IntentLink href={href} className="row-link" {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {children}{' '}
      {external ? (
        <ArrowUpRight aria-hidden="true" className="row-arrow h-4 w-4 text-muted-foreground" />
      ) : (
        <ArrowRight aria-hidden="true" data-direction="forward" className="row-arrow h-4 w-4 text-muted-foreground" />
      )}
    </IntentLink>
  );
}

const BULLET_LIST = 'max-w-[68ch] space-y-3 text-copy-16 text-prose';
// a long unbroken token (AWQ/GPTQ/…/GGUF;) breaks anywhere rather than widen a 320px page
const BULLET = 'relative pl-5 [overflow-wrap:anywhere] before:absolute before:left-0 before:top-[0.7em] before:h-1 before:w-1 before:rounded-full before:bg-foreground/30';

/**
 * An entry's bullets: the first `visible`, then the rest in one closed
 * disclosure (.more-details in globals.css), so the page skims as headlines
 * and every word stays on it, one click away. The summary names its entry
 * for assistive tech (`entry`), so eight of them never read alike.
 */
function Bullets({ items, visible, entry }: { items: string[]; visible: number; entry: string }) {
  const shown = items.slice(0, visible);
  const folded = items.slice(visible);
  return (
    <>
      <ul className={cn('mt-4', BULLET_LIST)}>
        {shown.map((bullet) => (
          <li key={bullet} className={BULLET}>
            {bullet}
          </li>
        ))}
      </ul>
      {folded.length > 0 && (
        <details className="more-details">
          <summary>
            <ChevronRight aria-hidden="true" className="more-chevron h-3.5 w-3.5" />
            <span className="more-closed">Show {folded.length} more</span>
            <span className="more-open">Show fewer</span>
            <span className="sr-only"> about {entry}</span>
          </summary>
          <ul className={cn('mt-3', BULLET_LIST)}>
            {folded.map((bullet) => (
              <li key={bullet} className={BULLET}>
                {bullet}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/**
 * A demo this site hosts, as a small picture of itself (a capture of the live
 * page, scripts/capture-work-visuals.mjs) that opens it: the archive card's
 * hover depth, the link's own label under the frame. The frame holds the
 * picture's 16:9 before the file arrives, so nothing shifts.
 */
function DemoThumbnail({ link, visual }: { link: EvidenceLink; visual: WorkVisual }) {
  return (
    <IntentLink href={link.href} className="card-depth group block rounded-xl">
      <div className="card-lift">
        <div className="card-visual aspect-video">
          {/* a plain picture: the file is already sized and encoded, and the site runs no image optimizer */}
          <picture>
            <img src={visual.src} width={visual.width} height={visual.height} alt={visual.alt} loading="lazy" decoding="async" className="block h-full w-full" />
          </picture>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-label-13 text-muted-foreground transition-colors duration-fast ease-standard group-hover:text-primary">
          {link.label}
          <ArrowRight aria-hidden="true" className="card-arrow h-3.5 w-3.5" />
        </p>
      </div>
    </IntentLink>
  );
}

function ResearchRow({ item, index }: { item: ResearchItem; index: number }) {
  const evidence = item.evidence ?? [];
  // a link with a picture of its page is drawn as that picture; the rest stay text
  const pictured = evidence.filter((link) => link.visual);
  const plain = evidence.filter((link) => !link.visual);
  return (
    <Reveal
      as="li"
      className="list-row grid gap-x-6 py-8 md:grid-cols-[2.5rem_minmax(0,1fr)]"
      {...(index < ENTRANCE_ROWS ? entranceItem(index, PROFILE_ITEMS_AFTER) : {})}
    >
      <span aria-hidden="true" className="hidden pt-1 font-mono text-label-13 text-muted-foreground md:block">
        {ordinal(index)}
      </span>
      <div className="min-w-0">
        <h3 className="text-heading-20 text-foreground">
          <TitleLink href={item.href}>{item.label}</TitleLink>
        </h3>
        {item.meta && <p className="mt-1.5 text-label-13 text-muted-foreground">{item.meta}</p>}
        <Bullets items={item.bullets} visible={RESEARCH_VISIBLE_BULLETS} entry={item.label} />
        {pictured.length > 0 && (
          // not a list: the row's lists are its bullets
          <div className="mt-5 grid max-w-2xl grid-cols-2 gap-4 sm:grid-cols-4">
            {pictured.map((link) => (
              <DemoThumbnail key={link.href} link={link} visual={link.visual!} />
            ))}
          </div>
        )}
        {plain.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-x-1 gap-y-1">
            <span className="mr-2 text-label-12-mono text-muted-foreground/80">Evidence</span>
            {plain.map((link) => (
              <ButtonLink
                key={link.href}
                href={link.href}
                variant="ghost"
                size="sm"
                iconEnd={<ArrowUpRight className="h-3.5 w-3.5" />}
                className="px-2 py-1 text-left"
              >
                {link.label}
              </ButtonLink>
            ))}
          </div>
        )}
      </div>
    </Reveal>
  );
}

function RoleRow({ job }: { job: Experience }) {
  return (
    <Reveal as="li" className="list-row grid gap-x-8 gap-y-2 py-8 md:grid-cols-[9.5rem_minmax(0,1fr)]">
      <p className="pt-1 text-label-13 text-muted-foreground">{CURRENT_ROLE.test(job.dates) ? <LivePulse label={job.dates} /> : job.dates}</p>
      <div className="min-w-0">
        <h3 className="text-heading-20 text-foreground">{job.role}</h3>
        <p className="mt-1 text-copy-16 text-muted-foreground">
          {job.href ? (
            <a
              href={job.href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-foreground underline decoration-foreground/35 underline-offset-4 transition-colors duration-fast ease-standard hover:decoration-primary"
            >
              {job.company}
            </a>
          ) : (
            job.company
          )}{' '}
          · {job.location}
        </p>
        <Bullets items={job.bullets} visible={ROLE_VISIBLE_BULLETS} entry={`${job.role}, ${job.company}`} />
      </div>
    </Reveal>
  );
}

export default function WorkPage() {
  return (
    <ProfileLayout
      eyebrow="Work"
      title={WORK_TITLE}
      subtitle={HERO_HEADLINE}
      lede={HERO_SUMMARY}
      sections={SECTIONS}
      figure={
        <Reveal className="mt-10">
          <TimelineFigure {...CAREER_TIMELINE} now={BUILT} />
        </Reveal>
      }
      identity={
        // the one call to action, then the profiles as quiet links
        <div>
          <ButtonLink intent href={PROFILE_CTA.href} variant="primary" iconEnd={<ArrowRight className="h-4 w-4" />}>
            {PROFILE_CTA.label}
          </ButtonLink>
          <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
            {PROFILE_LINKS.map((link) => {
              const Icon = LINK_ICONS[link.label];
              return (
                <li key={link.href}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-7 items-center gap-1.5 text-copy-14 text-muted-foreground transition-colors duration-fast ease-standard hover:text-foreground"
                  >
                    {Icon && <Icon aria-hidden="true" className="h-4 w-4" />}
                    {link.label}
                    <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      }
    >
      <div className="mt-14 md:mt-20">
        <Section id="research" title="Research & Open Source">
          <ul>
            {RESEARCH.map((item, index) => (
              <ResearchRow key={item.href} item={item} index={index} />
            ))}
          </ul>
        </Section>

        <Section id="projects" title="Projects" description="Interactive builds, each running live on its own page.">
          <ul>
            {PROJECT_COLLECTIONS.map((collection) => (
              <Reveal
                as="li"
                key={collection.key}
                className="list-row grid gap-x-8 gap-y-3 py-6 md:grid-cols-[9.5rem_minmax(0,1fr)]"
              >
                <p className="pt-1 text-label-13">
                  <IntentLink href={`/projects/${collection.key}`} className="text-muted-foreground transition-colors duration-fast ease-standard hover:text-foreground">
                    {collection.label}
                  </IntentLink>
                </p>
                <ul className="grid min-w-0 gap-5">
                  {projectsIn(PROJECT_CATALOG, collection.key).map((project) => (
                    <li key={project.slug}>
                      <h3 className="text-heading-20">
                        <IntentLink href={projectHref(project)} className="text-foreground transition-colors duration-fast ease-standard hover:text-primary">
                          {project.title}
                        </IntentLink>
                      </h3>
                      <p className="mt-1 text-copy-16 text-prose">{project.summary}</p>
                    </li>
                  ))}
                </ul>
              </Reveal>
            ))}
          </ul>
          <IntentLink
            href="/projects"
            className="mt-4 inline-flex min-h-7 items-center gap-1.5 text-copy-14 text-muted-foreground transition-colors duration-fast ease-standard hover:text-foreground"
          >
            All projects
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
          </IntentLink>
        </Section>

        <Section id="experience" title="Experience">
          <ul>
            {EXPERIENCE.map((job) => (
              <RoleRow key={`${job.company}-${job.dates}`} job={job} />
            ))}
          </ul>
        </Section>

        <Section id="service" title="Service">
          <ul>
            {SERVICE.map((service) => (
              <Reveal
                as="li"
                key={service.role}
                className="list-row grid gap-x-8 gap-y-2 py-6 md:grid-cols-[9.5rem_minmax(0,1fr)]"
              >
                <p className="pt-1 text-label-13 text-muted-foreground">{service.dates}</p>
                <div className="min-w-0">
                  <h3 className="text-heading-20 text-foreground">{service.role}</h3>
                  <p className="mt-2 text-copy-16 text-prose">{service.detail}</p>
                </div>
              </Reveal>
            ))}
          </ul>
        </Section>

        <Section id="education" title="Education">
          <ul className="grid gap-x-8 md:grid-cols-2">
            {EDUCATION.map((edu) => (
              <Reveal as="li" key={edu.school} className="list-row py-6">
                <h3 className="text-heading-20 text-foreground">{edu.school}</h3>
                <p className="mt-1 text-label-13 text-muted-foreground">{edu.location}</p>
                <p className="mt-3 text-copy-16 text-prose">{edu.degree}</p>
                <p className="mt-2 flex items-center justify-between gap-4 text-label-13 text-muted-foreground">
                  <span>{edu.detail}</span>
                  <span>{edu.dates}</span>
                </p>
              </Reveal>
            ))}
          </ul>
        </Section>

        <Section id="skills" title="Technical Skills">
          <dl>
            {SKILLS.map((skill) => (
              <Reveal key={skill.label} className="list-row grid gap-1 py-5 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-8">
                <dt className="text-copy-16 font-semibold text-foreground">{skill.label}</dt>
                <dd className="text-copy-16 text-prose">{skill.items}</dd>
              </Reveal>
            ))}
          </dl>
        </Section>

        <div className="page-section flex flex-wrap gap-3">
          {NEXT_LINKS.map((link, index) => (
            <ButtonLink
              key={link.href}
              intent
              href={link.href}
              variant={index === 0 ? 'primary' : 'secondary'}
              iconEnd={index === 0 ? <ArrowRight className="h-4 w-4" /> : undefined}
            >
              {link.label}
            </ButtonLink>
          ))}
        </div>
      </div>
    </ProfileLayout>
  );
}
