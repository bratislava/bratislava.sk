import IframeResizer from '@iframe-resizer/react'
import { CSSProperties, useRef } from 'react'

import { getCardTitleLevel } from '@/src/components/cards/getCardTitleLevel'
import LinkRowCard from '@/src/components/cards/LinkRowCard'
import CookieConsentGate from '@/src/components/common/CookieConsentGate/CookieConsentGate'
import SectionHeader from '@/src/components/layouts/SectionHeader'
import { IframeSectionFragment } from '@/src/services/graphql'
import cn from '@/src/utils/cn'
import { isCookieConsentNeededForUrl } from '@/src/utils/cookies/cookiePolicy'
import { getLinkProps } from '@/src/utils/getLinkProps'
import { useTranslation } from '@/src/utils/useTranslation'

type Props = IframeSectionFragment

const Iframe = ({
  title,
  text,
  url,
  iframeTitle,
  iframeHeight,
  iframeHeightMobile,
  hasBorder = true,
  allowGeolocation = false,
  dataset,
  titleLevelIframeSection: titleLevel,
}: Props) => {
  const { t } = useTranslation()
  const iframeRef = useRef<HTMLIFrameElement>(null)

  const trimmedUrl = url.trim()

  const allowDownloadsWhitelist = [
    'https://bloomberg-cities-dashboard-eu-eb6aebd069f7.herokuapp.com/',
  ]

  const allowDownloads = allowDownloadsWhitelist.some((allowedUrl) =>
    trimmedUrl.startsWith(allowedUrl),
  )

  const heightCssVariables: CSSProperties = {
    '--iframe-height': iframeHeight,
    '--iframe-height-mobile': iframeHeightMobile?.trim() || iframeHeight,
  } as CSSProperties

  const datasetLinkProps = dataset
    ? getLinkProps({ label: t('Iframe.dataset'), url: dataset.url })
    : null

  const iframe = (
    <IframeResizer
      license="GPLv3"
      title={iframeTitle ?? undefined}
      forwardRef={iframeRef}
      src={trimmedUrl}
      className={cn('h-(--iframe-height-mobile) w-full lg:h-(--iframe-height)', {
        border: hasBorder,
      })}
      // See docs: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy#iframes
      // TODO consider narrowing geolocation, and specifying other attributes
      allow={`fullscreen; ${allowGeolocation ? 'geolocation *' : ''}`}
      // Hardening only - this does not stop the iframe collecting cookies, so it is
      // not what keeps us consent-compliant - we use CookieConsentGate for that.
      // Omitting allow-same-origin puts the frame in an opaque origin, which blocks its
      // JavaScript from reaching document.cookie and localStorage, but most
      // third-party cookies arrive as HttpOnly Set-Cookie response headers that
      // JavaScript never touches and sandbox has no say over.
      // https://stackoverflow.com/questions/44837450/recommended-method-to-prevent-any-content-inside-iframe-from-setting-cookies
      sandbox={`allow-scripts allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-forms ${allowDownloads ? 'allow-downloads' : ''}`}
    />
  )

  return (
    <div className="flex flex-col gap-4 lg:gap-6" style={heightCssVariables}>
      <SectionHeader title={title} titleLevel={titleLevel} text={text} />
      {isCookieConsentNeededForUrl(trimmedUrl) ? (
        <CookieConsentGate
          contentUrl={trimmedUrl}
          className="min-h-(--iframe-height-mobile) lg:min-h-(--iframe-height)"
        >
          {iframe}
        </CookieConsentGate>
      ) : (
        iframe
      )}
      {datasetLinkProps ? (
        <div className="rounded-lg border py-2">
          <LinkRowCard
            linkProps={datasetLinkProps}
            cardTitleLevel={getCardTitleLevel(titleLevel)}
            metadata={[datasetLinkProps.href]}
            className="px-4 lg:px-6"
          />
        </div>
      ) : null}
    </div>
  )
}
export default Iframe
