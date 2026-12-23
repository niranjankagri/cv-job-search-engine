/**
 * Companies known to hire for remote work whose career pages can be searched from here (checked 23 Dec 2026: each had
 * open jobs in its public API). Only suggestions: none is searched until the user adds it, and any other company on
 * the same hiring systems can be added by the address of its career page.
 */
import type { CompanyBoard } from '../model/types';

export interface KnownCompany extends CompanyBoard {
  readonly name: string;
}

const on =
  (platform: CompanyBoard['platform']) =>
  (name: string, company = name.toLowerCase()): KnownCompany => ({ platform, name, company });
const [greenhouse, ashby, lever] = [on('greenhouse'), on('ashby'), on('lever')];

export const KNOWN_COMPANIES: readonly KnownCompany[] = [
  ashby('Appcues'),
  greenhouse('Block (Cash App)', 'block'),
  greenhouse('Bold'),
  ashby('Buffer'),
  greenhouse('Canonical'),
  greenhouse('Cloudbeds'),
  greenhouse('Cloudflare'),
  ashby('Constructor'),
  ashby('Contra'),
  greenhouse('DigitalOcean', 'digitalocean98'),
  ashby('Docker'),
  ashby('DuckDuckGo', 'duck-duck-go'),
  greenhouse('Faire'),
  greenhouse('GitLab'),
  ashby('Hims & Hers', 'hims-and-hers'),
  ashby('LogicGate'),
  lever('LumApps (Beekeeper)', 'lumapps'),
  ashby('Patreon'),
  greenhouse('Upstart'),
  greenhouse('Upwork'),
  greenhouse('UserGems'),
  lever('Very Good Security', 'verygoodsecurity'),
  greenhouse('Workera'),
  greenhouse('Xapo Bank', 'xapo61'),
];

export const companyKey = ({ platform, company }: CompanyBoard): string => `${platform}:${company.toLowerCase()}`;

/** The name people know; for a company that is not in the list, its key in words. */
export const companyName = (board: CompanyBoard): string =>
  KNOWN_COMPANIES.find((known) => companyKey(known) === companyKey(board))?.name ??
  board.company.replace(/[-_]+/g, ' ').replace(/\b\p{L}/gu, (c) => c.toUpperCase());
