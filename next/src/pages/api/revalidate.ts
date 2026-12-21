/* eslint-disable no-console */
import { createHash, timingSafeEqual } from 'node:crypto'

import type { NextApiRequest, NextApiResponse } from 'next'

type Response = { revalidated: boolean } | { message: string } | string
type RequestPayload =
  | { model: 'page'; entry: { path: string; locale: string } }
  | { model: 'article' | 'inba-release'; entry: { slug: string; locale: string } }

const safeEqual = (a: unknown, b: string | undefined) => {
  if (typeof a !== 'string' || !b) return false

  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
}

const handler = async (req: NextApiRequest, res: NextApiResponse<Response>) => {
  // Check for secret to confirm this is a valid request, NEXT secret is getting from Strapi env variable
  if (!safeEqual(req.query.secret, process.env.REVALIDATE_SECRET_TOKEN)) {
    res.status(401).json({ message: 'Invalid token' })

    return
  }

  try {
    const payload = req.body as RequestPayload

    const localePrefix = payload?.entry?.locale === 'en' ? '/en' : ''
    const homepage = payload?.entry?.locale === 'en' ? '/en' : '/'

    if (payload?.model === 'article') {
      const articleUrl = `${localePrefix}/spravy/${payload?.entry?.slug}`
      console.log('api/revalidate:', articleUrl)
      await res.revalidate(articleUrl)
    }

    if (payload?.model === 'page') {
      const pageUrl = `${localePrefix}/${payload?.entry?.path}`
      console.log('api/revalidate:', pageUrl)
      await res.revalidate(pageUrl)
    }

    if (payload?.model === 'inba-release') {
      const inbaReleaseUrl = `${localePrefix}/inba/vydania/${payload?.entry?.slug}`
      console.log('api/revalidate:', inbaReleaseUrl)
      await res.revalidate(inbaReleaseUrl)
    }

    /** Always revalidate homepage */
    console.log('api/revalidate:', homepage)
    await res.revalidate(homepage)

    res.json({ revalidated: true })
  } catch (error) {
    console.log('api/revalidate: Error while revalidating ==>', error)

    res.status(500).send('Error revalidating')
  }
}

export default handler
