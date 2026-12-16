import assert from "node:assert/strict"
import {
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
  computeQuickTogglePreference,
  getMetaColorSchemeContent,
  parseStoredTheme,
  resolveTheme,
} from "./theme-utils"

function runThemeUtilsTests() {
  console.log("Starting tests for theme-utils...")

  // 1. parseStoredTheme
  assert.equal(parseStoredTheme("light"), "light")
  assert.equal(parseStoredTheme("dark"), "dark")
  assert.equal(parseStoredTheme(null), "system")
  assert.equal(parseStoredTheme(undefined), "system")
  assert.equal(parseStoredTheme(""), "system")
  assert.equal(parseStoredTheme("system"), "system")
  assert.equal(parseStoredTheme("invalid"), "system")

  // 2. resolveTheme
  assert.equal(resolveTheme("system", "light"), "light")
  assert.equal(resolveTheme("system", "dark"), "dark")
  assert.equal(resolveTheme("light", "light"), "light")
  assert.equal(resolveTheme("light", "dark"), "light")
  assert.equal(resolveTheme("dark", "light"), "dark")
  assert.equal(resolveTheme("dark", "dark"), "dark")

  // 3. getMetaColorSchemeContent
  assert.equal(getMetaColorSchemeContent("system"), "light dark")
  assert.equal(getMetaColorSchemeContent("light"), "light")
  assert.equal(getMetaColorSchemeContent("dark"), "dark")

  // 4. computeQuickTogglePreference (MWG 2-state rule)
  assert.equal(computeQuickTogglePreference("dark", "dark"), "light")
  assert.equal(computeQuickTogglePreference("light", "dark"), "system")
  assert.equal(computeQuickTogglePreference("light", "light"), "dark")
  assert.equal(computeQuickTogglePreference("dark", "light"), "system")

  // 5. Anti-FOUC init script sanity check
  assert.ok(THEME_INIT_SCRIPT.includes(THEME_STORAGE_KEY))
  assert.ok(THEME_INIT_SCRIPT.includes('meta[name="color-scheme"]'))
  assert.ok(THEME_INIT_SCRIPT.includes('classList.toggle("dark"'))

  console.log("All theme-utils tests passed!")
}

runThemeUtilsTests()
