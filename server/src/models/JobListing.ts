import { model, Schema, type InferSchemaType } from 'mongoose'

const jobListingSchema=new Schema({
  company:{type:String,required:true,trim:true,index:true},
  title:{type:String,required:true,trim:true,index:true},
  description:{type:String,required:true},eligibility:{type:String,default:''},requiredSkills:{type:[String],default:[]},
  district:{type:String,required:true,index:true},city:{type:String,required:true,index:true},industry:{type:String,required:true,index:true},
  experience:{type:String,required:true,index:true},employmentType:{type:String,enum:['Internship','Apprenticeship','Full-time','Not specified'],required:true,index:true},
  salary:{type:String,default:null},deadline:{type:Date,default:null},applicationUrl:{type:String,required:true},applyUrl:{type:String,default:null},source:{type:String,required:true},
  sourceUrl:{type:String,default:null},sourceUrls:{type:[String],default:[]},location:{type:String,default:''},verificationNote:{type:String,default:''},recruitmentKey:{type:String,default:undefined},
  verificationDate:{type:Date,default:null},status:{type:String,enum:['active','expired','closed'],default:'active',index:true},
  published:{type:Boolean,default:false,index:true},createdBy:{type:Schema.Types.ObjectId,ref:'User',required:true},updatedBy:{type:Schema.Types.ObjectId,ref:'User',required:true},
},{timestamps:true,versionKey:false})
jobListingSchema.index({title:'text',company:'text',description:'text'})
jobListingSchema.index({status:1,published:1,verificationDate:1,district:1,city:1,industry:1,experience:1,employmentType:1})
jobListingSchema.index({recruitmentKey:1},{unique:true,sparse:true})
export type JobListingDocument=InferSchemaType<typeof jobListingSchema>
export const JobListing=model('JobListing',jobListingSchema)
