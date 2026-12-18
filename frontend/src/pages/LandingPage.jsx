import { useState, useEffect, useRef } from 'react';
import { ArrowUp } from 'lucide-react';
import LandingNavbar from '../components/landing/LandingNavbar';
import HeroSection from '../components/landing/HeroSection';
import FeaturesSection from '../components/landing/FeaturesSection';
import ModulesSection from '../components/landing/ModulesSection';
import BenefitsSection from '../components/landing/BenefitsSection';
import PlatformSection from '../components/landing/PlatformSection';
import LandingFooter from '../components/landing/LandingFooter';

const LANDING_THEME_KEY = 'regen_landing_theme';
const SECTION_IDS = ['home', 'features', 'modules', 'benefits', 'about', 'contact'];

export default function LandingPage({
  onNavigateToLogin,
  theme: controlledTheme,
  onToggleTheme: controlledToggleTheme,
}) {
  const [internalTheme, setInternalTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = localStorage.getItem(LANDING_THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'dark';
  });
  const theme = controlledTheme || internalTheme;
  const [activeSection, setActiveSection] = useState('home');
  const [showScrollTop, setShowScrollTop] = useState(false);
  const clickLockUntilRef = useRef(0);

  const handleSelectSection = (id) => {
    clickLockUntilRef.current = Date.now() + 750;
    setActiveSection(id);
  };

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 420);
      if (Date.now() < clickLockUntilRef.current) return;
      const nearBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 40;
      if (nearBottom) {
        setActiveSection('contact');
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (controlledTheme) return;
    try {
      localStorage.setItem(LANDING_THEME_KEY, internalTheme);
    } catch {
      // ignore storage errors
    }
  }, [controlledTheme, internalTheme]);

  useEffect(() => {
    const elements = SECTION_IDS.map((id) => document.getElementById(id)).filter(Boolean);
    if (elements.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < clickLockUntilRef.current) return;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        }
      },
      {
        root: null,
        rootMargin: '-25% 0px -60% 0px',
        threshold: 0.05,
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const toggleTheme = () => {
    if (controlledToggleTheme) {
      controlledToggleTheme();
      return;
    }
    setInternalTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <div className={theme === 'dark' ? 'dark' : ''}>
      <div className="min-h-screen w-full overflow-x-clip bg-[#F2F8F3] dark:bg-[#0B171F] text-[#183B2B] dark:text-[#F8FAFC] antialiased transition-colors duration-200">
        <LandingNavbar
          onNavigateToLogin={onNavigateToLogin}
          theme={theme}
          onToggleTheme={toggleTheme}
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
        />
        <main className="pt-20">
          <HeroSection onNavigateToLogin={onNavigateToLogin} />
          <FeaturesSection />
          <ModulesSection />
          <BenefitsSection />
          <PlatformSection />
        </main>
        <LandingFooter onNavigateToLogin={onNavigateToLogin} />

        {showScrollTop && (
          <button
            type="button"
            onClick={() => {
              handleSelectSection('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-label="Scroll back to top"
            className="fixed bottom-6 right-6 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#D5E5D7] dark:border-[#2B4350] bg-white/95 dark:bg-[#132631]/95 text-[#087A57] dark:text-[#34D399] shadow-lg backdrop-blur-sm hover:scale-105 transition-all cursor-pointer"
          >
            <ArrowUp className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
}
