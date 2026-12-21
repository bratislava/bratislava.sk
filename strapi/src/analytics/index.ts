/**
 * Backend for the "Analytics" admin page (src/admin/pages/Analytics.tsx).
 */

import type { Core } from '@strapi/strapi'
import type { Context } from 'koa'

const PLAUSIBLE_URL = 'https://plausible.io/share/bratislava.sk'

/**
 * Shared link of the dashboard: https://plausible.io/share/bratislava.sk?auth=<PLAUSIBLE_SHARED_LINK_AUTH_PARAM>
 */
const getPlausibleSharedLink = () => {
  const authParameter = process.env.PLAUSIBLE_SHARED_LINK_AUTH_PARAM?.trim()
  if (!authParameter) return null

  const url = new URL(PLAUSIBLE_URL)
  url.searchParams.set('auth', authParameter)

  return url
}

const getPlausibleEmbedUrl = (plausibleSharedLink: URL) => {
  const url = new URL(plausibleSharedLink)
  url.searchParams.set('embed', 'true')
  url.searchParams.set('theme', 'light')
  // Without it the dashboard has max-width 1024px, the admin page has room for more
  url.searchParams.set('width', 'manual')

  return url.toString()
}

export const registerAnalyticsRoutes = (strapi: Core.Strapi) => {
  strapi.server.routes({
    type: 'admin',
    prefix: '/analytics',
    routes: [
      {
        method: 'GET',
        path: '/embed-url',
        info: { apiName: 'analytics' },
        handler: async (ctx: Context) => {
          const plausibleSharedLink = getPlausibleSharedLink()

          ctx.body = {
            embedUrl: plausibleSharedLink ? getPlausibleEmbedUrl(plausibleSharedLink) : null,
            // The full dashboard, to open in a new tab, works without a Plausible account
            sharedLink: plausibleSharedLink?.toString() ?? null,
          }
        },
        config: { policies: ['admin::isAuthenticatedAdmin'] },
      },
    ],
  })
}
