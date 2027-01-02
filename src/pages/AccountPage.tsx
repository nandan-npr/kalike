import { useCallback, useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, BadgeCheck, BriefcaseBusiness, CheckCircle2, Circle, Code2, FileText, GraduationCap, Mail, MapPin, Phone, Pencil, ShieldCheck, Target, Upload, UserRound, Download, X } from 'lucide-react'
import { BackendNotice, PageTitle, SuccessMessage } from '../components/Common'
import { api, apiBlob, apiFileUrl, ApiError } from '../lib/api'
import { useApiQuery } from '../lib/useApiQuery'
import { useAuth } from '../lib/authContext'

const profileTabs=['Personal information','Contact details','College & education','Skills','Career preferences','Resume'] as const
type ProfileTab=typeof profileTabs[number]
const personalSchema=z.object({name:z.string().trim().min(2,'Enter your full name.'),headline:z.string().trim().min(5,'Add a professional headline of at least 5 characters.').max(120,'Keep this under 120 characters.'),about:z.string().max(1000,'Keep this under 1,000 characters.')})
const contactSchema=z.object({email:z.email('Enter a valid email.'),phone:z.string().trim().regex(/^[+]?([0-9][\s-]?){8,14}[0-9]$/,'Enter a valid mobile number.'),city:z.string().trim().min(2,'Enter your city.')})
const educationSchema=z.object({college:z.string().trim().min(2,'Enter your college or university.'),degree:z.string().trim().min(2,'Enter your degree or program.'),branch:z.string().trim().min(2,'Enter your branch or specialization.'),graduationYear:z.string().regex(/^(19|20|21)\d{2}$/,'Enter a valid four-digit graduation year.'),district:z.string().max(120,'Keep this under 120 characters.')})
const skillsSchema=z.object({skills:z.string().trim().refine((value)=>value.split(',').map((item)=>item.trim()).filter(Boolean).length>=3,'Add at least 3 skills, separated by commas.')})
const preferenceSchema=z.object({role:z.string().trim().min(2,'Enter a target role.'),location:z.string().trim().min(2,'Enter a preferred location.'),type:z.enum(['Internship','Full-time','Either'])})
type PersonalValues=z.infer<typeof personalSchema>
type ContactValues=z.infer<typeof contactSchema>
type EducationValues=z.infer<typeof educationSchema>
type SkillsValues=z.infer<typeof skillsSchema>
type PreferenceValues=z.infer<typeof preferenceSchema>
type StudentProfile={id:string;fullName:string;email:string;mobile:string;headline:string;about:string;city:string;education:{school?:string;degree?:string;branch?:string;graduationYear?:number;district?:string}[];skills:string[];careerPreferences:{role:string;location:string;type:'Internship'|'Full-time'|'Either'|''};resumeId:string|null}
type ResumeInfo={id:string;fileName:string;mimeType:string;size:number;updatedAt:string}

const sectionMeta:Record<ProfileTab,{description:string;icon:typeof UserRound;required:boolean}> = {
  'Personal information':{description:'Your name and professional introduction',icon:UserRound,required:true},
  'Contact details':{description:'How employers can reach you',icon:Mail,required:true},
  'College & education':{description:'Your academic background',icon:GraduationCap,required:true},
  'Skills':{description:'Your strongest capabilities',icon:Code2,required:true},
  'Career preferences':{description:'The roles and locations you are targeting',icon:Target,required:true},
  'Resume':{description:'A document you can use when applying',icon:FileText,required:false},
}
const requiredTabs=profileTabs.filter((tab)=>sectionMeta[tab].required)

