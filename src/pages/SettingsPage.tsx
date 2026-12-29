import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, CalendarClock, Check, CheckCircle2, Laptop, LockKeyhole, LogOut, Monitor, Moon, Palette, RefreshCw, ShieldCheck, Sun, UserRound, X } from 'lucide-react'
import { BackendNotice, PageTitle, SuccessMessage } from '../components/Common'
import { usePreferenceStore, type WorkspaceStartPage } from '../lib/preferences'
import { api } from '../lib/api'
import { useAuth } from '../lib/authContext'

const passwordSchema=z.object({
  current:z.string().min(1,'Enter your current password.'),
  next:z.string().min(10,'Use at least 10 characters.'),
  confirm:z.string().min(1,'Confirm your new password.'),
}).superRefine((data,ctx)=>{
  if(data.next!==data.confirm)ctx.addIssue({code:'custom',path:['confirm'],message:'Passwords do not match.'})
  if(new TextEncoder().encode(data.next).length>72)ctx.addIssue({code:'custom',path:['next'],message:'Password must be at most 72 UTF-8 bytes.'})
  if(data.current===data.next)ctx.addIssue({code:'custom',path:['next'],message:'Choose a password different from your current one.'})
})
type PasswordValues=z.infer<typeof passwordSchema>
type ActiveSession={id:string;createdAt:string;lastUsedAt:string;expiresAt:string;isCurrent:boolean}
type LogoutTarget='current'|'all'|null

const workspaceOptions:Array<{value:WorkspaceStartPage;label:string;description:string}>=[
  {value:'my-learning',label:'My Learning',description:'Open your learning dashboard first.'},
  {value:'roadmaps',label:'Roadmaps',description:'Go directly to your saved learning paths.'},
  {value:'study-planner',label:'Study Planner',description:'Open your focus and study planning space.'},
]
const dateLabel=(value:string)=>new Date(value).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})

function initials(name:string){return name.split(/\s+/).filter(Boolean).slice(0,2).map((part)=>part[0]?.toUpperCase()??'').join('')||'K'}

