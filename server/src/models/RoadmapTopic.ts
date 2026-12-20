import { model, Schema, type InferSchemaType } from 'mongoose'

const roadmapTopicSchema=new Schema({
  canonicalId:{type:String,required:true,unique:true,index:true},
  title:{type:String,required:true,index:true},description:{type:String,required:true},learningObjectives:{type:String,required:true},whyItMatters:{type:String,required:true},
  prerequisiteIds:{type:[String],default:[]},
  exercise:{type:String,required:true},project:{type:String,required:true},
  resourceIds:{type:[Schema.Types.ObjectId],ref:'LearningResource',default:[]},
},{timestamps:true,versionKey:false})
export type RoadmapTopicDocument=InferSchemaType<typeof roadmapTopicSchema>
export const RoadmapTopic=model('RoadmapTopic',roadmapTopicSchema)