function getProfileScore(profile:StudentProfile|null){
  if(!profile)return {completed:0,total:15,percentage:0,sections:{} as Record<ProfileTab,boolean>}
  const education=profile.education?.[0]
  const sections:Record<ProfileTab,boolean>={
    'Personal information':Boolean(profile.fullName?.trim()&&profile.headline?.trim().length>=5),
    'Contact details':Boolean(profile.email?.trim()&&profile.mobile?.replace(/\D/g,'').length>=10&&profile.city?.trim().length>=2),
    'College & education':Boolean(education?.school?.trim()&&education?.degree?.trim()&&education?.branch?.trim()&&education?.graduationYear),
    'Skills':(profile.skills?.filter((skill)=>skill.trim()).length??0)>=3,
    'Career preferences':Boolean(profile.careerPreferences?.role?.trim()&&profile.careerPreferences?.location?.trim()&&profile.careerPreferences?.type),
    'Resume':false,
  }
  const educationFields=education?[education.school,education.degree,education.branch].filter((value)=>Boolean(value?.trim())).length+(education.graduationYear?1:0):0
  const completed=(profile.fullName?.trim()?1:0)+(profile.headline?.trim().length>=5?1:0)+(profile.email?.trim()?1:0)+(profile.mobile?.replace(/\D/g,'').length>=10?1:0)+(profile.city?.trim().length>=2?1:0)+educationFields+Math.min(3,profile.skills?.filter((skill)=>skill.trim()).length??0)+(profile.careerPreferences?.role?.trim()?1:0)+(profile.careerPreferences?.location?.trim()?1:0)+(profile.careerPreferences?.type?1:0)
  return {completed,total:15,percentage:Math.round(completed/15*100),sections}
}
function initials(name:string){return name.split(/\s+/).filter(Boolean).slice(0,2).map((part)=>part[0]?.toUpperCase()??'').join('')||'K'}
function FieldLabel({children,optional=false}:{children:string;optional?:boolean}){
  return <span className="account-field-label">{children}<em className={optional?'optional-mark':'required-mark'}>{optional?'Optional':'Required'}</em></span>
}

