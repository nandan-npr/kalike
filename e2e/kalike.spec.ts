import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'

let studentSequence=0
const pageErrorsByPage=new WeakMap<Page,string[]>()

test.beforeEach(async({page})=>{
  const errors:string[]=[]
  pageErrorsByPage.set(page,errors)
  page.on('pageerror',(error)=>errors.push(error.message))
})

test.afterEach(async({page})=>{
  expect(pageErrorsByPage.get(page) ?? []).toEqual([])
})

function uniqueEmail(){studentSequence+=1;return `student-${Date.now()}-${studentSequence}@e2e.kalike.test`}

async function signUp(page:Page,email=uniqueEmail()){
  await page.goto('/signup')
  await page.getByLabel('Full name').fill('Asha Rao')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Mobile number').fill('+91 98765 43210')
  await page.getByLabel('College name').fill('Karnataka University')
  await page.getByLabel('Password',{exact:true}).fill('learning-pass-2026')
  await page.getByLabel('Confirm password').fill('learning-pass-2026')
  await page.getByRole('button',{name:'Create account'}).click()
  await expect(page).toHaveURL(/\/app\/roadmaps$/,{timeout:20_000})
  return email
}
async function signInAdmin(page:Page){
  await page.goto('/admin/login')
  await page.getByLabel('Email address').fill('admin@e2e.kalike.test')
  await page.getByLabel('Password',{exact:true}).fill('e2e-admin-pass-2026')
  await page.getByRole('button',{name:'Sign in to admin'}).click()
  await expect(page).toHaveURL(new RegExp('/admin$'))
}

test('public pages load and student and admin areas require sign-in',async({page})=>{
  const publicRoutes=[['/','Your roadmap from'],['/about','Learn with direction'],['/contact','Let’s talk.'],['/signup','Create your account'],['/signin','Welcome back'],['/forgot-password','Reset your password'],['/reset-password','Choose a new password'],['/admin/login','Administrator sign in']] as const
  for(const [route,heading] of publicRoutes){await page.goto(route);await expect(page.getByRole('heading',{name:heading}).first()).toBeVisible();await expect(page).toHaveTitle(/KALIKE/)}
  await page.goto('/app/account')
  await expect(page).toHaveURL(/\/signin$/)
  await page.goto('/admin')
  await expect(page).toHaveURL(new RegExp('/admin/login$'))
  await page.goto('/missing-page')
  await expect(page.getByRole('heading',{name:'We can’t find that page.'})).toBeVisible()
})

test('registration, session restoration, login, logout and honest reset messaging work',async({page})=>{
  const email=await signUp(page)
  await expect(page.getByRole('heading',{name:'Career Roadmaps'})).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading',{name:'Career Roadmaps'})).toBeVisible()
  await page.goto('/app/settings')
  await page.locator('.settings-signout-card').getByRole('button',{name:'Sign out',exact:true}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Sign out'}).click()
  await expect(page).toHaveURL(/\/signin$/)
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password',{exact:true}).fill('wrong-password-2026')
  await page.getByRole('button',{name:/Sign In/}).click()
  await expect(page.getByText('Email or password is incorrect.')).toBeVisible()
  await page.getByLabel('Password',{exact:true}).fill('learning-pass-2026')
  await page.getByRole('button',{name:/Sign In/}).click()
  await expect(page).toHaveURL(/\/app\/roadmaps$/)
  await page.goto('/forgot-password')
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button',{name:'Request reset link'}).click()
  await expect(page.getByText('Password reset email is temporarily unavailable. Please try again later.')).toBeVisible()
})

test('student sign-in shows a cooldown after HTTP 429 and clears it when credentials change',async({page})=>{
  await page.goto('/signin')
  await page.getByLabel('Email address').fill(`missing-${Date.now()}@e2e.kalike.test`)
  await page.getByLabel('Password',{exact:true}).fill('incorrect-password-2026')
  for(let attempt=0;attempt<2;attempt+=1){
    await page.getByRole('button',{name:/Sign In/}).click()
    await expect(page.getByText('Email or password is incorrect.')).toBeVisible()
  }
  await page.getByRole('button',{name:/Sign In/}).click()
  await expect(page.getByText(/Too many sign-in attempts\. Please try again in about \d+ second/)).toBeVisible()
  await page.getByLabel('Email address').fill('corrected@example.test')
  await expect(page.getByText(/Too many sign-in attempts/)).toHaveCount(0)
})

test('a failed logout request keeps the session active until the server confirms sign-out',async({page})=>{
  const email=await signUp(page)
  await page.goto('/app/settings')
  await page.locator('.settings-signout-card').getByRole('button',{name:'Sign out',exact:true}).click()
  await page.route('**/api/v1/auth/logout',async(route)=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'TEMPORARY_FAILURE',message:'Sign-out service unavailable.'}})}))
  await page.getByRole('dialog').getByRole('button',{name:'Sign out'}).click()
  await expect(page.getByRole('dialog').getByText('Sign-out service unavailable.')).toBeVisible()
  await expect(page).toHaveURL(/\/app\/settings$/)
  await expect(page.getByText(email)).toBeVisible()
  await page.unroute('**/api/v1/auth/logout')
  await page.getByRole('dialog').getByRole('button',{name:'Sign out'}).click()
  await expect(page).toHaveURL(/\/signin$/)
})

