import Divider from '@/src/components/common/Divider/Divider'
import HorizontalDivider from '@/src/components/common/Divider/HorizontalDivider'
import { Enum_Componentsectionsdivider_Style } from '@/src/services/graphql'

import Stack from '../Stack'
import Wrapper from '../Wrapper'

// Order follows the design manual categories
const dividerStyles = [
  Enum_Componentsectionsdivider_Style.Mesto_01FullWidth,
  Enum_Componentsectionsdivider_Style.Hrad_01FullWidth,
  Enum_Componentsectionsdivider_Style.Doprava_02FullWidth,
  Enum_Componentsectionsdivider_Style.Parkovanie_02FullWidth,
  Enum_Componentsectionsdivider_Style.Bicykel_02FullWidth,
  Enum_Componentsectionsdivider_Style.Lod_02FullWidth,
  Enum_Componentsectionsdivider_Style.Stromy_03FullWidth,
  Enum_Componentsectionsdivider_Style.Vystavba_03FullWidth,
  Enum_Componentsectionsdivider_Style.Park_04FullWidth,
  Enum_Componentsectionsdivider_Style.Byvanie_04FullWidth,
  Enum_Componentsectionsdivider_Style.Budovy_04FullWidth,
  Enum_Componentsectionsdivider_Style.Vzdelavanie,
  Enum_Componentsectionsdivider_Style.Skola,
  Enum_Componentsectionsdivider_Style.Divadlo,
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
