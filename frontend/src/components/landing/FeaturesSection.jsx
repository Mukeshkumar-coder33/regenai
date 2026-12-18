import { useState } from 'react';
import {
  Users,
  Clock,
  CheckSquare,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  MessageSquare,
  PhoneCall,
  TrendingUp,
  FileSpreadsheet,
  BarChart3,
  Building2,
} from 'lucide-react';

const CATEGORIES = [
  { id: 'all', label: 'All Capabilities' },
  { id: 'workforce', label: 'Workforce & HR' },
  { id: 'operations', label: 'Operations & Tasks' },
  { id: 'communication', label: 'Communication' },
  { id: 'finance', label: 'Finance & Admin' },
];

const FEATURES = [
  {
    icon: Users,
    category: 'workforce',
    tag: 'Workforce',
    title: 'Employee Management',
    description: 'Profiles, roles, departments & company setup.',
  },
  {
    icon: Clock,
    category: 'workforce',
    tag: 'Attendance',
    title: 'Attendance Management',
    description: 'GPS & WFH clock-in, clock-out & shift logs.',
  },
  {
    icon: CheckSquare,
    category: 'operations',
    tag: 'Productivity',
    title: 'Task Management',
    description: 'Assign tasks, track deadlines & progress.',
  },
  {
    icon: CalendarCheck2,
    category: 'workforce',
    tag: 'HR',
    title: 'Leave Management',
    description: 'Submit, review & approve leave requests.',
  },
  {
    icon: CalendarClock,
    category: 'operations',
    tag: 'Shifts',
    title: 'Smart Scheduling',
    description: 'Manage shifts, schedules & working days.',
  },
  {
    icon: CalendarDays,
    category: 'operations',
    tag: 'Planning',
    title: 'Calendar Management',
    description: 'Company events, holidays & key dates.',
  },
  {
    icon: MessageSquare,
    category: 'communication',
    tag: 'Messaging',
    title: 'Messenger',
    description: 'Real-time team chats & media sharing.',
  },
  {
    icon: PhoneCall,
    category: 'communication',
    tag: 'Calling',
    title: 'Voice & Video Calls',
    description: '1-to-1 and group calls on web & mobile.',
  },
  {
    icon: TrendingUp,
    category: 'operations',
    tag: 'Sales',
    title: 'Sales Management',
    description: 'Track sales records & daily activity.',
  },
  {
    icon: FileSpreadsheet,
    category: 'finance',
    tag: 'Payroll',
    title: 'Payroll & Reports',
    description: 'Salary breakdowns & Excel reports.',
  },
  {
    icon: BarChart3,
    category: 'finance',
    tag: 'Insights',
    title: 'Workforce Analytics',
    description: 'Attendance & performance insights.',
  },
  {
    icon: Building2,
    category: 'finance',
    tag: 'Admin',
    title: 'Company Management',
    description: 'Policies, settings & office controls.',
  },
];

export default function FeaturesSection() {
  const [selectedCategory, setSelectedCategory] = useState('all');

  const visibleFeatures =
    selectedCategory === 'all'
      ? FEATURES
      : FEATURES.filter((f) => f.category === selectedCategory);

  return (
    <section
      id="features"
      className="bg-gradient-to-br from-[#EAF4EC] via-[#F2F8F3] to-[#E2F0E5] dark:from-[#0F1F29] dark:via-[#0F1F29] dark:to-[#0F1F29] py-16 sm:py-24 border-b border-[#CBE0CF] dark:border-[#1E3542] scroll-mt-[70px] transition-colors duration-200"
    >
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-14 2xl:px-20">
        <div className="mx-auto max-w-2xl text-center space-y-3">
          <span className="inline-block rounded-full bg-[#DDF1E2] dark:bg-[#10B981]/20 px-4 py-1 text-xs font-semibold text-[#087A57] dark:text-[#34D399]">
            Platform Features
          </span>
          <h2 className="text-[clamp(1.6rem,2.5vw,2.5rem)] font-extrabold tracking-tight text-[#183B2B] dark:text-[#F8FAFC]">
            Everything You Need to Manage Your Workplace
          </h2>
          <p className="text-sm sm:text-base text-[#374F43] dark:text-[#CBD5E1]">
            HR, operations, communication, and reports in one workspace.
          </p>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer border ${
                  active
                    ? 'bg-[#087A57] dark:bg-[#10B981] text-white dark:text-[#041F17] border-[#087A57] dark:border-[#10B981] shadow-sm'
                    : 'bg-white dark:bg-[#11222C] text-[#374F43] dark:text-[#CBD5E1] border-[#D5E5D7] dark:border-[#243B47] hover:bg-[#E8F1E8] dark:hover:bg-[#162B37]'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {visibleFeatures.map((feature) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="group relative overflow-hidden rounded-2xl border border-[#D5E5D7] dark:border-[#243B47] bg-white dark:bg-[#11222C] p-6 shadow-2xs transition-all duration-200 hover:-translate-y-1 hover:border-[#15966A]/70 dark:hover:border-[#34D399]/70 hover:shadow-xl dark:hover:shadow-black/40"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E8F1E8] dark:bg-[#18303E] text-[#087A57] dark:text-[#34D399] group-hover:bg-[#087A57] dark:group-hover:bg-[#10B981] group-hover:text-white dark:group-hover:text-[#041F17] transition-colors">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="rounded-full bg-[#F0F6F0] dark:bg-[#18303E] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#526B5E] dark:text-[#94A3B8]">
                    {feature.tag}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-bold text-[#183B2B] dark:text-[#F8FAFC]">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
                  {feature.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
