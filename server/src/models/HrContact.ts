import { model, Schema, type InferSchemaType } from 'mongoose'

const hrContactSchema=new Schema({
  name:{type:String,required:true,trim:true,index:true},
  company:{type:String,required:true,trim:true,index:true},
  phone:{type:String,default:null,trim:true},
  email:{type:String,required:true,lowercase:true,trim:true,index:true},
  district:{type:String,trim:true,default:'',index:true},
  verificationSource:{type:String,required:true},
  emailType:{type:String,enum:['individual_professional','public_professional_email','official_named_contact','public_hr_contact','shared_company_hr_mailbox','shared_company_recruitment_mailbox','not_publicly_listed'],default:'not_publicly_listed'},
  location:{type:String,default:''},linkedinUrl:{type:String,default:null},sourceUrl:{type:String,default:null},sourceUrls:{type:[String],default:[]},verificationDate:{type:Date,default:null},verificationNote:{type:String,default:''},recruitmentKey:{type:String,default:undefined},
  verifiedAt:{type:Date,default:null,index:true},
  createdBy:{type:Schema.Types.ObjectId,ref:'User',required:true},updatedBy:{type:Schema.Types.ObjectId,ref:'User',required:true},
},{timestamps:true,versionKey:false})
hrContactSchema.index({name:'text',company:'text',email:'text'})
hrContactSchema.index({company:1,district:1,verifiedAt:1})
hrContactSchema.index({recruitmentKey:1},{unique:true,sparse:true})
export type HrContactDocument=InferSchemaType<typeof hrContactSchema>
export const HrContact=model('HrContact',hrContactSchema)