test('profile updates and private PDF upload, download and delete reach the API',async({page})=>{
  await signUp(page)
  await page.goto('/app/account')
  await expect(page.getByRole('heading',{name:'My profile'})).toBeVisible()
  await page.getByRole('button',{name:'Edit Profile'}).click()
  await page.locator('input[name="headline"]').fill('Computer science student')
  await page.locator('textarea[name="about"]').fill('I am interested in building accessible web applications.')
  await page.getByRole('button',{name:'Save section'}).click()
  await expect(page.getByText('Changes saved to your account.')).toBeVisible()
  await expect(page.getByRole('button',{name:'Save section'})).toBeVisible()

  await page.getByRole('button',{name:/College & education/}).click()
  await page.locator('input[name="college"]').fill('Karnataka University')
  await page.locator('input[name="degree"]').fill('BSc Computer Science')
  await page.locator('input[name="branch"]').fill('Computer Science')
  await page.locator('input[name="graduationYear"]').fill('2027')
  await page.locator('input[name="district"]').fill('Mysuru')
  await page.getByRole('button',{name:'Save section'}).click()
  await expect(page.getByText('Changes saved to your account.')).toBeVisible()
  await expect(page.getByRole('button',{name:'Save section'})).toBeVisible()

  await page.getByRole('button',{name:'Skills',exact:false}).click()
  await page.locator('textarea[name="skills"]').fill('JavaScript, SQL, Accessibility')
  await page.getByRole('button',{name:'Save section'}).click()
  await expect(page.getByText('Changes saved to your account.')).toBeVisible()
  await expect(page.getByRole('button',{name:'Save section'})).toBeVisible()

  await page.getByRole('button',{name:'Resume',exact:false}).click()
  const upload=page.locator('input[type=file]')
  await upload.setInputFiles({name:'resume.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7\\nKALIKE private test resume\\n')})
  await expect(page.getByText('Resume uploaded securely to your account.')).toBeVisible()
  const downloadPromise=page.waitForEvent('download')
  await page.getByRole('button',{name:'Download resume'}).click()
  const downloaded=await downloadPromise
  expect(downloaded.suggestedFilename()).toBe('resume.pdf')
  const downloadedPath=await downloaded.path()
  expect(downloadedPath).not.toBeNull()
  if(downloadedPath){
    const downloadedBytes=await readFile(downloadedPath)
    expect(downloadedBytes.subarray(0,5).toString('ascii')).toBe('%PDF-')
    expect(downloadedBytes.length).toBeGreaterThan(20)
  }
  await page.getByRole('button',{name:'Delete resume'}).click()
  await expect(page.getByText('Resume deleted from your account.')).toBeVisible()
})
test('the seeded API catalog contains all 49 paths and shared topic progress persists across roadmaps',async({page})=>{
  await signUp(page)
  await page.goto('/app/roadmaps')
  await expect(page.getByText('Showing 49 of 49 roadmaps')).toBeVisible()
  await expect(page.locator('a.roadmap-card')).toHaveCount(49)
  await page.getByRole('tab',{name:/Skill roadmaps/}).click()
  await expect(page.getByRole('tab',{name:/Skill roadmaps/})).toContainText('28')
  await expect(page.locator('a.roadmap-card')).toHaveCount(28)
  await page.goto('/app/roadmaps/frontend-developer')
  await expect(page.getByLabel('Frontend Developer interactive roadmap')).toBeVisible()
  await page.getByTestId('rf__node-topic:javascript').getByRole('button',{name:'Open JavaScript'}).click()
  await page.getByLabel('JavaScript progress status').selectOption('completed')
  await expect(page.getByText('1 of 11 completed')).toBeVisible()
  await page.reload()
  await page.getByTestId('rf__node-topic:javascript').getByRole('button',{name:'Open JavaScript'}).click()
  await expect(page.getByLabel('JavaScript progress status')).toHaveValue('completed')
  await page.goto('/app/roadmaps/javascript')
  await page.getByTestId('rf__node-topic:javascript').getByRole('button',{name:'Open JavaScript'}).click()
  await expect(page.getByLabel('JavaScript progress status')).toHaveValue('completed')
  await page.goto('/app/roadmaps/full-stack-developer')
  await page.getByRole('button',{name:'Open Frontend Developer'}).click()
  await expect(page).toHaveURL(/\/app\/roadmaps\/frontend-developer$/)
})

