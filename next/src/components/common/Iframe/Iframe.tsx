import IframeResizer from '@iframe-resizer/react'
import { useRef } from 'react'

import CookieConsentGate from '@/src/components/common/CookieConsentGate/CookieConsentGate'
import { IframeSectionFragment } from '@/src/services/graphql'
import cn from '@/src/utils/cn'
import { isCookieConsentNeededForUrl } from '@/src/utils/cookies/cookiePolicy'

type Props = Pick<
  IframeSectionFragment,
  'url' | 'iframeTitle' | 'hasBorder' | 'allowGeolocation'
> & {
  className?: string
}

const Iframe = ({
  url,
  iframeTitle,
  hasBorder = true,
  allowGeolocation = false,
  className,
}: Props) => {
  const iframeRef = useRef<HTMLIFrameElement>(null)

  const trimmedUrl = url.trim()

  const allowDownloadsWhitelist = [
    'https://bloomberg-cities-dashboard-eu-eb6aebd069f7.herokuapp.com/',
  ]

  const allowDownloads = allowDownloadsWhitelist.some((allowedUrl) =>
    trimmedUrl.startsWith(allowedUrl),
  )

  const iframe = (
    <IframeResizer
      license="GPLv3"
      title={iframeTitle ?? undefined}
      forwardRef={iframeRef}
      src={trimmedUrl}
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
      className={cn('w-full', { border: hasBorder }, className)}
    />
  )

  return isCookieConsentNeededForUrl(trimmedUrl) ? (
    // min-h-fit lets the placeholder grow when its content is taller than the height from className
    <CookieConsentGate contentUrl={trimmedUrl} className={cn('min-h-fit', className)}>
      {iframe}
    </CookieConsentGate>
  ) : (
    iframe
  )
}

export default Iframe
