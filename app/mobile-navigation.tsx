"use client";

import { useEffect, useState } from "react";
import { ArrowLeftRight, Bell, ChartNoAxesCombined, LayoutGrid, Star } from "lucide-react";
import { useLanguage } from "./language-provider";

type Destination = "main" | "converter" | "history" | "rates";
type Props = {
  watching: boolean;
  alertCount: number;
  alertsOpen: boolean;
  onWatchlist: () => void;
  onAlerts: () => void;
};

// Navigation stays within this page. Its URL fragment may contain a shared query.
function goTo(id: Destination) {
  const section = document.getElementById(id);
  if (!section) return;
  const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
  if (id === "main") window.scrollTo({ top: 0, behavior });
  else section.scrollIntoView({ block: "start", behavior });
}

export function MobileNavigation({ watching, alertCount, alertsOpen, onAlerts, onWatchlist }: Props) {
  const { t } = useLanguage();
  const [current, setCurrent] = useState<Destination>("main");

  useEffect(() => {
    const narrow = matchMedia("(max-width: 820px)");
    const sections = ["history", "converter", "rates"] as const;
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!narrow.matches) return;
      const threshold = Math.min(160, window.innerHeight * 0.26);
      let active: Destination = "main";
      for (const id of sections) {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= threshold) active = id;
      }
      // A short watchlist may reach the bottom before its heading reaches the top.
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) active = "rates";
      setCurrent(active);
    };
    const schedule = () => {
      if (!frame && narrow.matches) frame = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(schedule);
    const main = document.getElementById("main");
    if (main) observer.observe(main);
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    narrow.addEventListener("change", schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      narrow.removeEventListener("change", schedule);
    };
  }, []);

  const items = [
    { id: "main", label: t("首页"), icon: LayoutGrid },
    { id: "converter", label: t("换算"), icon: ArrowLeftRight },
    { id: "history", label: t("走势"), icon: ChartNoAxesCombined },
    { id: "rates", label: t("自选"), icon: Star },
  ] as const;

  return <nav className="mobile-nav" aria-label={t("移动导航")}>
    {items.map(({ id, label, icon: Icon }) => (
      <button key={id} type="button" aria-controls={id}
        aria-current={!alertsOpen && current === id && (id !== "rates" || watching) ? "location" : undefined}
        onClick={() => {
          if (id === "rates") onWatchlist();
          requestAnimationFrame(() => goTo(id));
        }}>
        <Icon size={21} aria-hidden="true" />
        <span>{label}</span>
      </button>
    ))}
    <button type="button" aria-haspopup="dialog" aria-expanded={alertsOpen}
      aria-label={t("打开汇率提醒，{count} 条待触发", { count: alertCount })} onClick={onAlerts}>
      <Bell size={21} aria-hidden="true" />
      <span>{t("提醒")}</span>
      {alertCount > 0 && <span className="mobile-count" aria-hidden="true">{alertCount}</span>}
    </button>
  </nav>;
}
