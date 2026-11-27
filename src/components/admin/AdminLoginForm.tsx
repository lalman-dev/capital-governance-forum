"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { readApiErrorMessage } from "@/lib/registration/admin-client";

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AdminLoginForm() {
  const router = useRouter();
  const emailId = useId();
  const passwordId = useId();
  const emailErrorId = useId();
  const passwordErrorId = useId();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  function validateInputs(): boolean {
    const cleanEmail = email.trim();
    let valid = true;

    if (!cleanEmail || !SIMPLE_EMAIL_REGEX.test(cleanEmail)) {
      setEmailError("Please enter a valid administrator email address.");
      valid = false;
    } else {
      setEmailError(null);
    }

    if (password.length < 8) {
      setPasswordError("Password must be at least 8 characters.");
      valid = false;
    } else {
      setPasswordError(null);
    }

    return valid;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setFormError(null);
    if (!validateInputs()) {
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch("/api/admin/auth/login", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      if (!response.ok) {
        const fallback =
          response.status === 429
            ? "Too many sign-in attempts. Please wait and try again."
            : response.status === 503
              ? "Authentication service is temporarily unavailable."
              : "Invalid email or password.";
        const message = await readApiErrorMessage(response, fallback);
        setFormError(message);
        setIsSubmitting(false);
        return;
      }

      router.replace("/admin/registrations");
      router.refresh();
    } catch {
      setFormError(
        "Unable to reach the authentication service. Please check your connection and retry.",
      );
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {formError && (
        <div
          role="alert"
          aria-live="assertive"
          className="border border-error bg-error/5 px-4 py-3 text-sm text-error"
        >
          {formError}
        </div>
      )}

      <div>
        <label
          htmlFor={emailId}
          className="block text-xs font-medium tracking-[0.1em] uppercase text-ink"
        >
          Administrator email
        </label>
        <input
          id={emailId}
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailError) setEmailError(null);
          }}
          aria-invalid={emailError ? "true" : "false"}
          aria-describedby={emailError ? emailErrorId : undefined}
          className="mt-2 w-full border border-control-border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-secondary/60 focus:border-accent focus:outline-none"
          placeholder="director@institution.ae"
        />
        {emailError && (
          <p id={emailErrorId} className="mt-1.5 text-xs text-error">
            {emailError}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor={passwordId}
          className="block text-xs font-medium tracking-[0.1em] uppercase text-ink"
        >
          Password
        </label>
        <div className="relative mt-2 flex items-center">
          <input
            id={passwordId}
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (passwordError) setPasswordError(null);
            }}
            aria-invalid={passwordError ? "true" : "false"}
            aria-describedby={passwordError ? passwordErrorId : undefined}
            className="w-full border border-control-border bg-surface py-2.5 pr-20 pl-3.5 text-sm text-ink placeholder:text-ink-secondary/60 focus:border-accent focus:outline-none"
            placeholder="Enter password"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-pressed={showPassword}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-2 cursor-pointer px-2 py-1 text-[11px] font-medium tracking-[0.08em] uppercase text-ink-secondary hover:text-ink"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
        {passwordError && (
          <p id={passwordErrorId} className="mt-1.5 text-xs text-error">
            {passwordError}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full cursor-pointer border border-plum bg-plum px-6 py-3 text-xs font-medium tracking-[0.12em] uppercase text-white transition-colors hover:border-accent hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
