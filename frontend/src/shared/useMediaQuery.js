import { useEffect, useState } from 'react';

// Tailwind's `sm` breakpoint as a media query, for the rare layout a class cannot express (docs/systems/responsive.md).
export const SM_UP = '(min-width: 640px)';

/**
 * Does the media query match right now? Re-renders when it changes. For layout DATA that has to follow a breakpoint
 * (the timeline puts every event on one side of its line on a phone); styling stays in Tailwind's `sm:`/`md:` classes.
 * Where `matchMedia` does not exist (jsdom in tests), it answers `fallback`.
 */
export function useMediaQuery(query, fallback = true) {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : fallback);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
