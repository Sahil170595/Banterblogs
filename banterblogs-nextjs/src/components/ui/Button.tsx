import type { ButtonHTMLAttributes, ReactNode } from 'react';
import Link from 'next/link';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';
import { IntentLink } from './IntentLink';

export const BUTTON_VARIANTS = ['primary', 'secondary', 'ghost'] as const;
export const BUTTON_SIZES = ['sm', 'md'] as const;

// A pill that settles on press (.pressable in globals.css). Ember is spent
// only on primary; secondary is a hairline; ghost is text until hovered.
// `relative` keeps it above a card's stretched link. A label longer than its
// container wraps inside the pill (a height floor, not a fixed height) rather
// than widening the page.
const button = cva(
  'pressable relative inline-flex max-w-full items-center justify-center rounded-full text-center font-medium disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
        secondary: 'border border-border text-foreground hover:border-foreground/30 hover:bg-foreground/5',
        ghost: 'text-muted-foreground hover:bg-foreground/10 hover:text-foreground',
      },
      // the padding keeps a one-line pill, hairline included, inside its
      // floor (28px, 36px), so only a wrapped label grows it
      size: {
        sm: 'min-h-7 gap-1.5 px-3 py-0.5 text-label-13',
        md: 'min-h-9 gap-2 px-4 py-1 text-copy-14',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

type ButtonStyle = VariantProps<typeof button>;

interface Slots {
  /** leading icon */
  icon?: ReactNode;
  /** trailing icon */
  iconEnd?: ReactNode;
  children: ReactNode;
}

function Content({ icon, iconEnd, children }: Slots) {
  return (
    <>
      {icon && (
        <span aria-hidden="true" className="inline-flex shrink-0">
          {icon}
        </span>
      )}
      {children}
      {iconEnd && (
        <span aria-hidden="true" className="inline-flex shrink-0">
          {iconEnd}
        </span>
      )}
    </>
  );
}

export type ButtonProps = ButtonStyle & Slots & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>;

export function Button({ variant, size, icon, iconEnd, className, type = 'button', children, ...rest }: ButtonProps) {
  return (
    <button type={type} className={cn(button({ variant, size }), className)} {...rest}>
      <Content icon={icon} iconEnd={iconEnd}>
        {children}
      </Content>
    </button>
  );
}

export interface ButtonLinkProps extends ButtonStyle, Slots {
  href: string;
  /**
   * an in-site page prefetches on intent (IntentLink, the default), not when
   * the button comes into view; false prefetches it on sight
   */
  intent?: boolean;
  className?: string;
  'aria-label'?: string;
}

const isExternal = (href: string) => /^https?:\/\//.test(href);
// a file served from public/, not a page: never routed or prefetched
const isFile = (href: string) => /\.(?:pdf|webp|png|jpe?g|avif)$/i.test(href);

/**
 * A Button that navigates: inside the site an IntentLink, which prefetches on
 * intent rather than on sight; outside it, or to a file such as a PDF or an
 * image, a plain link in a new tab.
 */
export function ButtonLink({ href, variant, size, icon, iconEnd, className, intent = true, children, ...rest }: ButtonLinkProps) {
  const content = (
    <Content icon={icon} iconEnd={iconEnd}>
      {children}
    </Content>
  );
  const classes = cn(button({ variant, size }), className);
  if (isExternal(href) || isFile(href)) {
    return (
      <a href={href} className={classes} target="_blank" rel="noopener noreferrer" {...rest}>
        {content}
      </a>
    );
  }
  if (!intent) {
    return (
      <Link href={href} className={classes} {...rest}>
        {content}
      </Link>
    );
  }
  return (
    <IntentLink href={href} className={classes} {...rest}>
      {content}
    </IntentLink>
  );
}
