import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ClipboardList, Eye, FileUp, Link as LinkIcon, Pencil, Search, Trash2, Upload, X } from 'lucide-react'
import { BackendNotice, EmptyState, PageTitle } from '../components/Common'
import { api, apiRequest } from '../lib/api'

type LeadStatus='research_lead'|'contacted'|'qualified'|'rejected'|'promoted'
type EmploymentStatus='pending'|'verified'|'not_current'
type ConsentStatus='not_obtained'|'confirmed'|'withdrawn'
type Availability='unknown'|'open'|'unavailable'
type Lead={
  id:string
  sourceLeadId:string|null
  name:string
  company:string
  companySegment:string
  designation:string
  experienceEvidence:string
  location:string
  linkedinUrl:string|null
  publicEmail:string
  publicEmailSourceUrl:string
  publicEmailType:string
  emailVerificationStatus:'not_obtained'|'not_tested'|'verified'|'undeliverable'
  researchBatch:'batch_1'|'batch_2'|'manual'
  evidenceNotes:string
  leadStatus:LeadStatus
  employmentVerificationStatus:EmploymentStatus
  confirmedCompany:string
  confirmedDesignation:string
  verificationDate:string|null
  confirmedTotalExperience:number|null
  confirmedCompanyExperience:number|null
  professionalEmail:string
  emailProvidedByEmployee:boolean
  emailConfirmed:boolean
  consentStatus:ConsentStatus
  consentConfirmedAt:string|null
  referralAvailability:Availability
  studentVisible:boolean
  promotedReferralId:string|null
  createdAt:string
  updatedAt:string
}
type ImportPreview={
  summary:{totalExamined:number;ready:number;duplicate:number;invalid:number;manualReview:number;databaseChecked:boolean}
  workbooks:{batch:string;valid:number;invalid:number}[]
  invalidRows:{batch:string;row:number;message:string}[]
  preview:{sourceLeadId:string;name:string;company:string;designation:string;location:string;researchBatch:string}[]
}
type ImportResult={
  summary:{totalExamined:number;imported:number;duplicate:number;invalid:number;manualReview:number}
  workbooks:{batch:string;valid:number;invalid:number}[]
  invalidRows:{batch:string;row:number;message:string}[]
}

const leadLabels:Record<LeadStatus,string>={research_lead:'Research Lead',contacted:'Contacted',qualified:'Qualified',rejected:'Rejected',promoted:'Promoted'}
const employmentLabels:Record<EmploymentStatus,string>={pending:'Pending',verified:'Verified',not_current:'Not current'}
const consentLabels:Record<ConsentStatus,string>={not_obtained:'Not obtained',confirmed:'Confirmed',withdrawn:'Withdrawn'}
const dateValue=(value:string|null)=>value?new Date(value).toISOString().slice(0,10):''
const datePayload=(value:string)=>value?new Date(`${value}T12:00:00.000Z`).toISOString():null
const escapeQuery=(value:string)=>value.trim()

function LeadModal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)onClose()}}><section className="admin-modal lead-modal" role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19}/></button></header><div className="admin-modal-body">{children}</div></section></div>
}

function Field({label,children}:{label:string;children:React.ReactNode}){
  return <label className="field admin-field"><span>{label}</span>{children}</label>
}

function Status({value,label}:{value:string;label:string}){
  const positive=['verified','confirmed','open'].includes(value)
  return <span className={`record-status-pill ${positive?'verified':'pending'}`}><CheckCircle2 size={13}/>{label}</span>
}

function readyToPromote(lead:Lead){
  return lead.employmentVerificationStatus==='verified'&&Boolean(lead.confirmedCompany&&lead.confirmedDesignation&&lead.verificationDate)&&lead.confirmedTotalExperience!==null&&lead.confirmedCompanyExperience!==null&&Boolean(lead.professionalEmail&&lead.emailProvidedByEmployee&&lead.emailConfirmed)&&lead.consentStatus==='confirmed'&&Boolean(lead.consentConfirmedAt)&&lead.referralAvailability==='open'&&lead.leadStatus!=='rejected'
}

