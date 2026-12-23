import { useEffect, useState } from 'react';
import { useCustomAuth } from '../hooks/useCustomAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { Eye, EyeOff, Users, TrendingUp, Briefcase, Building2, UserCheck, ArrowLeft, CheckCircle2, ShieldCheck, Sun, Moon, ChevronRight } from 'lucide-react';
import { useTheme } from 'next-themes';
import Footer from '../components/Footer';
import { apiFetch } from '../lib/backendConfig';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export default function LoginPage({ resetToken: resetTokenProp }) {
  const { login, isLoggingIn } = useCustomAuth();
  const { isOnline } = useOnlineStatus();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const isDark = (resolvedTheme || theme || 'dark') !== 'light';
  const emblemSrc = isDark ? '/regen-emblem.svg' : '/regen-emblem-light.svg';

  // Portal & Flow State: 'portal' | 'login' | 'register' | 'forgot' | 'reset'
  const [portal, setPortal] = useState(null); // 'company' | 'employee'
  const [mode, setMode] = useState('portal');

  // Login Form State
  const [loginUserId, setLoginUserId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Company Registration State
  const [regCompanyName, setRegCompanyName] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regOtp, setRegOtp] = useState('');
  const [regOtpSent, setRegOtpSent] = useState(false);
  const [regOtpCooldown, setRegOtpCooldown] = useState(0);
  const [regVerificationToken, setRegVerificationToken] = useState('');
  const [regOtpBusy, setRegOtpBusy] = useState(false);
  const [regGst, setRegGst] = useState('');
  const [regGstVerified, setRegGstVerified] = useState(false);
  const [regGstLegalName, setRegGstLegalName] = useState('');
  const [regGstStatus, setRegGstStatus] = useState('');
  const [regGstBusy, setRegGstBusy] = useState(false);
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);

  // Forgot Password OTP State (separate for Company & Employee)
  const [fpEmail, setFpEmail] = useState('');
  const [fpOtp, setFpOtp] = useState('');
  const [fpStep, setFpStep] = useState('email'); // 'email' | 'otp' | 'password'
  const [fpCooldown, setFpCooldown] = useState(0);
  const [fpVerificationToken, setFpVerificationToken] = useState('');
  const [fpNewPassword, setFpNewPassword] = useState('');
  const [fpConfirmPassword, setFpConfirmPassword] = useState('');
  const [fpBusy, setFpBusy] = useState(false);

  const [resetToken, setResetToken] = useState(resetTokenProp || '');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    const tokenFromUrl = new URLSearchParams(window.location.search).get('resetToken') || '';
    const token = resetTokenProp || tokenFromUrl;
    if (token) {
      setResetToken(token);
      setMode('reset');
    }
  }, [resetTokenProp]);

  useEffect(() => {
    if (regOtpCooldown <= 0) return;
    const t = setTimeout(() => setRegOtpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [regOtpCooldown]);

  useEffect(() => {
    if (fpCooldown <= 0) return;
    const t = setTimeout(() => setFpCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [fpCooldown]);

  const selectPortal = (selected) => {
    setPortal(selected);
    setMode('login');
    setLoginUserId('');
    setLoginPassword('');
  };

  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    if (!isOnline) {
      toast.error('Internet connection is required to sign in.');
      return;
    }
    const activePortal = portal || 'company';
    const trimmedId = (loginUserId || '').trim();
    if (activePortal === 'employee' && !trimmedId.includes('@')) {
      toast.error('Please enter your registered employee email address');
      return;
    }
    try {
      const res = await login(trimmedId, (loginPassword || '').trim(), activePortal);
      if (res?.user?.requiresEmailVerification) {
        toast.info('Please verify your company email in Company Profile to complete migration.');
      }
    } catch (error) {
      console.error("Login failed", error);
      const msg = String(error?.message || '').toLowerCase();
      if (navigator.onLine !== false && (msg.includes('maintenance') || msg.includes('failed to fetch'))) {
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('server-maintenance'));
        return;
      }
      toast.error(error.message || "Login failed. Please check your credentials.");
    }
  };

  const handleSendRegOtp = async () => {
    const cleanEmail = regEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      toast.error('Enter a valid company email address first');
      return;
    }
    setRegOtpBusy(true);
    try {
      const res = await apiFetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, purpose: 'company_register', companyName: regCompanyName.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to send OTP');
      setRegOtpSent(true);
      setRegVerificationToken('');
      setRegOtpCooldown(Number(data?.cooldownSeconds || 60));
      toast.success('Verification OTP sent to your company email');
    } catch (err) {
      toast.error(err?.message || 'Failed to send OTP');
    } finally {
      setRegOtpBusy(false);
    }
  };

  const handleVerifyRegOtp = async () => {
    const cleanEmail = regEmail.trim().toLowerCase();
    if (!regOtp.trim()) {
      toast.error('Enter the 6-digit OTP');
      return;
    }
    setRegOtpBusy(true);
    try {
      const res = await apiFetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, purpose: 'company_register', otp: regOtp.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'OTP verification failed');
      setRegVerificationToken(data.verificationToken || '');
      toast.success('Company email verified');
    } catch (err) {
      toast.error(err?.message || 'OTP verification failed');
    } finally {
      setRegOtpBusy(false);
    }
  };

  const handleVerifyRegGst = async () => {
    const gst = regGst.trim().toUpperCase();
    if (!gst) {
      toast.error('Enter GSTIN first (or leave blank if not applicable)');
      return;
    }
    setRegGstBusy(true);
    try {
      const res = await apiFetch('/api/auth/verify-gst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gstNumber: gst }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRegGstVerified(false);
        setRegGstLegalName('');
        setRegGstStatus(data?.message || 'Verification failed');
        throw new Error(data?.message || 'GST verification failed');
      }
      setRegGst(data.gstNumber || gst);
      setRegGstVerified(true);
      setRegGstLegalName(data.legalName || '');
      setRegGstStatus(`Verified (${data.status || 'Active'})`);
      toast.success(`GST verified: ${data.legalName}`);
    } catch (err) {
      toast.error(err?.message || 'GST verification failed');
    } finally {
      setRegGstBusy(false);
    }
  };

  const handleRegisterCompany = async (e) => {
    e.preventDefault();
    if (!isOnline) {
      toast.error('Internet connection is required to register a company.');
      return;
    }
    if (!regVerificationToken) {
      toast.error('Please verify your company email with OTP first');
      return;
    }
    if (regGst.trim() && !regGstVerified) {
      toast.error('Please verify your GST number or leave GST blank if not applicable');
      return;
    }
    if (!regPassword || regPassword.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      toast.error('Password and Confirm Password do not match');
      return;
    }
    setIsRegistering(true);
    try {
      const res = await apiFetch('/api/auth/register-company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: regCompanyName.trim(),
          address: regAddress.trim(),
          mobile: regMobile.trim(),
          email: regEmail.trim().toLowerCase(),
          verificationToken: regVerificationToken,
          gstNumber: regGst.trim().toUpperCase(),
          password: regPassword,
          confirmPassword: regConfirmPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Company registration failed');
      toast.success('Company registered successfully! Please sign in with your email and password.');
      setMode('login');
      setPortal('company');
      setLoginUserId(regEmail.trim().toLowerCase());
      setLoginPassword('');
    } catch (err) {
      toast.error(err?.message || 'Company registration failed');
    } finally {
      setIsRegistering(false);
    }
  };

  const handleForgotSendOtp = async (e) => {
    if (e) e.preventDefault();
    const cleanEmail = fpEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      toast.error('Enter your registered email address');
      return;
    }
    setFpBusy(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, portal: portal || 'company' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Failed to send OTP');
      setFpStep('otp');
      setFpCooldown(Number(data?.cooldownSeconds || 60));
      toast.success('Password reset OTP sent to your email');
    } catch (err) {
      toast.error(err?.message || 'Failed to send OTP');
    } finally {
      setFpBusy(false);
    }
  };

  const handleForgotVerifyOtp = async (e) => {
    if (e) e.preventDefault();
    setFpBusy(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fpEmail.trim().toLowerCase(), portal: portal || 'company', otp: fpOtp.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Invalid OTP');
      setFpVerificationToken(data.verificationToken || '');
      setFpStep('password');
      toast.success('OTP verified. Set your new password.');
    } catch (err) {
      toast.error(err?.message || 'OTP verification failed');
    } finally {
      setFpBusy(false);
    }
  };

  const handleForgotResetPassword = async (e) => {
    if (e) e.preventDefault();
    if (!fpNewPassword || fpNewPassword.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (fpNewPassword !== fpConfirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    setFpBusy(true);
    try {
      const res = await apiFetch('/api/auth/forgot-password/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: fpEmail.trim().toLowerCase(),
          portal: portal || 'company',
          verificationToken: fpVerificationToken,
          newPassword: fpNewPassword,
          confirmPassword: fpConfirmPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'Password reset failed');
      toast.success('Password updated successfully. Please sign in.');
      setMode('login');
      setLoginUserId(fpEmail.trim().toLowerCase());
      setLoginPassword('');
      setFpStep('email');
      setFpOtp('');
      setFpVerificationToken('');
      setFpNewPassword('');
      setFpConfirmPassword('');
    } catch (err) {
      toast.error(err?.message || 'Password reset failed');
    } finally {
      setFpBusy(false);
    }
  };

  const handleResetPassword = async (e) => {
    if (e) e.preventDefault();
    if (!resetToken) {
      toast.error('Reset token is missing');
      return;
    }
    if (!resetNewPassword || resetNewPassword.length < 4) {
      toast.error('Password must be at least 4 characters');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    setIsResetting(true);
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, newPassword: resetNewPassword })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: 'Reset failed' }));
        throw new Error(err.message || 'Reset failed');
      }
      toast.success('Password reset successfully. Please login.');
      window.location.href = '/';
    } catch (e2) {
      toast.error(e2.message || 'Reset failed');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F2F8F5] dark:bg-[#03141a] text-[#102A1E] dark:text-[#E2F1EC] flex overflow-x-hidden font-sans transition-colors duration-200">
      {/* Left Hero Pane */}
      <div
        className="hidden lg:flex lg:flex-1 relative p-10 xl:p-14 2xl:p-16 flex-col justify-between overflow-hidden transition-colors duration-200 border-r border-[#DCECE3] dark:border-[#112A32]"
        style={{
          background: isDark
            ? "linear-gradient(135deg, rgba(3, 20, 26, 0.90) 0%, rgba(4, 25, 31, 0.72) 50%, rgba(3, 20, 26, 0.94) 100%), url('/login-bg.jpg') center/cover no-repeat"
            : "radial-gradient(circle at 15% 20%, rgba(16, 185, 129, 0.14) 0%, transparent 45%), radial-gradient(circle at 85% 80%, rgba(8, 122, 87, 0.12) 0%, transparent 50%), linear-gradient(145deg, #FFFFFF 0%, #F2FAF6 52%, #E5F5ED 100%)"
        }}
      >
        {/* Subtle decorative dot grid in Light Mode */}
        {!isDark && (
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.35]"
            style={{
              backgroundImage: "radial-gradient(#087A57 0.75px, transparent 0.75px)",
              backgroundSize: "24px 24px"
            }}
          />
        )}

        {/* Brand Logo in top-left */}
        <div className="relative z-10 flex items-center">
          <img src={emblemSrc} alt="ReGen" className="w-[155px] xl:w-[175px] h-auto object-contain" />
        </div>

        {/* Hero Content */}
        <div className="relative z-10 my-auto max-w-xl xl:max-w-2xl">
          <h1 className="login-hero-heading text-[40px] lg:text-[54px] xl:text-[60px] font-extrabold tracking-tight text-[#0C291E] dark:text-white leading-[1.08] mb-5">
            A Better<br />
            Workplace<br />
            <span className="text-[#087A57] dark:text-[#23EDCE]">Starts Here</span>
          </h1>
          <p className="login-hero-desc text-[18px] lg:text-[22px] xl:text-[24px] text-[#3B5E4E] dark:text-[#8EA99D] font-normal leading-[1.5] mb-8 xl:mb-10">
            Seamless attendance.<br />
            Stronger teams.<br />
            Greater productivity.
          </p>

          {/* Three Feature Highlight Badges */}
          <div className="space-y-4 max-w-md">
            {/* Feature 1 */}
            <div className="flex items-center gap-4 p-4 rounded-2xl bg-white/95 dark:bg-[#092226]/65 border border-[#D4E8DC] dark:border-[#16383b]/70 backdrop-blur-md transition-all hover:border-[#10B981]/60 dark:hover:border-[#23EDCE]/40 shadow-[0_8px_24px_-8px_rgba(12,41,30,0.08)] dark:shadow-sm">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#10B981]/15 to-[#059669]/10 dark:from-[#23EDCE]/15 dark:to-[#10B981]/10 border border-[#10B981]/25 dark:border-[#23EDCE]/25 flex items-center justify-center shrink-0 text-[#087A57] dark:text-[#23EDCE]">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[15px] font-semibold text-[#102A1E] dark:text-[#E2F1EC] leading-snug">Better Visibility</h3>
                <p className="text-[13px] text-[#4C6E5D] dark:text-[#8EA99D] mt-0.5">Track your workforce in real time</p>
              </div>
            </div>

            {/* Feature 2 */}
            <div className="flex items-center gap-4 p-4 rounded-2xl bg-white/95 dark:bg-[#092226]/65 border border-[#D4E8DC] dark:border-[#16383b]/70 backdrop-blur-md transition-all hover:border-[#10B981]/60 dark:hover:border-[#23EDCE]/40 shadow-[0_8px_24px_-8px_rgba(12,41,30,0.08)] dark:shadow-sm">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#10B981]/15 to-[#059669]/10 dark:from-[#23EDCE]/15 dark:to-[#10B981]/10 border border-[#10B981]/25 dark:border-[#23EDCE]/25 flex items-center justify-center shrink-0 text-[#087A57] dark:text-[#23EDCE]">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[15px] font-semibold text-[#102A1E] dark:text-[#E2F1EC] leading-snug">Higher Productivity</h3>
                <p className="text-[13px] text-[#4C6E5D] dark:text-[#8EA99D] mt-0.5">Streamline daily operations</p>
              </div>
            </div>

            {/* Feature 3 */}
            <div className="flex items-center gap-4 p-4 rounded-2xl bg-white/95 dark:bg-[#092226]/65 border border-[#D4E8DC] dark:border-[#16383b]/70 backdrop-blur-md transition-all hover:border-[#10B981]/60 dark:hover:border-[#23EDCE]/40 shadow-[0_8px_24px_-8px_rgba(12,41,30,0.08)] dark:shadow-sm">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#10B981]/15 to-[#059669]/10 dark:from-[#23EDCE]/15 dark:to-[#10B981]/10 border border-[#10B981]/25 dark:border-[#23EDCE]/25 flex items-center justify-center shrink-0 text-[#087A57] dark:text-[#23EDCE]">
                <Briefcase className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-[15px] font-semibold text-[#102A1E] dark:text-[#E2F1EC] leading-snug">Simpler Management</h3>
                <p className="text-[13px] text-[#4C6E5D] dark:text-[#8EA99D] mt-0.5">Everything in one place</p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs font-medium text-[#527464] dark:text-[#50726d]">
          © {new Date().getFullYear()} ReGen Innovations Inc. All rights reserved.
        </div>
      </div>

      {/* Right Login Pane */}
      <div
        className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8 lg:p-10 min-h-screen min-h-[100dvh] py-16 sm:py-10 relative bg-[#E3F1EA] dark:bg-[#03141a] overflow-y-auto overflow-x-hidden transition-colors duration-200"
      >
        {/* Radial Spotlight Centered Behind the Card */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: isDark
              ? 'radial-gradient(ellipse 70% 60% at 50% 48%, rgba(16, 185, 129, 0.16) 0%, rgba(8, 122, 87, 0.05) 50%, #03141a 90%)'
              : 'radial-gradient(ellipse 75% 65% at 50% 48%, rgba(16, 185, 129, 0.20) 0%, rgba(212, 236, 224, 0.85) 50%, #C7E4D5 100%)',
          }}
        />

        {/* Crisp Masked Architectural Grid Around the Card */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: isDark
              ? 'linear-gradient(to right, rgba(35, 237, 206, 0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(35, 237, 206, 0.07) 1px, transparent 1px)'
              : 'linear-gradient(to right, rgba(8, 122, 87, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(8, 122, 87, 0.14) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            WebkitMaskImage: 'radial-gradient(ellipse 72% 68% at 50% 50%, black 30%, transparent 100%)',
            maskImage: 'radial-gradient(ellipse 72% 68% at 50% 50%, black 30%, transparent 100%)',
          }}
        />

        {/* Top-Right Theme Switcher */}
        <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20">
          <button
            type="button"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl border border-[#C6DFD1] dark:border-[#1c3e46] bg-white/95 dark:bg-[#0c242b]/90 hover:bg-[#EAF6EF] dark:hover:bg-[#13333c] text-xs sm:text-sm font-semibold text-[#102A1E] dark:text-[#E2F1EC] shadow-sm backdrop-blur-md transition-all cursor-pointer"
          >
            {isDark ? (
              <>
                <Sun className="w-4 h-4 text-amber-400" />
                <span className="hidden sm:inline">Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[#087A57]" />
                <span className="hidden sm:inline">Dark Mode</span>
              </>
            )}
          </button>
        </div>

        {/* Floating Login Card */}
        <div className="w-full max-w-[540px] my-auto bg-white dark:bg-[#081b21]/95 border border-[#C6DFD1] dark:border-[#1a3d44] shadow-[0_24px_60px_-15px_rgba(12,41,30,0.16),0_4px_16px_-4px_rgba(12,41,30,0.08)] dark:shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] backdrop-blur-xl rounded-2xl sm:rounded-3xl p-7 sm:p-10 md:p-12 relative z-10 overflow-hidden transition-all">
          {/* Crisp Top Accent Hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 right-0 h-[3px] bg-gradient-to-r from-[#087A57]/40 via-[#10B981] to-[#23EDCE]/50"
          />
          {/* Header */}
          <div className="flex flex-col items-center text-center">
            {/* Centered ReGen Emblem */}
            <div className="flex justify-center mb-5">
              <img
                src={emblemSrc}
                alt="ReGen"
                className="h-16 sm:h-20 w-auto object-contain"
              />
            </div>
            <h2 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight text-[#0C291E] dark:text-white mb-2">
              {mode === 'portal'
                ? 'Welcome to ReGen'
                : mode === 'register'
                  ? 'Register Your Company'
                  : mode === 'forgot'
                    ? (portal === 'employee' ? 'Employee Password Recovery' : 'Company Password Recovery')
                    : portal === 'employee'
                      ? 'Employee Portal'
                      : portal === 'company'
                        ? 'Company Portal'
                        : 'Login to ReGen'}
            </h2>
            <p className="text-sm sm:text-base text-[#4C6E5D] dark:text-[#8EA99D] mb-7 leading-relaxed">
              {mode === 'portal'
                ? 'Select your portal to continue.'
                : mode === 'register'
                  ? 'Verify your company email to create a ReGen workspace.'
                  : mode === 'forgot'
                    ? 'Verify your registered email via OTP to reset your password.'
                    : portal === 'employee'
                      ? 'Sign in with your registered employee email address.'
                      : 'Sign in with your company owner or admin credentials.'}
            </p>
          </div>

          {mode === 'portal' ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => selectPortal('company')}
                className="w-full text-left p-5 sm:p-6 rounded-2xl bg-[#F8FCFA] hover:bg-white dark:bg-[#0f272e] dark:hover:bg-[#13333c] border border-[#D4E6DC] dark:border-[#1b3d45] hover:border-[#10B981] dark:hover:border-[#10B981]/60 hover:shadow-[0_12px_28px_-10px_rgba(16,185,129,0.22)] transition-all flex items-center gap-4 group cursor-pointer"
              >
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-gradient-to-br from-[#10B981]/15 to-[#059669]/10 dark:from-[#00A876]/20 dark:to-[#00A876]/10 border border-[#10B981]/30 dark:border-[#00A876]/30 flex items-center justify-center text-[#087A57] dark:text-[#23EDCE] shrink-0">
                  <Building2 className="w-7 h-7" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[17px] sm:text-[19px] font-bold text-[#0C291E] group-hover:text-[#087A57] dark:text-white dark:group-hover:text-[#23EDCE] transition-colors">Company Portal</div>
                  <div className="text-[13px] sm:text-sm text-[#4C6E5D] dark:text-[#8EA99D] mt-1 leading-relaxed">Company owners &amp; admins sign in or register a new company</div>
                </div>
                <ChevronRight className="w-5 h-5 text-[#7A9B8B] group-hover:text-[#087A57] dark:text-[#50726d] dark:group-hover:text-[#23EDCE] group-hover:translate-x-0.5 transition-all shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => selectPortal('employee')}
                className="w-full text-left p-5 sm:p-6 rounded-2xl bg-[#F8FCFA] hover:bg-white dark:bg-[#0f272e] dark:hover:bg-[#13333c] border border-[#D4E6DC] dark:border-[#1b3d45] hover:border-[#10B981] dark:hover:border-[#10B981]/60 hover:shadow-[0_12px_28px_-10px_rgba(16,185,129,0.22)] transition-all flex items-center gap-4 group cursor-pointer"
              >
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-gradient-to-br from-[#10B981]/15 to-[#059669]/10 dark:from-[#00A876]/20 dark:to-[#00A876]/10 border border-[#10B981]/30 dark:border-[#00A876]/30 flex items-center justify-center text-[#087A57] dark:text-[#23EDCE] shrink-0">
                  <UserCheck className="w-7 h-7" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-[17px] sm:text-[19px] font-bold text-[#0C291E] group-hover:text-[#087A57] dark:text-white dark:group-hover:text-[#23EDCE] transition-colors">Employee Portal</div>
                  <div className="text-[13px] sm:text-sm text-[#4C6E5D] dark:text-[#8EA99D] mt-1 leading-relaxed">Employees sign in using their registered email &amp; password</div>
                </div>
                <ChevronRight className="w-5 h-5 text-[#7A9B8B] group-hover:text-[#087A57] dark:text-[#50726d] dark:group-hover:text-[#23EDCE] group-hover:translate-x-0.5 transition-all shrink-0" />
              </button>

              <div className="pt-4 text-center text-xs text-[#5E7D6E] dark:text-[#6b8c85]">
                Made with <span className="text-red-500">❤️</span> by Krishub
              </div>
            </div>
          ) : mode === 'login' ? (
            <div className="space-y-4">
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-2 text-left">
                  <Label htmlFor="loginUserId" className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">
                    {portal === 'employee' ? 'Employee Email' : 'Company Email'}
                  </Label>
                  <Input
                    id="loginUserId"
                    type={portal === 'employee' ? 'email' : 'text'}
                    value={loginUserId}
                    onChange={(e) => setLoginUserId(e.target.value)}
                    required
                    placeholder={portal === 'employee' ? 'employee@company.com' : 'company@domain.com'}
                    className="h-12 text-sm sm:text-[15px] bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] rounded-xl focus-visible:ring-2 focus-visible:ring-[#10B981]/25 focus-visible:border-[#10B981]"
                  />
                </div>

                <div className="space-y-2 text-left">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="loginPassword" className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">
                      Password
                    </Label>
                    <button
                      type="button"
                      onClick={() => {
                        setFpEmail(loginUserId.includes('@') ? loginUserId : '');
                        setFpStep('email');
                        setFpOtp('');
                        setFpVerificationToken('');
                        setMode('forgot');
                      }}
                      className="text-xs sm:text-[13px] text-[#087A57] dark:text-[#23EDCE] hover:underline font-semibold"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      id="loginPassword"
                      type={showPassword ? "text" : "password"}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                      placeholder="Enter your password"
                      className="h-12 pr-11 text-sm sm:text-[15px] bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] rounded-xl focus-visible:ring-2 focus-visible:ring-[#10B981]/25 focus-visible:border-[#10B981]"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowPassword(prev => !prev)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#5E7D6E] hover:text-[#087A57] dark:text-[#688a84] dark:hover:text-[#23EDCE] transition-colors"
                      title={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full h-12 text-[15px] font-semibold rounded-xl bg-gradient-to-r from-[#087A57] to-[#10B981] hover:from-[#06694A] hover:to-[#0EA572] text-white shadow-[0_8px_20px_-6px_rgba(8,122,87,0.45)] dark:shadow-[0_4px_16px_rgba(0,168,118,0.35)] transition-all flex items-center justify-center gap-2 mt-2"
                >
                  {isLoggingIn ? (
                    <span className="flex items-center gap-2">
                      <span className="h-4 w-4 border-2 border-white/50 border-t-white rounded-full animate-spin" />
                      Verifying...
                    </span>
                  ) : (
                    "Sign In"
                  )}
                </Button>
              </form>

              {portal === 'company' && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMode('register')}
                  className="w-full h-11 rounded-xl bg-[#F2FAF6] hover:bg-[#E3F5EC] dark:bg-[#0c242b] dark:hover:bg-[#112d35] border-[#BFE0CE] dark:border-[#1c3e46] text-[#087A57] dark:text-[#23EDCE] text-sm font-semibold"
                >
                  Register Your Company
                </Button>
              )}

              <button
                type="button"
                onClick={() => { setMode('portal'); setPortal(null); }}
                className="w-full flex items-center justify-center gap-1.5 text-sm font-medium text-[#4C6E5D] hover:text-[#0C291E] dark:text-[#8EA99D] dark:hover:text-white pt-1"
              >
                <ArrowLeft className="w-4 h-4" /> Switch Portal
              </button>

              <div className="pt-2 text-center text-xs text-[#5E7D6E] dark:text-[#6b8c85]">
                Made with <span className="text-red-500">❤️</span> by Krishub
              </div>
            </div>
          ) : mode === 'register' ? (
            <form onSubmit={handleRegisterCompany} className="space-y-3.5 text-left max-h-[65vh] overflow-y-auto pr-1">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">Company Name *</Label>
                <Input value={regCompanyName} onChange={(e) => setRegCompanyName(e.target.value)} required placeholder="Acme Pvt Ltd" className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] text-sm rounded-xl focus-visible:ring-2 focus-visible:ring-[#10B981]/25 focus-visible:border-[#10B981]" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">Company Address *</Label>
                <Input value={regAddress} onChange={(e) => setRegAddress(e.target.value)} required placeholder="Street, City, State" className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] text-sm rounded-xl focus-visible:ring-2 focus-visible:ring-[#10B981]/25 focus-visible:border-[#10B981]" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">Mobile Number *</Label>
                <Input value={regMobile} onChange={(e) => setRegMobile(e.target.value)} required placeholder="+91 98765 43210" className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] text-sm rounded-xl focus-visible:ring-2 focus-visible:ring-[#10B981]/25 focus-visible:border-[#10B981]" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">Company Email *</Label>
                <div className="flex gap-2">
                  <Input
                    type="email"
                    value={regEmail}
                    onChange={(e) => { setRegEmail(e.target.value); setRegVerificationToken(''); setRegOtpSent(false); }}
                    required
                    placeholder="owner@company.com"
                    className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] text-sm rounded-xl flex-1 focus-visible:ring-2 focus-visible:ring-[#10B981]/25 focus-visible:border-[#10B981]"
                  />
                  <Button
                    type="button"
                    disabled={regOtpBusy || regOtpCooldown > 0}
                    onClick={handleSendRegOtp}
                    className="h-11 px-3.5 rounded-xl bg-gradient-to-r from-[#087A57] to-[#10B981] hover:from-[#06694A] hover:to-[#0EA572] text-white text-xs sm:text-sm font-semibold shrink-0"
                  >
                    {regOtpCooldown > 0 ? `${regOtpCooldown}s` : (regOtpSent ? 'Resend' : 'Send OTP')}
                  </Button>
                </div>
              </div>

              {(regOtpSent || regVerificationToken) && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">Email OTP *</Label>
                  <div className="flex gap-2">
                    <Input
                      value={regOtp}
                      onChange={(e) => setRegOtp(e.target.value)}
                      placeholder="6-digit OTP"
                      maxLength={6}
                      disabled={!!regVerificationToken}
                      className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] text-sm rounded-xl flex-1"
                    />
                    <Button
                      type="button"
                      disabled={regOtpBusy || !!regVerificationToken}
                      onClick={handleVerifyRegOtp}
                      className="h-11 px-3.5 rounded-xl bg-[#F2FAF6] hover:bg-[#E3F5EC] dark:bg-[#0c242b] dark:hover:bg-[#112d35] border border-[#BFE0CE] dark:border-[#1c3e46] text-[#087A57] dark:text-[#23EDCE] text-xs sm:text-sm font-semibold shrink-0"
                    >
                      {regVerificationToken ? <span className="flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> Verified</span> : 'Verify OTP'}
                    </Button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">GST Number (Optional)</Label>
                <div className="flex gap-2">
                  <Input
                    value={regGst}
                    onChange={(e) => { setRegGst(e.target.value.toUpperCase()); setRegGstVerified(false); setRegGstLegalName(''); setRegGstStatus(''); }}
                    placeholder="15-digit GSTIN (optional)"
                    maxLength={15}
                    className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] text-sm rounded-xl flex-1"
                  />
                  <Button
                    type="button"
                    disabled={regGstBusy || !regGst.trim()}
                    onClick={handleVerifyRegGst}
                    className="h-11 px-3.5 rounded-xl bg-[#F2FAF6] hover:bg-[#E3F5EC] dark:bg-[#0c242b] dark:hover:bg-[#112d35] border border-[#BFE0CE] dark:border-[#1c3e46] text-[#087A57] dark:text-[#23EDCE] text-xs sm:text-sm font-semibold shrink-0"
                  >
                    {regGstBusy ? 'Checking...' : 'Verify GST'}
                  </Button>
                </div>
                {regGstVerified && regGstLegalName && (
                  <p className="text-xs text-[#087A57] dark:text-[#23EDCE] flex items-center gap-1 mt-1 font-medium">
                    <ShieldCheck className="w-4 h-4 shrink-0" /> {regGstLegalName} ({regGstStatus})
                  </p>
                )}
                {!regGstVerified && regGstStatus && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">{regGstStatus}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">Password *</Label>
                  <Input type="password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} required placeholder="Min 6 chars" className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] text-sm rounded-xl" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">Confirm *</Label>
                  <Input type="password" value={regConfirmPassword} onChange={(e) => setRegConfirmPassword(e.target.value)} required placeholder="Re-enter" className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] text-sm rounded-xl" />
                </div>
              </div>

              <Button
                type="submit"
                disabled={isRegistering}
                className="w-full h-12 text-sm font-semibold rounded-xl bg-gradient-to-r from-[#065F46] to-[#087A57] hover:from-[#054E3A] hover:to-[#06694A] dark:from-[#065F46] dark:to-[#047857] dark:hover:from-[#047857] dark:hover:to-[#059669] text-white shadow-[0_8px_20px_-6px_rgba(6,95,70,0.5)] mt-2 cursor-pointer"
              >
                {isRegistering ? 'Creating Company...' : 'Create Company Account'}
              </Button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full flex items-center justify-center gap-1.5 text-sm font-medium text-[#4C6E5D] hover:text-[#0C291E] dark:text-[#8EA99D] dark:hover:text-white pt-1"
              >
                <ArrowLeft className="w-4 h-4" /> Back to Company Login
              </button>
            </form>
          ) : mode === 'forgot' ? (
            <div className="space-y-4 text-left">
              {fpStep === 'email' && (
                <form onSubmit={handleForgotSendOtp} className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">
                      Registered {portal === 'employee' ? 'Employee' : 'Company'} Email
                    </Label>
                    <Input
                      type="email"
                      value={fpEmail}
                      onChange={(e) => setFpEmail(e.target.value)}
                      required
                      placeholder="name@company.com"
                      className="h-12 text-sm sm:text-[15px] bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] rounded-xl"
                    />
                  </div>
                  <Button type="submit" disabled={fpBusy} className="w-full h-12 text-[15px] font-semibold rounded-xl bg-gradient-to-r from-[#087A57] to-[#10B981] hover:from-[#06694A] hover:to-[#0EA572] text-white shadow-[0_8px_20px_-6px_rgba(8,122,87,0.45)]">
                    {fpBusy ? 'Sending OTP...' : 'Send Reset OTP'}
                  </Button>
                </form>
              )}

              {fpStep === 'otp' && (
                <form onSubmit={handleForgotVerifyOtp} className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">Enter 6-Digit OTP</Label>
                    <Input
                      value={fpOtp}
                      onChange={(e) => setFpOtp(e.target.value)}
                      required
                      maxLength={6}
                      placeholder="123456"
                      className="h-12 text-sm sm:text-[15px] bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] rounded-xl"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" disabled={fpBusy} className="flex-1 h-12 text-[15px] font-semibold rounded-xl bg-gradient-to-r from-[#087A57] to-[#10B981] hover:from-[#06694A] hover:to-[#0EA572] text-white">
                      {fpBusy ? 'Verifying...' : 'Verify OTP'}
                    </Button>
                    <Button type="button" variant="outline" disabled={fpBusy || fpCooldown > 0} onClick={handleForgotSendOtp} className="h-12 px-4 rounded-xl bg-[#F2FAF6] hover:bg-[#E3F5EC] dark:bg-[#0c242b] dark:hover:bg-[#112d35] border-[#BFE0CE] dark:border-[#1c3e46] text-[#087A57] dark:text-[#23EDCE] text-sm font-semibold">
                      {fpCooldown > 0 ? `${fpCooldown}s` : 'Resend'}
                    </Button>
                  </div>
                </form>
              )}

              {fpStep === 'password' && (
                <form onSubmit={handleForgotResetPassword} className="space-y-4">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">New Password</Label>
                    <Input type="password" value={fpNewPassword} onChange={(e) => setFpNewPassword(e.target.value)} required placeholder="Min 6 characters" className="h-12 text-sm sm:text-[15px] bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] rounded-xl" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">Confirm Password</Label>
                    <Input type="password" value={fpConfirmPassword} onChange={(e) => setFpConfirmPassword(e.target.value)} required placeholder="Re-enter password" className="h-12 text-sm sm:text-[15px] bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] rounded-xl" />
                  </div>
                  <Button type="submit" disabled={fpBusy} className="w-full h-12 text-[15px] font-semibold rounded-xl bg-gradient-to-r from-[#087A57] to-[#10B981] hover:from-[#06694A] hover:to-[#0EA572] text-white shadow-[0_8px_20px_-6px_rgba(8,122,87,0.45)]">
                    {fpBusy ? 'Updating...' : 'Update Password'}
                  </Button>
                </form>
              )}

              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full flex items-center justify-center gap-1.5 text-sm font-medium text-[#4C6E5D] hover:text-[#0C291E] dark:text-[#8EA99D] dark:hover:text-white pt-1"
              >
                <ArrowLeft className="w-4 h-4" /> Back to Login
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#F5FAF7] dark:bg-[#0f272e] border border-[#D4E6DC] dark:border-[#1b3d45]">
                <h3 className="text-[15px] font-semibold text-[#0C291E] dark:text-white mb-1">Reset Password</h3>
                <p className="text-xs sm:text-[13px] text-[#4C6E5D] dark:text-[#8EA99D]">Open the link from admin/owner or paste token below.</p>
              </div>

              <form onSubmit={handleResetPassword} className="space-y-4">
                <div className="space-y-1.5 text-left">
                  <Label htmlFor="resetToken" className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">
                    Reset Token
                  </Label>
                  <Input
                    id="resetToken"
                    name="resetToken"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste reset token"
                    className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] rounded-xl text-sm"
                    autoComplete="off"
                  />
                </div>

                <div className="space-y-1.5 text-left">
                  <Label htmlFor="resetNewPassword" className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">
                    New Password
                  </Label>
                  <Input
                    id="resetNewPassword"
                    name="newPassword"
                    type="password"
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] rounded-xl text-sm"
                    autoComplete="new-password"
                  />
                </div>

                <div className="space-y-1.5 text-left">
                  <Label htmlFor="resetConfirmPassword" className="text-xs font-semibold uppercase tracking-wider text-[#234737] dark:text-[#CBD5E1]">
                    Confirm Password
                  </Label>
                  <Input
                    id="resetConfirmPassword"
                    name="confirmPassword"
                    type="password"
                    value={resetConfirmPassword}
                    onChange={(e) => setResetConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="h-11 bg-[#F8FCFA] focus:bg-white dark:bg-[#0f272e] dark:focus:bg-[#0f272e] border-[#CBE0D4] dark:border-[#1b3d45] text-[#0C291E] dark:text-white placeholder:text-[#88A395] dark:placeholder:text-[#50726d] rounded-xl text-sm"
                    autoComplete="new-password"
                  />
                </div>

                <Button
                  type="submit"
                  className="w-full h-12 text-[15px] font-semibold rounded-xl bg-gradient-to-r from-[#087A57] to-[#10B981] hover:from-[#06694A] hover:to-[#0EA572] text-white shadow-[0_8px_20px_-6px_rgba(8,122,87,0.45)] mt-2"
                  disabled={isResetting}
                >
                  {isResetting ? 'Resetting...' : 'Reset Password'}
                </Button>
              </form>

              <Button
                variant="outline"
                className="w-full h-11 rounded-xl bg-[#F2FAF6] hover:bg-[#E3F5EC] dark:bg-[#0c242b] dark:hover:bg-[#112d35] border-[#BFE0CE] dark:border-[#1c3e46] text-[#087A57] dark:text-[#D1E3DC] text-sm font-semibold"
                onClick={() => setMode('login')}
              >
                Back to Login
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
