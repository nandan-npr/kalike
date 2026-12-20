import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, Eye, EyeOff, GraduationCap, LockKeyhole } from 'lucide-react'
import { BackendNotice, Brand, PageTitle, SuccessMessage } from '../components/Common'
import { useAuth } from '../lib/authContext'
import { api, ApiError } from '../lib/api'

function signInFailureMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.status === 429) {
    const seconds = error.retryAfterSeconds
    const cooldown = seconds === undefined ? 'a little while' : seconds < 60 ? `about ${seconds} second${seconds === 1 ? '' : 's'}` : `about ${Math.ceil(seconds / 60)} minute${Math.ceil(seconds / 60) === 1 ? '' : 's'}`
    return `Too many sign-in attempts. Please try again in ${cooldown}.`
  }
  return error instanceof Error ? error.message : fallback
}

function AuthShell({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <div className="auth-page container"><div className="auth-visual"><Brand light /><div className="auth-quote"><span className="eyebrow">ಕಲಿಕೆ · KALIKE</span><h2>Every next step<br />starts with learning.</h2><p>Clear paths from skills to careers.</p><span className="auth-cap"><GraduationCap size={62} /></span></div><div className="auth-visual-foot">Learn. Grow. Achieve.</div></div><section className="auth-content"><div className="auth-form-wrap"><PageTitle title={title} description={description} />{children}</div></section></div>
}

function PasswordField({ label, registration, error, autoComplete }: { label: string; registration: object; error?: string; autoComplete?: string }) {
  const [visible, setVisible] = useState(false)
  return <label className="field"><span>{label}</span><div className="password-input"><input aria-label={label} type={visible ? 'text' : 'password'} autoComplete={autoComplete} {...registration} /> <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>{error && <small className="field-error">{error}</small>}</label>
}

const signInSchema = z.object({ email: z.email('Enter a valid email address.'), password: z.string().min(1,'Enter your password.'), remember: z.boolean().optional() })
type SignInValues = z.infer<typeof signInSchema>
export function SignInPage() {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const { login } = useAuth()
  const { register, handleSubmit, formState: { errors } } = useForm<SignInValues>({ resolver: zodResolver(signInSchema), mode: 'onChange' })
  const clearMessage = () => setMessage('')
  const submit = handleSubmit(async (values) => {
    setBusy(true); setMessage('')
    try { const user = await login(values.email, values.password); navigate(user.role === 'admin' ? '/admin' : '/app/roadmaps', { replace: true }) }
    catch (error) { setMessage(signInFailureMessage(error, 'Sign-in failed. Try again.')) }
    finally { setBusy(false) }
  })
  return <AuthShell title="Welcome back" description="Sign in to continue your learning journey."><form className="auth-form" noValidate onSubmit={submit}><label className="field"><span>Email address</span><input type="email" autoComplete="email" {...register('email',{onChange:clearMessage})} placeholder="you@example.com" />{errors.email && <small className="field-error">{errors.email.message}</small>}</label><PasswordField label="Password" registration={register('password',{onChange:clearMessage})} error={errors.password?.message} autoComplete="current-password" /><div className="form-inline"><span /> <Link to="/forgot-password" className="text-link">Forgot password?</Link></div><button disabled={busy} type="submit" className="button button-primary button-wide">{busy ? 'Signing in…' : 'Sign In'} <LockKeyhole size={17} /></button>{message && <BackendNotice>{message}</BackendNotice>}<p className="auth-switch">New to KALIKE? <Link to="/signup">Create an account</Link></p></form></AuthShell>
}

const signUpSchema = z.object({ fullName: z.string().min(2,'Enter your full name.'), email: z.email('Enter a valid email address.'), mobile: z.string().regex(/^[+]?([0-9][\s-]?){8,14}[0-9]$/,'Enter a valid mobile number.'), college: z.string().min(2,'Enter your college name.'), password: z.string().min(10,'Use at least 10 characters.'), confirmPassword: z.string().min(1,'Confirm your password.'), resume: z.custom<FileList>().optional() }).superRefine((data,ctx) => {
  if (data.password !== data.confirmPassword) ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Passwords do not match.' })
  if (new TextEncoder().encode(data.password).length > 72) ctx.addIssue({ code: 'custom', path: ['password'], message: 'Password must be at most 72 UTF-8 bytes.' })
  const file = data.resume?.item(0)
  if (file && !/\.(pdf|docx)$/i.test(file.name)) ctx.addIssue({ code: 'custom', path: ['resume'], message: 'Upload a PDF or DOCX file.' })
  if (file && file.size > 5 * 1024 * 1024) ctx.addIssue({ code: 'custom', path: ['resume'], message: 'Resume must be 5 MB or smaller.' })
})
type SignUpValues = z.infer<typeof signUpSchema>
export function SignUpPage() {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const { register: createAccount } = useAuth()
  const navigate = useNavigate()
  const { register, handleSubmit, formState: { errors } } = useForm<SignUpValues>({ resolver: zodResolver(signUpSchema) })
  const submit = handleSubmit(async (values) => {
    setBusy(true); setMessage('')
    try {
      const form = new FormData(); form.append('fullName', values.fullName); form.append('email', values.email); form.append('mobile', values.mobile); form.append('collegeName', values.college); form.append('password', values.password)
      const resume = values.resume?.item(0); if (resume) form.append('resume', resume)
      await createAccount(form); navigate('/app/roadmaps', { replace: true })
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Registration failed. Try again.') }
    finally { setBusy(false) }
  })
  return <AuthShell title="Create your account" description="A few details to get your learning space ready."><form className="auth-form signup-form" noValidate onSubmit={submit}><div className="form-grid two-col"><label className="field"><span>Full name</span><input autoComplete="name" {...register('fullName')} placeholder="Your name" />{errors.fullName && <small className="field-error">{errors.fullName.message}</small>}</label><label className="field"><span>Email address</span><input type="email" autoComplete="email" {...register('email')} placeholder="you@example.com" />{errors.email && <small className="field-error">{errors.email.message}</small>}</label><label className="field"><span>Mobile number</span><input type="tel" autoComplete="tel" {...register('mobile')} placeholder="+91 98765 43210" />{errors.mobile && <small className="field-error">{errors.mobile.message}</small>}</label><label className="field"><span>College name</span><input autoComplete="organization" {...register('college')} placeholder="College or university" />{errors.college && <small className="field-error">{errors.college.message}</small>}</label></div><div className="form-grid two-col"><PasswordField label="Password" registration={register('password')} error={errors.password?.message} autoComplete="new-password" /><PasswordField label="Confirm password" registration={register('confirmPassword')} error={errors.confirmPassword?.message} autoComplete="new-password" /></div><label className="field"><span>Resume <small className="optional-label">Optional · PDF or DOCX · max 5 MB</small></span><input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" {...register('resume')} />{errors.resume && <small className="field-error">{errors.resume.message?.toString()}</small>}</label><button disabled={busy} type="submit" className="button button-primary button-wide">{busy ? 'Creating account…' : 'Create account'}</button>{message && <BackendNotice>{message}</BackendNotice>}<p className="auth-switch">Already have an account? <Link to="/signin">Sign in</Link></p></form></AuthShell>
}

const emailSchema = z.object({ email: z.email('Enter a valid email address.') })
type EmailValues = z.infer<typeof emailSchema>
export function ForgotPasswordPage() {
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState(false)
  const [busy, setBusy] = useState(false)
  const { register, handleSubmit, formState: { errors } } = useForm<EmailValues>({ resolver: zodResolver(emailSchema) })
  const submit = handleSubmit(async ({email}) => { setBusy(true); setMessage(''); setSuccess(false); try { const result = await api<{message:string}>('/auth/forgot-password',{method:'POST',body:{email}}); setSuccess(true); setMessage(result.message) } catch(error) { setMessage(error instanceof Error ? error.message : 'Unable to send reset link.') } finally { setBusy(false) } })
  return <AuthShell title="Reset your password" description="Enter the email address linked to your account."><form className="auth-form" noValidate onSubmit={submit}><label className="field"><span>Email address</span><input type="email" autoComplete="email" {...register('email')} placeholder="you@example.com" />{errors.email && <small className="field-error">{errors.email.message}</small>}</label><button disabled={busy} type="submit" className="button button-primary button-wide">{busy ? 'Sending…' : 'Request reset link'}</button>{message && (success ? <SuccessMessage>{message}</SuccessMessage> : <BackendNotice>{message}</BackendNotice>)}<Link className="back-link" to="/signin"><ArrowLeft size={16} /> Back to sign in</Link></form></AuthShell>
}

const resetSchema = z.object({ token: z.string().min(32,'The reset link is incomplete.'), password: z.string().min(10,'Use at least 10 characters.'), confirmPassword: z.string().min(1,'Confirm your password.') }).superRefine((data,ctx)=>{if(data.password!==data.confirmPassword)ctx.addIssue({code:'custom',path:['confirmPassword'],message:'Passwords do not match.'});if(new TextEncoder().encode(data.password).length>72)ctx.addIssue({code:'custom',path:['password'],message:'Password must be at most 72 UTF-8 bytes.'})})
type ResetValues = z.infer<typeof resetSchema>
export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState(false)
  const [busy, setBusy] = useState(false)
  const { register, handleSubmit, formState: { errors } } = useForm<ResetValues>({ resolver: zodResolver(resetSchema), defaultValues: { token: params.get('token') ?? '' } })
  const submit = handleSubmit(async ({token,password}) => { setBusy(true); setMessage(''); setSuccess(false); try { await api('/auth/reset-password',{method:'POST',body:{token,password}}); setSuccess(true); setMessage('Password updated. Sign in with your new password.') } catch(error) { setMessage(error instanceof Error ? error.message : 'Unable to reset password.') } finally { setBusy(false) } })
  return <AuthShell title="Choose a new password" description="Use the reset token from your password email."><form className="auth-form" noValidate onSubmit={submit}><label className="field"><span>Reset token</span><input {...register('token')} placeholder="Reset token" />{errors.token && <small className="field-error">{errors.token.message}</small>}</label><PasswordField label="New password" registration={register('password')} error={errors.password?.message} autoComplete="new-password" /><PasswordField label="Confirm new password" registration={register('confirmPassword')} error={errors.confirmPassword?.message} autoComplete="new-password" /><button disabled={busy} type="submit" className="button button-primary button-wide">{busy ? 'Updating…' : 'Update password'}</button>{message && (success ? <SuccessMessage>{message}</SuccessMessage> : <BackendNotice>{message}</BackendNotice>)}<Link className="back-link" to="/signin"><ArrowLeft size={16} /> Back to sign in</Link></form></AuthShell>
}

export function AdminSignInPage() {
  const [message,setMessage]=useState('')
  const [busy,setBusy]=useState(false)
  const navigate=useNavigate()
  const {login,logout}=useAuth()
  const {register,handleSubmit,formState:{errors}}=useForm<Pick<SignInValues,'email'|'password'>>({resolver:zodResolver(signInSchema.pick({email:true,password:true})),mode:'onChange'})
  const clearMessage = () => setMessage('')
  const submit=handleSubmit(async(values)=>{setBusy(true);setMessage('');try{const user=await login(values.email,values.password,'admin');if(user.role!=='admin'){await logout();setMessage('This account does not have administrator access.');return}navigate('/admin',{replace:true})}catch(error){setMessage(signInFailureMessage(error,'Administrator sign-in failed.'))}finally{setBusy(false)}})
  return <AuthShell title="Administrator sign in" description="Admin access is created through the secure server setup process."><form className="auth-form" noValidate onSubmit={submit}><label className="field"><span>Email address</span><input type="email" autoComplete="username" {...register('email',{onChange:clearMessage})} />{errors.email&&<small className="field-error">{errors.email.message}</small>}</label><PasswordField label="Password" registration={register('password',{onChange:clearMessage})} error={errors.password?.message} autoComplete="current-password"/><button disabled={busy} className="button button-primary button-wide" type="submit">{busy?'Signing in…':'Sign in to admin'}</button>{message&&<BackendNotice>{message}</BackendNotice>}<p className="auth-switch"><Link to="/">Return to KALIKE</Link></p></form></AuthShell>
}
