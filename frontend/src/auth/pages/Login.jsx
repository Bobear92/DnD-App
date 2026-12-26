import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import authService, { PASSWORD_MIN_LENGTH } from '../authService';
import { useAuth } from '../AuthContext';

function getPostLoginPath() {
  try {
    const stored = localStorage.getItem('selectedCampaign');
    if (stored) {
      const campaign = JSON.parse(stored);
      if (campaign?.id) return `/campaigns/${campaign.id}/dashboard`;
    }
  } catch {
    // fall through
  }
  return '/campaigns';
}

// The login form's own look (gold Cinzel labels, deep inputs). text-base on inputs: iOS zooms into anything smaller.
const LABEL = "font-['Cinzel',serif] text-xs font-semibold uppercase tracking-widest text-secondary-foreground sm:text-sm";
const INPUT =
  'min-h-11 rounded-md border border-primary/20 bg-black/40 px-3 py-3 text-base text-foreground transition-all placeholder:italic placeholder:text-[#c9b998]/40 focus:border-primary focus:bg-black/50 focus:outline-none focus:ring-[3px] focus:ring-primary/10 sm:px-4';

const Login = () => {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  // Set by the shared API client when the server rejected the stored login (src/lib/apiClient.js).
  const [searchParams] = useSearchParams();
  const sessionExpired = searchParams.get('expired') === '1';
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // Form states
  const [formData, setFormData] = useState({
    email: '',
    username: '',
    password: '',
    signupCode: '',
  });
  const [codeRequired, setCodeRequired] = useState(false);

  useEffect(() => {
    let ignore = false;
    authService.signupCodeRequired().then((required) => {
      if (!ignore && required) setCodeRequired(true);
    });
    return () => { ignore = true; };
  }, []);

  const handleInputChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
    setError(''); // Clear error on input
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    if (isLogin) {
      // Login
      const result = await authService.login({
        email: formData.email,
        password: formData.password,
      });

      if (result.success) {
        const userResult = await authService.getCurrentUser();
        if (userResult.success) {
          setUser(userResult.data);
          navigate(getPostLoginPath());
        } else {
          setError('Failed to load user data');
        }
      } else {
        setError(result.error);
      }
    } else {
      // Register
      if (formData.password.length < PASSWORD_MIN_LENGTH) {
        setError(`Password must be at least ${PASSWORD_MIN_LENGTH} characters`);
        setLoading(false);
        return;
      }
      const result = await authService.register({
        email: formData.email,
        username: formData.username,
        password: formData.password,
        ...(codeRequired ? { signup_code: formData.signupCode } : {}),
      });

      if (result.success) {
        // Auto-login after registration
        const loginResult = await authService.login({
          email: formData.email,
          password: formData.password,
        });

        if (loginResult.success) {
          const userResult = await authService.getCurrentUser();
          if (userResult.success) {
            setUser(userResult.data);
            navigate(getPostLoginPath());
          }
        }
      } else {
        if (result.codeRequired) setCodeRequired(true);
        setError(result.error);
      }
    }

    setLoading(false);
  };

  const toggleMode = () => {
    setIsLogin(!isLogin);
    setError('');
    setFormData({ email: '', username: '', password: '', signupCode: '' });
  };

  return (
    // Phone-first (docs/systems/responsive.md): the card fills a phone and caps at max-w-xl from sm. Was Login.css.
    <div className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-[#0a0a0a] font-['Lora',serif]">
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-[linear-gradient(135deg,#0a0a0a_0%,#1a1410_50%,#0a0a0a_100%)] before:absolute before:inset-0 before:bg-[radial-gradient(circle_at_20%_30%,rgba(212,175,55,0.05)_0%,transparent_50%),radial-gradient(circle_at_80%_70%,rgba(255,140,66,0.03)_0%,transparent_50%)] before:content-['']"
      />

      <div className="relative z-10 w-full max-w-xl p-4 sm:p-8 2xl:max-w-2xl">
        <div className="mb-6 text-center sm:mb-10">
          <h1 className="mb-2 font-['Cinzel',serif] text-[1.75rem] font-bold leading-tight tracking-wide text-primary [text-shadow:0_0_30px_rgba(212,175,55,0.15)] sm:text-[2.5rem] 2xl:text-5xl">
            Called to the Fire
          </h1>
          <p className="text-sm italic text-secondary-foreground sm:text-base">
            Come sit by the fire, and let&apos;s tell stories together.
          </p>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-primary/20 bg-[#1a1612] p-5 shadow-[0_10px_40px_rgba(0,0,0,0.5),0_0_0_1px_rgba(212,175,55,0.1)] before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-[linear-gradient(90deg,transparent,#d4af37,transparent)] before:opacity-50 before:content-[''] sm:p-10">
          <div className="mb-8 flex gap-2 rounded-lg border border-primary/10 bg-black/30 p-1">
            {/* Not cn(): tailwind-merge reads font-['Cinzel'] as a font WEIGHT and drops it beside font-semibold. */}
            {[['Login', true], ['Register', false]].map(([label, forLogin]) => (
              <button
                key={label}
                type="button"
                className={`min-h-11 flex-1 rounded-md px-4 py-2.5 font-['Cinzel',serif] text-sm font-semibold tracking-wide transition-all sm:px-6 sm:text-[0.95rem] ${
                  isLogin === forLogin
                    ? 'bg-gradient-to-br from-[#d4af37] to-[#ff8c42] text-[#0a0a0a] shadow-[0_4px_12px_rgba(212,175,55,0.3)]'
                    : 'text-secondary-foreground hover:text-foreground'
                }`}
                onClick={() => isLogin !== forLogin && toggleMode()}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-5 sm:gap-6">
            {sessionExpired && !error && (
              <div
                role="status"
                data-testid="session-expired"
                className="mb-3 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200"
              >
                Your session expired — please log in again.
              </div>
            )}
            {error && (
              <div className="flex items-center gap-3 rounded-md border border-[#d64545]/30 bg-[#d64545]/10 p-4 text-sm text-[#d64545]">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="shrink-0">
                  <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="2"/>
                  <path d="M8 4V9" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                  <circle cx="8" cy="12" r="0.5" fill="currentColor"/>
                </svg>
                {error}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <label htmlFor="email" className={LABEL}>Email</label>
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleInputChange}
                required
                placeholder="adventurer@example.com"
                autoComplete="email"
                className={INPUT}
              />
            </div>

            {!isLogin && (
              <div className="flex flex-col gap-2">
                <label htmlFor="username" className={LABEL}>Username</label>
                <input
                  type="text"
                  id="username"
                  name="username"
                  value={formData.username}
                  onChange={handleInputChange}
                  required
                  placeholder="Choose your adventurer name"
                  autoComplete="username"
                  className={INPUT}
                />
              </div>
            )}

            <div className="flex flex-col gap-2">
              <label htmlFor="password" className={LABEL}>Password</label>
              <input
                type="password"
                id="password"
                name="password"
                value={formData.password}
                onChange={handleInputChange}
                required
                placeholder="Enter your secret passphrase"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                minLength={isLogin ? undefined : PASSWORD_MIN_LENGTH}
                aria-describedby={isLogin ? undefined : 'password-hint'}
                className={INPUT}
              />
              {!isLogin && (
                <p id="password-hint" className="mt-1 text-xs text-muted-foreground">
                  At least {PASSWORD_MIN_LENGTH} characters.
                </p>
              )}
              {isLogin && (
                <p className="mt-1 text-right text-xs">
                  <Link to="/forgot-password" className="text-muted-foreground hover:text-foreground hover:underline">
                    Forgot password?
                  </Link>
                </p>
              )}
            </div>

            {/* After the password: a password manager takes the text field BEFORE it as the username. */}
            {!isLogin && codeRequired && (
              <div className="flex flex-col gap-2">
                <label htmlFor="signupCode" className={LABEL}>Sign-up code</label>
                <input
                  type="text"
                  id="signupCode"
                  name="signupCode"
                  value={formData.signupCode}
                  onChange={handleInputChange}
                  required
                  maxLength={200}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-describedby="signup-code-hint"
                  className={INPUT}
                />
                <p id="signup-code-hint" className="mt-1 text-xs text-muted-foreground">
                  Your Game Master gives you this. Capital letters matter.
                </p>
              </div>
            )}

            <button
              type="submit"
              className="flex min-h-11 items-center justify-center rounded-lg bg-gradient-to-br from-[#d4af37] to-[#ff8c42] px-6 py-3.5 font-['Cinzel',serif] text-sm font-bold uppercase tracking-widest text-[#0a0a0a] shadow-[0_4px_16px_rgba(212,175,55,0.3)] transition-all hover:-translate-y-0.5 hover:shadow-[0_6px_24px_rgba(212,175,55,0.4)] active:translate-y-0 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 sm:px-8 sm:text-base"
              disabled={loading}
            >
              {loading ? (
                <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-[#0a0a0a]/30 border-t-[#0a0a0a]" />
              ) : (
                isLogin ? 'Enter the Realm' : 'Begin Your Journey'
              )}
            </button>
          </form>

          <div className="mt-8 border-t border-primary/10 pt-6 text-center">
            <p className="text-sm text-secondary-foreground">
              {isLogin ? "New adventurer? " : "Already have an account? "}
              <button
                type="button"
                onClick={toggleMode}
                className="min-h-11 font-medium text-primary underline underline-offset-[3px] hover:text-[#ff8c42]"
              >
                {isLogin ? "Create an account" : "Login here"}
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;