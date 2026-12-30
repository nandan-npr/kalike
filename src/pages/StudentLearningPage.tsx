import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Award, BookOpen, CalendarDays, CheckCircle2, Flame, GraduationCap, Layers3, Play, RefreshCw, Sparkles, Target, Trophy } from 'lucide-react'
import { BackendNotice, PageTitle, ProgressBadge } from '../components/Common'
import { apiRequest, ApiError } from '../lib/api'
import { getOfflineLearningOverview, saveOfflineLearningOverview } from '../lib/offline'
import { useApiQuery } from '../lib/useApiQuery'
import { useAuth } from '../lib/authContext'

type Overview={
  stats:{completedTopics:number;inProgressTopics:number;trackedTopics:number;savedRoadmaps:number}
  roadmaps:{slug:string;title:string;description:string;category:string;kind:'career'|'skill';total:number;completed:number;inProgress:number;available:number;tracked:number;percentage:number;updatedAt:string}[]
  activityDays:{date:string;count:number}[]
  recentActivity:{topicId:string;roadmapSlug:string|null;status:'locked'|'available'|'in-progress'|'completed';kind:string;createdAt:string;title:string}[]
  continueLearning:{topicId:string;title:string;roadmapSlug:string|null;status:'available'|'in-progress';updatedAt:string}|null
}

function getIndiaDateKey(date=new Date()){
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(date)
}
function shiftDateKey(key:string,days:number){
  const [year,month,day]=key.split('-').map(Number)
  return new Date(Date.UTC(year,month-1,day+days)).toISOString().slice(0,10)
}
function formatActivityDate(key:string){
  return new Date(key+'T12:00:00+05:30').toLocaleDateString('en-IN',{weekday:'short',timeZone:'Asia/Kolkata'})
}
function formatRelativeDate(value:string){
  const diff=Math.max(0,Date.now()-new Date(value).getTime())
  const minutes=Math.floor(diff/60000)
  if(minutes<1)return 'Just now'
  if(minutes<60)return minutes+' min ago'
  const hours=Math.floor(minutes/60)
  if(hours<24)return hours+' hr ago'
  return new Date(value).toLocaleDateString('en-IN',{day:'numeric',month:'short'})
}
function getStreak(activityDays:Overview['activityDays']){
  const active=new Set(activityDays.filter((day)=>day.count>0).map((day)=>day.date))
  const today=getIndiaDateKey()
  let cursor=active.has(today)?today:shiftDateKey(today,-1)
  if(!active.has(cursor))return 0
  let streak=0
  while(active.has(cursor)&&streak<365){streak+=1;cursor=shiftDateKey(cursor,-1)}
  return streak
}
function getWeeklyDays(activityDays:Overview['activityDays']){
  const counts=new Map(activityDays.map((day)=>[day.date,day.count]))
  const today=getIndiaDateKey()
  return Array.from({length:7},(_,index)=>{
    const date=shiftDateKey(today,index-6)
    return {date,label:formatActivityDate(date),count:counts.get(date)??0,isToday:date===today}
  })
}
function getAchievements(data:Overview,streak:number){
  const completed=data.stats.completedTopics
  const finished=data.roadmaps.some((roadmap)=>roadmap.total>0&&roadmap.percentage===100)
  return [
    {id:'first-topic',title:'First milestone',description:'Complete your first learning topic.',value:completed,goal:1,earned:completed>=1,icon:CheckCircle2},
    {id:'five-topics',title:'Skill builder',description:'Complete five learning topics.',value:completed,goal:5,earned:completed>=5,icon:BookOpen},
    {id:'ten-topics',title:'Committed learner',description:'Complete ten learning topics.',value:completed,goal:10,earned:completed>=10,icon:GraduationCap},
    {id:'first-roadmap',title:'Path finisher',description:'Complete every topic in a saved roadmap.',value:finished?1:0,goal:1,earned:finished,icon:Trophy},
    {id:'three-paths',title:'Path explorer',description:'Add three roadmaps to My Learning.',value:data.stats.savedRoadmaps,goal:3,earned:data.stats.savedRoadmaps>=3,icon:Layers3},
    {id:'three-day-streak',title:'Steady learner',description:'Learn on three days in a row.',value:streak,goal:3,earned:streak>=3,icon:Flame},
  ]
}
function activityLabel(kind:string,status:string){
  if(kind==='topic-completed')return 'Completed a topic'
  if(kind==='topic-started')return 'Started learning'
  return status==='completed'?'Completed a topic':'Updated progress'
}
function percent(value:number,goal:number){return Math.min(100,Math.round(value/goal*100))}

