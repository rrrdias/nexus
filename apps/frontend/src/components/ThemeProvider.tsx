"use client"

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"
import {
  type ResolvedTheme,
  THEME_STORAGE_KEY,
  type ThemePreference,
  computeQuickTogglePreference,
  getMetaColorSchemeContent,
  parseStoredTheme,
  resolveTheme,
} from "@/lib/theme-utils"

interface ThemeContextValue {
  preference: ThemePreference
  resolvedTheme: ResolvedTheme
  systemTheme: ResolvedTheme
  mounted: boolean
  setTheme: (next: ThemePreference) => void
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function readStoredPreference(): ThemePreference {
  try {
    return parseStoredTheme(window.localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    return "system"
  }
}

function writeStoredPreference(next: ThemePreference) {
  try {
    if (next === "system") {
      window.localStorage.removeItem(THEME_STORAGE_KEY)
    } else {
      window.localStorage.setItem(THEME_STORAGE_KEY, next)
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || !window.matchMedia) {
    return "light"
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light"
}

function applyThemeToDom(
  preference: ThemePreference,
  systemTheme: ResolvedTheme,
) {
  const resolved = resolveTheme(preference, systemTheme)
  let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')
  if (!meta) {
    meta = document.createElement("meta")
    meta.name = "color-scheme"
    document.head.appendChild(meta)
  }
  meta.content = getMetaColorSchemeContent(preference)
  document.documentElement.classList.toggle("dark", resolved === "dark")
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>("system")
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>("light")
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    const initialPref = readStoredPreference()
    const initialSystem = getSystemTheme()
    setPreference(initialPref)
    setSystemTheme(initialSystem)
    setMounted(true)
    applyThemeToDom(initialPref, initialSystem)

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)")
    const handleMediaChange = (event: MediaQueryListEvent) => {
      const nextSystem: ResolvedTheme = event.matches ? "dark" : "light"
      setSystemTheme(nextSystem)
      const currentPref = readStoredPreference()
      applyThemeToDom(currentPref, nextSystem)
    }

    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", handleMediaChange)
    } else if (typeof mediaQuery.addListener === "function") {
      mediaQuery.addListener(handleMediaChange)
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) {
        const nextPref = readStoredPreference()
        const currentSystem = getSystemTheme()
        setPreference(nextPref)
        setSystemTheme(currentSystem)
        applyThemeToDom(nextPref, currentSystem)
      }
    }
    window.addEventListener("storage", handleStorage)

    return () => {
      if (typeof mediaQuery.removeEventListener === "function") {
        mediaQuery.removeEventListener("change", handleMediaChange)
      } else if (typeof mediaQuery.removeListener === "function") {
        mediaQuery.removeListener(handleMediaChange)
      }
      window.removeEventListener("storage", handleStorage)
    }
  }, [])

  const resolvedTheme = useMemo(
    () => resolveTheme(preference, systemTheme),
    [preference, systemTheme],
  )

  const setTheme = useCallback(
    (next: ThemePreference) => {
      const currentSystem = getSystemTheme()
      setPreference(next)
      setSystemTheme(currentSystem)
      writeStoredPreference(next)
      applyThemeToDom(next, currentSystem)
    },
    [],
  )

  const toggleTheme = useCallback(() => {
    const currentSystem = getSystemTheme()
    const currentResolved = resolveTheme(preference, currentSystem)
    const next = computeQuickTogglePreference(currentResolved, currentSystem)
    setTheme(next)
  }, [preference, setTheme])

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolvedTheme,
      systemTheme,
      mounted,
      setTheme,
      toggleTheme,
    }),
    [preference, resolvedTheme, systemTheme, mounted, setTheme, toggleTheme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    throw new Error("useTheme deve ser usado dentro de ThemeProvider")
  }
  return ctx
}
