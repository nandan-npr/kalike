import { model, Schema, type InferSchemaType } from 'mongoose'

const employeeLeadSchema=new Schema({
  sourceLeadId:{type:String,trim:true,default:undefined},
  name:{type:String,required:true,trim:true},
  company:{type:String,required:true,trim:true,index:true},
  companySegment:{type:String,default:'',trim:true},
  designation:{type:String,required:true,trim:true},
  experienceEvidence:{type:String,required:true,trim:true},
  location:{type:String,required:true,trim:true,index:true},
  linkedinUrl:{type:String,default:null,trim:true},
  normalizedLinkedInUrl:{type:String,default:undefined,trim:true},
  publicEmail:{type:String,default:undefined,lowercase:true,trim:true},
  normalizedPublicEmail:{type:String,default:undefined,lowercase:true,trim:true},
  publicEmailSourceUrl:{type:String,default:'',trim:true},
  publicEmailType:{type:String,default:'',trim:true},
  emailVerificationStatus:{type:String,enum:['not_obtained','not_tested','verified','undeliverable'],default:'not_obtained',required:true,index:true},
  researchBatch:{type:String,enum:['batch_1','batch_2','manual'],default:'manual',required:true,index:true},
  normalizedNameCompany:{type:String,required:true,trim:true},
  evidenceNotes:{type:String,default:'',trim:true},
  leadStatus:{type:String,enum:['research_lead','contacted','qualified','rejected','promoted'],default:'research_lead',required:true,index:true},
  employmentVerificationStatus:{type:String,enum:['pending','verified','not_current'],default:'pending',required:true,index:true},
  confirmedCompany:{type:String,default:'',trim:true},
  confirmedDesignation:{type:String,default:'',trim:true},
  verificationDate:{type:Date,default:null},
  confirmedTotalExperience:{type:Number,default:null,min:0,max:80},
  confirmedCompanyExperience:{type:Number,default:null,min:0,max:80},
  professionalEmail:{type:String,default:undefined,lowercase:true,trim:true},
  normalizedProfessionalEmail:{type:String,default:undefined,lowercase:true,trim:true},
  emailProvidedByEmployee:{type:Boolean,default:false,required:true},
  emailConfirmed:{type:Boolean,default:false,required:true},
  consentStatus:{type:String,enum:['not_obtained','confirmed','withdrawn'],default:'not_obtained',required:true,index:true},
  consentConfirmedAt:{type:Date,default:null},
  consentConfirmedBy:{type:Schema.Types.ObjectId,ref:'User',default:null},
  referralAvailability:{type:String,enum:['unknown','open','unavailable'],default:'unknown',required:true},
  studentVisible:{type:Boolean,default:false,required:true,index:true},
  promotedReferralId:{type:Schema.Types.ObjectId,ref:'EmployeeReferral',default:null},
  createdBy:{type:Schema.Types.ObjectId,ref:'User',required:true},
  updatedBy:{type:Schema.Types.ObjectId,ref:'User',required:true},
},{timestamps:true,versionKey:false})

employeeLeadSchema.index({normalizedLinkedInUrl:1},{unique:true,partialFilterExpression:{normalizedLinkedInUrl:{$type:'string'}}})
employeeLeadSchema.index({normalizedPublicEmail:1},{unique:true,partialFilterExpression:{normalizedPublicEmail:{$type:'string'}}})
employeeLeadSchema.index({normalizedProfessionalEmail:1},{unique:true,partialFilterExpression:{normalizedProfessionalEmail:{$type:'string'}}})
employeeLeadSchema.index({sourceLeadId:1},{unique:true,sparse:true})
employeeLeadSchema.index({normalizedNameCompany:1},{unique:true})
employeeLeadSchema.index({company:1,location:1})
employeeLeadSchema.index({studentVisible:1,leadStatus:1,companySegment:1,location:1})
employeeLeadSchema.index({designation:1})
employeeLeadSchema.index({referralAvailability:1})
employeeLeadSchema.index({employmentVerificationStatus:1,consentStatus:1,referralAvailability:1,emailVerificationStatus:1})
employeeLeadSchema.index({createdAt:-1})

export type EmployeeLeadDocument=InferSchemaType<typeof employeeLeadSchema>
export const EmployeeLead=model('EmployeeLead',employeeLeadSchema)
