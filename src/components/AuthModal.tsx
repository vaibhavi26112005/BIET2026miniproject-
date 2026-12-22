import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Check,
  AlertCircle,
  CheckCircle2,
  Mail,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ArrowRight,
  LogOut,
  Copy,
  ExternalLink,
} from 'lucide-react';
import {
  formatAuthError,
  getAuthorizedDomainsConsoleUrl,
  loginWithEmail,
  registerWithEmail,
  resendVerificationEmail,
  resetPasswordEmail,
  signInWithGoogle,
  signInWithGoogleRedirect,
  type ParsedAuthError,
} from '../lib/firebase.ts';
import type { UserRole } from '../types/index.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { SPRING_SNAPPY } from './MotionPrimitives.tsx';

const ROLE_OPTIONS: { id: UserRole; title: string; subtitle: string }[] = [
  { id: 'business_owner', title: 'Business Owner', subtitle: 'Manage storefronts, products, jobs, and BizTwin AI' },
  { id: 'customer', title: 'Customer', subtitle: 'Discover nearby businesses, compare prices, and review' },
  { id: 'investor', title: 'Investor / Partner', subtitle: 'Explore deal opportunities and connect with founders' },
  { id: 'job_seeker', title: 'Job Seeker', subtitle: 'Match skills to vacancies and track job applications' },
];

const ALL_ROLES: UserRole[] = ['business_owner', 'customer', 'investor', 'job_seeker'];

interface AuthModalProps {
  initialMode: 'login' | 'register' | 'onboarding';
  onClose: () => void;
  existingEmail?: string;
  existingName?: string;
  onCompleteOnboarding?: (data: {
    fullName: string;
    mobile: string;
    location: string;
    roles: UserRole[];
  }) => Promise<void>;
  needsEmailVerification?: boolean;
  onRefreshVerification?: () => Promise<boolean>;
  onSwitchAccount?: () => Promise<void>;
  isHydratingAuth?: boolean;
  externalError?: ParsedAuthError | null;
}

