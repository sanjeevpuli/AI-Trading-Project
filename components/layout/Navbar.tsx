"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import UserMenu from "./UserMenu";
import MarketTicker from "./MarketTicker";
import { navSections } from "./Sidebar";
import { useTradingStore } from "@/lib/store/tradingStore";
import { useAuth } from "@/context/AuthContext";

const QUICK_SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "ADAUSDT", "XRPUSDT"];

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const setSelectedAsset = useTradingStore((s) => s.setSelectedAsset);
  const { logout } = useAuth();

  const allRoutes = navSections.flatMap((s) => s.items);
  const q = searchQuery.trim().toLowerCase();

  const matchedRoutes = q
    ? allRoutes.filter((r) => r.name.toLowerCase().includes(q) || r.path.toLowerCase().includes(q))
    : [];
  const matchedSymbols = q
    ? QUICK_SYMBOLS.filter((s) => s.toLowerCase().includes(q))
    : [];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (matchedSymbols.length > 0) {
      setSelectedAsset(matchedSymbols[0]);
      router.push("/trading");
      setSearchQuery("");
      setSearchFocused(false);
      return;
    }
    if (matchedRoutes.length > 0) {
      router.push(matchedRoutes[0].path);
      setSearchQuery("");
      setSearchFocused(false);
    }
  };

  return (
    <>
      <nav className="h-16 bg-zinc-950 border-b border-zinc-800 flex items-center justify-between px-4 lg:px-6 shrink-0 z-40">
        <div className="flex items-center gap-3 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            ☰
          </button>
          <Link href="/dashboard" className="text-lg font-bold text-zinc-100 flex items-center gap-2">
            <span className="text-blue-500">◆</span> Aegis AI
          </Link>
        </div>

        <div className="hidden lg:flex items-center gap-4 flex-1 min-w-0">
          <form onSubmit={handleSearchSubmit} className="relative w-72 xl:w-80 shrink-0">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              placeholder="Search symbols or pages..."
              className="w-full bg-zinc-900 border border-zinc-800 text-zinc-100 text-sm rounded-md pl-10 pr-4 py-2 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 placeholder:text-zinc-500"
            />
            <div className="absolute left-3 top-2.5 text-zinc-500 text-sm">🔍</div>

            {searchFocused && q.length > 0 && (matchedSymbols.length > 0 || matchedRoutes.length > 0) && (
              <div className="absolute left-0 right-0 mt-1.5 bg-zinc-900 border border-zinc-800 rounded-lg shadow-2xl py-1.5 z-50 max-h-72 overflow-y-auto">
                {matchedSymbols.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onMouseDown={() => {
                      setSelectedAsset(sym);
                      router.push("/trading");
                      setSearchQuery("");
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800 flex items-center justify-between"
                  >
                    <span className="font-semibold">{sym}</span>
                    <span className="text-zinc-500">Trade →</span>
                  </button>
                ))}
                {matchedRoutes.map((route) => (
                  <button
                    key={route.path}
                    type="button"
                    onMouseDown={() => {
                      router.push(route.path);
                      setSearchQuery("");
                    }}
                    className="w-full text-left px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2"
                  >
                    <span>{route.icon}</span>
                    <span className="font-medium">{route.name}</span>
                  </button>
                ))}
              </div>
            )}
          </form>

          <div className="flex-1 flex justify-center min-w-0 overflow-hidden">
            <MarketTicker />
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[10px] font-semibold tracking-wide uppercase">
            Simulation Mode
          </span>
          <Link
            href="/notifications"
            aria-label="Notifications"
            className="text-zinc-400 hover:text-zinc-100 p-2 block rounded-lg hover:bg-zinc-900 transition-colors"
          >
            🔔
          </Link>
          <UserMenu />
        </div>
      </nav>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-zinc-950 border-r border-zinc-800 h-full flex flex-col z-10">
            <div className="h-16 flex items-center justify-between px-5 border-b border-zinc-800">
              <span className="text-lg font-bold text-zinc-100 flex items-center gap-2">
                <span className="text-blue-500">◆</span> Aegis AI
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-zinc-400 hover:text-zinc-100"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
              {navSections.map((section) => (
                <div key={section.title} className="space-y-1.5">
                  <h3 className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider px-3">
                    {section.title}
                  </h3>
                  <nav className="space-y-1">
                    {section.items.map((item) => {
                      const isActive = pathname === item.path;
                      return (
                        <Link
                          key={item.path}
                          href={item.path}
                          onClick={() => setMobileOpen(false)}
                          className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                            isActive
                              ? "bg-blue-600/10 text-blue-400 border border-blue-500/20"
                              : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 border border-transparent"
                          }`}
                        >
                          <span>{item.icon}</span>
                          <span>{item.name}</span>
                        </Link>
                      );
                    })}
                  </nav>
                </div>
              ))}
            </div>
            <div className="p-4 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  logout();
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-rose-400 hover:bg-rose-500/10"
              >
                <span>🚪</span>
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