test('focus timer floats across student pages and can be dragged or hidden',async({page})=>{
  await signUp(page)
  await page.goto('/app/study-planner')
  await page.getByRole('button',{name:'60 min'}).click()
  const start=page.getByRole('button',{name:'Start focus'})
  await expect(start).toBeEnabled()
  await start.click()

  const floatingTimer=page.getByRole('status',{name:/Focus session:/})
  await expect(floatingTimer).toBeVisible()
  await expect(floatingTimer).toContainText('60:00')

  const before=await floatingTimer.boundingBox()
  expect(before).not.toBeNull()
  await page.mouse.move(before!.x+before!.width/2,before!.y+before!.height/2)
  await page.mouse.down()
  await page.mouse.move(before!.x+before!.width/2-90,before!.y+before!.height/2+70,{steps:6})
  await page.mouse.up()
  await expect.poll(async()=>floatingTimer.boundingBox()).toMatchObject({
    x:expect.any(Number),
    y:expect.any(Number),
  })
  const after=await floatingTimer.boundingBox()
  expect(after).not.toBeNull()
  expect(Math.abs(after!.x-before!.x)+Math.abs(after!.y-before!.y)).toBeGreaterThan(40)

  await page.getByRole('navigation',{name:'Student navigation'}).getByRole('link',{name:'Roadmaps'}).click()
  await expect(page).toHaveURL(/\/app\/roadmaps$/)
  await expect(floatingTimer).toBeVisible()

  await floatingTimer.getByRole('button',{name:'Close floating focus timer'}).click()
  await expect(floatingTimer).toHaveCount(0)

  await page.getByRole('navigation',{name:'Student navigation'}).getByRole('link',{name:'Study Planner'}).click()
  await expect(page).toHaveURL(/study-planner$/)
  await expect(floatingTimer).toBeVisible()

  const mainTimer=page.getByRole('timer')
  await expect.poll(async()=>{
    const main=await mainTimer.innerText()
    const overlay=await floatingTimer.locator('.floating-focus-timer-time').innerText()
    return main===overlay
  }).toBe(true)
})
test('roadmap canvas supports zoom, pan and topic selection without moving nodes',async({page})=>{
  await signUp(page)
  await page.goto('/app/roadmaps/frontend-developer')
  const canvas=page.locator('.roadmap-canvas')
  const pane=canvas.locator('.react-flow__pane')
  const viewport=canvas.locator('.react-flow__viewport')
  await expect(canvas).toBeVisible()
  await expect(canvas.getByRole('button',{name:/zoom in/i})).toBeVisible()
  await expect(canvas.getByRole('button',{name:/zoom out/i})).toBeVisible()
  await expect(canvas.getByRole('button',{name:/fit view/i})).toBeVisible()

  const initialZoom=await viewport.evaluate((element)=>getComputedStyle(element).transform)
  await canvas.getByRole('button',{name:/zoom in/i}).click()
  await expect.poll(()=>viewport.evaluate((element)=>getComputedStyle(element).transform)).not.toBe(initialZoom)

  const zoomedTransform=await viewport.evaluate((element)=>getComputedStyle(element).transform)
  const paneBox=await pane.boundingBox()
  expect(paneBox).not.toBeNull()
  const startX=paneBox!.x+paneBox!.width*.52
  const startY=paneBox!.y+18
  await page.mouse.move(startX,startY)
  await page.mouse.down()
  await page.mouse.move(startX+90,startY+65,{steps:8})
  await page.mouse.up()
  await expect.poll(()=>viewport.evaluate((element)=>getComputedStyle(element).transform)).not.toBe(zoomedTransform)

  const pannedTransform=await viewport.evaluate((element)=>getComputedStyle(element).transform)
  await canvas.getByRole('button',{name:/fit view/i}).click()
  await expect.poll(()=>viewport.evaluate((element)=>getComputedStyle(element).transform)).not.toBe(pannedTransform)

  await canvas.getByTestId('rf__node-topic:javascript').getByRole('button',{name:'Open JavaScript'}).click()
  await expect(page.getByRole('complementary',{name:'JavaScript learning guide'})).toBeVisible()
})
test('careers and HR directories show only records returned by the API',async({page})=>{
  await signUp(page)
  await page.goto('/app/careers')
  await expect(page.getByRole('heading',{name:'No verified vacancies available'})).toBeVisible()
  await page.getByRole('textbox',{name:'Search jobs by title or company'}).fill('designer')
  await expect(page.getByRole('heading',{name:'No matching vacancies'})).toBeVisible()
  await page.goto('/app/hr-contacts')
  await expect(page.getByRole('heading',{name:'No verified contacts yet'})).toBeVisible()
  await page.getByLabel('Filter by company').fill('No Company')
  await expect(page.getByRole('heading',{name:'No matching contacts'})).toBeVisible()
})

