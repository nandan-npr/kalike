import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Background, BackgroundVariant, Controls, Handle, MarkerType, MiniMap, Position, ReactFlow, useEdgesState, useNodesState } from '@xyflow/react'
import type { Edge, Node, NodeProps, NodeTypes } from '@xyflow/react'
import { ArrowLeft, ArrowUpRight, BookOpen, ChevronDown, ChevronRight, PanelRightClose, Search, X } from 'lucide-react'
import { BackendNotice, ProgressBadge } from '../components/Common'
import { api } from '../lib/api'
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
type ProgressData={roadmapSlug:string;entries:{topicId:string;status:ProgressStatus;updatedAt:string|null}[];completed:number;total:number;percentage:number}

function RoadmapNode({data}:NodeProps<FlowNode>){
  return <div role="button" tabIndex={0} aria-label={`Open ${data.title}`} onClick={data.onOpen} onKeyDown={(event)=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();data.onOpen()}}} className={`flow-node ${data.special?'flow-branch':''} ${data.selected?'flow-selected':''} ${data.status?`flow-status-${data.status}`:''}`}>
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
    const id=special?`path:${slug}`:`topic:${ref}`
    const lane=index%3,step=Math.floor(index/3)
    if(collapsed.includes(lane)&&step>0)return
    visibleIds.add(id)
    const topic=topicMap[ref]
    const branch=branches.get(slug)
    nodes.push({id,type:'roadmap',position:{x:285+step*252,y:62+lane*207},data:{title:special?branch?.title??slug:topic?.title??ref,summary:special?branch?.description??`Open the ${slug.replaceAll('-',' ')} roadmap.`:topic?.description??'',topicId:special?undefined:ref,status:special?undefined:status[ref]??'locked',lane,step,branch:groups[lane]?.[0]?.index===index,collapsed:collapsed.includes(lane),selected:selected===ref,special,onOpen:()=>special?openTopic(`__roadmap-${slug}`):openTopic(ref),onToggle:()=>openTopic(`__toggle-${lane}`)}})
  })
  const edges:Edge[]=roadmap.connections.flatMap((connection)=>{
    const resolve=(ref:string)=>ref==='root'?'roadmap-start':ref.startsWith('path:')?`path:${ref.slice(5)}`:`topic:${ref}`
    const source=resolve(connection.sourceRef),target=resolve(connection.targetRef)
    if(!visibleIds.has(source)||!visibleIds.has(target))return []
    const prerequisite=connection.relation==='prerequisite'
    return [{id:`${connection.relation}-${source}-${target}`,source,target,type:'smoothstep',...(prerequisite?{label:'prerequisite',labelStyle:{fontSize:9,fill:'#8b7767'},labelBgStyle:{fill:'#fffdf8',fillOpacity:.9}}:{}),markerEnd:{type:MarkerType.ArrowClosed,color:prerequisite?'#b79876':'#c43425'},style:{stroke:prerequisite?'#c8b7a5':'#c88d52',strokeWidth:1.5,...(prerequisite?{strokeDasharray:'5 4'}:{})}}]
  })
  return {nodes,edges}
}

