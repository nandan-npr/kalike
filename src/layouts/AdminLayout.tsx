import { useEffect, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, BriefcaseBusiness, ClipboardList, ContactRound, LayoutDashboard, LogOut, Menu, UsersRound, X } from 'lucide-react'
import { BackendNotice, Brand } from '../components/Common'
import { useAuth } from '../lib/authContext'

export default function AdminLayout() {
  const {user,loading,authError,reload,logout}=useAuth()
  const navigate=useNavigate()
  const location=useLocation()
  const [open,setOpen]=useState(false)
  const close=()=>setOpen(false)
  useEffect(()=>{setOpen(false)},[location.pathname])
  const [logoutMessage,setLogoutMessage]=useState('')
  const [loggingOut,setLoggingOut]=useState(false)
  const signOut=async()=>{setLoggingOut(true);setLogoutMessage('');try{await logout();navigate('/admin/login',{replace:true})}catch(error){setLogoutMessage(error instanceof Error?error.message:'Sign out failed. Please try again.')}finally{setLoggingOut(false)}}
  if(loading)return <div className="loading-page" role="status">Restoring your session…</div>
  if(authError)return <main className="not-found inside-workspace"><h1>We couldn’t restore your session.</h1><BackendNotice>{authError}</BackendNotice><button className="button button-primary" onClick={()=>void reload()}>Try again</button></main>
  if(!user)return <Navigate to="/admin/login" replace />
  if(user.role!=='admin')return <Navigate to="/app/roadmaps" replace />
  return <div className={`workspace-shell admin-shell ${open?'navigation-open':''}`}>
    <button type="button" className="mobile-menu-button" aria-label={open?'Close navigation':'Open navigation'} aria-expanded={open} aria-controls="admin-navigation" onClick={()=>setOpen(value=>!value)}>{open?<X aria-hidden="true"/>:<Menu aria-hidden="true"/>}</button>
    {open&&<button type="button" className="sidebar-scrim" aria-label="Dismiss navigation overlay" onClick={close}/>}
    <aside id="admin-navigation" className={`workspace-sidebar admin-sidebar ${open?'sidebar-open':''}`}><div className="sidebar-brand"><Brand /><span className="admin-chip">Admin</span></div><div className="sidebar-caption">MANAGEMENT</div><nav className="sidebar-nav" aria-label="Admin navigation">
      <NavLink to="/admin" end onClick={close} className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><LayoutDashboard size={19} /><span>Dashboard</span></NavLink>
      <NavLink to="/admin/jobs" onClick={close} className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><BriefcaseBusiness size={19} /><span>Job Management</span></NavLink>
      <NavLink to="/admin/contacts" onClick={close} className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><ContactRound size={19} /><span>HR Contact Management</span></NavLink>
      <NavLink to="/admin/employee-leads" onClick={close} className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><ClipboardList size={19} /><span>Employee Leads</span></NavLink>
      <NavLink to="/admin/employee-referrals" onClick={close} className={({isActive}) => `sidebar-link ${isActive ? 'active' : ''}`}><UsersRound size={19} /><span>Employee Referrals</span></NavLink>
    </nav><div className="sidebar-bottom"><NavLink to="/" onClick={close} className="sidebar-link"><ArrowLeft size={19} /><span>Public website</span></NavLink><div className="sidebar-user"><span className="avatar"><LayoutDashboard size={18} /></span><div><b>{user.fullName}</b><small>{user.email}</small></div></div><button className="sidebar-link" disabled={loggingOut} onClick={()=>{void signOut()}}><LogOut size={19}/><span>{loggingOut?'Signing out…':'Sign out'}</span></button>{logoutMessage&&<BackendNotice>{logoutMessage}</BackendNotice>}</div></aside>
    <div className="workspace-main"><header className="workspace-topbar"><div><span className="preview-label">Administration</span></div><span className="admin-chip">Admin workspace</span></header><main className="workspace-content"><Outlet /></main></div>
  </div>
}
