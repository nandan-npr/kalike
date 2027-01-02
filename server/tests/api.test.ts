import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import { env } from '../src/config/env.js'
import app from '../src/app.js'
import { ACCESS_COOKIE, hashSecret } from '../src/http/auth.js'
import { resetLoginRateLimitsForTests } from '../src/http/loginRateLimits.js'
import { AuthSession } from '../src/models/AuthSession.js'
import { AuditLog } from '../src/models/AuditLog.js'
import { CareerRoadmap, SkillRoadmap } from '../src/models/Roadmap.js'
import { RoadmapConnection } from '../src/models/RoadmapConnection.js'
import { RoadmapTopic } from '../src/models/RoadmapTopic.js'
import { LearningResource } from '../src/models/LearningResource.js'
import { PasswordResetToken } from '../src/models/PasswordResetToken.js'
import { StudentProfile } from '../src/models/StudentProfile.js'
import { StudentLearningActivity } from '../src/models/StudentLearningActivity.js'
import { StudentRoadmap } from '../src/models/StudentRoadmap.js'
import { StudentTopicProgress } from '../src/models/StudentTopicProgress.js'
import { StudentStudySession } from '../src/models/StudentStudySession.js'
import { User } from '../src/models/User.js'
import { hashPassword } from '../src/services/passwords.js'

const resetCapture=vi.hoisted(()=>({token:'',contactMessage:null as null|{name:string;email:string;subject:string;message:string},contactConfigured:true,contactFailure:false}))
vi.mock('../src/services/mailer.js',()=>({
    getSmtpFailureMetadata:()=>({}),
  isMailerConfigured:()=>true,
  sendPasswordResetEmail:async(_email:string,token:string)=>{resetCapture.token=token},
  isContactMailerConfigured:()=>resetCapture.contactConfigured,
  sendContactEmail:async(message:{name:string;email:string;subject:string;message:string})=>{resetCapture.contactMessage=message;if(resetCapture.contactFailure)throw new Error('test SMTP failure')},
}))

type StudentInput={fullName?:string;email?:string;mobile?:string;collegeName?:string;password?:string;role?:string}
const studentDefaults={fullName:'Rohith Student',email:'student@example.test',mobile:'+91 98765 43210',collegeName:'Karnataka Institute',password:'student-pass-2026'}
async function makeStudent(input:StudentInput={}){
  const agent=request.agent(app)
  const response=await agent.post('/api/v1/auth/register').send({...studentDefaults,...input})
  return {agent,response}
}
async function makeAdmin(email='admin@example.test'){
  const password='admin-pass-2026'
  await User.create({fullName:'KALIKE Admin',email,mobile:'',passwordHash:await hashPassword(password),role:'admin'})
  const agent=request.agent(app)
  const response=await agent.post('/api/v1/auth/admin/login').send({email,password})
  return {agent,response}
}
app.set('trust proxy',1)
const fromIp=(ip:string)=>({post:(path:string)=>request(app).post(path).set('X-Forwarded-For',ip)})
const jobPayload={company:'Example Systems',title:'Graduate Software Engineer',description:'Build and maintain internal web services.',eligibility:'Bachelor degree or final-year student.',requiredSkills:['TypeScript','SQL'],district:'Bengaluru Urban',city:'Bengaluru',industry:'Technology',experience:'Fresher',employmentType:'Full-time',salary:'',deadline:null,applicationUrl:'https://example.test/careers/graduate-engineer',source:'https://example.test/careers/graduate-engineer',verified:false,verificationDate:null,status:'active',published:false}

