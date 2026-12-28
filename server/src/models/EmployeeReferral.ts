import { model, Schema, type InferSchemaType } from 'mongoose'

const employeeReferralSchema=new Schema({
  name:{type:String,required:true,trim:true},
  company:{type:String,required:true,trim:true},
  designation:{type:String,required:true,trim:true},
  totalExperience:{type:Number,required:true,min:0,max:80},
  companyExperience:{type:Number,required:true,min:0,max:80},
  location:{type:String,required:true,trim:true},
  email:{type:String,required:true,lowercase:true,trim:true,unique:true,index:true},
  linkedinUrl:{type:String,default:null},
  skills:{type:[String],default:[]},
  availability:{type:String,enum:['open','unavailable'],default:'unavailable',required:true,index:true},
  verified:{type:Boolean,default:false,required:true,index:true},
  lastVerifiedAt:{type:Date,default:null},
  consentConfirmed:{type:Boolean,default:false,required:true,index:true},
  employeeLeadId:{type:Schema.Types.ObjectId,ref:'EmployeeLead'},
  createdBy:{type:Schema.Types.ObjectId,ref:'User',required:true},
  updatedBy:{type:Schema.Types.ObjectId,ref:'User',required:true},
},{timestamps:true,versionKey:false})

employeeReferralSchema.index({company:1})
employeeReferralSchema.index({designation:1})
employeeReferralSchema.index({location:1})
employeeReferralSchema.index({company:1,designation:1,availability:1,verified:1,consentConfirmed:1})
employeeReferralSchema.index({employeeLeadId:1},{unique:true,partialFilterExpression:{employeeLeadId:{$type:'objectId'}}})

export type EmployeeReferralDocument=InferSchemaType<typeof employeeReferralSchema>
export const EmployeeReferral=model('EmployeeReferral',employeeReferralSchema)
