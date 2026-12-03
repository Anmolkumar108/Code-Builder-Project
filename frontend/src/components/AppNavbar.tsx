"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BellRing,
  Home,
  ShoppingBag,
  Sprout,
  MessageSquare,
  LogIn,
  LogOut,
  ShieldCheck,
  Layers,
  PackageCheck,
  Truck,
} from "lucide-react";
import { useT } from "@/i18n/LanguageContext";
import {
  clearAuthSession,
  fetchFarmerPoolOffers,
  fetchMe,
  getStoredToken,
  getStoredUser,
  resolveMediaUrl,
  saveAuthSession,
} from "@/lib/api";
import type { UserMe } from "@/lib/types";
import { LanguageSwitcher } from "./LanguageSwitcher";

export function AppNavbar() {
  const { t } = useT();
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<UserMe | null>(null);
  const [pendingPoolOffersCount, setPendingPoolOffersCount] = useState(0);

  useEffect(() => {
    const syncPoolOffers = async () => {
      if (!getStoredToken()) {
        setPendingPoolOffersCount(0);
        return;
      }
      try {
        const offers = await fetchFarmerPoolOffers();
        setPendingPoolOffersCount(offers.filter((o) => o.status === "pending").length);
      } catch {
        // silent background check
      }
    };

    const syncUser = () => {
      setUser(getStoredUser());
      void syncPoolOffers();
    };
    syncUser();

    const token = getStoredToken();
    if (token) {
      fetchMe()
        .then((me) => {
          saveAuthSession(token, me);
          setUser(me);
        })
        .catch(() => {});
    }

    const timer = setInterval(() => {
      void syncPoolOffers();
    }, 20000);

    window.addEventListener("kisansetu-auth-changed", syncUser);
    window.addEventListener("kisansetu-pool-offers-changed", syncUser);
    return () => {
      clearInterval(timer);
      window.removeEventListener("kisansetu-auth-changed", syncUser);
      window.removeEventListener("kisansetu-pool-offers-changed", syncUser);
    };
  }, [pathname]);

  const handleLogout = () => {
    clearAuthSession();
    setUser(null);
    router.push("/auth");
  };

  const navItems = [
    { href: "/", label: t("navDashboard"), icon: Home },
    { href: "/buy", label: t("navBuy"), icon: ShoppingBag },
    { href: "/sell", label: t("navSell"), icon: Sprout },
    { href: "/pool/new", label: t("navPool"), icon: Layers },
    { href: "/farmer/pools", label: t("navFarmerLots"), icon: PackageCheck },
    { href: "/freight", label: t("navFreight"), icon: Truck },
    { href: "/chats", label: t("navChats"), icon: MessageSquare },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-kisan-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Link href="/" className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-kisan-600 text-lg font-black text-white shadow-sm">
                🌾
              </div>
              <div className="hidden sm:block">
                <p className="text-base font-extrabold leading-tight text-kisan-900">
                  {t("appName")}
                </p>
                <p className="text-[11px] font-medium text-kisan-700">{t("tagline")}</p>
              </div>
            </Link>
          </div>

          <nav className="hidden items-center gap-1 md:flex">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                    active
                      ? "bg-kisan-600 text-white shadow-sm"
                      : "text-gray-700 hover:bg-kisan-50 hover:text-kisan-800"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {(item.href === "/" || item.href === "/farmer/pools") && pendingPoolOffersCount > 0 && (
                    <span className="ml-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                      {pendingPoolOffersCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />

            {user ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/"
                  className="flex items-center gap-2 rounded-xl border border-kisan-200 bg-kisan-50 px-2.5 py-1.5"
                >
                  {user.photo_url ? (
                    <img
                      src={resolveMediaUrl(user.photo_url)}
                      alt={user.name}
                      className="h-7 w-7 rounded-full object-cover"
                    />
                  ) : (
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-kisan-600 text-xs font-bold text-white">
                      {user.name.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="hidden max-w-[110px] truncate text-xs font-bold text-kisan-900 sm:inline">
                    {user.name}
                  </span>
                  {user.is_aadhaar_verified && (
                    <ShieldCheck className="h-4 w-4 text-kisan-600" />
                  )}
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  title={t("logout")}
                  className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-gray-200 px-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-100"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden lg:inline">{t("logout")}</span>
                </button>
              </div>
            ) : (
              <Link
                href="/auth"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-kisan-600 px-3.5 text-xs font-bold text-white shadow hover:bg-kisan-700 sm:text-sm"
              >
                <LogIn className="h-4 w-4" />
                <span>{t("navAuth")}</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Cross-page Live Pool Offer Alert Banner (shown when seller is on other tabs) */}
      {user && pendingPoolOffersCount > 0 && pathname !== "/" && pathname !== "/farmer/pools" && (
        <div className="border-b border-amber-300 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 px-3 py-2 text-white shadow-xs">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <div className="flex items-center gap-2">
              <BellRing className="h-4 w-4 animate-bounce" />
              <span>{t("navPoolAlertBanner", { count: pendingPoolOffersCount })}</span>
            </div>
            <Link
              href="/"
              className="rounded-lg bg-white px-3 py-1 text-[11px] font-extrabold text-amber-900 shadow-xs hover:bg-amber-50"
            >
              {t("reviewOnDashboardBtn")} →
            </Link>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-kisan-200 bg-white/95 backdrop-blur md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
          const showBadge = (item.href === "/" || item.href === "/farmer/pools") && pendingPoolOffersCount > 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                active ? "text-kisan-700" : "text-gray-500"
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? "text-kisan-600" : "text-gray-400"}`} />
              {showBadge && (
                <span className="absolute right-0.5 top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-black text-white">
                  {pendingPoolOffersCount}
                </span>
              )}
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

