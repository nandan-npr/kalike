import { Component, lazy, Suspense, useEffect } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import PublicLayout from './layouts/PublicLayout'
import StudentLayout from './layouts/StudentLayout'
import AdminLayout from './layouts/AdminLayout'
import PWAInstall from './components/PWAInstall'
import FloatingFocusTimer from './components/FloatingFocusTimer'
import { usePreferenceStore } from './lib/preferences'
const HomePage = lazy(() => import('./pages/HomePage'))
const AboutPage = lazy(() => import('./pages/InfoPages').then((module) => ({ default: module.AboutPage })))
const ContactPage = lazy(() => import('./pages/InfoPages').then((module) => ({ default: module.ContactPage })))
const SignUpPage = lazy(() => import('./pages/AuthPages').then((module) => ({ default: module.SignUpPage })))
const SignInPage = lazy(() => import('./pages/AuthPages').then((module) => ({ default: module.SignInPage })))
const AdminSignInPage = lazy(() => import('./pages/AuthPages').then((module) => ({ default: module.AdminSignInPage })))
const ForgotPasswordPage = lazy(() => import('./pages/AuthPages').then((module) => ({ default: module.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('./pages/AuthPages').then((module) => ({ default: module.ResetPasswordPage })))
const StudentLearningPage = lazy(() => import('./pages/StudentLearningPage'))
const StudyPlannerPage = lazy(() => import('./pages/StudyPlannerPage'))
const RoadmapsPage = lazy(() => import('./pages/RoadmapsPage'))
const RoadmapDetailPage = lazy(() => import('./pages/RoadmapDetailPage'))
const CareersPage = lazy(() => import('./pages/CareersPage'))
const HrContactsPage = lazy(() => import('./pages/HrContactsPage'))
const EmployeeReferralsPage = lazy(() => import('./pages/EmployeeReferralsPage'))
const AccountPage = lazy(() => import('./pages/AccountPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const AdminDashboardPage = lazy(() => import('./pages/AdminPages').then((module) => ({ default: module.AdminDashboardPage })))
const AdminJobsPage = lazy(() => import('./pages/AdminPages').then((module) => ({ default: module.AdminJobsPage })))
const AdminContactsPage = lazy(() => import('./pages/AdminPages').then((module) => ({ default: module.AdminContactsPage })))
const AdminEmployeeReferralsPage = lazy(() => import('./pages/AdminEmployeeReferralsPage'))
const AdminEmployeeLeadsPage = lazy(() => import('./pages/AdminEmployeeLeadsPage'))

class ErrorBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() { return { error: true } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('KALIKE application error', error, info) }
  render() {
    if (this.state.error) return <main className="error-page"><h1>Something went wrong</h1><p>The page could not be displayed. Your local session data is unchanged.</p><div className="button-row"><button type="button" className="button button-primary" onClick={() => window.location.reload()}>Reload KALIKE</button><Link className="button button-outline" to="/">Return to KALIKE</Link></div></main>
    return this.props.children
  }
}

function RouteMetadata() {
  const { pathname } = useLocation()
  useEffect(() => {
    const segment = pathname.split('/').filter(Boolean).at(-1) ?? 'Home'
    const title = segment.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')
    document.title = `${title} · KALIKE`
  }, [pathname])
  return null
}

function ThemeSync() {
  const theme = usePreferenceStore((store)=>store.theme)
  useEffect(()=>{document.documentElement.dataset.theme=theme},[theme])
  return null
}

function StudentHomeRedirect() {
  const defaultWorkspace=usePreferenceStore((store)=>store.defaultWorkspace)
  return <Navigate to={defaultWorkspace==='roadmaps'?'roadmaps':defaultWorkspace==='study-planner'?'study-planner':'my-learning'} replace />
}

function NotFound() {
  return <section className="not-found"><span className="eyebrow">404 · Page not found</span><h1>We can’t find that page.</h1><p>Try one of the pages below.</p><div className="button-row"><Link className="button button-primary" to="/">Go home</Link><Link className="button button-outline" to="/app/roadmaps">Explore roadmaps</Link></div></section>
}

export default function App() {
  const location = useLocation()
  return <><FloatingFocusTimer visible={location.pathname.startsWith('/app')} /><ErrorBoundary key={location.pathname}><RouteMetadata /><ThemeSync /><PWAInstall /><Suspense fallback={<div className="loading-page" role="status">Loading KALIKE…</div>}><Routes>
    <Route element={<PublicLayout />}>
      <Route path="/" element={<HomePage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/signin" element={<SignInPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
    </Route>
    <Route path="/app" element={<StudentLayout />}>
      <Route index element={<StudentHomeRedirect />} />
      <Route path="my-learning" element={<StudentLearningPage />} />
      <Route path="study-planner" element={<StudyPlannerPage />} />
      <Route path="roadmaps" element={<RoadmapsPage />} />
      <Route path="roadmaps/:roadmapId" element={<RoadmapDetailPage />} />
      <Route path="careers" element={<CareersPage />} />
      <Route path="hr-contacts" element={<HrContactsPage />} />
      <Route path="employee-referrals" element={<EmployeeReferralsPage />} />
      <Route path="account" element={<AccountPage />} />
      <Route path="settings" element={<SettingsPage />} />
    </Route>
    <Route path="/admin/login" element={<AdminSignInPage />} />
    <Route path="/admin" element={<AdminLayout />}>
      <Route index element={<AdminDashboardPage />} />
      <Route path="jobs" element={<AdminJobsPage />} />
      <Route path="contacts" element={<AdminContactsPage />} />
      <Route path="employee-referrals" element={<AdminEmployeeReferralsPage />} />
      <Route path="employee-leads" element={<AdminEmployeeLeadsPage />} />
    </Route>
    <Route path="*" element={<NotFound />} />
  </Routes></Suspense></ErrorBoundary></>
}
