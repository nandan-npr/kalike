import { model, Schema, type InferSchemaType } from 'mongoose'

const roadmapConnectionSchema=new Schema({
  roadmapSlug:{type:String,required:true,index:true},
  sourceRef:{type:String,required:true},targetRef:{type:String,required:true},
  relation:{type:String,enum:['branch','sequence','prerequisite'],required:true},
  order:{type:Number,required:true,default:0},
},{timestamps:true,versionKey:false})
roadmapConnectionSchema.index({roadmapSlug:1,sourceRef:1,targetRef:1,relation:1},{unique:true})
export type RoadmapConnectionDocument=InferSchemaType<typeof roadmapConnectionSchema>
export const RoadmapConnection=model('RoadmapConnection',roadmapConnectionSchema)
