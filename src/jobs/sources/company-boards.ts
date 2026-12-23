/**
 * Career pages of single companies, for the companies the user names. Hiring systems host the career pages of thousands
 * of employers and publish each one's open jobs. Greenhouse, Ashby, Lever, Recruitee and Workable may be called by a web
 * page (checked 23 Dec 2026); SmartRecruiters and Workday only through the app's server. They have no search across
 * companies, so the user adds the ones they care about.
 */
import type { CompanyBoard, CompanyPlatform, Job } from '../../model/types';
import { companyName } from '../company-catalog';
import { decodeEntities, htmlToText } from '../html';
import {
  isObject,
  isoDate,
  num,
  salaryText,
  str,
  strings,
  type Json,
  type JobSource,
  type SearchQuery,
  type SourceInfo,
} from './source';

const HOUR = 3_600_000;

interface Platform {
  readonly name: string;
  readonly homepage: string;
  /** Reads the company's key from the address of its career page (several groups are joined with dots). */
  readonly address: RegExp;
  readonly api: (company: string, term: string) => string;
  readonly needs?: 'server';
  /** Field that holds the jobs; undefined when the answer is the list itself. */
  readonly list?: string;
  readonly job: (item: Json, company: string) => Omit<Job, 'id' | 'source'> & { readonly key: string };
}

const optional = <K extends string>(key: K, value: string | undefined) =>
  (value ? { [key]: value } : {}) as Partial<Record<K, string>>;

const asObject = (value: unknown): Json => (isObject(value) ? value : {});

