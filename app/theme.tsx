"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DARK_QUERY, parseTheme, THEME_KEY, type ColorScheme, type ThemeMode } from "@/lib/theme";
import { useLanguage } from "./language-provider";

type Appearance = { mode: ThemeMode; resolved: ColorScheme; choose: (mode: ThemeMode) => void };
const ThemeContext = createContext<Appearance | null>(null);

function readMode(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  try { return parseTheme(localStorage.getItem(THEME_KEY)); } catch { return "dark"; }
}

function subscribeToScheme(notify: () => void) {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}
function readScheme(): ColorScheme {
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, choose] = useState(readMode);
  const system = useSyncExternalStore(subscribeToScheme, readScheme, () => null);
  // Use the server's icon until hydration, without overwriting the early palette.
  const mode = system === null ? "dark" : preference;
  const resolved = mode === "system" ? system ?? "dark" : mode;

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === THEME_KEY || event.key === null) choose(parseTheme(event.newValue));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useLayoutEffect(() => {
    if (system === null) return;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.classList.toggle("dark", resolved === "dark");
  }, [system, resolved]);

  return <ThemeContext.Provider value={{ mode, resolved, choose }}>{children}</ThemeContext.Provider>;
}

function useAppearance() {
  const appearance = useContext(ThemeContext);
  if (!appearance) throw new Error("ThemeProvider is required");
  return appearance;
}

export function useResolvedTheme() {
  return useAppearance().resolved;
}

const choices = [
  { value: "dark", label: "深色", icon: Moon },
  { value: "light", label: "浅色", icon: Sun },
  { value: "system", label: "跟随系统", icon: Monitor },
] as const;

export function ThemeSwitch() {
  const { t } = useLanguage();
  const description = useId();
  const { mode, choose } = useAppearance();
  const { icon: Icon, label } = choices.find(entry => entry.value === mode)!;
  const select = (value: string) => {
    const choice = choices.find(entry => entry.value === value);
    if (!choice) return;
    choose(choice.value);
    try { localStorage.setItem(THEME_KEY, JSON.stringify(choice.value)); }
    catch { toast.warning(t("浏览器无法保存本机数据，关闭页面后设置可能丢失。")); }
  };
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button type="button" className="icon-button theme-switch" aria-label={t("切换主题")}
        aria-describedby={description} title={`${t("切换主题")} · ${t(label)}`}>
        <span className="sr-only" id={description}>{t(label)}</span>
        <Icon size={19} aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent className="theme-menu" align="end" sideOffset={8} aria-label={t("外观")}>
      <DropdownMenuLabel className="theme-label">{t("外观")}</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={mode} onValueChange={select}>
        {choices.map(({ value, label, icon: Glyph }) =>
          <DropdownMenuRadioItem key={value} value={value} className="theme-option">
            <Glyph size={17} aria-hidden="true" />{t(label)}
          </DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </DropdownMenuContent>
  </DropdownMenu>;
}
