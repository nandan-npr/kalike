import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { BackendNotice, PageTitle, SuccessMessage } from '../components/Common'
import { usePreferenceStore } from '../lib/preferences'
import { api } from '../lib/api'
import { useAuth } from '../lib/authContext'

const passwordSchema=z.object({current:z.string().min(1,'Enter your current password.'),next:z.string().min(10,'Use at least 10 characters.'),confirm:z.string().min(1,'Confirm your new password.')}).superRefine((data,ctx)=>{if(data.next!==data.confirm)ctx.addIssue({code:'custom',path:['confirm'],message:'Passwords do not match.'});if(new TextEncoder().encode(data.next).length>72)ctx.addIssue({code:'custom',path:['next'],message:'Password must be at most 72 UTF-8 bytes.'})})
type PasswordValues=z.infer<typeof passwordSchema>
export default function SettingsPage(){
  const theme=usePreferenceStore((store)=>store.theme)
  const emailUpdates=usePreferenceStore((store)=>store.productUpdates)
  const jobAlerts=usePreferenceStore((store)=>store.careerUpdates)
  const setTheme=usePreferenceStore((store)=>store.setTheme)
  const setEmailUpdates=usePreferenceStore((store)=>store.setProductUpdates)
  const setJobAlerts=usePreferenceStore((store)=>store.setCareerUpdates)
  const [passwordMessage,setPasswordMessage]=useState('')
  const [passwordSuccess,setPasswordSuccess]=useState(false)
  const [busy,setBusy]=useState(false)
  const [showLogout,setShowLogout]=useState(false)
  const [logoutMessage,setLogoutMessage]=useState('')
  const [logoutBusy,setLogoutBusy]=useState(false)
  const navigate=useNavigate()
  const {logout}=useAuth()
  const {register,handleSubmit,formState:{errors}}=useForm<PasswordValues>({resolver:zodResolver(passwordSchema)})
  const changePassword=handleSubmit(async(values)=>{setBusy(true);setPasswordMessage('');setPasswordSuccess(false);try{await api('/auth/change-password',{method:'POST',body:{currentPassword:values.current,newPassword:values.next}});setPasswordSuccess(true);setPasswordMessage('Password updated. Please sign in again.');await logout().catch(()=>undefined);navigate('/signin',{replace:true,state:{message:'Password updated. Please sign in again.'}})}catch(error){setPasswordMessage(error instanceof Error?error.message:'Password could not be changed.')}finally{setBusy(false)}})
  const signOut=async()=>{setLogoutBusy(true);setLogoutMessage('');try{await logout();navigate('/signin',{replace:true})}catch(error){setLogoutMessage(error instanceof Error?error.message:'Sign out failed. Please try again.')}finally{setLogoutBusy(false)}}
  return <div className="settings-page"><PageTitle eyebrow="Your workspace" title="Settings" description="Manage preferences and account security." />
    <section className="settings-card"><div><h2>Appearance</h2><p>Choose how KALIKE looks in this session.</p></div><div className="segmented-control" role="group" aria-label="Appearance theme"><button className={theme==='light'?'active':''} aria-pressed={theme==='light'} onClick={()=>setTheme('light')}>Light</button><button className={theme==='dark'?'active':''} aria-pressed={theme==='dark'} onClick={()=>setTheme('dark')}>Dark</button></div></section>
    <section className="settings-card"><div><h2>Privacy preferences</h2><p>These choices remain in the current browser session.</p></div><div className="setting-toggles"><label><span><b>Product updates</b><small>Receive product news when messaging is connected. <em>{emailUpdates?'On for this session':'Off'}</em></small></span><input type="checkbox" checked={emailUpdates} onChange={(event)=>setEmailUpdates(event.target.checked)} /></label><label><span><b>Career opportunity updates</b><small>Receive job alerts when a verified job source is connected. <em>{jobAlerts?'On for this session':'Off'}</em></small></span><input type="checkbox" checked={jobAlerts} onChange={(event)=>setJobAlerts(event.target.checked)} /></label></div></section>
    <section className="settings-card settings-password"><div><h2>Password management</h2><p>Changing your password ends your other active sessions.</p></div><form className="settings-password-form" noValidate onSubmit={changePassword}><label className="field"><span>Current password</span><input type="password" autoComplete="current-password" {...register('current')}/>{errors.current&&<small className="field-error">{errors.current.message}</small>}</label><label className="field"><span>New password</span><input type="password" autoComplete="new-password" {...register('next')}/>{errors.next&&<small className="field-error">{errors.next.message}</small>}</label><label className="field"><span>Confirm new password</span><input type="password" autoComplete="new-password" {...register('confirm')}/>{errors.confirm&&<small className="field-error">{errors.confirm.message}</small>}</label><button disabled={busy} className="button button-outline" type="submit">{busy?'Updating…':'Update password'}</button>{passwordSuccess&&<SuccessMessage>{passwordMessage}</SuccessMessage>}{passwordMessage&&!passwordSuccess&&<BackendNotice>{passwordMessage}</BackendNotice>}</form></section>
    <section className="settings-card logout-card"><div><h2>Sign out</h2><p>End this account session on this device.</p></div><button className="button button-outline" onClick={()=>{setLogoutMessage('');setShowLogout(true)}}>Sign out</button></section>
    <div className="settings-foot-links"><Link to="/app/account">Account profile</Link><span>·</span><Link to="/contact">Contact support</Link></div>
    {showLogout&&<div className="modal-backdrop" role="presentation" onClick={()=>{if(!logoutBusy)setShowLogout(false)}}><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="logout-title" onClick={(event)=>event.stopPropagation()}><h2 id="logout-title">Sign out of KALIKE?</h2><p>Your saved profile and learning progress will remain in your account.</p>{logoutMessage&&<BackendNotice>{logoutMessage}</BackendNotice>}<div className="button-row"><button className="button button-outline" disabled={logoutBusy} onClick={()=>setShowLogout(false)}>Stay here</button><button className="button button-primary" disabled={logoutBusy} onClick={()=>void signOut()}>{logoutBusy?'Signing out…':'Sign out'}</button></div></div></div>}
  </div>
}
