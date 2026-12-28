/** The weekly live test of the company pages must fail when a board is broken: checked here without the internet. */
import { describe, expect, it } from 'vitest';
import { COMPANY_PLATFORMS, CompanyBoardSource } from '../../src/jobs/sources/company-boards';
import type { CompanyPlatform } from '../../src/model/types';
import { expectReadableCompanyPage } from '../live/company-contract';

const platforms = (Object.keys(COMPANY_PLATFORMS) as CompanyPlatform[]).filter((p) => !COMPANY_PLATFORMS[p].needs);

const answering =
  (body: unknown, status = 200, cors: Record<string, string> = { 'access-control-allow-origin': '*' }): typeof fetch =>
  () =>
    Promise.resolve(Response.json(body, { status, headers: cors }));

describe.each(platforms)('live contract of %s', (platform) => {
  const source = new CompanyBoardSource({ platform, company: 'acme' });

  it('fails for HTTP 500, also with a JSON body and open CORS', async () => {
    await expect(expectReadableCompanyPage(source, answering({ error: 'down' }, 500))).rejects.toThrow(/500/);
  });

  it('fails for an answer without a readable job', async () => {
    await expect(expectReadableCompanyPage(source, answering({ renamed: [{ id: 1 }] }))).rejects.toThrow(
      /greater than 0/,
    );
  });
});

describe('live contract of a company page', () => {
  const source = new CompanyBoardSource({ platform: 'greenhouse', company: 'acme' });
  const page = (content: string) => ({
    jobs: [{ id: 1, title: 'Tester', absolute_url: 'https://example.com/1', content }],
  });
  const long = 'Write and run automated tests for our web shop, together with the developers.';

  it('passes for a page with a complete job', async () => {
    await expect(expectReadableCompanyPage(source, answering(page(long)))).resolves.toBeUndefined();
  });

  it('fails when browsers may not read the answer', async () => {
    await expect(expectReadableCompanyPage(source, answering(page(long), 200, {}))).rejects.toThrow();
  });

  it('fails for a job without a description', async () => {
    await expect(expectReadableCompanyPage(source, answering(page('')))).rejects.toThrow(/greater than 50/);
  });
});
