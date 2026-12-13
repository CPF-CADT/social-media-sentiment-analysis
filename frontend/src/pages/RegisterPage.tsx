import { useEffect, useRef, useState } from 'react';
import { BarChart3, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { apiClient, ApiRequestError, DATA_MODE, mapErrorCodeMessage } from '../api';
import { useAuthState } from '../components/AuthGuard';

export function RegisterPage() {
  const navigate = useNavigate();
  const { user } = useAuthState();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorSummary, setErrorSummary] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [retryCountdown, setRetryCountdown] = useState(0);
  const errorSummaryRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (user) {
      navigate('/', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    if (retryCountdown <= 0) return;
    const timer = window.setInterval(() => {
      setRetryCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryCountdown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || retryCountdown > 0) return;

    const nextFieldErrors: Record<string, string> = {};
    if (!displayName.trim()) {
      nextFieldErrors.display_name = 'Enter a display name.';
    }
    if (!email.trim()) {
      nextFieldErrors.email = 'Enter an email address.';
    }
    if (password.length < 10) {
      nextFieldErrors.password = 'Password must be at least 10 characters.';
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setErrorSummary('Please fix the highlighted fields below.');
      window.setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return;
    }

    setSubmitting(true);
    setErrorSummary(null);
    setFieldErrors({});
    try {
      await apiClient.register({
        display_name: displayName.trim(),
        email: email.trim(),
        password,
      });
      navigate('/', { replace: true });
    } catch (err) {
      let msg = 'Registration failed. Please check your details and try again.';
      if (err instanceof ApiRequestError) {
        if (err.status === 409 || err.code === 'CONFLICT') {
          msg = 'An account with this email already exists.';
        } else if (err.status === 429) {
          const secs = err.retryAfterSeconds ?? 30;
          setRetryCountdown(secs);
          msg = mapErrorCodeMessage('RATE_LIMITED', err.message, secs);
        } else if (err.status === 422) {
          msg = err.message;
          const serverFields = err.details?.fields;
          if (serverFields && typeof serverFields === 'object') {
            setFieldErrors(serverFields as Record<string, string>);
          }
        } else {
          msg = `${mapErrorCodeMessage(err.code, err.message, err.retryAfterSeconds)}${
            err.requestId ? ` (Request ID: ${err.requestId})` : ''
          }`;
        }
      }
      setErrorSummary(msg);
      window.setTimeout(() => errorSummaryRef.current?.focus(), 0);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fbfcfb] flex flex-col justify-center px-4 py-10">
      {DATA_MODE === 'mock' && (
        <div
          role="status"
          className="mx-auto mb-4 w-full max-w-md rounded-xl border border-[#1f9d74]/25 bg-[#147150]/8 px-4 py-2 text-center text-[12.5px] font-medium text-[#146c4b]"
        >
          Demo data — not real analysis results
        </div>
      )}

      <div className="mx-auto w-full max-w-md ci-card p-7 sm:p-8 space-y-6">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#147150] text-white shrink-0"
            aria-hidden="true"
          >
            <BarChart3 className="h-5 w-5" />
          </span>
          <span className="font-display text-[20px] font-bold tracking-tight text-[#15211d]">
            Creator Insights
          </span>
        </div>

        <div>
          <h1 tabIndex={-1} className="font-display text-[24px] font-bold text-[#15211d] focus:outline-none">
            Create an account
          </h1>
          <p className="mt-1 text-[14px] text-[#53645e]">
            Set up your workspace to analyze YouTube comments and CSV datasets.
          </p>
        </div>

        {errorSummary && (
          <div
            ref={errorSummaryRef}
            tabIndex={-1}
            role="alert"
            className="rounded-xl border border-[#9c2b1e]/25 bg-[#e8893a]/12 p-3.5 text-[13.5px] text-[#9c2b1e] focus:outline-none"
          >
            {errorSummary}
            {retryCountdown > 0 && (
              <span className="block mt-1 font-num font-semibold">
                Retry available in {retryCountdown}s
              </span>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="reg-name" className="block text-[13px] font-semibold text-[#15211d]">
              Display name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              autoComplete="name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              aria-invalid={Boolean(fieldErrors.display_name)}
              className="mt-1.5 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2.5 text-[14px] text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
            />
            {fieldErrors.display_name && (
              <p className="mt-1 text-[12px] text-[#9c2b1e]">{fieldErrors.display_name}</p>
            )}
          </div>

          <div>
            <label htmlFor="reg-email" className="block text-[13px] font-semibold text-[#15211d]">
              Email address
            </label>
            <input
              id="reg-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(fieldErrors.email)}
              className="mt-1.5 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2.5 text-[14px] text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
            />
            {fieldErrors.email && (
              <p className="mt-1 text-[12px] text-[#9c2b1e]">{fieldErrors.email}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="reg-password"
              className="block text-[13px] font-semibold text-[#15211d]"
            >
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={10}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(fieldErrors.password)}
                className="w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] py-2.5 pl-3.5 pr-11 text-[14px] text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#53645e] hover:text-[#15211d]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="mt-1 text-[12px] text-[#53645e]">
              At least 10 characters.
            </p>
            {fieldErrors.password && (
              <p className="mt-1 text-[12px] text-[#9c2b1e]">{fieldErrors.password}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || retryCountdown > 0}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#147150] px-5 py-2.5 text-[14px] font-medium text-white hover:bg-[#105b41] disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{submitting ? 'Creating account...' : 'Create account'}</span>
          </button>
        </form>

        <p className="text-center text-[13.5px] text-[#53645e]">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-[#126844] hover:text-[#198562]">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
