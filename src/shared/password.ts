// The site's password rule, shared by the server (which enforces it) and the account
// pages (which show it as a checklist while someone types).

export interface PasswordRule {
  minLength: number;
  maxLength: number;
  requireLower: boolean;
  requireUpper: boolean;
  requireNumber: boolean;
  requireSymbol: boolean;
}

export const DEFAULT_RULE: PasswordRule = { minLength: 15, maxLength: 200, requireLower: false, requireUpper: false, requireNumber: false, requireSymbol: false };

/** Each part of the rule, in order, and whether `password` meets it (only the parts switched on). */
export function ruleChecks(password: string, rule: PasswordRule): { label: string; ok: boolean }[] {
  const out = [{ label: `At least ${rule.minLength} characters`, ok: password.length >= rule.minLength }];
  if (rule.requireLower) out.push({ label: 'A lowercase letter', ok: /\p{Ll}/u.test(password) });
  if (rule.requireUpper) out.push({ label: 'An uppercase letter', ok: /\p{Lu}/u.test(password) });
  if (rule.requireNumber) out.push({ label: 'A number', ok: /\p{N}/u.test(password) });
  if (rule.requireSymbol) out.push({ label: 'A symbol or space, such as ! ? # or -', ok: /[^\p{L}\p{N}]/u.test(password) });
  return out;
}

/** What's wrong with `password` under `rule`, as one sentence; null if it's fine. */
export function passwordProblem(password: string, rule: PasswordRule = DEFAULT_RULE): string | null {
  if (password.length > rule.maxLength) return `Use at most ${rule.maxLength} characters.`;
  const missing = ruleChecks(password, rule).filter((c) => !c.ok).map((c) => c.label.charAt(0).toLowerCase() + c.label.slice(1));
  if (!missing.length) return null;
  return `The password needs ${missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}`}.`;
}

/** A one-line description of the rule, e.g. "At least 15 characters, with an uppercase letter and a number." */
export function describeRule(rule: PasswordRule): string {
  const extra = ruleChecks('', rule).slice(1).map((c) => c.label.charAt(0).toLowerCase() + c.label.slice(1).replace(/, such as.*$/, ''));
  return `Use at least ${rule.minLength} characters${extra.length ? `, with ${extra.length === 1 ? extra[0] : `${extra.slice(0, -1).join(', ')} and ${extra.at(-1)}`}` : ''}.`;
}
