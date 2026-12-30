const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isValidOutreachEmail(email:string):boolean{
  return emailPattern.test(email.trim())
}

export function getOutreachContactMethod(email:string|null|undefined,linkedinUrl:string|null|undefined):'email'|'linkedin'|'none'{
  if(email?.trim())return 'email'
  if(linkedinUrl?.trim())return 'linkedin'
  return 'none'
}

export function buildProfessionalOutreachMessage(employeeName:string,companyName:string,targetRole:string):string{
  const role=targetRole.trim()||'[Target Role]'
  return [
    `Dear ${employeeName},`,
    '',
    'I hope you are doing well.',
    '',
    'My name is [Your Name], and I am currently [Your Education / Current Status].',
    '',
    `I came across your public professional profile and saw that you work at ${companyName}. I am exploring opportunities in ${role} and would value any career guidance you may be comfortable sharing.`,
    '',
    'My skills include [Your Skills], and I have worked on [Relevant Projects].',
    '',
    'If you feel my profile may be a fit for a suitable opportunity and are comfortable doing so, I would be grateful if you would consider referring me. There is no obligation.',
    '',
    'Thank you for your time and consideration.',
    '',
    'Best regards,',
    '',
    '[Your Name]',
    '[Phone Number]',
    '[LinkedIn / Portfolio]',
  ].join('\n')
}

export function buildReferralMailto(email:string,employeeName:string,companyName:string,jobRole:string):string{
  const subject=`Request for Referral – ${jobRole} at ${companyName}`
  const body=[
    `Dear ${employeeName},`,
    '',
    'I hope you are doing well.',
    '',
    'My name is [Your Name], and I am currently [Your Education / Current Status].',
    '',
    `I came across your professional profile and noticed that you are working at ${companyName}. I am interested in exploring opportunities for ${jobRole} at your organisation.`,
    '',
    'My skills include [Your Skills], and I have worked on [Relevant Projects].',
    '',
    'I would be grateful if you could consider referring me for a suitable opportunity, should you feel my profile is a good fit.',
    '',
    'Thank you for your time and consideration.',
    '',
    'Best regards,',
    '',
    '[Your Name]',
    '[Phone Number]',
    '[LinkedIn / Portfolio]',
  ].join('\n')
  const query=new URLSearchParams({subject,body})
  return `mailto:${encodeURIComponent(email.trim())}?${query.toString()}`
}

export function buildGmailComposeUrl(email:string,subject:string,body:string):string{
  const url=new URL('https://mail.google.com/mail/')
  url.searchParams.set('view','cm')
  url.searchParams.set('fs','1')
  url.searchParams.set('to',email.trim())
  url.searchParams.set('su',subject)
  url.searchParams.set('body',body)
  return url.toString()
}

export function buildResearchMailto(email:string,employeeName:string,companyName:string,targetRole:string):string{
  const role=targetRole.trim()||'[Target Role]'
  const subject=`Career Guidance / Referral Inquiry – ${role} at ${companyName}`
  const body=buildProfessionalOutreachMessage(employeeName,companyName,role)
  const query=new URLSearchParams({subject,body})
  return `mailto:${encodeURIComponent(email.trim())}?${query.toString()}`
}

export type ResearchDraftTarget = 'android-native' | 'android-app-required' | 'apple-mailto' | 'gmail-web'

export type ResearchOutreachDraft = {
  recipient: string
  subject: string
  body: string
}

export function buildResearchOutreachDraft(
  email: string,
  employeeName: string,
  companyName: string,
  targetRole: string,
): ResearchOutreachDraft {
  const recipient = email.trim()
  const role = targetRole.trim() || '[Target Role]'
  return {
    recipient,
    subject: `Career Guidance / Referral Inquiry – ${role} at ${companyName}`,
    body: buildProfessionalOutreachMessage(employeeName, companyName, role),
  }
}

export function getResearchDraftTarget(
  userAgent: string,
  hasNativeAndroidBridge: boolean,
  maxTouchPoints = 0,
): ResearchDraftTarget {
  if (/Android/i.test(userAgent)) {
    return hasNativeAndroidBridge ? 'android-native' : 'android-app-required'
  }

  const isAppleMobile = /iPhone|iPad|iPod/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)

  return isAppleMobile ? 'apple-mailto' : 'gmail-web'
}
