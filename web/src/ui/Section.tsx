import { useId, type ReactNode } from "react";

type Props = {
  title: ReactNode;
  // right side of the rule: a range, a count, or a small link
  aside?: ReactNode;
  children?: ReactNode;
  className?: string;
};

// A block of content under a caption that sits on a solid ink rule, the way a ledger
// heads a column. Sections are separated by space, never by boxes.
export default function Section({ title, aside, children, className = "" }: Props) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`mt-7 ${className}`}>
      <div className="sec-head">
        <h2 id={id} className="cap">
          {title}
        </h2>
        {aside && <span className="cap">{aside}</span>}
      </div>
      {children}
    </section>
  );
}
