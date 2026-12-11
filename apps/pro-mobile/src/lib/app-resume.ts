/**
 * One signal for "the visible desks should refresh".
 * Fired when the app returns to the foreground and when a website workflow closes.
 * Listeners must refresh only their own screen.
 */

type ResumeListener = () => void;

const listeners = new Set<ResumeListener>();

export function subscribeAppResume(listener: ResumeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyAppResume(): void {
  for (const listener of listeners) listener();
}
