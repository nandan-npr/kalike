import http from 'k6/http'
import { check, sleep } from 'k6'

const baseUrl=(__ENV.BASE_URL??'').replace(/\/$/,'')
const baseUrlObject=baseUrl?new URL(baseUrl):null
const apiUrl=`${baseUrl}/api/v1`
const maxVus=Number(__ENV.K6_MAX_VUS??100)
const productionHosts=new Set([
  'kalike-rouge.vercel.app',
  'kalike-nandan-s-projects4.vercel.app',
  'kalike-git-main-nandan-s-projects4.vercel.app',
])
const stageTargets=[10,25,50,100].filter((value)=>value<maxVus).concat([maxVus]).filter((value,index,array)=>array.indexOf(value)===index)
const stages=stageTargets.flatMap((target)=>[{duration:'30s',target},{duration:'45s',target}])
stages.push({duration:'30s',target:0})

export const options={
  stages,
  gracefulRampDown:'30s',
  thresholds:{http_req_failed:['rate<0.01'],http_req_duration:['p(95)<2000'],checks:['rate>0.99']},
}

export function setup(){
  if(!baseUrlObject)throw new Error('Set BASE_URL to the staging deployment origin.')
  if(baseUrlObject.protocol!=='https:'||baseUrlObject.pathname!=='/'||baseUrlObject.search||baseUrlObject.hash)throw new Error('BASE_URL must be an HTTPS origin without a path, query or fragment.')
  if(productionHosts.has(baseUrlObject.hostname.toLowerCase()))throw new Error('Refusing to run registration load against a known KALIKE production domain.')
  if(__ENV.K6_STAGING_CONFIRMATION!=='YES - STAGING ONLY')throw new Error('Explicit staging-only confirmation is required before generating registration load.')
  const domain=(__ENV.K6_REGISTRATION_DOMAIN??'').trim().toLowerCase()
  if(!domain.endsWith('.test')&&!domain.endsWith('.example'))throw new Error('Use a reserved .test or .example email domain for staging registrations.')
  if(!__ENV.K6_REGISTER_PASSWORD)throw new Error('Set K6_REGISTER_PASSWORD for staging registrations.')
  if(!Number.isInteger(maxVus)||maxVus<1||maxVus>500)throw new Error('K6_MAX_VUS must be between 1 and 500 for the registration burst.')
  const live=http.get(`${apiUrl}/health/live`)
  if(!check(live,{'staging API liveness succeeds':(response)=>response.status===200}))throw new Error('Staging API liveness check failed.')
  const ready=http.get(`${apiUrl}/health`)
  if(!check(ready,{'staging database readiness succeeds':(response)=>response.status===200&&response.json('data.database')==='connected'&&response.json('data.databaseName')==='kalike'}))throw new Error('Staging database readiness check failed.')
  const runId=__ENV.K6_RUN_ID??String(Date.now())
  if(!/^[a-z0-9-]+$/i.test(runId))throw new Error('K6_RUN_ID may contain only letters, numbers and hyphens.')
  return {domain,password:__ENV.K6_REGISTER_PASSWORD,runId}
}

export default function(data){
  if(__ITER>0){sleep(300);return}
  const suffix=`${data.runId}-${__VU}`
  const payload={
    fullName:`KALIKE Load Student ${suffix}`,
    email:`kalike-load-${suffix}@${data.domain}`,
    mobile:`+91 9${String((__VU*7919)%1000000000).padStart(9,'0')}`,
    collegeName:'KALIKE Staging Load Test',
    password:data.password,
  }
  const response=http.post(`${apiUrl}/auth/register`,JSON.stringify(payload),{headers:{'Content-Type':'application/json'}})
  check(response,{'student registration succeeds':(value)=>value.status===201})
  sleep(300)
}
