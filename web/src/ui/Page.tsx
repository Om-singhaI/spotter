import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";

type Back = { label: string; to: string } | { label: string; onClick: () => void };

type Props = {
  title: ReactNode;
  // the small mono line above the title: a date, a count, where you are
  eyebrow?: ReactNode;
  // top left: the way back up one level
  back?: Back;
  // top right: at most one control, usually a btn-outline
  action?: ReactNode;
  children?: ReactNode;
};

const backClass =
  "inline-flex h-11 items-center gap-0.5 pr-2 pl-0.5 text-[15px] leading-5 font-medium text-ink";

// One screen: an optional top bar, the eyebrow and title, then the content.
export default function Page({ title, eyebrow, back, action, children }: Props) {
  const bar = Boolean(back || action);
  return (
    <main className="flex flex-1 flex-col px-6 pb-8">
      {bar ? (
        <div className="-mx-2 flex h-14 flex-none items-center justify-between gap-3">
          {back ? (
            "to" in back ? (
              <Link to={back.to} className={backClass}>
                <ChevronLeft size={20} strokeWidth={2} aria-hidden="true" />
                {back.label}
              </Link>
            ) : (
              <button type="button" onClick={back.onClick} className={backClass}>
                <ChevronLeft size={20} strokeWidth={2} aria-hidden="true" />
                {back.label}
              </button>
            )
          ) : (
            <span />
          )}
          {action && <span className="mr-2 flex items-center gap-2">{action}</span>}
        </div>
      ) : (
        <div className="h-6 flex-none" />
      )}
      <header className={bar ? "mt-2" : ""}>
        {eyebrow && <p className="cap">{eyebrow}</p>}
        <h1 className="display mt-1 break-words">{title}</h1>
      </header>
      {children}
    </main>
  );
}
