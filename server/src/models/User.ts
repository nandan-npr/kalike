import { model, Schema, type InferSchemaType } from 'mongoose'

const userSchema=new Schema({
  fullName:{type:String,required:true,trim:true,maxlength:120},
  email:{type:String,required:true,lowercase:true,trim:true,unique:true,index:true},
  mobile:{type:String,default:'',trim:true,maxlength:32},
  passwordHash:{type:String,required:true,select:false},
  role:{type:String,enum:['student','admin'],default:'student',required:true,index:true},
  disabled:{type:Boolean,default:false,required:true},
},{timestamps:true,versionKey:false})

export type UserDocument=InferSchemaType<typeof userSchema>
export const User=model('User',userSchema)
