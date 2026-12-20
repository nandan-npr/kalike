import { model, Schema, type InferSchemaType } from 'mongoose'

const educationSchema=new Schema({school:{type:String,trim:true},degree:{type:String,trim:true},branch:{type:String,trim:true},graduationYear:{type:Number,min:1900,max:2200},district:{type:String,trim:true}},{_id:false})
const studentProfileSchema=new Schema({
  userId:{type:Schema.Types.ObjectId,ref:'User',required:true,unique:true,index:true},
  headline:{type:String,trim:true,maxlength:120,default:''},
  about:{type:String,trim:true,maxlength:1000,default:''},
  city:{type:String,trim:true,default:''},
  education:{type:[educationSchema],default:[]},
  skills:{type:[{type:String,trim:true,maxlength:80}],default:[]},
  careerPreferences:{role:{type:String,trim:true,default:''},location:{type:String,trim:true,default:''},type:{type:String,enum:['Internship','Full-time','Either',''],default:''}},
  resumeId:{type:Schema.Types.ObjectId,ref:'Resume',default:null},
},{timestamps:true,versionKey:false})
export type StudentProfileDocument=InferSchemaType<typeof studentProfileSchema>
export const StudentProfile=model('StudentProfile',studentProfileSchema)
