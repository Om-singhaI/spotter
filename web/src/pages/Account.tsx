import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { apiGet } from "../lib/api";
import { useAuth } from "../auth/AuthProvider";
import Page from "../ui/Page";
import Section from "../ui/Section";

type Me = {
  id: string;
  display_name: string;
  weight_unit: "kg" | "lb";
  share_numbers: boolean;
  email: string | null;
};

const UNIT_NAMES = { lb: "Pounds (lb)", kg: "Kilograms (kg)" };

export default function Account() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState(false);
  const { signOut } = useAuth();

  useEffect(() => {
    apiGet<Me>("/me")
      .then(setMe)
      .catch(() => setError(true));
  }, []);

  async function logOut() {
    // The route guard sends us home once the session is gone.
    await signOut();
  }

  return (
    <Page title="Your account" eyebrow="Account">
      {error && (
        <p role="alert" className="alert mt-5">
          Could not load your profile.
        </p>
      )}
      {me && (
        <Section title="Profile">
          <dl>
            <div className="row">
              <dt className="cap flex-none">Name</dt>
              <dd className="min-w-0 text-right text-base font-medium break-words">
                {me.display_name}
              </dd>
            </div>
            <div className="row">
              <dt className="cap flex-none">Email</dt>
              <dd className="min-w-0 text-right text-base break-words">{me.email}</dd>
            </div>
            <div className="row">
              <dt className="cap flex-none">Units</dt>
              <dd className="text-right text-base">{UNIT_NAMES[me.weight_unit]}</dd>
            </div>
          </dl>
        </Section>
      )}
      <div className="mt-8">
        <button type="button" onClick={logOut} className="btn-quiet">
          <LogOut size={18} strokeWidth={1.75} aria-hidden="true" />
          Log out
        </button>
      </div>
    </Page>
  );
}
