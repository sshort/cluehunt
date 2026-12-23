// The diagnostic log's lines in words (Games Master → Console → Diagnostic log).
import { fmtDuration } from './engine';

/** What the server notes about a run, kept when a new run clears its events. */
export interface RunLogEntry {
  id: number;
  at: number; // when the server received it (its own clock)
  kind: 'command' | 'new_run' | 'refused' | 'late';
  data: {
    action?: string; // wave, pause, resume, end, unend, reveal
    result?: 'used' | 'too late' | 'before start' | 'old run';
    by?: string;
    device?: string;
    pressedAt?: number; // the device's clock
    waitedMs?: number; // between pressing and sending, on the device's clock
    player?: string;
    team?: string;
    checkpoints?: string[];
    reason?: string;
  };
}

const ACTIONS: Record<string, string> = { wave: 'Start', pause: 'Pause', resume: 'Resume', end: 'End hunt', unend: 'Undo end', reveal: 'Reveal results' };
const RESULTS: Record<string, string> = {
  'too late': 'IGNORED: it took too long to arrive',
  'before start': 'IGNORED: pressed before the latest start',
  'old run': 'IGNORED: it belonged to an earlier run',
};

export function logStamp(t: number): string {
  return new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function runLogText({ kind, data: d }: RunLogEntry): string {
  const who = `${d.by ? ` by ${d.by}` : ''}${d.device ? ` on ${d.device}` : ''}`;
  const where = (d.checkpoints ?? []).join(', ');
  if (kind === 'new_run') return `New run started${who}`;
  if (kind === 'refused') return `Not counted for ${d.player} (${d.team}): ${where}. ${d.reason ?? ''}`.trim();
  if (kind === 'late') return `${d.player} (${d.team}) had been out of touch: ${where} arrived ${fmtDuration(d.waitedMs ?? 0)} after being solved`;
  const waited = (d.waitedMs ?? 0) >= 5000 && d.pressedAt ? ` · pressed ${logStamp(d.pressedAt)}, sent ${fmtDuration(d.waitedMs!)} later` : '';
  return `${ACTIONS[d.action ?? ''] ?? d.action} pressed${who}${waited}${d.result && RESULTS[d.result] ? ` · ${RESULTS[d.result]}` : ''}`;
}
