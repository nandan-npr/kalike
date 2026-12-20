import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowRight, CheckCircle2, Compass, Layers3, Target } from 'lucide-react'
import { Link } from 'react-router-dom'
import { BackendNotice, PageTitle, SuccessMessage } from '../components/Common'
import { api } from '../lib/api'

export function AboutPage() {
  return <div className="container content-page"><PageTitle eyebrow="About KALIKE" title="Learn with direction. Grow with confidence." description="KALIKE (ಕಲಿಕೆ, meaning learning) helps students connect what they are learning to the careers they want to pursue." /><div className="about-intro"><div><h2>Why we’re here</h2><p>Students often find useful lessons, career guidance and job information scattered across many places. KALIKE is designed to bring these steps into one clear learning companion.</p><p>Start from a role or an individual skill, see how topics connect, and choose your own progress status. When verified opportunities and contacts are available, you can explore them in the same workspace.</p></div><div className="about-principles"><div><span><Compass /></span><h3>Find a direction</h3><p>Choose from career and skill learning paths.</p></div><div><span><Layers3 /></span><h3>See connections</h3><p>Explore shared topics without duplicating learning content.</p></div><div><span><Target /></span><h3>Own your progress</h3><p>Update learning status when it reflects your experience.</p></div></div></div><section className="about-how"><h2>How students use KALIKE</h2><div className="numbered-steps"><div><b>01</b><h3>Choose a roadmap</h3><p>Browse 21 career roadmaps or 28 individual skill roadmaps.</p></div><div><b>02</b><h3>Explore and practice</h3><p>Open connected topics for explanations, official references, exercises and project ideas.</p></div><div><b>03</b><h3>Track what’s next</h3><p>Manually mark each topic as Locked, Available, In Progress or Completed.</p></div></div></section><div className="notice notice-info"><CheckCircle2 size={18} /><span>KALIKE is in frontend preview. Authentication, profile storage, job listings and contact records need a backend connection.</span></div><div className="button-row"><Link className="button button-primary" to="/app/roadmaps">Explore roadmaps <ArrowRight size={16} /></Link><Link className="button button-outline" to="/contact">Contact us</Link></div></div>
}

const contactSchema = z.object({ name: z.string().trim().min(2,'Enter at least 2 characters.').max(120,'Name must be 120 characters or fewer.'), email: z.email('Enter a valid email address.').max(254,'Email address is too long.'), subject: z.string().trim().min(3,'Add a short subject.').max(160,'Subject must be 160 characters or fewer.'), message: z.string().trim().min(10,'Please add a little more detail (at least 10 characters).').max(5000,'Message must be 5,000 characters or fewer.') })
type ContactValues = z.infer<typeof contactSchema>

export function ContactPage() {
  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle')
  const [feedback, setFeedback] = useState('')
  const { register, handleSubmit, reset, formState: { errors } } = useForm<ContactValues>({ resolver: zodResolver(contactSchema), mode: 'onChange' })
  const clearFeedback = () => { setStatus('idle'); setFeedback('') }
  const submit = handleSubmit(async (values) => {
    setStatus('sending'); setFeedback('')
    try {
      const result = await api<{ message: string }>('/contact', { method: 'POST', body: values })
      setStatus('success'); setFeedback(result.message); reset()
    } catch (error) {
      setStatus('error'); setFeedback(error instanceof Error ? error.message : 'Your message could not be sent. Please try again.')
    }
  })
  return <div className="container content-page contact-page"><PageTitle eyebrow="Contact" title="Let’s talk." description="Send a note to the KALIKE team. We’ll confirm once the mail service accepts it." /><div className="contact-layout"><aside className="contact-aside"><div className="contact-aside-mark"><span>K</span></div><h2>How can we help?</h2><p>Questions, feedback or partnership enquiries are welcome. If delivery is unavailable, the form will tell you.</p><div className="contact-promise"><CheckCircle2 size={19} /><span>We’ll never imply a message was sent when it wasn’t.</span></div></aside><form className="form-card" onSubmit={submit} noValidate><div className="form-grid two-col"><label className="field"><span>Your name</span><input autoComplete="name" {...register('name',{onChange:clearFeedback})} placeholder="Full name" />{errors.name && <small className="field-error">{errors.name.message}</small>}</label><label className="field"><span>Email address</span><input type="email" autoComplete="email" {...register('email',{onChange:clearFeedback})} placeholder="you@example.com" />{errors.email && <small className="field-error">{errors.email.message}</small>}</label></div><label className="field"><span>Subject</span><input {...register('subject',{onChange:clearFeedback})} placeholder="What would you like to talk about?" />{errors.subject && <small className="field-error">{errors.subject.message}</small>}</label><label className="field"><span>Message</span><textarea rows={5} {...register('message',{onChange:clearFeedback})} placeholder="Share a little detail…" />{errors.message && <small className="field-error">{errors.message.message}</small>}</label><button className="button button-primary" disabled={status==='sending'} type="submit">{status==='sending'?'Sending…':'Send message'} <ArrowRight size={17} /></button>{status==='success'&&<SuccessMessage>{feedback}</SuccessMessage>}{status==='error'&&<BackendNotice>{feedback}</BackendNotice>}</form></div></div>
}
