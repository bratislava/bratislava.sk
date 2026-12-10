import Divider from '@/src/components/common/Divider/Divider'
import HorizontalDivider from '@/src/components/common/Divider/HorizontalDivider'
import { Enum_Componentsectionsdivider_Style } from '@/src/services/graphql'

import Stack from '../Stack'
import Wrapper from '../Wrapper'

const strapiDividerStyles = Object.values(Enum_Componentsectionsdivider_Style)

const dividerStyles = [
  ...strapiDividerStyles.filter((dividerStyle) => dividerStyle.endsWith('_full_width')),
  ...strapiDividerStyles.filter((dividerStyle) => !dividerStyle.endsWith('_full_width')),
  'footer',
]

const DividerShowcase = () => {
  return (
    <>
      <Wrapper direction="column" title="Divider">
        {dividerStyles.map((dividerStyle) => (
          <Stack key={dividerStyle} direction="column" className="bg-background-passive-base">
            <span>{dividerStyle}</span>
            <Divider dividerStyle={dividerStyle} className="w-full" />
          </Stack>
        ))}
      </Wrapper>
      <Wrapper direction="column" title="HorizontalDivider">
        <Stack direction="column" className="items-stretch bg-background-passive-base">
          <HorizontalDivider />
        </Stack>
      </Wrapper>
    </>
  )
}

export default DividerShowcase
