import { Router } from 'express'
import { Types } from 'mongoose'
import { z } from 'zod'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError, routeParam } from '../http/errors.js'
import { StudentLearningActivity } from '../models/StudentLearningActivity.js'
import { StudentRoadmap } from '../models/StudentRoadmap.js'
import { StudentTopicProgress } from '../models/StudentTopicProgress.js'
import { RoadmapTopic } from '../models/RoadmapTopic.js'
import { findRoadmap, findTopic, listAllRoadmapsCached } from '../services/roadmaps.js'

const router=Router()
const statusSchema=z.object({status:z.enum(['locked','available','in-progress','completed'])})
router.use(requireAuth,requireRole('student'))

function collectTopicIds(slug:string,roadmaps:Map<string,Awaited<ReturnType<typeof listAllRoadmapsCached>>[number]>,visited=new Set<string>()):string[]{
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
  const [allRoadmaps,savedRoadmaps,progressItems,activityResults]=await Promise.all([
    listAllRoadmapsCached(),
    StudentRoadmap.find({studentId}).select('roadmapSlug updatedAt').sort({updatedAt:-1}).lean(),
    StudentTopicProgress.find({studentId}).select('canonicalTopicId status updatedAt').sort({updatedAt:-1}).lean(),
    StudentLearningActivity.aggregate([
      {$match:{studentId}},
      {$facet:{
        days:[
          {$match:{createdAt:{$gte:yearAgo}}},
          {$group:{_id:{$dateToString:{format:'%Y-%m-%d',date:'$createdAt',timezone:'Asia/Kolkata'}},count:{$sum:1}}},
          {$sort:{_id:1}},
        ],
        recent:[
          {$sort:{createdAt:-1}},
          {$limit:40},
          {$project:{_id:0,canonicalTopicId:1,roadmapSlug:1,status:1,kind:1,createdAt:1}},
        ],
      }},
    ]),
  ])
  const activitySummary=activityResults[0]??{days:[],recent:[]}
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
  const recentRaw=activitySummary.recent as Array<{canonicalTopicId:string;roadmapSlug?:string|null;status:string;kind:string;createdAt:Date}>
  const recent=recentRaw.map((item)=>({topicId:item.canonicalTopicId,roadmapSlug:item.roadmapSlug??null,status:item.status,kind:item.kind,createdAt:item.createdAt.toISOString()}))
  const currentLearning=progressItems.find((item)=>item.status==='in-progress'||item.status==='available')
  const continueHistory=currentLearning?recentRaw.find((item)=>item.canonicalTopicId===currentLearning.canonicalTopicId&&item.roadmapSlug):null
  const continueActivity=currentLearning?{topicId:currentLearning.canonicalTopicId,roadmapSlug:continueHistory?.roadmapSlug??null,status:currentLearning.status,createdAt:currentLearning.updatedAt.toISOString()}:null
  const recentTopicIds=[...new Set([...recent.slice(0,8).map((item)=>item.topicId),...(continueActivity?[continueActivity.topicId]:[])])]
  const topicDocuments=await RoadmapTopic.find({canonicalId:{$in:recentTopicIds}}).select('canonicalId title').lean()
  const topicTitles=new Map(topicDocuments.map((item)=>[item.canonicalId,item.title]))
  res.json({data:{
    stats:{completedTopics,inProgressTopics,trackedTopics,savedRoadmaps:roadmaps.length},
    roadmaps,
    activityDays:(activitySummary.days as Array<{_id:string;count:number}>).map((item)=>({date:item._id,count:item.count})),
    recentActivity:recent.slice(0,8).map((item)=>({...item,title:topicTitles.get(item.topicId)??item.topicId})),
    continueLearning:continueActivity?{topicId:continueActivity.topicId,title:topicTitles.get(continueActivity.topicId)??continueActivity.topicId,roadmapSlug:continueActivity.roadmapSlug,status:continueActivity.status,updatedAt:continueActivity.createdAt}:null,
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

  const studentId=new Types.ObjectId(req.auth!.userId)
  const now=new Date()
  const progressFilter={studentId,canonicalTopicId:topic.canonicalId,status:{$ne:status}}
  let item=await StudentTopicProgress.findOneAndUpdate(
    progressFilter,
    {$set:{status,updatedAt:now}},
    {returnDocument:'after',runValidators:true,timestamps:false},
  )
  let changed=Boolean(item)

  if(!item){
    try{
      const created=await StudentTopicProgress.create({studentId,canonicalTopicId:topic.canonicalId,status,createdAt:now,updatedAt:now})
      item=created
      changed=true
    }catch(error){
      const duplicateKey=typeof error==='object'&&error!==null&&'code' in error&&error.code===11000
      if(!duplicateKey)throw error
      item=await StudentTopicProgress.findOneAndUpdate(
        progressFilter,
        {$set:{status,updatedAt:now}},
        {returnDocument:'after',runValidators:true,timestamps:false},
      )
      changed=Boolean(item)
      item??=await StudentTopicProgress.findOne({studentId,canonicalTopicId:topic.canonicalId})
    }
  }
  if(!item)throw new HttpError(500,'PROGRESS_SAVE_FAILED','Your learning progress could not be saved.')

  if(roadmapSlug){
    await StudentRoadmap.findOneAndUpdate({studentId,roadmapSlug},{$setOnInsert:{studentId,roadmapSlug}},{upsert:true,returnDocument:'after',setDefaultsOnInsert:true})
  }
  if(changed){
    const kind=status==='completed'?'topic-completed':status==='in-progress'?'topic-started':'progress-updated'
    await StudentLearningActivity.create({studentId,canonicalTopicId:topic.canonicalId,roadmapSlug,kind,status})
  }
  res.json({data:{topicId:item.canonicalTopicId,status:item.status,updatedAt:item.updatedAt}})
}))

export default router
