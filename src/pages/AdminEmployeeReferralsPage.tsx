import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, Eye, Pencil, Plus, Search, Trash2, UsersRound, X } from 'lucide-react'
import { BackendNotice, EmptyState, PageTitle } from '../components/Common'
import AdminExcelImport from '../components/AdminExcelImport'
import { api, apiRequest } from '../lib/api'

type ReferralRecord={
  id:string
  name:string
  company:string
  designation:string
  totalExperience:number
  companyExperience:number
  location:string
  email:string
  linkedinUrl:string|null
  skills:string[]
  availability:'open'|'unavailable'
  verified:boolean
  lastVerifiedAt:string|null
  consentConfirmed:boolean
  createdAt:string
}

const employeeSchema=z.object({
  name:z.string().trim().min(2,'Enter the employee’s full name.'),
  company:z.string().trim().min(2,'Enter a company name.'),
  designation:z.string().trim().min(2,'Enter their current designation.'),
  totalExperience:z.number({error:'Enter total years of experience.'}).min(0).max(80),
  companyExperience:z.number({error:'Enter years at the current company.'}).min(0).max(80),
  location:z.string().trim().min(2,'Enter a location.'),
  email:z.email('Enter a professional email address.'),
  linkedinUrl:z.string().refine((value)=>value===''||value.startsWith('https://'),'Use an HTTPS LinkedIn profile URL.'),
  skills:z.string(),
  availability:z.enum(['open','unavailable']),
  verified:z.boolean(),
  lastVerifiedAt:z.string(),
  consentConfirmed:z.boolean(),
}).refine((values)=>values.companyExperience<=values.totalExperience,{message:'Years at the current company cannot exceed total experience.',path:['companyExperience']})

type EmployeeValues=z.infer<typeof employeeSchema>
const blankEmployee:EmployeeValues={name:'',company:'',designation:'',totalExperience:0,companyExperience:0,location:'',email:'',linkedinUrl:'',skills:'',availability:'unavailable',verified:false,lastVerifiedAt:'',consentConfirmed:false}
function employeeValues(record?:ReferralRecord):EmployeeValues{
  return record?{
    name:record.name,
    company:record.company,
    designation:record.designation,
    totalExperience:record.totalExperience,
    companyExperience:record.companyExperience,
    location:record.location,
    email:record.email,
    linkedinUrl:record.linkedinUrl??'',
    skills:record.skills.join(', '),
    availability:record.availability,
    verified:record.verified,
    lastVerifiedAt:record.lastVerifiedAt?.slice(0,10)??'',
    consentConfirmed:record.consentConfirmed,
  }:blankEmployee
}

function Field({label,error,children}:{label:string;error?:string;children:React.ReactNode}){
  return <label className="field admin-field"><span>{label}</span>{children}{error&&<small className="field-error">{error}</small>}</label>
}