test('employee referral name and company search filters public research profiles automatically',async({page})=>{
  await signUp(page)
  await page.goto('/app/employee-referrals')

  const searchFields=page.locator('.referral-filters input')
  const employeeName=page.getByRole('textbox',{name:'Employee Name'})
  const companyName=page.getByRole('textbox',{name:'Company Name'})
  const research=page.locator('.public-research-directory')
  const researchResults=research.locator('.referral-card')

  await expect(searchFields).toHaveCount(2)
  await expect(page.locator('.referral-filters select')).toHaveCount(0)
  await expect(page.getByRole('heading',{name:'Verified KALIKE contacts'})).toHaveCount(0)
  await expect(researchResults).toHaveCount(3)

  await employeeName.fill('Prince Malani')
  await expect(researchResults).toHaveCount(1)
  await expect(research.getByRole('heading',{name:'Prince Malani'})).toBeVisible()

  await employeeName.fill('Prince')
  await expect(researchResults).toHaveCount(2)

  await employeeName.fill('')
  await companyName.fill('deloitte')
  await expect(researchResults).toHaveCount(2)
  await expect(research.getByRole('heading',{name:'Maya Iyer'})).toBeVisible()

  await companyName.fill('Delo')
  await expect(researchResults).toHaveCount(2)

  await employeeName.fill('Prince')
  await expect(researchResults).toHaveCount(1)
  await expect(research.getByRole('heading',{name:'Prince Malani'})).toBeVisible()

  await employeeName.fill('')
  await companyName.fill('')
  await expect(researchResults).toHaveCount(3)
})

