import { CSSProperties } from 'react'

import { getCardTitleLevel } from '@/src/components/cards/getCardTitleLevel'
import LinkRowCard from '@/src/components/cards/LinkRowCard'
import Iframe from '@/src/components/common/Iframe/Iframe'
import SectionContainer from '@/src/components/layouts/SectionContainer'
import SectionHeader from '@/src/components/layouts/SectionHeader'
import { IframeSectionFragment } from '@/src/services/graphql'
import { getLinkProps } from '@/src/utils/getLinkProps'
import { useTranslation } from '@/src/utils/useTranslation'

type IframeSectionProps = { section: IframeSectionFragment }

const IframeSection = ({ section }: IframeSectionProps) => {
  const { t } = useTranslation()
  const {
    title,
    text,
    url,
    iframeTitle,
    iframeHeight,
    iframeHeightMobile,
    hasBorder,
    allowGeolocation,
    dataset,
    titleLevelIframeSection: titleLevel,
  } = section

  // Heights come from Strapi, so they are passed to Tailwind classes as CSS variables
  const heightCssVariables = {
    '--iframe-height': iframeHeight,
    '--iframe-height-mobile': iframeHeightMobile?.trim() || iframeHeight,
  } as CSSProperties

  const datasetLinkProps = dataset
    ? getLinkProps({ label: t('Iframe.dataset'), url: dataset.url })
    : null

  return (
    <SectionContainer>
      <div className="flex flex-col gap-4 lg:gap-6" style={heightCssVariables}>
        <SectionHeader title={title} titleLevel={titleLevel} text={text} />
        <Iframe
          url={url}
          iframeTitle={iframeTitle}
          hasBorder={hasBorder}
          allowGeolocation={allowGeolocation}
          className="h-(--iframe-height-mobile) lg:h-(--iframe-height)"
        />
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
    </SectionContainer>
  )
}

export default IframeSection
