'use client';

import { useTheme } from 'next-themes';
import { Toaster as Sonner } from 'sonner';

const Toaster = ({ ...props }) => {
    const { theme = 'system' } = useTheme();

    return (
        <Sonner
            theme={theme}
            richColors
            className="toaster group"
            style={{
                '--normal-bg': 'oklch(var(--popover))',
                '--normal-text': 'oklch(var(--popover-foreground))',
                '--normal-border': 'oklch(var(--border))',
            }}
            toastOptions={{
                classNames: {
                    toast: 'rounded-xl border shadow-lg font-medium',
                    error: '!bg-rose-50 !text-rose-900 !border-rose-200 dark:!bg-rose-950 dark:!text-rose-100 dark:!border-rose-800',
                    success: '!bg-emerald-50 !text-emerald-900 !border-emerald-200 dark:!bg-emerald-950 dark:!text-emerald-100 dark:!border-emerald-800',
                    warning: '!bg-amber-50 !text-amber-900 !border-amber-200 dark:!bg-amber-950 dark:!text-amber-100 dark:!border-amber-800',
                    info: '!bg-sky-50 !text-sky-900 !border-sky-200 dark:!bg-sky-950 dark:!text-sky-100 dark:!border-sky-800',
                },
            }}
            duration={4000}
            closeButton={true}
            {...props}
        />
    );
};

export { Toaster };