test('native Android KALIKE opens the email draft through its app handoff URL',async({page})=>{
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'userAgent',{configurable:true,get:()=> 'Mozilla/5.0 (Linux; Android 16; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 KALIKEAndroidApp/1.0'})
  })
  await signUp(page)
  await page.setViewportSize({width:390,height:844})
  await page.route('**/api/v1/employee-leads**',async(route)=>route.fulfill({
    status:200,
    contentType:'application/json',
    body:JSON.stringify({data:[
      {id:'public-email',name:'Meera Shah',company:'Northstar Labs',designation:'Product Designer',location:'Bengaluru',publicEmail:'meera.public@gmail.com',publicEmailSourceUrl:'https://meera.example/profile'},
      {id:'no-email',name:'LinkedIn Only',company:'No Email Co',designation:'Engineer',location:'Mysuru',linkedinUrl:'https://www.linkedin.com/in/no-email',publicEmail:''},
      {id:'invalid-email',name:'Invalid Email',company:'Invalid Co',designation:'Engineer',location:'Mysuru',linkedinUrl:'https://www.linkedin.com/in/invalid-email',publicEmail:'bad-address'},
    ],meta:{page:1,limit:12,total:1,pages:1}}),
  }))
  await page.goto('/app/employee-referrals')
  const researchDirectory=page.locator('.public-research-directory')
  await expect(researchDirectory.getByRole('heading',{name:'Meera Shah'})).toBeVisible()
  await expect(researchDirectory.getByRole('heading',{name:'LinkedIn Only'})).toHaveCount(0)
  await expect(researchDirectory.getByRole('heading',{name:'Invalid Email'})).toHaveCount(0)
  await page.getByLabel('Target role for your message draft').fill('Frontend Engineer')
  const draftLink=researchDirectory.getByRole('link',{name:'Draft a message to Meera Shah'})
  const draftHref=await draftLink.getAttribute('href')
  expect(draftHref?.startsWith('kalike-email://draft?')).toBe(true)
  const params=new URL(draftHref!).searchParams
  expect(params.get('to')).toBe('meera.public@gmail.com')
  expect(params.get('subject')).toContain('Frontend Engineer')
  expect(params.get('body')).toContain('[Your Name]')
  expect(params.get('body')).toContain('[Your Skills]')
})
test('website Draft Message opens a prefilled Gmail compose page in a new tab',async({page})=>{
  await signUp(page)
  await page.context().route('https://mail.google.com/**',async(route)=>route.fulfill({
    status:200,
    contentType:'text/html',
    body:'<!doctype html><html><head><title>Gmail compose test</title></head><body>Compose route reached</body></html>',
  }))
  await page.route('**/api/v1/employee-leads**',async(route)=>route.fulfill({
    status:200,
    contentType:'application/json',
    body:JSON.stringify({data:[
      {id:'public-email',name:'Meera Shah',company:'Northstar Labs',designation:'Product Designer',location:'Bengaluru',publicEmail:'meera.public@gmail.com',publicEmailSourceUrl:'https://meera.example/profile'},
    ],meta:{page:1,limit:12,total:1,pages:1}}),
  }))
  await page.goto('/app/employee-referrals')
  const researchDirectory=page.locator('.public-research-directory')
  await expect(researchDirectory.getByRole('heading',{name:'Meera Shah'})).toBeVisible()
  await page.getByLabel('Target role for your message draft').fill('Frontend Engineer')
  const draftLink=researchDirectory.getByRole('link',{name:'Draft a message to Meera Shah'})
  const draftHref=await draftLink.getAttribute('href')
  expect(draftHref).not.toBeNull()
  const composeUrl=new URL(draftHref!)
  expect(composeUrl.origin+composeUrl.pathname).toBe('https://mail.google.com/mail/')
  expect(composeUrl.searchParams.get('to')).toBe('meera.public@gmail.com')
  expect(composeUrl.searchParams.get('su')).toContain('Frontend Engineer')
  expect(composeUrl.searchParams.get('body')).toContain('[Your Name]')
  expect(composeUrl.searchParams.get('body')).toContain('[Your Skills]')
  await expect(draftLink).toHaveAttribute('target','_blank')
  await expect(draftLink).toHaveAttribute('rel','noopener noreferrer')

  const [popup]=await Promise.all([page.waitForEvent('popup'),draftLink.click()])
  await expect(popup).toHaveURL(draftHref!)
  await expect(popup).toHaveTitle('Gmail compose test')
})

