import { Monitor, Smartphone, CheckCircle2, MapPin, CheckSquare, MessageSquare } from 'lucide-react';

export default function PlatformSection() {
  return (
    <section
      id="about"
      className="bg-[#F5FAF5]/70 dark:bg-[#0F1F29] py-10 sm:py-14 lg:py-12 xl:py-20 2xl:py-24 lg:min-h-[calc(100vh-4rem)] flex items-center border-b border-[#E2EDE4] dark:border-[#1E3542] scroll-mt-16 transition-colors duration-200"
    >
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-14 2xl:px-20">
        <div className="mx-auto max-w-2xl text-center space-y-3">
          <span className="inline-block rounded-full bg-[#DDF1E2] dark:bg-[#10B981]/20 px-4 py-1 text-xs font-semibold text-[#087A57] dark:text-[#34D399]">
            Web &amp; Mobile Access
          </span>
          <h2 className="text-[clamp(1.6rem,2.5vw,2.5rem)] font-extrabold tracking-tight text-[#183B2B] dark:text-[#F8FAFC]">
            Seamless Across Website and Mobile App
          </h2>
          <p className="text-sm sm:text-base text-[#374F43] dark:text-[#CBD5E1]">
            Access your ReGen workspace from any desktop browser or stay connected on Android and iOS mobile devices.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-8 xl:gap-12 items-stretch">
          {/* Desktop Web Mockup */}
          <div className="lg:col-span-8 flex flex-col rounded-2xl border border-[#D5E5D7] dark:border-[#243B47] bg-white dark:bg-[#11222C] shadow-xl dark:shadow-black/40 overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E5EFE7] dark:border-[#1E3542] bg-[#F5FAF5] dark:bg-[#081218] px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#183B2B] dark:text-[#F8FAFC]">
                <Monitor className="w-4 h-4 text-[#087A57] dark:text-[#34D399]" />
                <span>ReGen Web Portal</span>
              </div>
              <span className="text-xs font-medium text-[#526B5E] dark:text-[#CBD5E1]">Desktop &amp; Tablet</span>
            </div>
            <div className="flex-1 p-5 sm:p-7 bg-[#FAFDFB] dark:bg-[#0E1C25] grid grid-cols-1 sm:grid-cols-2 gap-5 items-stretch">
              <div className="rounded-xl border border-[#DCEADF] dark:border-[#243B47] bg-white dark:bg-[#132631] p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="text-sm font-bold text-[#183B2B] dark:text-[#F8FAFC]">Company Operations</div>
                  <p className="text-xs sm:text-sm text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
                    Full-screen workforce management, attendance calendars, payroll reports, and team administration.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#087A57] dark:text-[#34D399]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Built for office &amp; HR teams</span>
                </div>
              </div>
              <div className="rounded-xl border border-[#DCEADF] dark:border-[#243B47] bg-white dark:bg-[#132631] p-5 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="text-sm font-bold text-[#183B2B] dark:text-[#F8FAFC]">Real-Time Sync</div>
                  <p className="text-xs sm:text-sm text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
                    Messenger, voice/video calls, leave approvals, and task updates stay synchronized across web and mobile.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#087A57] dark:text-[#34D399]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Instant team updates</span>
                </div>
              </div>
            </div>
          </div>

          {/* Mobile App Mockup with Realistic Device Chrome */}
          <div className="lg:col-span-4 flex justify-center items-center">
            <div className="w-full max-w-[300px] rounded-[34px] border-[5px] border-[#183B2B] dark:border-[#2B4350] bg-white dark:bg-[#11222C] shadow-2xl dark:shadow-black/60 overflow-hidden">
              {/* Device Top Notch / Status Bar */}
              <div className="bg-[#087A57] dark:bg-[#0D9488] px-4 pt-2.5 pb-3 text-white">
                <div className="mx-auto mb-2.5 h-1.5 w-14 rounded-full bg-black/25" />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4" />
                    <span className="text-xs font-bold">ReGen Mobile</span>
                  </div>
                  <span className="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-full">
                    Android &amp; iOS
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-3 bg-[#F5FAF5] dark:bg-[#0B171F]">
                <div className="rounded-xl bg-white dark:bg-[#132631] border border-[#D5E5D7] dark:border-[#243B47] p-3.5 flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#087A57] dark:text-[#34D399] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-bold text-[#183B2B] dark:text-[#F8FAFC]">Quick Check-In</div>
                    <div className="text-[11px] text-[#526B5E] dark:text-[#CBD5E1] mt-0.5">Location-based attendance on the go</div>
                  </div>
                </div>
                <div className="rounded-xl bg-white dark:bg-[#132631] border border-[#D5E5D7] dark:border-[#243B47] p-3.5 flex items-start gap-2.5">
                  <CheckSquare className="w-4 h-4 text-[#087A57] dark:text-[#34D399] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-bold text-[#183B2B] dark:text-[#F8FAFC]">Tasks &amp; Leave</div>
                    <div className="text-[11px] text-[#526B5E] dark:text-[#CBD5E1] mt-0.5">Update tasks &amp; request leave anytime</div>
                  </div>
                </div>
                <div className="rounded-xl bg-white dark:bg-[#132631] border border-[#D5E5D7] dark:border-[#243B47] p-3.5 flex items-start gap-2.5">
                  <MessageSquare className="w-4 h-4 text-[#087A57] dark:text-[#34D399] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-bold text-[#183B2B] dark:text-[#F8FAFC]">Team Messenger</div>
                    <div className="text-[11px] text-[#526B5E] dark:text-[#CBD5E1] mt-0.5">Chat, voice notes &amp; calls</div>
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
