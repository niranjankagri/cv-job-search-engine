/** Reads the files in tests/fixtures and public/samples. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));

export const sampleCv = (name: 'software-tester' | 'nurse' | 'marketing-manager'): string =>
  readFileSync(`${root}public/samples/${name}.txt`, 'utf8');

export const apiFixture = (name: 'remotive' | 'jobicy' | 'remoteok' | 'arbeitnow'): unknown =>
  JSON.parse(readFileSync(`${root}tests/fixtures/api/${name}.json`, 'utf8'));

export const binaryFixture = (file: string): Uint8Array => new Uint8Array(readFileSync(`${root}tests/fixtures/${file}`));
