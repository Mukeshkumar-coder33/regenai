import { CheckCircle2, Building2, Users, Sparkles } from 'lucide-react';

const STEPS = [
  {
    number: '01',
    icon: Building2,
    title: 'Set Up Your Company',
    description: 'Register your company and configure your workspace.',
  },
  {
    number: '02',
    icon: Users,
    title: 'Manage Your Workforce',
    description: 'Add employees, organize teams, and configure operations.',
  },
  {
    number: '03',
    icon: Sparkles,
    title: 'Work Smarter',
    description: 'Manage attendance, tasks, communication, schedules, and reports from one platform.',
  },
];

const BENEFITS = [
  'Centralized workforce management.',
  'Easy-to-use interface.',
  'Real-time team communication.',
  'Location-based attendance.',
  'Organized task management.',
  'Integrated business operations.',
  'Website and mobile app access.',
];

export default function BenefitsSection() {
  return (
    <section
      id="benefits"
      className="bg-white dark:bg-[#0F1F29] py-8 sm:py-12 lg:py-10 xl:py-14 2xl:py-16 lg:min-h-[calc(100vh-4rem)] flex items-center border-b border-[#E5EFE7] dark:border-[#1E3542] scroll-mt-16 transition-colors duration-200"
    >
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-14 2xl:px-20 space-y-7 lg:space-y-8 xl:space-y-12">
        {/* Part 1: How ReGen Works */}
        <div>
          <div className="mx-auto max-w-2xl text-center space-y-2">
            <span className="inline-block rounded-full bg-[#DDF1E2] dark:bg-[#10B981]/20 px-4 py-1 text-xs font-semibold text-[#087A57] dark:text-[#34D399]">
              How ReGen Works
            </span>
            <h2 className="text-[clamp(1.45rem,2.2vw,2.1rem)] font-extrabold tracking-tight text-[#183B2B] dark:text-[#F8FAFC]">
              Get Your Workspace Running in Three Steps
            </h2>
          </div>

          <div className="relative mt-7 grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6">
            <div
              aria-hidden="true"
              className="hidden md:block absolute top-10 left-[16%] right-[16%] h-0.5 bg-gradient-to-r from-[#087A57]/30 via-[#10B981]/50 to-[#087A57]/30"
            />
            {STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.number}
                  className="relative rounded-2xl border border-[#D5E5D7] dark:border-[#243B47] bg-[#F8FBF8] dark:bg-[#11222C] p-5 sm:p-6 shadow-xs flex flex-col justify-between transition-all hover:border-[#15966A]/60 dark:hover:border-[#34D399]/60"
                >
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="relative z-10 flex h-11 w-11 items-center justify-center rounded-xl bg-[#087A57] dark:bg-[#10B981] text-white dark:text-[#06231B] shadow-md">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="rounded-full border border-[#D5E5D7] dark:border-[#2B4350] bg-white dark:bg-[#162B37] px-3 py-1 text-xs font-extrabold text-[#087A57] dark:text-[#34D399]">
                        Step {step.number}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-bold text-[#183B2B] dark:text-[#F8FAFC]">
                      {step.title}
                    </h3>
                    <p className="mt-1.5 text-xs sm:text-sm text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
                      {step.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Part 2: Why Choose ReGen? (Benefits) */}
        <div className="pt-8 border-t border-[#E5EFE7] dark:border-[#1E3542] grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-12 items-center">
          <div className="lg:col-span-5 space-y-3">
            <span className="inline-block rounded-full bg-[#DDF1E2] dark:bg-[#10B981]/20 px-4 py-1 text-xs font-semibold text-[#087A57] dark:text-[#34D399]">
              Why Choose ReGen?
            </span>
            <h2 className="text-[clamp(1.45rem,2.2vw,2.15rem)] font-extrabold tracking-tight text-[#183B2B] dark:text-[#F8FAFC]">
              Built for Modern Teams &amp; Growing Businesses
            </h2>
            <p className="text-sm sm:text-[15px] text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
              ReGen brings together employee operations, location-verified attendance,
              task coordination, and real-time team messaging so managers and staff stay
              aligned every day.
            </p>
          </div>

          <div className="lg:col-span-7">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {BENEFITS.map((benefit, idx) => (
                <div
                  key={benefit}
                  className={`flex items-center gap-3 rounded-2xl border border-[#D5E5D7] dark:border-[#243B47] bg-[#F5FAF5]/70 dark:bg-[#11222C] p-3.5 sm:p-4 ${
                    idx === BENEFITS.length - 1 ? 'sm:col-span-2' : ''
                  }`}
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#DDF1E2] dark:bg-[#10B981]/20 text-[#087A57] dark:text-[#34D399]">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <span className="text-sm font-semibold text-[#183B2B] dark:text-[#F8FAFC]">
                    {benefit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