export default function StudentLearningPage(){
  const {user}=useAuth()
  const overviewQuery=useApiQuery<Overview>(
    'student:'+user?.id+':progress-overview',
    async()=>{
      try{
        const result=(await apiRequest<Overview>('/progress/overview')).data
        if(user?.id)await saveOfflineLearningOverview(user.id,result)
        return result
      }catch(error){
        if(error instanceof ApiError&&error.status===0&&user?.id){
          const cached=await getOfflineLearningOverview(user.id)
          if(cached)return cached as Overview
        }
        throw error
      }
    },
    {enabled:Boolean(user?.id),staleTimeMs:20_000},
  )
  const overview=overviewQuery.data??null
  const loading=overviewQuery.isLoading
  const error=overviewQuery.error?.message??''
  const streak=useMemo(()=>overview?getStreak(overview.activityDays):0,[overview])
  const weekly=useMemo(()=>overview?getWeeklyDays(overview.activityDays):[],[overview])
  const activeDays=weekly.filter((day)=>day.count>0).length
  const maxActivity=Math.max(1,...weekly.map((day)=>day.count))
  const achievements=useMemo(()=>overview?getAchievements(overview,streak):[],[overview,streak])
  const earned=achievements.filter((item)=>item.earned).length
  const continueHref=overview&&overview.continueLearning&&overview.continueLearning.roadmapSlug?'/app/roadmaps/'+overview.continueLearning.roadmapSlug+'?topic='+encodeURIComponent(overview.continueLearning.topicId):null

  return <div className="student-learning-page">
    <PageTitle eyebrow="YOUR LEARNING SPACE" title={'Welcome back, '+(user?.fullName?.split(' ')[0]??'learner')+'.'} description="Your progress, saved roadmaps and learning activity — all in one place."/>
    {!navigator.onLine&&overview&&<div className="offline-learning-note">Offline mode: showing the last saved learning dashboard. Your new progress is saved on this device and will sync when internet returns.</div>}
    {error&&<BackendNotice>{error}</BackendNotice>}
    {loading&&!overview?<div className="learning-loading" role="status"><div/><div/><div/></div>:overview&&<>
      <section className="learning-stats-grid" aria-label="Learning statistics">
        <article className="learning-stat-card"><span className="learning-stat-icon stat-complete"><CheckCircle2 size={19}/></span><div><strong>{overview.stats.completedTopics}</strong><span>Topics completed</span></div></article>
        <article className="learning-stat-card"><span className="learning-stat-icon stat-progress"><Play size={19}/></span><div><strong>{overview.stats.inProgressTopics}</strong><span>Currently learning</span></div></article>
        <article className="learning-stat-card"><span className="learning-stat-icon stat-roadmaps"><BookOpen size={19}/></span><div><strong>{overview.stats.savedRoadmaps}</strong><span>My roadmaps</span></div></article>
        <article className="learning-stat-card"><span className="learning-stat-icon stat-streak"><Flame size={19}/></span><div><strong>{streak} <small>{streak===1?'day':'days'}</small></strong><span>Current learning streak</span></div></article>
      </section>

      <section className="learning-continue-grid">
        <article className="learning-continue-card">
          <div className="learning-section-kicker"><span className="learning-kicker-icon"><Play size={14}/></span> PICK UP WHERE YOU LEFT OFF</div>
          {overview.continueLearning&&continueHref?<><h2>{overview.continueLearning.title}</h2><p>Continue your {overview.continueLearning.status==='in-progress'?'in-progress lesson':'next available topic'} and keep moving forward.</p><div className="learning-continue-meta"><ProgressBadge value={overview.continueLearning.status}/><span>Last activity {formatRelativeDate(overview.continueLearning.updatedAt)}</span></div><Link className="button button-primary" to={continueHref}>Continue learning <ArrowRight size={16}/></Link></>:<><h2>Your next step starts here.</h2><p>Choose a career or skill roadmap. KALIKE will keep your saved path and progress together.</p><Link className="button button-primary" to="/app/roadmaps">Explore roadmaps <ArrowRight size={16}/></Link></>}
        </article>
        <article className="learning-consistency-card">
          <div className="learning-section-heading"><div><span className="learning-section-kicker">YOUR WEEK</span><h2>Learning consistency</h2></div><CalendarDays size={19}/></div>
          <div className="learning-consistency-number"><strong>{activeDays}</strong><span>of 7 days active</span></div>
          <div className="learning-week-bars" role="img" aria-label={weekly.map((day)=>day.label+': '+day.count+' learning updates').join(', ')}>
            {weekly.map((day)=> <div className="learning-week-day" key={day.date} title={day.count+' progress updates on '+day.date}><div className="learning-week-track"><span className={day.count?'has-activity':''} style={{height:(day.count?Math.max(12,day.count/maxActivity*100):4)+'%'}}/></div><small className={day.isToday?'today':''}>{day.label}</small></div>)}
          </div>
          <p className="learning-consistency-note">{activeDays===0?'A small step today is enough to get started.':activeDays===1?'Nice start. Come back tomorrow to build a routine.':'You have made progress on '+activeDays+' different days this week.'}</p>
        </article>
      </section>

      <section className="learning-section-block">
        <div className="learning-section-heading"><div><span className="learning-section-kicker">YOUR SELECTED PATHS</span><h2>My roadmaps</h2><p>Roadmaps you have saved or started working through.</p></div><Link className="text-link" to="/app/roadmaps">Explore all <ArrowRight size={15}/></Link></div>
        {overview.roadmaps.length?<div className="learning-roadmap-grid">{overview.roadmaps.map((roadmap)=> <article className="learning-roadmap-card" key={roadmap.slug}>
          <div className="learning-roadmap-card-top"><span className="learning-roadmap-kind">{roadmap.kind==='career'?'CAREER PATH':'SKILL PATH'}</span><ProgressBadge value={roadmap.percentage===100?'completed':roadmap.inProgress?'in-progress':'available'}/></div>
          <h3>{roadmap.title}</h3><p>{roadmap.description}</p>
          <div className="learning-roadmap-progress-line"><span>{roadmap.completed} of {roadmap.total} topics completed</span><b>{roadmap.percentage}%</b></div>
          <div className="learning-progress-track"><span style={{width:roadmap.percentage+'%'}}/></div>
          <div className="learning-roadmap-footer"><span>{roadmap.inProgress?roadmap.inProgress+' in progress':roadmap.tracked?roadmap.tracked+' topics touched':'Ready to start'}</span><Link to={'/app/roadmaps/'+roadmap.slug}>Open roadmap <ArrowRight size={14}/></Link></div>
        </article>)}</div>:<div className="learning-empty-card"><span><BookOpen size={21}/></span><div><h3>No roadmaps saved yet</h3><p>Open a roadmap and choose “Add to My Learning”. Your selected paths will appear here.</p></div><Link className="button button-outline button-small" to="/app/roadmaps">Browse roadmaps <ArrowRight size={14}/></Link></div>}
      </section>

      <section className="learning-lower-grid">
        <article className="learning-achievements-card">
          <div className="learning-section-heading"><div><span className="learning-section-kicker">MILESTONES</span><h2>Achievements</h2><p>{earned} of {achievements.length} milestones earned</p></div><Award size={20}/></div>
          <div className="learning-achievement-list">{achievements.map((achievement)=>{
            const Icon=achievement.icon
            return <div className={'learning-achievement '+(achievement.earned?'earned':'')} key={achievement.id}>
              <span className="learning-achievement-icon"><Icon size={18}/></span>
              <div className="learning-achievement-main"><div><b>{achievement.title}</b><small>{achievement.description}</small></div>{achievement.earned?<span className="learning-earned-label">Earned</span>:<span className="learning-achievement-count">{Math.min(achievement.value,achievement.goal)}/{achievement.goal}</span>}
                {!achievement.earned&&<div className="learning-achievement-track"><span style={{width:percent(achievement.value,achievement.goal)+'%'}}/></div>}
              </div>
            </div>
          })}</div>
        </article>

        <article className="learning-activity-card">
          <div className="learning-section-heading"><div><span className="learning-section-kicker">YOUR JOURNEY</span><h2>Recent activity</h2><p>Changes you made to your learning progress.</p></div><Sparkles size={19}/></div>
          {overview.recentActivity.length?<div className="learning-recent-list">{overview.recentActivity.slice(0,6).map((activity,index)=><div className="learning-recent-item" key={activity.topicId+'-'+activity.createdAt+'-'+index}>
            <span className={'learning-recent-dot '+(activity.status==='completed'?'completed':'')}/><div><b>{activity.title}</b><small>{activityLabel(activity.kind,activity.status)} · {formatRelativeDate(activity.createdAt)}</small></div>
            {activity.roadmapSlug&&<Link aria-label={'Open roadmap for '+activity.title} to={'/app/roadmaps/'+activity.roadmapSlug+'?topic='+encodeURIComponent(activity.topicId)}><ArrowRight size={15}/></Link>}
          </div>)}</div>:<div className="learning-recent-empty"><Target size={22}/><p>Your learning activity will appear here as you update topics.</p></div>}
        </article>
      </section>
      <div className="learning-dashboard-footer"><span><Target size={15}/> Small, consistent progress adds up.</span><button className="learning-refresh" onClick={()=>void overviewQuery.refetch().catch(()=>undefined)} disabled={loading}><RefreshCw size={14}/> Refresh progress</button></div>
    </>}
    {!loading&&error&&!overview&&<div className="learning-empty-card"><div><h3>We couldn't load your learning dashboard.</h3><p>Your saved progress is safe. Try loading the overview again.</p></div><button className="button button-primary button-small" onClick={()=>void overviewQuery.refetch().catch(()=>undefined)}>Try again</button></div>}
  </div>
}
