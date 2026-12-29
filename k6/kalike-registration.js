import http from 'k6/http'
import { check, sleep } from 'k6'

const baseUrl=(__ENV.BASE_URL??'').replace(new RegExp('/$'),'')
const apiUrl=`${baseUrl}/api/v1`
const maxVus=Number(__ENV.K6_MAX_VUS??100)
const stageTargets=[10,25,50,100].filter((value)=>value<maxVus).concat([maxVus]).filter((value,index,array)=>array.indexOf(value)===index)
const stages=stageTargets.flatMap((target)=>[{duration:'30s',target},{duration:'45s',target}])
stages.push({duration:'30s',target:0})

export const options={
  stages,
  gracefulRampDown:'30s',
  thresholds:{http_req_failed:['rate<0.01'],http_req_duration:['p(95)<2000'],checks:['rate>0.99']},
}

export function setup(){
  if(!baseUrl)throw new Error('Set BASE_URL to the staging deployment origin.')
  if(!__ENV.K6_REGISTRATION_DOMAIN||!__ENV.K6_REGISTER_PASSWORD)throw new Error('Set K6_REGISTRATION_DOMAIN and K6_REGISTER_PASSWORD.')
  if(!Number.isInteger(maxVus)||maxVus<1||maxVus>500)throw new Error('K6_MAX_VUS must be between 1 and 500 for the registration burst.')
  return {domain:__ENV.K6_REGISTRATION_DOMAIN,password:__ENV.K6_REGISTER_PASSWORD,runId:__ENV.K6_RUN_ID??String(Date.now())}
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
