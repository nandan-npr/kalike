import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Background, BackgroundVariant, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, useEdgesState, useNodesState } from '@xyflow/react'
import type { Edge, Node, NodeProps, NodeTypes } from '@xyflow/react'
import { ArrowLeft, ArrowUpRight, BookOpen, Bookmark, BookmarkCheck, Check, ChevronDown, ChevronRight, Download, PanelRightClose, Search, X } from 'lucide-react'
import { BackendNotice, ProgressBadge } from '../components/Common'
import { api, ApiError } from '../lib/api'
import { getOfflineRoadmap, isRoadmapSavedOffline, saveOfflineRoadmap } from '../lib/offline'
import { invalidateApiQueryCache, useApiQuery } from '../lib/useApiQuery'
import { useAuth } from '../lib/authContext'
import { progressOptions, useProgressStore } from '../lib/progress'
import type { ProgressStatus } from '../lib/progress'
import type { LearningLink, RoadmapKind, Topic } from '../data/catalog'
import '@xyflow/react/dist/style.css'

type FlowData={title:string;summary:string;topicId?:string;status?:ProgressStatus;lane?:number;step?:number;branch?:boolean;special?:boolean;selected?:boolean;onOpen:()=>void;onToggle?:()=>void;collapsed?:boolean}
type FlowNode=Node<FlowData>
type ApiResource={kind:'documentation'|'youtube'|'tutorial';label:string;url:string}
type ApiTopic={canonicalId:string;title:string;description:string;learningObjectives:string;whyItMatters:string;prerequisites:string[];prerequisiteIds:string[];exercise:string;project:string;resources:ApiResource[]}
type ApiEntry={kind:'topic';canonicalId:string;order:number;topic:ApiTopic|null}|{kind:'roadmap';slug:string;order:number;title:string;description:string;category:string;roadmapKind:RoadmapKind}
type RoadmapData={slug:string;title:string;description:string;category:string;kind:RoadmapKind;topicCount:number;entries:ApiEntry[];connections:{sourceRef:string;targetRef:string;relation:string;order:number}[]}
type ProgressData={roadmapSlug:string;entries:{topicId:string;status:ProgressStatus;updatedAt:string|null}[];completed:number;total:number;percentage:number;isSaved?:boolean}

function RoadmapNode({data}:NodeProps<FlowNode>){
  return <div role="button" tabIndex={0} aria-label={'Open '+data.title} onClick={data.onOpen} onKeyDown={(event)=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();data.onOpen()}}} className={'flow-node '+(data.special?'flow-branch ':' ')+(data.selected?'flow-selected ':' ')+(data.status?'flow-status-'+data.status:'')}>
    <Handle type="target" position={Position.Left} className="flow-handle" />
    <div className="flow-node-content"><span className="flow-node-kicker">{data.special?'ROADMAP BRANCH':data.step===0?'START HERE':'LEARNING TOPIC'}</span><b>{data.title}</b><small>{data.summary}</small><div className="flow-node-foot">{data.special?<span>Open roadmap <ArrowUpRight size={13}/></span>:<ProgressBadge value={data.status??'locked'} />}{data.branch&&<button className="flow-expand" aria-label={data.collapsed?'Expand topic branch':'Collapse topic branch'} title={data.collapsed?'Expand branch':'Collapse branch'} onClick={(event)=>{event.stopPropagation();data.onToggle?.()}}>{data.collapsed?<ChevronRight size={15}/>:<ChevronDown size={15}/>}</button>}</div></div>
    <Handle type="source" position={Position.Right} className="flow-handle" />
  </div>
}
const nodeTypes:NodeTypes={roadmap:RoadmapNode}

function toTopic(data:ApiTopic):Topic{
  const group=(kind:ApiResource['kind']):LearningLink[]=>data.resources.filter((item)=>item.kind===kind).map(({label,url})=>({label,url}))
  return {id:data.canonicalId,title:data.title,description:data.description,learn:data.learningObjectives,why:data.whyItMatters,prerequisites:data.prerequisites,docs:group('documentation'),videos:group('youtube'),tutorials:group('tutorial'),exercise:data.exercise,project:data.project}
}

