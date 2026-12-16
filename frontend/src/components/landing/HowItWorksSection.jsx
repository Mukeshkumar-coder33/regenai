import { Building2, Users, Sparkles } from 'lucide-react';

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

export default function HowItWorksSection() {
  return (
    <section className="bg-[#F5FAF5]/70 dark:bg-[#0B171F] py-16 sm:py-24 border-y border-[#E2EDE4] dark:border-[#243B47] transition-colors duration-200">
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="mx-auto max-w-2xl text-center space-y-3">
          <span className="inline-block rounded-full bg-[#DDF1E2] dark:bg-[#10B981]/20 px-4 py-1 text-xs font-semibold text-[#087A57] dark:text-[#34D399]">
            How ReGen Works
          </span>
          <h2 className="text-[clamp(1.6rem,2.5vw,2.5rem)] font-extrabold tracking-tight text-[#183B2B] dark:text-[#F8FAFC]">
            Get Your Workspace Running in Three Steps
          </h2>
        </div>

        <div className="relative mt-14 grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {/* Desktop horizontal connector line */}
          <div
            aria-hidden="true"
            className="hidden md:block absolute top-11 left-[16%] right-[16%] h-0.5 bg-gradient-to-r from-[#087A57]/30 via-[#10B981]/50 to-[#087A57]/30"
          />

          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.number}
                className="relative rounded-2xl border border-[#D5E5D7] dark:border-[#2B4350] bg-white dark:bg-[#132631] p-6 sm:p-8 shadow-sm flex flex-col justify-between transition-all hover:border-[#15966A]/60 dark:hover:border-[#34D399]/60"
              >
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-xl bg-[#087A57] dark:bg-[#10B981] text-white dark:text-[#06231B] shadow-md">
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="rounded-full border border-[#D5E5D7] dark:border-[#2B4350] bg-[#F5FAF5] dark:bg-[#162B37] px-3 py-1 text-xs font-extrabold text-[#087A57] dark:text-[#34D399]">
                      Step {step.number}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#183B2B] dark:text-[#F8FAFC]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
                    {step.description}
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
