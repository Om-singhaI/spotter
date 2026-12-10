import { useWaking } from "./wake";

// A strip above the sheet while the API is slow or waking, as wide as the sheet. It takes its
// own room at the top, so it never sits on a button or the tab bar, and it stays in view when
// the page is scrolled. The element is always there so screen readers are told when the
// words appear.
export default function WakeNotice() {
  const waking = useWaking();
  return (
    <div
      aria-live="polite"
      className={
        waking
          ? "sticky top-0 z-50 mx-auto w-full max-w-md border-b border-rule bg-paper-2 px-4 py-3 text-center text-sm font-medium text-ink md:border-x md:border-rule-2"
          : "sr-only"
      }
    >
      {waking ? "Waking the server. This can take a minute." : ""}
    </div>
  );
}
