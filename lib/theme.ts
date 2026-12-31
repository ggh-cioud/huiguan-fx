export const THEME_KEY = "huiguan.theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";
export type ColorScheme = "dark" | "light";
export type ThemeMode = ColorScheme | "system";

export function parseTheme(raw: string | null): ThemeMode {
  try {
    const value: unknown = JSON.parse(raw ?? "null");
    if (value === "light" || value === "system") return value;
  } catch { /* Invalid settings use the existing dark default. */ }
  return "dark";
}

// Set the initial palette before rendering the page, even during slow hydration.
// Only static constants are interpolated. Stored data is never injected as markup.
export const themeInitScript = `(() => {
  try {
    const mode = JSON.parse(localStorage.getItem("${THEME_KEY}"));
    if (mode === "light" || (mode === "system" && !matchMedia("${DARK_QUERY}").matches)) {
      document.documentElement.dataset.theme = "light";
      document.documentElement.classList.remove("dark");
    }
  } catch {}
})();`;
