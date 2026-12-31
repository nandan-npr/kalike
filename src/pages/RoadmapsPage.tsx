import { useMemo, useState } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import { BackendNotice, EmptyState, PageTitle, RoadmapCard } from '../components/Common'
import { apiRequest } from '../lib/api'
import { useApiQuery } from '../lib/useApiQuery'
import type { RoadmapKind } from '../data/catalog'
import { useAuth } from '../lib/authContext'
import { preloadStudentRoute, preloadStudentRouteData } from '../lib/studentRoutePrefetch'

type RoadmapSummary={slug:string;title:string;description:string;category:string;kind:RoadmapKind;topicCount:number}
export default function RoadmapsPage() {
  const {user}=useAuth()
  const warmRoadmap=(slug:string)=>()=>{const path='/app/roadmaps/'+slug;preloadStudentRoute(path);if(user?.id)preloadStudentRouteData(path,user.id)}
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<'all'|'career'|'skill'>('all')
  const [category, setCategory] = useState('all')
  const roadmapQuery=useApiQuery<RoadmapSummary[]>(
    'catalog:roadmaps',
    async()=> (await apiRequest<RoadmapSummary[]>('/roadmaps?limit=100')).data,
    {staleTimeMs:5*60_000},
  )
  const roadmaps=roadmapQuery.data??[]
  const loading=roadmapQuery.isLoading
  const error=roadmapQuery.error?.message??''
  const categories = useMemo(() => Array.from(new Set(roadmaps.map((item) => item.category))).sort(), [roadmaps])
  const filtered = useMemo(() => roadmaps.filter((item) => {
    const matchesQuery = `${item.title} ${item.description} ${item.category}`.toLowerCase().includes(query.toLowerCase().trim())
    return matchesQuery && (kind === 'all' || item.kind === kind) && (category === 'all' || item.category === category)
  }), [category, kind, query,roadmaps])
  const careers = filtered.filter((item) => item.kind === 'career')
  const skills = filtered.filter((item) => item.kind === 'skill')
  const careerCount=roadmaps.filter((item)=>item.kind==='career').length,skillCount=roadmaps.filter((item)=>item.kind==='skill').length
  return <div className="discovery-page"><PageTitle eyebrow="Your learning space" title="Explore roadmaps" description="Start with a career direction or build one skill at a time. Shared topics stay connected across every path." />
    <div className="discovery-controls"><label className="search-field"><Search size={19} /><input aria-label="Search roadmaps" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search roadmaps or skills…" />{query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={17} /></button>}</label><label className="filter-control"><SlidersHorizontal size={17} /><select aria-label="Filter by subject" value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All subjects</option>{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label></div>
    <div className="filter-tabs" role="tablist" aria-label="Roadmap type">{[['all','All paths',roadmaps.length],['career','Career roadmaps',careerCount],['skill','Skill roadmaps',skillCount]].map(([value,label,count]) => <button key={value} role="tab" aria-selected={kind===value} className={kind===value?'selected':''} onClick={() => setKind(value as 'all'|'career'|'skill')}>{label}<span>{loading?'…':count}</span></button>)}</div>
    <p className="result-count">{loading?'Loading roadmaps…':`Showing ${filtered.length} of ${roadmaps.length} roadmaps`}</p>
    {error&&<BackendNotice>{error}</BackendNotice>}
    {!loading&&filtered.length===0 ? <EmptyState title={error?'Roadmaps are unavailable':query||category!=='all'?'No matching learning paths':'No learning paths available right now'} description={error?'The server did not return the roadmap catalog. Try again when the service is available.':query||category!=='all'?'Try adjusting your search or subject filter.':'Please check back soon for available learning paths.'} /> : <>
      {kind !== 'skill' && <section className="catalog-section"><div className="catalog-heading"><h2>Career Roadmaps</h2><span>{careers.length} paths</span></div>{careers.length ? <div className="roadmap-grid">{careers.map((item) => <RoadmapCard key={item.slug} title={item.title} description={item.description} category={item.category} to={`/app/roadmaps/${item.slug}`} onIntent={warmRoadmap(item.slug)} />)}</div> : <p className="inline-empty">No career roadmaps match this search.</p>}</section>}
      {kind !== 'career' && <section className="catalog-section"><div className="catalog-heading"><h2>Individual Skill Roadmaps</h2><span>{skills.length} paths</span></div>{skills.length ? <div className="roadmap-grid">{skills.map((item) => <RoadmapCard key={item.slug} title={item.title} description={item.description} category={item.category} to={`/app/roadmaps/${item.slug}`} onIntent={warmRoadmap(item.slug)} />)}</div> : <p className="inline-empty">No skill roadmaps match this search.</p>}</section>}
    </>}
  </div>
}
