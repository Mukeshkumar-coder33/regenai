import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function CTASection({ onNavigateToLogin }) {
  return (
    <section className="bg-white dark:bg-[#0F1F29] py-12 sm:py-16 transition-colors duration-200">
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="mx-auto max-w-3xl rounded-2xl bg-gradient-to-br from-[#065F46] via-[#087A57] to-[#0D9488] px-6 py-9 sm:px-10 sm:py-11 text-center text-white shadow-xl">
          <h2 className="text-[clamp(1.4rem,2.2vw,2.1rem)] font-extrabold tracking-tight !text-white leading-snug">
            Ready to Transform the Way Your Workplace Works?
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-sm sm:text-base !text-emerald-50 leading-relaxed">
            Bring your workforce and daily business operations together with ReGen.
          </p>
          <div className="mt-6 flex justify-center">
            <Button
              type="button"
              onClick={onNavigateToLogin}
              className="h-11 px-7 rounded-xl bg-white text-[#087A57] hover:bg-[#F0F6F0] text-sm sm:text-base font-bold shadow-md transition-all hover:-translate-y-0.5 flex items-center gap-2 cursor-pointer"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
