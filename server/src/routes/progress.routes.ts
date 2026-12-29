import { Router } from 'express'
import { Types } from 'mongoose'
import { z } from 'zod'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError, routeParam } from '../http/errors.js'
import { StudentLearningActivity } from '../models/StudentLearningActivity.js'
import { StudentRoadmap } from '../models/StudentRoadmap.js'
import { StudentTopicProgress } from '../models/StudentTopicProgress.js'
import { RoadmapTopic } from '../models/RoadmapTopic.js'
import { findRoadmap, findTopic, listAllRoadmaps } from '../services/roadmaps.js'

const router=Router()
const statusSchema=z.object({status:z.enum(['locked','available','in-progress','completed'])})
router.use(requireAuth,requireRole('student'))

function collectTopicIds(slug:string,roadmaps:Map<string,Awaited<ReturnType<typeof listAllRoadmaps>>[number]>,visited=new Set<string>()):string[]{
  if(visited.has(slug))return []
  visited.add(slug)
  const roadmap=roadmaps.get(slug)
  if(!roadmap)return []
  return roadmap.topicRefs.flatMap((ref)=>ref.kind==='topic'?[ref.canonicalId]:collectTopicIds(ref.canonicalId,roadmaps,visited))
}

router.get('/',asyncRoute(async(req,res)=>{
  const items=await StudentTopicProgress.find({studentId:req.auth!.userId}).lean()
  res.json({data:items.map((item)=>({topicId:item.canonicalTopicId,status:item.status,updatedAt:item.updatedAt}))})
}))

router.get('/overview',asyncRoute(async(req,res)=>{
  const studentId=new Types.ObjectId(req.auth!.userId)
  const yearAgo=new Date(Date.now()-365*24*60*60*1000)
  const [allRoadmaps,savedRoadmaps,progressItems,activityDays,recentActivities]=await Promise.all([
    listAllRoadmaps(),
    StudentRoadmap.find({studentId}).sort({updatedAt:-1}).lean(),
    StudentTopicProgress.find({studentId}).sort({updatedAt:-1}).lean(),
    StudentLearningActivity.aggregate([
      {$match:{studentId,createdAt:{$gte:yearAgo}}},
      {$group:{_id:{$dateToString:{format:'%Y-%m-%d',date:'$createdAt',timezone:'Asia/Kolkata'}},count:{$sum:1}}},
      {$sort:{_id:1}},
    ]),
    StudentLearningActivity.find({studentId}).sort({createdAt:-1}).limit(40).lean(),
  ])
  const roadmapBySlug=new Map(allRoadmaps.map((item)=>[item.slug,item]))
  const progressById=new Map(progressItems.map((item)=>[item.canonicalTopicId,item]))
  const roadmaps=savedRoadmaps.flatMap((saved)=>{
    const roadmap=roadmapBySlug.get(saved.roadmapSlug)
    if(!roadmap)return []
    const topicIds=[...new Set(collectTopicIds(roadmap.slug,roadmapBySlug))]
    const entries=topicIds.map((topicId)=>progressById.get(topicId))
    const completed=entries.filter((item)=>item?.status==='completed').length
    const inProgress=entries.filter((item)=>item?.status==='in-progress').length
    const available=entries.filter((item)=>item?.status==='available').length
    const tracked=entries.filter((item)=>item&&item.status!=='locked').length
    const updatedAt=entries.reduce<Date|null>((latest,item)=>item?.updatedAt&&(!latest||item.updatedAt>latest)?item.updatedAt:latest,null)
    return [{slug:roadmap.slug,title:roadmap.title,description:roadmap.description,category:roadmap.category,kind:roadmap.kind,total:topicIds.length,completed,inProgress,available,tracked,percentage:topicIds.length?Math.round(completed/topicIds.length*100):0,updatedAt:updatedAt?.toISOString()??saved.updatedAt.toISOString()}]
  })
  const completedTopics=progressItems.filter((item)=>item.status==='completed').length
  const inProgressTopics=progressItems.filter((item)=>item.status==='in-progress').length
  const trackedTopics=progressItems.filter((item)=>item.status!=='locked').length
  const recent=recentActivities.map((item)=>({topicId:item.canonicalTopicId,roadmapSlug:item.roadmapSlug??null,status:item.status,kind:item.kind,createdAt:item.createdAt.toISOString()}))
  const currentLearning=progressItems.find((item)=>item.status==='in-progress'||item.status==='available')
  const continueHistory=currentLearning?recentActivities.find((item)=>item.canonicalTopicId===currentLearning.canonicalTopicId&&item.roadmapSlug):null
  const continueActivity=currentLearning?{topicId:currentLearning.canonicalTopicId,roadmapSlug:continueHistory?.roadmapSlug??null,status:currentLearning.status,createdAt:currentLearning.updatedAt.toISOString()}:null
  const continueTopic=continueActivity?await RoadmapTopic.findOne({canonicalId:continueActivity.topicId}).select('title').lean():null
  const recentTopicIds=[...new Set(recent.slice(0,8).map((item)=>item.topicId))]
  const recentTopics=await RoadmapTopic.find({canonicalId:{$in:recentTopicIds}}).select('canonicalId title').lean()
  const topicTitles=new Map(recentTopics.map((item)=>[item.canonicalId,item.title]))
  res.json({data:{
    stats:{completedTopics,inProgressTopics,trackedTopics,savedRoadmaps:roadmaps.length},
    roadmaps,
    activityDays:activityDays.map((item:{_id:string;count:number})=>({date:item._id,count:item.count})),
    recentActivity:recent.slice(0,8).map((item)=>({...item,title:topicTitles.get(item.topicId)??item.topicId})),
    continueLearning:continueActivity?{topicId:continueActivity.topicId,title:continueTopic?.title??continueActivity.topicId,roadmapSlug:continueActivity.roadmapSlug,status:continueActivity.status,updatedAt:continueActivity.createdAt}:null,
  }})
}))

