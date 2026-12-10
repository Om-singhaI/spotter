import { NavLink } from "react-router-dom";
import { Dumbbell, House, TrendingUp, User, Users } from "lucide-react";

const tabs = [
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/workout", label: "Workout", icon: Dumbbell, end: false },
  { to: "/progress", label: "Progress", icon: TrendingUp, end: false },
  { to: "/squads", label: "Squads", icon: Users, end: false },
  { to: "/account", label: "Account", icon: User, end: false },
];

// The five real sections, always one tap away. The active tab is ink, the rest muted.
export default function TabBar() {
  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 z-10 grid grid-cols-5 border-t border-rule bg-paper px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      {tabs.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `flex min-h-12 flex-col items-center justify-center gap-[3px] text-[11px] leading-[14px] font-medium tracking-[0.01em] ${
              isActive ? "text-ink" : "text-muted"
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon size={22} strokeWidth={isActive ? 2.1 : 1.75} aria-hidden="true" />
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
