import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import AuthForm, { AuthScreen, inlineLinkClass, inputClass } from "../auth/AuthForm";
import { useAuth } from "../auth/AuthProvider";

export default function Signup() {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);
  const navigate = useNavigate();
  const { session } = useAuth();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = displayName.trim();
    if (!name) {
      setError("Pick a name first.");
      return;
    }
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: name },
        // where the confirmation link lands when a hosted project requires it
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    // Hosted projects can require email confirmation; then there is no session yet.
    if (!data.session) {
      setCheckEmail(true);
      return;
    }
    navigate("/", { replace: true });
  }

  if (session) return <Navigate to="/" replace />;

  if (checkEmail) {
    return (
      <AuthScreen title="Check your email">
        <p className="sec mt-3">
          We sent a confirmation link to {email}. Open it, then{" "}
          <Link to="/login" className={inlineLinkClass}>
            log in
          </Link>
          .
        </p>
      </AuthScreen>
    );
  }

  return (
    <AuthForm
      title="Create an account"
      busy={busy}
      error={error}
      onSubmit={submit}
      footer={
        <>
          Already have one?{" "}
          <Link to="/login" className={inlineLinkClass}>
            Log in
          </Link>
        </>
      }
    >
      <label className="cap block">
        What should we call you?
        <input
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          required
          maxLength={40}
          autoComplete="nickname"
          className={inputClass}
        />
      </label>
      <label className="cap block">
        Email
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
          className={inputClass}
        />
      </label>
      <label className="cap block">
        Password
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
          autoComplete="new-password"
          className={inputClass}
        />
      </label>
    </AuthForm>
  );
}