function makeGraph(roadmap:RoadmapData,refs:string[],topicMap:Record<string,Topic>,status:Record<string,ProgressStatus>,selected:string|null,openTopic:(id:string)=>void,collapsed:number[]):{nodes:FlowNode[];edges:Edge[]}{
  const branches=new Map(roadmap.entries.filter((entry):entry is Extract<ApiEntry,{kind:'roadmap'}>=>entry.kind==='roadmap').map((entry)=>[entry.slug,entry]))
  const start:FlowNode={id:'roadmap-start',type:'roadmap',position:{x:24,y:320},data:{title:roadmap.title,summary:'Explore the topics in this learning path.',step:0,onOpen:()=>undefined}}
  const nodes:FlowNode[]=[start]
  const groups=[0,1,2].map((lane)=>refs.map((ref,index)=>({ref,index,lane:index%3,step:Math.floor(index/3)})).filter((item)=>item.lane===lane))
  const visibleIds=new Set<string>(['roadmap-start'])
  refs.forEach((ref,index)=>{
    const special=ref.startsWith('path:')
    const slug=ref.slice(5)
    const id=special?'path:'+slug:'topic:'+ref
    const lane=index%3,step=Math.floor(index/3)
    if(collapsed.includes(lane)&&step>0)return
    visibleIds.add(id)
    const topic=topicMap[ref]
    const branch=branches.get(slug)
    nodes.push({id,type:'roadmap',position:{x:285+step*252,y:62+lane*207},data:{title:special?branch?.title??slug:topic?.title??ref,summary:special?branch?.description??'Open the '+slug.replaceAll('-',' ')+' roadmap.':topic?.description??'',topicId:special?undefined:ref,status:special?undefined:status[ref]??'locked',lane,step,branch:groups[lane]?.[0]?.index===index,collapsed:collapsed.includes(lane),selected:selected===ref,special,onOpen:()=>special?openTopic('__roadmap-'+slug):openTopic(ref),onToggle:()=>openTopic('__toggle-'+lane)}})
  })
  const edges:Edge[]=roadmap.connections.flatMap((connection)=>{
    const resolve=(ref:string)=>ref==='root'?'roadmap-start':ref.startsWith('path:')?'path:'+ref.slice(5):'topic:'+ref
    const source=resolve(connection.sourceRef),target=resolve(connection.targetRef)
    if(!visibleIds.has(source)||!visibleIds.has(target))return []
    const prerequisite=connection.relation==='prerequisite'
    return [{id:connection.relation+'-'+source+'-'+target,source,target,type:'smoothstep',...(prerequisite?{label:'prerequisite',labelStyle:{fontSize:9,fill:'#8b7767'},labelBgStyle:{fill:'#fffdf8',fillOpacity:.9}}:{}),markerEnd:{type:MarkerType.ArrowClosed,color:prerequisite?'#b79876':'#c43425'},style:{stroke:prerequisite?'#c8b7a5':'#c88d52',strokeWidth:1.5,...(prerequisite?{strokeDasharray:'5 4'}:{})}}]
  })
  return {nodes,edges}
}

function getYouTubeEmbedUrl(rawUrl:string):string|null{
  try{
    const url=new URL(rawUrl)
    const host=url.hostname.toLowerCase()
    const id=host==='youtu.be'?url.pathname.split('/').filter(Boolean)[0]:url.searchParams.get('v')??url.pathname.match(/\/embed\/([^/]+)/)?.[1]
    if(!id||!/^[a-zA-Z0-9_-]{11}$/.test(id))return null
    return 'https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&rel=0'
  }catch{return null}
}

