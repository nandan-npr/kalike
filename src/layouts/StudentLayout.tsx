import { useEffect, useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { BookOpen, BriefcaseBusiness, ContactRound, GraduationCap, LayoutDashboard, LogOut, Menu, Settings, Timer, UserRound, UsersRound, X } from 'lucide-react'
import { BackendNotice, Brand } from '../components/Common'
import { useAuth } from '../lib/authContext'

const mainLinks = [
  { to: '/app/my-learning', label: 'My Learning', icon: LayoutDashboard },
  { to: '/app/study-planner', label: 'Study Planner', icon: Timer },
  { to: '/app/roadmaps', label: 'Roadmaps', icon: BookOpen },
  { to: '/app/careers', label: 'Careers', icon: BriefcaseBusiness },
  { to: '/app/hr-contacts', label: 'HR Contact List', icon: ContactRound },
  { to: '/app/employee-referrals', label: 'Employee Referrals', icon: UsersRound },
]

export default function StudentLayout() {
  const [open, setOpen] = useState(false)
  const [logoutMessage, setLogoutMessage] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { user, loading, authError, reload, logout } = useAuth()
  const close = () => setOpen(false)
  const signOut = async () => {
    setLoggingOut(true); setLogoutMessage('')
    try { await logout(); navigate('/signin', { replace: true }) }
    catch (error) { setLogoutMessage(error instanceof Error ? error.message : 'Sign out failed. Please try again.') }
    finally { setLoggingOut(false) }
  }
  useEffect(()=>{window.scrollTo({top:0,behavior:'smooth'})},[location.pathname])
  if (loading) return <div className="loading-page" role="status">Restoring your session…</div>
  if (authError) return <main className="not-found inside-workspace"><h1>We couldn’t restore your session.</h1><BackendNotice>{authError}</BackendNotice><button className="button button-primary" onClick={() => void reload()}>Try again</button></main>
  if (!user) return <Navigate to="/signin" replace state={{ from: location.pathname }} />
  if (user.role !== 'student') return <Navigate to="/admin" replace />
  return <div className={`workspace-shell ${open?'navigation-open':''}`}>
    <button className="mobile-menu-button" aria-label={open ? 'Close navigation' : 'Open navigation'} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
    {open && <button className="sidebar-scrim" aria-label="Close navigation" onClick={close} />}
    <aside className={`workspace-sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="sidebar-brand"><Brand /></div>
      <div className="sidebar-caption">LEARN & EXPLORE</div>
      <nav className="sidebar-nav" aria-label="Student navigation">
        {mainLinks.map(({to,label,icon:Icon}) => <NavLink key={to} to={to} onClick={close} className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><Icon size={19} /><span>{label}</span></NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-caption">YOUR SPACE</div>
        <NavLink to="/app/account" onClick={close} className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><UserRound size={19} /><span>My Profile</span></NavLink>
        <NavLink to="/app/settings" onClick={close} className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><Settings size={19} /><span>Settings</span></NavLink>
        <div className="sidebar-user"><span className="avatar"><GraduationCap size={18} /></span><div><b>{user.fullName}</b><small>{user.email}</small></div></div>
        <button className="sidebar-link" disabled={loggingOut} onClick={() => { void signOut() }}><LogOut size={19}/><span>{loggingOut?'Signing out…':'Sign out'}</span></button>
        {logoutMessage&&<BackendNotice>{logoutMessage}</BackendNotice>}
      </div>
    </aside>
    <nav className="mobile-quick-nav" aria-label="Quick student navigation">
      <NavLink to="/app/my-learning" className={({isActive})=>`mobile-quick-link ${isActive?'active':''}`}><LayoutDashboard size={18}/><span>My Learning</span></NavLink>
      <NavLink to="/app/roadmaps" className={({isActive})=>`mobile-quick-link ${isActive?'active':''}`}><BookOpen size={18}/><span>Roadmaps</span></NavLink>
      <NavLink to="/app/careers" className={({isActive})=>`mobile-quick-link ${isActive?'active':''}`}><BriefcaseBusiness size={18}/><span>Careers</span></NavLink>
      <button type="button" className={`mobile-quick-link ${open?'active':''}`} onClick={()=>setOpen((value)=>!value)}><Menu size={18}/><span>More</span></button>
    </nav>
    <div className="workspace-main"><header className="workspace-topbar"><div><span className="topbar-mobile-brand">KALIKE</span><span className="preview-label">Your learning workspace</span></div><Link to="/" className="topbar-link">Public site</Link></header><main className="workspace-content" key={location.pathname}><Outlet /></main></div>
  </div>
}
