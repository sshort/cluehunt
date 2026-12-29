// What a site administrator's support visit shows (server/visits.ts): the hunt, read-only.
import type { RunLogEntry } from './runLog';
import type { Hunt } from './types';

export interface SupportVisit {
  slug: string; title: string; org: string; reason: string;
  until: string;
  draft: Hunt;
  published: { version: number; hunt: Hunt } | null;
  /** Without players' names. */
  log: RunLogEntry[];
}
