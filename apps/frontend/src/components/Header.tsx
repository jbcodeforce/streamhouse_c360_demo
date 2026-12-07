import { Header as CarbonHeader, HeaderName } from '@carbon/react'

export default function Header() {
  return (
    <CarbonHeader aria-label="Streamhouse">
      <HeaderName href="/" prefix="Streamhouse">
        C360 Demonstration - 1.0.3
      </HeaderName>
    </CarbonHeader>
  )
}
