import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, requireRole } from '../http/auth.js'
import { asyncRoute, HttpError, routeParam } from '../http/errors.js'
import { StudentTopicProgress } from '../models/StudentTopicProgress.js'
import { findRoadmap, findTopic } from '../services/roadmaps.js'

const router=Router()
const statusSchema=z.object({status:z.enum(['locked','available','in-progress','completed'])})
router.use(requireAuth,requireRole('student'))

router.get('/',asyncRoute(async(req,res)=>{
  const items=await StudentTopicProgress.find({studentId:req.auth!.userId}).lean()
  res.json({data:items.map((item)=>({topicId:item.canonicalTopicId,status:item.status,updatedAt:item.updatedAt}))})
}))

router.get('/roadmaps/:slug',asyncRoute(async(req,res)=>{
  const slug=routeParam(req.params.slug,'Roadmap slug')
  const found=await findRoadmap(slug)
  if(!found)throw new HttpError(404,'ROADMAP_NOT_FOUND','This roadmap is not available.')
  const topicIds=found.roadmap.topicRefs.filter((ref)=>ref.kind==='topic').map((ref)=>ref.canonicalId)
  const items=await StudentTopicProgress.find({studentId:req.auth!.userId,canonicalTopicId:{$in:topicIds}}).lean()
  const byId=new Map(items.map((item)=>[item.canonicalTopicId,item]))
  const entries=topicIds.map((topicId)=>({topicId,status:byId.get(topicId)?.status??'locked',updatedAt:byId.get(topicId)?.updatedAt??null}))
  const completed=entries.filter((item)=>item.status==='completed').length
  res.json({data:{roadmapSlug:found.roadmap.slug,entries,completed,total:entries.length,percentage:entries.length?Math.round(completed/entries.length*100):0}})
}))

router.put('/topics/:canonicalId',asyncRoute(async(req,res)=>{
  const {status}=statusSchema.parse(req.body)
  const canonicalId=routeParam(req.params.canonicalId,'Topic ID')
  const topic=await findTopic(canonicalId)
  if(!topic)throw new HttpError(404,'TOPIC_NOT_FOUND','This learning topic is not available.')
  const item=await StudentTopicProgress.findOneAndUpdate({studentId:req.auth!.userId,canonicalTopicId:topic.canonicalId},{$set:{status}},{returnDocument:'after',upsert:true,runValidators:true,setDefaultsOnInsert:true})
  res.json({data:{topicId:item.canonicalTopicId,status:item.status,updatedAt:item.updatedAt}})
}))

export default router
