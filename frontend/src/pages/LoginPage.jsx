import { useEffect, useState } from 'react';
import { useCustomAuth } from '../hooks/useCustomAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { Eye, EyeOff, Users, TrendingUp, Briefcase, Building2, UserCheck, ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import Footer from '../components/Footer';
import { apiFetch } from '../lib/backendConfig';

export default function LoginPage({ resetToken: resetTokenProp }) {
  const { login, isLoggingIn } = useCustomAuth();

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
      if (msg.includes('maintenance') || msg.includes('failed to fetch')) {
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
    <div className="dark min-h-screen w-full bg-[#03141a] text-[#E2F1EC] flex overflow-x-hidden font-sans">
      {/* Left Hero Pane (Matching Design 3: Feature Highlight) */}
      <div 
        className="hidden lg:flex lg:flex-1 relative p-10 xl:p-14 2xl:p-16 flex-col justify-between"
        style={{
          background: "linear-gradient(135deg, rgba(3, 20, 26, 0.90) 0%, rgba(4, 25, 31, 0.72) 50%, rgba(3, 20, 26, 0.94) 100%), url('/login-bg.jpg') center/cover no-repeat"
        }}
      >
        {/* Brand Logo in top-left */}
        <div className="flex items-center">
          <img src="/regen-emblem.svg" alt="ReGen" className="w-[135px] xl:w-[145px] h-auto object-contain" />
        </div>

        {/* Hero Content */}
        <div className="my-auto max-w-xl xl:max-w-2xl">
          <h1 className="login-hero-heading text-[38px] lg:text-[54px] xl:text-[58px] font-extrabold tracking-tight text-white leading-[1.10] mb-5">
            A Better<br />
            Workplace<br />
            Starts Here
          </h1>
          <p className="login-hero-desc text-[18px] lg:text-[22px] xl:text-[24px] text-[#8EA99D] font-normal leading-[1.5] mb-8 xl:mb-9">
            Seamless attendance.<br />
            Stronger teams.<br />
            Greater productivity.
          </p>

          {/* Three Feature Highlight Badges */}
          <div className="space-y-3.5 max-w-md">
            {/* Feature 1 */}
            <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[#092226]/65 border border-[#16383b]/70 backdrop-blur-md transition-all hover:border-[#23EDCE]/40 shadow-sm">
              <div className="w-11 h-11 rounded-xl bg-[#23EDCE]/12 border border-[#23EDCE]/25 flex items-center justify-center shrink-0 text-[#23EDCE]">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#E2F1EC] leading-snug">Better Visibility</h3>
                <p className="text-xs text-[#8EA99D] mt-0.5">Track your workforce in real time</p>
              </div>
            </div>

            {/* Feature 2 */}
            <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[#092226]/65 border border-[#16383b]/70 backdrop-blur-md transition-all hover:border-[#23EDCE]/40 shadow-sm">
              <div className="w-11 h-11 rounded-xl bg-[#23EDCE]/12 border border-[#23EDCE]/25 flex items-center justify-center shrink-0 text-[#23EDCE]">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#E2F1EC] leading-snug">Higher Productivity</h3>
                <p className="text-xs text-[#8EA99D] mt-0.5">Streamline daily operations</p>
              </div>
            </div>

            {/* Feature 3 */}
            <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[#092226]/65 border border-[#16383b]/70 backdrop-blur-md transition-all hover:border-[#23EDCE]/40 shadow-sm">
              <div className="w-11 h-11 rounded-xl bg-[#23EDCE]/12 border border-[#23EDCE]/25 flex items-center justify-center shrink-0 text-[#23EDCE]">
                <Briefcase className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#E2F1EC] leading-snug">Simpler Management</h3>
                <p className="text-xs text-[#8EA99D] mt-0.5">Everything in one place</p>
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-[#50726d]">
          © {new Date().getFullYear()} ReGen Innovations Inc. All rights reserved.
        </div>
      </div>

      {/* Right Login Pane */}
      <div className="flex-1 flex flex-col items-center justify-center p-3.5 sm:p-8 lg:p-10 min-h-screen min-h-[100dvh] py-6 sm:py-10 relative bg-[#03141a] overflow-y-auto">
        {/* Ambient Teal Glow */}
        <div className="absolute top-1/4 right-1/4 w-72 sm:w-96 h-72 sm:h-96 bg-[#10B981]/10 rounded-full blur-[100px] pointer-events-none" />

        {/* Floating Login Card */}
        <div className="w-full max-w-md my-auto bg-[#081b21]/90 border border-[#1a3d44] shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] backdrop-blur-xl rounded-2xl sm:rounded-3xl p-5 sm:p-8 md:p-10 relative z-10 transition-all">
          {/* Header */}
          <div className="flex flex-col items-center text-center">
            {/* Centered ReGen Emblem */}
            <div className="flex justify-center mb-4">
              <img
                src="/regen-emblem.svg"
                alt="ReGen"
                className="h-12 w-auto object-contain"
              />
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-white mb-1.5">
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
            <p className="text-xs sm:text-sm text-[#8EA99D] mb-6">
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
            <div className="space-y-3.5">
              <button
                type="button"
                onClick={() => selectPortal('company')}
                className="w-full text-left p-4 rounded-2xl bg-[#0f272e] hover:bg-[#13333c] border border-[#1b3d45] hover:border-[#10B981]/60 transition-all flex items-center gap-3.5 group"
              >
                <div className="w-11 h-11 rounded-xl bg-[#00A876]/15 border border-[#00A876]/30 flex items-center justify-center text-[#23EDCE] shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-bold text-white group-hover:text-[#23EDCE] transition-colors">Company Portal</div>
                  <div className="text-xs text-[#8EA99D] mt-0.5">Company owners &amp; admins sign in or register a new company</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => selectPortal('employee')}
                className="w-full text-left p-4 rounded-2xl bg-[#0f272e] hover:bg-[#13333c] border border-[#1b3d45] hover:border-[#10B981]/60 transition-all flex items-center gap-3.5 group"
              >
                <div className="w-11 h-11 rounded-xl bg-[#00A876]/15 border border-[#00A876]/30 flex items-center justify-center text-[#23EDCE] shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <div className="text-sm font-bold text-white group-hover:text-[#23EDCE] transition-colors">Employee Portal</div>
                  <div className="text-xs text-[#8EA99D] mt-0.5">Employees sign in using their registered email &amp; password</div>
                </div>
              </button>

              <div className="pt-4 text-center text-[11px] text-[#6b8c85]">
                Made with <span className="text-red-500">❤️</span> by Krishub
              </div>
            </div>
          ) : mode === 'login' ? (
            <div className="space-y-4">
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5 text-left">
                  <Label htmlFor="loginUserId" className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                    {portal === 'employee' ? 'Employee Email' : 'Company Email'}
                  </Label>
                  <Input 
                    id="loginUserId" 
                    type={portal === 'employee' ? 'email' : 'text'}
                    value={loginUserId} 
                    onChange={(e) => setLoginUserId(e.target.value)} 
                    required 
                    placeholder={portal === 'employee' ? 'employee@company.com' : 'company@domain.com'} 
                    className="h-11 bg-[#0f272e] border-[#1b3d45] text-white placeholder:text-[#50726d] rounded-xl focus-visible:ring-1 focus-visible:ring-[#10B981] focus-visible:border-[#10B981]"
                  />
                </div>

                <div className="space-y-1.5 text-left">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="loginPassword" className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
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
                      className="text-xs text-[#23EDCE] hover:underline font-medium"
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
                      className="h-11 pr-10 bg-[#0f272e] border-[#1b3d45] text-white placeholder:text-[#50726d] rounded-xl focus-visible:ring-1 focus-visible:ring-[#10B981] focus-visible:border-[#10B981]"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowPassword(prev => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#688a84] hover:text-[#23EDCE] transition-colors"
                      title={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full h-11 text-sm font-semibold rounded-xl bg-[#00A876] hover:bg-[#00B982] active:bg-[#009668] text-white shadow-[0_4px_16px_rgba(0,168,118,0.35)] transition-all flex items-center justify-center gap-2 mt-2"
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
                  className="w-full h-10 rounded-xl bg-[#0c242b] hover:bg-[#112d35] border-[#1c3e46] text-[#23EDCE] text-xs font-semibold"
                >
                  Register Your Company
                </Button>
              )}

              <button
                type="button"
                onClick={() => { setMode('portal'); setPortal(null); }}
                className="w-full flex items-center justify-center gap-1.5 text-xs text-[#8EA99D] hover:text-white pt-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Switch Portal
              </button>

              <div className="pt-2 text-center text-[11px] text-[#6b8c85]">
                Made with <span className="text-red-500">❤️</span> by Krishub
              </div>
            </div>
          ) : mode === 'register' ? (
            <form onSubmit={handleRegisterCompany} className="space-y-3 text-left max-h-[65vh] overflow-y-auto pr-1">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#CBD5E1]">Company Name *</Label>
                <Input value={regCompanyName} onChange={(e) => setRegCompanyName(e.target.value)} required placeholder="Acme Pvt Ltd" className="h-10 bg-[#0f272e] border-[#1b3d45] text-white text-xs rounded-xl" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#CBD5E1]">Company Address *</Label>
                <Input value={regAddress} onChange={(e) => setRegAddress(e.target.value)} required placeholder="Street, City, State" className="h-10 bg-[#0f272e] border-[#1b3d45] text-white text-xs rounded-xl" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#CBD5E1]">Mobile Number *</Label>
                <Input value={regMobile} onChange={(e) => setRegMobile(e.target.value)} required placeholder="+91 98765 43210" className="h-10 bg-[#0f272e] border-[#1b3d45] text-white text-xs rounded-xl" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#CBD5E1]">Company Email *</Label>
                <div className="flex gap-2">
                  <Input
                    type="email"
                    value={regEmail}
                    onChange={(e) => { setRegEmail(e.target.value); setRegVerificationToken(''); setRegOtpSent(false); }}
                    required
                    placeholder="owner@company.com"
                    className="h-10 bg-[#0f272e] border-[#1b3d45] text-white text-xs rounded-xl flex-1"
                  />
                  <Button
                    type="button"
                    disabled={regOtpBusy || regOtpCooldown > 0}
                    onClick={handleSendRegOtp}
                    className="h-10 px-3 rounded-xl bg-[#00A876] hover:bg-[#00B982] text-white text-xs font-semibold shrink-0"
                  >
                    {regOtpCooldown > 0 ? `${regOtpCooldown}s` : (regOtpSent ? 'Resend' : 'Send OTP')}
                  </Button>
                </div>
              </div>

              {(regOtpSent || regVerificationToken) && (
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#CBD5E1]">Email OTP *</Label>
                  <div className="flex gap-2">
                    <Input
                      value={regOtp}
                      onChange={(e) => setRegOtp(e.target.value)}
                      placeholder="6-digit OTP"
                      maxLength={6}
                      disabled={!!regVerificationToken}
                      className="h-10 bg-[#0f272e] border-[#1b3d45] text-white text-xs rounded-xl flex-1"
                    />
                    <Button
                      type="button"
                      disabled={regOtpBusy || !!regVerificationToken}
                      onClick={handleVerifyRegOtp}
                      className="h-10 px-3 rounded-xl bg-[#0c242b] border border-[#1c3e46] text-[#23EDCE] text-xs font-semibold shrink-0"
                    >
                      {regVerificationToken ? <span className="flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Verified</span> : 'Verify OTP'}
                    </Button>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#CBD5E1]">GST Number (Optional)</Label>
                <div className="flex gap-2">
                  <Input
                    value={regGst}
                    onChange={(e) => { setRegGst(e.target.value.toUpperCase()); setRegGstVerified(false); setRegGstLegalName(''); setRegGstStatus(''); }}
                    placeholder="15-digit GSTIN (optional)"
                    maxLength={15}
                    className="h-10 bg-[#0f272e] border-[#1b3d45] text-white text-xs rounded-xl flex-1"
                  />
                  <Button
                    type="button"
                    disabled={regGstBusy || !regGst.trim()}
                    onClick={handleVerifyRegGst}
                    className="h-10 px-3 rounded-xl bg-[#0c242b] border border-[#1c3e46] text-[#23EDCE] text-xs font-semibold shrink-0"
                  >
                    {regGstBusy ? 'Checking...' : 'Verify GST'}
                  </Button>
                </div>
                {regGstVerified && regGstLegalName && (
                  <p className="text-[11px] text-[#23EDCE] flex items-center gap-1 mt-1">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> {regGstLegalName} ({regGstStatus})
                  </p>
                )}
                {!regGstVerified && regGstStatus && (
                  <p className="text-[11px] text-amber-400 mt-1">{regGstStatus}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#CBD5E1]">Password *</Label>
                  <Input type="password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} required placeholder="Min 6 chars" className="h-10 bg-[#0f272e] border-[#1b3d45] text-white text-xs rounded-xl" />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold uppercase tracking-wider text-[#CBD5E1]">Confirm *</Label>
                  <Input type="password" value={regConfirmPassword} onChange={(e) => setRegConfirmPassword(e.target.value)} required placeholder="Re-enter" className="h-10 bg-[#0f272e] border-[#1b3d45] text-white text-xs rounded-xl" />
                </div>
              </div>

              <Button
                type="submit"
                disabled={isRegistering || !regVerificationToken}
                className="w-full h-11 text-xs font-semibold rounded-xl bg-[#00A876] hover:bg-[#00B982] text-white mt-2"
              >
                {isRegistering ? 'Creating Company...' : 'Create Company Account'}
              </Button>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full flex items-center justify-center gap-1.5 text-xs text-[#8EA99D] hover:text-white pt-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Company Login
              </button>
            </form>
          ) : mode === 'forgot' ? (
            <div className="space-y-4 text-left">
              {fpStep === 'email' && (
                <form onSubmit={handleForgotSendOtp} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                      Registered {portal === 'employee' ? 'Employee' : 'Company'} Email
                    </Label>
                    <Input
                      type="email"
                      value={fpEmail}
                      onChange={(e) => setFpEmail(e.target.value)}
                      required
                      placeholder="name@company.com"
                      className="h-11 bg-[#0f272e] border-[#1b3d45] text-white rounded-xl"
                    />
                  </div>
                  <Button type="submit" disabled={fpBusy} className="w-full h-11 text-sm font-semibold rounded-xl bg-[#00A876] hover:bg-[#00B982] text-white">
                    {fpBusy ? 'Sending OTP...' : 'Send Reset OTP'}
                  </Button>
                </form>
              )}

              {fpStep === 'otp' && (
                <form onSubmit={handleForgotVerifyOtp} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">Enter 6-Digit OTP</Label>
                    <Input
                      value={fpOtp}
                      onChange={(e) => setFpOtp(e.target.value)}
                      required
                      maxLength={6}
                      placeholder="123456"
                      className="h-11 bg-[#0f272e] border-[#1b3d45] text-white rounded-xl"
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" disabled={fpBusy} className="flex-1 h-11 text-sm font-semibold rounded-xl bg-[#00A876] hover:bg-[#00B982] text-white">
                      {fpBusy ? 'Verifying...' : 'Verify OTP'}
                    </Button>
                    <Button type="button" variant="outline" disabled={fpBusy || fpCooldown > 0} onClick={handleForgotSendOtp} className="h-11 px-3 rounded-xl bg-[#0c242b] border-[#1c3e46] text-[#23EDCE] text-xs">
                      {fpCooldown > 0 ? `${fpCooldown}s` : 'Resend'}
                    </Button>
                  </div>
                </form>
              )}

              {fpStep === 'password' && (
                <form onSubmit={handleForgotResetPassword} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">New Password</Label>
                    <Input type="password" value={fpNewPassword} onChange={(e) => setFpNewPassword(e.target.value)} required placeholder="Min 6 characters" className="h-11 bg-[#0f272e] border-[#1b3d45] text-white rounded-xl" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">Confirm Password</Label>
                    <Input type="password" value={fpConfirmPassword} onChange={(e) => setFpConfirmPassword(e.target.value)} required placeholder="Re-enter password" className="h-11 bg-[#0f272e] border-[#1b3d45] text-white rounded-xl" />
                  </div>
                  <Button type="submit" disabled={fpBusy} className="w-full h-11 text-sm font-semibold rounded-xl bg-[#00A876] hover:bg-[#00B982] text-white">
                    {fpBusy ? 'Updating...' : 'Update Password'}
                  </Button>
                </form>
              )}

              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full flex items-center justify-center gap-1.5 text-xs text-[#8EA99D] hover:text-white pt-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Login
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#0f272e] border border-[#1b3d45]">
                <h3 className="text-sm font-semibold text-white mb-1">Reset Password</h3>
                <p className="text-xs text-[#8EA99D]">Open the link from admin/owner or paste token below.</p>
              </div>

              <form onSubmit={handleResetPassword} className="space-y-3.5">
                <div className="space-y-1.5 text-left">
                  <Label htmlFor="resetToken" className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                    Reset Token
                  </Label>
                  <Input
                    id="resetToken"
                    name="resetToken"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste reset token"
                    className="h-10 bg-[#0f272e] border-[#1b3d45] text-white placeholder:text-[#50726d] rounded-xl text-xs"
                    autoComplete="off"
                  />
                </div>

                <div className="space-y-1.5 text-left">
                  <Label htmlFor="resetNewPassword" className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                    New Password
                  </Label>
                  <Input
                    id="resetNewPassword"
                    name="newPassword"
                    type="password"
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="h-10 bg-[#0f272e] border-[#1b3d45] text-white placeholder:text-[#50726d] rounded-xl text-xs"
                    autoComplete="new-password"
                  />
                </div>

                <div className="space-y-1.5 text-left">
                  <Label htmlFor="resetConfirmPassword" className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                    Confirm Password
                  </Label>
                  <Input
                    id="resetConfirmPassword"
                    name="confirmPassword"
                    type="password"
                    value={resetConfirmPassword}
                    onChange={(e) => setResetConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="h-10 bg-[#0f272e] border-[#1b3d45] text-white placeholder:text-[#50726d] rounded-xl text-xs"
                    autoComplete="new-password"
                  />
                </div>

                <Button 
                  type="submit" 
                  className="w-full h-11 text-sm font-semibold rounded-xl bg-[#00A876] hover:bg-[#00B982] text-white shadow-sm mt-2" 
                  disabled={isResetting}
                >
                  {isResetting ? 'Resetting...' : 'Reset Password'}
                </Button>
              </form>

              <Button 
                variant="outline" 
                className="w-full h-10 rounded-xl bg-[#0c242b] hover:bg-[#112d35] border-[#1c3e46] text-[#D1E3DC] text-xs font-medium" 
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