export default function AdminEmployeeLeadsPage(){
  const [leads,setLeads]=useState<Lead[]>([])
  const [total,setTotal]=useState(0)
  const [pages,setPages]=useState(1)
  const [page,setPage]=useState(1)
  const [search,setSearch]=useState('')
  const [company,setCompany]=useState('')
  const [companySegment,setCompanySegment]=useState('')
  const [email,setEmail]=useState('')
  const [location,setLocation]=useState('')
  const [minExperience,setMinExperience]=useState('')
  const [maxExperience,setMaxExperience]=useState('')
  const [verification,setVerification]=useState('')
  const [emailVerification,setEmailVerification]=useState('')
  const [consent,setConsent]=useState('')
  const [availability,setAvailability]=useState('')
  const [researchBatch,setResearchBatch]=useState('')
  const [leadStatus,setLeadStatus]=useState('')
  const [selectedIds,setSelectedIds]=useState<string[]>([])
  const [bulkLeadStatus,setBulkLeadStatus]=useState('')
  const [bulkVerification,setBulkVerification]=useState('')
  const [bulkEmailVerification,setBulkEmailVerification]=useState('')
  const [bulkConsent,setBulkConsent]=useState('')
  const [busy,setBusy]=useState(false)
  const [loadedKey,setLoadedKey]=useState('')
  const [loadError,setLoadError]=useState<{key:string;message:string}|null>(null)
  const [actionError,setActionError]=useState('')
  const [refresh,setRefresh]=useState(0)
  const [modal,setModal]=useState<'view'|'edit'|'delete'|'import'|null>(null)
  const [selected,setSelected]=useState<Lead|null>(null)
  const [batch1File,setBatch1File]=useState<File|null>(null)
  const [batch2File,setBatch2File]=useState<File|null>(null)
  const [preview,setPreview]=useState<ImportPreview|null>(null)
  const [importResult,setImportResult]=useState<ImportResult|null>(null)
  const [importError,setImportError]=useState('')

  const query=useMemo(()=>{
    const values:Record<string,string>={page:String(page),limit:'20'}
    const terms:{[key:string]:string}={q:escapeQuery(search),company:escapeQuery(company),companySegment:escapeQuery(companySegment),email:escapeQuery(email),location:escapeQuery(location),minExperience,maxExperience,employmentVerificationStatus:verification,emailVerificationStatus:emailVerification,consentStatus:consent,referralAvailability:availability,researchBatch,leadStatus}
    Object.entries(terms).forEach(([key,value])=>{if(value)values[key]=value})
    return new URLSearchParams(values).toString()
  },[page,search,company,companySegment,email,location,minExperience,maxExperience,verification,emailVerification,consent,availability,researchBatch,leadStatus])
  const requestKey=`${query}&_refresh=${refresh}`
  const loading=loadedKey!==requestKey
  const currentError=actionError||(loadedKey===requestKey&&loadError?.key===requestKey?loadError.message:'')

  useEffect(()=>{
    const controller=new AbortController()
    void apiRequest<Lead[]>(`/employee-leads/admin?${requestKey}`,{signal:controller.signal})
      .then((result)=>{setLeads(result.data);setTotal(result.meta?.total??0);setPages(result.meta?.pages??1);setSelectedIds([])})
      .catch((failure:unknown)=>{if(!controller.signal.aborted){setLoadError({key:requestKey,message:failure instanceof Error?failure.message:'Employee leads could not be loaded.'});setLeads([]);setTotal(0);setPages(1)}})
      .finally(()=>{if(!controller.signal.aborted)setLoadedKey(requestKey)})
    return ()=>controller.abort()
  },[requestKey])

  const resetPage=(setter:(value:string)=>void)=>(value:string)=>{setter(value);setPage(1)}
  const toggleSelected=(id:string)=>setSelectedIds((ids)=>ids.includes(id)?ids.filter((item)=>item!==id):[...ids,id])
  const save=async(event:React.FormEvent<HTMLFormElement>)=>{
    event.preventDefault()
    if(!selected)return
    const form=new FormData(event.currentTarget)
    const email=form.get('professionalEmail')?.toString().trim()??''
    const status=form.get('consentStatus')?.toString() as ConsentStatus
    const availability=form.get('referralAvailability')?.toString() as Availability
    const payload={
      name:form.get('name')?.toString().trim(),
      company:form.get('company')?.toString().trim(),
      companySegment:form.get('companySegment')?.toString().trim()??'',
      designation:form.get('designation')?.toString().trim(),
      experienceEvidence:form.get('experienceEvidence')?.toString().trim(),
      location:form.get('location')?.toString().trim(),
      linkedinUrl:form.get('linkedinUrl')?.toString().trim(),
      publicEmail:form.get('publicEmail')?.toString().trim().toLowerCase(),
      publicEmailSourceUrl:form.get('publicEmailSourceUrl')?.toString().trim(),
      publicEmailType:form.get('publicEmailType')?.toString().trim(),
      emailVerificationStatus:form.get('emailVerificationStatus')?.toString(),
      researchBatch:form.get('researchBatch')?.toString(),
      evidenceNotes:form.get('evidenceNotes')?.toString().trim()??'',
      leadStatus:form.get('leadStatus')?.toString(),
      employmentVerificationStatus:form.get('employmentVerificationStatus')?.toString(),
      confirmedCompany:form.get('confirmedCompany')?.toString().trim()??'',
      confirmedDesignation:form.get('confirmedDesignation')?.toString().trim()??'',
      verificationDate:datePayload(form.get('verificationDate')?.toString()??''),
      confirmedTotalExperience:form.get('confirmedTotalExperience')?.toString()?Number(form.get('confirmedTotalExperience')):null,
      confirmedCompanyExperience:form.get('confirmedCompanyExperience')?.toString()?Number(form.get('confirmedCompanyExperience')):null,
      professionalEmail:email,
      emailProvidedByEmployee:form.get('emailProvidedByEmployee')==='on',
      emailConfirmed:form.get('emailConfirmed')==='on',
      consentStatus:status,
      consentConfirmedAt:datePayload(form.get('consentConfirmedAt')?.toString()??''),
      referralAvailability:availability,
      studentVisible:form.get('studentVisible')==='on',
    }
    setBusy(true);setActionError('')
    try{
      await api(`/employee-leads/admin/${selected.id}`,{method:'PUT',body:payload})
      setModal(null);setSelected(null);setRefresh((value)=>value+1)
    }catch(error){setActionError(error instanceof Error?error.message:'Employee lead could not be saved.')}
    finally{setBusy(false)}
  }
  const remove=async()=>{
    if(!selected)return
    setBusy(true);setActionError('')
    try{await api(`/employee-leads/admin/${selected.id}`,{method:'DELETE'});setModal(null);setSelected(null);setRefresh((value)=>value+1)}
    catch(error){setActionError(error instanceof Error?error.message:'Employee lead could not be deleted.')}
    finally{setBusy(false)}
  }
  const promote=async(lead:Lead)=>{
    setBusy(true);setActionError('')
    try{await api(`/employee-leads/admin/${lead.id}/promote`,{method:'POST'});setRefresh((value)=>value+1);setSelected(null);setModal(null)}
    catch(error){setActionError(error instanceof Error?error.message:'Employee lead could not be promoted.')}
    finally{setBusy(false)}
  }
  const importFiles=()=>{
    const body=new FormData()
    if(batch1File)body.append('files',batch1File)
    if(batch2File)body.append('files',batch2File)
    return body
  }
  const applyBulk=async()=>{
    const updates:{leadStatus?:string;employmentVerificationStatus?:string;emailVerificationStatus?:string;consentStatus?:string}={}
    if(bulkLeadStatus)updates.leadStatus=bulkLeadStatus
    if(bulkVerification)updates.employmentVerificationStatus=bulkVerification
    if(bulkEmailVerification)updates.emailVerificationStatus=bulkEmailVerification
    if(bulkConsent)updates.consentStatus=bulkConsent
    if(!selectedIds.length||!Object.keys(updates).length){setActionError('Select leads and at least one status to update.');return}
    setBusy(true);setActionError('')
    try{
      await api('/employee-leads/admin/bulk-status',{method:'POST',body:{ids:selectedIds,updates}})
      setBulkLeadStatus('');setBulkVerification('');setBulkEmailVerification('');setBulkConsent('');setRefresh((value)=>value+1)
    }catch(error){setActionError(error instanceof Error?error.message:'Bulk status update failed.')}
    finally{setBusy(false)}
  }
  const previewImport=async()=>{
    if(!batch2File){setImportError('Choose the Batch 2 “Email Leads” workbook.');return}
    setBusy(true);setImportError('');setImportResult(null)
    try{
      const body=importFiles()
      const response=await apiRequest<ImportPreview>('/employee-leads/admin/import/preview',{method:'POST',body})
      setPreview(response.data)
    }catch(error){setImportError(error instanceof Error?error.message:'Workbook preview failed.')}
    finally{setBusy(false)}
  }
  const runImport=async()=>{
    if(!batch2File){setImportError('Choose the Batch 2 “Email Leads” workbook.');return}
    setBusy(true);setImportError('')
    try{
      const body=importFiles()
      const response=await apiRequest<ImportResult>('/employee-leads/admin/import',{method:'POST',body})
      setImportResult(response.data);setPreview(null);setRefresh((value)=>value+1)
    }catch(error){setImportError(error instanceof Error?error.message:'Workbook import failed.')}
    finally{setBusy(false)}
  }
  const openModal=(type:'view'|'edit'|'delete',lead:Lead)=>{setSelected(lead);setActionError('');setModal(type)}
  const pageHasAllSelected=leads.length>0&&leads.every((lead)=>selectedIds.includes(lead.id))

  return <div className="admin-page">
    <PageTitle eyebrow="Administration" title="Employee Leads" description="Manage public research profiles separately from verified, consented referral contacts."/>
    {currentError&&<BackendNotice>{currentError}</BackendNotice>}
    <section className="lead-import-panel">
      <div><h2><FileUp size={18}/> Import public-email profiles</h2><p>Only employee records with valid public email addresses are imported into the student research directory; public emails do not confirm referral availability.</p></div>
      <button className="button button-outline" onClick={()=>{setBatch1File(null);setBatch2File(null);setPreview(null);setImportResult(null);setImportError('');setModal('import')}}><Upload size={16}/> Import Batch 2</button>
    </section>
    <div className="lead-toolbar">
      <label className="search-field"><Search size={17}/><input aria-label="Search employee leads" value={search} onChange={(event)=>resetPage(setSearch)(event.target.value)} placeholder="Search name or profile evidence"/></label>
      <input aria-label="Filter by company" value={company} onChange={(event)=>resetPage(setCompany)(event.target.value)} placeholder="Company"/>
      <input aria-label="Filter by company category" value={companySegment} onChange={(event)=>resetPage(setCompanySegment)(event.target.value)} placeholder="Company category"/>
      <input aria-label="Search public email" type="email" value={email} onChange={(event)=>resetPage(setEmail)(event.target.value)} placeholder="Public email"/>
      <input aria-label="Filter by location" value={location} onChange={(event)=>resetPage(setLocation)(event.target.value)} placeholder="Location"/>
      <input aria-label="Minimum verified experience" type="number" min="0" max="80" value={minExperience} onChange={(event)=>resetPage(setMinExperience)(event.target.value)} placeholder="Min verified years"/>
      <input aria-label="Maximum verified experience" type="number" min="0" max="80" value={maxExperience} onChange={(event)=>resetPage(setMaxExperience)(event.target.value)} placeholder="Max verified years"/>
      <select aria-label="Filter employment verification" value={verification} onChange={(event)=>resetPage(setVerification)(event.target.value)}><option value="">All verification</option><option value="pending">Pending</option><option value="verified">Verified</option><option value="not_current">Not current</option></select>
      <select aria-label="Filter public email verification" value={emailVerification} onChange={(event)=>resetPage(setEmailVerification)(event.target.value)}><option value="">All email statuses</option><option value="not_obtained">Not obtained</option><option value="not_tested">Not tested</option><option value="verified">Independently verified</option><option value="undeliverable">Undeliverable</option></select>
      <select aria-label="Filter employee consent" value={consent} onChange={(event)=>resetPage(setConsent)(event.target.value)}><option value="">All consent</option><option value="not_obtained">Not obtained</option><option value="confirmed">Confirmed</option><option value="withdrawn">Withdrawn</option></select>
      <select aria-label="Filter referral availability" value={availability} onChange={(event)=>resetPage(setAvailability)(event.target.value)}><option value="">All referral availability</option><option value="unknown">Unknown</option><option value="open">Open</option><option value="unavailable">Unavailable</option></select>
      <select aria-label="Filter research batch" value={researchBatch} onChange={(event)=>resetPage(setResearchBatch)(event.target.value)}><option value="">All batches</option><option value="batch_1">Batch 1</option><option value="batch_2">Batch 2</option><option value="manual">Manual entry</option></select>
      <select aria-label="Filter lead status" value={leadStatus} onChange={(event)=>resetPage(setLeadStatus)(event.target.value)}><option value="">All lead statuses</option>{Object.entries(leadLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
    </div>
    <div className="admin-listing-heading"><span>{loading?'Loading leads…':`${leads.length} shown · ${total} total`}</span><span>Public directory visibility is independent of referral consent</span></div>
    {selectedIds.length>0&&<section className="lead-bulk-bar" aria-label="Bulk status update">
      <b>{selectedIds.length} selected</b>
      <select aria-label="Bulk lead status" value={bulkLeadStatus} onChange={(event)=>setBulkLeadStatus(event.target.value)}><option value="">Lead status…</option><option value="research_lead">Research Lead</option><option value="contacted">Contacted</option><option value="qualified">Qualified</option><option value="rejected">Rejected</option></select>
      <select aria-label="Bulk employment verification" value={bulkVerification} onChange={(event)=>setBulkVerification(event.target.value)}><option value="">Verification…</option><option value="pending">Pending</option><option value="not_current">Not current</option></select>
      <select aria-label="Bulk public email verification" value={bulkEmailVerification} onChange={(event)=>setBulkEmailVerification(event.target.value)}><option value="">Email check…</option><option value="not_tested">Not tested</option><option value="undeliverable">Undeliverable</option></select>
      <select aria-label="Bulk consent status" value={bulkConsent} onChange={(event)=>setBulkConsent(event.target.value)}><option value="">Consent…</option><option value="not_obtained">Not obtained</option><option value="withdrawn">Withdrawn</option></select>
      <button disabled={busy} className="button button-primary" onClick={()=>void applyBulk()}>Apply statuses</button>
    </section>}
    {leads.length>0?<div className="admin-record-list lead-record-list">
      <div className="lead-select-all"><label><input type="checkbox" checked={pageHasAllSelected} onChange={()=>setSelectedIds((ids)=>pageHasAllSelected?ids.filter((id)=>!leads.some((lead)=>lead.id===id)):[...new Set([...ids,...leads.map((lead)=>lead.id)])])}/> Select this page</label></div>
      {leads.map((lead)=><article className="admin-record lead-record" key={lead.id}>
        <label className="lead-select"><input type="checkbox" aria-label={`Select ${lead.name}`} checked={selectedIds.includes(lead.id)} onChange={()=>toggleSelected(lead.id)}/></label>
        <div className="admin-record-main"><span className="record-kind-icon"><ClipboardList size={18}/></span><div><h3>{lead.name}</h3><p>{lead.designation} · {lead.company} · {lead.location} · {lead.companySegment||'Category unknown'} · {lead.researchBatch.replace('_',' ')}</p><p>{lead.publicEmail||'No public email'}{lead.publicEmail&&` · ${lead.emailVerificationStatus.replace('_',' ')}`}</p><div className="record-statuses"><Status value={lead.leadStatus} label={leadLabels[lead.leadStatus]}/><Status value={lead.employmentVerificationStatus} label={employmentLabels[lead.employmentVerificationStatus]}/><Status value={lead.consentStatus} label={consentLabels[lead.consentStatus]}/><Status value={lead.referralAvailability} label={lead.referralAvailability==='open'?'Open':lead.referralAvailability==='unavailable'?'Unavailable':'Availability unknown'}/></div></div></div>
        <div className="lead-record-links">{lead.linkedinUrl&&<a href={lead.linkedinUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ${lead.name} LinkedIn profile`}><LinkIcon size={15}/> LinkedIn</a>}{lead.publicEmailSourceUrl&&<a href={lead.publicEmailSourceUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open ${lead.name} public email source`}>Email source ↗</a>}</div>
        <div className="record-actions"><button className="icon-button" aria-label={`View ${lead.name}`} onClick={()=>openModal('view',lead)}><Eye size={17}/></button><button className="icon-button" aria-label={`Edit ${lead.name}`} onClick={()=>openModal('edit',lead)}><Pencil size={17}/></button><button className="icon-button danger-icon" aria-label={`Delete ${lead.name}`} onClick={()=>openModal('delete',lead)}><Trash2 size={17}/></button></div>
      </article>)}
    </div>:!loading?<EmptyState title={currentError?'Employee leads unavailable':search||company||companySegment||email||location||minExperience||maxExperience||verification||emailVerification||consent||availability||researchBatch||leadStatus?'No matching employee leads':'No employee research leads yet'} description={currentError?'The server did not return employee lead records. Try again when it is available.':'Import the two research workbooks to add private leads. Review sheets, summaries and the blank import template are excluded.'} action={currentError?<button className="button button-outline" onClick={()=>setRefresh((value)=>value+1)}>Try again</button>:<button className="button button-outline" onClick={()=>{setBatch1File(null);setBatch2File(null);setPreview(null);setImportResult(null);setModal('import')}}><Upload size={16}/> Import both batches</button>}/>:null}
    {pages>1&&<div className="pagination"><button disabled={page===1||loading} onClick={()=>setPage((value)=>value-1)}>Previous</button><span>Page {page} of {pages}</span><button disabled={page>=pages||loading} onClick={()=>setPage((value)=>value+1)}>Next</button></div>}

    {modal==='view'&&selected&&<LeadModal title={selected.name} onClose={()=>setModal(null)}><div className="record-detail-grid">{[
      ['Company shown',selected.company],['Company category',selected.companySegment||'Not listed'],['Publicly stated role',selected.designation],['Location shown',selected.location],['Research batch',selected.researchBatch.replace('_',' ')],['Experience evidence',selected.experienceEvidence||'Not listed'],['Public email',selected.publicEmail||'Not obtained'],['Public email type',selected.publicEmailType||'Not provided'],['Public email verification',selected.emailVerificationStatus.replace('_',' ')],['Lead status',leadLabels[selected.leadStatus]],['Employment verification',employmentLabels[selected.employmentVerificationStatus]],['Confirmed company',selected.confirmedCompany||'Not confirmed'],['Confirmed designation',selected.confirmedDesignation||'Not confirmed'],['Verified total experience',selected.confirmedTotalExperience===null?'Not confirmed':`${selected.confirmedTotalExperience} years`],['Experience at company',selected.confirmedCompanyExperience===null?'Not confirmed':`${selected.confirmedCompanyExperience} years`],['Verification date',selected.verificationDate?new Date(selected.verificationDate).toLocaleDateString():'Not verified'],['Professional email',selected.professionalEmail||'Not obtained'],['Email provided by employee',selected.emailProvidedByEmployee?'Yes':'No'],['Email confirmed',selected.emailConfirmed?'Yes':'No'],['Employee consent',consentLabels[selected.consentStatus]],['Consent date',selected.consentConfirmedAt?new Date(selected.consentConfirmedAt).toLocaleDateString():'Not recorded'],['Referral availability',selected.referralAvailability],['Student research directory',selected.studentVisible?'Visible':'Hidden'],['Evidence notes',selected.evidenceNotes||'None'],
    ].map(([label,value])=><div key={label}><small>{label}</small><p>{value}</p></div>)}
      {selected.linkedinUrl&&<div><small>LinkedIn profile</small><p><a href={selected.linkedinUrl} target="_blank" rel="noopener noreferrer">Open public profile ↗</a></p></div>}
      {selected.publicEmailSourceUrl&&<div><small>Public email source</small><p><a href={selected.publicEmailSourceUrl} target="_blank" rel="noopener noreferrer">Open public source ↗</a></p></div>}
      {selected.promotedReferralId&&<div><small>Employee referral record</small><p>{selected.promotedReferralId}</p></div>}
    </div><div className="button-row lead-detail-actions"><button className="button button-outline" onClick={()=>setModal('edit')}><Pencil size={15}/> Edit lead</button>{selected.promotedReferralId?null:<button disabled={busy||!readyToPromote(selected)} className="button button-primary" onClick={()=>void promote(selected)}>Approve &amp; Add to Employee Referrals</button>}</div>{!selected.promotedReferralId&&!readyToPromote(selected)&&<p className="lead-gate-note">Promotion requires verified employment, confirmed experience, an employee-provided confirmed email, explicit consent and Open availability.</p>}</LeadModal>}

    {modal==='edit'&&selected&&<LeadModal title={`Edit ${selected.name}`} onClose={()=>{setModal(null);setActionError('')}}>
      <form className="admin-form" onSubmit={(event)=>void save(event)}>
        <div className="form-grid two-col">
          <Field label="Employee name"><input name="name" required defaultValue={selected.name}/></Field>
          <Field label="Company shown on profile"><input name="company" required defaultValue={selected.company}/></Field>
          <Field label="Company segment"><input name="companySegment" defaultValue={selected.companySegment}/></Field>
          <Field label="Publicly stated designation"><input name="designation" required defaultValue={selected.designation}/></Field>
          <Field label="Location"><input name="location" required defaultValue={selected.location}/></Field>
          <Field label="LinkedIn profile URL (optional)"><input name="linkedinUrl" type="url" defaultValue={selected.linkedinUrl??''}/></Field>
          <Field label="Publicly visible email (not employee-confirmed)"><input name="publicEmail" type="email" defaultValue={selected.publicEmail} placeholder="Do not use as a professional referral email"/></Field>
          <Field label="Public email source URL"><input name="publicEmailSourceUrl" type="url" defaultValue={selected.publicEmailSourceUrl} placeholder="HTTPS page or résumé showing the email"/></Field>
          <Field label="Public email type"><input name="publicEmailType" defaultValue={selected.publicEmailType}/></Field>
          <Field label="Public email verification"><select name="emailVerificationStatus" defaultValue={selected.emailVerificationStatus}><option value="not_obtained">Not obtained</option><option value="not_tested">Not tested</option><option value="verified">Independently verified</option><option value="undeliverable">Undeliverable</option></select></Field>
          <Field label="Research batch"><select name="researchBatch" defaultValue={selected.researchBatch}><option value="batch_1">Batch 1</option><option value="batch_2">Batch 2</option><option value="manual">Manual entry</option></select></Field>
          <Field label="Lead status"><select name="leadStatus" defaultValue={selected.leadStatus}>{Object.entries(leadLabels).map(([value,label])=><option key={value} value={value} disabled={value==='promoted'&&!selected.promotedReferralId}>{label}</option>)}</select></Field>
          <Field label="Employment verification"><select name="employmentVerificationStatus" defaultValue={selected.employmentVerificationStatus}><option value="pending">Pending</option><option value="verified">Verified</option><option value="not_current">Not current</option></select></Field>
          <Field label="Confirmed current company"><input name="confirmedCompany" defaultValue={selected.confirmedCompany}/></Field>
          <Field label="Confirmed current designation"><input name="confirmedDesignation" defaultValue={selected.confirmedDesignation}/></Field>
          <Field label="Verification date"><input name="verificationDate" type="date" defaultValue={dateValue(selected.verificationDate)}/></Field>
          <Field label="Confirmed total experience (years)"><input name="confirmedTotalExperience" type="number" min="0" max="80" step="0.5" defaultValue={selected.confirmedTotalExperience??''}/></Field>
          <Field label="Confirmed experience at company (years)"><input name="confirmedCompanyExperience" type="number" min="0" max="80" step="0.5" defaultValue={selected.confirmedCompanyExperience??''}/></Field>
          <Field label="Professional email provided by employee"><input name="professionalEmail" type="email" defaultValue={selected.professionalEmail} placeholder="Do not guess or derive an email"/></Field>
          <Field label="Employee consent"><select name="consentStatus" defaultValue={selected.consentStatus}><option value="not_obtained">Not obtained</option><option value="confirmed">Confirmed</option><option value="withdrawn">Withdrawn</option></select></Field>
          <Field label="Consent confirmation date"><input name="consentConfirmedAt" type="date" defaultValue={dateValue(selected.consentConfirmedAt)}/></Field>
          <Field label="Referral availability"><select name="referralAvailability" defaultValue={selected.referralAvailability}><option value="unknown">Unknown</option><option value="open">Open</option><option value="unavailable">Unavailable</option></select></Field>
        </div>
        <Field label="Experience evidence from public profile"><textarea name="experienceEvidence" rows={2} defaultValue={selected.experienceEvidence}/></Field>
        <Field label="Evidence notes"><textarea name="evidenceNotes" rows={3} defaultValue={selected.evidenceNotes}/></Field>
        <div className="admin-checks referral-admin-checks"><label className="check-field"><input type="checkbox" name="emailProvidedByEmployee" defaultChecked={selected.emailProvidedByEmployee}/><span>Employee provided this professional email address.</span></label><label className="check-field"><input type="checkbox" name="emailConfirmed" defaultChecked={selected.emailConfirmed}/><span>Email address was confirmed as belonging to this employee.</span></label><label className="check-field"><input type="checkbox" name="studentVisible" defaultChecked={selected.studentVisible}/><span>Show this publicly sourced research profile to students.</span></label></div>
        <p className="referral-admin-warning">Public directory visibility does not imply employment verification, employee consent, or referral availability. Promotion still requires all safeguards.</p>
        {actionError&&<BackendNotice>{actionError}</BackendNotice>}
        <div className="button-row"><button type="button" className="button button-outline" onClick={()=>setModal(null)}>Cancel</button><button disabled={busy} className="button button-primary" type="submit">{busy?'Saving…':'Save changes'}</button></div>
      </form>
    </LeadModal>}

    {modal==='delete'&&selected&&<LeadModal title="Delete research lead?" onClose={()=>setModal(null)}><p>This permanently removes <b>{selected.name}</b> at {selected.company} from Employee Leads. If it was promoted, its referral listing will be disabled as a safeguard.</p>{actionError&&<BackendNotice>{actionError}</BackendNotice>}<div className="button-row"><button className="button button-outline" onClick={()=>setModal(null)}>Cancel</button><button disabled={busy} className="button button-danger" onClick={()=>void remove()}>{busy?'Deleting…':'Delete lead'}</button></div></LeadModal>}

    {modal==='import'&&<LeadModal title="Import public-email profiles" onClose={()=>setModal(null)}><div className="lead-import-content">
      <p>Select the Batch 2 workbook. Batch 1 is optional and its rows without valid public email addresses are excluded. The import reads only the named employee lead sheets and ignores review sheets, company summaries and the blank referral template. Public emails remain distinct from employee-provided professional emails and do not establish consent or referral availability.</p>
      <label className="field admin-field">Batch 1 workbook (.xlsx)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event)=>{setBatch1File(event.target.files?.[0]??null);setPreview(null);setImportResult(null);setImportError('')}}/></label>
      {batch1File&&<p className="lead-selected-file">{batch1File.name}</p>}
      <label className="field admin-field">Batch 2 workbook (.xlsx, required)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event)=>{setBatch2File(event.target.files?.[0]??null);setPreview(null);setImportResult(null);setImportError('')}}/></label>
      {batch2File&&<p className="lead-selected-file">{batch2File.name}</p>}
      {importError&&<BackendNotice>{importError}</BackendNotice>}
      {preview&&<><div className="lead-import-summary"><b>Examined: {preview.summary.totalExamined}</b><span>Import candidates: {preview.summary.ready}</span><span>Duplicates: {preview.summary.duplicate}</span><span>Invalid: {preview.summary.invalid}</span><span>Manual review before referral: {preview.summary.manualReview}</span><span>{preview.summary.databaseChecked?'Database duplicates checked':'Database duplicates not checked'}</span></div>{!preview.summary.databaseChecked&&<BackendNotice>Configure a confirmed local or staging database before checking existing records or importing. Persistent insertion is disabled until that target is explicitly enabled.</BackendNotice>}<div className="lead-preview-list"><h3>Workbook validation</h3>{preview.workbooks.map((item)=><div key={item.batch}><b>{item.batch.replace('_',' ')}</b><span>{item.valid} valid · {item.invalid} invalid</span></div>)}</div>{preview.preview.length>0&&<div className="lead-preview-list"><h3>Preview sample</h3>{preview.preview.map((item)=><div key={item.sourceLeadId}><b>{item.name}</b><span>{item.designation} · {item.company} · {item.location}</span></div>)}</div>}{preview.invalidRows.length>0&&<div className="lead-invalid-list"><h3>Invalid rows</h3>{preview.invalidRows.slice(0,10).map((item)=><p key={`${item.batch}-${item.row}-${item.message}`}>{item.batch.replace('_',' ')}, row {item.row}: {item.message}</p>)}</div>}</>}
      {importResult&&<><div className="lead-import-summary import-complete"><b>Examined: {importResult.summary.totalExamined}</b><span>Imported: {importResult.summary.imported}</span><span>Duplicates: {importResult.summary.duplicate}</span><span>Invalid: {importResult.summary.invalid}</span><span>Manual review: {importResult.summary.manualReview}</span></div><div className="lead-preview-list"><h3>Workbook results</h3>{importResult.workbooks.map((item)=><div key={item.batch}><b>{item.batch.replace('_',' ')}</b><span>{item.valid} valid · {item.invalid} invalid</span></div>)}</div></>}
      <div className="button-row"><button type="button" className="button button-outline" onClick={()=>setModal(null)}>Close</button>{!importResult&&<><button disabled={!batch2File||busy} className="button button-outline" onClick={()=>void previewImport()}>{busy?'Checking…':'Preview Batch 2'}</button><button disabled={!batch2File||busy||!preview||!preview.summary.databaseChecked||preview.summary.ready===0} className="button button-primary" onClick={()=>void runImport()}>{busy?'Importing…':'Import email profiles'}</button></>}</div>
    </div></LeadModal>}
  </div>
}
