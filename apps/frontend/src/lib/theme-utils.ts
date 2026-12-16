export const THEME_STORAGE_KEY = "color-scheme"

export type ThemePreference = "system" | "light" | "dark"
export type ResolvedTheme = "light" | "dark"

export function parseStoredTheme(raw: string | null | undefined): ThemePreference {
  if (raw === "light" || raw === "dark") {
    return raw
  }
  return "system"
}

export function resolveTheme(
  preference: ThemePreference,
  systemTheme: ResolvedTheme,
): ResolvedTheme {
  return preference === "system" ? systemTheme : preference
}

export function getMetaColorSchemeContent(
  preference: ThemePreference,
): "light dark" | "light" | "dark" {
  return preference === "system" ? "light dark" : preference
}

/**
 * MWG 2-state toggle rule: toggling toward the OS preference removes the
 * explicit override ("system") instead of pinning the current value.
 */
export function computeQuickTogglePreference(
  resolvedTheme: ResolvedTheme,
  systemTheme: ResolvedTheme,
): ThemePreference {
  const target: ResolvedTheme = resolvedTheme === "dark" ? "light" : "dark"
  return target === systemTheme ? "system" : target
}

export const THEME_INIT_SCRIPT = `(function(){try{var k="${THEME_STORAGE_KEY}";var s=localStorage.getItem(k);var p=(s==="light"||s==="dark")?s:"system";var m=document.querySelector('meta[name="color-scheme"]');if(m){m.setAttribute("content",p==="system"?"light dark":p);}var d=p==="dark"||(p==="system"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",Boolean(d));}catch(e){}})();`
