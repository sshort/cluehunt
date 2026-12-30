// Who runs this site, for the privacy notice and Help (Site settings → Privacy). Blank until a site
// administrator fills it in: this repository is public, so nobody's name or address is built in.
export interface PrivacySettings { operatorName: string; contactEmail: string; deletionNote: string }

export const DEFAULT_PRIVACY: PrivacySettings = {
  operatorName: '',
  contactEmail: '',
  deletionNote: 'Otherwise, hunts and their results are kept until their organisers delete them. You can ask us to remove your details sooner.',
};
export const PRIVACY_LIMITS = { operatorName: 150, contactEmail: 254, deletionNote: 1500 };

/** What's wrong with these, in words for the person saving them, or ''. */
export function privacyProblem(p: PrivacySettings): string {
  if (!p.operatorName) return 'Say who runs this site.';
  if (!/^[^\s@<>?&]+@[^\s@<>?&]+\.[^\s@<>?&]+$/.test(p.contactEmail)) return 'Enter an email address people can write to.';
  if (p.deletionNote.length < 20) return 'Say when details are removed, in a sentence or two.';
  const long = (Object.keys(PRIVACY_LIMITS) as (keyof PrivacySettings)[]).some((k) => p[k].length > PRIVACY_LIMITS[k]);
  return long ? 'That’s too long.' : '';
}

/** Tidy what was typed or stored; anything missing becomes the default. */
export function cleanPrivacy(input: unknown): PrivacySettings {
  const x = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const text = (k: keyof PrivacySettings) => (typeof x[k] === 'string' ? (x[k] as string).trim() : DEFAULT_PRIVACY[k]);
  return { operatorName: text('operatorName'), contactEmail: text('contactEmail'), deletionNote: text('deletionNote') };
}
