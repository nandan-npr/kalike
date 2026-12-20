import mongoose from 'mongoose'
import { env } from './env.js'

export async function connectDatabase(uri=env.MONGODB_URI):Promise<void>{
  await mongoose.connect(uri,{dbName:'kalike',autoIndex:env.NODE_ENV!=='production',serverSelectionTimeoutMS:10_000})
  if(mongoose.connection.name!=='kalike') throw new Error('Database safety check failed: KALIKE may connect only to the kalike database.')
}

export async function disconnectDatabase():Promise<void>{await mongoose.disconnect()}
