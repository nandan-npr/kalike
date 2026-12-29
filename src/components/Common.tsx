import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { ArrowRight, BookOpen, Check, ChevronDown, CircleHelp, GraduationCap, Info, Menu, ShieldCheck, X } from 'lucide-react'

export function Brand({ light = false }: { light?: boolean }) {
  return <Link className={`brand ${light ? 'brand-light' : ''}`} to="/" aria-label="KALIKE home">
    <span className="brand-mark"><GraduationCap size={24} strokeWidth={2.2} /></span>
    <span><b>KALIKE</b><small>ಕಲಿಕೆ · Learn. Grow. Achieve.</small></span>
  </Link>
}

export function SiteHeader() {
  const [open, setOpen] = useState(false)
  const links = [['Home','/'],['Roadmaps','/app/roadmaps'],['Careers','/app/careers'],['HR Contacts','/app/hr-contacts'],['Employee Referrals','/app/employee-referrals'],['About','/about'],['Contact','/contact']]
  return <header className="site-header">
    <div className="container header-inner">
      <Brand />
      <div id="primary-navigation" className={`header-menu ${open ? 'is-open' : ''}`}>
        <nav className="public-nav" aria-label="Main navigation">
          {links.map(([label,to]) => <NavLink key={label} to={to} end={to === '/'} onClick={() => setOpen(false)}>{label}</NavLink>)}
        </nav>
        <div className="nav-auth"><Link className="button button-outline button-small" to="/signin" onClick={() => setOpen(false)}>Sign In</Link><Link className="button button-primary button-small" to="/signup" onClick={() => setOpen(false)}>Get Started</Link></div>
      </div>
      <button className="icon-button nav-toggle" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="primary-navigation" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
    </div>
  </header>
}

export function SiteFooter() {
  return <footer className="site-footer"><div className="container footer-inner"><div><Brand /><p>Clear learning paths for the next step in your career.</p></div><div className="footer-links"><Link to="/about">About</Link><Link to="/contact">Contact</Link><Link to="/app/roadmaps">Explore roadmaps</Link><Link to="/signin">Student sign in</Link><Link className="footer-admin-link" to="/admin/login"><ShieldCheck size={14} strokeWidth={2.1} /><span>Control Room</span><ArrowRight className="footer-admin-arrow" size={12} strokeWidth={2.2} /></Link></div></div><div className="container footer-bottom"><span>© {new Date().getFullYear()} KALIKE</span><span>Made for learners in Karnataka</span></div></footer>
}

export function PageTitle({ title, description, eyebrow }: { title: string; description?: string; eyebrow?: string }) {
  return <div className="page-title">{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description && <p>{description}</p>}</div>
}

export function BackendNotice({ children }: { children: string }) {
  return <div className="notice notice-warn" role="status"><Info size={18} /><span>{children}</span></div>
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return <div className="empty-state"><span className="empty-icon"><CircleHelp size={25} /></span><h3>{title}</h3><p>{description}</p>{action}</div>
}

export function SectionHeading({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return <div className="section-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>
}

export function RoadmapCard({ title, description, category, to, onIntent }: { title: string; description: string; category: string; to: string; onIntent?: () => void }) {
  return <Link className="roadmap-card" to={to} onPointerEnter={onIntent} onFocus={onIntent} onTouchStart={onIntent}><span className="card-icon"><BookOpen size={21} /></span><span className="card-category">{category}</span><h3>{title}</h3><p>{description}</p><span className="text-link">Open roadmap <ArrowRight size={16} /></span></Link>
}

export function ProgressBadge({ value }: { value: string }) {
  return <span className={`progress-badge status-${value}`}>{value === 'in-progress' ? 'In progress' : value.charAt(0).toUpperCase() + value.slice(1)}</span>
}

export function Accordion({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return <section className={`accordion ${open ? 'open' : ''}`}><button aria-expanded={open} onClick={() => setOpen(!open)}>{title}<ChevronDown size={17} /></button>{open && <div className="accordion-body">{children}</div>}</section>
}

export function SuccessMessage({ children }: { children: React.ReactNode }) {
  return <div className="notice notice-success" role="status"><Check size={17} /><span>{children}</span></div>
}
