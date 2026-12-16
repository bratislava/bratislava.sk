import { Button, Typography } from '@bratislava/component-library'
import { useTranslation } from 'next-i18next/pages'
import { Fragment, useId } from 'react'

import { LanguageIcon } from '@/src/assets/material-icons'
import CardBase from '@/src/components/cards/CardBase'
import { CardTitleLevel } from '@/src/components/cards/getCardTitleLevel'
import { LinkAnalyticsProps } from '@/src/components/common/MLink/MLink'
import cn from '@/src/utils/cn'

export type LinkRowCardProps = {
  title: string
  cardTitleLevel?: CardTitleLevel
  linkHref: string
  analyticsProps?: LinkAnalyticsProps
  metadata?: string[]
  className?: string
}

/**
 * Figma: https://www.figma.com/design/17wbd0MDQcMW9NbXl6UPs8/DS--Component-library?node-id=19255-38592&t=fPdH6OH0zO4oHjZk-4
 */

const LinkRowCard = ({
  title,
  cardTitleLevel = 'h3',
  linkHref,
  analyticsProps,
  metadata,
  className,
}: LinkRowCardProps) => {
  const { t } = useTranslation()

  const titleId = useId()

  return (
    <CardBase variant="no-border" className={cn('ring-inset', className)}>
      <div className="flex items-center gap-3 py-4 lg:gap-4">
        <div className="flex grow items-center gap-3 lg:gap-4">
          <div className="lg:rounded-lg lg:bg-background-passive-secondary lg:p-3 lg:text-content-passive-secondary">
            <LanguageIcon className="size-5 shrink-0 md:size-6" />
          </div>
          <div className="flex grow flex-col gap-1">
            <Typography
              id={titleId}
              variant="h6"
              as={cardTitleLevel}
              className="group-hover:underline"
            >
              {title}
            </Typography>
            {metadata?.length ? (
              <div className="flex flex-wrap items-center gap-x-3 text-content-passive-secondary">
                {metadata.map((item, index) => (
                  <Fragment key={index}>
                    {index > 0 ? (
                      <div
                        className="size-1 rounded-full bg-content-passive-secondary"
                        aria-hidden
                      />
                    ) : null}
                    {/* Using break-all because we pass very long urls to metadata */}
                    <Typography
                      aria-hidden
                      variant="p-small"
                      className="line-clamp-2 break-all lg:line-clamp-1"
                    >
                      {item}
                    </Typography>
                  </Fragment>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        {/* Screen: desktop */}
        <Button
          variant="plain"
          href={linkHref}
          analyticsProps={analyticsProps}
          aria-labelledby={titleId}
          stretched
          className="whitespace-nowrap max-lg:hidden"
        >
          {t('LinkRowCard.goToWeb')}
        </Button>
        {/* Screen: mobile */}
        <Button
          variant="unstyled"
          href={linkHref}
          analyticsProps={analyticsProps}
          aria-labelledby={titleId}
          stretched
          className="ml-auto p-1.5 lg:hidden"
        />
      </div>
    </CardBase>
  )
}

export default LinkRowCard
