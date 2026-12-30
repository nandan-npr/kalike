import type { Store } from 'express-rate-limit'
import { env } from '../config/env.js'

type RedisReply<T>={result:T;error?:string}

const incrementScript="local hits=redis.call('INCR',KEYS[1]); if hits==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end; return {hits,redis.call('PTTL',KEYS[1])}"
const readScript="local hits=redis.call('GET',KEYS[1]); if not hits then return {0,-2} end; return {tonumber(hits),redis.call('PTTL',KEYS[1])}"

function resetDate(ttl:number,windowMs:number):Date{
  return new Date(Date.now()+(ttl>0?ttl:windowMs))
}

/**
 * An express-rate-limit Store backed by Upstash Redis REST.
 * If Upstash is unavailable, this store falls back to per-instance memory
 * until Redis is reachable again. Configure Upstash to enforce limits globally.
 */
export function createSharedRateLimitStore(namespace:string,windowMs:number):Store|undefined{
  const url=env.UPSTASH_REDIS_REST_URL?.replace(new RegExp('/$'),'')
  const token=env.UPSTASH_REDIS_REST_TOKEN
  if(!url||!token)return undefined
  const endpoint:string=url
  const authToken:string=token

  const keyFor=(key:string)=>`kalike:ratelimit:${namespace}:${key}`
  const local=new Map<string,{totalHits:number;resetAt:number}>()
  let warned=false

  async function command<T>(parts:string[]):Promise<T>{
    const response=await fetch(endpoint,{
      method:'POST',
      headers:{Authorization:`Bearer ${authToken}`,'Content-Type':'application/json'},
      body:JSON.stringify(parts),
      signal:AbortSignal.timeout(750),
    })
    if(!response.ok)throw new Error(`Upstash REST returned HTTP ${response.status}.`)
    const payload=await response.json() as RedisReply<T>
    if(payload.error)throw new Error(`Upstash REST error: ${payload.error}`)
    return payload.result
  }

  function noteFallback(error:unknown){
    if(warned)return
    warned=true
    console.error('[KALIKE] Shared rate-limit storage is unavailable; using per-instance memory until it recovers.',error)
  }
  function localIncrement(key:string){
    const now=Date.now()
    if(!local.has(key)&&local.size>=10_000){
      for(const [entry,value] of local)if(value.resetAt<=now)local.delete(entry)
      while(local.size>=10_000){
        const oldest=local.keys().next().value
        if(oldest===undefined)break
        local.delete(oldest)
      }
    }
    const current=local.get(key)
    const next=!current||current.resetAt<=now
      ?{totalHits:1,resetAt:now+windowMs}
      :{totalHits:current.totalHits+1,resetAt:current.resetAt}
    local.set(key,next)
    return {totalHits:next.totalHits,resetTime:new Date(next.resetAt)}
  }
  function localGet(key:string){
    const current=local.get(key)
    if(!current||current.resetAt<=Date.now()){local.delete(key);return undefined}
    return {totalHits:current.totalHits,resetTime:new Date(current.resetAt)}
  }

  const store={
    init(){},
    async get(key:string){
      try{
        const [totalHits,ttl]=await command<[number,number]>(['EVAL',readScript,'1',keyFor(key)])
        if(!totalHits)return undefined
        return {totalHits,resetTime:resetDate(ttl,windowMs)}
      }catch(error){noteFallback(error);return localGet(key)}
    },
    async increment(key:string){
      try{
        const [totalHits,ttl]=await command<[number,number]>(['EVAL',incrementScript,'1',keyFor(key),String(windowMs)])
        warned=false
        return {totalHits,resetTime:resetDate(ttl,windowMs)}
      }catch(error){noteFallback(error);return localIncrement(key)}
    },
    async decrement(key:string){
      try{await command<number>(['DECR',keyFor(key)])}
      catch(error){noteFallback(error);const item=local.get(key);if(item){item.totalHits=Math.max(0,item.totalHits-1);local.set(key,item)}}
    },
    async resetKey(key:string){
      try{await command<number>(['DEL',keyFor(key)])}
      catch(error){noteFallback(error);local.delete(key)}
    },
    async shutdown(){},
  }
  return store as unknown as Store
}
