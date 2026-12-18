import { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Clock,
  CheckSquare,
  CalendarDays,
  MessageSquare,
  TrendingUp,
  FileSpreadsheet,
  MapPin,
  PhoneCall,
  Video,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
} from 'lucide-react';

const MODULES = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    tagline: 'Daily operations & attendance trends',
    icon: LayoutDashboard,
    title: 'Unified Company & Employee Workspace',
    description:
      'Monitor daily attendance trends, pending leave approvals, active projects, and recent announcements at a glance.',
    highlights: [
      { label: 'Attendance Split', value: 'Present • Late • Leave' },
      { label: 'Task Pipeline', value: 'Projects & Daily Tasks' },
      { label: 'Live Updates', value: 'Notices & Approvals' },
    ],
    bullets: [
      'Role-tailored overview for Company Owners and Employees',
      'Live attendance breakdown for Present, Late, Absent, and Leave',
      'Quick access to daily operations without switching tools',
    ],
  },
  {
    id: 'employees',
    label: 'Employee Management',
    tagline: 'Profiles, roles & auto Employee IDs',
    icon: Users,
    title: 'Structured Employee Directory & Profiles',
    description:
      'Onboard staff with auto-generated company Employee IDs, roles, departments, compensation, and profile verification.',
    highlights: [
      { label: 'Employee IDs', value: 'Auto-Generated Sequential' },
      { label: 'Org Structure', value: 'Roles & Departments' },
      { label: 'Full Profiles', value: 'Attendance & Payroll Tabs' },
    ],
    bullets: [
      'Auto-generated sequential company Employee IDs',
      'Department, designation, role, and contact management',
      'Instant employee profile inspection with attendance & payroll tabs',
    ],
  },
  {
    id: 'attendance',
    label: 'Attendance',
    tagline: 'GPS geofencing, shifts & break logs',
    icon: Clock,
    title: 'Location-Verified Attendance & Breaks',
    description:
      'Track daily check-ins, check-outs, break sessions, and office geofence verification accurately across web and mobile.',
    highlights: [
      { label: 'Geofencing', value: 'GPS Radius Verification' },
      { label: 'Shift Rules', value: 'On-Time & Late Detection' },
      { label: 'Break Logs', value: 'Timestamped History' },
    ],
    bullets: [
      'Office GPS geofence configuration and live verification',
      'Shift timing policies, late detection, and break logs',
      'Filterable daily and monthly attendance history',
    ],
  },
  {
    id: 'tasks',
    label: 'Tasks',
    tagline: 'Projects, assignments & deadlines',
    icon: CheckSquare,
    title: 'Project & General Task Tracking',
    description:
      'Organize company projects and daily tasks with clear assignees, deadlines, priority levels, and completion status.',
    highlights: [
      { label: 'Workflows', value: 'Projects & General Tasks' },
      { label: 'Accountability', value: 'Assignees & Deadlines' },
      { label: 'Sync', value: 'Owner & Staff Real-Time' },
    ],
    bullets: [
      'Dedicated Project and General Task workflows',
      'Clear ownership, due dates, and progress tracking',
      'Seamless synchronization between owners and staff',
    ],
  },
  {
    id: 'calendar',
    label: 'Calendar',
    tagline: 'Holidays, leaves & company events',
    icon: CalendarDays,
    title: 'Company Calendar, Holidays & Events',
    description:
      'Keep every employee aligned on working days, weekly offs, public holidays, approved leaves, and company events.',
    highlights: [
      { label: 'Work Policy', value: 'Dynamic Week-Offs & Holidays' },
      { label: 'Leave Overlay', value: 'Approved Leaves Highlighted' },
      { label: 'Company Events', value: 'Shared Team Schedule' },
    ],
    bullets: [
      'Dynamic holiday and work-policy calendar views',
      'Color-coded attendance, late arrivals, and approved leaves',
      'Company-wide event scheduling and visibility',
    ],
  },
  {
    id: 'messenger',
    label: 'Messenger',
    tagline: 'Chats, media & voice/video calls',
    icon: MessageSquare,
    title: 'Real-Time Messaging & Integrated Calls',
    description:
      'Collaborate directly through 1-to-1 chats, team channels, media/document sharing, and voice or video calls.',
    highlights: [
      { label: 'Messaging', value: '1-to-1 & Team Channels' },
      { label: 'Media Sharing', value: 'Voice Notes, Images & Docs' },
      { label: 'Calling', value: 'HD Voice & Video Calls' },
    ],
    bullets: [
      'Instant text, voice notes, images, and document sharing',
      'Integrated 1-to-1 and group voice/video calling',
      'Synchronized across Website and Flutter Mobile App',
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    tagline: 'Sales entries & revenue tracking',
    icon: TrendingUp,
    title: 'Sales Records & Business Activity',
    description:
      'Record daily sales entries, track transaction values, and review operational sales performance over time.',
    highlights: [
      { label: 'Sales Logs', value: 'Structured Entry Tracking' },
      { label: 'Visibility', value: 'Company-Wide Activity' },
      { label: 'Reporting', value: 'Export-Ready Records' },
    ],
    bullets: [
      'Structured sales logging for team and company workflows',
      'Clear visibility into daily and monthly sales activity',
      'Connected directly with company reporting tools',
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    tagline: 'Payroll, attendance & Excel exports',
    icon: FileSpreadsheet,
    title: 'Payroll, Attendance & Exportable Reports',
    description:
      'Generate structured attendance summaries, payroll breakdowns, and downloadable spreadsheets for business review.',
    highlights: [
      { label: 'Payroll', value: 'Automated Salary Breakdown' },
      { label: 'Attendance', value: 'Monthly & Annual Summaries' },
      { label: 'Exports', value: 'Excel, CSV & PDF Downloads' },
    ],
    bullets: [
      'One-click Excel/Spreadsheet report downloads',
      'Exportable CSV/PDF operational reports',
      'Clear monthly and annual breakdowns',
    ],
  },
];

function ModuleSpotlight({ activeModule, activeIndex, total, onStep }) {
  const ActiveIcon = activeModule.icon;

  return (
    <div className="flex-1 flex flex-col justify-between lg:pl-8 lg:border-l border-[#E5EFE7] dark:border-[#1E3542] py-2">
      {/* Top Spotlight Header */}
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#087A57] to-[#10B981] text-white shadow-lg shadow-[#087A57]/20">
              <ActiveIcon className="w-7 h-7" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[#087A57] dark:text-[#34D399]">
                Module {activeIndex + 1} of {total} &bull; {activeModule.label}
              </div>
              <h3 className="text-xl sm:text-2xl font-extrabold text-[#183B2B] dark:text-[#F8FAFC] mt-0.5">
                {activeModule.title}
              </h3>
            </div>
          </div>
        </div>

        <p className="text-sm sm:text-base text-[#374F43] dark:text-[#CBD5E1] leading-relaxed max-w-3xl">
          {activeModule.description}
        </p>

        {/* Clean Open-Canvas Visual Showcase (No Nested Boxes) */}
        <div className="py-5 border-y border-[#E5EFE7] dark:border-[#1E3542]">
          {activeModule.id === 'messenger' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[#526B5E] dark:text-[#94A3B8]">
                  Live Collaboration Stream
                </span>
                <div className="flex items-center gap-3 text-[#087A57] dark:text-[#34D399]">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <PhoneCall className="w-4 h-4" /> Voice Call
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                    <Video className="w-4 h-4" /> Video Call
                  </span>
                </div>
              </div>
              <div className="space-y-2.5 max-w-xl">
                <div className="rounded-2xl rounded-tl-sm bg-[#F0F6F0] dark:bg-[#11222C] px-4 py-3 text-sm text-[#183B2B] dark:text-[#F8FAFC]">
                  Morning sync starts in 10 minutes — updated files attached.
                </div>
                <div className="rounded-2xl rounded-tr-sm bg-[#087A57] dark:bg-[#10B981] px-4 py-3 text-sm font-medium text-white dark:text-[#041F17] ml-auto max-w-md">
                  Checked in at office. Joining the call now!
                </div>
              </div>
            </div>
          ) : activeModule.id === 'attendance' ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-2xl bg-[#DDF1E2] dark:bg-[#10B981]/15 text-[#087A57] dark:text-[#34D399] flex items-center justify-center">
                  <MapPin className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-base font-bold text-[#183B2B] dark:text-[#F8FAFC]">
                    Office Geofence &bull; Shift Check-In
                  </div>
                  <div className="text-xs sm:text-sm text-[#526B5E] dark:text-[#94A3B8]">
                    Real-time GPS verification, break timer &amp; late detection
                  </div>
                </div>
              </div>
              <span className="rounded-full bg-[#087A57] dark:bg-[#10B981] px-5 py-2 text-xs font-bold text-white dark:text-[#041F17]">
                Location Verified
              </span>
            </div>
          ) : activeModule.id === 'reports' ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-2xl bg-[#DDF1E2] dark:bg-[#10B981]/15 text-[#087A57] dark:text-[#34D399] flex items-center justify-center">
                  <FileSpreadsheet className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-base font-bold text-[#183B2B] dark:text-[#F8FAFC]">
                    Attendance, Sales &amp; Payroll Exports
                  </div>
                  <div className="text-xs sm:text-sm text-[#526B5E] dark:text-[#94A3B8]">
                    Download ready-to-share Excel, CSV, and PDF summaries
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#087A57] dark:bg-[#10B981] px-5 py-2 text-xs font-bold text-white dark:text-[#041F17]">
                <Download className="w-3.5 h-3.5" />
                Export Excel
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              {activeModule.highlights.map((item) => (
                <div key={item.label} className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#526B5E] dark:text-[#94A3B8]">
                    {item.label}
                  </div>
                  <div className="text-base font-bold text-[#183B2B] dark:text-[#F8FAFC]">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Key Capabilities */}
        <div className="space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-[#526B5E] dark:text-[#94A3B8]">
            Key Capabilities
          </div>
          <div className="space-y-2.5">
            {activeModule.bullets.map((b) => (
              <div key={b} className="flex items-start gap-3 text-sm text-[#183B2B] dark:text-[#F8FAFC]">
                <CheckCircle2 className="w-4 h-4 text-[#087A57] dark:text-[#34D399] shrink-0 mt-0.5" />
                <span>{b}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Prev / Next Controls */}
      <div className="mt-8 pt-4 border-t border-[#E5EFE7] dark:border-[#1E3542] flex items-center justify-between">
        <span className="text-xs font-semibold text-[#526B5E] dark:text-[#94A3B8]">
          Showing {activeModule.label} ({activeIndex + 1}/{total})
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onStep(-1)}
            aria-label="Previous module"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#D5E5D7] dark:border-[#243B47] bg-[#F5FAF5] dark:bg-[#11222C] text-[#183B2B] dark:text-[#F8FAFC] hover:bg-[#E8F1E8] dark:hover:bg-[#18303E] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onStep(1)}
            aria-label="Next module"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#D5E5D7] dark:border-[#243B47] bg-[#F5FAF5] dark:bg-[#11222C] text-[#183B2B] dark:text-[#F8FAFC] hover:bg-[#E8F1E8] dark:hover:bg-[#18303E] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ModulesSection() {
  const [activeId, setActiveId] = useState(MODULES[0].id);
  const activeIndex = MODULES.findIndex((m) => m.id === activeId);
  const activeModule = MODULES[activeIndex] || MODULES[0];

  const stepModule = (delta) => {
    const nextIdx = (activeIndex + delta + MODULES.length) % MODULES.length;
    setActiveId(MODULES[nextIdx].id);
  };

  return (
    <section
      id="modules"
      className="bg-gradient-to-br from-[#EAF4EC] via-[#F2F8F3] to-[#E2F0E5] dark:from-[#0F1F29] dark:via-[#0F1F29] dark:to-[#0F1F29] py-8 sm:py-10 lg:py-12 xl:py-14 border-b border-[#CBE0CF] dark:border-[#1E3542] scroll-mt-[70px] transition-colors duration-200"
    >
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-14 2xl:px-20">
        <div className="mx-auto max-w-2xl text-center space-y-2.5">
          <span className="inline-block rounded-full bg-[#DDF1E2] dark:bg-[#10B981]/20 px-4 py-1 text-xs font-semibold text-[#087A57] dark:text-[#34D399]">
            Modules Showcase
          </span>
          <h2 className="text-[clamp(1.6rem,2.5vw,2.5rem)] font-extrabold tracking-tight text-[#183B2B] dark:text-[#F8FAFC]">
            One Platform. Every Workplace Operation.
          </h2>
          <p className="text-sm sm:text-base text-[#374F43] dark:text-[#CBD5E1]">
            Explore how ReGen connects every department and daily workflow under a single interface.
          </p>
        </div>

        {/* Mobile Pills */}
        <div className="mt-7 flex lg:hidden flex-wrap items-center justify-center gap-2">
          {MODULES.map((mod) => {
            const Icon = mod.icon;
            const isActive = mod.id === activeId;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setActiveId(mod.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer border ${
                  isActive
                    ? 'bg-[#087A57] dark:bg-[#10B981] text-white dark:text-[#041F17] border-[#087A57] dark:border-[#10B981]'
                    : 'bg-[#F5FAF5] dark:bg-[#11222C] text-[#374F43] dark:text-[#CBD5E1] border-[#D5E5D7] dark:border-[#243B47]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{mod.label}</span>
              </button>
            );
          })}
        </div>

        {/* Desktop Split Product Tour */}
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left: Vertical Interactive Module List */}
          <div className="hidden lg:flex lg:col-span-4 flex-col justify-between gap-2">
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              const isActive = mod.id === activeId;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setActiveId(mod.id)}
                  className={`flex items-center gap-3.5 rounded-xl border px-4 py-3 text-left transition-all cursor-pointer ${
                    isActive
                      ? 'border-[#087A57] dark:border-[#10B981] bg-[#E8F1E8]/80 dark:bg-[#132936] shadow-sm'
                      : 'border-transparent hover:border-[#D5E5D7] dark:hover:border-[#243B47] hover:bg-[#F5FAF5] dark:hover:bg-[#11222C]'
                  }`}
                >
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      isActive
                        ? 'bg-[#087A57] dark:bg-[#10B981] text-white dark:text-[#041F17]'
                        : 'bg-[#E8F1E8] dark:bg-[#18303E] text-[#087A57] dark:text-[#34D399]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-sm font-bold ${
                        isActive ? 'text-[#087A57] dark:text-[#34D399]' : 'text-[#183B2B] dark:text-[#F8FAFC]'
                      }`}
                    >
                      {mod.label}
                    </div>
                    <div className="text-xs text-[#526B5E] dark:text-[#94A3B8] truncate">
                      {mod.tagline}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Clean Borderless Product Spotlight */}
          <div className="lg:col-span-8 flex flex-col">
            <ModuleSpotlight
              activeModule={activeModule}
              activeIndex={activeIndex}
              total={MODULES.length}
              onStep={stepModule}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