describe('KALIKE API',()=>{
  beforeEach(async()=>{resetCapture.token='';resetCapture.contactMessage=null;resetCapture.contactConfigured=true;resetCapture.contactFailure=false;await resetLoginRateLimitsForTests()})

  it('keeps student and admin failed-login counters independent',async()=>{
    const student={...studentDefaults,email:'independent-student@example.test'}
    await makeStudent(student)
    const adminEmail='independent-admin@example.test'
    const adminPassword='admin-pass-2026'
    await User.create({fullName:'KALIKE Admin',email:adminEmail,mobile:'',passwordHash:await hashPassword(adminPassword),role:'admin'})

    const studentIp='203.0.113.41'
    await fromIp(studentIp).post('/api/v1/auth/login').send({email:student.email,password:'incorrect-password'}).expect(401)
    await fromIp(studentIp).post('/api/v1/auth/login').send({email:student.email,password:'incorrect-password'}).expect(401)
    const studentLimited=await fromIp(studentIp).post('/api/v1/auth/login').send({email:student.email,password:'incorrect-password'}).expect(429)
    expect(studentLimited.headers['retry-after']).toBeDefined()
    expect(studentLimited.body.error.retryAfterSeconds).toBeGreaterThan(0)
    await fromIp(studentIp).post('/api/v1/auth/admin/login').send({email:adminEmail,password:adminPassword}).expect(200)

    const adminIp='203.0.113.42'
    await fromIp(adminIp).post('/api/v1/auth/admin/login').send({email:adminEmail,password:'incorrect-password'}).expect(401)
    await fromIp(adminIp).post('/api/v1/auth/admin/login').send({email:adminEmail,password:'incorrect-password'}).expect(401)
    await fromIp(adminIp).post('/api/v1/auth/admin/login').send({email:adminEmail,password:'incorrect-password'}).expect(429)
    await fromIp(adminIp).post('/api/v1/auth/login').send({email:student.email,password:student.password}).expect(429)
    const secondStudent={...studentDefaults,email:'independent-second-student@example.test'}
    await makeStudent(secondStudent)
    await fromIp(adminIp).post('/api/v1/auth/login').send({email:secondStudent.email,password:secondStudent.password}).expect(200)
  })

  it('clears a login failure allowance after successful authentication',async()=>{
    const student={...studentDefaults,email:'reset-limit-student@example.test'}
    await makeStudent(student)
    const ip='203.0.113.43'
    await fromIp(ip).post('/api/v1/auth/login').send({email:student.email,password:'incorrect-password'}).expect(401)
    await fromIp(ip).post('/api/v1/auth/login').send({email:student.email,password:student.password}).expect(200)
    await fromIp(ip).post('/api/v1/auth/login').send({email:student.email,password:'incorrect-password'}).expect(401)
    await fromIp(ip).post('/api/v1/auth/login').send({email:student.email,password:'incorrect-password'}).expect(401)
    await fromIp(ip).post('/api/v1/auth/login').send({email:student.email,password:'incorrect-password'}).expect(429)
  })

  it('keeps registration and password reset throttles separate from login failures',async()=>{
    const student={...studentDefaults,email:'rate-independent-student@example.test'}
    await makeStudent(student)
    const ip='203.0.113.46'
    for(let attempt=0;attempt<3;attempt+=1){
      const response=await fromIp(ip).post('/api/v1/auth/login').send({email:student.email,password:'incorrect-password'})
      expect(response.status).toBe(attempt<2?401:429)
    }
    await fromIp(ip).post('/api/v1/auth/forgot-password').send({email:student.email}).expect(202)
    await fromIp(ip).post('/api/v1/auth/register').send({...studentDefaults,email:'rate-independent-new@example.test'}).expect(201)
  })

  it('expires login failure limits at the end of the cooldown window',async()=>{
    const ip='203.0.113.44'
    const payload={email:'missing@example.test',password:'incorrect-password'}
    await fromIp(ip).post('/api/v1/auth/login').send(payload).expect(401)
    await fromIp(ip).post('/api/v1/auth/login').send(payload).expect(401)
    await fromIp(ip).post('/api/v1/auth/login').send(payload).expect(429)
    await new Promise((resolve)=>setTimeout(resolve,15_100))
    await fromIp(ip).post('/api/v1/auth/login').send(payload).expect(401)
  })

  it('allows same-origin writes on the current Vercel host but rejects a foreign browser origin',async()=>{
    const sameOrigin=await request(app)
      .post('/api/v1/auth/register')
      .set('Host','kalike-rouge.vercel.app')
      .set('X-Forwarded-Proto','https')
      .set('Origin','https://kalike-rouge.vercel.app')
      .send({...studentDefaults,email:'same-origin-vercel@example.test'})
      .expect(201)
    expect(sameOrigin.body.data.user.email).toBe('same-origin-vercel@example.test')

    const crossOrigin=await request(app)
      .post('/api/v1/auth/register')
      .set('Host','kalike-rouge.vercel.app')
      .set('X-Forwarded-Proto','https')
      .set('Origin','https://untrusted.example')
      .send({...studentDefaults,email:'cross-origin-vercel@example.test'})
      .expect(403)
    expect(crossOrigin.body.error.code).toBe('ORIGIN_NOT_ALLOWED')
  })

  it('registers students only, rejects duplicate email, restores sessions and invalidates logout tokens',async()=>{
    const {agent,response}=await makeStudent({role:'admin'})
    expect(response.status).toBe(201)
    expect(response.body.data.user.role).toBe('student')
    expect(response.body.data.user.passwordHash).toBeUndefined()
    const cookies=response.headers['set-cookie'] as string[]
    const oldAccess=cookies.find((cookie)=>cookie.startsWith(`${ACCESS_COOKIE}=`))!.split(';')[0]!
    expect(cookies.find((cookie)=>cookie.startsWith(`${ACCESS_COOKIE}=`))).toContain('HttpOnly')
    await request(app).post('/api/v1/auth/register').send(studentDefaults).expect(409)
    await request(app).post('/api/v1/auth/login').send({email:studentDefaults.email,password:'incorrect-password'}).expect(401)
    const me=await agent.get('/api/v1/auth/me').expect(200)
    expect(me.body.data.user.email).toBe(studentDefaults.email)
    expect(me.body.data.profile.education[0].school).toBe(studentDefaults.collegeName)
    await agent.post('/api/v1/auth/logout').expect(200)
    await agent.get('/api/v1/auth/me').expect(401)
    await request(app).get('/api/v1/auth/me').set('Cookie',oldAccess).expect(401)
    await request(app).post('/api/v1/auth/refresh').expect(401)
    expect(await AuthSession.countDocuments()).toBe(0)
  })

  it('recovers an expired access token through a valid refresh session',async()=>{
    const {response}=await makeStudent({email:'expired-access@example.test'})
    const cookies=response.headers['set-cookie'] as string[]
    const refreshCookie=cookies.find((cookie)=>cookie.startsWith('kalike_refresh='))!.split(';')[0]!
    const refreshToken=decodeURIComponent(refreshCookie.slice('kalike_refresh='.length))
    const sessionId=refreshToken.split('.',2)[0]!
    const expiredAccess=jwt.sign({sub:response.body.data.user.id,sid:sessionId},env.JWT_ACCESS_SECRET,{expiresIn:-1,issuer:'kalike-api',audience:'kalike-app'})
    await request(app).get('/api/v1/auth/me').set('Cookie',`kalike_access=${expiredAccess}`).expect(401)
    const refreshed=await request(app).post('/api/v1/auth/refresh').set('Cookie',refreshCookie).expect(200)
    expect(refreshed.body.data.refreshed).toBe(true)
    const rotatedCookies=refreshed.headers['set-cookie'] as string[]
    const newAccess=rotatedCookies.find((cookie)=>cookie.startsWith('kalike_access='))!.split(';')[0]!
    const me=await request(app).get('/api/v1/auth/me').set('Cookie',newAccess).expect(200)
    expect(me.body.data.user.email).toBe('expired-access@example.test')
  })

  it('rejects an expired refresh session and clears authentication cookies',async()=>{
    const {response}=await makeStudent({email:'expired-refresh@example.test'})
    const cookies=response.headers['set-cookie'] as string[]
    const refreshCookie=cookies.find((cookie)=>cookie.startsWith('kalike_refresh='))!.split(';')[0]!
    const refreshToken=decodeURIComponent(refreshCookie.slice('kalike_refresh='.length))
    const sessionId=refreshToken.split('.',2)[0]!
    await AuthSession.updateOne({_id:sessionId},{$set:{expiresAt:new Date(Date.now()-60_000)}})
    const rejected=await request(app).post('/api/v1/auth/refresh').set('Cookie',refreshCookie).expect(401)
    expect(rejected.body.error.code).toBe('SESSION_EXPIRED')
    const cleared=rejected.headers['set-cookie'] as string[]
    expect(cleared.some((cookie)=>cookie.startsWith('kalike_access=;'))).toBe(true)
    expect(cleared.some((cookie)=>cookie.startsWith('kalike_refresh=;'))).toBe(true)
  })

  it('manages active sessions and signs out on all devices',async()=>{
    const student=await makeStudent({email:'session-manager@example.test'})
    const secondLogin=await request(app).post('/api/v1/auth/login').send({email:'session-manager@example.test',password:studentDefaults.password}).expect(200)
    const secondCookies=secondLogin.headers['set-cookie'] as string[]
    const secondAccess=secondCookies.find((cookie)=>cookie.startsWith(`${ACCESS_COOKIE}=`))!.split(';')[0]!

    const list=await student.agent.get('/api/v1/auth/sessions').expect(200)
    expect(list.body.data.sessions).toHaveLength(2)
    const current=list.body.data.sessions.find((session:{isCurrent:boolean})=>session.isCurrent)
    const other=list.body.data.sessions.find((session:{isCurrent:boolean})=>!session.isCurrent)
    expect(current).toBeDefined()
    expect(other).toBeDefined()
    expect(list.body.data.sessions.every((session:{createdAt:string;lastUsedAt:string;expiresAt:string})=>session.createdAt&&session.lastUsedAt&&session.expiresAt)).toBe(true)

    await student.agent.delete(`/api/v1/auth/sessions/${other.id}`).expect(200)
    await request(app).get('/api/v1/auth/me').set('Cookie',secondAccess).expect(401)
    await student.agent.delete(`/api/v1/auth/sessions/${current.id}`).expect(400)
    await student.agent.delete('/api/v1/auth/sessions/not-an-id').expect(400)

    const ended=await student.agent.post('/api/v1/auth/logout-all').expect(200)
    expect(ended.body.data.allSessionsEnded).toBe(true)
    await student.agent.get('/api/v1/auth/me').expect(401)
    expect(await AuthSession.countDocuments({userId:student.response.body.data.user.id})).toBe(0)
  })

  it('sends generic reset responses and consumes reset tokens once while ending prior sessions',async()=>{
    const {agent,response}=await makeStudent()
    const cookies=response.headers['set-cookie'] as string[]
    const accessCookie=cookies.find((cookie)=>cookie.startsWith(`${ACCESS_COOKIE}=`))?.split(';')[0]
    const known=await agent.post('/api/v1/auth/forgot-password').send({email:studentDefaults.email}).expect(202)
    const unknown=await request(app).post('/api/v1/auth/forgot-password').send({email:'nobody@example.test'}).expect(202)
    expect(known.body.data).toEqual(unknown.body.data)
    expect(resetCapture.token).toHaveLength(43)
    expect(await PasswordResetToken.exists({tokenHash:hashSecret(resetCapture.token)})).not.toBeNull()
    expect(JSON.stringify(known.body)).not.toContain(resetCapture.token)
    await agent.post('/api/v1/auth/reset-password').send({token:resetCapture.token,password:'new-student-pass-2026'}).expect(200)
    const usedReset=await PasswordResetToken.findOne({tokenHash:hashSecret(resetCapture.token)}).lean()
    expect(usedReset).not.toBeNull()
    expect(usedReset?.usedAt).not.toBeNull()
    await request(app).post('/api/v1/auth/reset-password').send({token:resetCapture.token,password:'another-student-pass-2026'}).expect(400)
    const resetLoginIp='203.0.113.45'
    await fromIp(resetLoginIp).post('/api/v1/auth/login').send({email:studentDefaults.email,password:studentDefaults.password}).expect(401)
    if(accessCookie)await request(app).get('/api/v1/auth/me').set('Cookie',accessCookie).expect(401)
    await fromIp(resetLoginIp).post('/api/v1/auth/login').send({email:studentDefaults.email,password:'new-student-pass-2026'}).expect(200)
    expect(await AuthSession.countDocuments()).toBe(1)
  })

  it('rejects expired password reset tokens',async()=>{
    await makeStudent()
    await request(app).post('/api/v1/auth/forgot-password').send({email:studentDefaults.email}).expect(202)
    await PasswordResetToken.updateOne({tokenHash:hashSecret(resetCapture.token)},{$set:{expiresAt:new Date(Date.now()-60_000)}})
    await request(app).post('/api/v1/auth/reset-password').send({token:resetCapture.token,password:'replacement-pass-2026'}).expect(400)
  })

  it('reads and updates profile data with student-level isolation',async()=>{
    const first=await makeStudent({email:'first@example.test'})
    const second=await makeStudent({email:'second@example.test',fullName:'Second Student'})
    await first.agent.patch('/api/v1/profiles/me').send({fullName:'Updated Student',headline:'Aspiring engineer',city:'Mysuru',skills:['JavaScript','SQL','Node.js'],education:[{school:'Mysuru College',degree:'BSc',branch:'Computer Science',graduationYear:2027,district:'Mysuru'}],careerPreferences:{role:'Frontend Developer',location:'Mysuru',type:'Internship'}}).expect(200)
    const mine=await first.agent.get('/api/v1/profiles/me').expect(200)
    const theirs=await second.agent.get('/api/v1/profiles/me').expect(200)
    expect(mine.body.data.headline).toBe('Aspiring engineer')
    expect(mine.body.data.skills).toEqual(['JavaScript','SQL','Node.js'])
    expect(mine.body.data.education[0].graduationYear).toBe(2027)
    expect(theirs.body.data.headline).toBe('')
    expect(theirs.body.data.skills).toEqual([])
    await first.agent.patch('/api/v1/profiles/me').send({skills:['React']}).expect(422)
    await first.agent.patch('/api/v1/profiles/me').send({careerPreferences:{role:'',location:'Mysuru',type:'Internship'}}).expect(422)
    await first.agent.patch('/api/v1/profiles/me').send({education:[{school:'Mysuru College'}]}).expect(422)
    await first.agent.patch('/api/v1/profiles/me').send({mobile:'invalid'}).expect(422)
    expect(await StudentProfile.countDocuments()).toBe(2)
  })

  it('validates private resume uploads and allows only the owner to download or delete',async()=>{
    const owner=await makeStudent({email:'resume-owner@example.test'})
    const other=await makeStudent({email:'resume-other@example.test'})
    const invalid=await owner.agent.post('/api/v1/resumes').attach('resume',Buffer.from('not a pdf'),'fake.pdf').expect(415)
    expect(invalid.body.error.code).toBe('RESUME_SIGNATURE_INVALID')
    const pdf=Buffer.from('%PDF-1.7\nKALIKE private resume bytes\n')
    const uploaded=await owner.agent.post('/api/v1/resumes').attach('resume',pdf,{filename:'my-resume.pdf',contentType:'application/pdf'}).expect(201)
    expect(uploaded.body.data.fileName).toBe('my-resume.pdf')
    expect(JSON.stringify(uploaded.body)).not.toContain('storageKey')
    const origin=env.FRONTEND_ORIGIN.split(',')[0]!.trim()
    const downloaded=await owner.agent.get('/api/v1/resumes/me/download').set('Origin',origin).expect(200).expect('content-type','application/pdf')
    expect(downloaded.headers['content-disposition']).toBe('attachment; filename="my-resume.pdf"')
    expect(downloaded.headers['access-control-expose-headers']).toContain('Content-Disposition')
    await other.agent.get('/api/v1/resumes/me/download').expect(404)
    await other.agent.delete('/api/v1/resumes/me').expect(200)
    expect(await User.countDocuments()).toBe(2)
    await owner.agent.delete('/api/v1/resumes/me').expect(200)
    await owner.agent.get('/api/v1/resumes/me').expect(404)
  })

  it('returns shared canonical topics and the same manually selected progress across skill and career roadmaps',async()=>{
    const {agent}=await makeStudent({email:'roadmap-student@example.test'})
    const javascript=await RoadmapTopic.create({canonicalId:'javascript',title:'JavaScript',description:'Program web logic.',learningObjectives:'Functions and async code.',whyItMatters:'It powers web application behavior.',prerequisiteIds:[],exercise:'Filter a list.',project:'Build a task tracker.'})
    const integration=await RoadmapTopic.create({canonicalId:'fullstack-integration',title:'Full Stack Integration',description:'Connect client and service.',learningObjectives:'API integration and error handling.',whyItMatters:'Applications have multiple layers.',prerequisiteIds:['javascript'],exercise:'Handle an API error.',project:'Connect an app to an API.'})
    const documentation=await LearningResource.create({canonicalTopicId:'javascript',kind:'documentation',label:'MDN JavaScript',url:'https://developer.mozilla.org/en-US/docs/Web/JavaScript'})
    javascript.resourceIds.push(documentation._id);await javascript.save()
    const front=await CareerRoadmap.create({slug:'frontend-developer',title:'Frontend Developer',description:'Build web interfaces.',category:'Engineering',topicCount:1,topicRefs:[{kind:'topic',refId:javascript._id,canonicalId:'javascript',order:0}]})
    const back=await CareerRoadmap.create({slug:'backend-developer',title:'Backend Developer',description:'Build services.',category:'Engineering',topicCount:1,topicRefs:[{kind:'topic',refId:javascript._id,canonicalId:'javascript',order:0}]})
    await SkillRoadmap.create({slug:'javascript',title:'JavaScript',description:'Learn JavaScript.',category:'Programming',topicCount:1,topicRefs:[{kind:'topic',refId:javascript._id,canonicalId:'javascript',order:0}]})
    const fullstack=await CareerRoadmap.create({slug:'full-stack-developer',title:'Full Stack Developer',description:'Connect frontend and backend.',category:'Engineering',topicCount:1,topicRefs:[{kind:'roadmap',refId:front._id,canonicalId:'frontend-developer',order:0},{kind:'roadmap',refId:back._id,canonicalId:'backend-developer',order:1},{kind:'topic',refId:integration._id,canonicalId:'fullstack-integration',order:2}]})
    await RoadmapConnection.create([{roadmapSlug:'full-stack-developer',sourceRef:'root',targetRef:'path:frontend-developer',relation:'branch',order:0},{roadmapSlug:'full-stack-developer',sourceRef:'root',targetRef:'path:backend-developer',relation:'branch',order:1}])
    expect(fullstack.topicRefs.filter((entry)=>entry.kind==='topic').map((entry)=>entry.canonicalId)).toEqual(['fullstack-integration'])
    const fullstackResponse=await agent.get('/api/v1/roadmaps/full-stack-developer').expect(200)
    expect(fullstackResponse.body.data.entries.slice(0,2).map((entry:{title:string})=>entry.title)).toEqual(['Frontend Developer','Backend Developer'])
    const careerResponse=await agent.get('/api/v1/roadmaps/frontend-developer').expect(200)
    const skillResponse=await agent.get('/api/v1/roadmaps/javascript').expect(200)
    expect(careerResponse.body.data.entries[0].topic.canonicalId).toBe('javascript')
    expect(skillResponse.body.data.entries[0].topic.canonicalId).toBe('javascript')
    expect(skillResponse.body.data.entries[0].topic.resources[0].url).toBe(documentation.url)
    const learningResources=skillResponse.body.data.entries[0].topic.resources as Array<{kind:string;url:string;label:string}>
    expect(learningResources.filter((resource)=>resource.kind==='youtube')).toHaveLength(1)
    expect(learningResources.find((resource)=>resource.kind==='youtube')?.url).toContain('youtube.com/watch?v=')
    expect(learningResources.some((resource)=>resource.url.includes('youtube.com/results')||resource.url.includes('google.com/search'))).toBe(false)
    await agent.put('/api/v1/progress/topics/javascript').send({status:'completed'}).expect(200)
    const careerProgress=await agent.get('/api/v1/progress/roadmaps/frontend-developer').expect(200)
    const skillProgress=await agent.get('/api/v1/progress/roadmaps/javascript').expect(200)
    expect(careerProgress.body.data.entries[0].status).toBe('completed')
    expect(skillProgress.body.data.entries[0].status).toBe('completed')
    expect(careerProgress.body.data.percentage).toBe(100)
    const isolated=await makeStudent({email:'isolated-progress@example.test'})
    const isolatedProgress=await isolated.agent.get('/api/v1/progress/roadmaps/javascript').expect(200)
    expect(isolatedProgress.body.data.entries[0].status).toBe('locked')
    expect(await StudentTopicProgress.countDocuments()).toBe(1)
  })

  it('builds a private learning overview from saved roadmaps and actual progress activity',async()=>{
    const student=await makeStudent({email:'learning-dashboard@example.test'})
    const isolated=await makeStudent({email:'learning-dashboard-isolated@example.test'})
    const javascript=await RoadmapTopic.create({canonicalId:'dashboard-javascript',title:'JavaScript Foundations',description:'Learn JavaScript fundamentals.',learningObjectives:'Variables and functions.',whyItMatters:'It powers web apps.',prerequisiteIds:[],exercise:'Write a function.',project:'Build a small calculator.'})
    await CareerRoadmap.create({slug:'dashboard-frontend',title:'Frontend Developer',description:'Build user interfaces.',category:'Engineering',topicCount:1,topicRefs:[{kind:'topic',refId:javascript._id,canonicalId:javascript.canonicalId,order:0}]})

    const empty=await student.agent.get('/api/v1/progress/overview').expect(200)
    expect(empty.body.data.stats).toEqual({completedTopics:0,inProgressTopics:0,trackedTopics:0,savedRoadmaps:0})
    expect(empty.body.data.roadmaps).toEqual([])
    await student.agent.post('/api/v1/progress/roadmaps/dashboard-frontend').expect(201)
    await student.agent.put('/api/v1/progress/topics/dashboard-javascript?roadmap=dashboard-frontend').send({status:'in-progress'}).expect(200)
    await student.agent.put('/api/v1/progress/topics/dashboard-javascript?roadmap=dashboard-frontend').send({status:'completed'}).expect(200)

    const overview=await student.agent.get('/api/v1/progress/overview').expect(200)
    expect(overview.body.data.stats).toEqual({completedTopics:1,inProgressTopics:0,trackedTopics:1,savedRoadmaps:1})
    expect(overview.body.data.roadmaps[0]).toMatchObject({slug:'dashboard-frontend',title:'Frontend Developer',total:1,completed:1,percentage:100})
    expect(overview.body.data.activityDays).toHaveLength(1)
    expect(overview.body.data.activityDays[0].count).toBe(2)
    expect(overview.body.data.recentActivity[0]).toMatchObject({topicId:'dashboard-javascript',title:'JavaScript Foundations',kind:'topic-completed'})
    expect(overview.body.data.continueLearning).toBeNull()
    expect(await StudentLearningActivity.countDocuments()).toBe(2)
    expect(await StudentRoadmap.countDocuments()).toBe(1)

    const privateOverview=await isolated.agent.get('/api/v1/progress/overview').expect(200)
    expect(privateOverview.body.data.stats.savedRoadmaps).toBe(0)
    expect(privateOverview.body.data.stats.completedTopics).toBe(0)
    await student.agent.delete('/api/v1/progress/roadmaps/dashboard-frontend').expect(200)
    const afterRemove=await student.agent.get('/api/v1/progress/overview').expect(200)
    expect(afterRemove.body.data.roadmaps).toEqual([])
  })

  it('enforces admin roles and supports verified job CRUD with audit records',async()=>{
    const student=await makeStudent({email:'jobs-student@example.test'})
    const admin=await makeAdmin()
    await student.agent.get('/api/v1/jobs/admin').expect(403)
    await student.agent.get('/api/v1/admin/dashboard').expect(403)
    const created=await admin.agent.post('/api/v1/jobs/admin').send(jobPayload).expect(201)
    const id=created.body.data.id as string
    expect(created.body.data.source).toBe(jobPayload.source)
    expect(created.body.data.published).toBe(false)
    await request(app).get('/api/v1/jobs').expect(200).expect((response)=>expect(response.body.data).toHaveLength(0))
    await admin.agent.patch(`/api/v1/jobs/admin/${id}/verification`).send({verified:true,verificationDate:new Date().toISOString()}).expect(200)
    await admin.agent.patch(`/api/v1/jobs/admin/${id}/publish`).send({published:true}).expect(200)
    const publicJobs=await request(app).get('/api/v1/jobs?q=Graduate').expect(200)
    expect(publicJobs.body.data).toHaveLength(1)
    expect(publicJobs.body.data[0].url).toBe(jobPayload.applicationUrl)
    await admin.agent.patch(`/api/v1/jobs/admin/${id}/status`).send({status:'closed'}).expect(200)
    await request(app).get('/api/v1/jobs').expect(200).expect((response)=>expect(response.body.data).toHaveLength(0))
    await admin.agent.delete(`/api/v1/jobs/admin/${id}`).expect(200)
    expect(await JobListingCount()).toBe(0)
    expect(await AuditLog.countDocuments()).toBeGreaterThanOrEqual(4)
    const dashboard=await admin.agent.get('/api/v1/admin/dashboard').expect(200)
    expect(dashboard.body.data.counts.jobs).toBe(0)
  })

  it('keeps unverified HR contacts private and supports search, filtering, edits and deletion',async()=>{
    const student=await makeStudent({email:'hr-student@example.test'})
    const admin=await makeAdmin('hr-admin@example.test')
    await student.agent.post('/api/v1/hr/admin').send({}).expect(403)
    const payload={name:'Asha Rao',company:'Example Systems',phone:'',email:'asha@example.test',district:'Mysuru',verificationSource:'https://example.test/company/team',verified:false}
    const created=await admin.agent.post('/api/v1/hr/admin').send(payload).expect(201)
    const id=created.body.data.id as string
    await request(app).get('/api/v1/hr').expect(200).expect((response)=>expect(response.body.data).toHaveLength(0))
    await admin.agent.put(`/api/v1/hr/admin/${id}`).send({...payload,phone:'+91 90000 12345',verified:true}).expect(200)
    const publicList=await request(app).get('/api/v1/hr?q=Asha&district=Mysuru').expect(200)
    expect(publicList.body.data).toHaveLength(1)
    expect(publicList.body.data[0].phone).toBe('+91 90000 12345')
    expect(publicList.body.data[0].email).toBe('asha@example.test')
    await admin.agent.delete(`/api/v1/hr/admin/${id}`).expect(200)
    await request(app).get('/api/v1/hr').expect(200).expect((response)=>expect(response.body.data).toHaveLength(0))
    expect(await AuditLog.countDocuments()).toBeGreaterThanOrEqual(3)
  })

  it('tracks private focus sessions and daily study targets',async()=>{
    const student=await makeStudent({email:'study-planner@example.test'})
    const isolated=await makeStudent({email:'study-planner-isolated@example.test'})
    const empty=await student.agent.get('/api/v1/study/overview').expect(200)
    expect(empty.body.data).toMatchObject({dailyTargetMinutes:60,todaySeconds:0,todayMinutes:0,todaySessions:[]})

    await student.agent.put('/api/v1/study/target').send({dailyTargetMinutes:45}).expect(200)
    await student.agent.post('/api/v1/study/sessions').send({durationSeconds:1200}).expect(201)
    const overview=await student.agent.get('/api/v1/study/overview').expect(200)
    expect(overview.body.data.dailyTargetMinutes).toBe(45)
    expect(overview.body.data.todaySeconds).toBe(1200)
    expect(overview.body.data.todayMinutes).toBe(20)
    expect(overview.body.data.todaySessions).toHaveLength(1)
    expect(overview.body.data.todaySessions[0].durationSeconds).toBe(1200)

    const privateOverview=await isolated.agent.get('/api/v1/study/overview').expect(200)
    expect(privateOverview.body.data).toMatchObject({dailyTargetMinutes:60,todaySeconds:0,todaySessions:[]})
    await student.agent.put('/api/v1/study/target').send({dailyTargetMinutes:17}).expect(422)
    await student.agent.post('/api/v1/study/sessions').send({durationSeconds:59}).expect(422)
    const admin=await makeAdmin('study-planner-admin@example.test')
    await admin.agent.get('/api/v1/study/overview').expect(403)
    await request(app).get('/api/v1/study/overview').expect(401)
  })

  it('makes study-session writes idempotent for retries and rejects key reuse with a different duration',async()=>{
    const student=await makeStudent({email:'study-idempotency@example.test'})
    const key='study-session-unique-2026-01'
    await student.agent.post('/api/v1/study/sessions').set('Idempotency-Key',key).send({durationSeconds:900}).expect(201)
    await student.agent.post('/api/v1/study/sessions').set('Idempotency-Key',key).send({durationSeconds:900}).expect(200)
    await student.agent.post('/api/v1/study/sessions').set('Idempotency-Key',key).send({durationSeconds:1200}).expect(409)
    expect(await StudentStudySession.countDocuments({studentId:student.response.body.data.user.id})).toBe(1)
  })

  it('records one progress transition for concurrent duplicate topic updates',async()=>{
    const student=await makeStudent({email:'concurrent-progress@example.test'})
    const topic=await RoadmapTopic.create({canonicalId:'concurrent-topic',title:'Concurrency Basics',description:'Test concurrent progress writes.',learningObjectives:'Atomic updates.',whyItMatters:'Avoid duplicate events.',prerequisiteIds:[],exercise:'Send concurrent requests.',project:'Keep progress consistent.'})
    const responses=await Promise.all(Array.from({length:8},()=>student.agent.put('/api/v1/progress/topics/concurrent-topic').send({status:'in-progress'})))
    expect(responses.every((response)=>response.status===200)).toBe(true)
    expect(await StudentTopicProgress.countDocuments({studentId:student.response.body.data.user.id,canonicalTopicId:topic.canonicalId})).toBe(1)
    expect(await StudentLearningActivity.countDocuments({studentId:student.response.body.data.user.id,canonicalTopicId:topic.canonicalId})).toBe(1)
    await student.agent.put('/api/v1/progress/topics/concurrent-topic').send({status:'in-progress'}).expect(200)
    expect(await StudentLearningActivity.countDocuments({studentId:student.response.body.data.user.id,canonicalTopicId:topic.canonicalId})).toBe(1)
  })

  it('exposes process liveness independently from database readiness',async()=>{
    const response=await request(app).get('/api/v1/health/live').expect(200)
    expect(response.body.data).toEqual({status:'ok'})
  })

  it('allows different students behind one shared public IP to sign in independently',async()=>{
    const first=await makeStudent({email:'campus-first@example.test'})
    const second=await makeStudent({email:'campus-second@example.test'})
    const sharedIp='203.0.113.80'
    await fromIp(sharedIp).post('/api/v1/auth/login').send({email:'campus-first@example.test',password:'wrong-password'}).expect(401)
    await fromIp(sharedIp).post('/api/v1/auth/login').send({email:'campus-second@example.test',password:'wrong-password'}).expect(401)
    await fromIp(sharedIp).post('/api/v1/auth/login').send({email:'campus-first@example.test',password:'student-pass-2026'}).expect(200)
    await fromIp(sharedIp).post('/api/v1/auth/login').send({email:'campus-second@example.test',password:'student-pass-2026'}).expect(200)
    expect(first.response.status).toBe(201)
    expect(second.response.status).toBe(201)
  })

  it('reports the isolated database name in health checks',async()=>{
    const health=await request(app).get('/api/v1/health').expect(200)
    expect(health.body.data).toEqual({status:'ok',database:'connected',databaseName:'kalike'})
  })

  it('validates contact messages and only returns success after the mailer accepts one',async()=>{
    await request(app).post('/api/v1/contact').send({name:'A',email:'invalid',subject:'Hi',message:'Too short'}).expect(422)
    await request(app).post('/api/v1/contact').send({name:'Asha Rao',email:'asha@example.test',subject:'Roadmap question',message:'I have a question about learning paths.'}).expect(202)
    expect(resetCapture.contactMessage).toEqual({name:'Asha Rao',email:'asha@example.test',subject:'Roadmap question',message:'I have a question about learning paths.'})
  })

  it('reports unavailable contact delivery and SMTP failures honestly',async()=>{
    resetCapture.contactConfigured=false
    await request(app).post('/api/v1/contact').send({name:'Asha Rao',email:'asha@example.test',subject:'Roadmap question',message:'I have a question about learning paths.'}).expect(503).expect((response)=>expect(response.body.error.code).toBe('CONTACT_EMAIL_UNAVAILABLE'))
    resetCapture.contactConfigured=true
    resetCapture.contactFailure=true
    await request(app).post('/api/v1/contact').send({name:'Asha Rao',email:'asha@example.test',subject:'Roadmap question',message:'I have a question about learning paths.'}).expect(503)
  })
})

async function JobListingCount(){return (await import('../src/models/JobListing.js')).JobListing.countDocuments()}
