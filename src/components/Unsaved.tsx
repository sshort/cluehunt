// Forms with their own Save button (Event day, Site settings, Organisation) say when they hold
// unsaved edits; leaving the page then asks first, whichever way you leave: a tab, a link, the game
// picker, Back, or closing the window. The Builder saves as you go, so it needs none of this.
import { useEffect } from 'react';
import { useBlocker } from 'react-router-dom';

const unsaved = new Set<object>();
const QUESTION = 'You have changes that aren’t saved. Leave this page and lose them?';

/** Ask before leaving while `dirty`. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const form = {};
    unsaved.add(form);
    return () => void unsaved.delete(form);
  }, [dirty]);
}

/** For leaving without changing page (a reload, another organisation): true to go ahead. */
export function okToLeave(): boolean {
  if (unsaved.size && !confirm(QUESTION)) return false;
  unsaved.clear();
  return true;
}

/** Once, inside the router: it allows a single blocker, so every form shares this one. */
export function UnsavedGuard() {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => currentLocation.pathname !== nextLocation.pathname && !okToLeave());
  useEffect(() => { if (blocker.state === 'blocked') blocker.reset(); }, [blocker]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (unsaved.size) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  return null;
}
