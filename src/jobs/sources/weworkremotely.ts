/**
 * We Work Remotely: its public RSS feed with the newest remote jobs of all categories, which the board offers for
 * reuse with a link back. A feed cannot be searched, so ranking is left to the scorer. The feed is small and simple
 * enough to read without an XML parser, which also keeps this adapter independent of the browser.
 */
import type { Job } from '../../model/types';
import { decodeEntities, htmlToText } from '../html';
import { isoDate, type JobSource } from './source';

const field = (item: string, name: string): string => {
  const text = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(item)?.[1] ?? '';
  const cdata = /^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/.exec(text)?.[1];
  return (cdata ?? decodeEntities(text)).trim();
};

/** "🇩🇪 Germany, and 🇫🇷 France" -> "Germany, France" */
const countries = (text: string): string =>
  text
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')
    .replace(/,?\s+and\s+(?=[^,]*$)/, ', ')
    .replace(/\s*,\s*/g, ', ')
    .trim();

export class WeWorkRemotelySource implements JobSource {
  readonly info = {
    id: 'weworkremotely',
    name: 'We Work Remotely',
    homepage: 'https://weworkremotely.com',
    description: 'Remote jobs worldwide, the newest 100',
    cacheMs: 2 * 3_600_000,
  } as const;

  urls(): string[] {
    return ['https://weworkremotely.com/remote-jobs.rss'];
  }

  parse(body: unknown): Job[] {
    if (typeof body !== 'string') return [];
    return [...body.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, item = '']): Job[] => {
      const url = field(item, 'link') || field(item, 'guid');
      // "Company: Job title"
      const [, company = '', title = ''] = /^(.*?):\s+([\s\S]+)$/.exec(field(item, 'title')) ?? [];
      if (!url || !title) return [];
      const region = field(item, 'region');
      const postedAt = isoDate(field(item, 'pubDate'));
      const expiresAt = isoDate(field(item, 'expires_at'));
      const jobType = field(item, 'type').toLowerCase();
      return [
        {
          id: `weworkremotely:${new URL(url, this.info.homepage).pathname.split('/').pop() ?? url}`,
          source: 'weworkremotely',
          title: decodeEntities(title),
          company: decodeEntities(company),
          url,
          // "Anywhere in the World" still comes with the list of countries that may apply: the list decides.
          location: countries(field(item, 'country')) || region || 'Remote',
          remote: true,
          description: htmlToText(field(item, 'description')),
          tags: field(item, 'skills')
            .replace(/,?\s+and\s+(?=[^,]*$)/, ', ')
            .split(',')
            .map((tag) => tag.trim())
            .filter(Boolean),
          ...(postedAt ? { postedAt } : {}),
          ...(expiresAt ? { expiresAt } : {}),
          ...(jobType ? { jobType } : {}),
        },
      ];
    });
  }
}
