import { Outlet } from 'react-router-dom'
import { SiteFooter, SiteHeader } from '../components/Common'

export default function PublicLayout() {
  return <><SiteHeader /><main><Outlet /></main><SiteFooter /></>
}
