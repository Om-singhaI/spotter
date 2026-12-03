import { useWaking } from "./wake";

// A strip above the page while the API is slow or waking. It takes its own room at the top,
// so it never sits on a button, and it stays in view when the page is scrolled. The element
// is always there so screen readers are told when the words appear.
export default function WakeNotice() {
  const waking = useWaking();
  return (
    <div
      aria-live="polite"
      className={
        waking
          ? "sticky top-0 z-50 border-b border-zinc-800 bg-zinc-900 px-4 py-3 text-center text-sm text-zinc-200"
          : "sr-only"
      }
    >
      {waking ? "Waking the server. This can take a minute." : ""}
    </div>
  );
}
