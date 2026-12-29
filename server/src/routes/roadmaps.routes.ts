import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError, routeParam } from '../http/errors.js'
import { RoadmapConnection } from '../models/RoadmapConnection.js'
import { LearningResource } from '../models/LearningResource.js'
import { CareerRoadmap, SkillRoadmap } from '../models/Roadmap.js'
import { RoadmapTopic } from '../models/RoadmapTopic.js'
import { findRoadmap, roadmapModel } from '../services/roadmaps.js'
import { getCuratedTopicResources } from '../services/curatedLearningResources.js'

const router=Router()
const pagingSchema=z.object({page:z.coerce.number().int().min(1).default(1),limit:z.coerce.number().int().min(1).max(100).default(50),kind:z.enum(['career','skill']).optional(),category:z.string().max(80).optional(),search:z.string().max(120).optional()})
const escapeRegex=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
router.use(requireAuth,requireRole('student'))

router.get('/',asyncRoute(async(req,res)=>{
  const query=pagingSchema.parse(req.query)
  const Model=roadmapModel(query.kind)
  const filter:Record<string,unknown>={}
  if(query.category)filter.category=query.category
  if(query.search)filter.$or=[{title:{$regex:escapeRegex(query.search),$options:'i'}},{description:{$regex:escapeRegex(query.search),$options:'i'}},{category:{$regex:escapeRegex(query.search),$options:'i'}}]
  const page=query.page,limit=query.limit,skip=(page-1)*limit
  const models=query.kind?[[query.kind,Model!] as const]:[['career',CareerRoadmap] as const,['skill',SkillRoadmap] as const]
  const chunks=await Promise.all(models.map(async([kind,Current])=>{
    const [items,total]=await Promise.all([Current.find(filter).sort({title:1}).skip(skip).limit(limit).lean(),Current.countDocuments(filter)])
    return {items,total,kind}
  }))
  const total=chunks.reduce((sum,chunk)=>sum+chunk.total,0)
  res.json({data:chunks.flatMap((chunk)=>chunk.items.map((item)=>({slug:item.slug,title:item.title,description:item.description,category:item.category,kind:chunk.kind,topicCount:item.topicCount}))),meta:{page,limit,total,pages:Math.ceil(total/limit)}})
}))

router.get('/:slug',asyncRoute(async(req,res)=>{
  const slug=routeParam(req.params.slug,'Roadmap slug')
  const found=await findRoadmap(slug)
  if(!found)throw new HttpError(404,'ROADMAP_NOT_FOUND','This roadmap is not available.')
  const {roadmap,kind}=found
  const [connections,topics]=await Promise.all([
    RoadmapConnection.find({roadmapSlug:roadmap.slug}).sort({order:1}).lean(),
    RoadmapTopic.find({canonicalId:{$in:roadmap.topicRefs.filter((ref)=>ref.kind==='topic').map((ref)=>ref.canonicalId)}}).lean(),
  ])
  const byId=new Map(topics.map((topic)=>[topic.canonicalId,topic]))
  const prerequisiteIds=[...new Set(topics.flatMap((topic)=>topic.prerequisiteIds))]
  const prerequisiteTopics=await RoadmapTopic.find({canonicalId:{$in:prerequisiteIds}}).select('canonicalId title').lean()
  const prerequisiteTitles=new Map(prerequisiteTopics.map((topic)=>[topic.canonicalId,topic.title]))
  const resources=await LearningResource.find({canonicalTopicId:{$in:[...byId.keys()]},active:true}).lean()
  const byTopic=new Map<string,typeof resources>()
  for(const resource of resources){const list=byTopic.get(resource.canonicalTopicId)??[];list.push(resource);byTopic.set(resource.canonicalTopicId,list)}
  const branchSlugs=roadmap.topicRefs.filter((ref)=>ref.kind==='roadmap').map((ref)=>ref.canonicalId)
  const branches=await Promise.all(branchSlugs.map(async(slug)=>({slug,found:await findRoadmap(slug)})))
  const branchBySlug=new Map(branches.filter((branch)=>branch.found).map(({slug,found})=>[slug,found!]))
  const payload=roadmap.topicRefs.map((ref)=>{
    if(ref.kind==='roadmap'){const branch=branchBySlug.get(ref.canonicalId);return {kind:'roadmap',slug:ref.canonicalId,order:ref.order,title:branch?.roadmap.title??ref.canonicalId,description:branch?.roadmap.description??'',category:branch?.roadmap.category??'',roadmapKind:branch?.kind??'career'}}
    const topic=byId.get(ref.canonicalId)
    return {kind:'topic',canonicalId:ref.canonicalId,order:ref.order,topic:topic?{...topic,prerequisites:topic.prerequisiteIds.map((id)=>prerequisiteTitles.get(id)??id),resources:getCuratedTopicResources(ref.canonicalId,byTopic.get(ref.canonicalId)??[])}:null}
  })
  res.json({data:{slug:roadmap.slug,title:roadmap.title,description:roadmap.description,category:roadmap.category,kind,topicCount:roadmap.topicCount,entries:payload,connections}})
}))

router.get('/topics/:canonicalId',asyncRoute(async(req,res)=>{
  const canonicalId=routeParam(req.params.canonicalId,'Topic ID')
  const topic=await RoadmapTopic.findOne({canonicalId}).lean()
  if(!topic)throw new HttpError(404,'TOPIC_NOT_FOUND','This learning topic is not available.')
  const storedResources=await LearningResource.find({canonicalTopicId:topic.canonicalId,active:true}).sort({kind:1,label:1}).lean()
  const resources=getCuratedTopicResources(topic.canonicalId,storedResources)
  res.json({data:{...topic,resources}})
}))

export default router
