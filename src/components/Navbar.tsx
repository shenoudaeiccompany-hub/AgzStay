import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  CalendarCheck2,
  CheckCheck,
  Globe,
  Heart,
  Home,
  LogIn,
  Menu,
  MessageSquareDot,
  PlusCircle,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  fetchMyNotifications,
  fetchMyProfile,
  getCurrentAuthUser,
  markAllNotificationsRead,
  markNotificationRead,
  onAuthStateChange,
} from '@/services/agzstayRepository';
import type {
  AuthUserSummary,
  NotificationType,
  RouteSection,
  UserNotificationRecord,
  UserProfile,
} from '@/types/chalet';
import { useLanguage } from '@/utils/useLanguage';

interface NavbarProps {
  activeSection: RouteSection;
  favoritesCount: number;
  favoritesOnly: boolean;
  onNavigate: (section: RouteSection) => void;
  onBrowseProperties?: () => void;
  onToggleFavoritesOnly: () => void;
  onResetHome: () => void;
}

function getNotificationBadgeLabel(type: NotificationType, lang: 'ar' | 'en'): string {
  switch (type) {
    case 'inquiry':
      return lang === 'en' ? 'Inquiry' : 'استفسار عميل';
    case 'booking':
      return lang === 'en' ? 'Booking' : 'حجز';
    case 'subscription':
      return lang === 'en' ? 'Plan' : 'اشتراك';
    case 'verification':
      return lang === 'en' ? 'Verification' : 'توثيق';
    case 'report':
      return lang === 'en' ? 'Report' : 'بلاغ';
    default:
      return lang === 'en' ? 'Alert' : 'تنبيه';
  }
}

