import type { FormEvent, ReactNode } from "react";
import { Link } from "react-router-dom";

type Props = {
  title: string;
  busy: boolean;
  error: string | null;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
  footer: ReactNode;
};

export const inputClass = "field mt-1";

// An inline link inside a sentence: underlined, with a 44 px tall tap area that does not
// push the line apart.
export const inlineLinkClass = "link -my-3 inline-block py-3";

// Auth screens are centred and have no top bar, so they render their own main: the
// wordmark (the way back to the front page), the title, then whatever the screen needs.
export function AuthScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col justify-center px-6 py-10">
      <Link to="/" className="cap -my-3.5 inline-flex min-h-11 items-center self-start text-ink">
        Spotter
      </Link>
      <h1 className="display mt-2">{title}</h1>
      {children}
    </main>
  );
}

export default function AuthForm({ title, busy, error, onSubmit, children, footer }: Props) {
  return (
    <AuthScreen title={title}>
      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-5">
        {children}
        {error && (
          <p role="alert" className="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn-primary">
          {busy ? "One moment…" : title}
        </button>
      </form>
      <p className="sec mt-5">{footer}</p>
    </AuthScreen>
  );
}