function EmployeeForm({record,onSave,onClose}:{record?:ReferralRecord;onSave:(values:EmployeeValues)=>Promise<void>;onClose:()=>void}){
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const {register,handleSubmit,control,setValue,formState:{errors}}=useForm<EmployeeValues>({resolver:zodResolver(employeeSchema),defaultValues:employeeValues(record)})
  const consentConfirmed=useWatch({control,name:'consentConfirmed'})
  const verified=useWatch({control,name:'verified'})
  const consentRegistration=register('consentConfirmed')
  const verificationRegistration=register('verified')
  const fieldError=(key:keyof EmployeeValues)=>errors[key]?.message?.toString()
  const submit=handleSubmit(async(values)=>{
    setBusy(true)
    setError('')
    try{await onSave(values)}
    catch(failure){setError(failure instanceof Error?failure.message:'Employee referral could not be saved.')}
    finally{setBusy(false)}
  })
  return <form className="admin-form" noValidate onSubmit={submit}>
    <div className="form-grid two-col">
      <Field label="Full name" error={fieldError('name')}><input {...register('name')} placeholder="Employee’s full name"/></Field>
      <Field label="Company" error={fieldError('company')}><input {...register('company')} placeholder="Company name"/></Field>
      <Field label="Current designation" error={fieldError('designation')}><input {...register('designation')} placeholder="e.g. Software Engineer"/></Field>
      <Field label="Location" error={fieldError('location')}><input {...register('location')} placeholder="City, state"/></Field>
      <Field label="Total years of experience" error={fieldError('totalExperience')}><input type="number" min="0" max="80" step="0.5" {...register('totalExperience',{valueAsNumber:true})}/></Field>
      <Field label="Years at current company" error={fieldError('companyExperience')}><input type="number" min="0" max="80" step="0.5" {...register('companyExperience',{valueAsNumber:true})}/></Field>
      <Field label="Professional email" error={fieldError('email')}><input type="email" {...register('email')} placeholder="name@company.com"/></Field>
      <Field label="LinkedIn profile (optional)" error={fieldError('linkedinUrl')}><input type="url" {...register('linkedinUrl')} placeholder="https://www.linkedin.com/in/..."/></Field>
      <Field label="Referral availability"><select {...register('availability')}><option value="unavailable">Unavailable</option><option value="open" disabled={!consentConfirmed}>Open to referrals</option></select></Field>
      <Field label="Last verified date"><input type="date" disabled={!verified} {...register('lastVerifiedAt')}/></Field>
    </div>
    <Field label="Areas of expertise / skills (comma separated)" error={fieldError('skills')}><input {...register('skills')} placeholder="JavaScript, product design, data analysis"/></Field>
    <div className="admin-checks referral-admin-checks">
      <label className="check-field"><input type="checkbox" {...consentRegistration} onChange={(event)=>{void consentRegistration.onChange(event);if(!event.target.checked)setValue('availability','unavailable')}}/><span>Employee explicitly agreed to share these professional contact details with KALIKE students</span></label>
      <label className="check-field"><input type="checkbox" {...verificationRegistration} onChange={(event)=>{void verificationRegistration.onChange(event);if(!event.target.checked)setValue('lastVerifiedAt','')}}/><span>Employee details verified</span></label>
    </div>
    <p className="referral-admin-warning">Do not add guessed email addresses or scraped profiles. Contact details become visible only after consent, verification and open availability are all confirmed.</p>
    <div className="button-row"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button disabled={busy} className="button button-primary" type="submit">{busy?'Saving…':record?'Save changes':'Add employee'}</button></div>
    {error&&<BackendNotice>{error}</BackendNotice>}
  </form>
}

function Status({active,label}:{active:boolean;label:string}){
  return <span className={`record-status-pill ${active?'verified':'pending'}`}><CheckCircle2 size={13}/>{label}</span>
}

function ReferralModal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)onClose()}}><section className="admin-modal" role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19}/></button></header><div className="admin-modal-body">{children}</div></section></div>
}

function queryString(values:Record<string,string|undefined>){
  const params=new URLSearchParams()
  Object.entries(values).forEach(([key,value])=>{if(value)params.set(key,value)})
  return params.toString()
}