test('admin job management publishes, searches, edits and deletes database records',async({page,browser})=>{
  await signInAdmin(page)
  await page.getByRole('link',{name:'Job Management',exact:true}).click()
  await expect(page.getByRole('heading',{name:'No job records yet'})).toBeVisible()
  await page.getByRole('button',{name:'Add job',exact:true}).click()
  const dialog=page.getByRole('dialog')
  await dialog.getByLabel('Company').fill('Northstar Labs')
  await dialog.getByLabel('Job title').fill('Frontend Engineer')
  await dialog.getByLabel('District').fill('Bengaluru Urban')
  await dialog.getByLabel('City').fill('Bengaluru')
  await dialog.getByLabel('Industry').fill('Technology')
  await dialog.getByLabel('Experience').selectOption('Fresher')
  await dialog.getByLabel('Employment type').selectOption('Full-time')
  await dialog.getByLabel('Job description').fill('Build accessible product experiences with the frontend team.')
  await dialog.getByLabel('Eligibility (optional)').fill('New graduates may apply.')
  await dialog.getByLabel('Required skills (comma separated)').fill('JavaScript, React')
  await dialog.getByLabel('Original application URL').fill('https://example.test/jobs/frontend-engineer')
  await dialog.getByRole('textbox',{name:'Source URL',exact:true}).fill('https://example.test/jobs/frontend-engineer')
  await dialog.getByLabel('Posting and details verified').check()
  await dialog.getByLabel('Publish to student careers page').check()
  await dialog.getByRole('button',{name:'Add job',exact:true}).click()
  await expect(page.getByRole('heading',{name:'Frontend Engineer'})).toBeVisible()

  const studentContext=await browser.newContext()
  const studentPage=await studentContext.newPage()
  await signUp(studentPage)
  await studentPage.goto('/app/careers')
  await expect(studentPage.getByRole('heading',{name:'Frontend Engineer'})).toBeVisible()
  await expect(studentPage.getByRole('link',{name:/Apply now/})).toHaveAttribute('href','https://example.test/jobs/frontend-engineer')
  await studentPage.getByLabel('Search jobs by title or company').fill('Northstar')
  await expect(studentPage.getByRole('heading',{name:'Frontend Engineer'})).toBeVisible()
  await studentContext.close()

  await page.getByRole('button',{name:'Edit Frontend Engineer'}).click()
  await page.getByRole('dialog').getByLabel('Job title').fill('Frontend Developer')
  await page.getByRole('dialog').getByRole('button',{name:'Save changes'}).click()
  await expect(page.getByRole('heading',{name:'Frontend Developer'})).toBeVisible()
  await page.getByRole('button',{name:'Delete Frontend Developer'}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Delete record'}).click()
  await expect(page.getByRole('heading',{name:'No job records yet'})).toBeVisible()
})

test('admin HR management publishes verified contacts and supports search, edit and delete',async({page,browser})=>{
  await signInAdmin(page)
  await page.getByRole('link',{name:'HR Contact Management',exact:true}).click()
  await expect(page.getByRole('heading',{name:'No HR contact records yet'})).toBeVisible()
  await page.getByRole('button',{name:'Add contact'}).first().click()
  const dialog=page.getByRole('dialog')
  await dialog.getByLabel('HR name').fill('Nisha Kumar')
  await dialog.getByLabel('Company name').fill('Northstar Labs')
  await dialog.getByLabel('Verified professional email').fill('nisha@northstar.example')
  await dialog.getByLabel('District (optional)').fill('Bengaluru Urban')
  await dialog.getByLabel('Public verification source URL').fill('https://northstar.example/company/team')
  await dialog.getByLabel('Professional contact details verified against this source').check()
  await dialog.getByRole('button',{name:'Add contact'}).click()
  await expect(page.getByText('nisha@northstar.example')).toBeVisible()

  const studentContext=await browser.newContext()
  const studentPage=await studentContext.newPage()
  await signUp(studentPage)
  await studentPage.goto('/app/hr-contacts')
  await expect(studentPage.getByRole('cell',{name:'Nisha Kumar'})).toBeVisible()
  await studentPage.getByLabel('Search HR contacts').fill('Northstar')
  await expect(studentPage.getByRole('cell',{name:'nisha@northstar.example'})).toBeVisible()
  await studentContext.close()

  await page.getByRole('button',{name:'Edit Nisha Kumar'}).click()
  await page.getByRole('dialog').getByLabel('HR name').fill('Nisha K.')
  await page.getByRole('dialog').getByRole('button',{name:'Save changes'}).click()
  await expect(page.getByText('Nisha K.')).toBeVisible()
  await page.getByRole('button',{name:'Delete Nisha K.'}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Delete record'}).click()
  await expect(page.getByRole('heading',{name:'No HR contact records yet'})).toBeVisible()
})

test('contact form stays honest, and public navigation remains usable on mobile',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.goto('/')
  await page.getByRole('button',{name:'Open menu'}).click()
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'About'}).click()
  await expect(page).toHaveURL(/\/about$/)
  await page.goto('/contact')
  await page.getByRole('button',{name:'Send message'}).click()
  await expect(page.getByText('Please add a little more detail (at least 10 characters).')).toBeVisible()
  await page.getByLabel('Your name').fill('Asha Rao')
  await page.getByLabel('Email address').fill('asha@example.test')
  await page.getByLabel('Subject').fill('Roadmap question')
  await page.getByLabel('Message').fill('I have a question about the frontend roadmap.')
  await page.getByRole('button',{name:'Send message'}).click()
  await expect(page.getByText('Contact message delivery is temporarily unavailable. Please try again later.')).toBeVisible()
  await signUp(page)
  await page.getByRole('button',{name:'Open navigation'}).click()
  await page.getByRole('navigation',{name:'Student navigation'}).getByRole('link',{name:'Careers'}).click()
  await expect(page).toHaveURL(/\/app\/careers$/)
  await expect(page.getByRole('button',{name:'Open navigation'})).toBeVisible()
})

