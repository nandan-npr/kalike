import { z } from 'zod'
import { connectDatabase, disconnectDatabase } from '../config/database.js'
import { User } from '../models/User.js'
import { hashPassword } from '../services/passwords.js'

const setupSchema=z.object({email:z.email().transform((value)=>value.toLowerCase().trim()),fullName:z.string().trim().min(2).max(120),password:z.string().min(12).max(72)})
const result=setupSchema.safeParse({email:process.env.KALIKE_ADMIN_EMAIL,fullName:process.env.KALIKE_ADMIN_NAME,password:process.env.KALIKE_ADMIN_PASSWORD})
if(!result.success){console.error('Set KALIKE_ADMIN_EMAIL, KALIKE_ADMIN_NAME and KALIKE_ADMIN_PASSWORD in the local environment before running the admin setup command.');process.exit(1)}
try{
  await connectDatabase()
  const exists=await User.exists({email:result.data.email})
  if(exists)throw new Error('That email already belongs to a KALIKE account. Admin setup never elevates an existing account.')
  await User.create({email:result.data.email,fullName:result.data.fullName,mobile:'',passwordHash:await hashPassword(result.data.password),role:'admin'})
  console.info('Admin account created in the kalike database.')
}catch(error){console.error('Admin setup failed:',error instanceof Error?error.message:'Unexpected error');process.exitCode=1}finally{await disconnectDatabase()}