function TopicPanel({topic,close,status,onStatus,saving,error}:{topic:Topic;close:()=>void;status:ProgressStatus;onStatus:(status:ProgressStatus)=>void;saving:boolean;error:string}){
  const sections=[['Official documentation',topic.docs],['Relevant YouTube lessons',topic.videos],['Tutorial websites',topic.tutorials]] as const
  return <aside className="topic-panel" aria-label={`${topic.title} details`}><div className="topic-panel-head"><div><span className="eyebrow">TOPIC DETAILS</span><h2>{topic.title}</h2></div><button className="icon-button" onClick={close} aria-label="Close topic details"><PanelRightClose size={19}/></button></div><p className="topic-intro">{topic.description}</p><label className="field status-select"><span>Your progress</span><select disabled={saving} value={status} onChange={(event)=>onStatus(event.target.value as ProgressStatus)} aria-label={`${topic.title} progress status`}>{progressOptions.map((option)=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>{saving&&<p className="field-hint">Saving your status…</p>}{error&&<BackendNotice>{error}</BackendNotice>}<div className="topic-detail-block"><h3>What you’ll learn</h3><p>{topic.learn}</p></div><div className="topic-detail-block"><h3>Why it matters</h3><p>{topic.why}</p></div><div className="topic-detail-block"><h3>Prerequisites</h3>{topic.prerequisites.length?<ul>{topic.prerequisites.map((item)=><li key={item}>{item}</li>)}</ul>:<p>No prerequisite topics listed.</p>}</div>{sections.map(([title,links])=><div className="topic-detail-block" key={title}><h3>{title}</h3>{links.length?<ul className="resource-links">{links.map((link)=><li key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.label} <ArrowUpRight size={13}/></a></li>)}</ul>:<p>No resources listed.</p>}</div>)}<div className="topic-detail-block"><h3>Practical coding exercise</h3><p>{topic.exercise}</p></div><div className="topic-detail-block"><h3>Project recommendation</h3><p>{topic.project}</p></div></aside>
}

export default function RoadmapDetailPage(){
  const {roadmapId=''}=useParams()
  const navigate=useNavigate()
  const status=useProgressStore((store)=>store.status)
  const setStatus=useProgressStore((store)=>store.setStatus)
  const hydrateProgress=useProgressStore((store)=>store.hydrate)
  const [roadmap,setRoadmap]=useState<RoadmapData|null>(null)
  const [loadedSlug,setLoadedSlug]=useState('')
  const [loadError,setLoadError]=useState('')
  const [selected,setSelected]=useState<string|null>(null)
  const [search,setSearch]=useState('')
  const [collapsed,setCollapsed]=useState<number[]>([])
  const [saving,setSaving]=useState(false)
  const [progressError,setProgressError]=useState('')
  const loading=loadedSlug!==roadmapId
  const currentError=loading?'':loadError
  const toggleBranch=useCallback((lane:number)=>setCollapsed((current)=>current.includes(lane)?current.filter((item)=>item!==lane):[...current,lane]),[])
  const openTopic=useCallback((id:string)=>{if(id.startsWith('__toggle-')){toggleBranch(Number(id.slice(9)));return}if(id.startsWith('__roadmap-')){navigate(`/app/roadmaps/${id.slice(10)}`);return}setSelected(id)},[navigate,toggleBranch])

  useEffect(()=>{
    const controller=new AbortController()
    void Promise.all([api<RoadmapData>(`/roadmaps/${encodeURIComponent(roadmapId)}`,{signal:controller.signal}),api<ProgressData>(`/progress/roadmaps/${encodeURIComponent(roadmapId)}`,{signal:controller.signal})]).then(([detail,progress])=>{setRoadmap(detail);setLoadError('');setSelected(null);setProgressError('');hydrateProgress(progress.entries)}).catch((error:unknown)=>{if(!controller.signal.aborted){setRoadmap(null);setLoadError(error instanceof Error?error.message:'Roadmap could not be loaded.')}}).finally(()=>{if(!controller.signal.aborted)setLoadedSlug(roadmapId)})
    return ()=>controller.abort()
  },[roadmapId,hydrateProgress])

  const data=loading?null:roadmap
  const topicMap=useMemo(()=>Object.fromEntries((data?.entries??[]).filter((entry):entry is Extract<ApiEntry,{kind:'topic'}>=>entry.kind==='topic'&&Boolean(entry.topic)).map((entry)=>[entry.canonicalId,toTopic(entry.topic!)])),[data])
  const refs=useMemo(()=>data?.entries.map((entry)=>entry.kind==='topic'?entry.canonicalId:`path:${entry.slug}`)??[],[data])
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
  const changeStatus=async(topicId:string,value:ProgressStatus)=>{setSaving(true);setProgressError('');try{await setStatus(topicId,value)}catch(error){setProgressError(error instanceof Error?error.message:'Progress could not be saved.')}finally{setSaving(false)}}

  if(loading)return <div className="loading-page" role="status">Loading roadmap…</div>
  if(!data)return <div className="not-found inside-workspace"><span className="eyebrow">Roadmap unavailable</span><h1>{currentError?'This learning path could not be loaded.':'That learning path isn’t available.'}</h1>{currentError&&<BackendNotice>{currentError}</BackendNotice>}<Link to="/app/roadmaps" className="button button-primary">Back to roadmaps</Link></div>
  return <div className="roadmap-detail-page"><div className="roadmap-detail-header"><div className="roadmap-breadcrumb"><Link to="/app/roadmaps"><ArrowLeft size={16}/> Roadmaps</Link><span>/</span><span>{data.title}</span></div><div className="roadmap-title-row"><div><span className="eyebrow">{data.kind==='career'?'CAREER ROADMAP':'SKILL ROADMAP'} · {topicRefs.length} TOPICS</span><h1>{data.title}</h1><p>{data.description}</p></div><div className="roadmap-progress-summary"><span>Progress in this roadmap</span><b>{completed} of {topicRefs.length} completed</b></div></div><div className="roadmap-tools"><label className="search-field"><Search size={17}/><input aria-label="Search topics in roadmap" value={search} onChange={(event)=>setSearch(event.target.value)} placeholder="Find a topic in this roadmap…"/>{search&&<button aria-label="Clear topic search" onClick={()=>setSearch('')}><X size={16}/></button>}</label><span className="canvas-hint"><BookOpen size={15}/> Drag to pan · scroll to zoom · select a topic for details</span></div>{search&&<div className="search-results"><span>{matching.length} matching topics:</span>{matching.slice(0,8).map((id)=><button key={id} onClick={()=>id.startsWith('path:')?navigate(`/app/roadmaps/${id.slice(5)}`):setSelected(id)}>{id.startsWith('path:')?titleForBranch(id.slice(5)):topicMap[id]?.title??id}</button>)}</div>}</div>
    <div className={`roadmap-workbench ${selectedTopic?'with-topic-panel':''}`}><div className="roadmap-canvas" aria-label={`${data.title} interactive roadmap`}><ReactFlow key={selectedTopic?'canvas-with-panel':'canvas-full-width'} nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} nodeTypes={nodeTypes} fitView fitViewOptions={fitViewOptions} minZoom={.12} maxZoom={1.8} nodesDraggable nodesConnectable={false} elementsSelectable proOptions={{hideAttribution:true}} defaultEdgeOptions={{type:'smoothstep'}}><Background variant={BackgroundVariant.Dots} color="#eadfce" gap={22} size={1.2}/><Controls showInteractive={false} position="bottom-left"/><MiniMap pannable zoomable nodeColor={(node)=>{const data=node.data as FlowData;return data.special?'#e5a522':data.status==='completed'?'#57987d':data.status==='in-progress'?'#d0882f':data.status==='available'?'#b64032':'#ded6ca'}} maskColor="rgba(246,243,237,.7)" position="bottom-right"/></ReactFlow><div className="canvas-legend"><span><i className="legend-locked"/>Locked</span><span><i className="legend-available"/>Available</span><span><i className="legend-progress"/>In Progress</span><span><i className="legend-done"/>Completed</span></div></div>{selectedTopic&&<TopicPanel topic={selectedTopic} close={()=>setSelected(null)} status={status[selectedTopic.id]??'locked'} saving={saving} error={progressError} onStatus={(value)=>void changeStatus(selectedTopic.id,value)}/>}</div>
    <div className="roadmap-mobile-note">Select a topic card to view details. Use the map controls to zoom and pan.</div>
  </div>
}
