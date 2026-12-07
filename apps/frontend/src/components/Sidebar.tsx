import {
  Home, UserMultiple, Receipt, Flow, ChartLine, Flash, Bot, Activity, Book, LogoGithub,
} from '@carbon/icons-react'
import { SideNav, SideNavItems, SideNavLink, SideNavDivider } from '@carbon/react'
import { Link, useLocation } from 'react-router-dom'
import { GRAFANA_URL } from '../config'

const links: { to: string; label: string; Icon: typeof Home; end?: boolean }[] = [
  { to: '/', label: 'Home', Icon: Home, end: true },
  { to: '/customers', label: 'Customers', Icon: UserMultiple },
  { to: '/transactions', label: 'Transactions', Icon: Receipt },
  { to: '/data-products', label: 'Data Products', Icon: Flow },
  { to: '/analytics', label: 'Analytics', Icon: ChartLine },
  { to: '/scenarios', label: 'Scenarios', Icon: Flash },
  { to: '/chat', label: 'Assistant', Icon: Bot },
]

const external: { href: string; label: string; Icon: typeof Home }[] = [
  { href: GRAFANA_URL, label: 'Grafana Dashboard', Icon: Activity },
  {
    href: 'https://github.com/jbcodeforce/streamhouse_c360_demo/blob/main/docs/demo_script.md',
    label: 'Demonstration Script',
    Icon: Book,
  },
  { href: 'https://github.com/jbcodeforce/streamhouse_c360_demo', label: 'GitHub Repo', Icon: LogoGithub },
]

export default function Sidebar() {
  const { pathname } = useLocation()
  return (
    <SideNav aria-label="Main navigation" expanded isFixedNav isChildOfHeader={false}>
      <SideNavItems>
        {links.map(({ to, label, Icon, end }) => (
          <SideNavLink
            key={to}
            as={Link}
            to={to}
            renderIcon={Icon}
            isActive={end ? pathname === to : pathname.startsWith(to)}
          >
            {label}
          </SideNavLink>
        ))}
        <SideNavDivider />
        {external.map(({ href, label, Icon }) => (
          <SideNavLink
            key={href}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            renderIcon={Icon}
          >
            {label}
          </SideNavLink>
        ))}
      </SideNavItems>
    </SideNav>
  )
}
