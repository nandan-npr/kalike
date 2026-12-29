import http from 'k6/http'
import { check, sleep } from 'k6'

const baseUrl=(__ENV.BASE_URL??'').replace(new RegExp('/$'),'')
const apiUrl=`${baseUrl}/api/v1`
const maxVus=Number(__ENV.K6_MAX_VUS??1000)
const stageTargets=[25,50,100,250,500,1000].filter((value)=>value<maxVus).concat([maxVus]).filter((value,index,array)=>array.indexOf(value)===index)
const stages=stageTargets.flatMap((target)=>[{duration:'45s',target},{duration:'90s',target}])
stages.push({duration:'60s',target:0})

function loadUsers(){
  if(__ENV.K6_USERS)return __ENV.K6_USERS.split(',')
  if(__ENV.K6_USERS_FILE)return open(__ENV.K6_USERS_FILE).split(/[\r\n,]+/)
  return []
}
const configuredUsers=loadUsers()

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
  if(!baseUrl)throw new Error('Set BASE_URL to the staging deployment origin.')
  if(!Number.isInteger(maxVus)||maxVus<1||maxVus>1000)throw new Error('K6_MAX_VUS must be between 1 and 1000.')
  const users=configuredUsers.map((value)=>value.trim()).filter(Boolean)
  if(users.length<maxVus)throw new Error(`Need at least ${maxVus} distinct K6 student emails; received ${users.length}.`)
  if(!__ENV.K6_USER_PASSWORD)throw new Error('Set K6_USER_PASSWORD for the provisioned student accounts.')
  if(!__ENV.K6_ROADMAP_SLUG||!__ENV.K6_TOPIC_ID)throw new Error('Set K6_ROADMAP_SLUG and K6_TOPIC_ID to seeded catalogue values.')
  return {users,password:__ENV.K6_USER_PASSWORD,roadmap:__ENV.K6_ROADMAP_SLUG,topicId:__ENV.K6_TOPIC_ID}
}

const jsonParams={headers:{'Content-Type':'application/json'}}

export default function(data){
  const email=data.users[__VU-1]
  if(__ITER===0){
    const login=http.post(`${apiUrl}/auth/login`,JSON.stringify({email,password:data.password}),jsonParams)
    if(!check(login,{'login succeeds':(response)=>response.status===200}))return
  }else if(__ITER%30===0){
    const refresh=http.post(`${apiUrl}/auth/refresh`)
    if(!check(refresh,{'session refresh succeeds':(response)=>response.status===200}))return
  }

  const dashboard=http.get(`${apiUrl}/progress/overview`)
  check(dashboard,{'student dashboard responds':(response)=>response.status===200})

  if(__ITER%3===0){
    const roadmap=http.get(`${apiUrl}/roadmaps/${encodeURIComponent(data.roadmap)}`)
    check(roadmap,{'roadmap responds':(response)=>response.status===200})
  }else if(__ITER%3===1){
    const progress=http.put(`${apiUrl}/progress/topics/${encodeURIComponent(data.topicId)}?roadmap=${encodeURIComponent(data.roadmap)}`,JSON.stringify({status:'in-progress'}),jsonParams)
    check(progress,{'progress update responds':(response)=>response.status===200})
  }else{
    const key=`k6-${__VU}-${__ITER}`
    const body=JSON.stringify({durationSeconds:60})
    const params={headers:{'Content-Type':'application/json','Idempotency-Key':key}}
    const first=http.post(`${apiUrl}/study/sessions`,body,params)
    const retry=http.post(`${apiUrl}/study/sessions`,body,params)
    const firstTime=first.json('data.completedAt')
    check(first,{'first study session write responds':(response)=>response.status===201||response.status===200})
    check(retry,{'study-session retry is idempotent':(response)=>response.status===200&&response.json('data.completedAt')===firstTime})
  }
  // One 2-request learning journey about every 20 seconds at steady state:
  // 1,000 active students therefore generate roughly 100 HTTP requests/second.
  sleep(20)
}
