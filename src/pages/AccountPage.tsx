import { useCallback, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Download, FileText, Upload, X } from 'lucide-react'
import { BackendNotice, PageTitle, SuccessMessage } from '../components/Common'
import { api, apiBlob, ApiError } from '../lib/api'

const profileTabs=['Personal information','Contact details','College & education','Resume','Skills','Career preferences'] as const
type ProfileTab=typeof profileTabs[number]
const personalSchema=z.object({name:z.string().min(2,'Enter at least 2 characters.'),headline:z.string().max(120,'Keep this under 120 characters.'),about:z.string().max(1000,'Keep this under 1,000 characters.')})
const contactSchema=z.object({email:z.email('Enter a valid email.'),phone:z.string().regex(/^[+]?([0-9][\s-]?){8,14}[0-9]$/,'Enter a valid phone number.'),city:z.string().max(120)})
const educationSchema=z.object({college:z.string().min(2,'Enter your college.'),degree:z.string().min(2,'Enter your degree or program.'),branch:z.string().max(140),graduationYear:z.string().regex(/^(19|20|21)\d{2}$/,'Enter a four-digit year.'),district:z.string().max(120)})
const skillsSchema=z.object({skills:z.string().min(2,'Add at least one skill.')})
const preferenceSchema=z.object({role:z.string().min(2,'Enter a target role.'),location:z.string().min(2,'Enter a preferred location.'),type:z.enum(['Internship','Full-time','Either'])})
type PersonalValues=z.infer<typeof personalSchema>
type ContactValues=z.infer<typeof contactSchema>
type EducationValues=z.infer<typeof educationSchema>
type SkillsValues=z.infer<typeof skillsSchema>
type PreferenceValues=z.infer<typeof preferenceSchema>
type StudentProfile={id:string;fullName:string;email:string;mobile:string;headline:string;about:string;city:string;education:{school?:string;degree?:string;branch?:string;graduationYear?:number;district?:string}[];skills:string[];careerPreferences:{role:string;location:string;type:'Internship'|'Full-time'|'Either'|''};resumeId:string|null}
type ResumeInfo={id:string;fileName:string;mimeType:string;size:number;updatedAt:string}

