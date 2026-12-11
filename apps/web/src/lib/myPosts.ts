import { useEffect, useState } from 'react';

// Post authors are hidden fields (anonymity), so the page cannot ask who wrote a question. The phone remembers the
// questions it sent instead: enough to grey out the vote button on your own question on the device you asked from.
const KEY = 'classpulse.myPosts';
const EVENT = 'classpulse:my-posts';
const MAX = 300;

function load(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function rememberMyPost(id: string) {
  const list = load().filter((x) => x !== id);
  list.push(id);
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX)));
  } catch {
    return; // Private mode or a full store: the server still refuses the vote.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** The ids of the questions this device posted, kept current when another part of the page posts one. */
export function useMyPosts(): Set<string> {
  const [ids, setIds] = useState(() => new Set(load()));
  useEffect(() => {
    const refresh = () => setIds(new Set(load()));
    window.addEventListener(EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  return ids;
}
