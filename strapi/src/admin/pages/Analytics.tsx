import { useEffect, useState } from 'react'
import IframeResizer from '@iframe-resizer/react'
import { Box, Flex, Loader, Typography } from '@strapi/design-system'
import { Information } from '@strapi/icons'
import { useFetchClient, useNotification } from '@strapi/strapi/admin'

import { getErrorMessage } from './utils'

/**
 * Plausible dashboard of bratislava.sk, embedded through its shared link. Backend is in src/analytics.
 *
 * The iframe is resized to the height of the dashboard, so it does not scroll on its own. Plausible's embed code does
 * it by loading https://plausible.io/js/embed.host.js, which is iframe-resizer v4 (the dashboard has its iframe side).
 * We do not load that script: it would run third-party code in the admin, where the admin session is available. We
 * use iframe-resizer v5 from npm instead, as in Next, with the options of embed.host.js, except that only
 * messages from Plausible are accepted. So only frame-src has to allow Plausible.
 *
 * v5 works with the v4 iframe side of the dashboard, it only logs "Legacy version detected in iframe" in the console.
 */

const PLAUSIBLE_ORIGIN = 'https://plausible.io'

/**
 * Not in v5's types, because v5 iframes measure their height themselves, but v5 still sends it to the iframe. The v4
 * dashboard needs it, as embed.host.js sets it. React warns in development that it is not a DOM attribute.
 */
const legacyIframeOptions = { heightCalculationMethod: 'taggedElement' }

const Analytics = () => {
  const [embedUrl, setEmbedUrl] = useState<string | null>(null)
  const [sharedLink, setSharedLink] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const { get } = useFetchClient()
  const { toggleNotification } = useNotification()

  useEffect(() => {
    const fetchEmbedUrl = async () => {
      try {
        const { data } = await get('/analytics/embed-url')
        setEmbedUrl(data?.embedUrl ?? null)
        setSharedLink(data?.sharedLink ?? null)
      } catch (error: unknown) {
        toggleNotification({
          type: 'danger',
          message: `Nepodarilo sa načítať analytiku: ${getErrorMessage(error)}. Skúste obnoviť stránku.`,
        })
      } finally {
        setLoading(false)
      }
    }
    fetchEmbedUrl()
  }, [get, toggleNotification])

  return (
    <Box padding={8}>
      <Flex direction="column" alignItems="stretch" gap={4}>
        <Typography variant="alpha">Analytika</Typography>

        <Box
          background="secondary100"
          borderColor="secondary200"
          hasRadius
          paddingTop={3}
          paddingBottom={3}
          paddingLeft={4}
          paddingRight={4}
        >
          <Flex gap={3} alignItems="center">
            <Box color="secondary600" style={{ flexShrink: 0, display: 'flex' }}>
              <Information aria-hidden />
            </Box>
            <Typography variant="omega" textColor="neutral800">
              Toto sú štatistiky produkčného webu{' '}
              <Typography variant="omega" fontWeight="bold">
                bratislava.sk
              </Typography>
              .
              {sharedLink && (
                <>
                  {' '}
                  Dostupné aj na:{' '}
                  <a href={sharedLink} target="_blank" rel="noopener noreferrer">
                    {sharedLink}
                  </a>
                  .
                </>
              )}
            </Typography>
          </Flex>
        </Box>

        {loading ? (
          <Flex justifyContent="center" padding={8}>
            <Loader>Načítava sa analytika...</Loader>
          </Flex>
        ) : embedUrl ? (
          <Flex direction="column" alignItems="stretch" gap={2}>
            <IframeResizer
              license="GPLv3"
              checkOrigin={[PLAUSIBLE_ORIGIN]}
              {...legacyIframeOptions}
              src={embedUrl}
              title="Štatistiky webu bratislava.sk v Plausible Analytics"
              loading="lazy"
              style={{
                width: '100%',
                // Until iframe-resizer sets the height of the dashboard, same as in Plausible's embed code
                height: '1600px',
                border: 'none',
                colorScheme: 'auto',
              }}
            />
            <Typography variant="pi" textColor="neutral600">
              Štatistiky poskytuje{' '}
              <a href="https://plausible.io" target="_blank" rel="noopener noreferrer">
                Plausible Analytics
              </a>
            </Typography>
          </Flex>
        ) : (
          <Typography variant="omega" textColor="neutral600">
            Analytika nie je nastavená. Do PLAUSIBLE_SHARED_LINK_AUTH_PARAM zadajte parameter auth
            zo zdieľaného odkazu na dashboard v Plausible
            (https://plausible.io/share/bratislava.sk?auth=...) a reštartujte Strapi.
          </Typography>
        )}
      </Flex>
    </Box>
  )
}

export default Analytics
