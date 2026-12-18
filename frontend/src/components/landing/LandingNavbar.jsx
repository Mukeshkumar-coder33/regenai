import { useState, useEffect } from 'react';
import { Menu, X, ArrowRight, Sun, Moon } from 'lucide-react';
import { Button } from '@/components/ui/button';

const NAV_LINKS = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'features', label: 'Features', href: '#features' },
  { id: 'modules', label: 'Modules', href: '#modules' },
  { id: 'benefits', label: 'Benefits', href: '#benefits' },
  { id: 'about', label: 'About', href: '#about' },
  { id: 'contact', label: 'Contact', href: '#contact' },
];

export default function LandingNavbar({
  onNavigateToLogin,
  theme,
  onToggleTheme,
  activeSection = 'home',
  onSelectSection,
}) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleSectionClick = (e, link) => {
    e.preventDefault();
    setMobileOpen(false);
    if (onSelectSection) onSelectSection(link.id);
    const target = document.getElementById(link.id);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const isDark = theme === 'dark';

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 w-full transition-all duration-200 bg-gradient-to-r from-[#E2F0E5]/95 via-[#EAF4EC]/95 to-[#DFEEE2]/95 dark:from-[#071117]/95 dark:via-[#071117]/95 dark:to-[#071117]/95 backdrop-blur-xl border-b-2 ${
        scrolled
          ? 'border-[#B6D4BC] dark:border-[#1E3542] shadow-md shadow-[#087A57]/8 dark:shadow-black/40'
          : 'border-[#C5DEC9] dark:border-[#162934]/70'
      }`}
    >
      <div className="flex h-20 w-full items-center justify-between px-4 sm:px-6 lg:px-10 xl:px-12">
        {/* Left: ReGen Logo & Branding */}
        <a
          href="#home"
          onClick={(e) => handleSectionClick(e, { id: 'home', href: '#home' })}
          className="flex items-center gap-3 shrink-0 focus:outline-none group"
        >
          <img
            src="/regen-emblem.svg"
            alt="ReGen Logo"
            className="h-9 w-9 rounded-xl object-contain shadow-sm transition-transform duration-200 group-hover:scale-105"
          />
          <div className="flex flex-col leading-none">
            <span className="text-lg font-extrabold tracking-tight text-[#183B2B] dark:text-[#F8FAFC]">
              ReGen
            </span>
            <span className="text-[10px] font-semibold tracking-wider uppercase text-[#087A57] dark:text-[#34D399]">
              Workforce Suite
            </span>
          </div>
        </a>

        {/* Center: Clean SaaS Navigation */}
        <nav
          aria-label="Primary"
          className="hidden lg:flex items-center gap-1 xl:gap-1.5"
        >
          {NAV_LINKS.map((link) => {
            const isActive = activeSection === link.id;
            return (
              <a
                key={link.id}
                href={link.href}
                onClick={(e) => handleSectionClick(e, link)}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition-all duration-150 border ${
                  isActive
                    ? 'bg-white/85 dark:bg-[#10B981]/15 text-[#087A57] dark:text-[#34D399] border-[#9CC6A6] dark:border-[#10B981]/30 font-semibold shadow-2xs'
                    : 'border-transparent text-[#183B2B] dark:text-[#CBD5E1] hover:text-[#087A57] dark:hover:text-[#F8FAFC] hover:bg-white/55 dark:hover:bg-[#132631]'
                }`}
              >
                {link.label}
              </a>
            );
          })}
        </nav>

        {/* Right: Theme Switcher + Get Started */}
        <div className="hidden lg:flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#CBE0CF] dark:border-[#243B47] bg-[#F5FAF6] dark:bg-[#11222C] px-3.5 text-xs font-semibold text-[#183B2B] dark:text-[#E2E8F0] hover:bg-[#DDF1E2] dark:hover:bg-[#18303E] transition-colors cursor-pointer"
          >
            {isDark ? (
              <>
                <Sun className="w-4 h-4 text-amber-400" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[#087A57]" />
                <span>Dark</span>
              </>
            )}
          </button>

          <Button
            type="button"
            onClick={onNavigateToLogin}
            className="bg-gradient-to-r from-[#087A57] to-[#0D9488] hover:from-[#066346] hover:to-[#0F766E] dark:from-[#10B981] dark:to-[#14B8A6] dark:hover:from-[#059669] dark:hover:to-[#0D9488] text-white dark:text-[#041F17] text-sm font-bold rounded-xl px-5 h-10 shadow-lg shadow-[#087A57]/20 dark:shadow-[#10B981]/20 transition-all hover:-translate-y-0.5 flex items-center gap-1.5 cursor-pointer"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>

        {/* Mobile: Theme Switcher + Hamburger */}
        <div className="flex lg:hidden items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBE0CF] dark:border-[#243B47] bg-[#F5FAF6] dark:bg-[#11222C] text-[#183B2B] dark:text-[#F8FAFC] transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-[#087A57]" />}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex items-center justify-center rounded-xl p-2 text-[#183B2B] dark:text-[#F8FAFC] hover:bg-[#E8F1E8] dark:hover:bg-[#162B37] transition-colors cursor-pointer"
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-[#C5DEC9] dark:border-[#1E3542] bg-[#E5F2E8] dark:bg-[#071117] px-4 py-4 shadow-2xl">
          <nav className="flex flex-col space-y-1">
            {NAV_LINKS.map((link) => {
              const isActive = activeSection === link.id;
              return (
                <a
                  key={link.id}
                  href={link.href}
                  onClick={(e) => handleSectionClick(e, link)}
                  className={`px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#DDF1E2] dark:bg-[#10B981]/15 text-[#087A57] dark:text-[#34D399] font-semibold'
                      : 'text-[#183B2B] dark:text-[#E2E8F0] hover:bg-[#DDF1E2]/70 dark:hover:bg-[#132631]'
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
          </nav>
          <div className="mt-4 pt-4 border-t border-[#E8F1E8] dark:border-[#1E3542]">
            <Button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onNavigateToLogin();
              }}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-[#087A57] to-[#0D9488] dark:from-[#10B981] dark:to-[#14B8A6] text-white dark:text-[#041F17] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}
