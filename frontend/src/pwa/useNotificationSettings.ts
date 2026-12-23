import { useCallback, useEffect, useState } from "react"

import { getConfig } from "../api/config"
import {
  getNotificationPreferences,
  sendTestNotification,
  setNotificationLanguage,
  subscribeToPush,
  updateNotificationPreferences,
} from "../api/notifications"
import type { NotificationPreferences } from "../api/types/notifications"
import i18n from "../i18n"
import { asLanguage } from "../i18n/languages"
import { getPushSupport, requestNotificationPermission, subscribePush } from "./push"
import type { PushSupport } from "./push"
import { unsubscribeDeviceEverywhere } from "./unsubscribeDevice"

const DEFAULT_PREFERENCES: NotificationPreferences = {
  daily_reminders: false,
  birthdays: false,
  album_anniversary: false,
  language: "en",
}

type ToggleKey = "daily_reminders" | "birthdays" | "album_anniversary"

export interface NotificationSettingsState {
  support: PushSupport
  // null while /config hasn't answered yet or push isn't configured server-side - the settings
  // card renders nothing in either case (config.ts's own convention, see useImmichLinks).
  pushPublicKey: string | null
  preferences: NotificationPreferences | null
  subscribed: boolean
  busy: boolean
  // A preference save is in flight - every preference toggle stays disabled until it settles, so
  // two quick toggles can never race (a failed first save rolling back over the second).
  savingPreferences: boolean
  activationError: boolean
  deactivationError: boolean
  testError: boolean
  // The GET of the saved preferences failed; reloadPreferences tries again.
  preferencesLoadError: boolean
  preferencesSaveError: boolean
  activate: () => Promise<void>
  deactivate: () => Promise<void>
  setToggle: (key: ToggleKey, value: boolean) => Promise<void>
  sendTest: () => Promise<void>
  reloadPreferences: () => void
}

// Whether this browser currently holds a push subscription - the source of truth for `subscribed`,
// read again after a deactivate that may have only partly worked.
async function hasBrowserSubscription(): Promise<boolean> {
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  return subscription != null
}

export function useNotificationSettings(): NotificationSettingsState {
  const [support, setSupport] = useState<PushSupport>(() => getPushSupport())
  const [pushPublicKey, setPushPublicKey] = useState<string | null>(null)
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null)
  const [subscribed, setSubscribed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [savingPreferences, setSavingPreferences] = useState(false)
  const [activationError, setActivationError] = useState(false)
  const [deactivationError, setDeactivationError] = useState(false)
  const [testError, setTestError] = useState(false)
  const [preferencesLoadError, setPreferencesLoadError] = useState(false)
  const [preferencesSaveError, setPreferencesSaveError] = useState(false)
  // Bumped by reloadPreferences, re-running the preferences fetch below.
  const [preferencesAttempt, setPreferencesAttempt] = useState(0)

  useEffect(() => {
    getConfig()
      .then((config) => setPushPublicKey(config.push_public_key))
      .catch(() => setPushPublicKey(null))
  }, [])

  useEffect(() => {
    if (!pushPublicKey) return
    setPreferencesLoadError(false)
    getNotificationPreferences()
      .then(setPreferences)
      .catch(() => {
        setPreferences(null)
        setPreferencesLoadError(true)
      })
  }, [pushPublicKey, preferencesAttempt])

  useEffect(() => {
    if (support !== "ready" || !("serviceWorker" in navigator)) return
    hasBrowserSubscription()
      .then(setSubscribed)
      .catch(() => setSubscribed(false))
  }, [support])

  const reloadPreferences = useCallback(() => setPreferencesAttempt((n) => n + 1), [])

  const activate = useCallback(async () => {
    if (!pushPublicKey) return
    setBusy(true)
    setActivationError(false)
    try {
      const permission = await requestNotificationPermission()
      setSupport(getPushSupport())
      if (permission !== "granted") return

      const subscription = await subscribePush(pushPublicKey)
      const json = subscription.toJSON()
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("Subscription is missing endpoint/keys")
      }
      await subscribeToPush({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      })

      // Stamps the account's current language so a future push can be composed in it (the
      // service worker has no access to localStorage/i18next - see api/dto/notifications.py's
      // SetLanguageIn). A partial update (only `language`), unlike setToggle below - so unlike
      // that one, this doesn't need `preferences` to already be loaded first: there are no other
      // fields it could clobber if the GET above hasn't resolved yet or failed. The general
      // language selector (settings/SettingsPage.tsx) calls the same endpoint on every language
      // change, so this is really only load-bearing for an account that activates push before
      // ever touching a toggle there.
      const saved = await setNotificationLanguage(asLanguage(i18n.language))
      setPreferences(saved)
      setSubscribed(true)
    } catch {
      setActivationError(true)
    } finally {
      setBusy(false)
    }
  }, [pushPublicKey])

  const deactivate = useCallback(async () => {
    setBusy(true)
    setDeactivationError(false)
    try {
      const ok = await unsubscribeDeviceEverywhere()
      if (!ok) setDeactivationError(true)
      // Re-read rather than assume: a failure may have happened before or after the browser side
      // was unsubscribed, and the switch has to show which one it was.
      setSubscribed(await hasBrowserSubscription().catch(() => !ok))
    } finally {
      setBusy(false)
    }
  }, [])

  const setToggle = useCallback(
    async (key: ToggleKey, value: boolean) => {
      if (savingPreferences) return
      const base = preferences ?? DEFAULT_PREFERENCES
      const next = { ...base, [key]: value, language: asLanguage(i18n.language) }
      setPreferences(next)
      setSavingPreferences(true)
      setPreferencesSaveError(false)
      try {
        const saved = await updateNotificationPreferences(next)
        setPreferences(saved)
      } catch {
        setPreferences(base)
        setPreferencesSaveError(true)
      } finally {
        setSavingPreferences(false)
      }
    },
    [preferences, savingPreferences],
  )

  const sendTest = useCallback(async () => {
    setBusy(true)
    setTestError(false)
    try {
      await sendTestNotification()
    } catch {
      setTestError(true)
    } finally {
      setBusy(false)
    }
  }, [])

  return {
    support,
    pushPublicKey,
    preferences,
    subscribed,
    busy,
    savingPreferences,
    activationError,
    deactivationError,
    testError,
    preferencesLoadError,
    preferencesSaveError,
    activate,
    deactivate,
    setToggle,
    sendTest,
    reloadPreferences,
  }
}
