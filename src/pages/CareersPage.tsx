import { useEffect, useState } from 'react'
import { BriefcaseBusiness, Search, X } from 'lucide-react'
import { BackendNotice, EmptyState, PageTitle } from '../components/Common'
import { apiRequest } from '../lib/api'
import type { JobRecord } from '../lib/records'

const districts = ['Bagalkot','Ballari','Belagavi','Bengaluru Rural','Bengaluru Urban','Bidar','Chamarajanagar','Chikkaballapur','Chikkamagaluru','Chitradurga','Dakshina Kannada','Davanagere','Dharwad','Gadag','Hassan','Haveri','Kalaburagi','Kodagu','Kolar','Koppal','Mandya','Mysuru','Raichur','Ramanagara','Shivamogga','Tumakuru','Udupi','Uttara Kannada','Vijayapura','Yadgir']
const filterGroups = { District: districts, City: ['Bengaluru','Mysuru','Mangaluru','Hubballi','Belagavi','Kalaburagi','Shivamogga','Hoskote','Other'], Industry: ['Technology','Finance','Healthcare','Education','Engineering','Manufacturing','Design','Logistics','Other'], Experience: ['Fresher','0–1 years','0–2 years','1–3 years','3–5 years','5+ years'], Type: ['Internship','Apprenticeship','Full-time','Not specified'] }
const filterParams:Record<string,string>={District:'district',City:'city',Industry:'industry',Experience:'experience',Type:'type'}
export default function CareersPage() {
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<Record<string,string>>({})
  const [jobs,setJobs]=useState<JobRecord[]>([])
  const [loadedKey,setLoadedKey]=useState('')
  const [error,setError]=useState<{key:string;message:string}|null>(null)
  const [page,setPage]=useState(1)
  const [pages,setPages]=useState(1)
  const [refresh,setRefresh]=useState(0)
  const params=new URLSearchParams({page:String(page),limit:'10'})
  if(query.trim())params.set('q',query.trim())
  Object.entries(filters).forEach(([key,value])=>{if(value)params.set(filterParams[key]!,value)})
  params.set('_refresh',String(refresh))
  const requestKey=params.toString()
  const loading=loadedKey!==requestKey
  const errorMessage=loadedKey===requestKey&&error?.key===requestKey?error.message:''
  useEffect(()=>{
    const controller=new AbortController()
    void apiRequest<JobRecord[]>(`/jobs?${requestKey}`,{signal:controller.signal}).then(({data,meta})=>{setJobs(data);setPages(meta?.pages??1)}).catch((failure:unknown)=>{if(!controller.signal.aborted){setError({key:requestKey,message:failure instanceof Error?failure.message:'Job listings could not be loaded.'});setJobs([]);setPages(1)}}).finally(()=>{if(!controller.signal.aborted)setLoadedKey(requestKey)})
    return ()=>controller.abort()
  },[requestKey])
  const updateFilter=(key:string,value:string)=>{setFilters((old)=>({...old,[key]:value}));setPage(1)}
  return <div className="discovery-page"><PageTitle eyebrow="Karnataka opportunities" title="Careers" description="Search active vacancies from verified sources. Apply opens the original job posting." />
    <label className="search-field careers-search"><Search size={19} /><input aria-label="Search jobs by title or company" value={query} onChange={(event)=>{setQuery(event.target.value);setPage(1)}} placeholder="Job title or company…" />{query && <button aria-label="Clear search" onClick={() => {setQuery('');setPage(1)}}><X size={17} /></button>}</label>
    <div className="filter-grid">{Object.entries(filterGroups).map(([name,options]) => <label className="filter-control filter-select" key={name}><span>{name}</span><select aria-label={`Filter by ${name}`} value={filters[name] ?? ''} onChange={(event) => updateFilter(name,event.target.value)}><option value="">All {name.toLowerCase()}s</option>{options.map((option) => <option key={option}>{option}</option>)}</select></label>)}</div>
    <div className="listing-heading"><h2>Open positions</h2><span>{loading?'Loading…':`${jobs.length} listings · page ${page} of ${pages}`}</span></div>
    {errorMessage&&<BackendNotice>{errorMessage}</BackendNotice>}
    {!loading&&jobs.length===0 ? <EmptyState title={errorMessage?'Job listings are unavailable':query || Object.values(filters).some(Boolean) ? 'No matching vacancies' : 'No verified vacancies available'} description={errorMessage?'The server did not return job listings. Try again when the service is available.':query || Object.values(filters).some(Boolean) ? 'No active, verified vacancies match your search. Try another role or filter.':'There are no active, verified vacancies right now. Please check back soon.'} action={errorMessage?<button className="button button-outline" onClick={()=>setRefresh((value)=>value+1)}>Try again</button>:<div className="empty-status"><BriefcaseBusiness size={17} /> Active verified records only</div>} /> : <div className="job-list">{jobs.map((job) => <article key={job.id} className="job-card"><div><h3>{job.title}</h3><p>{job.company} · {job.city}, {job.district}</p><small>{job.experience} · {job.type} · {job.industry}{job.salary ? ` · ${job.salary}` : ''}</small><p>{job.description}</p>{job.eligibility&&<p><b>Eligibility:</b> {job.eligibility}</p>}{job.requiredSkills.length>0&&<small>Skills: {job.requiredSkills.join(', ')}</small>}{job.deadline && <small>Apply by {new Date(job.deadline).toLocaleDateString()}</small>}<small>Verified {job.verificationDate ? new Date(job.verificationDate).toLocaleDateString() : ''}</small></div><a className="button button-outline" href={job.url} target="_blank" rel="noreferrer">Apply now ↗</a></article>)}</div>}
    {pages>1&&<div className="pagination"><button disabled={page===1||loading} onClick={()=>setPage((value)=>value-1)}>Previous</button><span>Page {page} of {pages}</span><button disabled={page>=pages||loading} onClick={()=>setPage((value)=>value+1)}>Next</button></div>}
  </div>
}
