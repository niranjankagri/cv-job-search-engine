/**
 * Factory for the job board adapters: the rest of the app asks for sources by id and never imports an adapter
 * class. Adding a board = one adapter file + one line here.
 */
import type { SourceId } from '../model/types';
import { ARBEITNOW_UK, ArbeitnowSource } from './sources/arbeitnow';
import { JobicySource } from './sources/jobicy';
import { PlatsbankenSource } from './sources/platsbanken';
import { RemoteJobsSource } from './sources/remotejobs';
import { RemoteOkSource } from './sources/remoteok';
import { RemotiveSource } from './sources/remotive';
import type { JobSource, SourceInfo } from './sources/source';

const CONSTRUCTORS: Readonly<Record<SourceId, () => JobSource>> = {
  remotive: () => new RemotiveSource(),
  jobicy: () => new JobicySource(),
  remoteok: () => new RemoteOkSource(),
  remotejobs: () => new RemoteJobsSource(),
  arbeitnow: () => new ArbeitnowSource(),
  'arbeitnow-uk': () => new ArbeitnowSource(ARBEITNOW_UK),
  platsbanken: () => new PlatsbankenSource(),
};

export const SOURCE_IDS = Object.keys(CONSTRUCTORS) as SourceId[];

export function createSource(id: SourceId): JobSource {
  return CONSTRUCTORS[id]();
}

export function createSources(ids: readonly SourceId[] = SOURCE_IDS): JobSource[] {
  return ids.map(createSource);
}

export const SOURCE_INFO: readonly SourceInfo[] = createSources().map((source) => source.info);

export function sourceInfo(id: SourceId): SourceInfo {
  const info = SOURCE_INFO.find((s) => s.id === id);
  if (!info) throw new Error(`Unknown job source: ${id}`);
  return info;
}
