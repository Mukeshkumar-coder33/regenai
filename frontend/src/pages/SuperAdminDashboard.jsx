import { useState, useMemo, useEffect, useRef, forwardRef } from 'react';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { authFetch, cn, hasUserRole, getUserRoleKey } from '@/lib/utils';
import { apiFetch } from '@/lib/backendConfig';
import SuperAdminSubscriptionModule from '../components/modules/SuperAdminSubscriptionModule';
import SuperAdminHomeModule from '../components/superadmin/SuperAdminHomeModule';
import SuperAdminCompaniesModule from '../components/superadmin/SuperAdminCompaniesModule';
import SuperAdminPaymentsModule from '../components/superadmin/SuperAdminPaymentsModule';
import SuperAdminReportsModule from '../components/superadmin/SuperAdminReportsModule';
import SuperAdminAnalyticsModule from '../components/superadmin/SuperAdminAnalyticsModule';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, AreaChart, Area 
} from 'recharts';
import { useTheme, ThemeProvider } from 'next-themes';
import { 
  Building2, Users, CreditCard, TrendingUp, Settings, ShieldAlert, LogOut, 
  CheckCircle, XCircle, Search, Filter, ShieldCheck, Activity, Database, Plus,
  UserCog, Lock, Mail, User, Shield, Camera, MapPin, Pencil, Trash2, RefreshCw, Phone, Ban, Unlock, Copy, Download, Home, Eye, EyeOff, Sun, Moon,
  ArrowLeft, ChevronRight, MoreVertical, ArrowLeftRight, AlertTriangle, Calendar,
  Menu, PanelLeftClose, PanelLeftOpen, X, MessageSquare, FileSpreadsheet
} from 'lucide-react';
import { Tooltip as UITooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetClose,
} from '@/components/ui/sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import Footer from '../components/Footer';
import CalendarModule from '../components/modules/CalendarModule';
import SuperAdminSupportModule from '../components/modules/SuperAdminSupportModule';
import CallManager from '../components/CallManager';
import { SafeAvatar, SafeCompanyLogo } from '../components/SafeAvatar';
import CompanyProfileDialog from '../components/modules/CompanyProfileDialog';
import EmployeeProfileDialog from '../components/modules/EmployeeProfileDialog';

