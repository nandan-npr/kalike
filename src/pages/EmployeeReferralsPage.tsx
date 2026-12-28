import { useEffect, useState, type MouseEvent } from 'react'
import { Check, Copy, ExternalLink, Mail, MapPin } from 'lucide-react'
import { BackendNotice, EmptyState, PageTitle } from '../components/Common'
import { apiRequest } from '../lib/api'
import { buildGmailComposeUrl, buildProfessionalOutreachMessage, isValidOutreachEmail } from '../lib/referralEmail'

type ResearchLead={
  id:string
  name:string
  company:string
  designation:string
  location:string
  publicEmail:string
  publicEmailSourceUrl:string
}
export default function EmployeeReferralsPage(){
  const [filters,setFilters]=useState({employeeName:'',companyName:''})
  const [jobRole,setJobRole]=useState('')
  const [researchPage,setResearchPage]=useState(1)
  const [researchLeads,setResearchLeads]=useState<ResearchLead[]>([])
  const [researchPages,setResearchPages]=useState(1)
  const [researchTotal,setResearchTotal]=useState(0)
  const [researchLoadedKey,setResearchLoadedKey]=useState('')
  const [researchError,setResearchError]=useState<{key:string;message:string}|null>(null)
  const [researchRefresh,setResearchRefresh]=useState(0)
  const [copiedEmail,setCopiedEmail]=useState('')
  const [copyError,setCopyError]=useState('')

  const researchParams=new URLSearchParams({page:String(researchPage),limit:'12'})
  if(filters.employeeName.trim())researchParams.set('name',filters.employeeName.trim())
  if(filters.companyName.trim())researchParams.set('company',filters.companyName.trim())
  const researchRequestKey=`${researchParams.toString()}&_refresh=${researchRefresh}`
  const researchLoading=researchLoadedKey!==researchRequestKey
  const researchErrorMessage=researchLoadedKey===researchRequestKey&&researchError?.key===researchRequestKey?researchError.message:''
  const hasActiveFilters=Boolean(filters.employeeName.trim()||filters.companyName.trim())
  const visibleResearchLeads=researchLeads.filter((lead)=>isValidOutreachEmail(lead.publicEmail))

  useEffect(()=>{
    const controller=new AbortController()
    void apiRequest<ResearchLead[]>(`/employee-leads?${researchRequestKey}`,{signal:controller.signal})
      .then(({data,meta})=>{setResearchLeads(data);setResearchPages(meta?.pages??1);setResearchTotal(meta?.total??0)})
      .catch((failure:unknown)=>{
        if(!controller.signal.aborted){
          setResearchError({key:researchRequestKey,message:failure instanceof Error?failure.message:'Public research profiles could not be loaded.'})
          setResearchLeads([])
          setResearchPages(1)
          setResearchTotal(0)
        }
      })
      .finally(()=>{if(!controller.signal.aborted)setResearchLoadedKey(researchRequestKey)})
    return ()=>controller.abort()
  },[researchRequestKey])

  const updateFilter=(key:'employeeName'|'companyName',value:string)=>{
    setFilters((current)=>({...current,[key]:value}))
    setResearchPage(1)
  }
  const externalUrl=new URL('https://www.linkedin.com/search/results/people/')
  externalUrl.searchParams.set('keywords',[filters.employeeName.trim(),filters.companyName.trim(),jobRole.trim()].filter(Boolean).join(' '))
  const copyPublicEmail=async(email:string)=>{
    setCopyError('')
    try{await navigator.clipboard.writeText(email);setCopiedEmail(email)}
    catch{setCopiedEmail('');setCopyError('Could not copy the address. You can select and copy it from the profile card.')}
  }
  const draftResearchMessage=(event:MouseEvent<HTMLButtonElement>,lead:ResearchLead)=>{
    event.stopPropagation()
    const recipient=lead.publicEmail.trim()
    if(!isValidOutreachEmail(recipient))return
    const role=jobRole.trim()||'[Target Role]'
    const subject=`Career Guidance / Referral Inquiry – ${role} at ${lead.company}`
    const body=buildProfessionalOutreachMessage(lead.name,lead.company,role)
    window.open(buildGmailComposeUrl(recipient,subject,body),'_blank','noopener,noreferrer')
  }

  return <div className="discovery-page referral-page">
    <PageTitle eyebrow="Employee directory" title="Employee Referrals" description="Browse verified KALIKE contacts and public research profiles." />
    <div className="referral-filters" aria-label="Search employee referrals">
      <label className="referral-filter"><span>Employee Name</span><input aria-label="Employee Name" value={filters.employeeName} onChange={(event)=>updateFilter('employeeName',event.target.value)} placeholder="e.g. Prince Malani"/></label>
      <label className="referral-filter"><span>Company Name</span><input aria-label="Company Name" value={filters.companyName} onChange={(event)=>updateFilter('companyName',event.target.value)} placeholder="e.g. Deloitte"/></label>
    </div>
    <div className="referral-role-row">
      <label className="referral-filter"><span>Target role for your draft</span><input aria-label="Target role for your message draft" value={jobRole} onChange={(event)=>setJobRole(event.target.value)} placeholder="e.g. Frontend Developer"/></label>
      <p>Drafts leave your name, education, skills and contact details as editable placeholders. KALIKE never sends a message for you.</p>
    </div>

    <section className="public-research-directory" aria-labelledby="public-research-heading">
      <div className="listing-heading"><h2 id="public-research-heading">Public research profiles</h2><span>{researchLoading?'Loading…':`${researchTotal} profiles`}</span></div>
      {researchErrorMessage&&<BackendNotice>{researchErrorMessage}</BackendNotice>}
      {copyError&&<BackendNotice>{copyError}</BackendNotice>}
      {researchLoading?<div className="referral-loading" role="status">Loading public profiles…</div>:visibleResearchLeads.length===0?
        <EmptyState title={researchErrorMessage?'Public profiles unavailable':hasActiveFilters?'No matching public profiles':'No public research profiles available'} description={researchErrorMessage?'The public profile directory could not be reached. Try again when the service is available.':'Only profiles with a valid public email, public source information and student-directory visibility are shown.'} action={researchErrorMessage?<button className="button button-outline" onClick={()=>setResearchRefresh((value)=>value+1)}>Try again</button>:undefined}/>:
        <div className="referral-grid research-grid">{visibleResearchLeads.map((lead)=>{
          return <article className="referral-card research-card" key={lead.id}>
            <div className="referral-card-header"><span className="referral-avatar" aria-hidden="true">{lead.name.split(/\s+/).slice(0,2).map((part)=>part[0]).join('').toUpperCase()}</span><div><h3>{lead.name}</h3><span className="research-profile-label">Public Research Profile</span></div></div>
            <p className="referral-role"><b>{lead.designation}</b><span>{lead.company}</span></p>
            <div className="referral-facts"><span><MapPin size={14}/>{lead.location}</span></div>
            <div className="referral-card-footer research-card-footer">
              <div className="public-email-actions"><a href={`mailto:${encodeURIComponent(lead.publicEmail)}`}>{lead.publicEmail}</a><button className="icon-button" aria-label={`Copy ${lead.publicEmail}`} onClick={()=>void copyPublicEmail(lead.publicEmail)}>{copiedEmail===lead.publicEmail?<Check size={15}/>:<Copy size={15}/>}</button></div>
              {lead.publicEmailSourceUrl&&<a href={lead.publicEmailSourceUrl} target="_blank" rel="noopener noreferrer">Email source <ExternalLink size={14}/></a>}
              <button type="button" aria-label={`Draft a message to ${lead.name}`} title="Opens an editable Gmail compose draft" className="button button-primary" onClick={(event)=>draftResearchMessage(event,lead)}><Mail size={15}/> Draft Message</button>
            </div>
          </article>
        })}</div>}
      {researchPages>1&&<div className="pagination"><button disabled={researchPage===1||researchLoading} onClick={()=>setResearchPage((value)=>value-1)}>Previous</button><span>Page {researchPage} of {researchPages}</span><button disabled={researchPage>=researchPages||researchLoading} onClick={()=>setResearchPage((value)=>value+1)}>Next</button></div>}
    </section>
    <section className="external-discovery">
      <div><span className="external-discovery-label">External discovery · not verified by KALIKE</span><h2>Looking for someone else?</h2><p>Search LinkedIn directly for professionals at a company and role. KALIKE does not scrape or verify external profiles.</p></div>
      <a className="button button-outline" href={externalUrl.toString()} target="_blank" rel="noopener noreferrer">Search LinkedIn <ExternalLink size={15}/></a>
    </section>
  </div>
}
