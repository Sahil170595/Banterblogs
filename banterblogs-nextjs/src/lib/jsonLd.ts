const LESS_THAN = /</g;
// JSON's own escape for "<": the data parses the same, and no "</script>" can form
const ESCAPED_LESS_THAN = '\\u003c';

/** JSON-LD as the text of an inline <script type="application/ld+json">. */
export function jsonLdMarkup(data: unknown): string {
  return JSON.stringify(data).replace(LESS_THAN, ESCAPED_LESS_THAN);
}
