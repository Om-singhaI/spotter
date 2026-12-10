import { Outlet } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import TabBar from "./TabBar";

// The frame every screen sits in: one phone wide sheet of paper, centred on the desk on
// wider screens, with the tab bar pinned to the bottom for anyone signed in.
export default function AppShell() {
  const { session } = useAuth();
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-paper md:border-x md:border-rule-2">
      <div className="flex flex-1 flex-col">
        <Outlet />
      </div>
      {session && <TabBar />}
    </div>
  );
}
