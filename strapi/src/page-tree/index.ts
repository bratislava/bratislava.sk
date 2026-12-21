/**
 * Backend for the "Page tree" admin page (src/admin/pages/PageTree.tsx).
 *
 * Returns all pages of one locale as a flat list with the documentId of their parent page, the admin page builds the
 * tree from it.
 */

import type { Core } from '@strapi/strapi'
import type { Context } from 'koa'

import {
  type AnyDocument,
  documents,
  getFrontendUrl,
  getLocales,
  getPageFrontendPath,
  PAGE_UID,
  parseLocale,
} from '../utils/admin-routes'

type TreePage = {
  documentId: string
  title: string
  /** Frontend path, including the locale prefix */
  path: string | null
  parentDocumentId: string | null
  isPublished: boolean
}

const getPages = async (strapi: Core.Strapi, locale: string): Promise<TreePage[]> => {
  const [draftPages, publishedPages] = await Promise.all([
    // The tree is built from draft versions, so that it shows the pages as editors see them in the content manager
    documents(strapi, PAGE_UID).findMany({
      locale,
      status: 'draft',
      fields: ['title', 'path'],
      populate: { parentPage: { fields: ['path'] } },
    }),
    documents(strapi, PAGE_UID).findMany({ locale, status: 'published', fields: ['path'] }),
  ])

  const publishedIds = new Set(publishedPages.map((page) => page.documentId))

  return draftPages.map((page) => ({
    documentId: page.documentId,
    title: (page.title as string | null) || (page.path as string | null) || page.documentId,
    path: getPageFrontendPath(page, locale),
    parentDocumentId: (page.parentPage as AnyDocument | null)?.documentId ?? null,
    isPublished: publishedIds.has(page.documentId),
  }))
}

export const registerPageTreeRoutes = (strapi: Core.Strapi) => {
  strapi.server.routes({
    type: 'admin',
    prefix: '/page-tree',
    routes: [
      {
        method: 'GET',
        path: '/pages',
        info: { apiName: 'page-tree' },
        handler: async (ctx: Context) => {
          // The locales are returned too, so they are read once and used for the default locale as well
          const { locales, defaultLocale } = await getLocales(strapi)
          const locale = parseLocale(ctx.query.locale) ?? defaultLocale

          ctx.body = {
            locales,
            defaultLocale,
            locale,
            frontendUrl: getFrontendUrl(),
            pages: await getPages(strapi, locale),
          }
        },
        config: { policies: ['admin::isAuthenticatedAdmin'] },
      },
    ],
  })
}