export default function AccountPage(){
  const {user}=useAuth()
  const [tab,setTab]=useState<ProfileTab>('Personal information')
  const [isEditing,setIsEditing]=useState(false)
  const [feedback,setFeedback]=useState('')
  const [saving,setSaving]=useState(false)
  const [resumeBusy,setResumeBusy]=useState(false)
  const [resumeError,setResumeError]=useState('')
  const [resumeMessage,setResumeMessage]=useState('')
  const personal=useForm<PersonalValues>({resolver:zodResolver(personalSchema),defaultValues:{name:'',headline:'',about:''}})
  const contact=useForm<ContactValues>({resolver:zodResolver(contactSchema),defaultValues:{email:'',phone:'',city:''}})
  const education=useForm<EducationValues>({resolver:zodResolver(educationSchema),defaultValues:{college:'',degree:'',branch:'',graduationYear:'',district:''}})
  const skills=useForm<SkillsValues>({resolver:zodResolver(skillsSchema),defaultValues:{skills:''}})
  const preferences=useForm<PreferenceValues>({resolver:zodResolver(preferenceSchema),defaultValues:{role:'',location:'',type:'Either'}})

  const applyProfile=useCallback((data:StudentProfile)=>{
    personal.reset({name:data.fullName,headline:data.headline??'',about:data.about??''})
    contact.reset({email:data.email,phone:data.mobile??'',city:data.city??''})
    const first=data.education?.[0]
    education.reset({college:first?.school??'',degree:first?.degree??'',branch:first?.branch??'',graduationYear:first?.graduationYear?String(first.graduationYear):'',district:first?.district??''})
    skills.reset({skills:(data.skills??[]).join(', ')})
    preferences.reset({role:data.careerPreferences?.role??'',location:data.careerPreferences?.location??'',type:data.careerPreferences?.type||'Either'})
  },[contact,education,personal,preferences,skills])

  const accountQuery=useApiQuery<{profile:StudentProfile;resume:ResumeInfo|null}>(
    `student:${user?.id??'unknown'}:account-overview`,
    async()=>{
      const [profile,resume]=await Promise.all([
        api<StudentProfile>('/profiles/me'),
        api<ResumeInfo>('/resumes/me').catch((error)=>{if(error instanceof ApiError&&error.status===404)return null;throw error}),
      ])
      return {profile,resume}
    },
    {enabled:Boolean(user?.id),staleTimeMs:45_000},
  )
  const profile=accountQuery.data?.profile??null
  const resume=accountQuery.data?.resume??null
  const isLoadingProfile=accountQuery.isLoading
  const loadError=accountQuery.error?.message??''
  useEffect(()=>{
    if(accountQuery.data&&!isEditing)applyProfile(accountQuery.data.profile)
  },[accountQuery.data,applyProfile,isEditing])

  const save=async(body:Record<string,unknown>)=>{
    setSaving(true);setFeedback('')
    try{const savedProfile=await api<StudentProfile>('/profiles/me',{method:'PATCH',body});accountQuery.setData((current)=>({profile:savedProfile,resume:current?.resume??null}));setFeedback('saved')}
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
    try{const result=await api<ResumeInfo>('/resumes',{method:'POST',body:form,timeoutMs:45000});accountQuery.setData((current)=>current?{...current,resume:result}:current);setResumeMessage('Resume uploaded securely to your account.')}
    catch(error){setResumeError(error instanceof Error?error.message:'Resume upload failed.')}
    finally{setResumeBusy(false)}
  }
  const downloadResume=async()=>{
    setResumeError('')
    try{
      if(navigator.userAgent.includes('KALIKEAndroidApp/')){
        await api<ResumeInfo>('/resumes/me')
        const link=document.createElement('a')
        link.href=apiFileUrl('/resumes/me/download')
        link.style.display='none'
        document.body.appendChild(link)
        link.click()
        link.remove()
        return
      }

      const result=await apiBlob('/resumes/me/download')
      const url=URL.createObjectURL(result.blob)
      const link=document.createElement('a')
      link.href=url
      link.download=result.fileName
      link.style.display='none'
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(()=>URL.revokeObjectURL(url),60_000)
    }catch(error){setResumeError(error instanceof Error?error.message:'Resume download failed.')}
  }
  const deleteResume=async()=>{setResumeBusy(true);setResumeError('');setResumeMessage('');try{await api('/resumes/me',{method:'DELETE'});accountQuery.setData((current)=>current?{...current,resume:null}:current);setResumeMessage('Resume deleted from your account.')}catch(error){setResumeError(error instanceof Error?error.message:'Resume could not be deleted.')}finally{setResumeBusy(false)}}

  const score=useMemo(()=>getProfileScore(profile),[profile])
  const nextIncomplete=requiredTabs.find((item)=>!score.sections[item])??'Resume'
  const activeIndex=profileTabs.indexOf(tab)+1
  const sectionComplete=tab==='Resume'?Boolean(resume):score.sections[tab]


  const firstEducation=profile?.education?.[0]

  return <div className="account-page account-page-advanced">
    <PageTitle eyebrow="YOUR PROFESSIONAL IDENTITY" title="My profile" description={isEditing?"Update the information that represents you professionally.":"Review your professional profile and the information saved in your KALIKE account."} />
    {loadError&&<BackendNotice>{loadError}</BackendNotice>}
    {isLoadingProfile ? <div className="account-profile-loading"><span className="account-loading-dot"/><span>Loading your profile…</span></div> : <>
      <section className="account-profile-hero" aria-label="Profile overview">
        <div className="account-profile-identity">
          <div className="account-avatar">{initials(profile?.fullName??'KALIKE')}</div>
          <div className="account-profile-name"><span className="account-eyebrow"><ShieldCheck size={14}/> STUDENT PROFILE</span><h2>{profile?.fullName||'Your profile'}</h2><p>{profile?.headline||'Add a professional headline to introduce yourself.'}</p><small>{profile?.email||'Your account email'}</small></div>
        </div>
        <div className="account-profile-actions">
          <div className="account-completion">
            <div className="account-completion-top"><span>Profile strength</span><strong>{score.percentage}%</strong></div>
            <div className="account-progress-track" role="progressbar" aria-label="Required profile completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score.percentage}><span style={{width:score.percentage+'%'}}/></div>
            <p>{score.completed} of {score.total} required details completed</p>
          </div>
          {!isEditing ? <button type="button" className="button button-primary account-edit-profile-button" onClick={()=>{setIsEditing(true);setFeedback('')}}><Pencil size={16}/> Edit Profile</button> : <button type="button" className="button button-outline account-edit-profile-button" onClick={()=>{if(profile)applyProfile(profile);setIsEditing(false);setFeedback('')}}>Back to preview</button>}
        </div>
      </section>

      {!isEditing ? <>
        {score.percentage<100&&<div className="account-requirement-note"><BadgeCheck size={17}/><span><b>Strengthen your profile.</b> Complete the remaining required sections to make your profile more useful for your career journey.</span><button type="button" onClick={()=>{setTab(nextIncomplete);setIsEditing(true)}}>Continue <ArrowRight size={14}/></button></div>}
        {feedback==='saved'&&<SuccessMessage>Your profile has been updated.</SuccessMessage>}
        <section className="account-preview-section" aria-label="Profile preview">
          <div className="account-preview-heading"><div><span className="account-section-step">PROFILE PREVIEW</span><h2>Your information</h2><p>This is a preview of the information saved in your KALIKE account.</p></div><span className="account-preview-private"><ShieldCheck size={15}/> Private account view</span></div>
          <div className="account-preview-grid">
            <article className="account-preview-card account-preview-about">
              <div className="account-preview-card-heading"><span className="account-preview-icon"><UserRound size={19}/></span><h3>About me</h3></div>
              <p className="account-preview-body">{profile?.about?.trim()||'You have not added an introduction yet.'}</p>
              {!profile?.about?.trim()&&<button type="button" className="account-preview-add" onClick={()=>{setTab('Personal information');setIsEditing(true)}}>Add introduction <ArrowRight size={14}/></button>}
            </article>

            <article className="account-preview-card">
              <div className="account-preview-card-heading"><span className="account-preview-icon"><Mail size={19}/></span><h3>Contact details</h3></div>
              <div className="account-preview-detail-list">
                <div><Mail size={16}/><span><small>Email address</small><b>{profile?.email||'Not added yet'}</b></span></div>
                <div><Phone size={16}/><span><small>Mobile number</small><b>{profile?.mobile||'Not added yet'}</b></span></div>
                <div><MapPin size={16}/><span><small>Current city</small><b>{profile?.city||'Not added yet'}</b></span></div>
              </div>
            </article>

            <article className="account-preview-card">
              <div className="account-preview-card-heading"><span className="account-preview-icon"><GraduationCap size={20}/></span><h3>Education</h3></div>
              {firstEducation ? <div className="account-preview-education"><b>{firstEducation.degree||'Degree not added'}</b><span>{firstEducation.branch||'Specialisation not added'}</span><p>{firstEducation.school||'College not added'}</p><small>{firstEducation.graduationYear?'Graduation year · '+firstEducation.graduationYear:'Graduation year not added'}{firstEducation.district?' · '+firstEducation.district:''}</small></div> : <div className="account-preview-empty">Your education details have not been added yet.<button type="button" className="account-preview-add" onClick={()=>{setTab('College & education');setIsEditing(true)}}>Add education <ArrowRight size={14}/></button></div>}
            </article>

            <article className="account-preview-card">
              <div className="account-preview-card-heading"><span className="account-preview-icon"><Code2 size={19}/></span><h3>Skills</h3></div>
              {profile?.skills?.length ? <div className="account-preview-skill-list">{profile.skills.map((skill)=><span key={skill}>{skill}</span>)}</div> : <div className="account-preview-empty">No skills added yet.<button type="button" className="account-preview-add" onClick={()=>{setTab('Skills');setIsEditing(true)}}>Add skills <ArrowRight size={14}/></button></div>}
            </article>

            <article className="account-preview-card">
              <div className="account-preview-card-heading"><span className="account-preview-icon"><BriefcaseBusiness size={19}/></span><h3>Career preferences</h3></div>
              <div className="account-preview-detail-list">
                <div><Target size={16}/><span><small>Target role</small><b>{profile?.careerPreferences?.role||'Not selected'}</b></span></div>
                <div><MapPin size={16}/><span><small>Preferred location</small><b>{profile?.careerPreferences?.location||'Not selected'}</b></span></div>
                <div><BriefcaseBusiness size={16}/><span><small>Opportunity type</small><b>{profile?.careerPreferences?.type||'Not selected'}</b></span></div>
              </div>
            </article>

            <article className="account-preview-card">
              <div className="account-preview-card-heading"><span className="account-preview-icon"><FileText size={19}/></span><h3>Resume</h3><span className="account-preview-optional">Optional</span></div>
              {resume ? <div className="account-preview-resume"><FileText size={22}/><span><b>{resume.fileName}</b><small>{(resume.size/1024).toFixed(0)} KB · Updated {new Date(resume.updatedAt).toLocaleDateString('en-IN')}</small></span><button type="button" className="button button-outline button-small" onClick={()=>void downloadResume()}>Download</button></div> : <div className="account-preview-empty">No resume uploaded.<button type="button" className="account-preview-add" onClick={()=>{setTab('Resume');setIsEditing(true)}}>Add resume <ArrowRight size={14}/></button></div>}
            </article>
          </div>
        </section>
      </> : <>
        <div className="account-edit-toolbar"><div><span className="account-section-step">PROFILE EDITOR</span><h2>Edit your profile</h2><p>Choose a section, update your details and save. You can return to the preview whenever you are ready.</p></div><button type="button" className="button button-outline" onClick={()=>{if(profile)applyProfile(profile);setIsEditing(false);setFeedback('')}}>Cancel editing</button></div>
        {score.percentage<100&&<div className="account-requirement-note"><BadgeCheck size={16}/><span><b>Complete the five required sections.</b> Your resume is optional and can be added whenever it is ready.</span></div>}
        <div className="account-layout account-layout-advanced">
          <nav className="account-tabs account-tabs-advanced" aria-label="Profile sections">
            <div className="account-tabs-title"><span>PROFILE SECTIONS</span><small>{requiredTabs.filter((item)=>score.sections[item]).length} / {requiredTabs.length} complete</small></div>
            {profileTabs.map((item)=>{
              const Icon=sectionMeta[item].icon
              const complete=item==='Resume'?Boolean(resume):Boolean(score.sections[item])
              return <button type="button" className={tab===item?'active':''} key={item} onClick={()=>{setTab(item);setFeedback('');setResumeError('');setResumeMessage('')}}>
                <span className="account-tab-icon"><Icon size={18}/></span><span className="account-tab-copy"><b>{item}</b><small>{sectionMeta[item].description}</small></span>
                <span className={'account-tab-status '+(complete?'is-complete':sectionMeta[item].required?'is-pending':'is-optional')}>{complete?<CheckCircle2 size={17}/>:sectionMeta[item].required?<Circle size={16}/>:<span>Optional</span>}</span>
              </button>
            })}
            <div className="account-tabs-foot"><ShieldCheck size={15}/><span>Your profile remains private in your account unless a sharing feature is added later.</span></div>
          </nav>

          <section className="account-panel account-panel-advanced">
            <div className="account-section-heading">
              <div><span className="account-section-step">SECTION {String(activeIndex).padStart(2,'0')} OF 06</span><h2>{tab}</h2><p>{sectionMeta[tab].description}.</p></div>
              <span className={'account-section-state '+(sectionComplete?'is-complete':sectionMeta[tab].required?'is-required':'is-optional')}>{sectionComplete?'Completed':sectionMeta[tab].required?'Required section':'Optional section'}</span>
            </div>

            {tab==='Personal information'&&<form className="form-card account-form account-form-advanced" noValidate onSubmit={savePersonal}>
              <div className="account-form-intro"><h3>Make a strong first impression</h3><p>Your headline appears with your name across your professional profile. Keep it specific and honest.</p></div>
              <label className="field"><FieldLabel>Full name</FieldLabel><input autoComplete="name" required {...personal.register('name')} placeholder="Your full name" aria-invalid={Boolean(personal.formState.errors.name)}/>{personal.formState.errors.name&&<small className="field-error">{personal.formState.errors.name.message}</small>}</label>
              <label className="field"><FieldLabel>Professional headline</FieldLabel><input required maxLength={120} {...personal.register('headline')} placeholder="Example: Computer Science graduate | React developer" aria-invalid={Boolean(personal.formState.errors.headline)}/><small className="field-hint">Use your current education, experience or target specialisation. 120 characters maximum.</small>{personal.formState.errors.headline&&<small className="field-error">{personal.formState.errors.headline.message}</small>}</label>
              <label className="field"><FieldLabel optional>About you</FieldLabel><textarea rows={5} maxLength={1000} {...personal.register('about')} placeholder="Briefly describe your background, interests and what you are learning."/><small className="field-hint">Optional · Up to 1,000 characters.</small>{personal.formState.errors.about&&<small className="field-error">{personal.formState.errors.about.message}</small>}</label>
              <SaveButton saving={saving} feedback={feedback}/>
            </form>}

            {tab==='Contact details'&&<form className="form-card account-form account-form-advanced" noValidate onSubmit={saveContact}>
              <div className="account-form-intro"><h3>Keep your contact information current</h3><p>Use details you can access. Your email is the sign-in address associated with this account.</p></div>
              <div className="account-form-grid"><label className="field"><FieldLabel>Email address</FieldLabel><input type="email" autoComplete="email" required {...contact.register('email')} placeholder="you@example.com" aria-invalid={Boolean(contact.formState.errors.email)}/>{contact.formState.errors.email&&<small className="field-error">{contact.formState.errors.email.message}</small>}</label>
              <label className="field"><FieldLabel>Mobile number</FieldLabel><input type="tel" autoComplete="tel" required {...contact.register('phone')} placeholder="+91 98765 43210" aria-invalid={Boolean(contact.formState.errors.phone)}/><small className="field-hint">Include your country code when applicable.</small>{contact.formState.errors.phone&&<small className="field-error">{contact.formState.errors.phone.message}</small>}</label>
              <label className="field"><FieldLabel>Current city</FieldLabel><input autoComplete="address-level2" required {...contact.register('city')} placeholder="Example: Mysuru" aria-invalid={Boolean(contact.formState.errors.city)}/>{contact.formState.errors.city&&<small className="field-error">{contact.formState.errors.city.message}</small>}</label></div>
              <SaveButton saving={saving} feedback={feedback}/>
            </form>}

            {tab==='College & education'&&<form className="form-card account-form account-form-advanced" noValidate onSubmit={saveEducation}>
              <div className="account-form-intro"><h3>Your academic background</h3><p>Add your most recent or current qualification. These details help keep your profile accurate.</p></div>
              <label className="field"><FieldLabel>College or university</FieldLabel><input required {...education.register('college')} placeholder="College or university name" aria-invalid={Boolean(education.formState.errors.college)}/>{education.formState.errors.college&&<small className="field-error">{education.formState.errors.college.message}</small>}</label>
              <div className="account-form-grid"><label className="field"><FieldLabel>Degree or program</FieldLabel><input required {...education.register('degree')} placeholder="BE, BTech, BCA, MBA…" aria-invalid={Boolean(education.formState.errors.degree)}/>{education.formState.errors.degree&&<small className="field-error">{education.formState.errors.degree.message}</small>}</label>
              <label className="field"><FieldLabel>Branch / specialization</FieldLabel><input required {...education.register('branch')} placeholder="Computer Science and Engineering" aria-invalid={Boolean(education.formState.errors.branch)}/>{education.formState.errors.branch&&<small className="field-error">{education.formState.errors.branch.message}</small>}</label>
              <label className="field"><FieldLabel>Graduation year</FieldLabel><input required {...education.register('graduationYear')} placeholder="2026" inputMode="numeric" maxLength={4} aria-invalid={Boolean(education.formState.errors.graduationYear)}/>{education.formState.errors.graduationYear&&<small className="field-error">{education.formState.errors.graduationYear.message}</small>}</label>
              <label className="field"><FieldLabel optional>District</FieldLabel><input {...education.register('district')} placeholder="District" aria-invalid={Boolean(education.formState.errors.district)}/>{education.formState.errors.district&&<small className="field-error">{education.formState.errors.district.message}</small>}</label></div>
              <SaveButton saving={saving} feedback={feedback}/>
            </form>}

            {tab==='Skills'&&<form className="form-card account-form account-form-advanced" noValidate onSubmit={saveSkills}>
              <div className="account-form-intro"><h3>Show what you can work with</h3><p>Add at least three skills. Include technical skills and relevant tools you can genuinely use.</p></div>
              <label className="field"><FieldLabel>Skills (minimum 3)</FieldLabel><textarea rows={5} required {...skills.register('skills')} placeholder="JavaScript, React, Python, SQL, Excel…" aria-invalid={Boolean(skills.formState.errors.skills)}/><small className="field-hint">Separate each skill with a comma. Example: JavaScript, React, Git.</small>{skills.formState.errors.skills&&<small className="field-error">{skills.formState.errors.skills.message}</small>}</label>
              <div className="account-skills-tip"><Code2 size={18}/><span><b>Be precise.</b> Add specific tools, languages and methods instead of broad claims such as “computer skills”.</span></div>
              <SaveButton saving={saving} feedback={feedback}/>
            </form>}

            {tab==='Career preferences'&&<form className="form-card account-form account-form-advanced" noValidate onSubmit={savePreferences}>
              <div className="account-form-intro"><h3>Tell us what opportunity you want</h3><p>These preferences help KALIKE keep career discovery relevant. You can update them as your goals change.</p></div>
              <label className="field"><FieldLabel>Target role</FieldLabel><input required {...preferences.register('role')} placeholder="Example: Frontend Developer, Graduate Engineer Trainee" aria-invalid={Boolean(preferences.formState.errors.role)}/>{preferences.formState.errors.role&&<small className="field-error">{preferences.formState.errors.role.message}</small>}</label>
              <label className="field"><FieldLabel>Preferred location</FieldLabel><input required {...preferences.register('location')} placeholder="City, state, multiple locations or Remote" aria-invalid={Boolean(preferences.formState.errors.location)}/>{preferences.formState.errors.location&&<small className="field-error">{preferences.formState.errors.location.message}</small>}</label>
              <label className="field"><FieldLabel>Opportunity type</FieldLabel><select required {...preferences.register('type')}><option value="Either">Internship or full-time</option><option value="Internship">Internship</option><option value="Full-time">Full-time</option></select>{preferences.formState.errors.type&&<small className="field-error">Choose an opportunity type.</small>}</label>
              <SaveButton saving={saving} feedback={feedback}/>
            </form>}

            {tab==='Resume'&&<div className="resume-section resume-section-advanced"><div className="account-form-intro"><h3>Keep your resume ready</h3><p>A resume is recommended for applications, but it is not required to complete your KALIKE profile.</p></div><div className="account-resume-privacy"><ShieldCheck size={18}/><span><b>Private by default</b><small>Your file is stored securely and is available only through your authenticated account.</small></span><span className="optional-pill">OPTIONAL</span></div>{resume?<div className="resume-file"><span className="resume-file-icon"><FileText /></span><div><b>{resume.fileName}</b><small>{(resume.size/1024).toFixed(0)} KB · Private account file</small></div><div className="resume-actions"><button className="icon-button" aria-label="Download resume" onClick={()=>void downloadResume()}><Download size={17}/></button><label className="button button-outline button-small">Replace<input hidden type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" disabled={resumeBusy} onChange={(event)=>void handleResume(event.target.files?.[0])}/></label><button disabled={resumeBusy} className="icon-button danger-icon" aria-label="Delete resume" onClick={()=>void deleteResume()}><X size={17}/></button></div></div>:<label className="resume-drop resume-drop-advanced"><Upload size={25}/><b>{resumeBusy?'Uploading…':'Upload your resume'}</b><span>PDF or DOCX · up to 5 MB</span><input type="file" disabled={resumeBusy} accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(event)=>void handleResume(event.target.files?.[0])}/></label>}{resumeError&&<small className="field-error">{resumeError}</small>}{resumeMessage&&<SuccessMessage>{resumeMessage}</SuccessMessage>}</div>}
          </section>
        </div>
      </>}
    </>}
  </div>
}
function SaveButton({saving,feedback}:{saving:boolean;feedback:string}){return <div className="account-save-row"><button className="button button-primary" type="submit" disabled={saving}>{saving?'Saving…':'Save section'}</button>{feedback==='saved'&&<SuccessMessage>Changes saved to your account.</SuccessMessage>}{feedback&&feedback!=='saved'&&<BackendNotice>{feedback}</BackendNotice>}</div>}
