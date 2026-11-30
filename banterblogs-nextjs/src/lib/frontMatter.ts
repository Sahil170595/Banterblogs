import matter from 'gray-matter';

// gray-matter runs ---js and ---javascript front matter through eval. The
// posts are synced in from other repositories and parsed at build, so a
// script there would run on the build machine; no post needs one.
const refuseScript = {
  parse(): never {
    throw new Error('Script front matter is not allowed: use YAML.');
  },
};
const ENGINES = { js: refuseScript, javascript: refuseScript };

/** A markdown file's YAML front matter and the body after it. */
export function parseFrontMatter(source: string): { content: string; data: Record<string, unknown> } {
  const { content, data } = matter(source, { engines: ENGINES });
  return { content, data };
}
