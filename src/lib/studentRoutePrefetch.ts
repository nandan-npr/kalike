import { ApiError, api, apiRequest } from './api'
import { getOfflineLearningOverview, getOfflineStudyOverview, getOfflineStudyTarget, getOfflineCatalog, saveOfflineLearningOverview, saveOfflineStudyOverview, saveOfflineStudyTarget, saveOfflineCatalog } from './offline'
import { prefetchApiQuery } from './useApiQuery'

type RoadmapPayload = { detail: unknown; progress: unknown }
type StudentRouteData =
  | { overview: unknown }
  | { dailyTargetMinutes: number; todaySeconds: number; todayMinutes: number; todaySessions: unknown[] }
  | unknown[]
  | { jobs: unknown[]; pages: number }
  | { records: unknown[]; pages: number; total: number }
  | { leads: unknown[]; pages: number; total: number }
  | { profile: unknown; resume: unknown }

type PageLoader = () => Promise<unknown>
type StudyOverview = { dailyTargetMinutes: number; todaySeconds: number; todayMinutes: number; todaySessions: unknown[] }

const studentPageLoaders: Record<string, PageLoader> = {
  '/app/my-learning': () => import('../pages/StudentLearningPage'),
  '/app/study-planner': () => import('../pages/StudyPlannerPage'),
  '/app/roadmaps': () => import('../pages/RoadmapsPage'),
  '/app/careers': () => import('../pages/CareersPage'),
  '/app/hr-contacts': () => import('../pages/HrContactsPage'),
  '/app/employee-referrals': () => import('../pages/EmployeeReferralsPage'),
  '/app/account': () => import('../pages/AccountPage'),
  '/app/settings': () => import('../pages/SettingsPage'),
  '/app/roadmaps/:roadmapId': () => import('../pages/RoadmapDetailPage'),
}

const pending = new Set<string>()

export function preloadStudentRoute(pathname: string) {
  const key = pathname.startsWith('/app/roadmaps/') && pathname !== '/app/roadmaps'
    ? '/app/roadmaps/:roadmapId'
    : pathname
  const loader = studentPageLoaders[key]
  if (!loader || pending.has(key)) return
  pending.add(key)
  void loader().catch(() => undefined).finally(() => pending.delete(key))
}

export function preloadStudentRouteData(pathname: string, userId: string) {
  if (pathname === '/app/my-learning') {
    prefetchApiQuery('student:' + userId + ':progress-overview', async () => {
      try {
        const result = (await apiRequest<unknown>('/progress/overview')).data
        await saveOfflineLearningOverview(userId, result)
        return result
      } catch (error) {
        if (error instanceof ApiError && error.status === 0) {
          const cached = await getOfflineLearningOverview(userId)
          if (cached) return cached
        }
        throw error
      }
    }, 20_000)
    return
  }
  if (pathname === '/app/study-planner') {
    prefetchApiQuery('student:' + userId + ':study-overview', async () => {
      try {
        const result = (await apiRequest<StudyOverview>('/study/overview')).data
        await saveOfflineStudyOverview(userId, result)
        await saveOfflineStudyTarget(userId, result.dailyTargetMinutes, false)
        return result
      } catch (error) {
        if (error instanceof ApiError && error.status === 0) {
          const cached = await getOfflineStudyOverview(userId)
          const target = await getOfflineStudyTarget(userId)
          if (cached) return cached as StudyOverview
          if (target) return { dailyTargetMinutes: target.minutes, todaySeconds: 0, todayMinutes: 0, todaySessions: [] }
        }
        throw error
      }
    }, 15_000)
    return
  }
  if (pathname === '/app/roadmaps') {
    prefetchApiQuery('catalog:roadmaps:' + userId, async () => {
      try {
        const result = (await apiRequest<unknown[]>('/roadmaps?limit=100')).data
        await saveOfflineCatalog(userId, result as Parameters<typeof saveOfflineCatalog>[1])
        return result
      } catch (error) {
        if (error instanceof ApiError && error.status === 0) {
          const cached = await getOfflineCatalog(userId)
          if (cached) return cached
        }
        throw error
      }
    }, 5 * 60_000)
    return
  }
  if (pathname === '/app/careers') {
    const params = new URLSearchParams({ page: '1', limit: '10' })
    const requestKey = params.toString()
    prefetchApiQuery(`student:${userId}:jobs:${requestKey}:refresh-0`, async () => {
      const result = await apiRequest<unknown[]>(`/jobs?${requestKey}`)
      return { jobs: result.data, pages: result.meta?.pages ?? 1 }
    }, 60_000)
    return
  }
  if (pathname === '/app/hr-contacts') {
    const params = new URLSearchParams({ page: '1', limit: '10' })
    const requestKey = params.toString()
    prefetchApiQuery(`student:${userId}:hr:${requestKey}:refresh-0`, async () => {
      const result = await apiRequest<unknown[]>(`/hr?${requestKey}`)
      return { records: result.data, pages: result.meta?.pages ?? 1, total: result.meta?.total ?? 0 }
    }, 3 * 60_000)
    return
  }
  if (pathname === '/app/employee-referrals') {
    const params = new URLSearchParams({ page: '1', limit: '12' })
    const requestKey = params.toString()
    prefetchApiQuery(`student:${userId}:employee-leads:${requestKey}`, async () => {
      const result = await apiRequest<unknown[]>(`/employee-leads?${requestKey}`)
      return { leads: result.data, pages: result.meta?.pages ?? 1, total: result.meta?.total ?? 0 }
    }, 3 * 60_000)
    return
  }
  if (pathname === '/app/account') {
    prefetchApiQuery('student:' + userId + ':account-overview', async () => {
      const [profile, resume] = await Promise.all([
        api<unknown>('/profiles/me'),
        api<unknown>('/resumes/me').catch((error) => {
          if (error instanceof ApiError && error.status === 404) return null
          throw error
        }),
      ])
      return { profile, resume }
    }, 45_000)
    return
  }
  const roadmapMatch = pathname.match(/^\/app\/roadmaps\/([^/]+)$/)
  if (roadmapMatch?.[1]) {
    const roadmapId = decodeURIComponent(roadmapMatch[1])
    prefetchApiQuery(`student:${userId}:roadmap:${roadmapId}`, async () => {
      const [detail, progress] = await Promise.all([
        api<unknown>(`/roadmaps/${encodeURIComponent(roadmapId)}`),
        api<unknown>(`/progress/roadmaps/${encodeURIComponent(roadmapId)}`),
      ])
      return { detail, progress } satisfies RoadmapPayload
    }, 60_000)
  }
}
