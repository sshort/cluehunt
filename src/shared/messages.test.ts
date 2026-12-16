import { describe, expect, it } from 'vitest';
import { blankHunt } from './games';
import { cleanSiteMessages, DEFAULT_HELP, DEFAULT_SITE_MESSAGES, gameMessages, playerHelpChoices, SITE_MESSAGE_LIMITS, standardMessagesFor } from './messages';

describe('shared messages', () => {
  it('provides team replies and announcements even when a new hunt stores none', () => {
    expect(blankHunt('New').quickMessages).toEqual([]);
    expect(standardMessagesFor('team').length).toBeGreaterThan(0);
    expect(standardMessagesFor('all').length).toBeGreaterThan(0);
  });

  it('hides unchanged legacy defaults while keeping edited and game-specific messages', () => {
    const old = { id: 'qm-coming', for: 'team' as const, label: 'Help is coming', text: 'Help is on the way. Stay where you are and we’ll find you.' };
    const edited = { ...old, id: 'qm-hint', text: 'Our own hint text' };
    const custom = { id: 'custom', for: 'all' as const, label: 'Dinner', text: 'Meet at the table at 7.' };
    expect(gameMessages([old, edited, custom])).toEqual([edited, custom]);
  });

  it('offers help reasons relevant to the player’s stage and checkpoint type', () => {
    expect(playerHelpChoices(false)).toContain('I can’t join or find my team');
    expect(playerHelpChoices(true, 'Sight')).toContain('The camera won’t recognise the image');
    expect(playerHelpChoices(true, 'QR')).toContain('The QR code or NFC tag won’t scan');
    expect(playerHelpChoices(true, 'Clue')).not.toContain('The QR code or NFC tag won’t scan');
  });

  it('keeps the built-in order of help choices: the first, then the checkpoint’s own, then the rest', () => {
    expect(playerHelpChoices(true, 'QR')).toEqual(['I’m stuck on the clue', 'The QR code or NFC tag won’t scan', 'My answer or code isn’t accepted', 'Something at this checkpoint is missing']);
    const help = { ...DEFAULT_HELP, during: ['A', 'B'], staff: ['Where is the elf?'] };
    expect(playerHelpChoices(true, 'Live staff', help)).toEqual(['A', 'Where is the elf?', 'B']);
    expect(playerHelpChoices(false, undefined, help)).toEqual(DEFAULT_HELP.before);
  });

  it('the site’s messages: standard ones from the site’s list, tidied, with the built-in ones for anything missing', () => {
    const site = cleanSiteMessages({ standard: [
      { id: 'a', for: 'team', label: '', text: ' Hello   {team} ' },
      { id: 'a', for: 'nonsense', label: 'Twice', text: 'Same id' },
      { id: 'b', for: 'all', label: 'Empty', text: '' },
    ] });
    expect(site.standard).toEqual([
      { id: 'a', for: 'team', label: 'Hello {team}', text: 'Hello {team}' },
      { id: 'a-2', for: 'team', label: 'Twice', text: 'Same id' },
    ]);
    expect(standardMessagesFor('all', site.standard)).toEqual([]);
    expect(site.help).toEqual(DEFAULT_HELP);
    expect(cleanSiteMessages(null)).toEqual(DEFAULT_SITE_MESSAGES);
    const many = cleanSiteMessages({ standard: Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, text: 'x'.repeat(900) })), help: { during: ['a', 'a', ' ', 'b'] } });
    expect(many.standard).toHaveLength(SITE_MESSAGE_LIMITS.standard);
    expect(many.standard[0].text).toHaveLength(SITE_MESSAGE_LIMITS.text);
    expect(many.help.during).toEqual(['a', 'b']);
  });
});
