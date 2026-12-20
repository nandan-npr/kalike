import { model, Schema, type InferSchemaType } from 'mongoose'

const roadmapRefSchema=new Schema({kind:{type:String,enum:['topic','roadmap'],required:true},refId:{type:Schema.Types.ObjectId,required:true},canonicalId:{type:String,required:true},order:{type:Number,required:true}},{_id:false})
const roadmapSchema=new Schema({
  slug:{type:String,required:true,unique:true,index:true},
  title:{type:String,required:true},description:{type:String,required:true},category:{type:String,required:true,index:true},
  topicRefs:{type:[roadmapRefSchema],default:[]},
  topicCount:{type:Number,required:true,default:0},
},{timestamps:true,versionKey:false})
export type RoadmapDocument=InferSchemaType<typeof roadmapSchema>
export const CareerRoadmap=model('CareerRoadmap',roadmapSchema,'careerRoadmaps')
export const SkillRoadmap=model('SkillRoadmap',roadmapSchema,'skillRoadmaps')
