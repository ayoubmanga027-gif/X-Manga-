import { Globe, LogIn, SlidersHorizontal, User } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { UserProfile } from '../types';

export type ActiveTab =
  | 'home'
  | 'library'
  | 'topRated'
  | 'bookmarks'
  | 'account'
  | 'terms'
  | 'admin';

interface NavbarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  userProfile: UserProfile | null;
  isAdmin: boolean;
  authLoading: boolean;
  onSignIn: () => void;
  onOpenSideDrawer: () => void;
}

export function Navbar({
  activeTab,
  onSelectTab,
  userProfile,
  isAdmin,
  authLoading,
  onSignIn,
  onOpenSideDrawer,
}: NavbarProps) {
  const { lang, t, updatePreferences } = useI18n();

  const navLinks: { id: ActiveTab; label: string }[] = [
    { id: 'home', label: t.nav.home },
    { id: 'library', label: t.nav.library },
    { id: 'topRated', label: t.nav.topRated },
    { id: 'terms', label: t.nav.terms },
  ];

  if (isAdmin) {
    navLinks.push({ id: 'admin', label: t.nav.admin });
  }

  return (
    <header className="sticky top-0 z-40 bg-[#09090B]/95 backdrop-blur-md border-b border-zinc-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-6">
        {/* Zone 1: Brand Wordmark + Half-Layer Side Drawer Trigger */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSideDrawer}
            title={t.nav.menuSettings}
            aria-label={t.nav.menuSettings}
            className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-200 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="hidden sm:inline">{t.nav.menuSettings}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="font-display text-xl font-extrabold tracking-tight text-white hover:text-rose-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            X-Manga
          </button>
        </div>

        {/* Zone 2: Clean Single-Line Text Navigation Links */}
        <nav className="hidden md:flex items-center gap-7" aria-label={t.nav.menuSettings}>
          {navLinks.map((link) => {
            const isActive = activeTab === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => onSelectTab(link.id)}
                className={`text-sm font-medium transition-colors whitespace-nowrap shrink-0 pb-0.5 border-b-2 cursor-pointer ${
                  isActive
                    ? 'text-white border-rose-500'
                    : 'text-zinc-400 border-transparent hover:text-zinc-100'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Quick Language Switch + Account/Sign-in */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => updatePreferences({ languagePref: lang === 'ar' ? 'en' : 'ar' })}
            title={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 min-h-[40px] rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-bold text-zinc-200 hover:text-white transition-colors cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-blue-400 shrink-0" />
            <span className="font-mono-num">{lang === 'ar' ? 'EN' : 'AR'}</span>
          </button>

          {userProfile ? (
            <button
              type="button"
              onClick={() => onSelectTab('account')}
              disabled={authLoading}
              title={`${t.nav.account} (${userProfile.displayName})`}
              className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'account'
                  ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-100'
              }`}
            >
              <User className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span className="max-w-[100px] truncate">{userProfile.displayName}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>{authLoading ? t.nav.signingIn : t.nav.signIn}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