export function AuthModal({
  initialMode,
  onClose,
  existingEmail,
  existingName,
  onCompleteOnboarding,
  needsEmailVerification,
  onRefreshVerification,
  onSwitchAccount,
  isHydratingAuth = false,
  externalError = null,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'onboarding'>(initialMode);
  const [fullName, setFullName] = useState(existingName || '');
  const [email, setEmail] = useState(existingEmail || '');
  const [mobile, setMobile] = useState('');
  const [location, setLocation] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [selectedRoles, setSelectedRoles] = useState<UserRole[]>(['business_owner', 'customer']);
  const [loadingAction, setLoadingAction] = useState<'google' | 'redirect' | 'submit' | 'verify' | null>(null);
  const [error, setError] = useState('');
  const [errorMeta, setErrorMeta] = useState<ParsedAuthError | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [success, setSuccess] = useState('');

  // Sync modal state when props transition (e.g. login -> Google popup -> onboarding)
  useEffect(() => {
    setMode(initialMode);
    setError('');
    setErrorMeta(null);
  }, [initialMode]);

  useEffect(() => {
    if (externalError?.message) {
      setError(externalError.message);
      setErrorMeta(externalError);
    }
  }, [externalError]);

  useEffect(() => {
    if (existingName) {
      setFullName((prev) => prev || existingName);
    } else if (existingEmail && !fullName) {
      const localPart = existingEmail.split('@')[0]?.replace(/[._-]+/g, ' ').trim();
      if (localPart) {
        setFullName(
          localPart
            .split(' ')
            .filter(Boolean)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' '),
        );
      }
    }
  }, [existingName, existingEmail]);

  useEffect(() => {
    if (existingEmail) {
      setEmail((prev) => prev || existingEmail);
    }
  }, [existingEmail]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loadingAction) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, loadingAction]);

  const loading = loadingAction !== null || isHydratingAuth;

  const switchMode = (nextMode: 'login' | 'register' | 'forgot' | 'onboarding') => {
    setError('');
    setErrorMeta(null);
    setSuccess('');
    setMode(nextMode);
  };

  const toggleRole = (role: UserRole) => {
    setSelectedRoles((prev) => {
      if (prev.includes(role)) {
        return prev.length > 1 ? prev.filter((r) => r !== role) : prev;
      }
      return [...prev, role];
    });
  };

  const handleCopyDomain = async (domain: string) => {
    try {
      await navigator.clipboard.writeText(domain);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const handleGoogleAuth = async () => {
    setError('');
    setErrorMeta(null);
    setSuccess('');
    setLoadingAction('google');
    try {
      await signInWithGoogle();
      // Keep smooth loading feedback while onAuthStateChanged hydrates workspace/onboarding
      setSuccess('Google account connected — opening your workspace...');
    } catch (err: unknown) {
      const parsed = formatAuthError(err);
      if (!parsed.isCancelled && parsed.message) {
        setError(parsed.message);
        setErrorMeta(parsed);
      }
    } finally {
      setLoadingAction(null);
    }
  };

  const handleGoogleRedirectAuth = async () => {
    setError('');
    setErrorMeta(null);
    setSuccess('');
    setLoadingAction('redirect');
    try {
      await signInWithGoogleRedirect();
    } catch (err: unknown) {
      const parsed = formatAuthError(err);
      if (!parsed.isCancelled && parsed.message) {
        setError(parsed.message);
        setErrorMeta(parsed);
      }
      setLoadingAction(null);
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!email.trim().includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    setLoadingAction('submit');
    try {
      await loginWithEmail(email.trim(), password);
    } catch (err: unknown) {
      const parsed = formatAuthError(err);
      if (parsed.message) setError(parsed.message);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (selectedRoles.length === 0) {
      setError('Select at least one user role.');
      return;
    }

    setLoadingAction('submit');
    try {
      sessionStorage.setItem(
        'bizconnect_pending_profile',
        JSON.stringify({
          fullName: fullName.trim(),
          mobile: mobile.trim(),
          location: location.trim() || 'Bengaluru, KA',
          roles: selectedRoles,
        }),
      );
      await registerWithEmail(email.trim(), password, fullName.trim());
      setSuccess(
        'Account created! Click the link sent to your inbox, then press "I\'ve Verified — Continue" below.',
      );
    } catch (err: unknown) {
      const parsed = formatAuthError(err);
      if (parsed.message) setError(parsed.message);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!email.trim().includes('@')) {
      setError('Enter your registered email address.');
      return;
    }
    setLoadingAction('submit');
    try {
      await resetPasswordEmail(email.trim());
      setSuccess('Password reset link sent. Check your inbox and spam folder.');
    } catch (err: unknown) {
      const parsed = formatAuthError(err);
      if (parsed.message) setError(parsed.message);
    } finally {
      setLoadingAction(null);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCompleteOnboarding) return;
    setError('');
    const resolvedName = fullName.trim() || existingEmail?.split('@')[0] || 'BIZCONNECT Member';
    if (selectedRoles.length === 0) {
      setError('Select at least one role.');
      return;
    }
    setLoadingAction('submit');
    try {
      await onCompleteOnboarding({
        fullName: resolvedName,
        mobile: mobile.trim(),
        location: location.trim() || 'Bengaluru, KA',
        roles: selectedRoles,
      });
    } catch (err: unknown) {
      const parsed = formatAuthError(err);
      setError(parsed.message || 'Failed to save profile.');
    } finally {
      setLoadingAction(null);
    }
  };

  const handleCheckVerification = async () => {
    if (!onRefreshVerification) return;
    setError('');
    setSuccess('');
    setLoadingAction('verify');
    try {
      const verified = await onRefreshVerification();
      if (!verified) {
        setError('Email is not verified yet. Open the verification link in your inbox, then try again.');
      }
    } catch (err: unknown) {
      const parsed = formatAuthError(err);
      setError(parsed.message || 'Could not check verification status.');
    } finally {
      setLoadingAction(null);
    }
  };

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#4F46E5] focus:border-[#4F46E5] transition-shadow';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={SPRING_SNAPPY}
        className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 sm:p-8 my-8 relative shadow-xl"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          aria-label="Close authentication modal"
          className="absolute top-5 right-5 p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer disabled:opacity-50"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-5">
          <BrandLogo />
          <h2 className="font-display text-2xl font-bold text-[#0F172A] mt-4">
            {needsEmailVerification
              ? 'Verify your email address'
              : mode === 'login'
                ? 'Welcome back'
                : mode === 'register'
                  ? 'Create your account'
                  : mode === 'forgot'
                    ? 'Reset your password'
                    : 'Choose your workspace roles'}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {needsEmailVerification
              ? `We sent a verification link to ${existingEmail || email || 'your inbox'}.`
              : mode === 'login'
                ? 'Sign in once to access your dashboards, listings, and BizTwin AI.'
                : mode === 'register'
                  ? 'Join with one or multiple roles across the business ecosystem.'
                  : mode === 'forgot'
                    ? 'We will send a password recovery link to your email.'
                    : 'Confirm your name and roles—everything else can be edited later.'}
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2.5">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span className="leading-relaxed">{error}</span>
            </div>
            {errorMeta?.needsDomainAuth && errorMeta.hostname && (
              <div className="pt-2 border-t border-rose-200/80 space-y-2">
                <div className="flex items-center justify-between gap-2 bg-white border border-rose-200 rounded-lg px-2.5 py-1.5">
                  <code className="font-mono text-[11px] text-[#0F172A] truncate">{errorMeta.hostname}</code>
                  <button
                    type="button"
                    onClick={() => void handleCopyDomain(errorMeta.hostname || '')}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0"
                  >
                    {copiedDomain ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                    {copiedDomain ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <a
                  href={getAuthorizedDomainsConsoleUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#4F46E5] hover:underline"
                >
                  Open Firebase Authorized Domains Settings
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
            {errorMeta?.suggestRedirect && (
              <div className="pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleGoogleRedirectAuth()}
                  className="w-full py-2 px-3 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-[#1E1B4B] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loadingAction === 'redirect' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Redirecting to Google...
                    </>
                  ) : (
                    'Sign in with Redirect Instead'
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        {success && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
        )}

        {needsEmailVerification ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-3">
              <Mail className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <div>
                <p className="font-semibold">Verification required to unlock your workspace</p>
                <p className="mt-1 text-amber-800 leading-relaxed">
                  Open the link sent to <span className="font-semibold">{existingEmail || email}</span>, then click continue below. Or sign in with Google for instant access.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCheckVerification}
              disabled={loading}
              className="w-full min-h-[42px] py-2.5 px-4 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              {loadingAction === 'verify' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              {loadingAction === 'verify' ? 'Checking...' : "I've Verified — Continue"}
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={loading}
                onClick={() =>
                  resendVerificationEmail()
                    .then(() => {
                      setError('');
                      setSuccess('Verification email re-sent.');
                    })
                    .catch((err) => setError(formatAuthError(err).message))
                }
                className="min-h-[40px] py-2 px-3 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                Resend Email
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleAuth}
                className="min-h-[40px] py-2 px-3 border border-slate-300 rounded-lg text-xs font-semibold text-[#0F172A] hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                Use Google Instead
              </button>
            </div>

            {onSwitchAccount && (
              <button
                type="button"
                disabled={loading}
                onClick={async () => {
                  await onSwitchAccount();
                  switchMode('login');
                }}
                className="w-full py-2 text-xs text-slate-600 hover:text-[#0F172A] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Use a different email address
              </button>
            )}
          </div>
        ) : mode === 'onboarding' ? (
          <form onSubmit={handleOnboardingSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
              <input
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className={inputClass}
                placeholder="Jordan Taylor"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Location <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  autoComplete="address-level2"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className={inputClass}
                  placeholder="Bengaluru, KA"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mobile <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="tel"
                  autoComplete="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className={inputClass}
                  placeholder="+91 98765 43210"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-medium text-slate-700">
                  Workspace Roles
                </label>
                <button
                  type="button"
                  onClick={() => setSelectedRoles(ALL_ROLES)}
                  className="text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                >
                  Select all 4 roles
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ROLE_OPTIONS.map((role) => {
                  const active = selectedRoles.includes(role.id);
                  return (
                    <button
                      type="button"
                      key={role.id}
                      onClick={() => toggleRole(role.id)}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'border-[#4F46E5] bg-indigo-50/70'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#0F172A]">{role.title}</span>
                        {active && <Check className="w-4 h-4 text-[#4F46E5] shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">{role.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[42px] py-2.5 px-4 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              {loadingAction === 'submit' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Preparing Workspace...
                </>
              ) : (
                <>
                  Enter Workspace
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          <>
            {(mode === 'login' || mode === 'register') && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-5" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => switchMode('login')}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    mode === 'login'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => switchMode('register')}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    mode === 'register'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  Create Account
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={loading}
              className="w-full min-h-[44px] py-2.5 px-4 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-sm font-semibold text-[#0F172A] flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {loadingAction === 'google' || isHydratingAuth ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#4F46E5]" />
                  <span>{isHydratingAuth ? 'Opening Your Workspace...' : 'Connecting Google Account...'}</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </>
              )}
            </button>

            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-xs text-slate-400">or use email</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            {mode === 'login' && (
              <form onSubmit={handleEmailLogin} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className={inputClass}
                    placeholder="you@business.com"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">Password</label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs text-[#4F46E5] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className={`${inputClass} pr-10`}
                      placeholder="Enter your password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[42px] py-2.5 px-4 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {loadingAction === 'submit' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    'Sign In'
                  )}
                </button>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={handleEmailRegister} className="space-y-3.5">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      className={inputClass}
                      placeholder="Alex Rivera"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className={inputClass}
                      placeholder="alex@company.com"
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Location <span className="text-slate-400 font-normal">(optional)</span>
                    </label>
                    <input
                      type="text"
                      autoComplete="address-level2"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className={inputClass}
                      placeholder="Bengaluru, KA"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mobile <span className="text-slate-400 font-normal">(optional)</span>
                    </label>
                    <input
                      type="tel"
                      autoComplete="tel"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      className={inputClass}
                      placeholder="+91 98765 43210"
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        className={`${inputClass} pr-10`}
                        placeholder="Min 6 characters"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Confirm Password</label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        className={`${inputClass} pr-10`}
                        placeholder="Repeat password"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      Select User Role(s)
                    </label>
                    <button
                      type="button"
                      onClick={() => setSelectedRoles(ALL_ROLES)}
                      className="text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                    >
                      Select all
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {ROLE_OPTIONS.map((role) => {
                      const active = selectedRoles.includes(role.id);
                      return (
                        <button
                          type="button"
                          key={role.id}
                          onClick={() => toggleRole(role.id)}
                          className={`text-left px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between cursor-pointer ${
                            active
                              ? 'border-[#4F46E5] bg-indigo-50 text-[#1E1B4B]'
                              : 'border-slate-200 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <span>{role.title}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[#4F46E5] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[42px] py-2.5 px-4 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {loadingAction === 'submit' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Creating Account...
                    </>
                  ) : (
                    'Create Account'
                  )}
                </button>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Registered Email</label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className={inputClass}
                    placeholder="you@business.com"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[42px] py-2.5 px-4 bg-[#0F172A] text-white text-sm font-semibold rounded-lg hover:bg-[#1E1B4B] disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {loadingAction === 'submit' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Sending Reset Link...
                    </>
                  ) : (
                    'Send Reset Link'
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full py-2 text-xs font-medium text-slate-600 hover:text-[#0F172A] cursor-pointer"
                >
                  Back to Sign In
                </button>
              </form>
            )}
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
