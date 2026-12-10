import { useSyncExternalStore } from 'react'

import { type CookieConsent, NO_COOKIE_CONSENT } from '@/src/utils/cookies/cookiePolicy'

/**
 * Cookiebot docs: https://www.cookiebot.com/en/developer/
 *
 * Cookiebot is injected via Google Tag Manager (GTM)
 * For local testing, you need to enable preview mode for localhost in GTM:
 * https://support.google.com/tagmanager/thread/347094327/localhost-testing?hl=en
 * Otherwise, Cookiebot script will not be injected.
 *
 * Note that in GTM, we have a custom script adjusting Cookiebot behavior.
 *
 * For additional info and access to Cookiebot and GTM, see our team docs.
 *
 * Cookiebot can also be blocked at runtime by adblock extensions (e.g. uBlock Origin).
 * In that case `window.Cookiebot` is undefined and we show a modal explaining the
 * likely cause instead of letting the click fail silently.
 *
 * Because Cookiebot is injected asynchronously via GTM, consent is unknown during SSR,
 * hydration, and while waiting for Cookiebot to initialize. We expose `isReady` so callers
 * can avoid flashing the blocked gate UI to users who have already granted consent, while
 * falling back to `NO_COOKIE_CONSENT` after a bounded timeout if Cookiebot never loads
 * (e.g. blocked by an ad blocker or localhost without GTM preview).
 */

export type CookiebotConsentState = {
  consent: CookieConsent
  isReady: boolean
}

const COOKIEBOT_EVENTS = [
  'CookiebotOnLoad',
  'CookiebotOnConsentReady',
  'CookiebotOnAccept',
  'CookiebotOnDecline',
  'CookiebotOnDialogDisplay',
] satisfies (keyof WindowEventMap)[]

/**
 * Fallback timeout before assuming Cookiebot will not load (e.g. blocked by an ad blocker
 * or running locally without GTM preview). Listeners remain attached afterward, so a slow
 * Cookiebot load still updates consent once it finishes.
 */
const COOKIEBOT_READY_TIMEOUT_MS = 2000

const SERVER_SNAPSHOT: CookiebotConsentState = {
  consent: NO_COOKIE_CONSENT,
  isReady: false,
}

const areConsentsEqual = (a: CookieConsent, b: CookieConsent) =>
  a.necessary === b.necessary &&
  a.preferences === b.preferences &&
  a.statistics === b.statistics &&
  a.marketing === b.marketing

/**
 * Copied into our own object rather than returned by reference, because Cookiebot mutates
 * its `consent` object in place - holding a reference to it would defeat change detection.
 */
const readConsent = (): CookieConsent => {
  const consent = window.Cookiebot?.consent as Partial<CookieConsent> | undefined

  if (!consent) {
    return NO_COOKIE_CONSENT
  }

  return {
    necessary: Boolean(consent.necessary),
    preferences: Boolean(consent.preferences),
    statistics: Boolean(consent.statistics),
    marketing: Boolean(consent.marketing),
  }
}

const listeners = new Set<() => void>()
let snapshot: CookiebotConsentState = SERVER_SNAPSHOT
let hasReceivedCookiebotEvent = false
let hasTimedOut = false
let fallbackTimeoutId: ReturnType<typeof setTimeout> | undefined

const hasCookiebotResolved = () => {
  if (hasReceivedCookiebotEvent || hasTimedOut) {
    return true
  }

  const cookiebot = window.Cookiebot

  if (!cookiebot) {
    return false
  }

  // Returning visitor whose consent Cookiebot has already evaluated, or a first-time
  // visitor for whom Cookiebot has already rendered its dialog before we subscribed.
  return Boolean(
    cookiebot.hasResponse ||
    cookiebot.consented ||
    cookiebot.declined ||
    document.getElementById('CybotCookiebotDialog'),
  )
}

const readState = (): CookiebotConsentState => {
  if (!hasCookiebotResolved()) {
    return SERVER_SNAPSHOT
  }

  return {
    consent: readConsent(),
    isReady: true,
  }
}

const updateSnapshot = () => {
  const next = readState()

  if (next.isReady === snapshot.isReady && areConsentsEqual(next.consent, snapshot.consent)) {
    return false
  }

  snapshot = next

  return true
}

const notifyListeners = () => {
  listeners.forEach((listener) => listener())
}

const handleCookiebotEvent = () => {
  hasReceivedCookiebotEvent = true
  clearTimeout(fallbackTimeoutId)
  fallbackTimeoutId = undefined

  if (updateSnapshot()) {
    notifyListeners()
  }
}

const startListening = () => {
  COOKIEBOT_EVENTS.forEach((event) => window.addEventListener(event, handleCookiebotEvent))

  if (!hasCookiebotResolved() && fallbackTimeoutId === undefined) {
    fallbackTimeoutId = setTimeout(() => {
      fallbackTimeoutId = undefined
      hasTimedOut = true

      if (updateSnapshot()) {
        notifyListeners()
      }
    }, COOKIEBOT_READY_TIMEOUT_MS)
  }
}

const stopListening = () => {
  COOKIEBOT_EVENTS.forEach((event) => window.removeEventListener(event, handleCookiebotEvent))
  clearTimeout(fallbackTimeoutId)
  fallbackTimeoutId = undefined
}

const subscribe = (listener: () => void) => {
  const isFirstSubscriber = listeners.size === 0
  listeners.add(listener)

  if (isFirstSubscriber) {
    startListening()
  }

  if (updateSnapshot()) {
    notifyListeners()
  }

  return () => {
    listeners.delete(listener)

    if (listeners.size === 0) {
      stopListening()
    }
  }
}

const getSnapshot = (): CookiebotConsentState => {
  if (typeof window === 'undefined') {
    return SERVER_SNAPSHOT
  }

  updateSnapshot()

  return snapshot
}

const getServerSnapshot = (): CookiebotConsentState => SERVER_SNAPSHOT

export const useCookiebotConsent = () =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
