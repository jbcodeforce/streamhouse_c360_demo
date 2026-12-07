import { Content, Theme } from '@carbon/react'
import { Outlet } from 'react-router-dom'
import Header from './Header'
import Sidebar from './Sidebar'

export default function AppLayout() {
  return (
    <Theme theme="g10" className="app">
      <Header />
      <Sidebar />
      <Content className="app__content">
        <Outlet />
      </Content>
    </Theme>
  )
}