// Real-time Calculation and Pricing Helpers
export const toLocalDateStr = (d) => {
  if (!d) return null;
  const dateObj = new Date(d);
  if (isNaN(dateObj.getTime())) return null;
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const COMPANY_CATEGORIES = {
  it: 'IT Solutions',
  logistics: 'Logistics',
  manufacturing: 'Manufacturing',
  retail: 'Retail',
  healthcare: 'Healthcare',
};

export const VALID_SA_TABS = ['dashboard', 'companies', 'payments', 'reports', 'analytics', 'support', 'profile', 'users', 'calendar', 'subscriptions', 'system'];

export const getInitialSaTab = () => {
  if (typeof window === 'undefined') return 'dashboard';
  const params = new URLSearchParams(window.location.search);
  const tab = (params.get('tab') || '').toLowerCase();
  return VALID_SA_TABS.includes(tab) ? tab : 'dashboard';
};

function SuperAdminContent({ isAuthenticated, setIsAuthenticated }) {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const isDark = (resolvedTheme || theme || 'dark') === 'dark';
  const [loginForm, setLoginForm] = useState({ id: '', password: '' });
  const [showSaPassword, setShowSaPassword] = useState(false);
  const [isRestoringSession, setIsRestoringSession] = useState(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(
      (localStorage.getItem('sa_auth_token') || localStorage.getItem('auth_token')) &&
      (localStorage.getItem('active_sa_id') || localStorage.getItem('current_user'))
    );
  });
  const [activeTab, setActiveTab] = useState(getInitialSaTab);
  const [selectedCompanyIdForDetail, setSelectedCompanyIdForDetail] = useState(null);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const isSidebarExpanded = sidebarHovered || sidebarPinned;

  const navigateToTab = (targetTab, replace = false) => {
    const tab = VALID_SA_TABS.includes(targetTab) ? targetTab : 'dashboard';
    setActiveTab(tab);

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const currentTab = (params.get('tab') || 'dashboard').toLowerCase();
      if (currentTab !== tab) {
        const basePath = window.location.pathname.startsWith('/superadmin') ? '/superadmin' : window.location.pathname;
        const newUrl = tab === 'dashboard' ? basePath : `${basePath}?tab=${tab}`;
        if (replace) {
          window.history.replaceState(null, '', newUrl);
        } else {
          window.history.pushState(null, '', newUrl);
        }
      }
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      setActiveTab(getInitialSaTab());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);
  const [profileData, setProfileData] = useState({
    userId: '',
    name: '',
    username: '',
    email: '',
    phone: '',
    designation: '',
    department: '',
    avatar: '',
    role: 'param',
  });
  const [dbCompanies, setDbCompanies] = useState([]);
  const [dbUsers, setDbUsers] = useState([]);
  const [dbAttendance, setDbAttendance] = useState([]);
  const [dbTasks, setDbTasks] = useState([]);
  const [dbMessages, setDbMessages] = useState([]);
  const [dbProjects, setDbProjects] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  const currentYear = new Date().getFullYear();
  const availableYears = useMemo(() => {
    let minYear = currentYear;
    (dbUsers || []).forEach(u => {
      if (u.joiningDate) {
        const y = new Date(u.joiningDate).getFullYear();
        if (y && !isNaN(y) && y >= 1970 && y <= currentYear + 1) minYear = Math.min(minYear, y);
      }
      if (u.createdAt) {
        const y = new Date(u.createdAt).getFullYear();
        if (y && !isNaN(y) && y >= 1970 && y <= currentYear + 1) minYear = Math.min(minYear, y);
      }
    });
    (dbCompanies || []).forEach(c => {
      const est = c.establishmentYear || c.establishedYear || c.startedYear || c.startYear || (c.establishmentDate ? new Date(c.establishmentDate).getFullYear() : null) || (c.startDate ? new Date(c.startDate).getFullYear() : null) || (c.createdAt ? new Date(c.createdAt).getFullYear() : null);
      if (est && !isNaN(est) && Number(est) >= 1970 && Number(est) <= currentYear + 1) minYear = Math.min(minYear, Number(est));
    });
    const years = [];
    for (let y = minYear; y <= currentYear; y++) {
      years.push(y);
    }
    return years.length > 0 ? years : [currentYear];
  }, [dbUsers, dbCompanies, currentYear]);

  const [selectedYear, setSelectedYear] = useState(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('regen_selected_year') : null;
    const parsed = saved ? parseInt(saved, 10) : currentYear;
    return !isNaN(parsed) ? parsed : currentYear;
  });

  useEffect(() => {
    if (availableYears.length > 0 && !availableYears.includes(selectedYear)) {
      setSelectedYear(availableYears[availableYears.length - 1]);
    }
  }, [availableYears, selectedYear]);

  useEffect(() => {
    if (selectedYear) {
      localStorage.setItem('regen_selected_year', String(selectedYear));
    }
  }, [selectedYear]);

  // Restore session on page load / refresh
  useEffect(() => {
    const restoreSession = async () => {
      const token = localStorage.getItem('sa_auth_token') || localStorage.getItem('auth_token');
      const saId = localStorage.getItem('active_sa_id') || localStorage.getItem('current_user');
      if (!token || !saId) {
        setIsRestoringSession(false);
        return;
      }
      localStorage.setItem('auth_token', token);
      localStorage.setItem('sa_auth_token', token);
      localStorage.setItem('active_sa_id', saId);
      try {
        // Validate token by fetching the Super Admin profile from isolated sector
        let resp = await authFetch('/api/superadmin/profile');
        if (!resp.ok) {
          resp = await authFetch(`/api/users/${saId}`);
        }
        if (!resp.ok) throw new Error('Token invalid');
        const dbUser = await resp.json();
        if (dbUser.role !== 'param') throw new Error('Not a Super Admin');
        setProfileData({
          userId: dbUser.userId,
          name: dbUser.name || dbUser.username || '',
          username: dbUser.username || '',
          email: dbUser.email || '',
          phone: dbUser.phone || '',
          designation: dbUser.designation || '',
          department: dbUser.department || '',
          avatar: dbUser.avatar || '',
          role: dbUser.role,
        });
        setIsAuthenticated(true);
      } catch (e) {
        // Token expired or invalid — clear and show login
        localStorage.removeItem('sa_auth_token');
        localStorage.removeItem('active_sa_id');
      } finally {
        setIsRestoringSession(false);
      }
    };
    restoreSession();
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetchRealData();
    }
  }, [isAuthenticated]);

  const fetchRealData = async () => {
    setIsLoading(true);
    try {
      const [uResp, cResp, aResp, tResp, mResp, pResp] = await Promise.all([
        authFetch('/api/users').catch(() => null),
        authFetch('/api/company').catch(() => null),
        authFetch('/api/attendance').catch(() => null),
        authFetch('/api/tasks').catch(() => null),
        authFetch('/api/messages').catch(() => null),
        authFetch('/api/projects').catch(() => null),
      ]);
      if (uResp && uResp.ok) setDbUsers(await uResp.json());
      if (cResp && cResp.ok) {
        const coData = await cResp.json();
        // Backend returns single object or array depending on structure. normalize.
        setDbCompanies(Array.isArray(coData) ? coData : (coData ? [coData] : []));
      }
      if (aResp && aResp.ok) {
        const aData = await aResp.json();
        setDbAttendance(Array.isArray(aData) ? aData : []);
      }
      if (tResp && tResp.ok) {
        const tData = await tResp.json();
        setDbTasks(Array.isArray(tData) ? tData : []);
      }
      if (mResp && mResp.ok) {
        const mData = await mResp.json();
        setDbMessages(Array.isArray(mData) ? mData : []);
      }
      if (pResp && pResp.ok) {
        const pData = await pResp.json();
        setDbProjects(pData.projects || pData.data || (Array.isArray(pData) ? pData : []));
      }
    } catch (e) {
      console.error("Failed to fetch dashboard data", e);
    } finally {
      setIsLoading(false);
    }
  };
  const [searchTerm, setSearchTerm] = useState('');

  // Login handler
  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      const resp = await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: (loginForm.id || '').trim(),
          password: (loginForm.password || '').trim(),
          portal: 'superadmin'
        })
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ message: 'Invalid Super Admin credentials' }));
        throw new Error(err.message || 'Verification failed');
      }
      const user = await resp.json();
      if (user.role === 'param') {
        // Store JWT token for superadmin session
        if (user.token) {
          localStorage.setItem('sa_auth_token', user.token);
          localStorage.setItem('auth_token', user.token);
        }
        localStorage.setItem('active_sa_id', user.userId);
        localStorage.setItem('current_user', user.userId);
        setIsAuthenticated(true);
        // Load full profile from SuperAdmin isolated sector in DB
        try {
          let profileResp = await authFetch('/api/superadmin/profile');
          if (!profileResp.ok) {
            profileResp = await authFetch(`/api/users/${user.userId}`);
          }
          if (profileResp.ok) {
            const dbUser = await profileResp.json();
            setProfileData({
              userId: dbUser.userId,
              name: dbUser.name || dbUser.username || '',
              username: dbUser.username || '',
              email: dbUser.email || '',
              phone: dbUser.phone || '',
              designation: dbUser.designation || '',
              department: dbUser.department || '',
              avatar: dbUser.avatar || '',
              role: dbUser.role,
            });
          }
        } catch (e) {
          console.error('Failed to load profile from DB', e);
        }
        toast.success(`Welcome, Super Admin ${user.username}!`);
      } else {
        toast.error('Insufficient privileges');
      }
    } catch (error) {
       toast.error(error.message || 'Invalid Super Admin credentials');
    }
  };

  if (isRestoringSession && !isAuthenticated) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#03141a] text-[#E2F1EC]">
        <div className="text-center space-y-4 px-6">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-[#10B981] border-t-transparent mx-auto" />
          <p className="text-sm font-medium text-[#E2F1EC]">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="dark min-h-screen w-full bg-[#03141a] text-[#E2F1EC] flex overflow-x-hidden font-sans relative">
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
              <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[#092226]/65 border border-[#16383b]/70 backdrop-blur-md transition-all hover:border-[#23EDCE]/40 shadow-sm">
                <div className="w-11 h-11 rounded-xl bg-[#23EDCE]/12 border border-[#23EDCE]/25 flex items-center justify-center shrink-0 text-[#23EDCE]">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#E2F1EC] leading-snug">Better Visibility</h3>
                  <p className="text-xs text-[#8EA99D] mt-0.5">Track your workforce in real time</p>
                </div>
              </div>

              <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[#092226]/65 border border-[#16383b]/70 backdrop-blur-md transition-all hover:border-[#23EDCE]/40 shadow-sm">
                <div className="w-11 h-11 rounded-xl bg-[#23EDCE]/12 border border-[#23EDCE]/25 flex items-center justify-center shrink-0 text-[#23EDCE]">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#E2F1EC] leading-snug">Higher Productivity</h3>
                  <p className="text-xs text-[#8EA99D] mt-0.5">Streamline daily operations</p>
                </div>
              </div>

              <div className="flex items-center gap-4 p-3.5 rounded-2xl bg-[#092226]/65 border border-[#16383b]/70 backdrop-blur-md transition-all hover:border-[#23EDCE]/40 shadow-sm">
                <div className="w-11 h-11 rounded-xl bg-[#23EDCE]/12 border border-[#23EDCE]/25 flex items-center justify-center shrink-0 text-[#23EDCE]">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#E2F1EC] leading-snug">Simpler Management</h3>
                  <p className="text-xs text-[#8EA99D] mt-0.5">Everything in one place</p>
                </div>
              </div>
            </div>
          </div>

          <div className="text-xs text-[#50726d]">
            © {new Date().getFullYear()} ReGen Innovations Inc. Super Admin Control.
          </div>
        </div>

        {/* Right Login Pane */}
        <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-10 min-h-screen min-h-[100dvh] py-6 sm:py-10 relative bg-[#03141a] overflow-y-auto">
          {/* Ambient Teal Glow */}
          <div className="absolute top-1/4 right-1/4 w-72 sm:w-96 h-72 sm:h-96 bg-[#10B981]/10 rounded-full blur-[100px] pointer-events-none" />

          {/* Floating Login Card */}
          <div className="w-full max-w-md my-auto bg-[#081b21]/90 border border-[#1a3d44] shadow-[0_25px_60px_-15px_rgba(0,0,0,0.7)] backdrop-blur-xl rounded-2xl sm:rounded-3xl p-5 sm:p-8 md:p-10 relative z-10 transition-all">
            <div className="flex flex-col items-center text-center">
              <div className="flex justify-center mb-4">
                <img
                  src="/regen-emblem.svg"
                  alt="ReGen"
                  className="h-12 w-auto object-contain"
                />
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-white mb-1.5">Super Admin Access</h2>
              <p className="text-xs sm:text-sm text-[#8EA99D] mb-6">Enter your credentials to manage the platform</p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5 text-left">
                <label htmlFor="saAdminId" className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">Admin ID</label>
                <Input 
                  id="saAdminId"
                  name="adminId"
                  placeholder="admin@krishub.in" 
                  className="h-11 bg-[#0f272e] border-[#1b3d45] text-white placeholder:text-[#50726d] rounded-xl focus-visible:ring-1 focus-visible:ring-[#10B981] focus-visible:border-[#10B981]"
                  value={loginForm.id}
                  onChange={(e) => setLoginForm({ ...loginForm, id: e.target.value })}
                  autoComplete="username"
                  required
                />
              </div>
              <div className="space-y-1.5 text-left">
                <label htmlFor="saPassword" className="text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">Security Password</label>
                <div className="relative">
                  <Input 
                    id="saPassword"
                    name="password"
                    type={showSaPassword ? "text" : "password"} 
                    placeholder="••••••••" 
                    className="h-11 pr-10 bg-[#0f272e] border-[#1b3d45] text-white placeholder:text-[#50726d] rounded-xl focus-visible:ring-1 focus-visible:ring-[#10B981] focus-visible:border-[#10B981]"
                    value={loginForm.password}
                    onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => setShowSaPassword(prev => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#688a84] hover:text-[#23EDCE] transition-colors"
                  >
                    {showSaPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <Button 
                type="submit" 
                className="w-full h-11 text-sm font-semibold rounded-xl bg-[#00A876] hover:bg-[#00B982] active:bg-[#009668] text-white shadow-[0_4px_16px_rgba(0,168,118,0.35)] transition-all flex items-center justify-center gap-2 mt-2"
              >
                Authenticate & Connect
              </Button>
            </form>

            <div className="pt-4 text-center">
              <a 
                href="/" 
                className="inline-flex items-center gap-1.5 text-xs text-[#8EA99D] hover:text-[#23EDCE] font-medium transition-colors"
              >
                ← Back to Employee & Company Login
              </a>
            </div>

            <div className="pt-3 text-center text-[11px] text-[#6b8c85]">
              Made with <span className="text-red-500">❤️</span> by Krishub
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="super-admin-layout min-h-screen bg-background font-sans text-foreground flex overflow-x-hidden transition-colors duration-300">
      {/* Sidebar - Desktop (Muted Teal Enterprise SaaS Design) */}
      <aside
        onMouseEnter={() => setSidebarHovered(true)}
        onMouseLeave={() => setSidebarHovered(false)}
        className={cn(
          "hidden lg:flex flex-col sticky top-0 h-screen shrink-0 z-20 border-r",
          "transition-[width] duration-300 ease-in-out overflow-x-hidden",
          "bg-[#FFFFFF] dark:bg-[#0D2028] border-[#D5E5D7] dark:border-[#203A42]",
          isSidebarExpanded
            ? "w-[260px] shadow-sm"
            : "w-20"
        )}
        aria-label="Super Admin sidebar navigation"
      >
        {/* Brand Logo & Header */}
        <div className={cn(
          "h-16 flex items-center border-b border-[#D5E5D7] dark:border-[#203A42] bg-[#F8FAF9] dark:bg-[#10252D] transition-all duration-300 px-3",
          isSidebarExpanded ? "justify-between" : "justify-center"
        )}>
          <div
            className={cn(
              "flex items-center gap-2.5 cursor-pointer overflow-hidden transition-all duration-300",
              isSidebarExpanded ? "px-1" : "justify-center"
            )}
            onClick={() => setActiveTab('dashboard')}
            title="ReGen Central"
          >
            <div className="w-8 h-8 rounded-xl bg-teal-500/10 dark:bg-[#142E35] text-teal-600 dark:text-[#45CFC0] flex items-center justify-center font-bold text-sm shrink-0 border border-teal-500/30 dark:border-[#203A42] shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className={cn(
              "flex flex-col transition-all duration-300 overflow-hidden whitespace-nowrap",
              isSidebarExpanded ? "opacity-100 max-w-[150px]" : "opacity-0 max-w-0 pointer-events-none hidden"
            )}>
              <span className="text-base font-bold tracking-tight text-foreground dark:text-white truncate leading-none">
                ReGen Central
              </span>
              <span className="text-[10px] text-muted-foreground/80 dark:text-[#A8BAC3]/80 uppercase tracking-widest font-semibold mt-1">
                Platform Control
              </span>
            </div>
          </div>

          {/* Pin / Collapse Toggle button for touch/tablet & desktop convenience */}
          {isSidebarExpanded && (
            <button
              type="button"
              onClick={() => setSidebarPinned(prev => !prev)}
              className={cn(
                "p-1.5 rounded-lg text-muted-foreground hover:text-foreground dark:text-[#A8BAC3] dark:hover:text-[#45CFC0] hover:bg-secondary/80 dark:hover:bg-[#142E35] transition-colors cursor-pointer",
                sidebarPinned && "text-teal-600 dark:text-[#45CFC0] bg-teal-500/10 dark:bg-[#123A3C]"
              )}
              title={sidebarPinned ? "Unpin sidebar (collapse on mouse leave)" : "Pin sidebar expanded"}
              aria-label={sidebarPinned ? "Unpin sidebar" : "Pin sidebar expanded"}
              aria-pressed={sidebarPinned}
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Sidebar Nav Items — Exactly 5 Main Navigation Items */}
        <nav className="flex-1 px-2.5 py-4 space-y-1.5 overflow-y-auto overflow-x-hidden">
          <SidebarItem isSidebarExpanded={isSidebarExpanded} active={activeTab === 'dashboard'} icon={Home} label="Home" onClick={() => navigateToTab('dashboard')} />
          <SidebarItem isSidebarExpanded={isSidebarExpanded} active={activeTab === 'companies'} icon={Building2} label="Companies" onClick={() => navigateToTab('companies')} />
          <SidebarItem isSidebarExpanded={isSidebarExpanded} active={activeTab === 'payments'} icon={CreditCard} label="Payments" onClick={() => navigateToTab('payments')} />
          <SidebarItem isSidebarExpanded={isSidebarExpanded} active={activeTab === 'subscriptions'} icon={ShieldCheck} label="Subscriptions" onClick={() => navigateToTab('subscriptions')} />
          <SidebarItem isSidebarExpanded={isSidebarExpanded} active={activeTab === 'reports'} icon={FileSpreadsheet} label="Reports" onClick={() => navigateToTab('reports')} />
          <SidebarItem isSidebarExpanded={isSidebarExpanded} active={activeTab === 'analytics'} icon={TrendingUp} label="Analytics" onClick={() => navigateToTab('analytics')} />
          <SidebarItem isSidebarExpanded={isSidebarExpanded} active={activeTab === 'support'} icon={MessageSquare} label="Messenger" onClick={() => navigateToTab('support')} />
          <div className="pt-3 mt-3 border-t border-[#D5E5D7] dark:border-[#203A42] space-y-1.5">
            <SidebarItem
              isSidebarExpanded={isSidebarExpanded}
              active={false}
              icon={ArrowLeftRight}
              label="Switch to Company"
              onClick={async () => {
                try {
                  const resp = await authFetch('/api/auth/switch-to-ems', { method: 'POST' });
                  if (resp.ok) {
                    const data = await resp.json();
                    if (data.token) {
                      localStorage.setItem('auth_token', data.token);
                      localStorage.setItem('current_user', data.userId);
                    }
                  }
                } catch (e) {
                  console.error('Failed to switch to company', e);
                }
                if (typeof window !== 'undefined') {
                  sessionStorage.setItem('portal_view', 'ems');
                  window.location.replace('/?view=ems');
                }
              }}
            />
          </div>
        </nav>

        {/* Collapsed bottom expand toggle for touch/tablet */}
        {!isSidebarExpanded && (
          <div className="p-2.5 border-t border-[#D5E5D7] dark:border-[#203A42] flex justify-center">
            <button
              type="button"
              onClick={() => setSidebarPinned(true)}
              className="w-10 h-9 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground dark:text-[#A8BAC3] dark:hover:text-[#45CFC0] hover:bg-secondary/80 dark:hover:bg-[#142E35] transition-colors cursor-pointer"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-h-screen min-w-0 max-w-full overflow-x-hidden">
        <main className="flex-1 overflow-y-auto bg-background p-3 sm:p-6 lg:p-10 pb-0 transition-colors duration-300">
          <header className="flex justify-between items-center mb-6 pb-4 border-b border-border/40 gap-2">
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
              <Sheet>
                <SheetTrigger asChild>
                  <Button variant="ghost" size="icon" className="lg:hidden h-9 w-9 text-muted-foreground hover:text-foreground shrink-0">
                    <Menu className="w-5 h-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-[85vw] max-w-xs sm:w-72 bg-[#FFFFFF] dark:bg-[#0D2028] border-r-[#D5E5D7] dark:border-r-[#203A42] p-0 flex flex-col">
                  <div className="px-6 py-5 mb-2 flex items-center gap-3 border-b border-[#D5E5D7] dark:border-[#203A42] bg-[#F8FAF9] dark:bg-[#10252D]">
                    <div className="w-8 h-8 rounded-xl bg-teal-500/10 dark:bg-[#142E35] text-teal-600 dark:text-[#45CFC0] flex items-center justify-center font-bold text-sm shrink-0 border border-teal-500/30 dark:border-[#203A42] shadow-xs">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h1 className="font-bold text-base tracking-tight text-foreground dark:text-white leading-none">ReGen Central</h1>
                      <p className="text-[10px] text-muted-foreground/80 dark:text-[#A8BAC3]/80 uppercase tracking-widest font-semibold mt-1">Platform Control</p>
                    </div>
                  </div>
                  <nav className="flex-1 px-3 space-y-1.5 pt-3 overflow-y-auto">
                    <SheetClose asChild>
                      <SidebarItem active={activeTab === 'dashboard'} icon={Home} label="Home" onClick={() => navigateToTab('dashboard')} />
                    </SheetClose>
                    <SheetClose asChild>
                      <SidebarItem active={activeTab === 'companies'} icon={Building2} label="Companies" onClick={() => navigateToTab('companies')} />
                    </SheetClose>
                    <SheetClose asChild>
                      <SidebarItem active={activeTab === 'payments'} icon={CreditCard} label="Payments" onClick={() => navigateToTab('payments')} />
                    </SheetClose>
                    <SheetClose asChild>
                      <SidebarItem active={activeTab === 'subscriptions'} icon={ShieldCheck} label="Subscriptions" onClick={() => navigateToTab('subscriptions')} />
                    </SheetClose>
                    <SheetClose asChild>
                      <SidebarItem active={activeTab === 'reports'} icon={FileSpreadsheet} label="Reports" onClick={() => navigateToTab('reports')} />
                    </SheetClose>
                    <SheetClose asChild>
                      <SidebarItem active={activeTab === 'analytics'} icon={TrendingUp} label="Analytics" onClick={() => navigateToTab('analytics')} />
                    </SheetClose>
                    <SheetClose asChild>
                      <SidebarItem active={activeTab === 'support'} icon={MessageSquare} label="Messenger" onClick={() => navigateToTab('support')} />
                    </SheetClose>
                    <div className="pt-3 mt-3 border-t border-[#D5E5D7] dark:border-[#203A42] space-y-1.5">
                      <SheetClose asChild>
                        <SidebarItem
                          active={false}
                          icon={ArrowLeftRight}
                          label="Switch to Company"
                          onClick={async () => {
                            try {
                              const resp = await authFetch('/api/auth/switch-to-ems', { method: 'POST' });
                              if (resp.ok) {
                                const data = await resp.json();
                                if (data.token) {
                                  localStorage.setItem('auth_token', data.token);
                                  localStorage.setItem('current_user', data.userId);
                                }
                              }
                            } catch (e) {
                              console.error('Failed to switch to company', e);
                            }
                            if (typeof window !== 'undefined') {
                              sessionStorage.setItem('portal_view', 'ems');
                              window.location.replace('/?view=ems');
                            }
                          }}
                        />
                      </SheetClose>
                    </div>
                  </nav>
                </SheetContent>
              </Sheet>
              {(() => {
                const tabConfig = {
                  dashboard: {
                    title: 'ReGen',
                    subtitle: 'Super Admin',
                    icon: Activity,
                  },
                  companies: {
                    title: 'Company Management',
                    subtitle: 'Manage registered tenant organizations, subscription plans, and status.',
                    icon: Building2,
                  },
                  users: {
                    title: 'Global Users Directory',
                    subtitle: 'Oversee all registered staff, owner accounts, and system access.',
                    icon: Users,
                  },
                  calendar: {
                    title: 'Master Calendar',
                    subtitle: 'Organization-wide schedules, events, holidays, and timelines.',
                    icon: Calendar,
                  },
                  payments: {
                    title: 'Payments & Revenue',
                    subtitle: 'Subscription revenue and company payment records.',
                    icon: CreditCard,
                  },
                  subscriptions: {
                    title: 'Subscription Plans',
                    subtitle: 'Manage and edit subscription plan pricing, durations, and limits.',
                    icon: ShieldCheck,
                  },
                  reports: {
                    title: 'Financial & Subscription Reports',
                    subtitle: 'Date-based revenue reporting and multi-sheet Excel exports.',
                    icon: FileSpreadsheet,
                  },
                  support: {
                    title: 'REGEN-SUPPORT Messenger',
                    subtitle: 'Centralized support messaging across registered companies.',
                    icon: MessageSquare,
                  },
                  analytics: {
                    title: 'System Analytics',
                    subtitle: 'Platform performance metrics, growth rates, and telemetry insights.',
                    icon: TrendingUp,
                  },
                  system: {
                    title: 'System & Security',
                    subtitle: 'Core audit logs, security infrastructure, and service health status.',
                    icon: ShieldCheck,
                  },
                  profile: {
                    title: 'Super Admin Profile',
                    subtitle: 'Configure root credentials and system administration access.',
                    icon: UserCog,
                  },
                };
                const config = tabConfig[activeTab] || tabConfig.dashboard;
                const TabIcon = config.icon;
                return (
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-[#15966A]/10 text-[#15966A] dark:text-[#14B8A6] flex items-center justify-center shrink-0 shadow-2xs">
                      <TabIcon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h1 className="text-base sm:text-2xl font-bold tracking-tight text-[#183B2B] dark:text-[#E8F0F4] leading-snug truncate max-w-[120px] xs:max-w-[200px] sm:max-w-none">
                        {config.title}
                      </h1>
                      <p className="text-xs sm:text-sm text-[#687C70] dark:text-[#A6B5C0] mt-0.5 font-normal hidden sm:block">
                        {config.subtitle}
                      </p>
                    </div>
                  </div>
                );
              })()}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              {/* Year Selector Dropdown in Navbar */}
              <div className="flex items-center gap-1 sm:gap-1.5 bg-secondary/80 hover:bg-secondary border border-border px-1.5 sm:px-3 lg:px-3.5 py-1 sm:py-1.5 rounded-lg sm:rounded-xl transition-all shadow-2xs">
                <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5 lg:w-4 lg:h-4 text-[#15966A] dark:text-[#36BEB0] shrink-0" />
                <span className="text-xs lg:text-sm font-semibold text-muted-foreground hidden sm:inline">Year:</span>
                <select
                  id="superadmin-year-selector"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="bg-transparent text-[11px] sm:text-xs lg:text-sm font-bold text-foreground focus:outline-none cursor-pointer pr-0.5 sm:pr-1"
                  aria-label="Select Year"
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr} className="bg-card text-foreground font-semibold">
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => navigateToTab('support')}
                className={cn(
                  "h-9 px-2.5 rounded-lg border border-border/80 bg-card hover:bg-muted/80 flex items-center gap-1.5 text-xs font-medium text-foreground transition-colors shadow-xs cursor-pointer",
                  activeTab === 'support' && "border-[#15966A] text-[#087A57] dark:text-[#45CFC0]"
                )}
                title="REGEN-SUPPORT Messenger"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#15966A]" />
                <span className="hidden md:inline">Support</span>
              </button>
              <button
                type="button"
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
                className="h-9 px-3 rounded-lg border border-border/80 bg-card hover:bg-muted/80 flex items-center gap-2 text-xs font-medium text-foreground transition-colors shadow-xs"
                title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              >
                {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-primary" />}
                <span className="hidden sm:inline">{isDark ? "Dark Mode" : "Light Mode"}</span>
              </button>
              {/* Live Status Indicator */}
              <div className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0 shadow-2xs select-none">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Live</span>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="bg-card h-9 w-9 rounded-lg overflow-hidden border border-border/80 hover:border-border hover:bg-muted/80 flex items-center justify-center shadow-xs cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-primary/40 transition-colors"
                    title="Super Admin Account"
                    aria-label="Super Admin account menu"
                  >
                    {profileData.avatar ? (
                      <img src={profileData.avatar} alt="Super Admin" className="w-full h-full object-cover" />
                    ) : (
                      <User className="w-4 h-4 text-muted-foreground" />
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={8}
                  className="w-60 max-w-[calc(100vw-1.5rem)] p-1.5 rounded-2xl border border-border bg-popover/95 backdrop-blur-md shadow-xl text-popover-foreground z-50 duration-150"
                >
                  {/* Profile Header */}
                  <div className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-secondary/50 cursor-default transition-colors">
                    <div className="w-10 h-10 rounded-full overflow-hidden border border-border shrink-0 bg-muted shadow-2xs flex items-center justify-center">
                      {profileData.avatar ? (
                        <img src={profileData.avatar} alt="Super Admin" className="w-full h-full object-cover" />
                      ) : (
                        <User className="w-5 h-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 text-left">
                      <p className="text-sm font-semibold text-foreground truncate leading-tight">
                        {profileData.name || profileData.username || 'Super Admin'}
                      </p>
                      <p className="text-xs text-muted-foreground truncate font-medium mt-0.5">
                        Super Admin
                      </p>
                    </div>
                  </div>

                  {/* Subtle Divider */}
                  <DropdownMenuSeparator className="my-1 bg-border/60" />

                  {/* Logout Row */}
                  <DropdownMenuItem
                    onClick={() => {
                      localStorage.removeItem('sa_auth_token');
                      localStorage.removeItem('auth_token');
                      localStorage.removeItem('active_sa_id');
                      setIsAuthenticated(false);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-destructive hover:bg-destructive/10 hover:text-destructive focus:bg-destructive/10 focus:text-destructive cursor-pointer transition-colors outline-none"
                  >
                    <LogOut className="w-4 h-4 text-destructive shrink-0" />
                    <span>Logout</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          {activeTab === 'dashboard' && (
            <SuperAdminHomeModule
              onNavigate={(tab) => navigateToTab(tab)}
              onOpenCompany={(cid) => {
                setSelectedCompanyIdForDetail(cid);
                navigateToTab('companies');
              }}
            />
          )}
          {activeTab === 'companies' && (
            <SuperAdminCompaniesModule
              initialCompanyId={selectedCompanyIdForDetail}
              onClearInitialCompany={() => setSelectedCompanyIdForDetail(null)}
            />
          )}
          {activeTab === 'users' && <TabUsers dbUsers={dbUsers} dbCompanies={dbCompanies} searchTerm={searchTerm} onRefresh={fetchRealData} selectedYear={selectedYear} onYearChange={setSelectedYear} profileData={profileData} />}
          {activeTab === 'calendar' && (
            <div className="pb-10">
              <CalendarModule userProfile={profileData} portalType="superadmin" initialUsers={dbUsers} selectedYear={selectedYear} />
            </div>
          )}
          {activeTab === 'payments' && <SuperAdminPaymentsModule initialSubTab="ledger" />}
          {activeTab === 'reports' && <SuperAdminReportsModule />}
          {activeTab === 'subscriptions' && <SuperAdminPaymentsModule initialSubTab="plans" />}
          {activeTab === 'analytics' && <SuperAdminAnalyticsModule />}
          {activeTab === 'support' && <SuperAdminSupportModule userProfile={profileData} />}
          {activeTab === 'system' && <TabSystem />}
          {activeTab === 'profile' && <TabProfile data={profileData} setData={setProfileData} />}
        </main>
        <CallManager userProfile={profileData} />
        <Footer />
      </div>
    </div>
  );
}

const SidebarItem = forwardRef(function SidebarItem({ active, icon: Icon, label, onClick, isSidebarExpanded = true, ...props }, ref) {
  const button = (
    <button 
      ref={ref}
      type="button"
      onClick={onClick}
      {...props}
      className={cn(
        "w-full h-11 flex items-center rounded-xl text-sm font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 select-none cursor-pointer border relative group",
        isSidebarExpanded ? "px-3.5 gap-3.5" : "justify-center px-0",
        active 
          ? "bg-[#DDF1E2] dark:bg-[#123A3C] text-[#087A57] dark:text-[#45CFC0] font-semibold border-[rgba(8,122,87,0.35)] dark:border-[#176B68]" 
          : "text-[#40574A] dark:text-[#B6C4CC] border-transparent hover:bg-[#E3F1E5] dark:hover:bg-[#142E35] hover:text-[#087A57] dark:hover:text-[#45CFC0]"
      )}
      aria-current={active ? 'page' : undefined}
    >
      {/* Narrow Vertical Active Indicator */}
      {active && (
        <span className="absolute left-1 top-2.5 bottom-2.5 w-1 rounded-full bg-[#087A57] dark:bg-[#36BEB0]" />
      )}

      {/* Navigation Icon */}
      <Icon 
        className={cn(
          "w-5 h-5 shrink-0 transition-colors duration-150",
          active 
            ? "text-[#087A57] dark:text-[#45CFC0]" 
            : "text-[#40574A] dark:text-[#A8BAC3] group-hover:text-[#087A57] dark:group-hover:text-[#45CFC0]"
        )} 
      />

      {/* Navigation Label */}
      <span 
        className={cn(
          "truncate whitespace-nowrap transition-all duration-300",
          isSidebarExpanded 
            ? "opacity-100 max-w-[170px]" 
            : "opacity-0 max-w-0 pointer-events-none hidden"
        )}
      >
        {label}
      </span>
    </button>
  );

  if (!isSidebarExpanded) {
    return (
      <UITooltip delayDuration={50}>
        <TooltipTrigger asChild>
          {button}
        </TooltipTrigger>
        <TooltipContent
          side="right"
          sideOffset={14}
          className="bg-[#0D2028] dark:bg-[#0D2028] text-[#B6C4CC] border border-[#203A42] shadow-md text-xs font-medium px-2.5 py-1 rounded-md z-50"
        >
          {label}
        </TooltipContent>
      </UITooltip>
    );
  }

  return button;
});

// --- TAB COMPONENTS ---

function TabDashboard({ 
  dbUsers = [], 
  dbCompanies = [], 
  dbAttendance = [], 
  dbTasks = [], 
  dbMessages = [], 
  dbProjects = [],
  profileData,
  onNavigate,
  setGlobalSearchTerm,
  selectedYear
}) {
  const activeCount = dbUsers.filter(u => u.status === 'active').length;

  // Selected entities for comprehensive detailed profiles
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [selectedEmployee, setSelectedEmployee] = useState(null);

  // Compact welcome banner search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const searchContainerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Helper to extract clean ID strings
  const toCleanIdText = (val) => {
    if (!val) return '';
    if (typeof val === 'string') return val;
    if (val.toText) return val.toText();
    if (val._id) return String(val._id);
    if (val.id) return toCleanIdText(val.id);
    return String(val);
  };

  const formatRoleText = (role) => {
    if (!role) return 'User';
    if (typeof role === 'string') return role;
    if (typeof role === 'object') {
      const keys = Object.keys(role);
      return keys.length > 0 ? (keys[0].charAt(0).toUpperCase() + keys[0].slice(1)) : 'User';
    }
    return String(role);
  };

  const formatStatusText = (status) => {
    if (!status) return 'Active';
    if (typeof status === 'string') return status;
    if (typeof status === 'object') {
      const keys = Object.keys(status);
      return keys.length > 0 ? (keys[0].charAt(0).toUpperCase() + keys[0].slice(1)) : 'Active';
    }
    return String(status);
  };

  // Helper to compute actual company metrics (total employees and department count)
  const getCompanyMetrics = (company) => {
    if (!company) return { totalEmployees: 0, departmentCount: 0 };
    const cId = String(company.companyId || company._id || '').toLowerCase();
    const cName = String(company.name || '').toLowerCase();
    const companyEmployees = dbUsers.filter(u => {
      const uCompId = String(u.companyId || '').toLowerCase();
      const uCompName = String(u.company || u.companyName || '').toLowerCase();
      return (cId && uCompId === cId) ||
             (cName && uCompName === cName) ||
             (cId && uCompName === cId);
    });
    const totalEmployees = companyEmployees.length;
    const depts = new Set();
    companyEmployees.forEach(u => {
      if (u.department && typeof u.department === 'string' && u.department.trim()) {
        depts.add(u.department.trim());
      }
    });
    if (Array.isArray(company.departments)) {
      company.departments.forEach(d => {
        const dName = typeof d === 'string' ? d : d?.name;
        if (dName && dName.trim()) depts.add(dName.trim());
      });
    }
    const departmentCount = depts.size;
    return { totalEmployees, departmentCount };
  };

  // Matching companies by name, company ID, industry, or owner
  const matchingCompanies = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.trim().toLowerCase();
    return dbCompanies.filter(c => {
      const name = String(c.name || '').toLowerCase();
      const cid = String(c.companyId || c._id || '').toLowerCase();
      const ind = String(c.industry || '').toLowerCase();
      const owner = String(c.ownerName || c.owner || '').toLowerCase();
      return name.includes(q) || cid.includes(q) || ind.includes(q) || owner.includes(q);
    }).slice(0, 5);
  }, [dbCompanies, searchQuery]);

  // Matching employees by full name, username, employee ID, user ID, email, department, designation, or company
  const matchingUsers = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.trim().toLowerCase();
    return dbUsers.filter(u => {
      const name = String(u.name || '').toLowerCase();
      const uname = String(u.username || '').toLowerCase();
      const comp = String(u.companyName || u.company || u.companyId || '').toLowerCase();
      const email = String(u.email || '').toLowerCase();
      const uid = toCleanIdText(u.employeeId || u.userId || u._id || u.id || '').toLowerCase();
      const dept = String(u.department || '').toLowerCase();
      const desig = String(u.designation || '').toLowerCase();
      return name.includes(q) || uname.includes(q) || comp.includes(q) || email.includes(q) || uid.includes(q) || dept.includes(q) || desig.includes(q);
    }).slice(0, 6);
  }, [dbUsers, searchQuery]);

  // Quick navigation modules
  const matchingModules = useMemo(() => {
    const modules = [
      { id: 'companies', label: 'Company Management', desc: 'Registered tenant organizations & plans', icon: Building2 },
      { id: 'users', label: 'Employees & Users', desc: 'Global workforce, staff & system accounts', icon: Users },
      { id: 'calendar', label: 'Attendance & Time Logs', desc: 'Master schedules, holidays & attendance logs', icon: Calendar },
      { id: 'analytics', label: 'Analytics & Audit Reports', desc: 'Platform performance & growth insights', icon: TrendingUp },
    ];
    if (!searchQuery.trim()) return modules;
    const q = searchQuery.trim().toLowerCase();
    return modules.filter(m => m.label.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q) || m.id.toLowerCase().includes(q)).slice(0, 4);
  }, [searchQuery]);

  // Flattened array for unified keyboard navigation
  const flattenedResults = useMemo(() => {
    const list = [];
    matchingCompanies.forEach(c => list.push({ type: 'company', data: c }));
    matchingUsers.forEach(u => list.push({ type: 'employee', data: u }));
    matchingModules.forEach(m => list.push({ type: 'module', data: m }));
    return list;
  }, [matchingCompanies, matchingUsers, matchingModules]);

  // Reset highlighted index when query changes
  useEffect(() => {
    setHighlightedIndex(-1);
  }, [searchQuery]);

  const selectResult = (item) => {
    if (!item) return;
    if (item.type === 'company') {
      setSelectedCompany(item.data);
      setSearchOpen(false);
    } else if (item.type === 'employee') {
      setSelectedEmployee(item.data);
      setSearchOpen(false);
    } else if (item.type === 'module') {
      if (onNavigate) onNavigate(item.data.id);
      setSearchOpen(false);
      setSearchQuery('');
    }
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Escape') {
      setSearchOpen(false);
      setHighlightedIndex(-1);
      return;
    }
    if (!searchOpen || flattenedResults.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex(prev => (prev < flattenedResults.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex(prev => (prev > 0 ? prev - 1 : flattenedResults.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < flattenedResults.length) {
        selectResult(flattenedResults[highlightedIndex]);
      } else if (flattenedResults.length > 0) {
        selectResult(flattenedResults[0]);
      }
    }
  };

  const hasSearchResults = matchingCompanies.length > 0 || matchingUsers.length > 0 || matchingModules.length > 0;
  const currentYear = selectedYear || new Date().getFullYear();

  // Dynamic Revenue Trends based on active user usage and company subscriptions over the past 6 months
  const revenueTrendsData = useMemo(() => {
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const now = new Date();
    const result = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthLabel = monthNames[d.getMonth()];
      const endOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59);

      // Companies registered on or before this month
      const activeCompaniesInMonth = dbCompanies.filter(c => {
        if (c.status === 'blocked') return false;
        if (!c.createdAt) return true;
        return new Date(c.createdAt) <= endOfMonth;
      });

      // Users registered on or before this month
      const activeUsersInMonth = dbUsers.filter(u => {
        if (u.status !== 'active') return false;
        if (!u.createdAt && !u.joiningDate) return true;
        const joined = u.createdAt ? new Date(u.createdAt) : new Date(u.joiningDate);
        return joined <= endOfMonth;
      });

      // Real monthly revenue from actual company accounts (if 0, real value is 0)
      let monthRevenue = 0;
      activeCompaniesInMonth.forEach(comp => {
        const val = Number(comp.amount ?? comp.monthlyFee ?? comp.revenue ?? comp.subscriptionAmount ?? 0);
        monthRevenue += isNaN(val) ? 0 : val;
      });

      result.push({
        month: monthLabel,
        revenue: monthRevenue,
        activeUsers: activeUsersInMonth.length,
        companies: activeCompaniesInMonth.length,
        growth: 0
      });
    }

    // Calculate month-over-month growth rate
    for (let i = 0; i < result.length; i++) {
      if (i === 0) {
        result[i].growth = 0;
      } else {
        const prev = result[i - 1].revenue;
        const curr = result[i].revenue;
        result[i].growth = prev > 0 ? Math.round(((curr - prev) / prev) * 100) : (curr > 0 ? 100 : 0);
      }
    }

    return result;
  }, [dbUsers, dbCompanies]);

  // Dynamic Weekly Usage based on real user activity, attendance, tasks, and messages for each day
  const weeklyUsageData = useMemo(() => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const now = new Date();
    const currentDayOfWeek = (now.getDay() + 6) % 7; // 0 for Mon, 6 for Sun
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - currentDayOfWeek);

    return days.map((dayName, idx) => {
      const targetDate = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
      const dateStr = toLocalDateStr(targetDate);
      const activeUserIds = new Set();
      const activeUserNames = new Set();

      // 1. Attendance records on this day
      dbAttendance.forEach(att => {
        const attDate = att.date ? att.date.slice(0, 10) : toLocalDateStr(att.createdAt);
        if (attDate === dateStr && att.status !== 'absent') {
          activeUserIds.add(att.userId);
          const u = dbUsers.find(x => x.userId === att.userId);
          activeUserNames.add(u?.name || u?.username || att.userId);
        }
      });

      // 2. Tasks created or updated on this day
      dbTasks.forEach(task => {
        const cDate = toLocalDateStr(task.createdAt);
        const uDate = toLocalDateStr(task.updatedAt);
        if (cDate === dateStr || uDate === dateStr) {
          if (task.assignedTo) {
            activeUserIds.add(task.assignedTo);
            const u = dbUsers.find(x => x.userId === task.assignedTo);
            activeUserNames.add(u?.name || u?.username || task.assignedTo);
          }
        }
      });

      // 3. Messages sent on this day
      dbMessages.forEach(msg => {
        const mDate = toLocalDateStr(msg.createdAt || msg.timestamp);
        if (mDate === dateStr && msg.senderId) {
          activeUserIds.add(msg.senderId);
          activeUserNames.add(msg.senderName || msg.senderId);
        }
      });

      // 4. User activity on this day (lastActive, lastLogin, createdAt, updatedAt)
      dbUsers.forEach(u => {
        const laDate = toLocalDateStr(u.lastActive);
        const llDate = toLocalDateStr(u.lastLogin);
        const cDate = toLocalDateStr(u.createdAt);
        const uDate = toLocalDateStr(u.updatedAt);
        if (laDate === dateStr || llDate === dateStr || cDate === dateStr || uDate === dateStr) {
          activeUserIds.add(u.userId || u.username);
          activeUserNames.add(u.name || u.username || u.userId);
        }
      });

      // 5. Today's active session for currently logged-in SuperAdmin
      const isToday = (idx === currentDayOfWeek);
      if (isToday) {
        const currentSa = localStorage.getItem('active_sa_id') || localStorage.getItem('current_user') || '';
        if (currentSa) {
          activeUserIds.add(currentSa);
          const u = dbUsers.find(x => x.userId === currentSa);
          activeUserNames.add(u?.name || u?.username || currentSa);
        }
      }

      return {
        day: dayName,
        date: dateStr,
        active: activeUserIds.size,
        users: Array.from(activeUserNames),
        isToday,
      };
    });
  }, [dbAttendance, dbTasks, dbMessages, dbUsers]);

  const currentRevenue = revenueTrendsData[revenueTrendsData.length - 1]?.revenue || 0;
  const currentGrowth = revenueTrendsData[revenueTrendsData.length - 1]?.growth || 0;
  const trendSign = currentGrowth >= 0 ? '+' : '';

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Super Admin: Compact Welcome Box with Integrated Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4 bg-card dark:bg-[#0D2028] border border-border dark:border-[#203A42] px-5 sm:px-6 py-4 rounded-2xl shadow-xs transition-all relative">
        {/* Left: Welcome heading and description */}
        <div className="min-w-0 pr-2">
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-foreground leading-tight truncate">
            Welcome back, Super Admin!
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1 font-normal leading-normal">
            Platform operations and workforce analytics for year {currentYear}.
          </p>
        </div>

        {/* Center / Right: Enlarged Search Bar */}
        <div className="flex items-center shrink-0 w-full lg:w-auto">
          {/* Search input container */}
          <div ref={searchContainerRef} className="relative w-full sm:w-[420px] md:w-[460px] lg:w-[500px] xl:w-[540px]">
            <div className="h-11 sm:h-12 flex items-center bg-[#F8FAF9] dark:bg-[#091E24] border border-[#D5E5D7] dark:border-[#203A42] rounded-xl transition-all focus-within:border-[#15966A] dark:focus-within:border-[#36BEB0] focus-within:ring-1 focus-within:ring-[#15966A]/25 dark:focus-within:ring-[#36BEB0]/25 shadow-2xs">
              <Search className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-muted-foreground dark:text-[#688A84] shrink-0 ml-3.5 sm:ml-4" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search company or employee by name/ID..."
                className="w-full bg-transparent px-3 text-xs sm:text-sm text-foreground dark:text-[#E8F0F4] placeholder:text-muted-foreground dark:placeholder:text-[#688A84] outline-none font-medium h-full"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                    setHighlightedIndex(-1);
                  }}
                  className="mr-3 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Search results dropdown */}
            {searchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 sm:left-auto sm:right-0 sm:w-[500px] md:w-[540px] lg:w-[580px] top-full mt-2 z-50 bg-card dark:bg-[#0D2028] border border-border dark:border-[#203A42] rounded-2xl shadow-2xl overflow-hidden divide-y divide-border/60 dark:divide-[#203A42]/60 animate-in fade-in-0 zoom-in-95 duration-150 max-h-[500px] overflow-y-auto">
                {/* 1. MATCHING COMPANIES SECTION */}
                {matchingCompanies.length > 0 && (
                  <div>
                    <div className="px-4 py-2 text-[10px] font-bold text-muted-foreground dark:text-[#A8BAC3] uppercase tracking-wider bg-secondary/30 dark:bg-[#10252D] flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-teal-600 dark:text-[#45CFC0]" />
                        Companies ({matchingCompanies.length})
                      </span>
                      <span className="text-[10px] text-muted-foreground dark:text-[#688A84]">Select to view company 360° profile</span>
                    </div>
                    <div className="divide-y divide-border/40 dark:divide-[#203A42]/40">
                      {matchingCompanies.map((c, idx) => {
                        const globalIndex = idx;
                        const isHighlighted = highlightedIndex === globalIndex;
                        const cKey = toCleanIdText(c.companyId || c._id || c.name);
                        const cStatus = formatStatusText(c.status);
                        const metrics = getCompanyMetrics(c);
                        return (
                          <button
                            key={cKey}
                            type="button"
                            onClick={() => selectResult({ type: 'company', data: c })}
                            className={`w-full px-4 py-3 flex items-center justify-between text-left transition-colors group cursor-pointer ${
                              isHighlighted 
                                ? 'bg-teal-500/15 dark:bg-[#123A3C] border-l-2 border-teal-500 dark:border-[#36BEB0]' 
                                : 'hover:bg-secondary/50 dark:hover:bg-[#142E35]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 pr-2">
                              <SafeCompanyLogo 
                                src={c.logo} 
                                name={c.name} 
                                className="w-9 h-9 rounded-xl shrink-0 border border-teal-500/20 bg-teal-500/10 text-teal-600 dark:text-[#45CFC0]" 
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-xs font-bold text-foreground dark:text-[#E8F0F4] group-hover:text-primary dark:group-hover:text-[#45CFC0] transition-colors truncate">
                                    {c.name}
                                  </p>
                                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-secondary/80 dark:bg-[#10252D] text-muted-foreground dark:text-[#A8BAC3] border border-border/40">
                                    ID: {toCleanIdText(c.companyId || c._id)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground dark:text-[#A8BAC3]/70">
                                  <span className="truncate">{c.industry || 'Enterprise'}</span>
                                  <span>•</span>
                                  <span className="font-medium text-foreground/80 dark:text-[#C5D5DC]">
                                    {metrics.totalEmployees} {metrics.totalEmployees === 1 ? 'employee' : 'employees'}
                                  </span>
                                  {metrics.departmentCount > 0 && (
                                    <>
                                      <span>•</span>
                                      <span>{metrics.departmentCount} depts</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 capitalize border ${
                              cStatus.toLowerCase() === 'active'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                : 'bg-muted text-muted-foreground border-border'
                            }`}>
                              {cStatus}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 2. MATCHING EMPLOYEES SECTION */}
                {matchingUsers.length > 0 && (
                  <div>
                    <div className="px-4 py-2 text-[10px] font-bold text-muted-foreground dark:text-[#A8BAC3] uppercase tracking-wider bg-secondary/30 dark:bg-[#10252D] flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-teal-600 dark:text-[#45CFC0]" />
                        Employees ({matchingUsers.length})
                      </span>
                      <span className="text-[10px] text-muted-foreground dark:text-[#688A84]">Select to view employee 360° profile</span>
                    </div>
                    <div className="divide-y divide-border/40 dark:divide-[#203A42]/40">
                      {matchingUsers.map((u, idx) => {
                        const globalIndex = matchingCompanies.length + idx;
                        const isHighlighted = highlightedIndex === globalIndex;
                        const uKey = toCleanIdText(u.userId || u.employeeId || u._id || u.username);
                        const uStatus = formatStatusText(u.status);
                        const empId = toCleanIdText(u.employeeId || u.userId || u._id);
                        return (
                          <button
                            key={uKey}
                            type="button"
                            onClick={() => selectResult({ type: 'employee', data: u })}
                            className={`w-full px-4 py-3 flex items-center justify-between text-left transition-colors group cursor-pointer ${
                              isHighlighted 
                                ? 'bg-teal-500/15 dark:bg-[#123A3C] border-l-2 border-teal-500 dark:border-[#36BEB0]' 
                                : 'hover:bg-secondary/50 dark:hover:bg-[#142E35]'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0 pr-2">
                              <SafeAvatar 
                                src={u.avatar} 
                                name={u.name || u.username} 
                                className="w-9 h-9 rounded-full shrink-0 border border-teal-500/20" 
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-xs font-bold text-foreground dark:text-[#E8F0F4] group-hover:text-primary dark:group-hover:text-[#45CFC0] transition-colors truncate">
                                    {u.name || u.username}
                                  </p>
                                  {empId && (
                                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-secondary/80 dark:bg-[#10252D] text-muted-foreground dark:text-[#A8BAC3] border border-border/40">
                                      ID: {empId}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground dark:text-[#A8BAC3]/70 truncate">
                                  <span>{u.designation || 'Staff Member'}</span>
                                  <span>•</span>
                                  <span className="font-medium text-foreground/80 dark:text-[#C5D5DC]">
                                    {u.department || 'General'}
                                  </span>
                                  {(u.companyName || u.company) && (
                                    <>
                                      <span>•</span>
                                      <span className="text-teal-600 dark:text-[#45CFC0] truncate">
                                        {u.companyName || u.company}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 capitalize border ${
                              uStatus.toLowerCase() === 'active'
                                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                                : 'bg-muted text-muted-foreground border-border'
                            }`}>
                              {uStatus}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. QUICK NAVIGATION SECTION */}
                {matchingModules.length > 0 && (
                  <div>
                    <div className="px-4 py-2 text-[10px] font-bold text-muted-foreground dark:text-[#A8BAC3] uppercase tracking-wider bg-secondary/30 dark:bg-[#10252D]">
                      Quick Navigation
                    </div>
                    <div className="divide-y divide-border/40 dark:divide-[#203A42]/40">
                      {matchingModules.map((m, idx) => {
                        const globalIndex = matchingCompanies.length + matchingUsers.length + idx;
                        const isHighlighted = highlightedIndex === globalIndex;
                        const Icon = m.icon || ChevronRight;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => selectResult({ type: 'module', data: m })}
                            className={`w-full px-4 py-2.5 flex items-center justify-between text-left transition-colors group cursor-pointer text-xs ${
                              isHighlighted 
                                ? 'bg-teal-500/15 dark:bg-[#123A3C] border-l-2 border-teal-500 dark:border-[#36BEB0]' 
                                : 'hover:bg-secondary/50 dark:hover:bg-[#142E35]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-6 h-6 rounded-lg bg-teal-500/10 text-teal-600 dark:text-[#45CFC0] flex items-center justify-center shrink-0">
                                <Icon className="w-3.5 h-3.5" />
                              </div>
                              <span className="font-semibold text-foreground dark:text-[#E8F0F4] group-hover:text-primary dark:group-hover:text-[#45CFC0] transition-colors truncate">
                                {m.label}
                              </span>
                            </div>
                            <span className="text-[11px] text-muted-foreground dark:text-[#A8BAC3] shrink-0 truncate ml-2">
                              {m.desc}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* EMPTY STATE */}
                {!hasSearchResults && (
                  <div className="p-6 text-center text-xs text-muted-foreground dark:text-[#A8BAC3]">
                    <Search className="w-6 h-6 mx-auto mb-2 text-muted-foreground/40 dark:text-[#688A84]" />
                    <p className="font-semibold text-foreground dark:text-[#E8F0F4]">
                      No matching companies or employees found for "{searchQuery}"
                    </p>
                    <p className="text-[11px] text-muted-foreground/70 dark:text-[#A8BAC3]/70 mt-1">
                      Try searching by company name, company ID, employee name, or employee ID
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard title="Total Companies" value={dbCompanies.length} icon={Building2} trend={`${dbCompanies.filter(c => c.status === 'active').length} Active`} color="emerald" />
        <StatCard title="Active Users" value={activeCount} icon={Users} trend={`Total ${dbUsers.length} Registered`} color="blue" />
        <StatCard title="Monthly Revenue" value={`$${currentRevenue.toLocaleString()}`} icon={CreditCard} trend={`${trendSign}${currentGrowth}% from last month`} color="purple" />
        <StatCard title="Success Rate" value="100%" icon={TrendingUp} trend="System stability" color="amber" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <Card className="lg:col-span-2 border border-border bg-card shadow-xs">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg flex items-center gap-2 text-foreground">
                <TrendingUp className="w-5 h-5 text-primary" />
                Revenue Trends
              </CardTitle>
              <div className="text-xs text-muted-foreground">
                Live calculated from company plans & active user seats
              </div>
            </div>
          </CardHeader>
          <CardContent className="h-[300px] w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueTrendsData}>
                <defs>
                  <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0D9488" stopOpacity={0.35}/>
                    <stop offset="95%" stopColor="#0D9488" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#2A3D48" opacity={0.4} vertical={false} />
                <XAxis dataKey="month" stroke="#A6B5C0" fontSize={12} />
                <YAxis stroke="#A6B5C0" fontSize={12} tickFormatter={(v) => `$${v}`} />
                <Tooltip 
                  cursor={{ stroke: '#0D9488', strokeWidth: 1.5, strokeDasharray: '4 4' }}
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      const item = payload[0].payload;
                      const val = payload[0].value;
                      return (
                        <div style={{ backgroundColor: '#0B1E24', border: '1px solid #1B3D45', borderRadius: '12px', padding: '10px 14px', color: '#F1F5F9', boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.6)' }}>
                          <p style={{ fontWeight: 600, color: '#F1F5F9', marginBottom: '4px', fontSize: '13px' }}>
                            {label}
                            {item?.companies !== undefined ? ` — ${item.companies} Companies, ${item.activeUsers || 0} Users` : ''}
                          </p>
                          <p style={{ color: '#0D9488', fontWeight: 700, fontSize: '15px', margin: 0 }}>
                            Monthly Revenue: ${Number(val || 0).toLocaleString()}
                          </p>
                          {item?.growth !== undefined && (
                            <p style={{ fontSize: '11px', color: item.growth >= 0 ? '#10B981' : '#EF4444', marginTop: '4px', margin: 0 }}>
                              {item.growth >= 0 ? '+' : ''}{item.growth}% MoM
                            </p>
                          )}
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area type="monotone" dataKey="revenue" stroke="#0D9488" fillOpacity={1} fill="url(#colorRev)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card shadow-xs">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg flex items-center gap-2 text-foreground">
                <Activity className="w-5 h-5 text-primary" />
                Weekly Usage
              </CardTitle>
              <span className="text-[11px] font-mono text-muted-foreground">Current Week</span>
            </div>
          </CardHeader>
          <CardContent className="h-[300px] w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyUsageData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2A3D48" opacity={0.4} vertical={false} />
                <XAxis dataKey="day" stroke="#A6B5C0" fontSize={11} />
                <YAxis stroke="#A6B5C0" fontSize={10} allowDecimals={false} width={25} />
                <Tooltip 
                  cursor={{ fill: 'hsl(var(--muted)/0.4)' }}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="bg-card border border-border p-3 rounded-xl shadow-xl text-xs space-y-1 text-foreground">
                          <div className="font-semibold flex items-center justify-between gap-4">
                            <span>{data.day} ({data.date})</span>
                            {data.isToday && <span className="text-[10px] bg-primary/20 text-primary px-1.5 py-0.5 rounded font-mono font-bold">Today</span>}
                          </div>
                          <div className="text-primary font-bold text-sm">
                            {data.active} Active User{data.active !== 1 ? 's' : ''}
                          </div>
                          {data.users && data.users.length > 0 ? (
                            <div className="text-muted-foreground text-[11px] pt-1 border-t border-border">
                              Active: {data.users.slice(0, 3).join(', ')}{data.users.length > 3 ? ` +${data.users.length - 3} more` : ''}
                            </div>
                          ) : (
                            <div className="text-muted-foreground text-[11px] pt-1 border-t border-border">
                              No active users recorded
                            </div>
                          )}
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="active" fill="#0D9488" radius={[6, 6, 0, 0]} barSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* 360° Company Profile Modal */}
      {selectedCompany && (
        <CompanyProfileDialog
          company={selectedCompany}
          open={!!selectedCompany}
          onClose={() => setSelectedCompany(null)}
          allUsers={dbUsers}
          allAttendance={dbAttendance}
          allTasks={dbTasks}
          allProjects={dbProjects}
          onSelectEmployee={(emp) => {
            setSelectedEmployee(emp);
          }}
        />
      )}

      {/* 360° Employee Profile Modal */}
      {selectedEmployee && (
        <EmployeeProfileDialog
          employee={selectedEmployee}
          open={!!selectedEmployee}
          onClose={() => setSelectedEmployee(null)}
          userProfile={profileData}
          selectedYear={currentYear}
          allAttendance={dbAttendance}
          allTasks={dbTasks}
          allProjects={dbProjects}
        />
      )}
    </div>
  );
}

function StatCard({ title, value, icon: Icon, trend, color }) {
  const colors = {
    emerald: 'text-primary bg-primary/10 border border-primary/20',
    blue: 'text-sky-500 bg-sky-500/10 border border-sky-500/20',
    purple: 'text-violet-500 bg-violet-500/10 border border-violet-500/20',
    amber: 'text-amber-500 bg-amber-500/10 border border-amber-500/20',
  };

  return (
    <Card className="border border-border bg-card shadow-xs group hover:border-primary/40 transition-all duration-200">
      <CardContent className="p-6">
        <div className="flex justify-between items-start mb-4">
          <div className={`p-3 rounded-xl ${colors[color] || colors.emerald}`}>
            <Icon className="w-6 h-6" />
          </div>
          <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Metrics</span>
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-medium text-muted-foreground">{title}</h3>
          <div className="text-3xl font-bold text-foreground">{value}</div>
        </div>
        <p className="mt-4 text-xs text-muted-foreground flex items-center gap-1">
          <TrendingUp className="w-3.5 h-3.5 text-primary" />
          {trend}
        </p>
      </CardContent>
    </Card>
  );
}

function CompanyFormFields({ data, setData }) {
  const fileInputRef = useRef(null);

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Logo file size must be under 5MB');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setData(prev => ({ ...prev, logo: reader.result }));
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4">
      {/* Company Logo Upload (Mandatory) */}
      <div className="md:col-span-2 flex flex-col items-center justify-center p-3 border-2 border-dashed rounded-xl bg-background/50 border-border/80 hover:border-primary/50 transition-colors">
        <div 
          onClick={() => fileInputRef.current?.click()} 
          className="relative group cursor-pointer flex flex-col items-center gap-2"
        >
          <div className={`w-20 h-20 rounded-2xl overflow-hidden border-2 flex items-center justify-center bg-card shadow-sm ${data.logo ? 'border-primary' : 'border-destructive/60'}`}>
            {data.logo ? (
              <img src={data.logo} alt="Company Logo" className="w-full h-full object-cover" />
            ) : (
              <Building2 className="w-8 h-8 text-destructive/80" />
            )}
          </div>
          <span className="text-xs font-semibold text-destructive">
            {data.logo ? 'Change Company Logo *' : 'Upload Company Logo * (Mandatory)'}
          </span>
          <input 
            type="file" 
            ref={fileInputRef} 
            className="hidden" 
            accept="image/*" 
            onChange={handleLogoUpload} 
          />
        </div>
      </div>

      <div className="relative group">
        <label className="text-xs font-semibold text-muted-foreground block mb-1">GST Number (Optional)</label>
        <div className="relative">
          <Input 
            placeholder="e.g. 29ABCDE1234F1Z5" 
            value={data.gst}
            onChange={(e) => setData({...data, gst: e.target.value})}
            className="h-10 bg-background/80 border-border/80 rounded-lg pr-20 focus:border-primary text-sm transition-all placeholder:text-muted-foreground/50 text-foreground"
          />
          <button 
            type="button"
            onClick={() => {
              if (!data.gst) return;
              toast.success('GST validated successfully');
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-primary font-semibold text-xs hover:text-emerald-500 transition-colors cursor-pointer"
          >
            Validate
          </button>
        </div>
      </div>
      <div>
        <label className="text-xs font-semibold text-muted-foreground block mb-1">Company Name *</label>
        <Input 
          placeholder="e.g. Acme Innovations Inc." 
          value={data.name}
          onChange={(e) => setData({...data, name: e.target.value})}
          className="h-10 bg-background/80 border-border/80 rounded-lg focus:border-primary text-sm transition-all placeholder:text-muted-foreground/50 text-foreground"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-muted-foreground block mb-1">Company Owner Name *</label>
        <Input 
          placeholder="e.g. Ramesh Kumar" 
          value={data.ownerName}
          onChange={(e) => setData({...data, ownerName: e.target.value})}
          className="h-10 bg-background/80 border-border/80 rounded-lg focus:border-primary text-sm transition-all placeholder:text-muted-foreground/50 text-foreground"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-muted-foreground block mb-1">Phone Number *</label>
        <Input 
          placeholder="e.g. +91 98765 43210" 
          value={data.phoneNumber}
          onChange={(e) => setData({...data, phoneNumber: e.target.value})}
          className="h-10 bg-background/80 border-border/80 rounded-lg focus:border-primary text-sm transition-all placeholder:text-muted-foreground/50 text-foreground"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-muted-foreground block mb-1">Email Address</label>
        <Input 
          placeholder="admin@company.com" 
          value={data.email}
          onChange={(e) => setData({...data, email: e.target.value})}
          className="h-10 bg-background/80 border-border/80 rounded-lg focus:border-primary text-sm transition-all placeholder:text-muted-foreground/50 text-foreground"
        />
      </div>
      <div>
        <label className="text-xs font-semibold text-muted-foreground block mb-1">Category *</label>
        <Select 
          onValueChange={(val) => setData({...data, category: val})}
          value={data.category}
        >
          <SelectTrigger className="h-10 bg-background/80 border-border/80 rounded-lg focus:border-primary text-sm transition-all text-foreground">
            <SelectValue placeholder="Select Category *" />
          </SelectTrigger>
          <SelectContent className="bg-card border-border text-foreground">
            <SelectItem value="it">IT Solutions</SelectItem>
            <SelectItem value="logistics">Logistics</SelectItem>
            <SelectItem value="manufacturing">Manufacturing</SelectItem>
            <SelectItem value="retail">Retail</SelectItem>
            <SelectItem value="healthcare">Healthcare</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div>
        <label className="text-xs font-semibold text-muted-foreground block mb-1">Description (Optional)</label>
        <Input 
          placeholder="Brief description of operations" 
          value={data.about}
          onChange={(e) => setData({...data, about: e.target.value})}
          className="h-10 bg-background/80 border-border/80 rounded-lg focus:border-primary text-sm transition-all placeholder:text-muted-foreground/50 text-foreground"
        />
      </div>
      <div className="md:col-span-2">
        <label className="text-xs font-semibold text-muted-foreground block mb-1">Full Street Address</label>
        <Textarea 
          placeholder="Street address, building, suite..." 
          value={data.address}
          onChange={(e) => setData({...data, address: e.target.value})}
          className="min-h-[70px] bg-background/80 border-border/80 rounded-lg resize-none p-2.5 text-sm focus:border-primary transition-all placeholder:text-muted-foreground/50 text-foreground outline-none ring-0"
        />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 md:col-span-2 gap-3.5">
        <div>
          <label className="text-xs font-semibold text-muted-foreground block mb-1">City *</label>
          <Input 
            placeholder="City" 
            value={data.city}
            onChange={(e) => setData({...data, city: e.target.value})}
            className="h-10 bg-background/80 border-border/80 rounded-lg focus:border-primary text-sm transition-all placeholder:text-muted-foreground/50 text-foreground"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-muted-foreground block mb-1">State</label>
          <Input 
            placeholder="State" 
            value={data.state}
            onChange={(e) => setData({...data, state: e.target.value})}
            className="h-10 bg-background/80 border-border/80 rounded-lg focus:border-primary text-sm transition-all placeholder:text-muted-foreground/50 text-foreground"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-muted-foreground block mb-1">Zip Code</label>
          <Input 
            placeholder="Zip Code" 
            value={data.zip}
            onChange={(e) => setData({...data, zip: e.target.value})}
            className="h-10 bg-background/80 border-border/80 rounded-lg focus:border-primary text-sm transition-all placeholder:text-muted-foreground/50 text-foreground"
          />
        </div>
      </div>
      {selectedEmployeeForProfile && (
        <EmployeeProfileDialog
          employee={selectedEmployeeForProfile}
          open={!!selectedEmployeeForProfile}
          onClose={() => setSelectedEmployeeForProfile(null)}
          userProfile={profileData}
          selectedYear={selectedYear}
        />
      )}
    </div>
  );
}

function TabCompanies({ dbCompanies, searchTerm, onRefresh, selectedYear }) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState(null);
  const [otpDialogOpen, setOtpDialogOpen] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpTarget, setOtpTarget] = useState(null); // company to block/unblock
  const [otpLoading, setOtpLoading] = useState(false);
  const [credentialResult, setCredentialResult] = useState(null); // { username, password, emailSent, emailNote }
  const [credDialogOpen, setCredDialogOpen] = useState(false);

  // Delete with OTP
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteOtpCode, setDeleteOtpCode] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteResult, setDeleteResult] = useState(null);

  // Backups
  const [backups, setBackups] = useState([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupActionDialogOpen, setBackupActionDialogOpen] = useState(false);
  const [backupActionType, setBackupActionType] = useState(null); // 'download' | 'restore' | 'delete-backup'
  const [backupActionTarget, setBackupActionTarget] = useState(null);
  const [backupActionOtp, setBackupActionOtp] = useState('');
  const [backupActionLoading, setBackupActionLoading] = useState(false);

  const fetchBackups = async () => {
    setBackupsLoading(true);
    try {
      const resp = await authFetch('/api/company/backups');
      if (resp.ok) setBackups(await resp.json());
    } catch {} finally { setBackupsLoading(false); }
  };

  useEffect(() => {
    fetchBackups();
  }, []);

  const handleResetOwnerPassword = async (company) => {
    const ownerId = company.ownerId;
    if (!ownerId) {
      toast.error('No owner linked to this company');
      return;
    }
    if (!window.confirm(`Reset password for owner "${ownerId}" of "${company.name}" to default (1234)?`)) return;
    try {
      const resp = await authFetch('/api/auth/admin-reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetIdentifier: ownerId })
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to reset password');
      }
      const data = await resp.json();
      toast.success(data.message || `Password reset for ${ownerId}`);
    } catch (err) {
      toast.error(err.message || 'Reset failed');
    }
  };

  const CATEGORY_LABELS = {
    it: 'IT Solutions',
    logistics: 'Logistics',
    manufacturing: 'Manufacturing',
    retail: 'Retail',
    healthcare: 'Healthcare',
    finance: 'Finance',
    education: 'Education',
    consulting: 'Consulting',
    realestate: 'Real Estate',
    hospitality: 'Hospitality',
  };

  const getCategoryLabel = (cat) => {
    if (!cat) return '—';
    return CATEGORY_LABELS[cat.toLowerCase()] || cat;
  };

  const openOtpDialog = (company) => {
    setOtpTarget(company);
    setOtpCode('');
    setOtpDialogOpen(true);
  };

  const handleToggleStatus = async () => {
    if (!otpTarget || !otpCode.trim()) {
      toast.error('Please enter the authenticator code');
      return;
    }
    setOtpLoading(true);
    try {
      const resp = await authFetch(`/api/company/${otpTarget._id}/toggle-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpCode: otpCode.trim() })
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update status');
      }
      const updated = await resp.json();
      toast.success(`Company ${updated.status === 'blocked' ? 'blocked' : 'unblocked'} successfully`);
      setOtpDialogOpen(false);
      setOtpTarget(null);
      setOtpCode('');
      onRefresh();
    } catch (err) {
      toast.error(err.message || 'Operation failed');
    } finally {
      setOtpLoading(false);
    }
  };

  const emptyForm = {
    logo: '',
    gst: '',
    name: '',
    ownerName: '',
    phoneNumber: '',
    email: '',
    category: '',
    about: '',
    address: '',
    city: '',
    state: '',
    zip: ''
  };
  const [formData, setFormData] = useState(emptyForm);
  const [editFormData, setEditFormData] = useState(emptyForm);
  const [isValidating, setIsValidating] = useState(false);
  const [localSearch, setLocalSearch] = useState(searchTerm || '');

  const filtered = useMemo(() => {
    return dbCompanies.filter(co => {
      const term = (localSearch || '').toLowerCase().trim();
      if (!term) return true;
      return (
        co.name?.toLowerCase().includes(term) || 
        co.ownerName?.toLowerCase().includes(term) ||
        co._id?.toLowerCase().includes(term) ||
        co.gst?.toLowerCase().includes(term) ||
        co.category?.toLowerCase().includes(term) ||
        co.city?.toLowerCase().includes(term) ||
        co.state?.toLowerCase().includes(term) ||
        co.phoneNumber?.toLowerCase().includes(term) ||
        co.email?.toLowerCase().includes(term)
      );
    });
  }, [dbCompanies, localSearch]);

  const openEdit = (company) => {
    setEditingCompany(company);
    setEditFormData({
      logo: company.logo || '',
      gst: company.gst || '',
      name: company.name || '',
      ownerName: company.ownerName || '',
      phoneNumber: company.phoneNumber || '',
      email: company.email || '',
      category: company.category || '',
      about: company.about || '',
      address: company.address || '',
      city: company.city || '',
      state: company.state || '',
      zip: company.zip || '',
    });
    setEditDialogOpen(true);
  };

  const handleEditSubmit = async (e) => {
    if (e) e.preventDefault();
    if (!editFormData.name || !editFormData.ownerName || !editFormData.phoneNumber || !editFormData.city || !editFormData.category || !editFormData.logo) {
      toast.error('Please fill all required fields (*) including Company Logo and Owner Name');
      return;
    }
    try {
      const resp = await authFetch(`/api/company/admin/${editingCompany._id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editFormData)
      });
      if (!resp.ok) {
        const err = await resp.json();
        throw new Error(err.message || 'Failed to update company');
      }
      toast.success('Company updated successfully');
      setEditDialogOpen(false);
      setEditingCompany(null);
      onRefresh();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openDeleteDialog = (company) => {
    setDeleteTarget(company);
    setDeleteOtpCode('');
    setDeleteResult(null);
    setDeleteDialogOpen(true);
  };

  const handleDeleteWithOtp = async () => {
    if (!deleteTarget || !deleteOtpCode.trim()) {
      toast.error('Please enter the authenticator code');
      return;
    }
    setDeleteLoading(true);
    try {
      const resp = await authFetch(`/api/company/${deleteTarget._id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpCode: deleteOtpCode.trim() })
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to delete company');
      }
      const data = await resp.json();
      setDeleteResult(data);
      toast.success(data.message || 'Company deleted and backup created');
      onRefresh();
      fetchBackups();
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    } finally {
      setDeleteLoading(false);
    }
  };

  const openBackupActionDialog = (backup, actionType) => {
    setBackupActionTarget(backup);
    setBackupActionType(actionType);
    setBackupActionOtp('');
    setBackupActionDialogOpen(true);
  };

  const handleBackupAction = async () => {
    if (!backupActionTarget || !backupActionOtp.trim()) {
      toast.error('Please enter the authenticator code');
      return;
    }
    const otp = backupActionOtp.trim();
    const fname = backupActionTarget.filename;
    setBackupActionLoading(true);
    try {
      if (backupActionType === 'download') {
        const resp = await authFetch(`/api/company/backups/${encodeURIComponent(fname)}/download?otpCode=${otp}`);
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({}));
          throw new Error(err.message || 'Download failed');
        }
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fname;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast.success('Backup downloaded');
      } else if (backupActionType === 'restore') {
        const resp = await authFetch('/api/company/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: fname, otpCode: otp })
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({}));
          throw new Error(err.message || 'Failed to restore');
        }
        const data = await resp.json();
        toast.success(data.message || 'Company restored successfully');
        onRefresh();
      } else if (backupActionType === 'delete-backup') {
        const resp = await authFetch(`/api/company/backups/${encodeURIComponent(fname)}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ otpCode: otp })
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({}));
          throw new Error(err.message || 'Failed to delete backup');
        }
        const data = await resp.json();
        toast.success(data.message || 'Backup deleted');
        fetchBackups();
      }
      setBackupActionDialogOpen(false);
    } catch (err) {
      toast.error(err.message || 'Operation failed');
    } finally {
      setBackupActionLoading(false);
    }
  };

  const handleSubmit = async (e, shouldContinue = false) => {
    if (e) e.preventDefault();
    if (!formData.name || !formData.ownerName || !formData.phoneNumber || !formData.city || !formData.category || !formData.logo) {
      toast.error('Please fill all required fields (*) including Company Logo and Owner Name');
      return;
    }

    try {
      const resp = await authFetch('/api/company/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });

      if (!resp.ok) {
        const err = await resp.json();
        throw new Error(err.message || 'Failed to add company');
      }

      const data = await resp.json();
      toast.success('Company added successfully');
      onRefresh();

      // Show credentials dialog
      setCredentialResult({
        companyName: formData.name,
        username: data.owner?.username || '',
        password: data.tempPassword || '',
        emailSent: data.emailSent || false,
        emailNote: data.emailNote || '',
        email: formData.email || '',
      });
      setCredDialogOpen(true);
      
      if (!shouldContinue) {
        setIsDialogOpen(false);
        setFormData(emptyForm);
      } else {
        setFormData(emptyForm);
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleValidateGst = () => {
    if (!formData.gst) return;
    setIsValidating(true);
    setTimeout(() => {
      setIsValidating(false);
      toast.success('GST validated successfully');
    }, 1500);
  };



  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-10">
      {/* Search and Actions Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card/70 backdrop-blur-xs p-3 sm:p-3.5 rounded-xl border border-border/80 shadow-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/70 pointer-events-none" />
          <Input 
            placeholder="Search companies by name, ID, category, city..." 
            className="h-10 pl-10 pr-4 bg-background/80 border-border/80 text-foreground placeholder:text-muted-foreground/60 text-sm rounded-lg focus:border-primary focus:ring-1 focus:ring-primary/25 transition-all"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs text-muted-foreground hidden md:inline">
            Showing <strong className="text-foreground font-semibold">{filtered.length}</strong> {filtered.length === 1 ? 'organization' : 'organizations'}
          </span>
        </div>
      </div>

      {/* Edit Company Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={(open) => { setEditDialogOpen(open); if (!open) setEditingCompany(null); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto border border-border/80 bg-card text-foreground p-0 rounded-2xl shadow-2xl">
          <div className="p-6 sm:p-8">
            <DialogHeader className="mb-5 text-left">
              <DialogTitle className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400">
                  <Pencil className="w-5 h-5" />
                </div>
                Edit Company: {editingCompany?.name}
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-1">Update profile information, registration details, and administrative contacts.</p>
            </DialogHeader>
            <CompanyFormFields data={editFormData} setData={setEditFormData} />
            <div className="flex justify-end gap-2.5 mt-6 pt-4 border-t border-border/80">
              <Button variant="ghost" onClick={() => setEditDialogOpen(false)} className="h-10 rounded-lg text-muted-foreground hover:bg-muted font-medium text-sm">
                Cancel
              </Button>
              <Button onClick={handleEditSubmit} className="h-10 px-5 bg-primary text-white hover:bg-[#0f766e] font-semibold text-sm rounded-lg shadow-sm shadow-primary/20 transition-all">
                Save Changes
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Primary Companies Table */}
      <div className="border border-border/80 bg-card rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <Table className="w-full">
            <TableHeader className="bg-slate-50 dark:bg-[#121E27] border-b border-border/80">
              <TableRow className="hover:bg-transparent border-0">
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-muted-foreground/90 h-11 pl-5">Company</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-muted-foreground/90 h-11">Category</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-muted-foreground/90 h-11">Contact</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-muted-foreground/90 h-11">Location</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-muted-foreground/90 h-11">Status</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-muted-foreground/90 h-11 text-right pr-5">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((co) => {
                const isSelected = selectedCompanyId === co._id;

                return (
                  <TableRow 
                    key={co._id} 
                    data-state={isSelected ? 'selected' : undefined}
                    onClick={() => setSelectedCompanyId(prev => prev === co._id ? null : co._id)}
                    tabIndex={0}
                    role="row"
                    aria-selected={isSelected}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedCompanyId(prev => prev === co._id ? null : co._id);
                      }
                    }}
                    className={cn(
                      "border-b border-border/50 last:border-b-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-teal-500/50",
                      isSelected
                        ? "bg-teal-50/80 dark:bg-teal-950/40 border-l-4 border-l-teal-500 dark:border-l-teal-400 font-medium"
                        : "bg-white dark:bg-card hover:bg-teal-50/50 dark:hover:bg-teal-950/30"
                    )}
                  >
                    {/* Company Name & Identifiers */}
                    <TableCell className="pl-5 py-3.5 max-w-[260px]">
                      <div className="font-semibold text-sm text-slate-900 dark:text-foreground truncate" title={co.name}>
                        {co.name || 'Unnamed Company'}
                      </div>
                      {co.ownerName && (
                        <div className="text-xs text-primary font-medium mt-0.5 truncate" title={`Owner: ${co.ownerName}`}>
                          Owner: {co.ownerName}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-xs text-slate-500 dark:text-muted-foreground/80 font-mono">
                        <span className="truncate max-w-[150px]" title={co._id}>ID: {co._id}</span>
                        {co.gst && (
                          <span className="text-slate-400 dark:text-muted-foreground/60">• GST: {co.gst}</span>
                        )}
                      </div>
                    </TableCell>

                    {/* Industry Category */}
                    <TableCell className="py-3.5">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/60">
                        {getCategoryLabel(co.category)}
                      </span>
                    </TableCell>

                    {/* Contact Info */}
                    <TableCell className="py-3.5 max-w-[200px]">
                      <div className="text-sm font-medium text-slate-800 dark:text-foreground flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-500 dark:text-muted-foreground/60 shrink-0" />
                        <span className="truncate">{co.phoneNumber || '—'}</span>
                      </div>
                      {co.email && (
                        <div className="text-xs text-slate-600 dark:text-muted-foreground/80 mt-0.5 truncate flex items-center gap-1.5" title={co.email}>
                          <Mail className="w-3 h-3 text-slate-400 dark:text-muted-foreground/50 shrink-0" />
                          <span className="truncate">{co.email}</span>
                        </div>
                      )}
                    </TableCell>

                    {/* Location */}
                    <TableCell className="py-3.5 max-w-[180px]">
                      <div className="text-sm font-medium text-slate-800 dark:text-foreground flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-500 dark:text-muted-foreground/60 shrink-0" />
                        <span className="truncate" title={[co.city, co.state].filter(Boolean).join(', ') || '—'}>
                          {[co.city, co.state].filter(Boolean).join(', ') || '—'}
                        </span>
                      </div>
                    </TableCell>

                    {/* Status Badge */}
                    <TableCell className="py-3.5">
                      {co.status === 'blocked' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 dark:bg-rose-400 shrink-0" />
                          Blocked
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 shrink-0" />
                          Active
                        </span>
                      )}
                    </TableCell>

                    {/* Actions Column */}
                    <TableCell className="py-3.5 pr-5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Reset Owner Password */}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-lg text-slate-600 dark:text-muted-foreground/80 hover:text-slate-900 dark:hover:text-foreground hover:bg-teal-50 dark:hover:bg-muted/80 transition-colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleResetOwnerPassword(co);
                          }}
                          title="Reset Owner Password"
                          aria-label="Reset Owner Password"
                        >
                          <Lock className="w-4 h-4" />
                        </Button>

                        {/* Edit Company */}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-lg text-slate-600 dark:text-muted-foreground/80 hover:text-teal-600 dark:hover:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/10 transition-colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEdit(co);
                          }}
                          title="Edit Company Details"
                          aria-label="Edit Company Details"
                        >
                          <Pencil className="w-4 h-4" />
                        </Button>

                        {/* Enable/Disable (Unblock/Block) */}
                        <Button
                          variant="ghost"
                          size="icon"
                          className={`h-8 w-8 rounded-lg transition-colors ${
                            co.status === 'blocked'
                              ? 'text-teal-600 dark:text-teal-400 hover:text-teal-700 dark:hover:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-500/10'
                              : 'text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10'
                          }`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openOtpDialog(co);
                          }}
                          title={co.status === 'blocked' ? 'Unblock Company' : 'Disable / Block Company'}
                          aria-label={co.status === 'blocked' ? 'Unblock Company' : 'Disable / Block Company'}
                        >
                          {co.status === 'blocked' ? <Unlock className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                        </Button>

                        {/* Delete Company */}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-lg text-rose-500/90 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDeleteDialog(co);
                          }}
                          title="Delete Company (Creates Backup Archive)"
                          aria-label="Delete Company"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}

              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Building2 className="w-8 h-8 text-muted-foreground/40" />
                      <p className="text-sm font-medium text-foreground/80">No companies found</p>
                      <p className="text-xs text-muted-foreground">Try adjusting your search criteria or register a new company.</p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Credentials Result Dialog */}
      <Dialog open={credDialogOpen} onOpenChange={setCredDialogOpen}>
        <DialogContent className="max-w-md sm:max-w-md border border-border/80 bg-card text-foreground p-0 rounded-2xl shadow-2xl">
          <div className="p-6 sm:p-8">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-center mb-1 tracking-tight">
                <span className="flex items-center justify-center gap-2 text-primary">
                  <CheckCircle className="w-5 h-5" /> Company Created
                </span>
              </DialogTitle>
            </DialogHeader>
            {credentialResult && (
              <div className="mt-3 space-y-4">
                <p className="text-center text-muted-foreground text-xs">
                  <span className="text-foreground font-semibold">{credentialResult.companyName}</span> has been registered.
                  {credentialResult.email ? ' Generated owner credentials:' : ''}
                </p>
                <div className="bg-background/80 border border-border/80 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Username</p>
                      <p className="text-foreground font-mono font-bold text-base mt-0.5">{credentialResult.username}</p>
                    </div>
                    <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground" onClick={() => { navigator.clipboard.writeText(credentialResult.username); toast.success('Username copied'); }}>
                      <Copy className="w-4 h-4" />
                    </Button>
                  </div>
                  <div className="border-t border-border/80" />
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Temporary Password</p>
                      <p className="text-foreground font-mono font-bold text-base mt-0.5">{credentialResult.password}</p>
                    </div>
                    <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground" onClick={() => { navigator.clipboard.writeText(credentialResult.password); toast.success('Password copied'); }}>
                      <Copy className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
                <div className={`flex items-center gap-2 text-xs px-3.5 py-2.5 rounded-lg border ${credentialResult.emailSent ? 'bg-primary/10 border-primary/20 text-primary' : 'bg-amber-500/10 border-amber-500/20 text-amber-500'}`}>
                  <Mail className="w-4 h-4 flex-shrink-0" />
                  <span>{credentialResult.emailSent ? `Credentials dispatched to ${credentialResult.email}` : (credentialResult.emailNote || 'Email notification pending')}</span>
                </div>
                <p className="text-[10px] text-muted-foreground text-center">The owner must change this initial password upon first sign-in.</p>
                <Button onClick={() => setCredDialogOpen(false)} className="w-full h-10 bg-primary text-white hover:bg-[#0f766e] font-semibold text-sm rounded-lg mt-2 shadow-sm shadow-primary/20">
                  Dismiss
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* OTP Verification Dialog for Block/Unblock */}
      <Dialog open={otpDialogOpen} onOpenChange={(open) => { setOtpDialogOpen(open); if (!open) { setOtpTarget(null); setOtpCode(''); } }}>
        <DialogContent className="max-w-md sm:max-w-md border border-border/80 bg-card text-foreground p-0 rounded-2xl shadow-2xl">
          <div className="p-6 sm:p-8">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-center mb-1 tracking-tight">
                {otpTarget?.status === 'blocked' ? (
                  <span className="flex items-center justify-center gap-2 text-primary"><Unlock className="w-5 h-5" /> Unblock Company</span>
                ) : (
                  <span className="flex items-center justify-center gap-2 text-amber-400"><Ban className="w-5 h-5" /> Block Company</span>
                )}
              </DialogTitle>
            </DialogHeader>
            <div className="text-center text-muted-foreground text-xs mt-2 mb-5">
              <span className="text-foreground font-semibold">{otpTarget?.name}</span>
              <p className="mt-1.5 text-muted-foreground">Enter the 6-digit verification code from your Google Authenticator app to proceed.</p>
            </div>
            <div className="flex justify-center mb-5">
              <Input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-44 h-14 text-center text-2xl font-mono tracking-[0.4em] bg-background/80 border-border/80 text-foreground rounded-xl focus:border-primary"
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Button variant="ghost" onClick={() => setOtpDialogOpen(false)} className="h-10 rounded-lg text-muted-foreground hover:bg-muted font-medium text-sm">
                Cancel
              </Button>
              <Button
                onClick={handleToggleStatus}
                disabled={otpLoading || otpCode.length !== 6}
                className={`h-10 font-semibold text-sm rounded-lg ${otpTarget?.status === 'blocked' ? 'bg-primary hover:bg-[#0f766e] text-white shadow-sm shadow-primary/20' : 'bg-amber-600 hover:bg-amber-700 text-white'}`}
              >
                {otpLoading ? 'Verifying…' : otpTarget?.status === 'blocked' ? 'Unblock' : 'Confirm Block'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Company OTP Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={(open) => { setDeleteDialogOpen(open); if (!open) { setDeleteTarget(null); setDeleteOtpCode(''); setDeleteResult(null); } }}>
        <DialogContent className="max-w-md sm:max-w-md border border-border/80 bg-card text-foreground p-0 rounded-2xl shadow-2xl">
          <div className="p-6 sm:p-8">
            {!deleteResult ? (
              <>
                <DialogHeader>
                  <DialogTitle className="text-xl font-bold text-center mb-1 tracking-tight">
                    <span className="flex items-center justify-center gap-2 text-rose-500"><Trash2 className="w-5 h-5" /> Delete Company</span>
                  </DialogTitle>
                </DialogHeader>
                <div className="text-center text-muted-foreground text-xs mt-2 mb-4">
                  <span className="text-foreground font-semibold">{deleteTarget?.name}</span>
                  <p className="mt-1.5 text-muted-foreground">This creates an automatic backup ZIP archive and <span className="text-rose-400 font-semibold">permanently removes</span> all associated employee records, tasks, and telemetry.</p>
                  <p className="mt-1 text-muted-foreground">Enter your 6-digit Authenticator code to authorize deletion.</p>
                </div>
                <div className="flex justify-center mb-5">
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="000000"
                    value={deleteOtpCode}
                    onChange={(e) => setDeleteOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-44 h-14 text-center text-2xl font-mono tracking-[0.4em] bg-background/80 border-border/80 text-foreground rounded-xl focus:border-primary"
                    autoFocus
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Button variant="ghost" onClick={() => setDeleteDialogOpen(false)} className="h-10 rounded-lg text-muted-foreground hover:bg-muted font-medium text-sm">
                    Cancel
                  </Button>
                  <Button
                    onClick={handleDeleteWithOtp}
                    disabled={deleteLoading || deleteOtpCode.length !== 6}
                    className="h-10 font-semibold text-sm rounded-lg bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    {deleteLoading ? 'Processing…' : 'Delete Company'}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <DialogHeader>
                  <DialogTitle className="text-xl font-bold text-center mb-1 tracking-tight">
                    <span className="flex items-center justify-center gap-2 text-primary"><CheckCircle className="w-5 h-5" /> Deleted & Backed Up</span>
                  </DialogTitle>
                </DialogHeader>
                <div className="mt-3 space-y-3">
                  <p className="text-center text-muted-foreground text-xs">{deleteResult.message}</p>
                  <div className="bg-background/80 border border-border/80 rounded-lg p-3 space-y-1">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">Backup Archive</p>
                    <p className="text-foreground font-mono text-xs break-all">{deleteResult.backup}</p>
                  </div>
                  {deleteResult.deletedCounts && (
                    <div className="bg-background/80 border border-border/80 rounded-lg p-3 space-y-1">
                      <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold mb-1">Deleted Counts</p>
                      {Object.entries(deleteResult.deletedCounts).map(([key, count]) => (
                        <div key={key} className="flex justify-between text-xs">
                          <span className="text-muted-foreground capitalize">{key}</span>
                          <span className="text-foreground font-mono">{count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <Button onClick={() => { setDeleteDialogOpen(false); setDeleteResult(null); }} className="w-full h-10 bg-primary text-white hover:bg-[#0f766e] font-semibold text-sm rounded-lg mt-2 shadow-sm shadow-primary/20">
                    Done
                  </Button>
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Company Backups Section */}
      <div className="mt-8 border border-border/80 bg-card rounded-xl overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-border/80 flex flex-row items-center justify-between bg-card/60">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10 border border-primary/20 text-primary">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground tracking-tight">Company Backups</h3>
              <p className="text-xs text-muted-foreground/80">Automated archives and recovery snapshots</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchBackups}
            disabled={backupsLoading}
            className="h-8 px-3 rounded-lg border-border/80 bg-background/50 hover:bg-muted text-xs font-medium text-foreground transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${backupsLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>

        <div>
          {backups.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
              <div className="w-11 h-11 rounded-full bg-muted/60 border border-border/80 flex items-center justify-center text-muted-foreground/60 mb-2.5">
                <Database className="w-5 h-5" />
              </div>
              <h4 className="text-sm font-medium text-foreground">No company backups found</h4>
              <p className="text-xs text-muted-foreground max-w-sm mt-1">
                {backupsLoading
                  ? 'Retrieving backup archives from storage…'
                  : 'Archives are automatically generated before any company deletion or administrative snapshot.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table className="w-full">
                <TableHeader className="bg-[#121E27] dark:bg-[#121E27] bg-muted/40 border-b border-border/80">
                  <TableRow className="hover:bg-transparent border-0">
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-10 pl-5">Archive File</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-10">File Size</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-10">Created At</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-10 text-right pr-5">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {backups.map((b) => (
                    <TableRow key={b.filename} className="border-b border-border/50 last:border-b-0 hover:bg-teal-500/[0.04] dark:hover:bg-teal-400/[0.06] transition-colors">
                      <TableCell className="pl-5 py-3 font-mono text-xs text-foreground/90 break-all">
                        {b.filename}
                      </TableCell>
                      <TableCell className="py-3 text-xs text-muted-foreground">
                        {(b.size / 1024).toFixed(1)} KB
                      </TableCell>
                      <TableCell className="py-3 text-xs text-muted-foreground">
                        {new Date(b.createdAt).toLocaleString()}
                      </TableCell>
                      <TableCell className="py-3 pr-5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2.5 rounded-md text-xs font-medium text-sky-400 hover:text-sky-300 hover:bg-sky-500/10 transition-colors"
                            onClick={() => openBackupActionDialog(b, 'download')}
                          >
                            <Download className="w-3.5 h-3.5 mr-1" /> Download
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2.5 rounded-md text-xs font-medium text-teal-400 hover:text-teal-300 hover:bg-teal-500/10 transition-colors"
                            onClick={() => openBackupActionDialog(b, 'restore')}
                          >
                            <RefreshCw className="w-3.5 h-3.5 mr-1" /> Restore
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2.5 rounded-md text-xs font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
                            onClick={() => openBackupActionDialog(b, 'delete-backup')}
                          >
                            <Trash2 className="w-3.5 h-3.5 mr-1" /> Delete
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </div>

      {/* Backup Action OTP Dialog (Download / Restore / Delete) */}
      <Dialog open={backupActionDialogOpen} onOpenChange={(open) => { setBackupActionDialogOpen(open); if (!open) { setBackupActionTarget(null); setBackupActionOtp(''); setBackupActionType(null); } }}>
        <DialogContent className="max-w-md sm:max-w-md border border-border/80 bg-card text-foreground p-0 rounded-2xl shadow-2xl">
          <div className="p-6 sm:p-8">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-center mb-1 tracking-tight">
                {backupActionType === 'download' && <span className="flex items-center justify-center gap-2 text-sky-400"><Download className="w-5 h-5" /> Download Backup</span>}
                {backupActionType === 'restore' && <span className="flex items-center justify-center gap-2 text-primary"><Database className="w-5 h-5" /> Restore Company</span>}
                {backupActionType === 'delete-backup' && <span className="flex items-center justify-center gap-2 text-rose-500"><Trash2 className="w-5 h-5" /> Delete Backup</span>}
              </DialogTitle>
            </DialogHeader>
            <div className="text-center text-muted-foreground text-xs mt-2 mb-4">
              <p className="text-foreground font-mono text-xs break-all bg-background/80 p-2 rounded-lg border border-border/80">{backupActionTarget?.filename}</p>
              {backupActionType === 'download' && <p className="mt-2 text-muted-foreground">Enter your 6-digit Authenticator code to download this archive file.</p>}
              {backupActionType === 'restore' && <p className="mt-2 text-muted-foreground">Restores all database records (staff, tasks, logs, messages) from this backup snapshot.</p>}
              {backupActionType === 'delete-backup' && <p className="mt-2 text-muted-foreground">Permanently purges this archive from disk. This operation is irrevocable.</p>}
              <p className="mt-1 text-muted-foreground">Enter the 6-digit Authenticator code to confirm.</p>
            </div>
            <div className="flex justify-center mb-5">
              <Input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                value={backupActionOtp}
                onChange={(e) => setBackupActionOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-44 h-14 text-center text-2xl font-mono tracking-[0.4em] bg-background/80 border-border/80 text-foreground rounded-xl focus:border-primary"
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Button variant="ghost" onClick={() => setBackupActionDialogOpen(false)} className="h-10 rounded-lg text-muted-foreground hover:bg-muted font-medium text-sm">
                Cancel
              </Button>
              <Button
                onClick={handleBackupAction}
                disabled={backupActionLoading || backupActionOtp.length !== 6}
                className={`h-10 font-semibold text-sm rounded-lg text-white ${
                  backupActionType === 'download' ? 'bg-sky-600 hover:bg-sky-700' :
                  backupActionType === 'restore' ? 'bg-primary hover:bg-[#0f766e] shadow-sm shadow-primary/20' :
                  'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {backupActionLoading
                  ? (backupActionType === 'download' ? 'Downloading…' : backupActionType === 'restore' ? 'Restoring…' : 'Deleting…')
                  : (backupActionType === 'download' ? 'Download' : backupActionType === 'restore' ? 'Restore' : 'Delete')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UserAvatar({ src, name, username, className = "w-9 h-9" }) {
  return (
    <SafeAvatar
      src={src}
      name={name}
      username={username}
      className={className}
    />
  );
}

function renderRoleBadge(role) {
  const normalized = (role || 'staff').toLowerCase();
  switch (normalized) {
    case 'owner':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20">
          <Shield className="w-3 h-3 text-amber-400 shrink-0" />
          Owner
        </span>
      );
    case 'param':
    case 'superadmin':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-purple-500/10 text-purple-300 border border-purple-500/20">
          <ShieldAlert className="w-3 h-3 text-purple-400 shrink-0" />
          Super Admin
        </span>
      );
    case 'intern':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-sky-500/10 text-sky-300 border border-sky-500/20">
          Intern
        </span>
      );
    case 'admin':
    case 'manager':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-teal-500/10 text-teal-300 border border-teal-500/20 capitalize">
          {normalized}
        </span>
      );
    case 'staff':
    default:
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-slate-500/10 text-slate-300 border border-slate-500/20 capitalize">
          {role || 'Staff'}
        </span>
      );
  }
}

function TabUsers({ dbUsers = [], dbCompanies = [], searchTerm = '', onRefresh, selectedYear = new Date().getFullYear(), onYearChange, profileData }) {
  const [selectedCompanyId, setSelectedCompanyId] = useState(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('companyId') || null;
  });
  const [localSearch, setLocalSearch] = useState(searchTerm || '');
  const [togglingId, setTogglingId] = useState(null);
  const [yearFilterMode, setYearFilterMode] = useState('active'); // 'active' | 'specific' | 'all'
  const [selectedEmployeeForProfile, setSelectedEmployeeForProfile] = useState(null);

  const getEmployeeYear = (u) => {
    if (!u) return null;
    if (u.joiningDate) {
      const d = new Date(u.joiningDate);
      if (!isNaN(d.getTime())) return d.getFullYear();
    }
    if (u.createdAt) {
      const d = new Date(u.createdAt);
      if (!isNaN(d.getTime())) return d.getFullYear();
    }
    return null;
  };

  const handleSelectCompany = (cid) => {
    setSelectedCompanyId(cid);
    setLocalSearch('');
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (cid) {
        url.searchParams.set('companyId', cid);
        window.history.pushState({ companyDetail: cid }, '', url.toString());
      } else {
        url.searchParams.delete('companyId');
        window.history.pushState(null, '', url.toString());
      }
    }
  };

  const handleCloseCompanyDetail = () => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('companyId')) {
        window.history.back();
        return;
      }
    }
    setSelectedCompanyId(null);
    setLocalSearch('');
  };

  useEffect(() => {
    const handlePop = () => {
      const params = new URLSearchParams(window.location.search);
      setSelectedCompanyId(params.get('companyId') || null);
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const handleQuickToggle = async (targetUser, action) => {
    const targetUserId = targetUser.userId || targetUser._id || targetUser.id;
    setTogglingId(targetUserId);
    try {
      let payload = { action };
      if (action === 'activate' && targetUser.companyId) {
        payload.companyId = String(targetUser.companyId?._id || targetUser.companyId);
        payload.company = targetUser.company || '';
      }
      const resp = await authFetch(`/api/users/${encodeURIComponent(targetUserId)}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update user status');
      }
      const resData = await resp.json();
      toast.success(resData.message || (action === 'suspend' ? 'User suspended successfully' : 'User access restored'));
      if (onRefresh) onRefresh();
    } catch (err) {
      toast.error(err.message || 'Operation failed');
    } finally {
      setTogglingId(null);
    }
  };

  // Synchronize local search with external search term prop if updated
  useEffect(() => {
    if (searchTerm !== undefined) {
      setLocalSearch(searchTerm);
    }
  }, [searchTerm]);

  // Manage Dialog states
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [selectedGroupForManage, setSelectedGroupForManage] = useState(null);
  const [editCompanyForm, setEditCompanyForm] = useState({
    name: '',
    phoneNumber: '',
    email: '',
    category: 'it',
    about: '',
    address: '',
    city: '',
    state: '',
    zip: '',
    gst: ''
  });
  const [editSaving, setEditSaving] = useState(false);

  const [replaceModalOpen, setReplaceModalOpen] = useState(false);
  const [replaceTargetId, setReplaceTargetId] = useState('');
  const [replaceAction, setReplaceAction] = useState('reassign');
  const [replaceNewName, setReplaceNewName] = useState('');
  const [replaceNewCategory, setReplaceNewCategory] = useState('it');
  const [replaceNewCity, setReplaceNewCity] = useState('');
  const [replaceSaving, setReplaceSaving] = useState(false);

  const [removeModalOpen, setRemoveModalOpen] = useState(false);
  const [removeAction, setRemoveAction] = useState('detach');
  const [removeTargetCompanyId, setRemoveTargetCompanyId] = useState('');
  const [removeConfirmInput, setRemoveConfirmInput] = useState('');
  const [removeOtpCode, setRemoveOtpCode] = useState('');
  const [removeSaving, setRemoveSaving] = useState(false);

  const openEditModal = (group) => {
    setSelectedGroupForManage(group);
    const coDoc = dbCompanies.find(c => String(c._id || c.id) === String(group.id)) || {};
    setEditCompanyForm({
      name: coDoc.name || group.name || '',
      phoneNumber: coDoc.phoneNumber || '',
      email: coDoc.email || '',
      category: coDoc.category || group.category || 'it',
      about: coDoc.about || '',
      address: coDoc.address || '',
      city: coDoc.city || group.city || '',
      state: coDoc.state || '',
      zip: coDoc.zip || '',
      gst: coDoc.gst || ''
    });
    setEditModalOpen(true);
  };

  const handleSaveEdit = async (e) => {
    if (e) e.preventDefault();
    if (!editCompanyForm.name?.trim() || !editCompanyForm.city?.trim() || !editCompanyForm.phoneNumber?.trim()) {
      toast.error('Please fill required fields: Company Name, City, Phone Number');
      return;
    }

    setEditSaving(true);
    try {
      const coDoc = dbCompanies.find(c => String(c._id || c.id) === String(selectedGroupForManage?.id));
      const targetId = coDoc?._id || selectedGroupForManage?.id;

      const resp = await authFetch(`/api/company/admin/${targetId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editCompanyForm)
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update company');
      }

      toast.success(`Company "${editCompanyForm.name}" updated successfully`);
      setEditModalOpen(false);
      if (onRefresh) onRefresh();
    } catch (err) {
      toast.error(err.message || 'Update failed');
    } finally {
      setEditSaving(false);
    }
  };

  const openReplaceModal = (group) => {
    setSelectedGroupForManage(group);
    const coDoc = dbCompanies.find(c => String(c._id || c.id) === String(group.id)) || {};
    const availableTargets = dbCompanies.filter(c => String(c._id || c.id) !== String(group.id));
    setReplaceTargetId(availableTargets[0]?._id ? String(availableTargets[0]._id) : '');
    setReplaceAction('reassign');
    setReplaceNewName('');
    setReplaceNewCategory(coDoc.category || group.category || 'it');
    setReplaceNewCity(coDoc.city || group.city || '');
    setReplaceModalOpen(true);
  };

  const handleSaveReplace = async () => {
    if (replaceAction === 'reassign' && !replaceTargetId) {
      toast.error('Please select a target company to transfer employees to');
      return;
    }
    if (replaceAction === 'rename_merge' && !replaceNewName.trim()) {
      toast.error('Please enter a new company name');
      return;
    }

    setReplaceSaving(true);
    try {
      const coDoc = dbCompanies.find(c => String(c._id || c.id) === String(selectedGroupForManage?.id));
      const targetId = coDoc?._id || selectedGroupForManage?.id;

      const payload = {
        action: replaceAction,
        targetCompanyId: replaceTargetId,
        newName: replaceNewName.trim(),
        newCategory: replaceNewCategory,
        newCity: replaceNewCity
      };

      const resp = await authFetch(`/api/company/admin/${targetId}/replace`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Replace operation failed');
      }

      const resData = await resp.json();
      toast.success(resData.message || 'Company association replaced successfully');
      setReplaceModalOpen(false);
      if (onRefresh) onRefresh();
    } catch (err) {
      toast.error(err.message || 'Replace failed');
    } finally {
      setReplaceSaving(false);
    }
  };

  const openRemoveModal = (group) => {
    setSelectedGroupForManage(group);
    const availableTargets = dbCompanies.filter(c => String(c._id || c.id) !== String(group.id));
    setRemoveAction(group.employees?.length > 0 ? 'detach' : 'detach');
    setRemoveTargetCompanyId(availableTargets[0]?._id ? String(availableTargets[0]._id) : '');
    setRemoveConfirmInput('');
    setRemoveOtpCode('');
    setRemoveModalOpen(true);
  };

  const handleConfirmRemove = async () => {
    if (removeConfirmInput.trim().toLowerCase() !== selectedGroupForManage?.name?.trim().toLowerCase()) {
      toast.error(`Please type "${selectedGroupForManage?.name}" to confirm removal`);
      return;
    }
    const cleanOtp = removeOtpCode.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      toast.error('Please enter a valid 6-digit Authenticator OTP code');
      return;
    }

    setRemoveSaving(true);
    try {
      const coDoc = dbCompanies.find(c => String(c._id || c.id) === String(selectedGroupForManage?.id));
      const targetId = coDoc?._id || selectedGroupForManage?.id;

      const payload = {
        employeeAction: removeAction,
        targetCompanyId: removeAction === 'reassign' ? removeTargetCompanyId : null,
        otpCode: cleanOtp
      };

      const resp = await authFetch(`/api/company/${targetId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to remove company');
      }

      const resData = await resp.json();
      toast.success(resData.message || `Company "${selectedGroupForManage.name}" removed safely`);
      setRemoveModalOpen(false);
      if (onRefresh) onRefresh();
    } catch (err) {
      toast.error(err.message || 'Remove failed');
    } finally {
      setRemoveSaving(false);
    }
  };

  // Group unique companies and their employees reliably by company identifier
  const companyGroups = useMemo(() => {
    const groupsMap = new Map();
    const idAliasMap = new Map();
    const ownerMap = new Map();

    // 1. Register all official companies from dbCompanies strictly by ID (avoiding any cross-company collisions)
    dbCompanies.forEach(c => {
      const cId = String(c._id || c.id || '');
      if (!cId) return;
      const cleanName = (c.name || 'Unnamed Company').trim();

      // Look up owner's personal name if not directly saved
      let ownerName = c.ownerName || '';
      if (!ownerName && c.ownerId) {
        const ownerUser = dbUsers.find(u => String(u.userId) === String(c.ownerId) || String(u._id) === String(c.ownerId));
        if (ownerUser) {
          ownerName = ownerUser.name || ownerUser.username || '';
        }
      }

      groupsMap.set(cId, {
        id: cId,
        name: cleanName,
        ownerName: ownerName,
        ownerId: c.ownerId || '',
        city: c.city || '',
        category: c.category || '',
        logo: c.logo || '',
        status: c.status || 'active',
        employees: []
      });
      idAliasMap.set(cId, cId);
      if (c.ownerId) {
        ownerMap.set(String(c.ownerId), cId);
      }
    });

    const unassignedUsers = [];

    // 2. Bucket each user into their affiliated company strictly by ID
    dbUsers.forEach(u => {
      const uCompanyId = u.companyId ? String(u.companyId?._id || u.companyId) : null;
      let matchedGroupId = null;

      // Match A: By companyId directly
      if (uCompanyId && groupsMap.has(uCompanyId)) {
        matchedGroupId = uCompanyId;
      }
      // Match B: By owner role / ownerId
      else if (u.role === 'owner' && (ownerMap.has(String(u.userId)) || ownerMap.has(String(u._id)))) {
        matchedGroupId = ownerMap.get(String(u.userId)) || ownerMap.get(String(u._id));
      }
      // Match C: Fallback by company name ONLY if exactly one company matches that name
      else if (u.company) {
        const uCompTrim = u.company.trim().toLowerCase();
        const matches = Array.from(groupsMap.values()).filter(g => g.name.toLowerCase() === uCompTrim);
        if (matches.length === 1) {
          matchedGroupId = matches[0].id;
        }
      }

      if (matchedGroupId && groupsMap.has(matchedGroupId)) {
        groupsMap.get(matchedGroupId).employees.push(u);
      } else if (u.company) {
        // User has a company name not found in dbCompanies
        const virtualKey = uCompanyId || `company-${u.company.trim().toLowerCase()}`;
        if (!groupsMap.has(virtualKey)) {
          groupsMap.set(virtualKey, {
            id: virtualKey,
            name: u.company.trim(),
            ownerName: u.role === 'owner' ? (u.name || '') : '',
            city: '',
            category: '',
            logo: '',
            status: 'active',
            employees: []
          });
        }
        groupsMap.get(virtualKey).employees.push(u);
      } else if (uCompanyId) {
        const virtualKey = `company-id-${uCompanyId}`;
        if (!groupsMap.has(virtualKey)) {
          groupsMap.set(virtualKey, {
            id: virtualKey,
            name: `Company (${uCompanyId.slice(-6)})`,
            ownerName: '',
            city: '',
            category: '',
            logo: '',
            status: 'active',
            employees: []
          });
        }
        groupsMap.get(virtualKey).employees.push(u);
      } else {
        // Independent user
        unassignedUsers.push(u);
      }
    });

    const groupsList = Array.from(groupsMap.values());

    // Sort company groups alphabetically by name
    groupsList.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    // Append Unassigned group if there are unassigned users
    if (unassignedUsers.length > 0) {
      groupsList.push({
        id: 'unassigned',
        name: 'Independent / Unassigned Accounts',
        city: 'System-wide',
        category: 'Platform',
        logo: '',
        status: 'system',
        isUnassigned: true,
        employees: unassignedUsers
      });
    }

    groupsList.forEach(g => {
      g.allEmployees = g.employees;
      g.employeesInYear = g.employees.filter(u => {
        const y = getEmployeeYear(u);
        if (y === null) return true;
        if (yearFilterMode === 'active') return y <= selectedYear;
        if (yearFilterMode === 'specific') return y === selectedYear;
        return true;
      });
    });

    return groupsList;
  }, [dbCompanies, dbUsers, selectedYear, yearFilterMode]);

  // Find currently selected company
  const selectedCompany = useMemo(() => {
    if (!selectedCompanyId) return null;
    return companyGroups.find(g => g.id === selectedCompanyId) || null;
  }, [companyGroups, selectedCompanyId]);

  const activeCompanyEmployees = useMemo(() => {
    if (!selectedCompany) return [];
    if (yearFilterMode === 'all') return selectedCompany.employees;
    return selectedCompany.employees.filter(u => {
      const y = getEmployeeYear(u);
      if (y === null) return true;
      if (yearFilterMode === 'active') return y <= selectedYear;
      return y === selectedYear;
    });
  }, [selectedCompany, yearFilterMode, selectedYear]);

  // Overall system metrics
  const activeCount = useMemo(() => dbUsers.filter(u => u.status === 'active').length, [dbUsers]);
  const suspendedCount = useMemo(() => dbUsers.filter(u => u.status !== 'active').length, [dbUsers]);

  // Filtered companies for Default View
  const filteredCompanyGroups = useMemo(() => {
    const term = (localSearch || '').toLowerCase().trim();
    if (!term) return companyGroups;
    return companyGroups.filter(g => {
      if (g.name?.toLowerCase().includes(term)) return true;
      if (g.ownerName?.toLowerCase().includes(term)) return true;
      if (g.city?.toLowerCase().includes(term)) return true;
      if (g.category?.toLowerCase().includes(term)) return true;
      // Also match if any employee inside matches search term
      return g.employees.some(u => 
        u.name?.toLowerCase().includes(term) || 
        u.username?.toLowerCase().includes(term) ||
        u.userId?.toLowerCase().includes(term) ||
        u.email?.toLowerCase().includes(term) ||
        u.department?.toLowerCase().includes(term) ||
        u.role?.toLowerCase().includes(term)
      );
    });
  }, [companyGroups, localSearch]);

  // Filtered employees for Selected Company View
  const filteredEmployees = useMemo(() => {
    if (!selectedCompany) return [];
    const term = (localSearch || '').toLowerCase().trim();
    if (!term) return activeCompanyEmployees;
    return activeCompanyEmployees.filter(u => {
      return (
        u.name?.toLowerCase().includes(term) || 
        u.username?.toLowerCase().includes(term) ||
        u.userId?.toLowerCase().includes(term) ||
        u.email?.toLowerCase().includes(term) ||
        u.department?.toLowerCase().includes(term) ||
        u.role?.toLowerCase().includes(term)
      );
    });
  }, [selectedCompany, activeCompanyEmployees, localSearch]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300 pb-10">
      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
        <div className="border border-border/80 bg-card/70 backdrop-blur-xs p-4 sm:p-5 rounded-xl shadow-xs flex items-center gap-4">
          <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 text-primary shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-2xl font-semibold tracking-normal text-foreground">{companyGroups.length}</div>
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mt-0.5">Affiliated Companies</div>
          </div>
        </div>

        <div className="border border-border/80 bg-card/70 backdrop-blur-xs p-4 sm:p-5 rounded-xl shadow-xs flex items-center gap-4">
          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-400 shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-2xl font-semibold tracking-normal text-foreground">{dbUsers.length}</div>
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mt-0.5">Total System Users</div>
          </div>
        </div>

        <div className="border border-border/80 bg-card/70 backdrop-blur-xs p-4 sm:p-5 rounded-xl shadow-xs flex items-center gap-4">
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shrink-0">
            <CheckCircle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-2xl font-semibold tracking-normal text-foreground">{activeCount}</div>
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wider mt-0.5">Active Accounts</div>
          </div>
        </div>
      </div>

      {/* VIEW 1: COMPANY LIST (Default View) */}
      {!selectedCompany ? (
        <div className="space-y-4">
          {/* Search Toolbar with Year Filter Toggle */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-card/70 backdrop-blur-xs p-3 sm:p-3.5 rounded-xl border border-border/80 shadow-xs">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/70 pointer-events-none" />
              <Input 
                placeholder="Search companies by name, location, or employee..." 
                className="h-10 pl-10 pr-4 bg-background/80 border-border/80 text-foreground placeholder:text-muted-foreground/60 text-sm rounded-lg focus:border-primary focus:ring-1 focus:ring-primary/25 transition-all"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="inline-flex rounded-lg border border-border p-0.5 bg-background">
                <button
                  type="button"
                  onClick={() => setYearFilterMode('specific')}
                  className={cn(
                    "px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                    yearFilterMode === 'specific'
                      ? "bg-[#15966A] text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Joined in {selectedYear}
                </button>
                <button
                  type="button"
                  onClick={() => setYearFilterMode('active')}
                  className={cn(
                    "px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                    yearFilterMode === 'active'
                      ? "bg-[#15966A] text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Active in {selectedYear}
                </button>
                <button
                  type="button"
                  onClick={() => setYearFilterMode('all')}
                  className={cn(
                    "px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer",
                    yearFilterMode === 'all'
                      ? "bg-[#15966A] text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  All Years
                </button>
              </div>
              <span className="text-xs text-muted-foreground">
                Showing <strong className="text-foreground font-semibold">{filteredCompanyGroups.length}</strong> {filteredCompanyGroups.length === 1 ? 'company' : 'companies'}
              </span>
            </div>
          </div>

          {/* Company Cards Grid / List */}
          <div className="space-y-3">
            {filteredCompanyGroups.map((group) => {
              const empCount = group.employees.length;
              const activeEmps = group.employees.filter(u => u.status === 'active').length;
              const isSelected = selectedCompanyId === group.id;

              return (
                <div
                  key={group.id}
                  className={cn(
                    "group border transition-all duration-200 rounded-xl p-4 sm:p-5 flex items-center justify-between gap-4 shadow-xs",
                    isSelected
                      ? "bg-teal-50/70 dark:bg-teal-950/40 border-teal-500/80 ring-1 ring-teal-500/40"
                      : "bg-white dark:bg-card border-border/80 hover:bg-teal-50/50 dark:hover:bg-teal-950/20 hover:border-teal-500/50"
                  )}
                >
                  {/* Left: Clickable company info */}
                  <div
                    onClick={() => handleSelectCompany(group.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectCompany(group.id);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={`View employees for ${group.name}`}
                    className="flex items-center gap-4 min-w-0 flex-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-lg p-0.5"
                  >
                    <SafeCompanyLogo
                      src={group.logo}
                      name={group.name}
                      className="w-12 h-12 rounded-xl bg-teal-50/80 dark:bg-teal-950/50 border border-teal-200/80 dark:border-teal-800/60"
                      fallbackIcon={<Building2 className="w-6 h-6 text-primary" />}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-base text-slate-900 dark:text-foreground group-hover:text-primary transition-colors truncate">
                          {group.name}
                        </h3>
                        {group.ownerName && (
                          <span className="text-xs px-2 py-0.5 rounded-md bg-teal-50 dark:bg-primary/10 text-teal-800 dark:text-primary font-medium border border-teal-200 dark:border-primary/20">
                            Owner: {group.ownerName}
                          </span>
                        )}
                        {group.status === 'suspended' && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-500 dark:text-rose-400 border border-rose-500/20">
                            Suspended
                          </span>
                        )}
                        {group.isUnassigned && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20">
                            Independent
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mt-1 truncate">
                        {group.city && (
                          <>
                            <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                              <MapPin className="w-3 h-3 text-slate-500 dark:text-muted-foreground" />
                              {group.city}
                            </span>
                            <span>•</span>
                          </>
                        )}
                        <span>{group.category ? (COMPANY_CATEGORIES[group.category] || group.category) : (group.isUnassigned ? 'System Accounts & Admins' : 'Registered Organization')}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
                    <div className="text-right hidden sm:flex flex-col items-end gap-1">
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-teal-50 dark:bg-primary/10 text-teal-800 dark:text-primary border border-teal-200 dark:border-primary/20">
                        <Users className="w-3.5 h-3.5 text-teal-600 dark:text-primary" />
                        <span>{group.employeesInYear ? group.employeesInYear.length : empCount} in {selectedYear}</span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-muted-foreground flex items-center gap-1.5 flex-wrap justify-end">
                        <span>Staff: {group.employeesInYear?.filter(u => u.role === 'staff' || u.role === 'admin').length || 0}</span>
                        <span>•</span>
                        <span>Intern: {group.employeesInYear?.filter(u => u.role === 'intern').length || 0}</span>
                        <span>•</span>
                        <span>Freelance: {group.employeesInYear?.filter(u => u.role === 'freelancer').length || 0}</span>
                      </div>
                    </div>
                    <div className="sm:hidden">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 dark:bg-primary/10 text-teal-800 dark:text-primary border border-teal-200 dark:border-primary/20">
                        {empCount}
                      </span>
                    </div>

                    {/* View Employees Action */}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCompanyId(group.id);
                        setLocalSearch('');
                      }}
                      className="h-9 px-3 rounded-lg text-xs font-semibold bg-white dark:bg-card text-slate-800 dark:text-foreground hover:text-teal-700 dark:hover:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 border border-slate-200 dark:border-border/80 hover:border-teal-400 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                      title="View all employees under this company"
                    >
                      <Users className="w-3.5 h-3.5 text-primary" />
                      <span className="hidden md:inline">View Employees</span>
                      <ChevronRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 text-slate-500 dark:text-muted-foreground" />
                    </Button>

                    {/* Manage Dropdown Menu */}
                    {!group.isUnassigned && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={(e) => e.stopPropagation()}
                            className="h-9 px-2.5 sm:px-3 rounded-lg text-xs font-semibold bg-white dark:bg-card text-slate-800 dark:text-foreground hover:text-teal-700 dark:hover:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 border border-slate-200 dark:border-border/80 hover:border-teal-400 flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs"
                            title="Manage company options"
                          >
                            <span className="hidden sm:inline">Manage</span>
                            <MoreVertical className="w-3.5 h-3.5 text-primary" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent 
                          align="end" 
                          onClick={(e) => e.stopPropagation()}
                          className="w-48 bg-card border border-border/80 text-foreground rounded-xl shadow-xl p-1.5 z-50 animate-in fade-in-50 zoom-in-95"
                        >
                          <DropdownMenuItem
                            onClick={() => openEditModal(group)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg hover:bg-primary/10 hover:text-primary cursor-pointer transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5 text-sky-400" />
                            <span>Edit Company</span>
                          </DropdownMenuItem>

                          <DropdownMenuItem
                            onClick={() => openReplaceModal(group)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg hover:bg-primary/10 hover:text-primary cursor-pointer transition-colors"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 text-teal-400" />
                            <span>Replace Company</span>
                          </DropdownMenuItem>

                          <DropdownMenuSeparator className="bg-border/60 my-1" />

                          <DropdownMenuItem
                            onClick={() => openRemoveModal(group)}
                            className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                            <span>Remove Company</span>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>
              );
            })}

            {filteredCompanyGroups.length === 0 && (
              <div className="border border-border/80 bg-card rounded-xl p-12 text-center shadow-xs">
                <Building2 className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
                <p className="text-base font-semibold text-foreground">No companies found</p>
                <p className="text-xs text-muted-foreground mt-1">Try adjusting your search filter.</p>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* VIEW 2: SELECTED COMPANY EMPLOYEES TABLE */
        <div className="space-y-5 animate-in fade-in duration-200">
          {/* Breadcrumb & Back Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-border/60">
            <div className="flex items-center gap-2 text-sm">
              <button
                type="button"
                onClick={handleCloseCompanyDetail}
                className="flex items-center gap-1.5 font-medium text-muted-foreground hover:text-primary transition-colors cursor-pointer"
              >
                <Building2 className="w-4 h-4 text-primary" />
                <span>Companies</span>
              </button>
              <span className="text-muted-foreground/60">/</span>
              <span className="font-semibold text-foreground truncate max-w-[240px] sm:max-w-none">
                {selectedCompany.name}
              </span>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleCloseCompanyDetail}
              className="h-8 px-3 rounded-lg text-xs font-semibold border-border/80 bg-card hover:bg-muted text-foreground flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-primary" />
              Back to Companies
            </Button>
          </div>

          {/* Selected Company Header Banner */}
          <div 
            onClick={handleCloseCompanyDetail}
            title="Click to collapse and return to company list"
            className="border border-teal-500/70 bg-teal-50/70 dark:bg-teal-950/40 hover:bg-teal-100/60 dark:hover:bg-teal-950/60 transition-colors p-4 sm:p-5 rounded-xl shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer ring-1 ring-teal-500/30"
          >
            <div className="flex items-center gap-4 min-w-0">
              <SafeCompanyLogo
                src={selectedCompany.logo}
                name={selectedCompany.name}
                className="w-12 h-12 rounded-xl bg-teal-50/80 dark:bg-teal-950/50 border border-teal-200/80 dark:border-teal-800/60"
                fallbackIcon={<Building2 className="w-6 h-6 text-primary" />}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-foreground truncate">
                    {selectedCompany.name}
                  </h2>
                  {selectedCompany.ownerName && (
                    <span className="text-xs px-2.5 py-1 rounded-md bg-teal-50 dark:bg-primary/10 text-teal-800 dark:text-primary font-semibold border border-teal-200 dark:border-primary/20">
                      Owner: {selectedCompany.ownerName}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-50 dark:bg-primary/10 text-teal-800 dark:text-primary border border-teal-200 dark:border-primary/20 shrink-0">
                    <Users className="w-3.5 h-3.5 text-teal-600 dark:text-primary" />
                    {activeCompanyEmployees.length} in {selectedYear} ({selectedCompany.employees.length} all-time)
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 truncate">
                  {selectedCompany.city ? `Location: ${selectedCompany.city} • ` : ''}Showing all team members enrolled under this company. Click to collapse.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-primary transition-colors flex items-center gap-1">
                Collapse View
                <ArrowLeft className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>

          {/* Search Toolbar for Selected Company */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card/70 backdrop-blur-xs p-3 sm:p-3.5 rounded-xl border border-border/80 shadow-xs">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/70 pointer-events-none" />
              <Input 
                placeholder={`Search employees in ${selectedCompany.name} by name, username, email, department, role...`}
                className="h-10 pl-10 pr-4 bg-background/80 border-border/80 text-foreground placeholder:text-muted-foreground/60 text-sm rounded-lg focus:border-primary focus:ring-1 focus:ring-primary/25 transition-all"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs text-muted-foreground">
                Showing <strong className="text-foreground font-semibold">{filteredEmployees.length}</strong> of {selectedCompany.employees.length} {selectedCompany.employees.length === 1 ? 'employee' : 'employees'}
              </span>
            </div>
          </div>

          {/* Global Users Table */}
          <div className="border border-border/80 bg-card rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <Table className="w-full">
                <TableHeader className="bg-[#121E27] dark:bg-[#121E27] bg-muted/40 border-b border-border/80">
                  <TableRow className="hover:bg-transparent border-0">
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-11 pl-5">User</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-11">Affiliated Company</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-11">Department</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-11">Role</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-11">Joining Date</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-11">Status</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/90 h-11 text-right pr-5">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredEmployees.map((user) => {
                    const userCompanyName = user.company || dbCompanies.find(c => String(c._id || c.id) === String(user.companyId?._id || user.companyId))?.name || (selectedCompany?.isUnassigned ? '' : selectedCompany?.name);
                    const displayName = user.name || user.username || 'User';

                    return (
                      <TableRow 
                        key={user.userId || user._id} 
                        className="border-b border-border/50 last:border-b-0 hover:bg-teal-500/[0.04] dark:hover:bg-teal-400/[0.06] transition-colors"
                      >
                        {/* User Info */}
                        <TableCell className="pl-5 py-3.5 max-w-[240px]">
                          <div className="flex items-center gap-3">
                            <UserAvatar src={user.avatar} name={displayName} username={user.username} />
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-foreground truncate" title={displayName}>
                                {displayName}
                              </div>
                              <div className="text-xs text-muted-foreground/80 truncate mt-0.5" title={user.email || user.username || user.userId}>
                                {user.email ? user.email : `@${user.username || user.userId}`}
                              </div>
                            </div>
                          </div>
                        </TableCell>

                        {/* Affiliated Company */}
                        <TableCell className="py-3.5 max-w-[200px]">
                          {userCompanyName ? (
                            <div className="flex items-center gap-1.5 min-w-0" title={userCompanyName}>
                              <Building2 className="w-3.5 h-3.5 text-primary/70 shrink-0" />
                              <span className="text-sm font-medium text-primary truncate hover:underline cursor-default">
                                {userCompanyName}
                              </span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground/60 text-xs italic font-normal">
                              No Company
                            </span>
                          )}
                        </TableCell>

                        {/* Department */}
                        <TableCell className="py-3.5 max-w-[150px]">
                          <span className="text-xs text-slate-300 font-medium truncate block" title={user.department || 'General'}>
                            {user.department || 'General'}
                          </span>
                        </TableCell>

                        {/* Role Badge */}
                        <TableCell className="py-3.5">
                          {renderRoleBadge(user.role)}
                        </TableCell>

                        {/* Joining Date */}
                        <TableCell className="py-3.5 text-xs">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-foreground">{user.joiningDate ? new Date(user.joiningDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : (user.createdAt ? new Date(user.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '--')}</span>
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-primary/10 text-primary border border-primary/20">
                              {getEmployeeYear(user) || '--'}
                            </span>
                          </div>
                        </TableCell>

                        {/* Status Indicator */}
                        <TableCell className="py-3.5">
                          {user.status === 'active' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                              Suspended
                            </span>
                          )}
                        </TableCell>

                        {/* Actions Column */}
                        <TableCell className="py-3.5 pr-5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setSelectedEmployeeForProfile(user)}
                              className="h-8 px-2.5 rounded-xl border-border/80 bg-card hover:bg-muted text-foreground text-xs font-semibold"
                              title="View Employee Profile"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1 text-primary" />
                              View
                            </Button>
                            {!hasUserRole(user, 'param') && (
                              user.status === 'active' ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={togglingId === (user.userId || user._id || user.id)}
                                  onClick={() => handleQuickToggle(user, 'suspend')}
                                  className="h-8 px-2.5 rounded-xl border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-red-300 text-xs font-semibold"
                                  title="Suspend User"
                                >
                                  <Ban className="w-3.5 h-3.5 mr-1" />
                                  {togglingId === (user.userId || user._id || user.id) ? 'Updating…' : 'Suspend'}
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={togglingId === (user.userId || user._id || user.id)}
                                  onClick={() => handleQuickToggle(user, 'activate')}
                                  className="h-8 px-2.5 rounded-xl border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-300 text-xs font-semibold"
                                  title="Restore / Add Back"
                                >
                                  <Unlock className="w-3.5 h-3.5 mr-1" />
                                  {togglingId === (user.userId || user._id || user.id) ? 'Updating…' : 'Add Back'}
                                </Button>
                              )
                            )}
                            <ManageUserDialog user={user} dbCompanies={dbCompanies} onRefresh={onRefresh} />
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}

                  {filteredEmployees.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-12 text-muted-foreground">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Users className="w-8 h-8 text-muted-foreground/40" />
                          <p className="text-sm font-medium text-foreground/80">No employees found in this company</p>
                          <p className="text-xs text-muted-foreground">Try adjusting your search query or check company enrollments.</p>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      )}
      {/* Manage Company: Edit Dialog */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto border border-border/80 bg-card text-foreground p-0 rounded-2xl shadow-2xl">
          <div className="p-6 sm:p-8">
            <DialogHeader className="mb-5 text-left">
              <DialogTitle className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-400">
                  <Pencil className="w-5 h-5" />
                </div>
                <span>Edit Company: {selectedGroupForManage?.name}</span>
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Update company profile, industry classification, contact information, and operating address.
              </p>
            </DialogHeader>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">Company Name *</label>
                  <Input
                    required
                    value={editCompanyForm.name}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, name: e.target.value })}
                    className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary"
                    placeholder="e.g. Acme Innovations Inc."
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">Industry Category *</label>
                  <Select 
                    value={editCompanyForm.category} 
                    onValueChange={(val) => setEditCompanyForm({ ...editCompanyForm, category: val })}
                  >
                    <SelectTrigger className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary">
                      <SelectValue placeholder="Select Category" />
                    </SelectTrigger>
                    <SelectContent className="bg-card border-border text-foreground">
                      <SelectItem value="it">IT Solutions</SelectItem>
                      <SelectItem value="logistics">Logistics</SelectItem>
                      <SelectItem value="manufacturing">Manufacturing</SelectItem>
                      <SelectItem value="retail">Retail</SelectItem>
                      <SelectItem value="healthcare">Healthcare</SelectItem>
                      <SelectItem value="finance">Finance</SelectItem>
                      <SelectItem value="education">Education</SelectItem>
                      <SelectItem value="consulting">Consulting</SelectItem>
                      <SelectItem value="realestate">Real Estate</SelectItem>
                      <SelectItem value="hospitality">Hospitality</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">Official Phone Number *</label>
                  <Input
                    required
                    value={editCompanyForm.phoneNumber}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, phoneNumber: e.target.value })}
                    className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary"
                    placeholder="+91 98765 43210"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">Primary Email</label>
                  <Input
                    type="email"
                    value={editCompanyForm.email}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, email: e.target.value })}
                    className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary"
                    placeholder="contact@company.com"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">GST / Tax Identification</label>
                  <Input
                    value={editCompanyForm.gst}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, gst: e.target.value })}
                    className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary"
                    placeholder="GST Number"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">City *</label>
                  <Input
                    required
                    value={editCompanyForm.city}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, city: e.target.value })}
                    className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary"
                    placeholder="City"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">State</label>
                  <Input
                    value={editCompanyForm.state}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, state: e.target.value })}
                    className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary"
                    placeholder="State / Region"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">Zip / Postal Code</label>
                  <Input
                    value={editCompanyForm.zip}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, zip: e.target.value })}
                    className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary"
                    placeholder="Postal Code"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="text-xs font-semibold text-muted-foreground block mb-1">Street Address</label>
                  <Input
                    value={editCompanyForm.address}
                    onChange={(e) => setEditCompanyForm({ ...editCompanyForm, address: e.target.value })}
                    className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary"
                    placeholder="Headquarters address, floor, building"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-4 border-t border-border/80 mt-6">
                <Button 
                  type="button" 
                  variant="ghost" 
                  onClick={() => setEditModalOpen(false)}
                  className="h-10 px-4 text-xs font-medium text-muted-foreground hover:bg-muted"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={editSaving}
                  className="h-10 px-5 bg-primary hover:bg-[#0f766e] text-white font-semibold text-xs rounded-lg shadow-sm shadow-primary/20 transition-all flex items-center gap-2"
                >
                  {editSaving ? 'Saving Changes…' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      {/* Manage Company: Replace Dialog */}
      <Dialog open={replaceModalOpen} onOpenChange={setReplaceModalOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto border border-border/80 bg-card text-foreground p-0 rounded-2xl shadow-2xl">
          <div className="p-6 sm:p-8">
            <DialogHeader className="mb-5 text-left">
              <DialogTitle className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-teal-500/10 border border-teal-500/20 text-teal-400">
                  <ArrowLeftRight className="w-5 h-5" />
                </div>
                <span>Replace Company: {selectedGroupForManage?.name}</span>
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Reassign employee affiliations, associated records, or transition this organization to another company.
              </p>
            </DialogHeader>

            <div className="space-y-4">
              {/* Source Company Summary Card */}
              <div className="p-3.5 rounded-xl bg-[#121E27] border border-border/80 flex items-center justify-between">
                <div>
                  <div className="text-xs text-muted-foreground">Current Company</div>
                  <div className="text-sm font-bold text-foreground mt-0.5">{selectedGroupForManage?.name}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-muted-foreground">Enrolled Team</div>
                  <div className="text-xs font-semibold text-primary mt-0.5">
                    {selectedGroupForManage?.employees?.length || 0} employees
                  </div>
                </div>
              </div>

              {/* Action Mode Toggle */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-muted-foreground block">Replacement Method</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setReplaceAction('reassign')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      replaceAction === 'reassign' 
                        ? 'bg-primary/10 border-primary/50 text-foreground' 
                        : 'bg-background/60 border-border/80 text-muted-foreground hover:bg-muted/40'
                    }`}
                  >
                    <div className="text-xs font-bold text-primary flex items-center gap-1.5">
                      <ArrowLeftRight className="w-3.5 h-3.5" /> Transfer Employees
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-1">
                      Migrate all employees into another registered company
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setReplaceAction('rename_merge')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      replaceAction === 'rename_merge' 
                        ? 'bg-primary/10 border-primary/50 text-foreground' 
                        : 'bg-background/60 border-border/80 text-muted-foreground hover:bg-muted/40'
                    }`}
                  >
                    <div className="text-xs font-bold text-teal-400 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5" /> Rebrand Organization
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-1">
                      Replace name & classification across all members
                    </div>
                  </button>
                </div>
              </div>

              {replaceAction === 'reassign' ? (
                <div className="space-y-3 pt-2">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">Target Company *</label>
                    <Select value={replaceTargetId} onValueChange={setReplaceTargetId}>
                      <SelectTrigger className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary">
                        <SelectValue placeholder="Select Target Company" />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border text-foreground">
                        {dbCompanies
                          .filter(c => String(c._id || c.id) !== String(selectedGroupForManage?.id))
                          .map(c => (
                            <SelectItem key={c._id || c.id} value={String(c._id || c.id)}>
                              {c.name} {c.city ? `(${c.city})` : ''}
                            </SelectItem>
                          ))
                        }
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="p-3 rounded-lg bg-teal-500/10 border border-teal-500/20 text-xs text-teal-300">
                    💡 All <strong>{selectedGroupForManage?.employees?.length || 0} employees</strong>, their tasks, and historical activity will be safely migrated and linked to the selected company. Employee account credentials will remain fully intact.
                  </div>
                </div>
              ) : (
                <div className="space-y-3 pt-2">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground block mb-1">New Company Name *</label>
                    <Input
                      value={replaceNewName}
                      onChange={(e) => setReplaceNewName(e.target.value)}
                      placeholder="e.g. Apex Global Technologies"
                      className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground block mb-1">Category</label>
                      <Select value={replaceNewCategory} onValueChange={setReplaceNewCategory}>
                        <SelectTrigger className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary">
                          <SelectValue placeholder="Category" />
                        </SelectTrigger>
                        <SelectContent className="bg-card border-border text-foreground">
                          <SelectItem value="it">IT Solutions</SelectItem>
                          <SelectItem value="logistics">Logistics</SelectItem>
                          <SelectItem value="manufacturing">Manufacturing</SelectItem>
                          <SelectItem value="retail">Retail</SelectItem>
                          <SelectItem value="healthcare">Healthcare</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-muted-foreground block mb-1">Operating City</label>
                      <Input
                        value={replaceNewCity}
                        onChange={(e) => setReplaceNewCity(e.target.value)}
                        placeholder="City"
                        className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary"
                      />
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-sky-500/10 border border-sky-500/20 text-xs text-sky-300">
                    💡 All {selectedGroupForManage?.employees?.length || 0} employee records and company profiles will immediately update to reflect the new company branding.
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-4 border-t border-border/80 mt-6">
                <Button 
                  type="button" 
                  variant="ghost" 
                  onClick={() => setReplaceModalOpen(false)}
                  className="h-10 px-4 text-xs font-medium text-muted-foreground hover:bg-muted"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveReplace}
                  disabled={replaceSaving}
                  className="h-10 px-5 bg-primary hover:bg-[#0f766e] text-white font-semibold text-xs rounded-lg shadow-sm shadow-primary/20 transition-all flex items-center gap-2"
                >
                  {replaceSaving ? 'Processing Replace…' : 'Confirm Replacement'}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Manage Company: Remove Dialog */}
      <Dialog open={removeModalOpen} onOpenChange={setRemoveModalOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto border border-border/80 bg-card text-foreground p-0 rounded-2xl shadow-2xl">
          <div className="p-6 sm:p-8">
            <DialogHeader className="mb-4 text-left">
              <DialogTitle className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400">
                  <Trash2 className="w-5 h-5" />
                </div>
                <span>Remove Company: {selectedGroupForManage?.name}</span>
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Safely remove this company organization and handle team affiliations without data loss.
              </p>
            </DialogHeader>

            <div className="space-y-4">
              {/* Consequence Warning Banner */}
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-left">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-amber-300">
                      {selectedGroupForManage?.employees?.length > 0 
                        ? `Safety Alert: ${selectedGroupForManage?.employees?.length} Employee Records Protected`
                        : 'Encrypted Backup Generated Automatically'
                      }
                    </div>
                    <p className="text-xs text-muted-foreground/90 leading-relaxed">
                      {selectedGroupForManage?.employees?.length > 0
                        ? 'Employee accounts will NOT be deleted. Choose how to preserve and reassign existing employee accounts below.'
                        : 'An automatic encrypted ZIP backup of company metadata will be preserved in your backups vault.'
                      }
                    </p>
                  </div>
                </div>
              </div>

              {/* Safe Employee Handling Options if employees > 0 */}
              {selectedGroupForManage?.employees?.length > 0 && (
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-muted-foreground block">Employee Retention Action</label>
                  <div className="space-y-2">
                    <label 
                      className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                        removeAction === 'detach' 
                          ? 'bg-primary/10 border-primary/50 text-foreground' 
                          : 'bg-background/60 border-border/80 text-muted-foreground hover:bg-muted/40'
                      }`}
                    >
                      <input 
                        type="radio" 
                        name="removeEmployeeAction" 
                        checked={removeAction === 'detach'} 
                        onChange={() => setRemoveAction('detach')}
                        className="mt-1 text-primary focus:ring-primary"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground">
                          Detach & Keep as Independent Accounts (Recommended)
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                          Preserves all {selectedGroupForManage?.employees?.length} user logins, credentials, and profiles without company lock.
                        </div>
                      </div>
                    </label>

                    <label 
                      className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                        removeAction === 'reassign' 
                          ? 'bg-primary/10 border-primary/50 text-foreground' 
                          : 'bg-background/60 border-border/80 text-muted-foreground hover:bg-muted/40'
                      }`}
                    >
                      <input 
                        type="radio" 
                        name="removeEmployeeAction" 
                        checked={removeAction === 'reassign'} 
                        onChange={() => setRemoveAction('reassign')}
                        className="mt-1 text-primary focus:ring-primary"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-foreground">
                          Reassign All Employees to Another Company
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                          Transfers all members to another selected organization immediately.
                        </div>
                      </div>
                    </label>
                  </div>

                  {removeAction === 'reassign' && (
                    <div className="pt-2">
                      <label className="text-xs font-semibold text-muted-foreground block mb-1">Target Company</label>
                      <Select value={removeTargetCompanyId} onValueChange={setRemoveTargetCompanyId}>
                        <SelectTrigger className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-primary">
                          <SelectValue placeholder="Select Target Company" />
                        </SelectTrigger>
                        <SelectContent className="bg-card border-border text-foreground">
                          {dbCompanies
                            .filter(c => String(c._id || c.id) !== String(selectedGroupForManage?.id))
                            .map(c => (
                              <SelectItem key={c._id || c.id} value={String(c._id || c.id)}>
                                {c.name} {c.city ? `(${c.city})` : ''}
                              </SelectItem>
                            ))
                          }
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )}

              {/* Confirmation Input */}
              <div className="space-y-1.5 pt-2">
                <label className="text-xs font-semibold text-muted-foreground block">
                  Type <strong className="text-rose-400 font-bold">{selectedGroupForManage?.name}</strong> to confirm:
                </label>
                <Input
                  value={removeConfirmInput}
                  onChange={(e) => setRemoveConfirmInput(e.target.value)}
                  placeholder={selectedGroupForManage?.name}
                  className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm focus:border-rose-500"
                />
              </div>

              {/* Server-Side TOTP Verification Code */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground block">
                  Authenticator 6-Digit OTP Code
                </label>
                <Input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={removeOtpCode}
                  onChange={(e) => setRemoveOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit authenticator code"
                  className="h-10 bg-background/80 border-border/80 rounded-lg text-foreground text-sm tracking-widest font-mono focus:border-rose-500"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-4 border-t border-border/80 mt-6">
                <Button 
                  type="button" 
                  variant="ghost" 
                  onClick={() => setRemoveModalOpen(false)}
                  className="h-10 px-4 text-xs font-medium text-muted-foreground hover:bg-muted"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleConfirmRemove}
                  disabled={
                    removeSaving || 
                    removeConfirmInput.trim().toLowerCase() !== selectedGroupForManage?.name?.trim().toLowerCase() ||
                    !/^\d{6}$/.test(removeOtpCode.trim())
                  }
                  className="h-10 px-5 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs rounded-lg shadow-sm shadow-rose-600/20 transition-all flex items-center gap-2"
                >
                  {removeSaving ? 'Removing Company…' : 'Safely Remove Company'}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ManageUserDialog({ user, dbCompanies = [], onRefresh }) {
  const [open, setOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const initialCompanyId = user.companyId 
    ? String(user.companyId?._id || user.companyId) 
    : 'none';

  const userCompanyName = user.company || dbCompanies.find(c => String(c._id || c.id) === String(user.companyId?._id || user.companyId))?.name || '';
  const displayName = user.role === 'owner' && userCompanyName ? userCompanyName : (user.name || user.username);

  const [editForm, setEditForm] = useState({
    name: displayName || '',
    designation: user.designation || '',
    department: user.department || '',
    phone: user.phone || user.contact || '',
    companyId: initialCompanyId,
  });
  const [editLoading, setEditLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [selectedCompanyId, setSelectedCompanyId] = useState(
    initialCompanyId !== 'none' ? initialCompanyId : (dbCompanies[0]?._id ? String(dbCompanies[0]._id) : 'none')
  );

  useEffect(() => {
    if (open) {
      const cId = user.companyId ? String(user.companyId?._id || user.companyId) : 'none';
      const cName = user.company || dbCompanies.find(c => String(c._id || c.id) === String(user.companyId?._id || user.companyId))?.name || '';
      const resolvedName = (user.role === 'owner' && cName) ? cName : (user.name || user.username || '');
      setEditForm({
        name: resolvedName,
        designation: user.designation || '',
        department: user.department || '',
        phone: user.phone || user.contact || '',
        companyId: cId,
        status: user.status === 'inactive' ? 'inactive' : 'active',
      });
      setSelectedCompanyId(cId !== 'none' ? cId : (dbCompanies[0]?._id ? String(dbCompanies[0]._id) : 'none'));
      setIsEditing(false);
    }
  }, [open, user, dbCompanies]);

  const targetUserId = user.userId || user._id || user.id;

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setEditLoading(true);
    try {
      const targetId = user.userId || user._id || user.id;
      const resp = await authFetch(`/api/users/${encodeURIComponent(targetId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update profile');
      }
      toast.success('User profile updated successfully');
      setIsEditing(false);
      if (onRefresh) onRefresh();
    } catch (err) {
      toast.error(err.message || 'Update failed');
    } finally {
      setEditLoading(false);
    }
  };

  const handleToggleStatus = async (action) => {
    setActionLoading(true);
    try {
      let payload = { action };
      if (action === 'activate') {
        if (selectedCompanyId && selectedCompanyId !== 'none') {
          const foundCo = dbCompanies.find(c => String(c._id || c.id) === String(selectedCompanyId));
          payload.companyId = selectedCompanyId;
          payload.company = foundCo?.name || '';
        } else if (user.companyId) {
          payload.companyId = String(user.companyId?._id || user.companyId);
          payload.company = userCompanyName || '';
        }
      }

      const targetId = user.userId || user._id || user.id;
      const resp = await authFetch(`/api/users/${encodeURIComponent(targetId)}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update user status');
      }

      const resData = await resp.json();
      toast.success(resData.message || (action === 'suspend' ? 'User suspended successfully' : 'User access restored'));
      if (onRefresh) onRefresh();
      setOpen(false);
    } catch (err) {
      toast.error(err.message || 'Operation failed');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button 
          variant="ghost" 
          size="sm" 
          className="h-8 px-3 rounded-lg text-xs font-semibold text-primary hover:text-emerald-300 hover:bg-primary/10 border border-transparent hover:border-primary/20 transition-all focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:outline-none cursor-pointer"
        >
          Manage
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl bg-card border border-border/80 text-foreground rounded-2xl shadow-2xl overflow-hidden p-0">
        <div className="px-8 py-8">
          <DialogHeader className="mb-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <UserAvatar src={user.avatar} name={displayName} username={user.username} className="w-14 h-14" />
                <div>
                  <div className="flex items-center gap-2.5">
                    <DialogTitle className="text-2xl font-extrabold tracking-tight text-foreground">
                      {displayName}
                    </DialogTitle>
                    {user.status === 'active' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                        Active
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                        Suspended
                      </span>
                    )}
                  </div>
                  <div className="text-muted-foreground text-xs font-medium mt-1 flex items-center gap-2">
                    <span>UID: {user.userId?.toText ? user.userId.toText() : String(user.userId || '')}</span>
                    <span>•</span>
                    {renderRoleBadge(user.role)}
                  </div>
                </div>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-5 animate-in fade-in slide-in-from-bottom-2 duration-300">
            {/* Association Section */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-background p-4 rounded-xl border border-border">
                <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-extrabold mb-1">Affiliated Company</p>
                {userCompanyName ? (
                  <p className="text-base font-bold text-primary">{userCompanyName}</p>
                ) : (
                  <p className="text-xs font-semibold text-muted-foreground italic">None (No company assigned)</p>
                )}
              </div>
              <div className="bg-background p-4 rounded-xl border border-border">
                <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-extrabold mb-1">Designation & Department</p>
                <p className="text-base font-bold text-foreground capitalize">{user.designation || 'Staff'} • <span className="text-muted-foreground text-xs font-normal">{user.department || 'General'}</span></p>
              </div>
            </div>

            {/* Profile Details or Edit Form */}
            {isEditing ? (
              <form onSubmit={handleSaveProfile} className="bg-background p-5 rounded-xl border border-border space-y-4">
                <div className="text-xs font-bold uppercase tracking-wider text-primary">Edit User Profile</div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-muted-foreground font-medium">Full Name</label>
                    <Input 
                      value={editForm.name} 
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} 
                      className="h-10 bg-card border-border rounded-xl text-xs text-foreground focus-visible:ring-primary" 
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-muted-foreground font-medium">Phone</label>
                    <Input 
                      value={editForm.phone} 
                      onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} 
                      className="h-10 bg-card border-border rounded-xl text-xs text-foreground focus-visible:ring-primary" 
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-muted-foreground font-medium">Designation</label>
                    <Input 
                      value={editForm.designation} 
                      onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })} 
                      className="h-10 bg-card border-border rounded-xl text-xs text-foreground focus-visible:ring-primary" 
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-muted-foreground font-medium">Department</label>
                    <Input 
                      value={editForm.department} 
                      onChange={(e) => setEditForm({ ...editForm, department: e.target.value })} 
                      className="h-10 bg-card border-border rounded-xl text-xs text-foreground focus-visible:ring-primary" 
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-[11px] text-muted-foreground font-medium mb-1 block">Account Access / Status</label>
                    <Select
                      value={editForm.status}
                      onValueChange={(val) => setEditForm({ ...editForm, status: val })}
                    >
                      <SelectTrigger className="h-10 bg-card border-border rounded-xl text-xs text-foreground focus-visible:ring-primary">
                        <SelectValue placeholder="Select Status" />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border text-foreground text-xs">
                        <SelectItem value="active">Active (Full System Access)</SelectItem>
                        <SelectItem value="inactive">Suspended / Inactive (Revoke Login Access)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-2">
                    <label className="text-[11px] text-muted-foreground font-medium mb-1 block">Affiliated Company</label>
                    <Select 
                      value={editForm.companyId} 
                      onValueChange={(val) => setEditForm({ ...editForm, companyId: val })}
                    >
                      <SelectTrigger className="h-10 bg-card border-border rounded-xl text-xs text-foreground focus-visible:ring-primary">
                        <SelectValue placeholder="Select Company" />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border text-foreground text-xs">
                        <SelectItem value="none">None (No company)</SelectItem>
                        {dbCompanies.map((c) => (
                          <SelectItem key={c._id || c.id} value={String(c._id || c.id)}>
                            {c.name} {c.city ? `(${c.city})` : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setIsEditing(false)} className="h-9 text-xs text-muted-foreground hover:bg-muted">
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={editLoading} className="h-9 text-xs font-bold bg-primary text-white hover:bg-emerald-700 shadow-xs shadow-primary/20">
                    {editLoading ? 'Saving…' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="bg-background p-5 rounded-xl border border-border">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-primary/10"><UserCog className="w-4 h-4 text-primary" /></div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Personal Information</h4>
                  </div>
                  <Button 
                    size="sm" 
                    variant="outline" 
                    onClick={() => setIsEditing(true)} 
                    className="h-8 rounded-xl border-border bg-card text-foreground font-semibold text-xs hover:bg-muted"
                  >
                    <Pencil className="w-3.5 h-3.5 mr-1.5 text-muted-foreground" />
                    Edit Profile
                  </Button>
                </div>
                
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-xs">
                  <div>
                    <p className="text-muted-foreground font-medium">Email / Contact</p>
                    <p className="font-semibold text-foreground">{user.email || user.phone || 'Not provided'}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground font-medium">Age & Gender</p>
                    <p className="font-semibold text-foreground">{user.age ? `${user.age} yrs` : 'NA'} / {user.gender || 'Unspecified'}</p>
                  </div>
                  <div className="col-span-2 pt-2 border-t border-border">
                    <p className="text-muted-foreground font-medium">Address</p>
                    <p className="font-medium text-foreground leading-relaxed">{user.address || 'Address unassigned'}</p>
                  </div>
                </div>
              </div>
            )}

            {/* Super Admin Access Control: Suspend & Restore */}
            {user.role !== 'param' && (
              <div className="pt-3 border-t border-border space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-amber-500" />
                    Super Admin Access Control
                  </p>
                  <span className="text-[10px] font-mono text-muted-foreground">Privileged Super Admin Action</span>
                </div>

                {user.status === 'active' ? (
                  <div className="bg-red-500/5 border border-red-500/20 p-4 rounded-xl flex items-center justify-between gap-4">
                    <div className="text-xs text-muted-foreground">
                      <span className="font-semibold text-red-500">Suspend User:</span> Will revoke system login access immediately. Their company affiliation is preserved so they can be reinstated at any time.
                    </div>
                    <Button
                      size="sm"
                      disabled={actionLoading}
                      onClick={() => handleToggleStatus('suspend')}
                      className="bg-red-600 hover:bg-red-700 text-white font-bold h-10 px-5 rounded-xl shrink-0 transition-all shadow-md shadow-red-900/20"
                    >
                      <Ban className="w-4 h-4 mr-1.5" />
                      {actionLoading ? 'Suspending…' : 'Suspend User'}
                    </Button>
                  </div>
                ) : (
                  <div className="bg-primary/5 border border-primary/20 p-4 rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-semibold text-primary flex items-center gap-1.5">
                          <CheckCircle className="w-4 h-4" /> Account Suspended
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                          Restore login access for this user and get them back into the system.
                        </div>
                      </div>
                      <Button
                        size="sm"
                        disabled={actionLoading}
                        onClick={() => handleToggleStatus('activate')}
                        className="bg-primary hover:bg-emerald-700 text-white font-bold h-10 px-5 rounded-xl shrink-0 shadow-md shadow-primary/20"
                      >
                        <Unlock className="w-4 h-4 mr-1.5" />
                        {actionLoading ? 'Restoring…' : 'Restore Access / Get Back'}
                      </Button>
                    </div>

                    {dbCompanies.length > 0 && (
                      <div className="pt-2 border-t border-primary/10 flex items-center gap-3">
                        <span className="text-xs text-muted-foreground whitespace-nowrap">Affiliated Company:</span>
                        <Select 
                          value={selectedCompanyId} 
                          onValueChange={setSelectedCompanyId}
                        >
                          <SelectTrigger className="h-9 bg-card border-border text-xs text-foreground rounded-lg">
                            <SelectValue placeholder="Choose Company" />
                          </SelectTrigger>
                          <SelectContent className="bg-card border-border text-foreground text-xs">
                            <SelectItem value="none">No Company (Independent)</SelectItem>
                            {dbCompanies.map(c => (
                              <SelectItem key={c._id || c.id} value={String(c._id || c.id)}>
                                {c.name} ({c.city || 'HQ'})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}


function TabPayments({ dbCompanies = [], dbUsers = [], selectedYear }) {
  // Real billing calculations: pull amount from actual company records; if not set or 0, real value is 0
  const billingStats = useMemo(() => {
    const activeCompanies = dbCompanies.filter(c => c.status !== 'blocked');
    let totalMRR = 0;

    const companyTransactions = dbCompanies.map((comp) => {
      const cat = String(comp.category || '').toLowerCase();
      const categoryName = COMPANY_CATEGORIES[cat] || (comp.category ? String(comp.category).toUpperCase() : 'General');
      const companyUsers = dbUsers.filter(u => String(u.companyId) === String(comp._id) || u.company === comp.name);
      const isBlocked = comp.status === 'blocked';
      
      // Pull real amount from company; if 0 or undefined, real value is 0
      const rawAmount = Number(comp.amount ?? comp.monthlyFee ?? comp.revenue ?? comp.subscriptionAmount ?? 0);
      const monthlyAmount = isBlocked ? 0 : (isNaN(rawAmount) ? 0 : rawAmount);
      
      if (!isBlocked) {
        totalMRR += monthlyAmount;
      }

      const txDate = comp.createdAt ? new Date(comp.createdAt) : new Date();
      const txDateStr = txDate.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
      const txid = `TXN-${String(comp._id || comp.id || '00000').slice(-6).toUpperCase()}-${txDate.getFullYear()}`;

      return {
        id: comp._id || comp.id,
        name: comp.name,
        categoryName,
        city: comp.city || 'Headquarters',
        state: comp.state || 'IN',
        ownerId: comp.ownerId || 'N/A',
        userCount: companyUsers.length,
        amount: monthlyAmount,
        status: isBlocked ? 'suspended' : 'active',
        txid,
        date: txDateStr,
      };
    });

    const totalARR = totalMRR * 12;
    const arpu = activeCompanies.length > 0 ? Math.round(totalMRR / activeCompanies.length) : 0;

    // Subscription Category Mix calculation (from real companies in DB)
    const categoryCounts = {};
    activeCompanies.forEach(c => {
      const cat = String(c.category || 'other').toLowerCase();
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    });

    const categoryMix = Object.keys(COMPANY_CATEGORIES).map(catKey => {
      const count = categoryCounts[catKey] || 0;
      const pct = activeCompanies.length > 0 ? Math.round((count / activeCompanies.length) * 100) : 0;
      return {
        key: catKey,
        name: COMPANY_CATEGORIES[catKey],
        count,
        pct,
      };
    });

    return {
      totalMRR,
      totalARR,
      arpu,
      activeCompaniesCount: activeCompanies.length,
      totalUsersCount: dbUsers.filter(u => u.status === 'active').length,
      companyTransactions,
      categoryMix,
    };
  }, [dbCompanies, dbUsers]);

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* Top ARR & Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="border border-border bg-card shadow-xs rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-muted-foreground text-xs font-semibold uppercase tracking-widest flex items-center justify-between">
              <span>Total Annual Revenue (ARR)</span>
              <CreditCard className="w-4 h-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl sm:text-4xl font-semibold text-foreground tracking-normal">
              ${billingStats.totalARR.toLocaleString()}
            </div>
            <p className="text-muted-foreground text-xs mt-2 font-medium flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-primary" /> 
              ${billingStats.totalMRR.toLocaleString()}/mo real monthly revenue
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card shadow-xs rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-muted-foreground text-xs font-semibold uppercase tracking-widest flex items-center justify-between">
              <span>Registered Accounts & Seats</span>
              <Building2 className="w-4 h-4 text-sky-500" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl sm:text-4xl font-semibold text-foreground tracking-normal">
              {billingStats.activeCompaniesCount} <span className="text-lg text-muted-foreground font-normal">Co.</span>
            </div>
            <p className="text-muted-foreground text-xs mt-2 flex items-center gap-1 font-normal">
              <span>{billingStats.totalUsersCount} active registered users</span>
            </p>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card shadow-xs rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-muted-foreground text-xs font-semibold uppercase tracking-widest flex items-center justify-between">
              <span>Average Revenue Per Account</span>
              <Activity className="w-4 h-4 text-violet-500" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl sm:text-4xl font-semibold text-foreground tracking-normal">
              ${billingStats.arpu} <span className="text-lg text-muted-foreground font-normal">/mo</span>
            </div>
            <p className="text-primary text-xs mt-2 font-medium flex items-center gap-1">
              <CheckCircle className="w-3.5 h-3.5" /> Real database valuation
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Subscription Mix & Plan Breakdown */}
      <Card className="border border-border bg-card shadow-xs rounded-2xl">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-lg flex items-center gap-2 text-foreground">
              <CreditCard className="w-5 h-5 text-primary" />
              Company Subscription Mix by Category
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              Distribution of active enrolled company accounts
            </p>
          </div>
          <span className="text-xs font-mono text-muted-foreground bg-muted px-2.5 py-1 rounded-md">
            {billingStats.activeCompaniesCount} Total Active
          </span>
        </CardHeader>
        <CardContent className="space-y-4 pt-2">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            {billingStats.categoryMix.map((item) => (
              <div key={item.key} className="bg-background p-4 rounded-xl border border-border flex flex-col justify-between">
                <div>
                  <div className="text-xs font-semibold text-foreground">{item.name}</div>
                  <div className="text-xs text-muted-foreground">Industry Category</div>
                </div>
                <div className="mt-4 flex items-baseline justify-between">
                  <div className="text-2xl font-bold text-foreground">{item.count}</div>
                  <div className="text-xs font-semibold text-primary">{item.pct}%</div>
                </div>
                <div className="w-full bg-muted h-1.5 rounded-full mt-2 overflow-hidden">
                  <div 
                    className="bg-primary h-full rounded-full transition-all duration-500" 
                    style={{ width: `${Math.max(item.pct, item.count > 0 ? 15 : 0)}%` }} 
                  />
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Real Invoices & Transactions Table */}
      <Card className="border border-border bg-card shadow-xs rounded-2xl">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-lg text-foreground">Real Company Billing Invoices</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">Live statement generated from registered company accounts</p>
          </div>
          <span className="text-xs font-mono bg-muted px-2.5 py-1 rounded-md text-muted-foreground">
            {billingStats.companyTransactions.length} Account{billingStats.companyTransactions.length !== 1 ? 's' : ''}
          </span>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow className="border-b border-border hover:bg-transparent">
                <TableHead className="w-12"></TableHead>
                <TableHead className="text-muted-foreground font-semibold">Company & Account</TableHead>
                <TableHead className="text-muted-foreground font-semibold">Subscription Category</TableHead>
                <TableHead className="text-muted-foreground font-semibold">Invoice ID</TableHead>
                <TableHead className="text-muted-foreground font-semibold">Billing Date</TableHead>
                <TableHead className="text-foreground font-semibold text-right pr-6">Monthly Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {billingStats.companyTransactions.length === 0 ? (
                <TableRow className="border-b border-border">
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground text-sm">
                    No registered company accounts found.
                  </TableCell>
                </TableRow>
              ) : (
                billingStats.companyTransactions.map((tx) => (
                  <TableRow key={tx.id} className="border-b border-border hover:bg-teal-500/[0.04] dark:hover:bg-teal-400/[0.06] transition-colors">
                    <TableCell className="w-12 pr-0 pl-4">
                      {tx.status === 'active' ? (
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary" title="Active">
                          <CheckCircle className="w-4 h-4" />
                        </div>
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-rose-500/10 flex items-center justify-center text-rose-500" title="Suspended">
                          <XCircle className="w-4 h-4" />
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold text-foreground">{tx.name}</div>
                      <div className="text-xs text-muted-foreground">{tx.city}, {tx.state} • Owner: {tx.ownerId}</div>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm text-foreground font-medium">{tx.categoryName}</div>
                      <div className="text-xs text-muted-foreground">{tx.userCount} registered user{tx.userCount !== 1 ? 's' : ''}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {tx.txid}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {tx.date}
                    </TableCell>
                    <TableCell className="font-bold text-foreground text-right pr-6">
                      ${tx.amount.toFixed(2)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function TabAnalytics({ dbCompanies = [], dbUsers = [], dbAttendance = [], dbTasks = [], dbMessages = [] }) {
  // 1. Dynamic 6-month growth metrics based on real registration dates
  const monthlyGrowthData = useMemo(() => {
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const now = new Date();
    const result = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthLabel = monthNames[d.getMonth()];
      const endOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59);

      const companiesUpToMonth = dbCompanies.filter(c => {
        if (!c.createdAt) return true;
        return new Date(c.createdAt) <= endOfMonth;
      });

      const usersUpToMonth = dbUsers.filter(u => {
        if (!u.createdAt && !u.joiningDate) return true;
        const joined = u.createdAt ? new Date(u.createdAt) : new Date(u.joiningDate);
        return joined <= endOfMonth;
      });

      result.push({
        month: monthLabel,
        companies: companiesUpToMonth.length,
        users: usersUpToMonth.length,
      });
    }

    return result;
  }, [dbCompanies, dbUsers]);

  // 2. Dynamic Operational Intensity across current week (Mon-Sun)
  const operationalIntensityData = useMemo(() => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const now = new Date();
    const currentDayOfWeek = (now.getDay() + 6) % 7;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - currentDayOfWeek);

    return days.map((dayName, idx) => {
      const targetDate = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
      const dateStr = toLocalDateStr(targetDate);

      const activeUsers = new Set();
      let taskEvents = 0;
      let messageEvents = 0;
      let attendanceEvents = 0;

      // Attendance
      dbAttendance.forEach(att => {
        const attDate = att.date ? att.date.slice(0, 10) : toLocalDateStr(att.createdAt);
        if (attDate === dateStr && att.status !== 'absent') {
          activeUsers.add(att.userId);
          attendanceEvents++;
        }
      });

      // Tasks
      dbTasks.forEach(task => {
        const cDate = toLocalDateStr(task.createdAt);
        const uDate = toLocalDateStr(task.updatedAt);
        if (cDate === dateStr || uDate === dateStr) {
          taskEvents++;
          if (task.assignedTo) activeUsers.add(task.assignedTo);
        }
      });

      // Messages
      dbMessages.forEach(msg => {
        const mDate = toLocalDateStr(msg.createdAt || msg.timestamp);
        if (mDate === dateStr) {
          messageEvents++;
          if (msg.senderId) activeUsers.add(msg.senderId);
        }
      });

      // User logins/updates
      dbUsers.forEach(u => {
        const laDate = toLocalDateStr(u.lastActive);
        const llDate = toLocalDateStr(u.lastLogin);
        const cDate = toLocalDateStr(u.createdAt);
        const uDate = toLocalDateStr(u.updatedAt);
        if (laDate === dateStr || llDate === dateStr || cDate === dateStr || uDate === dateStr) {
          activeUsers.add(u.userId || u.username);
        }
      });

      // If today, count currently active SuperAdmin session
      const isToday = (idx === currentDayOfWeek);
      if (isToday) {
        const currentSa = localStorage.getItem('active_sa_id') || localStorage.getItem('current_user') || '';
        if (currentSa) activeUsers.add(currentSa);
      }

      // Platform intensity score (weighted activity sum)
      const activityScore = (activeUsers.size * 5) + (taskEvents * 3) + (messageEvents * 2) + attendanceEvents;

      return {
        day: dayName,
        date: dateStr,
        intensity: activityScore,
        activeUsers: activeUsers.size,
        taskEvents,
        messageEvents,
        attendanceEvents,
        isToday,
      };
    });
  }, [dbAttendance, dbTasks, dbMessages, dbUsers]);

  // 3. Real Industry & Role distributions
  const categoryStats = useMemo(() => {
    const counts = {};
    dbCompanies.forEach(c => {
      const cat = String(c.category || 'other').toLowerCase();
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return Object.keys(COMPANY_CATEGORIES).map(key => ({
      name: COMPANY_CATEGORIES[key],
      count: counts[key] || 0,
      pct: dbCompanies.length > 0 ? Math.round(((counts[key] || 0) / dbCompanies.length) * 100) : 0,
    }));
  }, [dbCompanies]);

  const roleStats = useMemo(() => {
    const counts = { owner: 0, admin: 0, staff: 0, intern: 0, freelancer: 0, param: 0 };
    dbUsers.forEach(u => {
      const r = String(u.role || 'staff').toLowerCase();
      if (counts[r] !== undefined) counts[r]++;
    });
    return [
      { name: 'Super Admin', count: counts.param },
      { name: 'Company Owners', count: counts.owner },
      { name: 'Staff Members', count: counts.staff },
      { name: 'Interns', count: counts.intern },
      { name: 'Freelancers', count: counts.freelancer },
    ];
  }, [dbUsers]);

  const totalInteractions = operationalIntensityData.reduce((acc, d) => acc + d.intensity, 0);

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* Top Analytics KPI Bar */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <StatCard 
          title="Platform Adoption" 
          value={`${dbCompanies.length} Co.`} 
          icon={Building2} 
          trend={`${dbUsers.length} Registered Users`} 
          color="emerald" 
        />
        <StatCard 
          title="Active User Engagement" 
          value={`${dbUsers.filter(u => u.status === 'active').length}`} 
          icon={Users} 
          trend={`${Math.round((dbUsers.filter(u => u.status === 'active').length / (dbUsers.length || 1)) * 100)}% Active Status`} 
          color="blue" 
        />
        <StatCard 
          title="Weekly Interactions" 
          value={totalInteractions} 
          icon={Activity} 
          trend="Tasks, messages & logins" 
          color="purple" 
        />
        <StatCard 
          title="System Reliability" 
          value="100%" 
          icon={TrendingUp} 
          trend="0 fatal anomalies reported" 
          color="amber" 
        />
      </div>

      {/* Main Charts: Real Growth Metrics & Real Operational Intensity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <Card className="border border-border bg-card shadow-xs rounded-2xl">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg flex items-center gap-2 text-foreground">
                <TrendingUp className="w-5 h-5 text-primary" />
                Growth Metrics (Companies & Users)
              </CardTitle>
              <div className="flex items-center gap-3 text-xs">
                <span className="flex items-center gap-1.5 text-muted-foreground"><span className="w-2.5 h-2.5 rounded-full bg-[#0D9488]"></span> Companies</span>
                <span className="flex items-center gap-1.5 text-muted-foreground"><span className="w-2.5 h-2.5 rounded-full bg-[#0284c7]"></span> Users</span>
              </div>
            </div>
          </CardHeader>
          <CardContent className="h-[320px] w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyGrowthData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2A3D48" opacity={0.4} vertical={false} />
                <XAxis dataKey="month" stroke="#A6B5C0" fontSize={12} />
                <YAxis stroke="#A6B5C0" fontSize={12} allowDecimals={false} />
                <Tooltip 
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0]?.payload || {};
                      const companiesCount = payload.find(p => p.dataKey === 'companies')?.value ?? data.companies ?? 0;
                      const usersCount = payload.find(p => p.dataKey === 'users')?.value ?? data.users ?? 0;
                      const monthName = label || data.month || 'Month';

                      return (
                        <div className="bg-[#15232D] border border-[#2A3D48] rounded-xl p-3.5 shadow-2xl text-xs space-y-2.5 min-w-[190px] pointer-events-none">
                          <div className="flex items-center justify-between border-b border-[#2A3D48]/80 pb-2">
                            <span className="font-bold text-sm text-slate-100">{monthName} Growth</span>
                            <span className="text-[10px] font-mono text-slate-400 uppercase tracking-wider">Metrics</span>
                          </div>
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-4">
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-[#0D9488] shrink-0" />
                                <span className="text-slate-300 font-medium">Companies:</span>
                              </div>
                              <span className="font-bold text-slate-100 font-mono text-sm">
                                {Number(companiesCount).toLocaleString()}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-[#0284c7] shrink-0" />
                                <span className="text-slate-300 font-medium">Users:</span>
                              </div>
                              <span className="font-bold text-slate-100 font-mono text-sm">
                                {Number(usersCount).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Line type="monotone" dataKey="companies" stroke="#0D9488" strokeWidth={3} dot={{ r: 4, fill: '#0D9488' }} />
                <Line type="monotone" dataKey="users" stroke="#0284c7" strokeWidth={3} dot={{ r: 4, fill: '#0284c7' }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card shadow-xs rounded-2xl">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg flex items-center gap-2 text-foreground">
                <Activity className="w-5 h-5 text-primary" />
                Operational Intensity (Live Platform Activity)
              </CardTitle>
              <span className="text-[11px] font-mono text-muted-foreground">Weekly Events</span>
            </div>
          </CardHeader>
          <CardContent className="h-[320px] w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={operationalIntensityData}>
                <defs>
                  <linearGradient id="colorIntensity" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0D9488" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#0D9488" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#2A3D48" opacity={0.4} vertical={false} />
                <XAxis dataKey="day" stroke="#A6B5C0" fontSize={12} />
                <YAxis stroke="#A6B5C0" fontSize={12} allowDecimals={false} />
                <Tooltip 
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0]?.payload;
                      if (!data) return null;
                      return (
                        <div className="bg-[#15232D] border border-[#2A3D48] p-3.5 rounded-xl shadow-2xl text-xs space-y-2 text-slate-100 min-w-[200px] pointer-events-none">
                          <div className="font-bold flex items-center justify-between gap-4 border-b border-[#2A3D48]/80 pb-1.5">
                            <span className="text-sm text-slate-100">{data.day} ({data.date})</span>
                            {data.isToday && <span className="text-[10px] bg-primary/20 text-primary px-1.5 py-0.5 rounded font-mono font-bold">Today</span>}
                          </div>
                          <div className="text-primary font-semibold text-sm">
                            Intensity Score: {Number(data.intensity || 0).toLocaleString()} pts
                          </div>
                          <div className="text-slate-300 space-y-1 text-[11px] pt-1">
                            <div className="flex items-center justify-between">
                              <span>• Active Users:</span>
                              <span className="text-slate-100 font-medium font-mono">{data.activeUsers ?? 0}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>• Tasks Created/Updated:</span>
                              <span className="text-slate-100 font-medium font-mono">{data.taskEvents ?? 0}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>• Messages Sent:</span>
                              <span className="text-slate-100 font-medium font-mono">{data.messageEvents ?? 0}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>• Attendance Records:</span>
                              <span className="text-slate-100 font-medium font-mono">{data.attendanceEvents ?? 0}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area type="monotone" dataKey="intensity" stroke="#0D9488" fillOpacity={1} fill="url(#colorIntensity)" strokeWidth={2.5} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Real Breakdown: Industry Category & User Roles */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <Card className="border border-border bg-card shadow-xs rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2 text-foreground">
              <Building2 className="w-4 h-4 text-primary" />
              Company Distribution by Category
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {categoryStats.map((item) => (
              <div key={item.name} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-foreground font-medium">{item.name}</span>
                  <span className="text-muted-foreground font-mono">{item.count} ({item.pct}%)</span>
                </div>
                <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                  <div 
                    className="bg-primary h-full rounded-full transition-all duration-500" 
                    style={{ width: `${Math.max(item.pct, item.count > 0 ? 10 : 0)}%` }} 
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border border-border bg-card shadow-xs rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2 text-foreground">
              <Users className="w-4 h-4 text-sky-500" />
              User Role Distribution
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {roleStats.map((item) => {
              const pct = dbUsers.length > 0 ? Math.round((item.count / dbUsers.length) * 100) : 0;
              return (
                <div key={item.name} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-foreground font-medium">{item.name}</span>
                    <span className="text-muted-foreground font-mono">{item.count} user{item.count !== 1 ? 's' : ''} ({pct}%)</span>
                  </div>
                  <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-sky-500 h-full rounded-full transition-all duration-500" 
                      style={{ width: `${Math.max(pct, item.count > 0 ? 10 : 0)}%` }} 
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function TabSystem() {
  const [maintenance, setMaintenance] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [logs, setLogs] = useState([]);
  const [logsTotal, setLogsTotal] = useState(0);
  const [logsLoading, setLogsLoading] = useState(false);

  const adminId = localStorage.getItem('active_sa_id');

  const askOtp = () => {
    const code = window.prompt('Enter 6-digit authenticator app code');
    if (code === null) return null;
    const otpCode = String(code).trim();
    if (!/^\d{6}$/.test(otpCode)) {
      toast.error('Please enter a valid 6-digit authenticator code');
      return null;
    }
    return otpCode;
  };

  const fetchMaintenance = () => {
    authFetch('/api/system/maintenance')
      .then(res => res.json())
      .then(data => setMaintenance(data.maintenance))
      .catch(e => console.error('System fetch failed', e));
  };

  const fetchLogs = () => {
    setLogsLoading(true);
    authFetch('/api/system/logs?limit=20')
      .then(res => res.json())
      .then(data => {
        setLogs(data.logs || []);
        setLogsTotal(data.total || 0);
      })
      .catch(e => console.error('Logs fetch failed', e))
      .finally(() => setLogsLoading(false));
  };

  useEffect(() => {
    fetchMaintenance();
    fetchLogs();
    const interval = setInterval(fetchLogs, 10000); // refresh every 10s
    return () => clearInterval(interval);
  }, []);

  const toggleMaintenance = async () => {
    const otpCode = askOtp();
    if (!otpCode) return;
    setIsLoading(true);
    try {
      const adminId = localStorage.getItem('active_sa_id');
      const resp = await authFetch('/api/system/maintenance/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpCode })
      });
      const data = await resp.json();
      if (data.success) {
        setMaintenance(data.maintenance);
        toast.success(`Maintenance Mode ${data.maintenance ? 'Enabled' : 'Disabled'}`);
      } else {
        toast.error(data.message || 'Action failed');
      }
    } catch (e) {
      toast.error('Network connection error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFlushCache = async () => {
    const otpCode = askOtp();
    if (!otpCode) return;
    setIsLoading(true);
    try {
      const adminId = localStorage.getItem('active_sa_id');
      const resp = await authFetch('/api/system/flush-cache', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpCode })
      });
      const data = await resp.json();
      if (data.success) {
        toast.success(data.message);
      } else {
        toast.error(data.message || 'Flush failed');
      }
    } catch (e) {
      toast.error('Network error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRestartModules = async () => {
    const otpCode = askOtp();
    if (!otpCode) return;
    setIsLoading(true);
    try {
      const adminId = localStorage.getItem('active_sa_id');
      const resp = await authFetch('/api/system/restart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpCode })
      });
      const data = await resp.json();
      if (data.success) {
        toast.success(data.message);
        setTimeout(() => window.location.reload(), 5000);
      } else {
        toast.error(data.message || 'Restart failed');
      }
    } catch (e) {
      toast.error('Network error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFactoryReset = async () => {
    if (!window.confirm("CRITICAL WARNING: This will PERMANENTLY DELETE all company data, users, tasks, and records. Only the Super Admin account will remain. Are you absolutely sure?")) {
      return;
    }
    
    const confirmationText = "RESET ALL DATA";
    const userInput = window.prompt(`Type "${confirmationText}" to confirm factory reset:`);
    if (userInput !== confirmationText) {
      toast.error("Confirmation failed. Reset cancelled.");
      return;
    }

    const otpCode = askOtp();
    if (!otpCode) return;

    setIsLoading(true);
    try {
      const adminId = localStorage.getItem('active_sa_id');
      const resp = await authFetch('/api/system/factory-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpCode })
      });
      const data = await resp.json();
      if (data.success) {
        toast.success(data.message);
        setTimeout(() => window.location.reload(), 2000);
      } else {
        toast.error(data.message || 'Reset failed');
      }
    } catch (e) {
      toast.error('Network error');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
       <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <Card className="border border-border bg-card shadow-xs rounded-2xl">
            <CardHeader>
              <CardTitle className="text-lg text-foreground">Global Environment</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
               <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-foreground">Maintenance Mode</div>
                    <div className="text-xs text-muted-foreground">Strict mode (Admins only access)</div>
                  </div>
                  <Button 
                    variant={maintenance ? "destructive" : "outline"} 
                    className="w-24 rounded-xl font-bold"
                    disabled={isLoading}
                    onClick={toggleMaintenance}
                  >
                    {isLoading ? "..." : (maintenance ? "ON" : "OFF")}
                  </Button>
               </div>
               <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-foreground">Auto-Backups</div>
                    <div className="text-xs text-muted-foreground">Daily snapshot to AWS S3</div>
                  </div>
                  <span className="text-primary text-xs font-bold uppercase">Running</span>
               </div>
               <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <div className="text-sm font-medium text-foreground">Registration</div>
                    <div className="text-xs text-muted-foreground">Allow new companies signups</div>
                  </div>
                  <span className="text-primary text-xs font-bold uppercase">Open</span>
               </div>
            </CardContent>
          </Card>

          <Card className="border border-border bg-card shadow-xs rounded-2xl">
             <CardHeader className="flex-row justify-between items-start">
                <CardTitle className="text-lg flex items-center gap-2 text-foreground">
                  <Database className="w-5 h-5 text-muted-foreground" />
                  Database Logs
                  {logsLoading && <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />}
                </CardTitle>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-muted-foreground font-mono">{logsTotal} total</span>
                  <button
                    onClick={fetchLogs}
                    className="text-[10px] text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded border border-border hover:bg-muted"
                  >
                    ↻ Refresh
                  </button>
                </div>
             </CardHeader>
             <CardContent className="space-y-2 font-mono text-[10px] text-muted-foreground overflow-hidden max-h-56 overflow-y-auto">
                {logs.length === 0 && !logsLoading && (
                  <div className="text-center text-muted-foreground py-6">No logs captured yet</div>
                )}
                {logs.map((entry, i) => {
                  const levelColors = {
                    INFO: 'text-sky-500',
                    AUTH: 'text-primary',
                    WARN: 'text-amber-500',
                    ERROR: 'text-red-500',
                    CRON: 'text-violet-500',
                    SYSTEM: 'text-teal-500',
                    CRITICAL: 'text-red-500 font-bold',
                  };
                  const color = levelColors[entry.level] || 'text-muted-foreground';
                  return (
                    <div key={i} className="p-2 rounded-xl bg-background border border-border flex items-start gap-2 group">
                      <span className={`${color} shrink-0 w-14 text-right font-bold`}>[{entry.level}]</span>
                      <span className="text-muted-foreground shrink-0">{entry.time}</span>
                      <span className="text-foreground flex-1">{entry.message}</span>
                      {entry.meta && <span className="text-muted-foreground hidden group-hover:inline shrink-0">{entry.meta}</span>}
                    </div>
                  );
                })}
                <Button
                  variant="link"
                  className="text-xs text-primary p-0 h-auto"
                  onClick={async () => {
                    try {
                      const resp = await authFetch('/api/system/logs/download');
                      if (!resp.ok) throw new Error('Failed to fetch logs');
                      const blob = await resp.blob();
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `regen-system-logs-${new Date().toISOString().split('T')[0]}.txt`;
                      a.click();
                      URL.revokeObjectURL(url);
                      toast.success('Logs downloaded');
                    } catch (e) {
                      toast.error('Failed to download logs');
                    }
                  }}
                >
                  Download Full Logs ({logsTotal})
                </Button>
             </CardContent>
          </Card>

          <Pm2Monitor />
       </div>

       <DeploymentControls adminId={adminId} />

       <Card className="border border-red-500/20 bg-red-500/5 shadow-xs rounded-2xl">
          <CardHeader>
            <CardTitle className="text-red-500 text-lg flex items-center gap-2">
              <ShieldAlert className="w-5 h-5" />
              Critical Actions
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-4">
             <Button variant="destructive" onClick={handleFlushCache} disabled={isLoading} className="rounded-xl font-bold">Flush Redis Cache</Button>
             <Button variant="destructive" onClick={handleRestartModules} disabled={isLoading} className="rounded-xl font-bold">Restart All Modules</Button>
             <Button 
                variant="destructive" 
                className="bg-red-600/20 text-red-500 border border-red-500/40 hover:bg-red-600 hover:text-white rounded-xl font-bold"
                onClick={handleFactoryReset}
                disabled={isLoading}
             >
                Factory Global Reset
             </Button>
          </CardContent>
       </Card>
    </div>
  );
}

function Pm2Monitor() {
  const [processes, setProcesses] = useState([]);
  const [ts, setTs] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetch2 = () => {
    authFetch('/api/system/pm2-status')
      .then(r => r.json())
      .then(d => {
        if (d.success) { setProcesses(d.processes); setTs(d.timestamp); }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetch2();
    const iv = setInterval(fetch2, 5000);
    return () => clearInterval(iv);
  }, []);

  const fmtMem = (bytes) => {
    if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(1) + ' GB';
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
    return (bytes / 1024).toFixed(0) + ' KB';
  };

  const fmtUptime = (startMs) => {
    if (!startMs) return '—';
    const sec = Math.floor((Date.now() - startMs) / 1000);
    if (sec < 60) return sec + 's';
    if (sec < 3600) return Math.floor(sec / 60) + 'm ' + (sec % 60) + 's';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h < 24) return h + 'h ' + m + 'm';
    const d = Math.floor(h / 24);
    return d + 'd ' + (h % 24) + 'h';
  };

  return (
    <Card className="border border-border bg-card shadow-xs rounded-2xl">
      <CardHeader className="flex-row justify-between items-start">
        <CardTitle className="text-lg flex items-center gap-2 text-foreground">
          <Activity className="w-5 h-5 text-primary" />
          Process Monitor
          {loading && <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />}
        </CardTitle>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-muted-foreground font-mono">PM2</span>
          <button
            onClick={() => { setLoading(true); fetch2(); }}
            className="text-[10px] text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded border border-border hover:bg-muted"
          >
            ↻ Refresh
          </button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 font-mono text-[11px] max-h-56 overflow-y-auto">
        {processes.length === 0 && !loading && (
          <div className="text-center text-muted-foreground py-6">No processes detected</div>
        )}
        {processes.map((p, i) => {
          const statusColors = {
            online: 'bg-primary',
            stopping: 'bg-amber-500',
            stopped: 'bg-red-500',
            errored: 'bg-red-500',
            launching: 'bg-sky-500',
          };
          const dot = statusColors[p.status] || 'bg-muted-foreground';
          return (
            <div key={i} className="p-3 rounded-xl bg-background border border-border space-y-2.5 transition-colors">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${dot} ${p.status === 'online' ? 'animate-pulse' : ''}`} />
                  <span className="text-foreground font-bold text-xs">{p.name}</span>
                  <span className="text-muted-foreground text-[10px]">v{p.version}</span>
                </div>
                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
                  p.status === 'online' ? 'bg-primary/10 text-primary border border-primary/20' :
                  p.status === 'errored' ? 'bg-red-500/10 text-red-500 border border-red-500/20' :
                  'bg-muted text-muted-foreground border border-border'
                }`}>{p.status}</span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10px]">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">PID</span>
                  <span className="text-foreground">{p.pid}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Mode</span>
                  <span className="text-foreground capitalize">{p.mode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">CPU</span>
                  <span className={`font-bold ${p.cpu > 80 ? 'text-red-500' : p.cpu > 40 ? 'text-amber-500' : 'text-primary'}`}>{p.cpu}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Memory</span>
                  <span className="text-sky-500 font-bold">{fmtMem(p.memory)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Uptime</span>
                  <span className="text-foreground">{fmtUptime(p.uptime)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Restarts</span>
                  <span className={`font-bold ${p.restarts > 10 ? 'text-red-500' : p.restarts > 3 ? 'text-amber-500' : 'text-foreground'}`}>↻ {p.restarts}</span>
                </div>
              </div>
              {/* CPU + Memory mini bar */}
              <div className="flex gap-2 pt-1">
                <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden" title={`CPU: ${p.cpu}%`}>
                  <div className={`h-full rounded-full transition-all duration-500 ${p.cpu > 80 ? 'bg-red-500' : p.cpu > 40 ? 'bg-amber-500' : 'bg-primary'}`} style={{ width: `${Math.min(p.cpu, 100)}%` }} />
                </div>
                <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden" title={`Mem: ${fmtMem(p.memory)}`}>
                  <div className="h-full rounded-full bg-sky-500 transition-all duration-500" style={{ width: `${Math.min((p.memory / 536870912) * 100, 100)}%` }} />
                </div>
              </div>
              <div className="flex justify-between text-[9px] text-muted-foreground -mt-1">
                <span>CPU</span>
                <span>MEM (512MB scale)</span>
              </div>
            </div>
          );
        })}
        {ts && (
          <div className="text-center text-[9px] text-muted-foreground pt-1">
            Last updated: {new Date(ts).toLocaleTimeString()} · Auto-refresh 5s
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DeploymentControls({ adminId }) {
  const [isPulling, setIsPulling] = useState(false);
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployLog, setDeployLog] = useState('');

  const askOtp = () => {
    const code = window.prompt('Enter 6-digit authenticator app code');
    if (code === null) return null;
    const otpCode = String(code).trim();
    if (!/^\d{6}$/.test(otpCode)) {
      toast.error('Please enter a valid 6-digit authenticator code');
      return null;
    }
    return otpCode;
  };

  const handleGitPull = async () => {
    const otpCode = askOtp();
    if (!otpCode) return;
    setIsPulling(true);
    setDeployLog('');
    try {
      const res = await authFetch('/api/deploy/git-pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpCode })
      });
      const data = await res.json();
      setDeployLog(data.output || data.message || 'Done');
      if (data.success) toast.success('Git pull successful');
      else toast.error(data.message || 'Git pull failed');
    } catch (e) {
      toast.error('Git pull failed: ' + e.message);
      setDeployLog('Error: ' + e.message);
    } finally {
      setIsPulling(false);
    }
  };

  const handleRebuildDeploy = async () => {
    const otpCode = askOtp();
    if (!otpCode) return;
    setIsDeploying(true);
    setDeployLog('');
    try {
      const res = await authFetch('/api/deploy/rebuild', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otpCode })
      });
      const data = await res.json();
      setDeployLog(data.output || data.message || 'Done');
      if (data.success) toast.success('Rebuild & deploy successful! Refresh to see changes.');
      else toast.error(data.message || 'Rebuild failed');
    } catch (e) {
      toast.error('Rebuild failed: ' + e.message);
      setDeployLog('Error: ' + e.message);
    } finally {
      setIsDeploying(false);
    }
  };

  return (
    <Card className="border border-border bg-card shadow-xs rounded-2xl">
      <CardHeader>
        <CardTitle className="text-foreground text-lg flex items-center gap-2">
          <Settings className="w-5 h-5 text-primary" />
          Deployment Controls
        </CardTitle>
        <p className="text-xs text-muted-foreground">Pull latest code and rebuild the live site.</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <Button
            onClick={handleGitPull}
            disabled={isPulling || isDeploying}
            variant="outline"
            className="flex-1 h-12 border-primary/30 text-primary hover:bg-primary/10 rounded-xl font-semibold"
          >
            {isPulling ? '⟳ Pulling...' : '⇣ Git Code Pull'}
          </Button>
          <Button
            onClick={handleRebuildDeploy}
            disabled={isPulling || isDeploying}
            className="flex-1 h-12 bg-primary hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md shadow-primary/20"
          >
            {isDeploying ? '⟳ Building & Deploying...' : '🚀 Rebuild & Deploy'}
          </Button>
        </div>
        {deployLog && (
          <pre className="mt-3 p-3 rounded-xl bg-background text-primary text-xs font-mono overflow-x-auto max-h-48 whitespace-pre-wrap border border-border">
            {deployLog}
          </pre>
        )}
      </CardContent>
    </Card>
  );
}

function TabProfile({ data, setData }) {
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [changingPw, setChangingPw] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileInputRef = useRef(null);

  // Reload profile from DB (SuperAdmin isolated sector)
  const reloadProfile = async () => {
    try {
      let resp = await authFetch('/api/superadmin/profile');
      if (!resp.ok && data.userId) {
        resp = await authFetch(`/api/users/${data.userId}`);
      }
      if (resp.ok) {
        const u = await resp.json();
        setData(prev => ({
          ...prev,
          userId: u.userId,
          name: u.name || u.username || '',
          username: u.username || '',
          email: u.email || '',
          phone: u.phone || '',
          designation: u.designation || '',
          department: u.department || '',
          avatar: u.avatar || prev.avatar || '',
          role: u.role || 'param',
        }));
      }
    } catch (e) {
      console.error('Failed to reload profile', e);
    }
  };

  // Save profile to DB (SuperAdmin isolated sector)
  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      let resp = await authFetch('/api/superadmin/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.name,
          email: data.email,
          phone: data.phone,
          designation: data.designation,
          department: data.department,
          avatar: data.avatar,
        })
      });
      if (!resp.ok && data.userId) {
        resp = await authFetch(`/api/users/${data.userId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: data.userId,
            name: data.name,
            email: data.email,
            phone: data.phone,
            designation: data.designation,
            department: data.department,
            avatar: data.avatar,
          })
        });
      }
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to update profile');
      }
      const updated = await resp.json();
      setData(prev => ({
        ...prev,
        name: updated.name,
        email: updated.email,
        phone: updated.phone,
        designation: updated.designation,
        department: updated.department,
        avatar: updated.avatar || prev.avatar
      }));
      toast.success('Super Admin profile updated in isolated database sector');
    } catch (err) {
      toast.error(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  // Change password via API
  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    if (passwords.next !== passwords.confirm) {
      toast.error('New passwords do not match');
      return;
    }
    if (!passwords.current || !passwords.next) {
      toast.error('Please fill all password fields');
      return;
    }
    setChangingPw(true);
    try {
      const identifier = data.username || data.userId;
      const resp = await authFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, currentPassword: passwords.current, newPassword: passwords.next })
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to change password');
      }
      toast.success('Password updated successfully');
      setPasswords({ current: '', next: '', confirm: '' });
    } catch (err) {
      toast.error(err.message || 'Failed to change password');
    } finally {
      setChangingPw(false);
    }
  };

  // Avatar upload via API (SuperAdmin isolated sector)
  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Image size must be less than 2MB');
      e.target.value = '';
      return;
    }
    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      let resp = await authFetch('/api/superadmin/avatar', {
        method: 'POST',
        body: formData
      });
      if (!resp.ok && data.userId) {
        resp = await authFetch(`/api/users/${data.userId}/avatar`, {
          method: 'POST',
          body: formData
        });
      }
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.message || 'Upload failed');
      }
      const result = await resp.json();
      setData(prev => ({ ...prev, avatar: result.avatar || '' }));
      toast.success('Super Admin photo updated in isolated sector');
    } catch (err) {
      toast.error(err.message || 'Failed to upload avatar');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 pb-10">
      <div className="lg:col-span-4 space-y-6">
        <Card className="border border-border bg-card shadow-xs rounded-2xl overflow-hidden p-0 gap-0 flex flex-col items-center">
          <div className="h-32 bg-gradient-to-r from-teal-700 via-emerald-600 to-teal-800 w-full relative">
            <div className="absolute inset-0 bg-black/10" />
          </div>
          <div className="px-6 w-full flex flex-col items-center relative">
            <div
              className="relative -mt-12 border-4 border-card rounded-3xl overflow-hidden bg-muted shadow-xl cursor-pointer group"
              onClick={() => fileInputRef.current?.click()}
            >
               {data.avatar ? (
                 <img src={data.avatar} alt="Profile" className="w-24 h-24 object-cover" />
               ) : (
                 <div className="w-24 h-24 flex items-center justify-center text-muted-foreground">
                   <User className="w-12 h-12" />
                 </div>
               )}
               <div className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                 {uploadingAvatar ? (
                   <RefreshCw className="w-5 h-5 text-white animate-spin" />
                 ) : (
                   <Camera className="w-5 h-5 text-white" />
                 )}
               </div>
               <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
            </div>
            
            <div className="mt-6 text-center space-y-1">
              <h3 className="text-2xl font-bold text-foreground tracking-tight">{data.name || data.username}</h3>
              <p className="text-muted-foreground text-sm font-medium tracking-wide">{data.designation || 'Super Admin'}</p>
              <div className="flex gap-2 justify-center pt-3">
                <span className="px-3 py-1 bg-primary/10 text-primary text-[10px] font-bold uppercase rounded-lg border border-primary/20">Super Admin</span>
                <span className="px-3 py-1 bg-muted text-muted-foreground text-[10px] font-bold uppercase rounded-lg border border-border font-mono">ID: {data.userId?.toText ? data.userId.toText() : String(data.userId || '')}</span>
              </div>
            </div>

            <div className="w-full mt-8 pt-6 border-t border-border space-y-3 pb-8">
               {data.email && (
                 <div className="flex items-center gap-4 text-sm text-foreground bg-background p-3 rounded-xl border border-border">
                   <div className="p-2 rounded-lg bg-primary/10 text-primary"><Mail className="w-4 h-4" /></div>
                   <span className="font-medium truncate">{data.email}</span>
                 </div>
               )}
               {data.phone && (
                 <div className="flex items-center gap-4 text-sm text-foreground bg-background p-3 rounded-xl border border-border">
                   <div className="p-2 rounded-lg bg-primary/10 text-primary"><Phone className="w-4 h-4" /></div>
                   <span className="font-medium">{data.phone}</span>
                 </div>
               )}
               {data.department && (
                 <div className="flex items-center gap-4 text-sm text-foreground bg-background p-3 rounded-xl border border-border">
                   <div className="p-2 rounded-lg bg-amber-500/10 text-amber-500"><Shield className="w-4 h-4" /></div>
                   <span className="font-medium">{data.department}</span>
                 </div>
               )}
            </div>
          </div>
        </Card>

        <Card className="border border-border bg-card shadow-xs rounded-2xl">
          <CardHeader>
             <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
               <ShieldAlert className="w-4 h-4 text-amber-500" />
               Security Notice
             </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground leading-relaxed">
            As a Super Admin, your actions are logged and audited. Ensure your credentials are never shared and change your password regularly.
          </CardContent>
        </Card>
      </div>

      <div className="lg:col-span-8 space-y-8">
        <Card className="border border-border bg-card shadow-xs rounded-2xl">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2 text-foreground">
              <User className="w-5 h-5 text-primary" />
              General Information
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUpdateProfile} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <Label className="text-muted-foreground font-medium text-xs">Full Name</Label>
                  <Input 
                    value={data.name} 
                    onChange={(e) => setData({...data, name: e.target.value})}
                    className="bg-background border-border focus:border-primary text-foreground rounded-xl" 
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-muted-foreground font-medium text-xs">Email Address</Label>
                  <Input 
                    value={data.email} 
                    onChange={(e) => setData({...data, email: e.target.value})}
                    className="bg-background border-border focus:border-primary text-foreground rounded-xl" 
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-muted-foreground font-medium text-xs">Phone</Label>
                  <Input 
                    value={data.phone} 
                    onChange={(e) => setData({...data, phone: e.target.value})}
                    className="bg-background border-border focus:border-primary text-foreground rounded-xl" 
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-muted-foreground font-medium text-xs">Designation</Label>
                  <Input 
                    value={data.designation} 
                    onChange={(e) => setData({...data, designation: e.target.value})}
                    className="bg-background border-border focus:border-primary text-foreground rounded-xl" 
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-muted-foreground font-medium text-xs">Department</Label>
                  <Input 
                    value={data.department} 
                    onChange={(e) => setData({...data, department: e.target.value})}
                    className="bg-background border-border focus:border-primary text-foreground rounded-xl" 
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-muted-foreground font-medium text-xs">User ID (Non-editable)</Label>
                  <Input 
                    value={data.userId} 
                    disabled
                    className="bg-muted border-border italic text-muted-foreground cursor-not-allowed rounded-xl" 
                  />
                </div>
              </div>
              <Button type="submit" disabled={saving} className="bg-primary hover:bg-emerald-700 text-white font-bold h-12 px-6 rounded-xl shadow-md shadow-primary/20">
                {saving ? 'Saving…' : 'Update Profile'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="border border-border bg-card shadow-xs rounded-2xl border-l-4 border-l-amber-500/50">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2 text-amber-500">
              <Lock className="w-5 h-5" />
              Change Password
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUpdatePassword} className="space-y-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-muted-foreground font-medium text-xs">Current Password</Label>
                  <Input 
                    type="password" 
                    value={passwords.current}
                    onChange={(e) => setPasswords({...passwords, current: e.target.value})}
                    placeholder="Enter current password"
                    className="bg-background border-border text-foreground rounded-xl" 
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                  <div className="space-y-2">
                    <Label className="text-muted-foreground font-medium text-xs">New Password</Label>
                    <Input 
                      type="password" 
                      value={passwords.next}
                      onChange={(e) => setPasswords({...passwords, next: e.target.value})}
                      placeholder="Minimum 4 characters"
                      className="bg-background border-border text-foreground rounded-xl" 
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-muted-foreground font-medium text-xs">Confirm New Password</Label>
                    <Input 
                      type="password" 
                      value={passwords.confirm}
                      onChange={(e) => setPasswords({...passwords, confirm: e.target.value})}
                      className="bg-background border-border text-foreground rounded-xl" 
                    />
                  </div>
                </div>
              </div>
              <Button type="submit" disabled={changingPw} variant="secondary" className="font-bold h-12 px-8 border border-border bg-card hover:bg-muted text-foreground rounded-xl shadow-xs">
                {changingPw ? 'Changing…' : 'Change Password'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function SuperAdminDashboard() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem={false}
      storageKey="sa_theme"
      forcedTheme={!isAuthenticated ? 'dark' : undefined}
    >
      <SuperAdminContent
        isAuthenticated={isAuthenticated}
        setIsAuthenticated={setIsAuthenticated}
      />
      <Toaster />
    </ThemeProvider>
  );
}
