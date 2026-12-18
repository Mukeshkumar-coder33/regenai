import { Mail, Globe } from 'lucide-react';

export default function LandingFooter({ onNavigateToLogin }) {
  const scrollTo = (e, id) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <footer
      id="contact"
      className="border-t-2 border-[#C5DEC9] dark:border-[#243B47] bg-gradient-to-r from-[#E2F0E5] via-[#EAF4EC] to-[#DFEEE2] dark:from-[#081218] dark:via-[#081218] dark:to-[#081218] text-[#374F43] dark:text-[#CBD5E1] scroll-mt-20 transition-colors duration-200"
    >
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-14 2xl:px-20 py-12 sm:py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
          {/* Brand */}
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <img
                src="/regen-emblem-light.svg"
                alt="ReGen Logo"
                className="h-9 w-auto object-contain dark:hidden"
              />
              <img
                src="/regen-emblem.svg"
                alt="ReGen Logo"
                className="hidden dark:block h-9 w-auto object-contain"
              />
              <div>
                <div className="text-base font-extrabold text-[#183B2B] dark:text-[#F8FAFC]">ReGen</div>
                <div className="text-[11px] font-semibold text-[#087A57] dark:text-[#34D399]">
                  Workforce &amp; Office Management
                </div>
              </div>
            </div>
            <p className="max-w-sm text-sm text-[#374F43] dark:text-[#CBD5E1] leading-relaxed">
              Workforce, attendance, tasks, messaging, and reports in one unified platform.
            </p>
          </div>

          {/* Quick Links */}
          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#183B2B] dark:text-[#F8FAFC]">
              Quick Links
            </h3>
            <ul className="space-y-2 text-sm">
              <li>
                <a
                  href="#features"
                  onClick={(e) => scrollTo(e, 'features')}
                  className="hover:text-[#087A57] dark:hover:text-[#34D399] transition-colors"
                >
                  Features
                </a>
              </li>
              <li>
                <a
                  href="#modules"
                  onClick={(e) => scrollTo(e, 'modules')}
                  className="hover:text-[#087A57] dark:hover:text-[#34D399] transition-colors"
                >
                  Modules
                </a>
              </li>
              <li>
                <a
                  href="#benefits"
                  onClick={(e) => scrollTo(e, 'benefits')}
                  className="hover:text-[#087A57] dark:hover:text-[#34D399] transition-colors"
                >
                  Why ReGen
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onNavigateToLogin}
                  className="hover:text-[#087A57] dark:hover:text-[#34D399] transition-colors font-semibold text-[#087A57] dark:text-[#34D399] cursor-pointer"
                >
                  Get Started
                </button>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div className="md:col-span-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#183B2B] dark:text-[#F8FAFC]">
              Contact
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#087A57] dark:text-[#34D399] shrink-0" />
                <a
                  href="mailto:support@krishub.in"
                  className="hover:text-[#087A57] dark:hover:text-[#34D399] transition-colors"
                >
                  support@krishub.in
                </a>
              </li>
              <li className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#087A57] dark:text-[#34D399] shrink-0" />
                <a
                  href="https://regen.krishub.in"
                  className="hover:text-[#087A57] dark:hover:text-[#34D399] transition-colors"
                >
                  https://regen.krishub.in
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-[#D5E5D7] dark:border-[#243B47] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#526B5E] dark:text-[#B8C9D4]">
          <p>&copy; {new Date().getFullYear()} ReGen &bull; Powered by Krishub. All rights reserved.</p>
          <p>Workforce &amp; Office Management Platform</p>
        </div>
      </div>
    </footer>
  );
}
