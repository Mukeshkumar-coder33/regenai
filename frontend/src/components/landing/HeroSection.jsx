import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Clock,
  CheckSquare,
  CalendarDays,
  MessageSquare,
  MapPin,
  Building2,
  UserCheck,
  Sparkles,
  PhoneCall,
  FileSpreadsheet,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

const COMPANY_NODES = [
  {
    id: 'workforce',
    icon: Users,
    label: 'Workforce & IDs',
    detail: 'Auto-generated Employee IDs, roles, departments & company policies.',
    pos: 'top-[3%] left-1/2 -translate-x-1/2',
  },
  {
    id: 'attendance',
    icon: MapPin,
    label: 'GPS Attendance',
    detail: 'Office geofencing, shift rules, break logs & late-arrival detection.',
    pos: 'top-[22%] right-[1%] sm:right-[3%]',
  },
  {
    id: 'tasks',
    icon: CheckSquare,
    label: 'Projects & Tasks',
    detail: 'Assign project deliverables, track deadlines & monitor completion.',
    pos: 'bottom-[22%] right-[1%] sm:right-[3%]',
  },
  {
    id: 'reports',
    icon: FileSpreadsheet,
    label: 'Payroll & Reports',
    detail: 'Attendance summaries, payroll breakdowns & one-click Excel exports.',
    pos: 'bottom-[3%] left-1/2 -translate-x-1/2',
  },
  {
    id: 'messenger',
    icon: MessageSquare,
    label: 'Team Messenger',
    detail: 'Real-time 1-to-1 chats, team channels, voice notes & media sharing.',
    pos: 'bottom-[22%] left-[1%] sm:left-[3%]',
  },
  {
    id: 'calls',
    icon: PhoneCall,
    label: 'Voice & Video Calls',
    detail: 'Integrated 1-to-1 and group calling across web and mobile.',
    pos: 'top-[22%] left-[1%] sm:left-[3%]',
  },
];

const EMPLOYEE_NODES = [
  {
    id: 'checkin',
    icon: MapPin,
    label: 'Clock In / Out',
    detail: 'One-tap location-verified shift attendance and break tracking.',
    pos: 'top-[3%] left-1/2 -translate-x-1/2',
  },
  {
    id: 'calendar',
    icon: CalendarDays,
    label: 'Smart Calendar',
    detail: 'View working days, weekly offs, holidays & approved leave dates.',
    pos: 'top-[22%] right-[1%] sm:right-[3%]',
  },
  {
    id: 'mytasks',
    icon: CheckSquare,
    label: 'My Tasks',
    detail: 'Track assigned tasks, update progress & meet team deadlines.',
    pos: 'bottom-[22%] right-[1%] sm:right-[3%]',
  },
  {
    id: 'leaves',
    icon: Clock,
    label: 'Leave Requests',
    detail: 'Submit leave applications and track approval status in real time.',
    pos: 'bottom-[3%] left-1/2 -translate-x-1/2',
  },
  {
    id: 'chat',
    icon: MessageSquare,
    label: 'Team Chat',
    detail: 'Message teammates, share documents & send voice notes instantly.',
    pos: 'bottom-[22%] left-[1%] sm:left-[3%]',
  },
  {
    id: 'huddle',
    icon: PhoneCall,
    label: 'HD Calls',
    detail: 'Join voice and video calls directly from web or mobile app.',
    pos: 'top-[22%] left-[1%] sm:left-[3%]',
  },
];

