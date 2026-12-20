import { CareerRoadmap, SkillRoadmap } from '../models/Roadmap.js'
import { RoadmapTopic } from '../models/RoadmapTopic.js'

export function roadmapModel(kind?:'career'|'skill'){
  return kind==='career'?CareerRoadmap:kind==='skill'?SkillRoadmap:null
}
export async function findRoadmap(slug:string){
  const career=await CareerRoadmap.findOne({slug}).lean()
  if(career)return {roadmap:career,kind:'career' as const}
  const skill=await SkillRoadmap.findOne({slug}).lean()
  return skill?{roadmap:skill,kind:'skill' as const}:null
}
export async function findTopic(canonicalId:string){return RoadmapTopic.findOne({canonicalId}).lean()}
export async function listAllRoadmaps(){
  const [career,skill]=await Promise.all([CareerRoadmap.find().lean(),SkillRoadmap.find().lean()])
  return [...career.map((item)=>({...item,kind:'career' as const})),...skill.map((item)=>({...item,kind:'skill' as const}))]
}
