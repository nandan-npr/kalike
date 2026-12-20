import { useEffect, useState } from 'react'
import { Search, X } from 'lucide-react'
import { BackendNotice, EmptyState, PageTitle } from '../components/Common'
import { apiRequest } from '../lib/api'
import type { HrRecord } from '../lib/records'

const districts = ['Bagalkot','Ballari','Belagavi','Bengaluru Rural','Bengaluru Urban','Bidar','Chamarajanagar','Chikkaballapur','Chikkamagaluru','Chitradurga','Dakshina Kannada','Davanagere','Dharwad','Gadag','Hassan','Haveri','Kalaburagi','Kodagu','Kolar','Koppal','Mandya','Mysuru','Raichur','Ramanagara','Shivamogga','Tumakuru','Udupi','Uttara Kannada','Vijayapura','Yadgir']
const emailTypeLabels:Record<NonNullable<HrRecord['emailType']>,string>={individual_professional:'Individual professional',public_professional_email:'Public professional email',official_named_contact:'Official named contact',public_hr_contact:'Public HR contact',shared_company_hr_mailbox:'Shared HR inbox',shared_company_recruitment_mailbox:'Shared recruitment inbox',not_publicly_listed:'Not publicly listed'}
export default function HrContactsPage() {
  const [query,setQuery] = useState('')
  const [company,setCompany] = useState('')
  const [district,setDistrict] = useState('')
  const [page,setPage] = useState(1)
  const [records,setRecords]=useState<HrRecord[]>([])
  const [pages,setPages]=useState(1)
  const [total,setTotal]=useState(0)
  const [loadedKey,setLoadedKey]=useState('')
  const [error,setError]=useState<{key:string;message:string}|null>(null)
  const [refresh,setRefresh]=useState(0)
  const params=new URLSearchParams({page:String(page),limit:'10'})
  if(query.trim())params.set('q',query.trim())
  if(company.trim())params.set('company',company.trim())
  if(district)params.set('district',district)
  params.set('_refresh',String(refresh))
  const requestKey=params.toString()
  const loading=loadedKey!==requestKey
  const errorMessage=loadedKey===requestKey&&error?.key===requestKey?error.message:''
  useEffect(()=>{
    const controller=new AbortController()
    void apiRequest<HrRecord[]>(`/hr?${requestKey}`,{signal:controller.signal}).then(({data,meta})=>{setRecords(data);setPages(meta?.pages??1);setTotal(meta?.total??0)}).catch((failure:unknown)=>{if(!controller.signal.aborted){setError({key:requestKey,message:failure instanceof Error?failure.message:'HR contacts could not be loaded.'});setRecords([]);setTotal(0);setPages(1)}}).finally(()=>{if(!controller.signal.aborted)setLoadedKey(requestKey)})
    return ()=>controller.abort()
  },[requestKey])
  const filtersChanged=()=>setPage(1)
  return <div className="discovery-page"><PageTitle eyebrow="Verified professional contacts" title="HR Contact List" description="Search professional contacts that were reviewed before publication." />
    <div className="discovery-controls"><label className="search-field"><Search size={19} /><input aria-label="Search HR contacts" value={query} onChange={(event)=>{setQuery(event.target.value);filtersChanged()}} placeholder="Search by HR name, company or email…" />{query && <button aria-label="Clear search" onClick={()=>{setQuery('');filtersChanged()}}><X size={17} /></button>}</label><label className="filter-control"><span className="sr-only">Filter by company</span><input aria-label="Filter by company" value={company} onChange={(event)=>{setCompany(event.target.value);filtersChanged()}} placeholder="Company name" /></label><label className="filter-control"><select aria-label="Filter by district" value={district} onChange={(event)=>{setDistrict(event.target.value);filtersChanged()}}><option value="">All districts</option>{districts.map((item)=><option key={item}>{item}</option>)}</select></label></div>
    <div className="listing-heading"><h2>Verified HR contacts</h2><span>{loading?'Loading…':`${total} contacts`}</span></div>
    {errorMessage&&<BackendNotice>{errorMessage}</BackendNotice>}
    {!loading&&records.length===0 ? <EmptyState title={errorMessage?'Contact directory unavailable':query||company||district?'No matching contacts':'No verified contacts yet'} description={errorMessage?'The server did not return HR contact records. Try again when the service is available.':'No verified professional contacts match your search. The directory never generates or guesses contact details.'} action={errorMessage?<button className="button button-outline" onClick={()=>setRefresh((value)=>value+1)}>Try again</button>:undefined} /> : <><div className="hr-table-wrap"><table className="data-table"><thead><tr><th>HR name</th><th>Company</th><th>Phone</th><th>Email</th><th>Email type</th><th>Profile</th></tr></thead><tbody>{records.map((record)=><tr key={record.id}><td>{record.name}{record.location&&<small className="table-subtitle">{record.location}</small>}</td><td>{record.company}</td><td>{record.phone||'—'}</td><td><a href={`mailto:${record.email}`}>{record.email}</a></td><td>{record.emailType?emailTypeLabels[record.emailType]:'Type not recorded'}</td><td>{record.linkedinUrl?<a href={record.linkedinUrl} target="_blank" rel="noreferrer">LinkedIn ↗</a>:'—'}</td></tr>)}</tbody></table></div><div className="pagination"><button disabled={page===1||loading} onClick={()=>setPage((value)=>value-1)}>Previous</button><span>Page {page} of {pages}</span><button disabled={page>=pages||loading} onClick={()=>setPage((value)=>value+1)}>Next</button></div></>}
  </div>
}
