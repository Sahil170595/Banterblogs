import { describe, expect, it } from 'vitest';
import { renderMarkdownToHtml } from '../episodes';
import { parseFrontMatter } from '../frontMatter';

// Reports and episodes are markdown synced in from other repositories and
// rendered into pages. Raw HTML is already dropped; these cover what was
// not: a link's scheme, and front matter that is a script.

const html = async (markdown: string) => new DOMParser().parseFromString(await renderMarkdownToHtml(markdown), 'text/html');

describe('links and images in rendered markdown', () => {
  it('keeps web, mail, site-relative and in-page addresses', async () => {
    const doc = await html('[a](https://example.org/x) [b](http://example.org) [c](mailto:someone@example.org) [d](/reports) [e](#findings) [f](../other.md) ![g](/figure.png)');
    const hrefs = [...doc.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['https://example.org/x', 'http://example.org', 'mailto:someone@example.org', '/reports', '#findings', '../other.md']);
    expect(doc.querySelector('img')?.getAttribute('src')).toBe('/figure.png');
  });

  it.each(['javascript:alert(1)', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\tscript:alert(1)', 'vbscript:msgbox(1)', 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=='])(
    'drops the address of a link to %j, keeping its text',
    async (address) => {
      const doc = await html(`[read this](<${address}>)`);
      const link = doc.querySelector('a');
      expect(link?.textContent).toBe('read this');
      expect(link?.hasAttribute('href')).toBe(false);
    },
  );

  it('drops the source of an image that is not a web or site address', async () => {
    const doc = await html('![chart](<javascript:alert(1)>)');
    expect(doc.querySelector('img')?.hasAttribute('src')).toBe(false);
  });
});

describe('front matter', () => {
  it('reads YAML', () => {
    const { data, content } = parseFrontMatter('---\ntitle: A study\n---\nBody');
    expect(data).toEqual({ title: 'A study' });
    expect(content.trim()).toBe('Body');
  });

  // gray-matter evaluates ---js front matter with eval, at build and in CI
  it.each(['js', 'javascript'])('refuses %s front matter without running it', (language) => {
    const marker = '__frontMatterRan';
    const scope = globalThis as Record<string, unknown>;
    delete scope[marker];
    expect(() => parseFrontMatter(`---${language}\n{ title: (globalThis.${marker} = true, "x") }\n---\nBody`)).toThrow(/front matter/i);
    expect(scope[marker]).toBeUndefined();
  });
});