function TopicPanel({topic,close,status,onStatus,saving,error}:{topic:Topic;close:()=>void;status:ProgressStatus;onStatus:(status:ProgressStatus)=>void;saving:boolean;error:string}){
  const [videoStartedFor,setVideoStartedFor]=useState<string|null>(null)
  const videoStarted=videoStartedFor===topic.id
  const recommendedVideo=topic.videos[0]
  const embedUrl=recommendedVideo?getYouTubeEmbedUrl(recommendedVideo.url):null
  const docs=topic.docs.slice(0,2)
  const practice=topic.tutorials.slice(0,2)
  return <aside className="topic-panel" aria-label={topic.title+' learning guide'}>
    <div className="topic-panel-head">
      <div><span className="eyebrow">YOUR LEARNING GUIDE</span><h2>{topic.title}</h2></div>
      <button className="icon-button" onClick={close} aria-label="Close topic details"><PanelRightClose size={19}/></button>
    </div>
    <p className="topic-intro">{topic.description}</p>
    {!navigator.onLine&&<div className="offline-learning-note">You are offline. This saved lesson, its notes, exercises and project guidance are available. Streaming videos and external links need internet.</div>}
    <label className="field status-select"><span>Your progress</span><select disabled={saving} value={status} onChange={(event)=>onStatus(event.target.value as ProgressStatus)} aria-label={topic.title+' progress status'}>{progressOptions.map((option)=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
    {saving&&<p className="field-hint">Saving your status…</p>}{error&&<BackendNotice>{error}</BackendNotice>}
    <div className="learning-guide-heading"><div><span className="eyebrow">FOLLOW THESE STEPS IN ORDER</span><h3>Learn this topic</h3></div><span className="learning-guide-time">Watch · Read · Practice · Build</span></div>
    <div className="learning-step">
      <div className="learning-step-title"><span className="learning-step-number">1</span><div><b>Watch the recommended lesson</b><small>Start with one hand-picked video. No search results or guesswork.</small></div></div>
      {recommendedVideo?<div className="recommended-video">
        <span className="recommended-video-label">RECOMMENDED VIDEO</span>
        <h4>{recommendedVideo.label}</h4>
        {embedUrl&&videoStarted?<div className="recommended-video-player"><iframe src={embedUrl} title={recommendedVideo.label} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/></div>:<button type="button" className="recommended-video-play" disabled={!embedUrl} onClick={()=>setVideoStartedFor(topic.id)}><span><i className="play-triangle" aria-hidden="true"/></span><b>{embedUrl?'Play this lesson':'Open lesson on YouTube'}</b></button>}
        <a className="learning-external-link" href={recommendedVideo.url} target="_blank" rel="noreferrer">Open video on YouTube <ArrowUpRight size={13}/></a>
      </div>:<p className="learning-step-empty">A video lesson is being selected for this topic.</p>}
    </div>
    <div className="learning-step">
      <div className="learning-step-title"><span className="learning-step-number">2</span><div><b>Read the official documentation</b><small>Use the original docs as your reference while learning.</small></div></div>
      {docs.length?<ul className="learning-resource-list">{docs.map((link)=><li key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.label}<ArrowUpRight size={13}/></a></li>)}</ul>:<p className="learning-step-empty">Documentation will be added for this topic.</p>}
    </div>
    <div className="learning-step">
      <div className="learning-step-title"><span className="learning-step-number">3</span><div><b>Practice with a guided tutorial</b><small>Follow a hands-on lesson instead of searching for an exercise.</small></div></div>
      {practice.length?<ul className="learning-resource-list">{practice.map((link)=><li key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.label}<ArrowUpRight size={13}/></a></li>)}</ul>:<p className="learning-step-empty">A guided practice resource will be added for this topic.</p>}
    </div>
    <div className="learning-step learning-step-build">
      <div className="learning-step-title"><span className="learning-step-number">4</span><div><b>Apply what you learned</b><small>Finish the exercise, then build the mini-project.</small></div></div>
      <div className="topic-detail-block"><h3>Practical exercise</h3><p>{topic.exercise}</p></div>
      <div className="topic-detail-block"><h3>Project recommendation</h3><p>{topic.project}</p></div>
    </div>
    <div className="topic-detail-block"><h3>What you’ll learn</h3><p>{topic.learn}</p></div>
    <div className="topic-detail-block"><h3>Why it matters</h3><p>{topic.why}</p></div>
    <div className="topic-detail-block"><h3>Prerequisites</h3>{topic.prerequisites.length?<ul>{topic.prerequisites.map((item)=><li key={item}>{item}</li>)}</ul>:<p>No prerequisite topics listed. You can start here.</p>}</div>
  </aside>
}

