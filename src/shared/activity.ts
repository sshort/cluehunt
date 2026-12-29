// The activity log's entries, and each one in words (Organisation page; Site settings → Activity).
export type ActivityKind =
  | 'invite' | 'invite_cancel' | 'join' | 'org_role' | 'org_remove' | 'org_change' | 'org_new' | 'visit' | 'visit_end' | 'share' | 'unshare'
  | 'game_new' | 'game_link' | 'game_delete' | 'game_restore' | 'game_purge' | 'publish' | 'run_start' | 'run_end' | 'run_new' | 'run_clear'
  | 'key_new' | 'key_revoke' | 'account_new' | 'account_role' | 'account_email' | 'suspend' | 'unsuspend' | 'sign_out'
  | 'passkey_add' | 'passkey_remove' | 'recovery_new' | 'recovery_used';

export interface ActivityEntry { id: number; at: string; org: string | null; game: string | null; by: string; kind: ActivityKind; detail: string }

/** What they did; `detail` is who or what it was done to. */
export function activityText({ kind, detail: d, game }: ActivityEntry): string {
  const g = game ? `“${game}”` : 'a game';
  switch (kind) {
    case 'invite': return `invited ${d}${game ? ` to ${g}` : ''}`;
    case 'invite_cancel': return `cancelled the invite for ${d}${game ? ` to ${g}` : ''}`;
    case 'join': return game ? `accepted an invite to ${g} as ${d}` : `joined as ${d}`;
    case 'org_role': return `changed ${d}`;
    case 'org_remove': return `removed ${d} from the organisation`;
    case 'org_new': return `made the organisation “${d}”`;
    case 'visit': return `opened ${g} on a support visit: ${d}`;
    case 'visit_end': return `ended the support visit to ${g}`;
    case 'org_change': return d;
    case 'share': return `gave ${d} on ${g}`;
    case 'unshare': return `took ${d} off ${g}`;
    case 'game_new': return `made ${g}${d ? ` (${d})` : ''}`;
    case 'game_link': return `changed the link of ${g} to ${d}`;
    case 'game_delete': return `deleted ${g}`;
    case 'game_restore': return `put ${g} back from the bin`;
    case 'game_purge': return `deleted ${g} for good`;
    case 'publish': return `published ${g}, ${d}`;
    case 'run_start': return `started ${g}`;
    case 'run_end': return `ended ${g}`;
    case 'run_new': return `started a new run of ${g}, keeping the results`;
    case 'run_clear': return `cleared the live run of ${g}, without keeping results`;
    case 'key_new': return `made the API key “${d}”`;
    case 'key_revoke': return `revoked the API key “${d}”`;
    case 'account_new': return `added the account ${d}`;
    case 'account_role': return `made ${d}`;
    case 'account_email': return `changed an account’s email from ${d}`;
    case 'suspend': return `suspended ${d}`;
    case 'unsuspend': return `ended the suspension of ${d}`;
    case 'sign_out': return `signed ${d} out everywhere`;
    case 'passkey_add': return `added the passkey “${d}”`;
    case 'passkey_remove': return `removed the passkey “${d}”`;
    case 'recovery_new': return 'made new recovery codes';
    case 'recovery_used': return 'used a recovery code instead of a passkey';
  }
}
