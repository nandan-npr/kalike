type PageLoader = () => Promise<unknown>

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