export default function SettingsPage(){
  const {user,logout,logoutAll}=useAuth()
  const navigate=useNavigate()
  const theme=usePreferenceStore((store)=>store.theme)
  const defaultWorkspace=usePreferenceStore((store)=>store.defaultWorkspace)
  const setTheme=usePreferenceStore((store)=>store.setTheme)
  const setDefaultWorkspace=usePreferenceStore((store)=>store.setDefaultWorkspace)
  const [sessions,setSessions]=useState<ActiveSession[]>([])
  const [sessionsLoading,setSessionsLoading]=useState(true)
  const [sessionsError,setSessionsError]=useState('')
  const [sessionActionId,setSessionActionId]=useState('')
  const [sessionMessage,setSessionMessage]=useState('')
  const [sessionError,setSessionError]=useState('')
  const [passwordMessage,setPasswordMessage]=useState('')
  const [passwordBusy,setPasswordBusy]=useState(false)
  const [logoutTarget,setLogoutTarget]=useState<LogoutTarget>(null)
  const [logoutMessage,setLogoutMessage]=useState('')
  const [logoutBusy,setLogoutBusy]=useState(false)
  const {register,handleSubmit,reset,formState:{errors}}=useForm<PasswordValues>({resolver:zodResolver(passwordSchema)})

  const loadSessions=useCallback(async()=>{
    setSessionsLoading(true)
    setSessionsError('')
    try{
      const result=await api<{sessions:ActiveSession[]}>('/auth/sessions')
      setSessions(result.sessions)
    }catch(error){
      setSessionsError(error instanceof Error?error.message:'Active sessions could not be loaded.')
    }finally{setSessionsLoading(false)}
  },[])
  useEffect(()=>{void loadSessions()},[loadSessions])

  const changePassword=handleSubmit(async(values)=>{
    setPasswordBusy(true);setPasswordMessage('')
    try{
      await api('/auth/change-password',{method:'POST',body:{currentPassword:values.current,newPassword:values.next}})
      reset()
      await logout().catch(()=>undefined)
      navigate('/signin',{replace:true,state:{message:'Password updated. Please sign in again.'}})
    }catch(error){setPasswordMessage(error instanceof Error?error.message:'Password could not be changed.')}
    finally{setPasswordBusy(false)}
  })

  const revokeSession=async(session:ActiveSession)=>{
    setSessionActionId(session.id);setSessionMessage('');setSessionError('')
    try{
      await api('/auth/sessions/'+session.id,{method:'DELETE'})
      setSessionMessage('The other session has been signed out.')
      await loadSessions()
    }catch(error){setSessionError(error instanceof Error?error.message:'That session could not be revoked.')}
    finally{setSessionActionId('')}
  }

  const confirmSignOut=async()=>{
    if(!logoutTarget)return
    const target=logoutTarget
    setLogoutBusy(true);setLogoutMessage('')
    try{
      if(target==='all')await logoutAll()
      else await logout()
      navigate('/signin',{replace:true,state:{message:target==='all'?'You have been signed out on all devices.':'You have been signed out.'}})
    }catch(error){setLogoutMessage(error instanceof Error?error.message:'Sign out failed. Please try again.')}
    finally{setLogoutBusy(false)}
  }

  const otherSessions=sessions.filter((session)=>!session.isCurrent)
  return <div className="settings-page settings-page-advanced">
    <PageTitle eyebrow="YOUR WORKSPACE" title="Settings" description="Personalise KALIKE, manage account security and control where your account is signed in." />

    <section className="settings-account-overview">
      <div className="settings-account-avatar">{initials(user?.fullName??'KALIKE')}</div>
      <div className="settings-account-copy">
        <span className="settings-eyebrow"><ShieldCheck size={14}/> ACCOUNT OVERVIEW</span>
        <h2>{user?.fullName??'Student account'}</h2>
        <p>{user?.email??''}</p>
        <small>{user?.mobile||'No mobile number added'}</small>
      </div>
      <Link to="/app/account" className="button button-outline settings-profile-link">Manage profile <ArrowRight size={15}/></Link>
    </section>

    <div className="settings-section-label"><span>PERSONALISE</span><span>Saved in this browser</span></div>
    <section className="settings-card settings-card-advanced">
      <div className="settings-card-heading"><span className="settings-icon"><Palette size={20}/></span><div><h2>Appearance</h2><p>Choose the look that feels comfortable when using KALIKE.</p></div></div>
      <div className="settings-choice-grid">
        <button type="button" className={'settings-theme-choice '+(theme==='light'?'selected':'')} aria-pressed={theme==='light'} onClick={()=>setTheme('light')}>
          <span className="settings-theme-preview light-preview"><Sun size={20}/><i/><i/><i/></span><span><b>Light mode</b><small>Bright, clean workspace</small></span>{theme==='light'&&<CheckCircle2 className="settings-choice-check" size={18}/>}
        </button>
        <button type="button" className={'settings-theme-choice '+(theme==='dark'?'selected':'')} aria-pressed={theme==='dark'} onClick={()=>setTheme('dark')}>
          <span className="settings-theme-preview dark-preview"><Moon size={20}/><i/><i/><i/></span><span><b>Dark mode</b><small>Low-light workspace</small></span>{theme==='dark'&&<CheckCircle2 className="settings-choice-check" size={18}/>}
        </button>
      </div>
      <div className="settings-divider"/>
      <div className="settings-inline-setting"><span><b>Default workspace page</b><small>Choose the page opened when you enter the student workspace.</small></span><select value={defaultWorkspace} onChange={(event)=>setDefaultWorkspace(event.target.value as WorkspaceStartPage)} aria-label="Default workspace page">{workspaceOptions.map((option)=><option key={option.value} value={option.value}>{option.label}</option>)}</select></div>
      <div className="settings-selection-help">{workspaceOptions.find((option)=>option.value===defaultWorkspace)?.description} This preference is remembered on this browser.</div>
    </section>

    <div className="settings-section-label"><span>SECURITY</span><span>Protect your account</span></div>
    <section className="settings-card settings-card-advanced settings-security-card">
      <div className="settings-card-heading"><span className="settings-icon"><LockKeyhole size={20}/></span><div><h2>Change password</h2><p>Use a strong password you do not use on other websites. Changing it signs out every active session.</p></div></div>
      <form className="settings-password-form settings-password-form-advanced" noValidate onSubmit={changePassword}>
        <label className="field"><span>Current password</span><input type="password" autoComplete="current-password" {...register('current')}/>{errors.current&&<small className="field-error">{errors.current.message}</small>}</label>
        <label className="field"><span>New password</span><input type="password" autoComplete="new-password" {...register('next')}/>{errors.next&&<small className="field-error">{errors.next.message}</small>}</label>
        <label className="field"><span>Confirm new password</span><input type="password" autoComplete="new-password" {...register('confirm')}/>{errors.confirm&&<small className="field-error">{errors.confirm.message}</small>}</label>
        <div className="settings-password-hint"><ShieldCheck size={15}/> At least 10 characters. Use a unique passphrase that is hard to guess.</div>
        <button disabled={passwordBusy} className="button button-outline" type="submit">{passwordBusy?'Updating password…':'Update password'}</button>
        {passwordMessage&&<BackendNotice>{passwordMessage}</BackendNotice>}
      </form>
    </section>

    <section className="settings-card settings-card-advanced settings-sessions-card">
      <div className="settings-card-heading"><span className="settings-icon"><Monitor size={20}/></span><div><h2>Active sessions</h2><p>Review where your KALIKE account is currently signed in. You can end sessions you no longer recognise.</p></div><button type="button" className="settings-refresh" onClick={()=>void loadSessions()} disabled={sessionsLoading} aria-label="Refresh active sessions"><RefreshCw size={16}/></button></div>
      {sessionsLoading?<div className="settings-sessions-loading">Checking active sessions…</div>:sessionsError?<BackendNotice>{sessionsError}</BackendNotice>:sessions.length===0?<div className="settings-sessions-empty">No active sessions were found.</div>:<div className="settings-session-list">
        {sessions.map((session)=><div className="settings-session-row" key={session.id}>
          <span className="settings-session-device"><Laptop size={19}/></span>
          <div className="settings-session-copy"><div><b>{session.isCurrent?'This device':'Another signed-in session'}</b>{session.isCurrent&&<span className="settings-current-pill"><Check size={12}/> Current</span>}</div><small>Last active {dateLabel(session.lastUsedAt)}</small><small>Signed in {dateLabel(session.createdAt)}</small></div>
          {!session.isCurrent&&<button className="button button-outline button-small settings-revoke-button" type="button" disabled={sessionActionId===session.id} onClick={()=>void revokeSession(session)}>{sessionActionId===session.id?'Ending…':'Sign out'}</button>}
        </div>)}
      </div>}
      {sessionMessage&&<SuccessMessage>{sessionMessage}</SuccessMessage>}{sessionError&&<BackendNotice>{sessionError}</BackendNotice>}
      <div className="settings-session-footnote"><CalendarClock size={14}/> Sessions expire automatically after their security lifetime.</div>
    </section>

    <div className="settings-section-label"><span>ACCOUNT SESSION</span><span>Sign-out controls</span></div>
    <section className="settings-card settings-card-advanced settings-signout-card">
      <div className="settings-card-heading"><span className="settings-icon settings-icon-danger"><LogOut size={20}/></span><div><h2>Sign out of KALIKE</h2><p>Your saved profile, roadmaps and learning progress stay in your account when you sign out.</p></div></div>
      <div className="settings-signout-actions">
        <div><b>Sign out on this device</b><small>End only the session you are using now.</small></div>
        <button type="button" className="button button-outline" onClick={()=>{setLogoutMessage('');setLogoutTarget('current')}}>Sign out</button>
        <div><b>Sign out on all devices</b><small>End every active session connected to this account, including this one.</small></div>
        <button type="button" className="button button-danger" onClick={()=>{setLogoutMessage('');setLogoutTarget('all')}}>Sign out everywhere</button>
      </div>
    </section>

    <div className="settings-foot-links"><Link to="/app/account">My Profile</Link><span>·</span><Link to="/contact">Contact support</Link></div>

    {logoutTarget&&<div className="modal-backdrop" role="presentation" onClick={()=>{if(!logoutBusy)setLogoutTarget(null)}}>
      <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="logout-title" onClick={(event)=>event.stopPropagation()}>
        <h2 id="logout-title">{logoutTarget==='all'?'Sign out on all devices?':'Sign out of KALIKE?'}</h2>
        <p>{logoutTarget==='all'?'Every active session for this account will be ended. You will need to sign in again on each device.':'This device will be signed out. Your other active sessions will remain signed in.'}</p>
        {logoutMessage&&<BackendNotice>{logoutMessage}</BackendNotice>}
        <div className="button-row"><button className="button button-outline" disabled={logoutBusy} onClick={()=>setLogoutTarget(null)}>Cancel</button><button className={logoutTarget==='all'?'button button-danger':'button button-primary'} disabled={logoutBusy} onClick={()=>void confirmSignOut()}>{logoutBusy?'Signing out…':logoutTarget==='all'?'Sign out everywhere':'Sign out'}</button></div>
      </div>
    </div>}
  </div>
}
