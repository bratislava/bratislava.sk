/**
 * Backend for the "Sections lookup" admin page (src/admin/pages/SectionsLookup.tsx).
 *
 * The routes are registered as admin routes (not in src/api), so they are protected by the admin JWT, the same way
 * plugin admin routes are. Routes defined in src/api are always public content API routes.
 */

import type { Core, UID } from '@strapi/strapi'
import type { Context } from 'koa'

import {
  type AnyDocument,
  documents,
  getFrontendUrl,
  getLocales,
  getPageFrontendPath,
  getRequestedLocale,
  PAGE_UID,
} from '../utils/admin-routes'

type DynamicZoneUsage = {
  contentType: UID.ContentType
  contentTypeDisplayName: string
  field: string
}

type ComponentInfo = {
  uid: string
  category: string
  displayName: string
  usages: DynamicZoneUsage[]
}

type Entry = {
  documentId: string
  contentType: UID.ContentType
  contentTypeDisplayName: string
  isLocalized: boolean
  kind: 'collectionType' | 'singleType'
  field: string
  title: string
  locale: string | null
  frontendPath: string | null
  componentData: string
}

const isLocalized = (strapi: Core.Strapi, uid: UID.ContentType) =>
  Boolean(
    (strapi.contentTypes[uid]?.pluginOptions as { i18n?: { localized?: boolean } } | undefined)
      ?.i18n?.localized
  )

/**
 * All dynamic zones of our own (api::) content types
 */
const getDynamicZones = (strapi: Core.Strapi) =>
  Object.entries(strapi.contentTypes)
    .filter(([uid]) => uid.startsWith('api::'))
    .flatMap(([uid, contentType]) =>
      Object.entries(
        contentType.attributes as Record<string, { type: string; components?: string[] }>
      )
        .filter(([, attribute]) => attribute.type === 'dynamiczone')
        .map(([field, attribute]) => ({
          contentType: uid as UID.ContentType,
          contentTypeDisplayName: contentType.info.displayName,
          field,
          components: (attribute.components ?? []).filter(
            (component) => typeof component === 'string'
          ),
        }))
    )

const getComponents = (strapi: Core.Strapi): ComponentInfo[] => {
  const componentsMap = new Map<string, ComponentInfo>()

  getDynamicZones(strapi).forEach(({ components, ...usage }) => {
    components.forEach((componentUid) => {
      const schema = strapi.components[componentUid as UID.Component]
      if (!schema) return

      const existing = componentsMap.get(componentUid)
      if (existing) {
        existing.usages.push(usage)
      } else {
        componentsMap.set(componentUid, {
          uid: componentUid,
          category: schema.category ?? componentUid.split('.')[0],
          displayName: schema.info?.displayName || componentUid,
          usages: [usage],
        })
      }
    })
  })

  return [...componentsMap.values()].sort(
    (a, b) => a.displayName.localeCompare(b.displayName) || a.category.localeCompare(b.category)
  )
}

const getEntriesByComponent = async (strapi: Core.Strapi, component: string, locale: string) => {
  const usages = getDynamicZones(strapi).filter(({ components }) => components.includes(component))

  const entriesPerUsage = await Promise.all(
    usages.map(async ({ contentType, contentTypeDisplayName, field }): Promise<Entry[]> => {
      const localized = isLocalized(strapi, contentType)
      const schema = strapi.contentTypes[contentType]
      const hasTitle = 'title' in schema.attributes
      const hasPath = 'path' in schema.attributes

      const documentsList = await documents(strapi, contentType).findMany({
        ...(localized ? { locale } : {}),
        fields: [...(hasTitle ? ['title'] : []), ...(hasPath ? ['path'] : [])],
        populate: { [field]: { on: { [component]: { populate: '*' } } } },
      })

      return documentsList.flatMap((document) => {
        const sections = Array.isArray(document[field]) ? (document[field] as unknown[]) : []
        const matchingSections = sections.filter(
          (section) =>
            section &&
            typeof section === 'object' &&
            (section as { __component?: unknown }).__component === component
        )
        if (matchingSections.length === 0) return []

        return [
          {
            documentId: document.documentId,
            contentType,
            contentTypeDisplayName,
            isLocalized: localized,
            kind: schema.kind,
            field,
            title:
              (hasTitle && (document.title as string)) ||
              (document.path as string) ||
              document.documentId,
            locale: localized ? ((document.locale as string | undefined) ?? locale) : null,
            frontendPath: contentType === PAGE_UID ? getPageFrontendPath(document, locale) : null,
            componentData: JSON.stringify(matchingSections, null, 2),
          },
        ]
      })
    })
  )

  return entriesPerUsage
    .flat()
    .sort(
      (a, b) =>
        a.contentTypeDisplayName.localeCompare(b.contentTypeDisplayName) ||
        a.title.localeCompare(b.title)
    )
}

const routeInfo = { apiName: 'sections-lookup' }

export const registerSectionsLookupRoutes = (strapi: Core.Strapi) => {
  strapi.server.routes({
    type: 'admin',
    prefix: '/sections-lookup',
    routes: [
      {
        method: 'GET',
        path: '/components',
        info: routeInfo,
        handler: async (ctx: Context) => {
          ctx.body = {
            components: getComponents(strapi),
            frontendUrl: getFrontendUrl(),
            ...(await getLocales(strapi)),
          }
        },
        config: { policies: ['admin::isAuthenticatedAdmin'] },
      },
      {
        method: 'GET',
        path: '/entries',
        info: routeInfo,
        // Returns all entries at once, the admin page paginates and exports them without further requests. Finding the
        // entries loads all documents of the content types anyway, so paginating here would repeat that on every page.
        handler: async (ctx: Context) => {
          const { component, locale } = ctx.query

          if (typeof component !== 'string' || !strapi.components[component as UID.Component]) {
            return ctx.badRequest('Valid component parameter is required')
          }

          const selectedLocale = await getRequestedLocale(strapi, locale)

          ctx.body = {
            entries: await getEntriesByComponent(strapi, component, selectedLocale),
          }
        },
        config: { policies: ['admin::isAuthenticatedAdmin'] },
      },
    ],
  })
}
