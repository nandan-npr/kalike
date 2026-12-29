import { CareerRoadmap, SkillRoadmap } from '../models/Roadmap.js'
import { RoadmapTopic } from '../models/RoadmapTopic.js'

export function roadmapModel(kind?:'career'|'skill'){
  return kind==='career'?CareerRoadmap:kind==='skill'?SkillRoadmap:null
}
export async function listAllRoadmaps(){
  const [career,skill]=await Promise.all([CareerRoadmap.find().lean(),SkillRoadmap.find().lean()])
  return [...career.map((item)=>({...item,kind:'career' as const})),...skill.map((item)=>({...item,kind:'skill' as const}))]
}

type RoadmapCatalog=Awaited<ReturnType<typeof listAllRoadmaps>>
type CachedTopic=Awaited<ReturnType<typeof loadTopic>>

let roadmapCache:RoadmapCatalog|undefined
let roadmapCacheAt=0
let roadmapCachePending:Promise<RoadmapCatalog>|undefined
const topicCache=new Map<string,{expiresAt:number;value:CachedTopic}>()
const topicPending=new Map<string,Promise<CachedTopic>>()

/** Cache the shared roadmap catalogue briefly in each warm server instance. */
export async function listAllRoadmapsCached(ttlMs=30_000){
  if(process.env.NODE_ENV==='test')return listAllRoadmaps()
  if(roadmapCache&&Date.now()-roadmapCacheAt<ttlMs)return roadmapCache
  if(!roadmapCachePending){
    const pending=listAllRoadmaps().then((items)=>{
      roadmapCache=items
      roadmapCacheAt=Date.now()
      return items
    })
    roadmapCachePending=pending
  }
  const pending=roadmapCachePending
  try{return await pending}
  finally{if(roadmapCachePending===pending)roadmapCachePending=undefined}
}

export async function findRoadmap(slug:string){
  const catalog=await listAllRoadmapsCached()
  const found=catalog.find((item)=>item.slug===slug)
  if(!found)return null
  const {kind,...roadmap}=found
  return {roadmap,kind}
}

async function loadTopic(canonicalId:string){
  return RoadmapTopic.findOne({canonicalId}).lean()
}

export async function findTopic(canonicalId:string,ttlMs=30_000):Promise<CachedTopic>{
  if(process.env.NODE_ENV==='test')return loadTopic(canonicalId)
  const cached=topicCache.get(canonicalId)
  if(cached&&cached.expiresAt>Date.now())return cached.value
  if(!topicPending.has(canonicalId)){
    topicPending.set(canonicalId,loadTopic(canonicalId).then((value)=>{
      topicCache.set(canonicalId,{expiresAt:Date.now()+ttlMs,value})
      return value
    }).finally(()=>topicPending.delete(canonicalId)))
  }
  return topicPending.get(canonicalId)!
}

export function clearRoadmapCache():void{
  roadmapCache=undefined
  roadmapCacheAt=0
  roadmapCachePending=undefined
  topicCache.clear()
  topicPending.clear()
}
