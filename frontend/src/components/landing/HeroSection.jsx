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
  Users,
  CheckCircle2,
  Smartphone,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function HeroSection({ onNavigateToLogin }) {
  const [previewRole, setPreviewRole] = useState('company');

  const scrollToFeatures = () => {
    const el = document.getElementById('features');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const isCompany = previewRole === 'company';

  return (
    <section
      id="home"
      className="relative overflow-hidden bg-gradient-to-br from-[#EAF4EC] via-[#F2F8F3] to-[#E2F0E5] dark:from-[#0F1F29] dark:via-[#0F1F29] dark:to-[#0F1F29] border-b border-[#CBE0CF] dark:border-[#1E3542] py-10 sm:py-14 lg:py-12 xl:py-16 2xl:py-20 lg:min-h-[calc(100vh-4.375rem)] flex items-center scroll-mt-[70px] transition-colors duration-200"
    >
      {/* Subtle Dot Grid + Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.3] dark:opacity-[0.14]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(16, 185, 129, 0.25) 1px, transparent 0)',
          backgroundSize: '28px 28px',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 right-0 h-[420px] w-[420px] rounded-full bg-[#15966A]/15 dark:bg-[#10B981]/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 -left-24 h-[320px] w-[320px] rounded-full bg-[#0D9488]/10 blur-3xl"
      />

      <div className="relative w-full px-4 sm:px-6 lg:px-10 xl:px-14 2xl:px-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-10 xl:gap-14 items-center">
          {/* Left: Concise Headline & CTAs */}
          <div className="lg:col-span-5 space-y-5 sm:space-y-6 text-center lg:text-left animate-regen-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#CBE0CF] dark:border-[#243B47] bg-white/95 dark:bg-[#11222C] px-3.5 py-1.5 text-xs font-semibold text-[#087A57] dark:text-[#34D399] shadow-xs">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Workforce &amp; Office Platform</span>
            </div>

            <h1 className="text-[clamp(1.85rem,3.6vw,3.75rem)] font-extrabold tracking-tight text-[#183B2B] dark:text-[#F8FAFC] leading-[1.1]">
              Everything Your Workplace Needs.{' '}
              <span className="bg-gradient-to-r from-[#087A57] to-[#0D9488] dark:from-[#34D399] dark:to-[#2DD4BF] bg-clip-text text-transparent">
                All in One Platform.
              </span>
            </h1>

            <p className="mx-auto lg:mx-0 max-w-lg text-sm sm:text-base text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
              Manage attendance, tasks, payroll, and team messaging across web and mobile.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center lg:justify-start gap-3 pt-1">
              <Button
                type="button"
                onClick={onNavigateToLogin}
                className="h-12 sm:h-13 px-7 rounded-xl bg-gradient-to-r from-[#087A57] to-[#0D9488] hover:from-[#066346] hover:to-[#0F766E] dark:from-[#10B981] dark:to-[#14B8A6] dark:hover:from-[#059669] dark:hover:to-[#0D9488] text-white dark:text-[#041F17] text-sm sm:text-base font-bold shadow-lg shadow-[#087A57]/25 dark:shadow-[#10B981]/20 transition-all hover:-translate-y-0.5 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={scrollToFeatures}
                className="h-12 sm:h-13 px-7 rounded-xl border-[#C6DEC9] dark:border-[#2B4350] bg-white/95 dark:bg-[#11222C] hover:bg-[#E8F1E8] dark:hover:bg-[#18303E] text-[#183B2B] dark:text-[#F8FAFC] text-sm sm:text-base font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Explore Features</span>
                <ChevronDown className="w-4 h-4 text-[#087A57] dark:text-[#34D399]" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 pt-1 text-xs font-medium text-[#526B5E] dark:text-[#94A3B8]">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                Web &amp; Mobile Apps
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                GPS &amp; WFH Attendance
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                Messenger &amp; Calls
              </span>
            </div>
          </div>

          {/* Right: Animated Laptop + Mobile Phone Mockup */}
          <div className="lg:col-span-7 flex flex-col items-center lg:items-end animate-regen-fade-up-delay-1">
            {/* Portal View Switcher */}
            <div className="w-full max-w-[740px] xl:max-w-[840px] 2xl:max-w-[920px] sm:pr-10 xl:pr-14 flex justify-center lg:justify-end lg:pr-24 xl:pr-32 mb-5">
              <div className="inline-flex rounded-full border border-[#CBE0CF] dark:border-[#243B47] bg-white/95 dark:bg-[#11222C] p-1 shadow-sm">
                <button
                  type="button"
                  onClick={() => setPreviewRole('company')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    isCompany
                      ? 'bg-[#087A57] dark:bg-[#10B981] text-white dark:text-[#041F17] shadow-xs'
                      : 'text-[#526B5E] dark:text-[#CBD5E1] hover:text-[#183B2B] dark:hover:text-white'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Company Web</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewRole('employee')}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    !isCompany
                      ? 'bg-[#087A57] dark:bg-[#10B981] text-white dark:text-[#041F17] shadow-xs'
                      : 'text-[#526B5E] dark:text-[#CBD5E1] hover:text-[#183B2B] dark:hover:text-white'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Employee App</span>
                </button>
              </div>
            </div>

            {/* Laptop + Phone Stage */}
            <div className="relative w-full max-w-[740px] xl:max-w-[840px] 2xl:max-w-[920px] pb-6 sm:pb-12 sm:pr-10 xl:pr-14">
              {/* Laptop Frame */}
              <div className="animate-regen-float relative rounded-t-2xl border-[6px] sm:border-[8px] xl:border-[10px] border-[#1A2D37] dark:border-[#263E4B] bg-white dark:bg-[#0D1B24] shadow-2xl dark:shadow-black/60 overflow-hidden">
                {/* Laptop Webcam & Browser Top Bar */}
                <div className="flex items-center justify-between px-3 sm:px-4 py-2.5 border-b border-[#E5EFE7] dark:border-[#1E3542] bg-[#F5FAF5] dark:bg-[#09141B]">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 sm:h-3 sm:w-3 rounded-full bg-rose-400/80" />
                    <span className="h-2.5 w-2.5 sm:h-3 sm:w-3 rounded-full bg-amber-400/80" />
                    <span className="h-2.5 w-2.5 sm:h-3 sm:w-3 rounded-full bg-emerald-400/80" />
                  </div>
                  <div className="rounded-md bg-white dark:bg-[#12242F] border border-[#D5E5D7] dark:border-[#243B47] px-4 py-0.5 text-[10px] sm:text-xs font-medium text-[#526B5E] dark:text-[#94A3B8]">
                    regen.krishub.in
                  </div>
                  <div className="w-8" />
                </div>

                {/* Laptop Screen Body */}
                <div className="p-4 sm:p-6 lg:p-7 xl:p-8 min-h-[320px] sm:min-h-[390px] lg:min-h-[420px] xl:min-h-[460px] flex flex-col justify-between bg-[#FAFDFB] dark:bg-[#0E1E28] space-y-4 sm:space-y-5">
                  {/* Header Strip */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <img
                        src="/regen-emblem-light.svg"
                        alt="ReGen"
                        className="h-6 w-auto dark:hidden"
                      />
                      <img
                        src="/regen-emblem.svg"
                        alt="ReGen"
                        className="hidden dark:block h-6 w-auto"
                      />
                      <div>
                        <div className="text-xs sm:text-sm font-extrabold text-[#183B2B] dark:text-[#F8FAFC]">
                          {isCompany ? 'Company Operations' : 'My Workspace'}
                        </div>
                        <div className="text-[10px] text-[#526B5E] dark:text-[#94A3B8]">
                          {isCompany ? 'Attendance • Payroll • Teams' : 'Shifts • Tasks • WFH'}
                        </div>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#DDF1E2] dark:bg-[#10B981]/20 px-2.5 py-0.5 text-[10px] font-bold text-[#087A57] dark:text-[#34D399]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#10B981] animate-pulse" />
                      Live Sync
                    </span>
                  </div>

                  {/* 3 Compact KPI Tiles */}
                  <div className="grid grid-cols-3 gap-2 sm:gap-3">
                    <div className="rounded-xl border border-[#DCEADF] dark:border-[#243B47] bg-white dark:bg-[#132631] p-2.5 sm:p-3 transition-transform hover:-translate-y-0.5">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#526B5E] dark:text-[#94A3B8]">
                        <Users className="w-3.5 h-3.5 text-[#087A57] dark:text-[#34D399]" />
                        <span className="truncate">{isCompany ? 'Workforce' : 'Shift'}</span>
                      </div>
                      <div className="mt-1 text-xs sm:text-sm font-extrabold text-[#183B2B] dark:text-white truncate">
                        {isCompany ? 'Active Staff' : '09:30 AM'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#DCEADF] dark:border-[#243B47] bg-white dark:bg-[#132631] p-2.5 sm:p-3 transition-transform hover:-translate-y-0.5">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#526B5E] dark:text-[#94A3B8]">
                        <MapPin className="w-3.5 h-3.5 text-[#087A57] dark:text-[#34D399]" />
                        <span className="truncate">Attendance</span>
                      </div>
                      <div className="mt-1 text-xs sm:text-sm font-extrabold text-[#087A57] dark:text-[#34D399] truncate">
                        {isCompany ? 'GPS & WFH' : 'Verified'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-[#DCEADF] dark:border-[#243B47] bg-white dark:bg-[#132631] p-2.5 sm:p-3 transition-transform hover:-translate-y-0.5">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#526B5E] dark:text-[#94A3B8]">
                        <CheckSquare className="w-3.5 h-3.5 text-[#087A57] dark:text-[#34D399]" />
                        <span className="truncate">Tasks</span>
                      </div>
                      <div className="mt-1 text-xs sm:text-sm font-extrabold text-[#183B2B] dark:text-white truncate">
                        On Track
                      </div>
                    </div>
                  </div>

                  {/* Activity + Messenger Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="rounded-xl border border-[#DCEADF] dark:border-[#243B47] bg-white dark:bg-[#132631] p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#183B2B] dark:text-white">
                        <span className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#087A57] dark:text-[#34D399]" />
                          {isCompany ? 'Daily Operations' : 'Today Schedule'}
                        </span>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between rounded-lg bg-[#F5FAF5] dark:bg-[#0D1C25] px-2.5 py-1.5 text-[10px]">
                          <span className="font-medium text-[#374F43] dark:text-[#CBD5E1]">
                            {isCompany ? 'Attendance & Leave' : 'Clock-In & Breaks'}
                          </span>
                          <span className="font-bold text-[#087A57] dark:text-[#34D399]">Synced</span>
                        </div>
                        <div className="flex items-center justify-between rounded-lg bg-[#F5FAF5] dark:bg-[#0D1C25] px-2.5 py-1.5 text-[10px]">
                          <span className="font-medium text-[#374F43] dark:text-[#CBD5E1]">
                            {isCompany ? 'Payroll & Reports' : 'Calendar & Holidays'}
                          </span>
                          <span className="font-bold text-[#087A57] dark:text-[#34D399]">Ready</span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#DCEADF] dark:border-[#243B47] bg-white dark:bg-[#132631] p-3 space-y-2 sm:mr-14">
                      <div className="flex items-center justify-between text-[11px] font-bold text-[#183B2B] dark:text-white">
                        <span className="flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5 text-[#087A57] dark:text-[#34D399]" />
                          Messenger &amp; Calls
                        </span>
                        <PhoneCall className="w-3.5 h-3.5 text-[#10B981]" />
                      </div>
                      <div className="rounded-lg bg-[#ECFDF5] dark:bg-[#10B981]/10 border border-[#CBE0CF] dark:border-[#10B981]/25 p-2 text-[10px] text-[#183B2B] dark:text-[#E2E8F0]">
                        1-to-1 chats, team channels, voice notes &amp; video calls.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Laptop Base */}
              <div className="mx-auto h-3.5 sm:h-4 w-[104%] -ml-[2%] rounded-b-xl bg-gradient-to-b from-[#2B4350] to-[#172832] shadow-md flex items-center justify-center">
                <div className="h-1 w-16 rounded-full bg-white/20" />
              </div>

              {/* Overlapping Mobile Phone Mockup */}
              <div className="animate-regen-float-delayed mt-5 mx-auto sm:mt-0 sm:mx-0 sm:absolute sm:bottom-0 sm:right-0 w-full max-w-[240px] sm:w-[215px] md:w-[235px] lg:w-[225px] xl:w-[255px] 2xl:w-[275px] rounded-[30px] border-[5px] sm:border-[6px] border-[#1A2D37] dark:border-[#2B4350] bg-white dark:bg-[#0D1B24] shadow-2xl dark:shadow-black/70 overflow-hidden z-20">
                {/* Phone Notch */}
                <div className="bg-[#087A57] dark:bg-[#0D9488] px-3 pt-2 pb-2.5 text-white">
                  <div className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-black/25" />
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span className="flex items-center gap-1">
                      <Smartphone className="w-3 h-3" />
                      ReGen App
                    </span>
                    <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[9px]">
                      iOS &amp; Android
                    </span>
                  </div>
                </div>

                {/* Phone Screen */}
                <div className="p-3 space-y-2.5 sm:space-y-3 bg-[#F5FAF5] dark:bg-[#0B171F] min-h-[240px] sm:min-h-[275px] flex flex-col justify-center">
                  <div className="rounded-xl bg-white dark:bg-[#132631] border border-[#D5E5D7] dark:border-[#243B47] p-2.5 flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-[#DDF1E2] dark:bg-[#10B981]/20 flex items-center justify-center shrink-0">
                      <MapPin className="w-3.5 h-3.5 text-[#087A57] dark:text-[#34D399]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold text-[#183B2B] dark:text-white truncate">
                        One-Tap Check-In
                      </div>
                      <div className="text-[9px] text-[#526B5E] dark:text-[#94A3B8] truncate">
                        Office GPS &amp; WFH
                      </div>
                    </div>
                  </div>
                  <div className="rounded-xl bg-white dark:bg-[#132631] border border-[#D5E5D7] dark:border-[#243B47] p-2.5 flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-[#DDF1E2] dark:bg-[#10B981]/20 flex items-center justify-center shrink-0">
                      <CalendarDays className="w-3.5 h-3.5 text-[#087A57] dark:text-[#34D399]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold text-[#183B2B] dark:text-white truncate">
                        Leave &amp; Calendar
                      </div>
                      <div className="text-[9px] text-[#526B5E] dark:text-[#94A3B8] truncate">
                        Instant approvals
                      </div>
                    </div>
                  </div>
                  <div className="rounded-xl bg-white dark:bg-[#132631] border border-[#D5E5D7] dark:border-[#243B47] p-2.5 flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg bg-[#DDF1E2] dark:bg-[#10B981]/20 flex items-center justify-center shrink-0">
                      <PhoneCall className="w-3.5 h-3.5 text-[#087A57] dark:text-[#34D399]" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold text-[#183B2B] dark:text-white truncate">
                        Messenger &amp; Calls
                      </div>
                      <div className="text-[9px] text-[#526B5E] dark:text-[#94A3B8] truncate">
                        Push notifications
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