export const COMPANY_PLATFORMS: Readonly<Record<CompanyPlatform, Platform>> = {
  greenhouse: {
    name: 'Greenhouse',
    homepage: 'https://www.greenhouse.com',
    address: /(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board\?for=)?([\w-]+)/i,
    api: (company) => `https://boards-api.greenhouse.io/v1/boards/${company}/jobs?content=true`,
    list: 'jobs',
    job: (item, company) => {
      const location = isObject(item.location) ? str(item.location, 'name') : '';
      return {
        key: str(item, 'id'),
        title: decodeEntities(str(item, 'title')),
        company: str(item, 'company_name') || company,
        url: str(item, 'absolute_url'),
        location,
        remote: /\bremote\b/i.test(location),
        description: htmlToText(str(item, 'content')),
        tags: [],
        ...optional('postedAt', isoDate(str(item, 'first_published') || str(item, 'updated_at'))),
        ...optional('expiresAt', isoDate(str(item, 'application_deadline'))),
      };
    },
  },
  ashby: {
    name: 'Ashby',
    homepage: 'https://www.ashbyhq.com',
    address: /jobs\.ashbyhq\.com\/([\w.%-]+)/i,
    api: (company) => `https://api.ashbyhq.com/posting-api/job-board/${company}?includeCompensation=true`,
    list: 'jobs',
    job: (item, company) => {
      const type = str(item, 'workplaceType').toLowerCase();
      const pay = isObject(item.compensation) ? str(item.compensation, 'scrapeableCompensationSalarySummary') : '';
      return {
        key: str(item, 'id'),
        title: str(item, 'title'),
        company: company,
        url: str(item, 'jobUrl'),
        location: str(item, 'location'),
        remote: item.isRemote === true && type !== 'hybrid' && type !== 'onsite',
        ...(type === 'hybrid' || type === 'remote' || type === 'onsite' ? { arrangement: type } : {}),
        description: str(item, 'descriptionPlain') || htmlToText(str(item, 'descriptionHtml')),
        tags: [str(item, 'department')].filter(Boolean),
        ...optional('postedAt', isoDate(str(item, 'publishedAt'))),
        ...optional('salary', pay),
        ...optional(
          'jobType',
          str(item, 'employmentType')
            .replace(/([a-z])([A-Z])/g, '$1 $2')
            .toLowerCase(),
        ),
      };
    },
  },
  lever: {
    name: 'Lever',
    homepage: 'https://www.lever.co',
    address: /jobs\.lever\.co\/([\w-]+)/i,
    api: (company) => `https://api.lever.co/v0/postings/${company}?mode=json`,
    job: (item, company) => {
      const about = asObject(item.categories);
      const pay = asObject(item.salaryRange);
      const type = str(item, 'workplaceType').replace('-', '');
      const lists = Array.isArray(item.lists) ? item.lists.filter(isObject) : [];
      const sections = lists.map((list) => `${str(list, 'text')}:\n${htmlToText(`<ul>${str(list, 'content')}</ul>`)}`);
      const created = num(item, 'createdAt');
      return {
        key: str(item, 'id'),
        title: str(item, 'text'),
        company,
        url: str(item, 'hostedUrl'),
        location: str(about, 'location'),
        remote: type === 'remote',
        ...(type === 'hybrid' || type === 'remote' || type === 'onsite' ? { arrangement: type } : {}),
        description: [
          str(item, 'descriptionPlain') || htmlToText(str(item, 'description')),
          ...sections,
          str(item, 'additionalPlain'),
        ]
          .filter(Boolean)
          .join('\n\n'),
        tags: [str(about, 'department'), str(about, 'team')].filter(Boolean),
        ...optional('countryHint', str(item, 'country')),
        ...optional('postedAt', isoDate(created && created / 1000)),
        ...optional('jobType', str(about, 'commitment').toLowerCase()),
        ...optional(
          'salary',
          salaryText(
            num(pay, 'min'),
            num(pay, 'max'),
            str(pay, 'currency'),
            str(pay, 'interval').replace(/^per-|-salary$|-wage$/g, ''),
          ),
        ),
      };
    },
  },
  recruitee: {
    name: 'Recruitee',
    homepage: 'https://recruitee.com',
    address: /([\w-]+)\.recruitee\.com/i,
    api: (company) => `https://${company}.recruitee.com/api/offers/`,
    list: 'offers',
    job: (item, company) => {
      const pay = isObject(item.salary) ? item.salary : {};
      const arrangement = item.hybrid === true ? 'hybrid' : item.remote === true ? 'remote' : 'onsite';
      return {
        key: str(item, 'guid') || str(item, 'id'),
        title: str(item, 'title'),
        company: str(item, 'company_name') || company,
        url: str(item, 'careers_url'),
        location: str(item, 'location') || str(item, 'country'),
        remote: arrangement === 'remote',
        arrangement,
        description: htmlToText(`${str(item, 'description')}\n<h3>Requirements</h3>\n${str(item, 'requirements')}`),
        tags: [str(item, 'department')].filter(Boolean),
        ...optional('countryHint', str(item, 'country_code')),
        ...optional('postedAt', isoDate(str(item, 'published_at').replace(' UTC', 'Z').replace(' ', 'T'))),
        ...optional('salary', salaryText(num(pay, 'min'), num(pay, 'max'), str(pay, 'currency'), str(pay, 'period'))),
      };
    },
  },
  workable: {
    name: 'Workable',
    homepage: 'https://www.workable.com',
    address: /apply\.workable\.com\/(?!api\/|j\/)([\w-]+)/i,
    api: (company) => `https://apply.workable.com/api/v1/widget/accounts/${company}?details=true`,
    list: 'jobs',
    job: (item, company) => ({
      key: str(item, 'shortcode'),
      title: str(item, 'title'),
      company,
      url: str(item, 'url'),
      location: [str(item, 'city'), str(item, 'state'), str(item, 'country')].filter(Boolean).join(', '),
      remote: item.telecommuting === true,
      description: htmlToText(str(item, 'description')),
      tags: [str(item, 'department'), str(item, 'function')].filter(Boolean),
      ...optional('postedAt', isoDate(str(item, 'published_on'))),
      ...optional('jobType', str(item, 'employment_type').toLowerCase()),
    }),
  },
  smartrecruiters: {
    name: 'SmartRecruiters',
    homepage: 'https://www.smartrecruiters.com',
    address: /(?:jobs|careers)\.smartrecruiters\.com\/([\w-]+)/i,
    needs: 'server',
    // The server follows up with each posting, because this list has no descriptions.
    api: (company, term) =>
      `https://api.smartrecruiters.com/v1/companies/${company}/postings?${new URLSearchParams({ q: term })}`,
    list: 'content',
    job: (item, company) => {
      const place = asObject(item.location);
      const sections = asObject(asObject(item.jobAd).sections);
      const arrangement = place.hybrid === true ? 'hybrid' : place.remote === true ? 'remote' : 'onsite';
      return {
        key: str(item, 'id'),
        title: str(item, 'name'),
        company: str(asObject(item.company), 'name') || company,
        url: str(item, 'postingUrl') || str(item, 'applyUrl'),
        location: str(place, 'fullLocation') || [str(place, 'city'), str(place, 'region')].filter(Boolean).join(', '),
        remote: arrangement === 'remote',
        arrangement,
        description: ['jobDescription', 'qualifications', 'additionalInformation', 'companyDescription']
          .map((name) => asObject(sections[name]))
          .filter((section) => str(section, 'text'))
          .map((section) => `${str(section, 'title')}:\n${htmlToText(str(section, 'text'))}`)
          .join('\n\n'),
        tags: [str(asObject(item.function), 'label')].filter(Boolean),
        ...optional('countryHint', str(place, 'country').toUpperCase()),
        ...optional('postedAt', isoDate(str(item, 'releasedDate'))),
        ...optional('jobType', str(asObject(item.typeOfEmployment), 'label').toLowerCase()),
      };
    },
  },
  workday: {
    name: 'Workday',
    homepage: 'https://www.workday.com',
    address: /([\w-]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[a-z]{2}\/)?([\w-]+)/i,
    needs: 'server',
    // "workiva.wd503.careers": the company, the data centre and the career site. The server adds each posting's text.
    api: (company, term) => {
      const [tenant = '', centre = '', site = ''] = company.split('.');
      const search = new URLSearchParams({ searchText: term });
      return `https://${tenant}.${centre}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs?${search}`;
    },
    list: 'jobs',
    job: (item, company) => {
      const location = str(item, 'location');
      const country = asObject(asObject(item.jobRequisitionLocation).country);
      const type = str(item, 'remoteType');
      return {
        key: str(item, 'jobReqId') || str(item, 'id'),
        title: str(item, 'title'),
        company,
        url: str(item, 'externalUrl'),
        location: [location, ...strings(item, 'additionalLocations')].join('; '),
        remote: /remote/i.test(`${location} ${type}`) && !/hybrid/i.test(type),
        ...(/hybrid/i.test(type) ? { arrangement: 'hybrid' as const } : {}),
        description: htmlToText(str(item, 'jobDescription')),
        tags: [],
        ...optional('countryHint', str(country, 'alpha2Code')),
        ...optional('postedAt', isoDate(str(item, 'startDate'))),
        ...optional('expiresAt', isoDate(str(item, 'endDate'))),
        ...optional('jobType', str(item, 'timeType').toLowerCase()),
      };
    },
  },
};

