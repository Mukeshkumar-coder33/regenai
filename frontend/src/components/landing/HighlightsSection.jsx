import { Users, MessageSquare, MapPin, Layers } from 'lucide-react';

const HIGHLIGHTS = [
  {
    icon: Users,
    title: 'Complete Workforce Management',
    description: 'Centralize employee profiles, roles, departments, and company policies.',
  },
  {
    icon: MessageSquare,
    title: 'Real-Time Collaboration',
    description: 'Stay connected with team messaging, media sharing, and voice or video calls.',
  },
  {
    icon: MapPin,
    title: 'Smart Attendance Tracking',
    description: 'Location-verified clock-in, clock-out, break tracking, and attendance logs.',
  },
  {
    icon: Layers,
    title: 'Centralized Business Operations',
    description: 'Unify tasks, leaves, schedules, sales, payroll, and reporting in one workspace.',
  },
];

export default function HighlightsSection() {
  return (
    <section className="border-y border-[#E2EDE4] dark:border-[#243B47] bg-white dark:bg-[#0F1F29] py-12 sm:py-14 transition-colors duration-200">
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex items-start gap-4 rounded-2xl border border-[#E5EFE7] dark:border-[#2B4350] bg-[#F8FBF8] dark:bg-[#132631] p-5 transition-colors hover:border-[#15966A]/50 dark:hover:border-[#34D399]/50"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#DDF1E2] dark:bg-[#10B981]/20 text-[#087A57] dark:text-[#34D399]">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-[#183B2B] dark:text-[#F8FAFC] leading-snug">
                    {item.title}
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
