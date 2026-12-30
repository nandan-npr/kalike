import mongoose from 'mongoose'
import { env } from './env.js'

let connectionPromise:Promise<typeof mongoose>|undefined
let failedConnectionAttempts=0
let retryNotBefore=0
let lastConnectionFailure:unknown

export async function connectDatabase(uri=env.MONGODB_URI):Promise<void>{
  if(mongoose.connection.readyState===1){
    if(mongoose.connection.name!=='kalike') throw new Error('Database safety check failed: KALIKE may connect only to the kalike database.')
    failedConnectionAttempts=0
    retryNotBefore=0
    lastConnectionFailure=undefined
    return
  }

  if(!connectionPromise&&Date.now()<retryNotBefore){
    throw new Error('Database reconnect is temporarily paused to protect the cluster.',{cause:lastConnectionFailure})
  }

  if(!connectionPromise){
    const pending=mongoose.connect(uri,{
      dbName:'kalike',
      autoIndex:env.NODE_ENV!=='production',
      maxPoolSize:env.MONGODB_MAX_POOL_SIZE,
      minPoolSize:env.MONGODB_MIN_POOL_SIZE,
      maxConnecting:2,
      maxIdleTimeMS:30_000,
      waitQueueTimeoutMS:env.MONGODB_WAIT_QUEUE_TIMEOUT_MS,
      connectTimeoutMS:5_000,
      serverSelectionTimeoutMS:5_000,
    }).catch((error:unknown)=>{
      failedConnectionAttempts+=1
      retryNotBefore=Date.now()+Math.min(30_000,1_000*2**Math.min(failedConnectionAttempts-1,5))
      lastConnectionFailure=error
      throw error
    })
    connectionPromise=pending
  }

  const pending=connectionPromise
  try{
    await pending
    failedConnectionAttempts=0
    retryNotBefore=0
    lastConnectionFailure=undefined
    if(mongoose.connection.name!=='kalike'){
      await mongoose.disconnect()
      throw new Error('Database safety check failed: KALIKE may connect only to the kalike database.')
    }
  }finally{
    if(connectionPromise===pending) connectionPromise=undefined
  }
}

export async function disconnectDatabase():Promise<void>{
  connectionPromise=undefined
  await mongoose.disconnect()
}