export default function HeroSection({ onNavigateToLogin }) {
  const [previewRole, setPreviewRole] = useState('company');
  const [selectedNodeId, setSelectedNodeId] = useState(null);

  const nodes = previewRole === 'company' ? COMPANY_NODES : EMPLOYEE_NODES;
  const activeNode = nodes.find((n) => n.id === selectedNodeId) || nodes[0];

  const scrollToFeatures = () => {
    const el = document.getElementById('features');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section
      id="home"
      className="relative overflow-hidden bg-white dark:bg-[#0F1F29] border-b border-[#E5EFE7] dark:border-[#1E3542] py-8 sm:py-12 lg:py-10 xl:py-16 2xl:py-20 lg:min-h-[calc(100vh-4rem)] flex items-center scroll-mt-16 transition-colors duration-200"
    >
      {/* Subtle Architectural Dot Grid + Emerald Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.35] dark:opacity-[0.15]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(16, 185, 129, 0.25) 1px, transparent 0)',
          backgroundSize: '28px 28px',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-0 h-[520px] w-[520px] rounded-full bg-[#15966A]/15 dark:bg-[#10B981]/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 -left-24 h-[360px] w-[360px] rounded-full bg-[#0D9488]/10 blur-3xl"
      />

      <div className="relative w-full px-4 sm:px-6 lg:px-10 xl:px-14 2xl:px-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 xl:gap-14 2xl:gap-16 items-center">
          {/* Left: Headline, Copy & CTAs */}
          <div className="lg:col-span-5 space-y-7 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#CBE0CF] dark:border-[#243B47] bg-white/95 dark:bg-[#11222C] px-4 py-2 text-xs sm:text-[13px] font-semibold text-[#087A57] dark:text-[#34D399] shadow-xs">
              <Sparkles className="w-4 h-4" />
              <span>ReGen Workforce &amp; Office Management Platform</span>
            </div>

            <h1 className="text-[clamp(2.2rem,3.8vw,3.95rem)] font-extrabold tracking-tight text-[#183B2B] dark:text-[#F8FAFC] leading-[1.1]">
              Everything Your Workplace Needs.{' '}
              <span className="bg-gradient-to-r from-[#087A57] to-[#0D9488] dark:from-[#34D399] dark:to-[#2DD4BF] bg-clip-text text-transparent">
                All in One Platform.
              </span>
            </h1>

            <p className="mx-auto lg:mx-0 max-w-2xl text-[clamp(1.05rem,1.2vw,1.22rem)] text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
              Manage your workforce, streamline daily operations, track attendance,
              collaborate with your team, and grow your business with ReGen &ndash; your
              complete workforce and office management solution.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-4 pt-1">
              <Button
                type="button"
                onClick={onNavigateToLogin}
                className="h-14 px-8 py-3.5 rounded-xl bg-gradient-to-r from-[#087A57] to-[#0D9488] hover:from-[#066346] hover:to-[#0F766E] dark:from-[#10B981] dark:to-[#14B8A6] dark:hover:from-[#059669] dark:hover:to-[#0D9488] text-white dark:text-[#041F17] text-base font-bold shadow-lg shadow-[#087A57]/25 dark:shadow-[#10B981]/20 transition-all hover:-translate-y-0.5 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={scrollToFeatures}
                className="h-14 px-8 py-3.5 rounded-xl border-[#C6DEC9] dark:border-[#2B4350] bg-white/95 dark:bg-[#11222C] hover:bg-[#E8F1E8] dark:hover:bg-[#18303E] text-[#183B2B] dark:text-[#F8FAFC] text-base font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Explore Features</span>
                <ChevronDown className="w-4 h-4 text-[#087A57] dark:text-[#34D399]" />
              </Button>
            </div>

            {/* Subtle Capability Pills */}
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-2.5 pt-2 text-xs sm:text-[13px] font-medium text-[#526B5E] dark:text-[#94A3B8]">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                Company &amp; Employee Portals
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                Web, Android &amp; iOS
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                Real-Time Messenger &amp; Calls
              </span>
            </div>
          </div>

          {/* Right: Box-Free Connected ReGen Ecosystem Orbit */}
          <div className="lg:col-span-7 flex flex-col items-center">
            {/* Top Portal Switcher Pill */}
            <div className="inline-flex rounded-full border border-[#CBE0CF] dark:border-[#243B47] bg-white/95 dark:bg-[#11222C] p-1 shadow-sm mb-6">
              <button
                type="button"
                onClick={() => {
                  setPreviewRole('company');
                  setSelectedNodeId(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  previewRole === 'company'
                    ? 'bg-[#087A57] dark:bg-[#10B981] text-white dark:text-[#041F17] shadow-xs'
                    : 'text-[#526B5E] dark:text-[#CBD5E1] hover:text-[#183B2B] dark:hover:text-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Company Ecosystem</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewRole('employee');
                  setSelectedNodeId(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  previewRole === 'employee'
                    ? 'bg-[#087A57] dark:bg-[#10B981] text-white dark:text-[#041F17] shadow-xs'
                    : 'text-[#526B5E] dark:text-[#CBD5E1] hover:text-[#183B2B] dark:hover:text-white'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Employee Ecosystem</span>
              </button>
            </div>

            {/* Orbital Diagram Stage */}
            <div className="relative w-full max-w-[540px] lg:max-w-[560px] xl:max-w-[660px] 2xl:max-w-[740px] h-[360px] sm:h-[430px] lg:h-[420px] xl:h-[480px] 2xl:h-[540px] flex items-center justify-center">
              {/* Outer & Inner SVG Orbit Rings + Radial Connector Spokes */}
              <svg
                viewBox="0 0 600 480"
                className="pointer-events-none absolute inset-0 w-full h-full"
                aria-hidden="true"
              >
                <defs>
                  <radialGradient id="orbitCenterAura" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
                    <stop offset="65%" stopColor="#10B981" stopOpacity="0.06" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                  </radialGradient>
                </defs>
                <circle cx="300" cy="240" r="230" fill="url(#orbitCenterAura)" />
                {/* Subtle radial spokes */}
                {[
                  [300, 45],
                  [490, 130],
                  [490, 350],
                  [300, 435],
                  [110, 350],
                  [110, 130],
                ].map(([x2, y2], idx) => (
                  <line
                    key={idx}
                    x1="300"
                    y1="240"
                    x2={x2}
                    y2={y2}
                    stroke="currentColor"
                    strokeDasharray="4 6"
                    strokeWidth="1.2"
                    className="text-[#CCE5D3] dark:text-[#1A3440]"
                  />
                ))}
                <circle
                  cx="300"
                  cy="240"
                  r="212"
                  fill="none"
                  stroke="currentColor"
                  strokeDasharray="6 6"
                  strokeWidth="1.35"
                  className="text-[#BCE0C6] dark:text-[#1E3B47]"
                />
                <circle
                  cx="300"
                  cy="240"
                  r="148"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.25"
                  className="text-[#D5EAD9] dark:text-[#17303B]"
                />
                <circle
                  cx="300"
                  cy="240"
                  r="96"
                  fill="none"
                  stroke="currentColor"
                  strokeDasharray="3 5"
                  strokeWidth="1"
                  className="text-[#DCEFE0] dark:text-[#152B36]"
                />
              </svg>

              {/* Center Glowing ReGen Core */}
              <div className="relative z-10 flex h-28 w-28 sm:h-32 sm:w-32 xl:h-36 xl:w-36 2xl:h-40 2xl:w-40 flex-col items-center justify-center rounded-full border-2 border-[#10B981]/50 bg-white/95 dark:bg-[#0B1B24] shadow-[0_0_60px_rgba(16,185,129,0.30)]">
                <img
                  src="/regen-emblem-light.svg"
                  alt="ReGen"
                  className="h-10 sm:h-12 xl:h-14 2xl:h-16 w-auto object-contain dark:hidden"
                />
                <img
                  src="/regen-emblem.svg"
                  alt="ReGen"
                  className="hidden dark:block h-10 sm:h-12 xl:h-14 2xl:h-16 w-auto object-contain"
                />
                <span className="mt-0.5 text-[10px] xl:text-[11px] font-bold uppercase tracking-widest text-[#087A57] dark:text-[#34D399]">
                  Unified Hub
                </span>
              </div>

              {/* 6 Interactive Floating Orbital Nodes */}
              {nodes.map((node) => {
                const Icon = node.icon;
                const isActive = activeNode.id === node.id;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setSelectedNodeId(node.id)}
                    onMouseEnter={() => setSelectedNodeId(node.id)}
                    className={`absolute z-20 ${node.pos} inline-flex items-center gap-2 rounded-full px-3 sm:px-4 xl:px-5 py-2 xl:py-2.5 text-xs xl:text-sm font-bold transition-all cursor-pointer backdrop-blur-md ${
                      isActive
                        ? 'bg-[#087A57] dark:bg-[#10B981] text-white dark:text-[#041F17] shadow-lg shadow-[#087A57]/30 scale-105'
                        : 'bg-white/95 dark:bg-[#11222C]/95 text-[#183B2B] dark:text-[#F8FAFC] border border-[#CBE0CF] dark:border-[#243B47] hover:border-[#10B981] shadow-sm'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-white dark:text-[#041F17]' : 'text-[#087A57] dark:text-[#34D399]'
                      }`}
                    />
                    <span className="whitespace-nowrap">{node.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Clean Active Node Caption (Borderless, Centered) */}
            <div className="mt-4 text-center max-w-lg space-y-1">
              <div className="text-base font-extrabold text-[#087A57] dark:text-[#34D399]">
                {activeNode.label}
              </div>
              <p className="text-xs sm:text-sm text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
                {activeNode.detail}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
