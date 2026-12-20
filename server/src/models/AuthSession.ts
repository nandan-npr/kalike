import { model, Schema, type InferSchemaType } from 'mongoose'

const authSessionSchema=new Schema({
  userId:{type:Schema.Types.ObjectId,ref:'User',required:true,index:true},
  refreshTokenHash:{type:String,required:true,select:false},
  expiresAt:{type:Date,required:true,index:{expires:0}},
  lastUsedAt:{type:Date,required:true,default:Date.now},
},{timestamps:true,versionKey:false})
export type AuthSessionDocument=InferSchemaType<typeof authSessionSchema>
export const AuthSession=model('AuthSession',authSessionSchema)
