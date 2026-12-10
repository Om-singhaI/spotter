import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { apiGet, apiPatch } from "../lib/api";
import { useAuth } from "../auth/AuthProvider";
import type { Unit } from "../lib/units";
import Page from "../ui/Page";
import Section from "../ui/Section";

type Me = {
  id: string;
  display_name: string;
  weight_unit: Unit;
  share_numbers: boolean;
  email: string | null;
};

const UNITS: { unit: Unit; name: string }[] = [
  { unit: "lb", name: "Pounds" },
  { unit: "kg", name: "Kilograms" },
];

export default function Account() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState(false);
  const [savingUnit, setSavingUnit] = useState(false);
  const [unitError, setUnitError] = useState(false);
  const { signOut } = useAuth();

  useEffect(() => {
    apiGet<Me>("/me")
      .then(setMe)
      .catch(() => setError(true));
  }, []);

  // Only the way weights are shown changes. Every lift stays stored in kilograms, to the
  // gram it was logged at, so nothing is rewritten here or on the server.
  async function changeUnit(unit: Unit) {
    if (!me || savingUnit || me.weight_unit === unit) return;
    setSavingUnit(true);
    setUnitError(false);
    try {
      setMe(await apiPatch<Me>("/me", { weight_unit: unit }));
    } catch {
      setUnitError(true);
    } finally {
      setSavingUnit(false);
    }
  }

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
            <div className="row py-1.5">
              <dt id="units-label" className="cap flex-none">
                Units
              </dt>
              <dd>
                <div role="group" aria-labelledby="units-label" className="flex gap-2">
                  {UNITS.map(({ unit, name }) => (
                    <button
                      key={unit}
                      type="button"
                      aria-pressed={me.weight_unit === unit}
                      disabled={savingUnit}
                      onClick={() => changeUnit(unit)}
                      className={`chip disabled:opacity-55 ${me.weight_unit === unit ? "is-on" : ""}`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </dd>
            </div>
          </dl>
          <p className="sec mt-3">Changes how weights are shown. What you logged stays the same.</p>
          {unitError && (
            <p role="alert" className="alert mt-2">
              Could not save your units. Try again.
            </p>
          )}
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
