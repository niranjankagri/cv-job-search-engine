/**
 * Factory for the job board adapters: the rest of the app asks for sources by id and never imports an adapter
 * class. Adding a board = one adapter file + one line here.
 */
import type { BoardId, SourceId } from '../model/types';
import { AdzunaSource } from './sources/adzuna';
import { ARBEITNOW_UK, ArbeitnowSource } from './sources/arbeitnow';
import { COMPANY_PLATFORMS } from './sources/company-boards';
import { HimalayasSource } from './sources/himalayas';
import { JobicySource } from './sources/jobicy';
import { PlatsbankenSource } from './sources/platsbanken';
import { RemoteJobsSource } from './sources/remotejobs';
import { RemoteOkSource } from './sources/remoteok';
import { RemotiveSource } from './sources/remotive';
import type { ServerInfo } from './relay';
import type { JobSource, SourceInfo } from './sources/source';
import { WorkingNomadsSource } from './sources/workingnomads';
import { WeWorkRemotelySource } from './sources/weworkremotely';

const CONSTRUCTORS: Readonly<Record<BoardId, () => JobSource>> = {
  remotive: () => new RemotiveSource(),
  jobicy: () => new JobicySource(),
  remoteok: () => new RemoteOkSource(),
  remotejobs: () => new RemoteJobsSource(),
  weworkremotely: () => new WeWorkRemotelySource(),
  arbeitnow: () => new ArbeitnowSource(),
  'arbeitnow-uk': () => new ArbeitnowSource(ARBEITNOW_UK),
  platsbanken: () => new PlatsbankenSource(),
  himalayas: () => new HimalayasSource(),
  workingnomads: () => new WorkingNomadsSource(),
  adzuna: () => new AdzunaSource(),
};

export const SOURCE_IDS = Object.keys(CONSTRUCTORS) as BoardId[];

export function createSource(id: BoardId): JobSource {
  return CONSTRUCTORS[id]();
}

export function createSources(ids: readonly BoardId[] = SOURCE_IDS): JobSource[] {
  return ids.map(createSource);
}

export const SOURCE_INFO: readonly (SourceInfo & { readonly id: BoardId })[] = SOURCE_IDS.map((id) => ({
  ...createSource(id).info,
  id,
}));

/** Whether a board or company system can be asked: some need the app's server, or a key on it. */
export const isAvailable = ({ needs }: Pick<SourceInfo, 'needs'>, server: ServerInfo | undefined): boolean =>
  !needs || (!!server && (needs === 'server' || server.adzuna));

/** Name and homepage of any source a job can come from. */
export function sourceInfo(id: SourceId): Pick<SourceInfo, 'name' | 'homepage'> {
  if (id === 'manual') return { name: 'the original page', homepage: '' };
  const info =
    SOURCE_INFO.find((s) => s.id === id) ?? (id in COMPANY_PLATFORMS ? COMPANY_PLATFORMS[id as 'ashby'] : undefined);
  if (!info) throw new Error(`Unknown job source: ${id}`);
  return info;
}
