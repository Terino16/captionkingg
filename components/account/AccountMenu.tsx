"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useClerk, useUser } from "@clerk/nextjs";
import { Coins, LogOut, Sparkles, UserRound } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AccountAvatar } from "@/components/account/AccountAvatar";
import { useEntitlements } from "@/components/billing/BillingProvider";
import { formatCredits, PLANS } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

export function AccountMenu() {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const { plan, credits, loading } = useEntitlements();
  const pathname = usePathname();
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const open = mounted && openPath === pathname;

  useEffect(() => {
    if (!mounted) {
      return;
    }
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpenPath(null);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenPath(null);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [mounted]);

  useEffect(() => {
    if (!mounted || open) {
      return;
    }
    const id = window.setTimeout(() => setMounted(false), 200);
    return () => window.clearTimeout(id);
  }, [mounted, open]);

  if (!isLoaded || !isSignedIn || !user) {
    return null;
  }

  const name = user.fullName || user.username || "Account";
  const email = user.primaryEmailAddress?.emailAddress ?? "";
  const creditLabel =
    loading && credits === null ? "…" : formatCredits(credits ?? 0);

  function toggle() {
    if (open) {
      setOpenPath(null);
      return;
    }
    setMounted(true);
    setOpenPath(pathname);
  }

  async function logOut() {
    setSigningOut(true);
    try {
      await signOut({ redirectUrl: "/" });
    } catch {
      setSigningOut(false);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className={cn(
          "inline-flex size-8 items-center justify-center rounded-full ring-2 ring-transparent transition-[transform,box-shadow] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-105 focus-visible:outline-none focus-visible:ring-ring",
          open && "scale-105 ring-foreground/15",
        )}
        aria-label="Account menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={toggle}
      >
        <AccountAvatar src={user.imageUrl} name={name} className="size-8 text-[11px]" />
      </button>
      {mounted ? (
        <div
          id={menuId}
          role="dialog"
          aria-label="Account"
          data-state={open ? "open" : "closed"}
          className={cn(
            "account-menu-panel absolute right-0 top-[calc(100%+10px)] z-50 w-[min(18.5rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-[0_18px_50px_-18px_rgba(0,0,0,0.45)]",
            !open && "pointer-events-none",
          )}
          onAnimationEnd={(event) => {
            if (event.target !== event.currentTarget || open) {
              return;
            }
            setMounted(false);
          }}
        >
          <div className="account-menu-item flex items-center gap-3 px-3.5 pb-2 pt-3.5" style={{ animationDelay: "30ms" }}>
            <AccountAvatar src={user.imageUrl} name={name} className="size-10 text-sm" />
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{name}</div>
              {email ? (
                <div className="truncate text-xs text-muted-foreground">{email}</div>
              ) : null}
              <div className="text-xs text-muted-foreground">{PLANS[plan].name}</div>
            </div>
          </div>

          <Link
            href="/profile"
            className="account-menu-item mx-2 mb-2 flex items-center justify-between gap-3 rounded-xl bg-muted px-3 py-2.5 transition-colors hover:bg-muted/70"
            style={{ animationDelay: "70ms" }}
            onClick={() => setOpenPath(null)}
          >
            <span className="flex items-center gap-2 text-sm">
              <Coins className="size-4" aria-hidden="true" />
              Credits left
            </span>
            <span className="text-sm font-semibold tabular-nums">{creditLabel}</span>
          </Link>

          <div className="flex flex-col p-1.5 pt-0">
            <MenuLink
              href="/profile"
              current={pathname === "/profile"}
              icon={<UserRound className="size-4" aria-hidden="true" />}
              label="Profile"
              delay="110ms"
              onNavigate={() => setOpenPath(null)}
            />
            <MenuLink
              href="/pricing#credit-pack"
              icon={<Coins className="size-4" aria-hidden="true" />}
              label="Buy credits"
              delay="150ms"
              onNavigate={() => setOpenPath(null)}
            />
            <MenuLink
              href="/pricing"
              icon={<Sparkles className="size-4" aria-hidden="true" />}
              label="Upgrade"
              delay="190ms"
              onNavigate={() => setOpenPath(null)}
            />
            <button
              type="button"
              className="account-menu-item mt-1 flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-60"
              style={{ animationDelay: "230ms" }}
              disabled={signingOut}
              onClick={() => void logOut()}
            >
              <LogOut className="size-4" aria-hidden="true" />
              {signingOut ? "Logging out" : "Log out"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function MenuLink({
  href,
  label,
  icon,
  delay,
  current,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  delay: string;
  current?: boolean;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className="account-menu-item flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm transition-colors hover:bg-muted"
      style={{ animationDelay: delay }}
      onClick={onNavigate}
    >
      {icon}
      {label}
    </Link>
  );
}
