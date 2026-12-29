import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import mongoose from 'mongoose'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { LearningResource } from '../models/LearningResource.js'
import { CareerRoadmap, SkillRoadmap } from '../models/Roadmap.js'
import { RoadmapConnection } from '../models/RoadmapConnection.js'
import { RoadmapTopic } from '../models/RoadmapTopic.js'
import { getCuratedTopicResources } from '../services/curatedLearningResources.js'

type CatalogTopic={id:string;title:string;description:string;learn:string;why:string;prerequisites:string[];docs:{label:string;url:string}[];videos:{label:string;url:string}[];tutorials:{label:string;url:string}[];exercise:string;project:string}
type CatalogRoadmap={id:string;title:string;description:string;category:string;kind:'career'|'skill';topics:string[]}

async function run(){
  const source=await import(pathToFileURL(resolve(process.cwd(),'..','src','data','catalog.ts')).href) as {topics:Record<string,CatalogTopic>;roadmaps:CatalogRoadmap[]}
  const topicIds=new Map<string,mongoose.Types.ObjectId>()
  for(const item of Object.values(source.topics)){
    const originalResources=[...item.docs.map((resource)=>({...resource,kind:'documentation' as const})),...item.videos.map((resource)=>({...resource,kind:'youtube' as const})),...item.tutorials.map((resource)=>({...resource,kind:'tutorial' as const}))]
    const resourceSpecs=getCuratedTopicResources(item.id,originalResources)
    await LearningResource.updateMany({canonicalTopicId:item.id,url:{$regex:'(youtube.com/results|google.com/search)',$options:'i'}},{$set:{active:false}})
    const resourceIds=[]
    for(const resource of resourceSpecs){
      const saved=await LearningResource.findOneAndUpdate({canonicalTopicId:item.id,url:resource.url},{$set:{kind:resource.kind,label:resource.label,active:true}},{upsert:true,returnDocument:'after',setDefaultsOnInsert:true})
      resourceIds.push(saved._id)
    }
    const prerequisiteIds=item.prerequisites.map((title)=>Object.values(source.topics).find((candidate)=>candidate.title===title)?.id??title)
    const saved=await RoadmapTopic.findOneAndUpdate({canonicalId:item.id},{$set:{title:item.title,description:item.description,learningObjectives:item.learn,whyItMatters:item.why,prerequisiteIds,exercise:item.exercise,project:item.project,resourceIds}},{upsert:true,returnDocument:'after',setDefaultsOnInsert:true})
    topicIds.set(item.id,saved._id)
  }

  const roadmapIds=new Map<string,mongoose.Types.ObjectId>()
  for(const item of source.roadmaps){
    const Model=item.kind==='career'?CareerRoadmap:SkillRoadmap
    const saved=await Model.findOneAndUpdate({slug:item.id},{$set:{slug:item.id,title:item.title,description:item.description,category:item.category,topicCount:item.topics.filter((ref)=>!ref.startsWith('path:')).length,topicRefs:[]}},{upsert:true,returnDocument:'after',setDefaultsOnInsert:true})
    roadmapIds.set(item.id,saved._id)
  }

  let connectionCount=0
  for(const item of source.roadmaps){
    const Model=item.kind==='career'?CareerRoadmap:SkillRoadmap
    const topicRefs=item.topics.map((ref,order)=>{
      if(ref.startsWith('path:'))return {kind:'roadmap',refId:roadmapIds.get(ref.slice(5))!,canonicalId:ref.slice(5),order}
      return {kind:'topic',refId:topicIds.get(ref)!,canonicalId:ref,order}
    })
    await Model.updateOne({slug:item.id},{$set:{topicRefs}})
    await RoadmapConnection.deleteMany({roadmapSlug:item.id})
    const connectionOps:Array<{updateOne:{filter:Record<string,unknown>;update:Record<string,unknown>;upsert:boolean}}> = []
    const lanes=[0,1,2].map((lane)=>item.topics.map((ref,index)=>({ref,index})).filter(({index})=>index%3===lane))
    for(const lane of lanes){
      if(!lane.length)continue
      connectionOps.push({updateOne:{filter:{roadmapSlug:item.id,sourceRef:'root',targetRef:lane[0]!.ref,relation:'branch'},update:{$set:{roadmapSlug:item.id,sourceRef:'root',targetRef:lane[0]!.ref,relation:lane[0]!.ref.startsWith('path:')?'branch':'sequence',order:lane[0]!.index}},upsert:true}})
      for(let index=1;index<lane.length;index++){
        const sourceRef=lane[index-1]!.ref,targetRef=lane[index]!.ref
        connectionOps.push({updateOne:{filter:{roadmapSlug:item.id,sourceRef,targetRef,relation:'sequence'},update:{$set:{roadmapSlug:item.id,sourceRef,targetRef,relation:'sequence',order:lane[index]!.index}},upsert:true}})
      }
    }
    for(const ref of item.topics.filter((value)=>!value.startsWith('path:'))){
      const topic=source.topics[ref]
      for(const prerequisiteId of topic?.prerequisites??[]){
        const prerequisite=Object.values(source.topics).find((candidate)=>candidate.title===prerequisiteId)
        if(prerequisite&&item.topics.includes(prerequisite.id))connectionOps.push({updateOne:{filter:{roadmapSlug:item.id,sourceRef:prerequisite.id,targetRef:ref,relation:'prerequisite'},update:{$set:{roadmapSlug:item.id,sourceRef:prerequisite.id,targetRef:ref,relation:'prerequisite',order:item.topics.indexOf(ref)}},upsert:true}})
      }
    }
    if(connectionOps.length){await RoadmapConnection.bulkWrite(connectionOps);connectionCount+=connectionOps.length}
  }
  console.info(JSON.stringify({database:mongoose.connection.name,careerRoadmaps:source.roadmaps.filter((item)=>item.kind==='career').length,skillRoadmaps:source.roadmaps.filter((item)=>item.kind==='skill').length,canonicalTopics:topicIds.size,connections:connectionCount}))
}

try{await connectDatabase();await run()}catch(error){console.error('Roadmap seed failed:',error);process.exitCode=1}finally{await disconnectDatabase()}