router.get('/roadmaps/:slug',asyncRoute(async(req,res)=>{
  const slug=routeParam(req.params.slug,'Roadmap slug')
  const found=await findRoadmap(slug)
  if(!found)throw new HttpError(404,'ROADMAP_NOT_FOUND','This roadmap is not available.')
  const topicIds=found.roadmap.topicRefs.filter((ref)=>ref.kind==='topic').map((ref)=>ref.canonicalId)
  const [items,isSaved]=await Promise.all([
    StudentTopicProgress.find({studentId:req.auth!.userId,canonicalTopicId:{$in:topicIds}}).lean(),
    StudentRoadmap.exists({studentId:req.auth!.userId,roadmapSlug:slug}),
  ])
  const byId=new Map(items.map((item)=>[item.canonicalTopicId,item]))
  const entries=topicIds.map((topicId)=>({topicId,status:byId.get(topicId)?.status??'locked',updatedAt:byId.get(topicId)?.updatedAt??null}))
  const completed=entries.filter((item)=>item.status==='completed').length
  res.json({data:{roadmapSlug:found.roadmap.slug,entries,completed,total:entries.length,percentage:entries.length?Math.round(completed/entries.length*100):0,isSaved:Boolean(isSaved)}})
}))

router.post('/roadmaps/:slug',asyncRoute(async(req,res)=>{
  const slug=routeParam(req.params.slug,'Roadmap slug')
  const found=await findRoadmap(slug)
  if(!found)throw new HttpError(404,'ROADMAP_NOT_FOUND','This roadmap is not available.')
  await StudentRoadmap.findOneAndUpdate({studentId:req.auth!.userId,roadmapSlug:slug},{$setOnInsert:{studentId:req.auth!.userId,roadmapSlug:slug}},{upsert:true,returnDocument:'after',setDefaultsOnInsert:true})
  res.status(201).json({data:{roadmapSlug:slug,isSaved:true}})
}))

router.delete('/roadmaps/:slug',asyncRoute(async(req,res)=>{
  const slug=routeParam(req.params.slug,'Roadmap slug')
  await StudentRoadmap.deleteOne({studentId:req.auth!.userId,roadmapSlug:slug})
  res.json({data:{roadmapSlug:slug,isSaved:false}})
}))

router.put('/topics/:canonicalId',asyncRoute(async(req,res)=>{
  const {status}=statusSchema.parse(req.body)
  const canonicalId=routeParam(req.params.canonicalId,'Topic ID')
  const topic=await findTopic(canonicalId)
  if(!topic)throw new HttpError(404,'TOPIC_NOT_FOUND','This learning topic is not available.')
  const roadmapSlug=typeof req.query.roadmap==='string'?routeParam(req.query.roadmap,'Roadmap slug'):null
  if(roadmapSlug&&!await findRoadmap(roadmapSlug))throw new HttpError(404,'ROADMAP_NOT_FOUND','This roadmap is not available.')
  const previous=await StudentTopicProgress.findOne({studentId:req.auth!.userId,canonicalTopicId:topic.canonicalId}).lean()
  const item=await StudentTopicProgress.findOneAndUpdate({studentId:req.auth!.userId,canonicalTopicId:topic.canonicalId},{$set:{status}},{returnDocument:'after',upsert:true,runValidators:true,setDefaultsOnInsert:true})
  if(roadmapSlug){
    await StudentRoadmap.findOneAndUpdate({studentId:req.auth!.userId,roadmapSlug},{$setOnInsert:{studentId:req.auth!.userId,roadmapSlug}},{upsert:true,returnDocument:'after',setDefaultsOnInsert:true})
  }
  if(previous?.status!==status){
    const kind=status==='completed'?'topic-completed':status==='in-progress'?'topic-started':'progress-updated'
    await StudentLearningActivity.create({studentId:req.auth!.userId,canonicalTopicId:topic.canonicalId,roadmapSlug,kind,status})
  }
  res.json({data:{topicId:item.canonicalTopicId,status:item.status,updatedAt:item.updatedAt}})
}))

export default router