export default function AdminEmployeeReferralsPage(){
  const [records,setRecords]=useState<ReferralRecord[]>([])
  const [total,setTotal]=useState(0)
  const [pages,setPages]=useState(1)
  const [page,setPage]=useState(1)
  const [name,setName]=useState('')
  const [company,setCompany]=useState('')
  const [designation,setDesignation]=useState('')
  const [location,setLocation]=useState('')
  const [availability,setAvailability]=useState('')
  const [verified,setVerified]=useState('')
  const [consent,setConsent]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [loadError,setLoadError]=useState<{key:string;message:string}|null>(null)
  const [loadedKey,setLoadedKey]=useState('')
  const [refresh,setRefresh]=useState(0)
  const [modal,setModal]=useState<'add'|'edit'|'view'|'delete'|null>(null)
  const [selected,setSelected]=useState<ReferralRecord|null>(null)
  const filters={page:String(page),limit:'20',name:name.trim(),company:company.trim(),designation:designation.trim(),location:location.trim(),availability:availability||undefined,verified:verified||undefined,consentConfirmed:consent||undefined}
  const requestKey=`${queryString(filters)}&_refresh=${refresh}`
  const loading=loadedKey!==requestKey
  const currentError=error||(loadedKey===requestKey&&loadError?.key===requestKey?loadError.message:'')

  useEffect(()=>{
    const controller=new AbortController()
    void apiRequest<ReferralRecord[]>(`/referrals/admin?${requestKey}`,{signal:controller.signal})
      .then((result)=>{setRecords(result.data);setTotal(result.meta?.total??0);setPages(result.meta?.pages??1)})
      .catch((failure:unknown)=>{if(!controller.signal.aborted){setLoadError({key:requestKey,message:failure instanceof Error?failure.message:'Employee referral records could not be loaded.'});setRecords([]);setTotal(0);setPages(1)}})
      .finally(()=>{if(!controller.signal.aborted)setLoadedKey(requestKey)})
    return ()=>controller.abort()
  },[requestKey])

  const save=async(values:EmployeeValues)=>{
    setBusy(true)
    setError('')
    const lastVerifiedAt=values.verified?(values.lastVerifiedAt?new Date(`${values.lastVerifiedAt}T12:00:00.000Z`).toISOString():selected?.lastVerifiedAt??new Date().toISOString()):null
    const payload={
      ...values,
      skills:[...new Set(values.skills.split(',').map((skill)=>skill.trim()).filter(Boolean))],
      linkedinUrl:values.linkedinUrl.trim()||null,
      availability:values.consentConfirmed?values.availability:'unavailable',
      lastVerifiedAt,
    }
    try{
      await api(selected?`/referrals/admin/${selected.id}`:'/referrals/admin',{method:selected?'PUT':'POST',body:payload})
      setModal(null)
      setSelected(null)
      setRefresh((value)=>value+1)
    }catch(failure){
      setError(failure instanceof Error?failure.message:'Employee referral could not be saved.')
      throw failure
    }finally{setBusy(false)}
  }
  const remove=async()=>{
    if(!selected)return
    setBusy(true)
    setError('')
    try{
      await api(`/referrals/admin/${selected.id}`,{method:'DELETE'})
      setModal(null)
      setSelected(null)
      setRefresh((value)=>value+1)
    }catch(failure){setError(failure instanceof Error?failure.message:'Employee record could not be deleted.')}
    finally{setBusy(false)}
  }
  const clearErrorAndPage=(setter:(value:string)=>void)=>(value:string)=>{setter(value);setPage(1)}

  return <div className="admin-page"><PageTitle eyebrow="Administration" title="Employee Referrals" description="Manage consented professional contacts separately from HR contacts and job listings."/>
    {currentError&&<BackendNotice>{currentError}</BackendNotice>}
    <div className="admin-toolbar referral-admin-toolbar">
      <label className="search-field"><Search size={18}/><input aria-label="Search employee name" value={name} onChange={(event)=>clearErrorAndPage(setName)(event.target.value)} placeholder="Employee name"/></label>
      <label className="search-field"><Search size={18}/><input aria-label="Search company" value={company} onChange={(event)=>clearErrorAndPage(setCompany)(event.target.value)} placeholder="Company"/></label>
      <input aria-label="Filter by designation" value={designation} onChange={(event)=>clearErrorAndPage(setDesignation)(event.target.value)} placeholder="Designation"/>
      <input aria-label="Filter by location" value={location} onChange={(event)=>clearErrorAndPage(setLocation)(event.target.value)} placeholder="Location"/>
      <select aria-label="Filter referral availability" value={availability} onChange={(event)=>clearErrorAndPage(setAvailability)(event.target.value)}><option value="">All availability</option><option value="open">Open</option><option value="unavailable">Unavailable</option></select>
      <select aria-label="Filter verification" value={verified} onChange={(event)=>clearErrorAndPage(setVerified)(event.target.value)}><option value="">All verification</option><option value="true">Verified</option><option value="false">Needs verification</option></select>
      <select aria-label="Filter consent" value={consent} onChange={(event)=>clearErrorAndPage(setConsent)(event.target.value)}><option value="">All consent statuses</option><option value="true">Consent confirmed</option><option value="false">Consent not confirmed</option></select>
      <AdminExcelImport entity="referrals" onImported={()=>setRefresh(value=>value+1)}/><button disabled={busy} className="button button-primary" onClick={()=>{setSelected(null);setModal('add')}}><Plus size={17}/> Add employee</button>
    </div>
    <div className="admin-listing-heading"><span>{loading?'Loading records…':`${records.length} shown · ${total} total`}</span><span>Visible to students: consented + verified + open</span></div>
    {records.length?<div className="admin-record-list">{records.map((record)=><article className="admin-record referral-admin-record" key={record.id}>
      <div className="admin-record-main"><span className="record-kind-icon"><UsersRound size={18}/></span><div><h3>{record.name}</h3><p>{record.designation} · {record.company} · {record.location} · {record.email}</p><div className="record-statuses"><Status active={record.consentConfirmed} label={record.consentConfirmed?'Consent confirmed':'No consent'}/><Status active={record.verified} label={record.verified?'Verified':'Needs verification'}/><Status active={record.availability==='open'} label={record.availability==='open'?'Open to referrals':'Unavailable'}/></div></div></div>
      <div className="record-actions"><button className="icon-button" aria-label={`View ${record.name}`} onClick={()=>{setSelected(record);setModal('view')}}><Eye size={17}/></button><button className="icon-button" aria-label={`Edit ${record.name}`} onClick={()=>{setSelected(record);setModal('edit')}}><Pencil size={17}/></button><button className="icon-button danger-icon" aria-label={`Delete ${record.name}`} onClick={()=>{setSelected(record);setModal('delete')}}><Trash2 size={17}/></button></div>
    </article>)}</div>:!loading?<EmptyState title={currentError?'Employee referrals unavailable':name||company||designation||location?'No matching employee records':'No employee referrals yet'} description={currentError?'The server did not return referral records. Try again when it is available.':'Add only employee details that were voluntarily provided and approved for professional outreach. No sample employee records are included.'} action={currentError?<button className="button button-outline" onClick={()=>setRefresh((value)=>value+1)}>Try again</button>:<button className="button button-outline" onClick={()=>{setSelected(null);setModal('add')}}><Plus size={16}/> Add employee</button>}/>:null}
    {pages>1&&<div className="pagination"><button disabled={page===1||loading} onClick={()=>setPage((value)=>value-1)}>Previous</button><span>Page {page} of {pages}</span><button disabled={page>=pages||loading} onClick={()=>setPage((value)=>value+1)}>Next</button></div>}
    {(modal==='add'||modal==='edit')&&<ReferralModal title={modal==='edit'?'Edit employee':'Add employee referral'} onClose={()=>{setModal(null);setError('')}}><EmployeeForm key={selected?.id??'new'} record={modal==='edit'?selected??undefined:undefined} onSave={save} onClose={()=>{setModal(null);setError('')}}/></ReferralModal>}
    {modal==='view'&&selected&&<ReferralModal title={selected.name} onClose={()=>setModal(null)}><div className="record-detail-grid">{[['Company',selected.company],['Designation',selected.designation],['Location',selected.location],['Total experience',`${selected.totalExperience} years`],['Experience at company',`${selected.companyExperience} years`],['Professional email',selected.email],['Referral availability',selected.availability],['Consent',selected.consentConfirmed?'Confirmed':'Not confirmed'],['Verification',selected.verified?'Verified':'Needs verification'],['Last verified',selected.lastVerifiedAt?new Date(selected.lastVerifiedAt).toLocaleDateString():'Not verified'],['Skills',selected.skills.join(', ')||'Not listed']].map(([label,value])=><div key={label}><small>{label}</small><p>{value}</p></div>)}{selected.linkedinUrl&&<div><small>LinkedIn profile</small><p><a href={selected.linkedinUrl} target="_blank" rel="noopener noreferrer">Open profile ↗</a></p></div>}</div><div className="button-row"><button className="button button-outline" onClick={()=>{setModal('edit')}}><Pencil size={15}/> Edit record</button></div></ReferralModal>}
    {modal==='delete'&&selected&&<ReferralModal title="Delete employee record?" onClose={()=>setModal(null)}><p>This permanently removes <b>{selected.name}</b> at {selected.company} from the employee referral directory.</p>{error&&<BackendNotice>{error}</BackendNotice>}<div className="button-row"><button className="button button-outline" onClick={()=>setModal(null)}>Cancel</button><button disabled={busy} className="button button-danger" onClick={()=>void remove()}>{busy?'Deleting…':'Delete record'}</button></div></ReferralModal>}
  </div>
}
