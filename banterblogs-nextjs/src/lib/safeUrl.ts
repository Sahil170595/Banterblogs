const SAFE_PROTOCOLS = new Set(['http', 'https', 'mailto']);
const PATH_START = /[/?#]/;

/**
 * Whether a link or image address stays on the web, in mail, or on this
 * site. Anything before a colon that comes ahead of the path counts as a
 * scheme, so an encoded or oddly cased "javascript:" does not pass as a
 * relative address.
 */
export function isSafeUrl(url: string): boolean {
  const colon = url.indexOf(':');
  if (colon < 0) return true;
  const pathStart = url.search(PATH_START);
  if (pathStart >= 0 && pathStart < colon) return true;
  return SAFE_PROTOCOLS.has(url.slice(0, colon).toLowerCase());
}
