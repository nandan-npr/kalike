import http from 'k6/http'
import { check, sleep } from 'k6'

const baseUrl=(__ENV.BASE_URL??'').replace(/\/$/,'')
const baseUrlObject=baseUrl?new URL(baseUrl):null
const apiUrl=`${baseUrl}/api/v1`
const maxVus=Number(__ENV.K6_MAX_VUS??1000)
const stageTargets=[25,50,100,250,500,1000].filter((value)=>value<maxVus).concat([maxVus]).filter((value,index,array)=>array.indexOf(value)===index)
const stages=stageTargets.flatMap((target)=>[{duration:'45s',target},{duration:'90s',target}])
stages.push({duration:'60s',target:0})

function loadUsers(){
  if(__ENV.K6_USERS)return __ENV.K6_USERS.split(/[\r\n,]+/)
  if(__ENV.K6_USERS_FILE)return open(__ENV.K6_USERS_FILE).split(/[\r\n,]+/)
  return []
}
const configuredUsers=loadUsers()
const bypassToken=__ENV.VERCEL_AUTOMATION_BYPASS_SECRET??''
const baseHeaders=bypassToken?{'x-vercel-protection-bypass':bypassToken}:{}
const jsonParams={headers:{...baseHeaders,'Content-Type':'application/json'}}
const productionHosts=new Set([
  'kalike-rouge.vercel.app',
  'kalike-nandan-s-projects4.vercel.app',
  'kalike-git-main-nandan-s-projects4.vercel.app',
])

export const options={
  stages,
  gracefulRampDown:'30s',
  thresholds:{
    http_req_failed:['rate<0.01'],
    http_req_duration:['p(95)<1000','p(99)<2000'],
    checks:['rate>0.99'],
  },
}

export function setup(){
  if(!baseUrlObject)throw new Error('Set BASE_URL to the staging deployment origin.')
  if(baseUrlObject.protocol!=='https:'||baseUrlObject.pathname!=='/'||baseUrlObject.search||baseUrlObject.hash)throw new Error('BASE_URL must be an HTTPS origin without a path, query or fragment.')
  if(productionHosts.has(baseUrlObject.hostname.toLowerCase()))throw new Error('Refusing to load test a known KALIKE production domain. Use a dedicated staging deployment.')
  if(__ENV.K6_STAGING_CONFIRMATION!=='YES - STAGING ONLY')throw new Error('Explicit staging-only confirmation is required before generating load.')
  if(!Number.isInteger(maxVus)||maxVus<1||maxVus>1000)throw new Error('K6_MAX_VUS must be between 1 and 1000.')
  const users=configuredUsers.map((value)=>value.trim()).filter(Boolean)
  if(users.length<maxVus)throw new Error(`Need at least ${maxVus} distinct K6 student emails; received ${users.length}.`)
  if(new Set(users).size!==users.length)throw new Error('K6 student emails must be unique; duplicate test identities are not allowed.')
  if(!__ENV.K6_USER_PASSWORD)throw new Error('Set K6_USER_PASSWORD for the provisioned staging student accounts.')
  if(!__ENV.K6_ROADMAP_SLUG||!__ENV.K6_TOPIC_ID)throw new Error('Set K6_ROADMAP_SLUG and K6_TOPIC_ID to seeded catalogue values.')

  const live=http.get(`${apiUrl}/health/live`,{headers:baseHeaders})
  if(!check(live,{'staging API liveness succeeds':(response)=>response.status===200}))throw new Error('Staging API liveness check failed.')
  const ready=http.get(`${apiUrl}/health`,{headers:baseHeaders})
  const readyOk=check(ready,{
    'staging database readiness succeeds':(response)=>response.status===200&&response.json('data.database')==='connected'&&response.json('data.databaseName')==='kalike',
  })
  if(!readyOk)throw new Error('Staging API is not connected to the expected kalike database; load test stopped.')
  return {users,password:__ENV.K6_USER_PASSWORD,roadmap:__ENV.K6_ROADMAP_SLUG,topicId:__ENV.K6_TOPIC_ID}
}

export default function(data){
  const email=data.users[__VU-1]
  if(__ITER===0){
    const login=http.post(`${apiUrl}/auth/login`,JSON.stringify({email,password:data.password}),jsonParams)
    if(!check(login,{'login succeeds':(response)=>response.status===200}))return
  }else if(__ITER%30===0){
    const refresh=http.post(`${apiUrl}/auth/refresh`,null,{headers:baseHeaders})
    if(!check(refresh,{'session refresh succeeds':(response)=>response.status===200}))return
  }

  const dashboard=http.get(`${apiUrl}/progress/overview`,{headers:baseHeaders})
  check(dashboard,{'student dashboard responds':(response)=>response.status===200})

  if(__ITER%3===0){
    const roadmap=http.get(`${apiUrl}/roadmaps/${encodeURIComponent(data.roadmap)}`,{headers:baseHeaders})
    check(roadmap,{'roadmap responds':(response)=>response.status===200})
  }else if(__ITER%3===1){
    const progress=http.put(`${apiUrl}/progress/topics/${encodeURIComponent(data.topicId)}?roadmap=${encodeURIComponent(data.roadmap)}`,JSON.stringify({status:'in-progress'}),jsonParams)
    check(progress,{'progress update responds':(response)=>response.status===200})
  }else{
    const key=`k6-${__VU}-${__ITER}`
    const body=JSON.stringify({durationSeconds:60})
    const params={headers:{...baseHeaders,'Content-Type':'application/json','Idempotency-Key':key}}
    const first=http.post(`${apiUrl}/study/sessions`,body,params)
    const retry=http.post(`${apiUrl}/study/sessions`,body,params)
    const firstTime=first.json('data.completedAt')
    check(first,{'first study session write responds':(response)=>response.status===201||response.status===200})
    check(retry,{'study-session retry is idempotent':(response)=>response.status===200&&response.json('data.completedAt')===firstTime})
  }
  // One two-request journey about every 20 seconds at steady state:
  // 1,000 active students therefore generate roughly 100 HTTP requests/second.
  sleep(20)
}

export function handleSummary(data){
  const metrics=data.metrics
  const failed=metrics.http_req_failed?.values.rate??0
  const p95=metrics.http_req_duration?.values['p(95)']??null
  const p99=metrics.http_req_duration?.values['p(99)']??null
  const checks=metrics.checks?.values.rate??0
  const summary=[
    'KALIKE staging capacity test summary',
    `HTTP requests: ${metrics.http_reqs?.values.count??0}`,
    `Failure rate: ${(failed*100).toFixed(2)}%`,
    `HTTP p95: ${p95===null?'n/a':p95.toFixed(1)+' ms'}`,
    `HTTP p99: ${p99===null?'n/a':p99.toFixed(1)+' ms'}`,
    `Check pass rate: ${(checks*100).toFixed(2)}%`,
  ].join('\n')
  return {'k6-summary.json':JSON.stringify(data,null,2),stdout:summary+'\n'}
}