test('admin navigation drawer is reachable and closes after navigation on mobile',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await signInAdmin(page)
  const menu=page.getByRole('button',{name:'Open navigation'})
  await expect(menu).toBeVisible()
  const bounds=await menu.boundingBox()
  expect(bounds).not.toBeNull()
  expect(bounds!.width).toBeGreaterThanOrEqual(44)
  expect(bounds!.height).toBeGreaterThanOrEqual(44)

  await menu.click()
  await expect(page.getByRole('button',{name:'Close navigation'})).toHaveAttribute('aria-expanded','true')
  const navigation=page.getByRole('navigation',{name:'Admin navigation'})
  await navigation.getByRole('link',{name:'Job Management'}).click()
  await expect(page).toHaveURL(new RegExp('/admin/jobs$'))
  await expect(page.getByRole('button',{name:'Open navigation'})).toHaveAttribute('aria-expanded','false')

  await page.getByRole('button',{name:'Open navigation'}).click()
  await page.getByRole('link',{name:'Public website'}).click()
  await expect(page).toHaveURL('/')
})

test('student workspace routes stay within a narrow mobile viewport',async({page})=>{
  await page.setViewportSize({width:360,height:800})
  await signUp(page)
  const routes=['/app/my-learning','/app/study-planner','/app/roadmaps','/app/roadmaps/frontend-developer','/app/careers','/app/hr-contacts','/app/employee-referrals','/app/account','/app/settings']
  for(const route of routes){
    await page.goto(route)
    await expect(page.locator('main').last()).toBeVisible()
    const dimensions=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,content:document.documentElement.scrollWidth}))
    expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport+1)
  }
})

test('roadmap zoom controls meet mobile touch target sizing',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await signUp(page)
  await page.goto('/app/roadmaps/frontend-developer')
  const controls=page.locator('.roadmap-canvas .react-flow__controls-button')
  await expect(controls.first()).toBeVisible()
  const count=await controls.count()
  expect(count).toBeGreaterThanOrEqual(3)
  for(let index=0;index<count;index+=1){
    const bounds=await controls.nth(index).boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds!.width).toBeGreaterThanOrEqual(44)
    expect(bounds!.height).toBeGreaterThanOrEqual(44)
  }
})

test('opening and closing a roadmap topic preserves the learner viewport',async({page})=>{
  await signUp(page)
  await page.goto('/app/roadmaps/frontend-developer')
  const canvas=page.locator('.roadmap-canvas')
  const viewport=canvas.locator('.react-flow__viewport')
  const zoomIn=canvas.getByRole('button',{name:/zoom in/i})
  const initial=await viewport.evaluate(element=>getComputedStyle(element).transform)
  await zoomIn.click()
  const zoomed=await viewport.evaluate(element=>getComputedStyle(element).transform)
  expect(zoomed).not.toBe(initial)

  await canvas.getByTestId('rf__node-topic:javascript').getByRole('button',{name:'Open JavaScript'}).click()
  await expect(page.getByRole('complementary',{name:'JavaScript learning guide'})).toBeVisible()
  await expect.poll(()=>viewport.evaluate(element=>getComputedStyle(element).transform)).toBe(zoomed)

  await page.getByRole('button',{name:'Close topic details'}).click()
  await expect(page.getByRole('complementary',{name:'JavaScript learning guide'})).toHaveCount(0)
  await expect.poll(()=>viewport.evaluate(element=>getComputedStyle(element).transform)).toBe(zoomed)
})

test('skill roadmap detail is prefetched when its card receives user intent',async({page})=>{
  await signUp(page)
  await page.goto('/app/roadmaps')
  const card=page.locator('a.roadmap-card[href="/app/roadmaps/javascript"]')
  await expect(card).toBeVisible()
  const detailRequest=page.waitForRequest(request=>request.url().includes('/api/v1/roadmaps/javascript'))
  await card.hover()
  await detailRequest
  await expect(card).toHaveAttribute('href','/app/roadmaps/javascript')
})