export function Navbar({
  activeSection,
  favoritesCount,
  favoritesOnly,
  onNavigate,
  onBrowseProperties,
  onToggleFavoritesOnly,
  onResetHome,
}: NavbarProps) {
  const { lang, toggleLang } = useLanguage();
  const isEn = lang === 'en';

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [notifications, setNotifications] = useState<UserNotificationRecord[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);

  const loadNotifications = useCallback(async () => {
    const res = await fetchMyNotifications();
    if (!res.error && res.data) {
      setNotifications(res.data);
    }
  }, []);

  const loadProfile = useCallback(async () => {
    const res = await fetchMyProfile();
    if (!res.error) {
      setProfile(res.data ?? null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const user = await getCurrentAuthUser();
      if (!active) return;
      setAuthUser(user);
      if (user) {
        await Promise.all([loadNotifications(), loadProfile()]);
      } else {
        setProfile(null);
      }
    };
    void init();

    const unsubscribe = onAuthStateChange((user) => {
      setAuthUser(user);
      if (user) {
        void loadNotifications();
        void loadProfile();
      } else {
        setProfile(null);
        setNotifications([]);
        setNotifOpen(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadNotifications, loadProfile]);

  useEffect(() => {
    if (!notifOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(event.target as Node)
      ) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleNavClick = (section: RouteSection) => {
    setMobileMenuOpen(false);
    setNotifOpen(false);
    if (section === 'home') {
      onResetHome();
    } else {
      onNavigate(section);
    }
  };

  const handleBrowseClick = () => {
    setMobileMenuOpen(false);
    setNotifOpen(false);
    if (onBrowseProperties) {
      onBrowseProperties();
    } else {
      onNavigate('home');
    }
  };

  const handleNotificationClick = async (item: UserNotificationRecord) => {
    if (!item.isRead) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      await markNotificationRead(item.id);
    }
    setNotifOpen(false);
    if (item.linkSection) {
      onNavigate(item.linkSection);
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await markAllNotificationsRead();
  };

  const navItems: {
    key: string;
    label: string;
    href: string;
    active: boolean;
    onClick: () => void;
    highlight?: boolean;
  }[] = [
    {
      key: 'home',
      label: isEn ? 'Home' : 'الرئيسية',
      href: '/',
      active: activeSection === 'home' && !favoritesOnly,
      onClick: () => handleNavClick('home'),
    },
    {
      key: 'browse',
      label: isEn ? 'Browse Units' : 'تصفح الوحدات',
      href: '/#listings-section',
      active: false,
      onClick: handleBrowseClick,
    },
    {
      key: 'owner',
      label: authUser
        ? isEn
          ? 'Advertiser Dashboard'
          : 'لوحة المعلن'
        : isEn
        ? 'Add Listing'
        : 'أضف وحدتك',
      href: '/owner',
      active: activeSection === 'owner',
      onClick: () => handleNavClick('owner'),
      highlight: !authUser,
    },
    {
      key: 'bookings',
      label: isEn ? 'My Bookings' : 'حجوزاتي',
      href: '/bookings',
      active: activeSection === 'bookings',
      onClick: () => handleNavClick('bookings'),
    },
    {
      key: 'pricing',
      label: isEn ? 'Packages' : 'الباقات',
      href: '/pricing',
      active: activeSection === 'pricing',
      onClick: () => handleNavClick('pricing'),
    },
  ];

  if (profile?.role === 'admin') {
    navItems.push({
      key: 'admin',
      label: isEn ? 'Admin' : 'الإدارة',
      href: '/admin',
      active: activeSection === 'admin',
      onClick: () => handleNavClick('admin'),
    });
  }

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-[#FAF9F6]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* AgzStay Brand */}
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          className="flex shrink-0 items-center gap-2.5 text-start transition hover:opacity-90 focus:outline-none"
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B3954] text-white shadow-xs">
            <Home className="h-5 w-5 text-[#D4A373]" />
          </div>
          <div className="flex flex-col">
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-bold tracking-tight text-[#0B3954] sm:text-xl">
                AgzStay
              </span>
              <span className="text-xs font-semibold text-[#D4A373]">إجازة ستاي</span>
            </div>
            <span className="hidden text-[11px] font-medium text-[#6B7280] lg:block">
              {isEn ? 'Coastal Stays & Direct Rentals' : 'مصايف وإيجار مباشر في مصر'}
            </span>
          </div>
        </button>

        {/* Single Clean Desktop Navigation */}
        <nav
          className="hidden items-center gap-1 md:flex"
          aria-label={isEn ? 'Main Navigation' : 'التنقل الرئيسي'}
        >
          {navItems.map((item) => (
            <a
              key={item.key}
              href={item.href}
              onClick={(e) => {
                e.preventDefault();
                item.onClick();
              }}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition lg:text-sm ${
                item.active
                  ? 'bg-[#0B3954] text-white shadow-xs'
                  : item.highlight
                  ? 'border border-[#D4A373]/70 bg-[#FAF6F0] text-[#0B3954] hover:border-[#D4A373] hover:bg-[#F5EFE4]'
                  : 'text-[#1F2937] hover:bg-white hover:text-[#0B3954]'
              }`}
            >
              {item.highlight && <PlusCircle className="h-3.5 w-3.5 text-[#D4A373]" />}
              <span>{item.label}</span>
            </a>
          ))}
        </nav>

        {/* Utility Controls: Auth, Notifications, Favorites, Language, Mobile Trigger */}
        <div className="flex items-center gap-2">
          {!authUser && (
            <button
              type="button"
              onClick={() => handleNavClick('owner')}
              className="hidden min-h-[40px] items-center gap-1.5 rounded-xl border border-stone-200/80 bg-white px-3 py-1.5 text-xs font-bold text-[#0B3954] shadow-2xs transition hover:border-[#0B3954] sm:inline-flex"
            >
              <LogIn className="h-3.5 w-3.5 text-[#D4A373]" />
              <span>{isEn ? 'Sign In' : 'تسجيل الدخول'}</span>
            </button>
          )}

          {authUser && (
            <div ref={notifContainerRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) void loadNotifications();
                }}
                aria-label={isEn ? 'Notifications' : 'الإشعارات'}
                aria-expanded={notifOpen}
                className={`relative flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                  notifOpen
                    ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#0B3954]'
                    : 'border-stone-200/80 bg-white text-[#0B3954] shadow-2xs hover:border-stone-300'
                }`}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -left-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  className={`absolute mt-2 w-80 max-w-[90vw] overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-xl ${
                    isEn ? 'right-0' : 'left-0'
                  }`}
                  role="region"
                  aria-label={isEn ? 'Notifications List' : 'قائمة الإشعارات'}
                >
                  <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
                    <span className="text-xs font-bold text-[#0B3954]">
                      {isEn
                        ? `Notifications (${unreadCount} unread)`
                        : `الإشعارات (${unreadCount.toLocaleString('ar-EG')} غير مقروء)`}
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleMarkAllRead()}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:underline"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Mark all read' : 'تحديد الكل كمقروء'}</span>
                      </button>
                    )}
                  </div>

                  {notifications.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-[#6B7280]">
                      {isEn ? 'No new notifications.' : 'لا توجد إشعارات جديدة لحسابك حالياً.'}
                    </div>
                  ) : (
                    <ul className="max-h-80 divide-y divide-stone-100 overflow-y-auto">
                      {notifications.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => void handleNotificationClick(item)}
                            className={`w-full px-4 py-3 text-start transition hover:bg-[#FAF9F6] ${
                              item.isRead ? 'bg-white' : 'bg-[#FAF6F0]/70'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B3954]">
                                {item.type === 'inquiry' ? (
                                  <MessageSquareDot className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                                ) : item.type === 'booking' ? (
                                  <CalendarCheck2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                ) : (
                                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#D4A373]" />
                                )}
                                <span>{item.title}</span>
                              </span>
                              <div className="flex items-center gap-1.5">
                                {(item.type === 'inquiry' || item.type === 'booking') && (
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                                      item.type === 'inquiry'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                  >
                                    {getNotificationBadgeLabel(item.type, lang)}
                                  </span>
                                )}
                                {!item.isRead && (
                                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#D4A373]" />
                                )}
                              </div>
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#6B7280]">
                              {item.body}
                            </p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onNavigate('home');
              onToggleFavoritesOnly();
            }}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              favoritesOnly && activeSection === 'home'
                ? 'border-[#D4A373] bg-[#D4A373]/15 text-[#0B3954]'
                : 'border-stone-200/80 bg-white text-[#1F2937] shadow-2xs hover:border-stone-300'
            }`}
            aria-label={isEn ? 'Favorites' : 'المفضلة'}
          >
            <Heart
              className={`h-4 w-4 ${
                favoritesOnly ? 'fill-[#D4A373] text-[#D4A373]' : 'text-[#6B7280]'
              }`}
            />
            <span className="hidden lg:inline">{isEn ? 'Saved' : 'المفضلة'}</span>
            {favoritesCount > 0 && (
              <span className="rounded-full bg-[#FAF9F6] px-1.5 py-0.5 text-[11px] font-bold text-[#0B3954]">
                {favoritesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleLang}
            data-testid="language-switcher-btn"
            aria-label={isEn ? 'Switch to Arabic' : 'التبديل إلى الإنجليزية'}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-stone-200/80 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B3954] shadow-2xs transition hover:border-[#D4A373]"
          >
            <Globe className="h-3.5 w-3.5 text-[#D4A373]" />
            <span>{isEn ? 'عربي' : 'EN'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={isEn ? 'Open Menu' : 'فتح القائمة'}
            aria-expanded={mobileMenuOpen}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200/80 bg-white text-[#0B3954] shadow-2xs transition hover:bg-stone-50 md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          className="border-t border-stone-200/80 bg-white/95 px-4 py-3 backdrop-blur-md md:hidden"
          aria-label={isEn ? 'Mobile Menu' : 'قائمة الجوال'}
        >
          <div className="flex flex-col gap-1.5">
            {navItems.map((item) => (
              <a
                key={item.key}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  item.onClick();
                }}
                className={`flex min-h-[44px] items-center rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                  item.active
                    ? 'bg-[#0B3954] text-white'
                    : 'text-[#1F2937] hover:bg-[#FAF9F6]'
                }`}
              >
                {item.label}
              </a>
            ))}
            {!authUser && (
              <button
                type="button"
                onClick={() => handleNavClick('owner')}
                className="mt-1 flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#0B3954]/20 bg-[#FAF6F0] px-4 py-2.5 text-sm font-bold text-[#0B3954]"
              >
                <LogIn className="h-4 w-4 text-[#D4A373]" />
                <span>{isEn ? 'Sign In / Register' : 'تسجيل الدخول / حساب جديد'}</span>
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