export class CompanyBoardSource implements JobSource {
  readonly info: SourceInfo;
  private readonly platform: Platform;

  constructor(private readonly board: CompanyBoard) {
    this.platform = COMPANY_PLATFORMS[board.platform];
    this.info = {
      id: board.platform,
      name: `${companyName(board)} (${this.platform.name})`,
      homepage: this.platform.homepage,
      description: 'Career page of one company',
      cacheMs: 3 * HOUR,
      ...(this.platform.needs ? { needs: this.platform.needs } : {}),
    };
  }

  urls(query?: SearchQuery): string[] {
    return [this.platform.api(this.board.company, query?.terms[0] ?? '')];
  }

  parse(body: unknown): Job[] {
    const { list } = this.platform;
    const items = list && isObject(body) ? body[list] : body;
    if (!Array.isArray(items)) return [];
    return items.filter(isObject).flatMap((item): Job[] => {
      const { key, ...job } = this.platform.job(item, companyName(this.board));
      if (!key || !job.title || !job.url) return [];
      return [{ id: `${this.board.platform}:${this.board.company}:${key}`, source: this.board.platform, ...job }];
    });
  }
}

/** "https://job-boards.greenhouse.io/gitlab" -> the board to ask; undefined for any other address. */
export function parseCompanyBoard(address: string): CompanyBoard | undefined {
  for (const platform of Object.keys(COMPANY_PLATFORMS) as CompanyPlatform[]) {
    const company = COMPANY_PLATFORMS[platform].address.exec(address.trim())?.slice(1).join('.');
    if (company && !/^(?:www|api|app|embed)$/i.test(company)) return { platform, company };
  }
  return undefined;
}
