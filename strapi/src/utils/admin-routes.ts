/**
 * Helpers shared by the backends of the custom admin pages (src/sections-lookup, src/page-tree)
 */

import type { Core, UID } from '@strapi/strapi'

export type AnyDocument = Record<string, unknown> & { documentId: string }

export const PAGE_UID = 'api::page.page'

// The document service is typed per content type, here we work with any of them
export const documents = (strapi: Core.Strapi, uid: UID.ContentType) =>
  strapi.documents(uid as typeof PAGE_UID) as unknown as {
    findMany: (params: Record<string, unknown>) => Promise<AnyDocument[]>
    findFirst: (params: Record<string, unknown>) => Promise<AnyDocument | null>
  }

// Default locale of the frontend (see next-i18next.config.js in Next), its URLs have no locale prefix
const FRONTEND_DEFAULT_LOCALE = 'sk'

/**
 * Frontend path of a page, e.g. "/mesto-bratislava/projekty" or "/en/city-of-bratislava/projects".
 * The full path is stored in the page's `path` field, it is not composed of the slugs of its parent pages.
 */
export const getPageFrontendPath = (page: AnyDocument, locale: string) => {
  const path = typeof page.path === 'string' ? page.path : null
  if (!path) return null

  return locale === FRONTEND_DEFAULT_LOCALE ? `/${path}` : `/${locale}/${path}`
}

/**
 * URL of the Next.js frontend, without a trailing slash, from NEXT_PUBLIC_URL (set per environment in .env.deploy.*).
 *
 * The admin pages get it from these routes: the admin bundle is built before deploy, so it cannot read the env set at
 * deploy time, and Strapi passes only STRAPI_ADMIN_* variables to it anyway.
 */
export const getFrontendUrl = () =>
  (process.env.NEXT_PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '')

export const getLocales = async (strapi: Core.Strapi) => {
  const localesService = strapi.plugin('i18n').service('locales')
  const locales: { code: string; name: string }[] = await localesService.find()
  const defaultLocale: string = await localesService.getDefaultLocale()

  return { locales: locales.map(({ code, name }) => ({ code, name })), defaultLocale }
}

/**
 * The locale from the query, or null if none is given
 */
export const parseLocale = (locale: unknown) =>
  typeof locale === 'string' && locale ? locale : null

/**
 * The locale from the query, or the default locale if none is given. Reads the locales only in the second case.
 */
export const getRequestedLocale = async (strapi: Core.Strapi, locale: unknown) =>
  parseLocale(locale) ?? (await getLocales(strapi)).defaultLocale