export default function AccountPage(){
  const [tab,setTab]=useState<ProfileTab>('Personal information')
  const [feedback,setFeedback]=useState('')
  const [loadError,setLoadError]=useState('')
  const [saving,setSaving]=useState(false)
  const [resume,setResume]=useState<ResumeInfo|null>(null)
  const [resumeBusy,setResumeBusy]=useState(false)
  const [resumeError,setResumeError]=useState('')
  const [resumeMessage,setResumeMessage]=useState('')
  const personal=useForm<PersonalValues>({resolver:zodResolver(personalSchema),defaultValues:{name:'',headline:'',about:''}})
  const contact=useForm<ContactValues>({resolver:zodResolver(contactSchema),defaultValues:{email:'',phone:'',city:''}})
  const education=useForm<EducationValues>({resolver:zodResolver(educationSchema),defaultValues:{college:'',degree:'',branch:'',graduationYear:'',district:''}})
  const skills=useForm<SkillsValues>({resolver:zodResolver(skillsSchema),defaultValues:{skills:''}})
  const preferences=useForm<PreferenceValues>({resolver:zodResolver(preferenceSchema),defaultValues:{role:'',location:'',type:'Either'}})

  const refreshProfile=useCallback(async()=>{
    const profile=await api<StudentProfile>('/profiles/me')
    personal.reset({name:profile.fullName,headline:profile.headline??'',about:profile.about??''})
    contact.reset({email:profile.email,phone:profile.mobile,city:profile.city??''})
    const first=profile.education?.[0]
    education.reset({college:first?.school??'',degree:first?.degree??'',branch:first?.branch??'',graduationYear:first?.graduationYear?String(first.graduationYear):'',district:first?.district??''})
    skills.reset({skills:(profile.skills??[]).join(', ')})
    preferences.reset({role:profile.careerPreferences?.role??'',location:profile.careerPreferences?.location??'',type:profile.careerPreferences?.type||'Either'})
  },[contact,education,personal,preferences,skills])

  useEffect(()=>{
    let active=true
    void Promise.all([api<StudentProfile>('/profiles/me'),api<ResumeInfo>('/resumes/me').catch((error)=>{if(error instanceof ApiError&&error.status===404)return null;throw error})]).then(([profile,storedResume])=>{
      if(!active)return
      personal.reset({name:profile.fullName,headline:profile.headline??'',about:profile.about??''})
      contact.reset({email:profile.email,phone:profile.mobile,city:profile.city??''})
      const first=profile.education?.[0]
      education.reset({college:first?.school??'',degree:first?.degree??'',branch:first?.branch??'',graduationYear:first?.graduationYear?String(first.graduationYear):'',district:first?.district??''})
      skills.reset({skills:(profile.skills??[]).join(', ')})
      preferences.reset({role:profile.careerPreferences?.role??'',location:profile.careerPreferences?.location??'',type:profile.careerPreferences?.type||'Either'})
      setResume(storedResume);setLoadError('')
    }).catch((error)=>{if(active)setLoadError(error instanceof Error?error.message:'Profile could not be loaded.')})
    return ()=>{active=false}
  },[contact,education,personal,preferences,skills])

  const save=async(body:Record<string,unknown>)=>{
    setSaving(true);setFeedback('')
    try{await api<StudentProfile>('/profiles/me',{method:'PATCH',body});await refreshProfile();setFeedback('saved')}
    catch(error){setFeedback(error instanceof Error?error.message:'Your changes could not be saved.')}
    finally{setSaving(false)}
  }
  const savePersonal=personal.handleSubmit((values)=>save({fullName:values.name,headline:values.headline,about:values.about}))
  const saveContact=contact.handleSubmit((values)=>save({email:values.email,mobile:values.phone,city:values.city}))
  const saveEducation=education.handleSubmit((values)=>save({education:[{school:values.college,degree:values.degree,branch:values.branch,graduationYear:Number(values.graduationYear),district:values.district}]}))
  const saveSkills=skills.handleSubmit((values)=>save({skills:values.skills.split(',').map((item)=>item.trim()).filter(Boolean)}))
  const savePreferences=preferences.handleSubmit((values)=>save({careerPreferences:values}))

  const handleResume=async(file?:File)=>{
    setResumeError('');setResumeMessage('');if(!file)return
    if(!/\.(pdf|docx)$/i.test(file.name)){setResumeError('Choose a PDF or DOCX file.');return}
    if(file.size>5*1024*1024){setResumeError('Resume must be 5 MB or smaller.');return}
    const form=new FormData();form.append('resume',file);setResumeBusy(true)
    try{const result=await api<ResumeInfo>('/resumes',{method:'POST',body:form});setResume(result);setResumeMessage('Resume uploaded securely to your account.')}
    catch(error){setResumeError(error instanceof Error?error.message:'Resume upload failed.')}
    finally{setResumeBusy(false)}
  }
  const downloadResume=async()=>{
    try{const result=await apiBlob('/resumes/me/download');const url=URL.createObjectURL(result.blob);const link=document.createElement('a');link.href=url;link.download=result.fileName;link.click();URL.revokeObjectURL(url)}
    catch(error){setResumeError(error instanceof Error?error.message:'Resume download failed.')}
  }
  const deleteResume=async()=>{setResumeBusy(true);setResumeError('');setResumeMessage('');try{await api('/resumes/me',{method:'DELETE'});setResume(null);setResumeMessage('Resume deleted from your account.')}catch(error){setResumeError(error instanceof Error?error.message:'Resume could not be deleted.')}finally{setResumeBusy(false)}}

  return <div className="account-page"><PageTitle eyebrow="Your workspace" title="Account" description="Manage the profile information saved to your KALIKE account." />
    {loadError&&<BackendNotice>{loadError}</BackendNotice>}
    <div className="account-layout"><nav className="account-tabs" aria-label="Profile sections">{profileTabs.map((item)=><button className={tab===item?'active':''} key={item} onClick={()=>{setTab(item);setFeedback('')}}>{item}</button>)}</nav><section className="account-panel"><h2>{tab}</h2>
      {tab==='Personal information'&&<form className="form-card account-form" noValidate onSubmit={savePersonal}><label className="field"><span>Full name</span><input autoComplete="name" {...personal.register('name')} placeholder="Your full name" />{personal.formState.errors.name&&<small className="field-error">{personal.formState.errors.name.message}</small>}</label><label className="field"><span>Profile headline</span><input {...personal.register('headline')} placeholder="For example, Computer Science student" />{personal.formState.errors.headline&&<small className="field-error">{personal.formState.errors.headline.message}</small>}</label><label className="field"><span>About you</span><textarea rows={4} {...personal.register('about')} placeholder="A short introduction" />{personal.formState.errors.about&&<small className="field-error">{personal.formState.errors.about.message}</small>}</label><SaveButton saving={saving} feedback={feedback}/></form>}
      {tab==='Contact details'&&<form className="form-card account-form" noValidate onSubmit={saveContact}><label className="field"><span>Email address</span><input type="email" autoComplete="email" {...contact.register('email')} placeholder="you@example.com" />{contact.formState.errors.email&&<small className="field-error">{contact.formState.errors.email.message}</small>}</label><label className="field"><span>Mobile number</span><input type="tel" autoComplete="tel" {...contact.register('phone')} placeholder="+91 98765 43210" />{contact.formState.errors.phone&&<small className="field-error">{contact.formState.errors.phone.message}</small>}</label><label className="field"><span>City</span><input autoComplete="address-level2" {...contact.register('city')} placeholder="City" />{contact.formState.errors.city&&<small className="field-error">{contact.formState.errors.city.message}</small>}</label><SaveButton saving={saving} feedback={feedback}/></form>}
      {tab==='College & education'&&<form className="form-card account-form" noValidate onSubmit={saveEducation}><label className="field"><span>College name</span><input {...education.register('college')} placeholder="College or university" />{education.formState.errors.college&&<small className="field-error">{education.formState.errors.college.message}</small>}</label><div className="form-grid two-col"><label className="field"><span>Degree or program</span><input {...education.register('degree')} placeholder="B.Tech, BCA, MBA…" />{education.formState.errors.degree&&<small className="field-error">{education.formState.errors.degree.message}</small>}</label><label className="field"><span>Branch</span><input {...education.register('branch')} placeholder="Computer Science" /></label><label className="field"><span>Graduation year</span><input {...education.register('graduationYear')} placeholder="2027" inputMode="numeric" />{education.formState.errors.graduationYear&&<small className="field-error">{education.formState.errors.graduationYear.message}</small>}</label></div><label className="field"><span>District</span><input {...education.register('district')} placeholder="District in Karnataka" /></label><SaveButton saving={saving} feedback={feedback}/></form>}
      {tab==='Resume'&&<div className="resume-section"><p className="muted">Upload a PDF or DOCX resume, up to 5 MB. Your resume is private and only available to your account.</p>{resume?<div className="resume-file"><span className="resume-file-icon"><FileText /></span><div><b>{resume.fileName}</b><small>{(resume.size/1024).toFixed(0)} KB · Private account file</small></div><div className="resume-actions"><button className="icon-button" aria-label="Download resume" onClick={()=>void downloadResume()}><Download size={17}/></button><label className="button button-outline button-small">Replace<input hidden type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={resumeBusy} onChange={(event)=>void handleResume(event.target.files?.[0])}/></label><button disabled={resumeBusy} className="icon-button danger-icon" aria-label="Delete resume" onClick={()=>void deleteResume()}><X size={17}/></button></div></div>:<label className="resume-drop"><Upload size={24}/><b>{resumeBusy?'Uploading…':'Choose a resume to upload'}</b><span>PDF or DOCX · up to 5 MB</span><input type="file" disabled={resumeBusy} accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event)=>void handleResume(event.target.files?.[0])}/></label>}{resumeError&&<small className="field-error">{resumeError}</small>}{resumeMessage&&<SuccessMessage>{resumeMessage}</SuccessMessage>}</div>}
      {tab==='Skills'&&<form className="form-card account-form" noValidate onSubmit={saveSkills}><label className="field"><span>Skills</span><textarea rows={5} {...skills.register('skills')} placeholder="Add skills separated by commas"/><small className="field-hint">Example: JavaScript, SQL, communication</small>{skills.formState.errors.skills&&<small className="field-error">{skills.formState.errors.skills.message}</small>}</label><SaveButton saving={saving} feedback={feedback}/></form>}
      {tab==='Career preferences'&&<form className="form-card account-form" noValidate onSubmit={savePreferences}><label className="field"><span>Target role</span><input {...preferences.register('role')} placeholder="Role you’re interested in" />{preferences.formState.errors.role&&<small className="field-error">{preferences.formState.errors.role.message}</small>}</label><label className="field"><span>Preferred location</span><input {...preferences.register('location')} placeholder="City, district or Remote" />{preferences.formState.errors.location&&<small className="field-error">{preferences.formState.errors.location.message}</small>}</label><label className="field"><span>Opportunity type</span><select {...preferences.register('type')}><option>Internship</option><option>Full-time</option><option>Either</option></select>{preferences.formState.errors.type&&<small className="field-error">Choose an opportunity type.</small>}</label><SaveButton saving={saving} feedback={feedback}/></form>}
    </section></div>
  </div>
}
function SaveButton({saving,feedback}:{saving:boolean;feedback:string}){return <><button className="button button-primary" type="submit" disabled={saving}>{saving?'Saving…':'Save changes'}</button>{feedback==='saved'&&<SuccessMessage>Changes saved to your account.</SuccessMessage>}{feedback&&feedback!=='saved'&&<BackendNotice>{feedback}</BackendNotice>}</>}
