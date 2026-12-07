import { describe, expect, it } from 'vitest';
import { blankHunt } from './games';
import { gameMessages, playerHelpChoices, standardMessagesFor } from './messages';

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
});