export default function RoadmapDetailPage(){
  const {user}=useAuth()
  const {roadmapId=''}=useParams()
  const [searchParams]=useSearchParams()
  const resumeTopic=searchParams.get('topic')
  const navigate=useNavigate()
  const savedStatus=useProgressStore((store)=>store.status)
  const setStatus=useProgressStore((store)=>store.setStatus)
  const [selection,setSelection]=useState<{roadmapId:string;topicId:string|null}>(()=>({roadmapId,topicId:resumeTopic}))
  const selected=selection.roadmapId===roadmapId?selection.topicId:resumeTopic
  const [search,setSearch]=useState('')
  const [collapsed,setCollapsed]=useState<number[]>([])
  const [saving,setSaving]=useState(false)
  const [progressError,setProgressError]=useState('')
  const [savingRoadmap,setSavingRoadmap]=useState(false)
  const [saveError,setSaveError]=useState('')
  const [savingOffline,setSavingOffline]=useState(false)
  const [offlineSavedKey,setOfflineSavedKey]=useState('')
  const offlineKey=(user?.id??'')+':'+roadmapId
  const offlineSaved=offlineSavedKey===offlineKey
  const [offlineSaveError,setOfflineSaveError]=useState('')
  const roadmapQuery=useApiQuery<{detail:RoadmapData;progress:ProgressData}>(
    'student:'+user?.id+':roadmap:'+roadmapId,
    async()=>{
      try{
        const [detail,progress]=await Promise.all([
          api<RoadmapData>('/roadmaps/'+encodeURIComponent(roadmapId)),
          api<ProgressData>('/progress/roadmaps/'+encodeURIComponent(roadmapId)),
        ])
        if(user?.id&&await isRoadmapSavedOffline(user.id,roadmapId)){
          await saveOfflineRoadmap(user.id,roadmapId,detail,progress)
        }
        return {detail,progress}
      }catch(error){
        if(error instanceof ApiError&&error.status===0&&user?.id){
          const cached=await getOfflineRoadmap(user.id,roadmapId)
          if(cached)return cached as {detail:RoadmapData;progress:ProgressData}
        }
        throw error
      }
    },
    {enabled:Boolean(user?.id&&roadmapId),staleTimeMs:60_000},
  )
  const roadmap=roadmapQuery.data?.detail??null
  const progress=roadmapQuery.data?.progress
  const loading=roadmapQuery.isLoading
  const currentError=roadmapQuery.error?.message??''
  const isSaved=Boolean(progress?.isSaved)
  const toggleBranch=useCallback((lane:number)=>setCollapsed((current)=>current.includes(lane)?current.filter((item)=>item!==lane):[...current,lane]),[])
  const setSelected=(topicId:string|null)=>setSelection({roadmapId,topicId})
  const openTopic=useCallback((id:string)=>{
    if(id.startsWith('__toggle-')){toggleBranch(Number(id.slice(9)));return}
    if(id.startsWith('__roadmap-')){navigate('/app/roadmaps/'+id.slice(10));return}
    setSelection({roadmapId,topicId:id})
  },[navigate,toggleBranch,roadmapId])

  const data=roadmap
  const status=useMemo(()=>({
    ...Object.fromEntries((progress?.entries??[]).map((entry)=>[entry.topicId,entry.status])),
    ...savedStatus,
  }) as Record<string,ProgressStatus>,[progress?.entries,savedStatus])
  const topicMap=useMemo(()=>Object.fromEntries((data?.entries??[]).filter((entry):entry is Extract<ApiEntry,{kind:'topic'}>=>entry.kind==='topic'&&Boolean(entry.topic)).map((entry)=>[entry.canonicalId,toTopic(entry.topic!)])),[data])
  const refs=useMemo(()=>data?.entries.map((entry)=>entry.kind==='topic'?entry.canonicalId:'path:'+entry.slug)??[],[data])
  const graph=useMemo(()=>data?makeGraph(data,refs,topicMap,status,selected,openTopic,collapsed):{nodes:[],edges:[]},[data,refs,topicMap,status,selected,openTopic,collapsed])
  const [nodes,setNodes,onNodesChange]=useNodesState<FlowNode>(graph.nodes)
  const [edges,setEdges,onEdgesChange]=useEdgesState<Edge>(graph.edges)
  useEffect(()=>{setNodes(graph.nodes);setEdges(graph.edges)},[graph,setNodes,setEdges])
  const selectedTopic=selected?topicMap[selected]:undefined
  const topicRefs=refs.filter((ref)=>!ref.startsWith('path:'))
  const completed=topicRefs.filter((id)=>status[id]==='completed').length
  const titleForBranch=(slug:string)=>{const branch=data?.entries.find((entry)=>entry.kind==='roadmap'&&entry.slug===slug);return branch?.kind==='roadmap'?branch.title:slug}
  const matching=refs.filter((id)=>id.toLowerCase().includes(search.toLowerCase())||(id.startsWith('path:')?titleForBranch(id.slice(5)).toLowerCase().includes(search.toLowerCase()):(topicMap[id]?.title.toLowerCase().includes(search.toLowerCase())??false)))
  const fitViewOptions={padding:.18,minZoom:.15,maxZoom:1.5}

  useEffect(()=>{
    let active=true
    if(user?.id&&roadmapId)void isRoadmapSavedOffline(user.id,roadmapId).then((value)=>{if(active)setOfflineSavedKey(value?offlineKey:'')}).catch(()=>undefined)
    return ()=>{active=false}
  },[user?.id,roadmapId,offlineKey])

  const saveForOffline=async()=>{
    if(!user?.id||!data||!progress)return
    setSavingOffline(true);setOfflineSaveError('')
    try{
      await saveOfflineRoadmap(user.id,roadmapId,data,progress)
      setOfflineSavedKey(offlineKey)
    }catch(error){
      setOfflineSaveError(error instanceof Error?error.message:'This roadmap could not be saved on the device.')
    }finally{setSavingOffline(false)}
  }

  const changeStatus=async(topicId:string,value:ProgressStatus)=>{
    setSaving(true)
    setProgressError('')
    try{
      await setStatus(topicId,value,roadmapId,user?.id??'')
      const current=roadmapQuery.data
      if(current){
        const entries=current.progress.entries.map((entry)=>entry.topicId===topicId
          ?{...entry,status:value,updatedAt:new Date().toISOString()}
          :entry)
        const completed=entries.filter((entry)=>entry.status==='completed').length
        const updated={
          ...current,
          progress:{
            ...current.progress,
            entries,
            completed,
            percentage:entries.length?Math.round(completed/entries.length*100):0,
            isSaved:true,
          },
        }
        roadmapQuery.setData(updated)
        if(offlineSaved&&user?.id){
          await saveOfflineRoadmap(user.id,roadmapId,updated.detail,updated.progress)
        }
      }
      invalidateApiQueryCache('student:'+user?.id+':progress-overview')
    }catch(error){
      setProgressError(error instanceof Error?error.message:'Progress could not be saved.')
    }finally{
      setSaving(false)
    }
  }
  const toggleSaved=async()=>{setSavingRoadmap(true);setSaveError('');try{await api('/progress/roadmaps/'+encodeURIComponent(roadmapId),{method:isSaved?'DELETE':'POST'});roadmapQuery.setData((current)=>current?{...current,progress:{...current.progress,isSaved:!isSaved}}:current);invalidateApiQueryCache('student:'+user?.id+':progress-overview')}catch(error){setSaveError(error instanceof Error?error.message:'Roadmap could not be updated.')}finally{setSavingRoadmap(false)}}

  if(loading)return <div className="loading-page" role="status">Loading roadmap…</div>
  if(!data)return <div className="not-found inside-workspace"><span className="eyebrow">Roadmap unavailable</span><h1>{currentError?'This learning path could not be loaded.':'That learning path isn’t available.'}</h1>{currentError&&<BackendNotice>{currentError}</BackendNotice>}<Link to="/app/roadmaps" className="button button-primary">Back to roadmaps</Link></div>
  return <div className="roadmap-detail-page"><div className="roadmap-detail-header"><div className="roadmap-breadcrumb"><Link to="/app/roadmaps"><ArrowLeft size={16}/> Roadmaps</Link><span>/</span><span>{data.title}</span></div><div className="roadmap-title-row"><div><span className="eyebrow">{data.kind==='career'?'CAREER ROADMAP':'SKILL ROADMAP'} · {topicRefs.length} TOPICS</span><h1>{data.title}</h1><p>{data.description}</p></div><div className="roadmap-progress-summary"><span>Progress in this roadmap</span><b>{completed} of {topicRefs.length} completed</b><div className="offline-roadmap-actions"><button type="button" className="button button-outline button-small" disabled={savingOffline||offlineSaved} onClick={()=>void saveForOffline()}>{offlineSaved?<><Check size={14}/> Saved offline</>:<><Download size={14}/> {savingOffline?'Saving…':'Save for offline'}</>}</button>{offlineSaveError&&<small className="roadmap-save-error">{offlineSaveError}</small>}</div><button type="button" className={'button button-outline button-small roadmap-save-button '+(isSaved?'saved':'')} disabled={savingRoadmap||!navigator.onLine} onClick={()=>void toggleSaved()}>{isSaved?<BookmarkCheck size={14}/>:<Bookmark size={14}/>} {savingRoadmap?'Saving…':isSaved?'In My Learning':'Add to My Learning'}</button>{saveError&&<small className="roadmap-save-error">{saveError}</small>}</div></div><div className="roadmap-tools"><label className="search-field"><Search size={17}/><input aria-label="Search topics in roadmap" value={search} onChange={(event)=>setSearch(event.target.value)} placeholder="Find a topic in this roadmap…"/>{search&&<button aria-label="Clear topic search" onClick={()=>setSearch('')}><X size={16}/></button>}</label><span className="canvas-hint"><BookOpen size={15}/> Fixed roadmap layout · select a topic to open its learning guide</span></div>{search&&<div className="search-results"><span>{matching.length} matching topics:</span>{matching.slice(0,8).map((id)=><button key={id} onClick={()=>id.startsWith('path:')?navigate('/app/roadmaps/'+id.slice(5)):setSelected(id)}>{id.startsWith('path:')?titleForBranch(id.slice(5)):topicMap[id]?.title??id}</button>)}</div>}</div>
    <div className={'roadmap-workbench '+(selectedTopic?'with-topic-panel':'')}><div className="roadmap-canvas" aria-label={data.title+' interactive roadmap'}><ReactFlow key={selectedTopic?'canvas-with-panel':'canvas-full-width'} nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} nodeTypes={nodeTypes} fitView fitViewOptions={fitViewOptions} minZoom={.12} maxZoom={1.8} nodesDraggable={false} nodesConnectable={false} panOnDrag={false} panOnScroll={false} zoomOnScroll={false} zoomOnPinch={false} zoomOnDoubleClick={false} elementsSelectable proOptions={{hideAttribution:true}} defaultEdgeOptions={{type:'smoothstep'}}><Background variant={BackgroundVariant.Dots} color="#eadfce" gap={22} size={1.2}/><Controls showInteractive={false} showFitView={false} position="bottom-left"/><MiniMap pannable={false} zoomable={false} nodeColor={(node)=>{const nodeData=node.data as FlowData;return nodeData.special?'#e5a522':nodeData.status==='completed'?'#57987d':nodeData.status==='in-progress'?'#d0882f':nodeData.status==='available'?'#b64032':'#ded6ca'}} maskColor="rgba(246,243,237,.7)" position="bottom-right"/></ReactFlow><div className="canvas-legend"><span><i className="legend-locked"/>Locked</span><span><i className="legend-available"/>Available</span><span><i className="legend-progress"/>In Progress</span><span><i className="legend-done"/>Completed</span></div></div>{selectedTopic&&<TopicPanel topic={selectedTopic} close={()=>setSelected(null)} status={status[selectedTopic.id]??'locked'} saving={saving} error={progressError} onStatus={(value)=>void changeStatus(selectedTopic.id,value)}/>}</div>
    <div className="roadmap-mobile-note">Select a topic card to view details. Use the map controls to zoom and pan.</div>
  </div>
}
