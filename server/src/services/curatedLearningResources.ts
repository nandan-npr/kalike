export type CuratedLearningResource={kind:'documentation'|'youtube'|'tutorial';label:string;url:string}
const video=(id:string,label:string):CuratedLearningResource=>({kind:'youtube',label,url:`https://www.youtube.com/watch?v=${id}`})
const doc=(label:string,url:string):CuratedLearningResource=>({kind:'documentation',label,url})
const tutorial=(label:string,url:string):CuratedLearningResource=>({kind:'tutorial',label,url})

const curated:Record<string,CuratedLearningResource[]>={

 // Core programming and web foundations
 html:[video('kUMe1FH4CHE','Learn HTML — Full Tutorial for Beginners · Dave Gray / freeCodeCamp')],
 css:[video('ieTHC78giGQ','CSS Tutorial — Complete Beginner Course · freeCodeCamp')],
 javascript:[video('jS4aFq5-91M','JavaScript Programming — Full Course · Per Borgen')],
 typescript:[video('ZvZ7gvcmPmI','Learn TypeScript — Crash Course for Beginners · freeCodeCamp')],
 react:[video('x4rFhThSX04','Learn React JS — Full Beginner Tutorial & Practice Projects · freeCodeCamp')],
 angular:[video('3qBXWUpoPHo','Angular — Full Course for Beginners · freeCodeCamp')],
 vue:[video('Kt2E8nblvXU','Vue.js — Beginner Course with Projects')],
 node:[video('f2EqECiTBL8','Node.js & Express — Full Backend Course · Dave Gray')],
 express:[video('f2EqECiTBL8','Express.js — Routing, Middleware and REST APIs · Dave Gray')],
 python:[video('ygXn5nV5qFc','Python for Beginners — Hands-on Full Course · freeCodeCamp')],
 java:[video('A74TOX803D0','Java Programming for Beginners — Full Course · freeCodeCamp')],
 csharp:[video('GhQdlIFylQ8','C# Tutorial — Full Course for Beginners · freeCodeCamp')],
 php:[video('OK_JCtrrv-c','PHP Programming — Full Course for Beginners')],
 sql:[video('HXV3zeQKqGY','SQL Tutorial — Full Database Course for Beginners · freeCodeCamp')],
 postgresql:[video('qw--VYLpxG4','PostgreSQL Tutorial — Full Course for Beginners · freeCodeCamp')],
 mysql:[video('DwFu-cqVm7E','MySQL — Full Course with Practical Examples · CodeWithVivek')],
 mongodb:[video('rOjFGCFEOIM','MongoDB — Full Course for Beginners')],
 git:[video('zTjRZNkhiEU','Learn Git — Full Course for Beginners · freeCodeCamp')],
 github:[video('zTjRZNkhiEU','Git & GitHub — Full Course, Branches and Pull Requests · freeCodeCamp')],
 'rest-apis':[video('WXsD0ZgxjRw','APIs for Beginners — Full Course and Practical Tutorial · freeCodeCamp')],
 graphql:[video('N78yJmkWjSU','GraphQL — Full Course from Beginner to Pro')],
 linux:[video('iwolPf6kN-k','Linux Command Line — Full Course for Beginners · Kunal Kushwaha')],
 docker:[video('3c-iBn73dDE','Docker Tutorial for Beginners — Full Course · TechWorld with Nana')],
 kubernetes:[video('X48VuDVv0do','Kubernetes Tutorial for Beginners — Full Course · TechWorld with Nana')],
 aws:[video('NhDYbskXRgc','AWS Cloud Practitioner — Full Course · freeCodeCamp')],
 azure:[video('5abffC-K40c','Microsoft Azure Fundamentals (AZ-900) — Full Course')],
 dsa:[video('8hly31xKli0','Data Structures & Algorithms — Full Course for Beginners')],
 playwright:[video('mF9hS9hvej8','Playwright with TypeScript — Getting Started · Automation Step by Step')],
 accessibility:[video('kUMe1FH4CHE','Semantic HTML and Accessible Page Structure · HTML Beginner Course')],
 'responsive-design':[video('ieTHC78giGQ','CSS Layout Foundations — Flexbox, Grid and Responsive Styling')],
 'frontend-testing':[video('mF9hS9hvej8','Playwright with TypeScript — Create and Run Your First Tests')],
 'frontend-project':[video('x4rFhThSX04','React — Full Beginner Tutorial with Practice Projects · freeCodeCamp')],
 'api-design':[video('WXsD0ZgxjRw','API Design Foundations — HTTP, REST and Practical API Use · freeCodeCamp')],
 'auth-security':[video('R-4_DbV1Su4','API Security Fundamentals — Course for Beginners · freeCodeCamp')],
 'backend-testing':[video('f2EqECiTBL8','Node.js & Express — Build and Test Backend APIs')],
 'backend-project':[video('f2EqECiTBL8','Node.js & Express — Build a Backend API Project')],
 'fullstack-integration':[video('-42K44A1oMA','Build a Full-Stack MERN Application — Practical Project')],
 'fullstack-project':[video('-42K44A1oMA','Build a Full-Stack MERN Application — End-to-End Project')],
 'java-ecosystem':[video('vtPkZShrvXQ','Spring Boot — Beginner Course · Amigoscode')],
 'python-ecosystem':[video('iukOehU5aF4','FastAPI — Full Course for Beginners · Corey Schafer')],
 'mobile-foundations':[video('VPvVD8t02U8','Flutter — Complete Cross-Platform App Development Course · freeCodeCamp')],
 'devops-foundations':[video('3c-iBn73dDE','Docker and Container Fundamentals — Full Beginner Course')],
 'data-analysis':[video('FwjaHCVNBWA','Power BI for Data Analytics — Full Course for Beginners · Luke Barousse')],
 'machine-learning':[video('i_LwzRVP7bg','Machine Learning for Everybody — Full Course · freeCodeCamp')],
 'security-foundations':[video('ug8W0sFiVJo','Hands-on Cybersecurity and Ethical Hacking — Beginner Course · freeCodeCamp')],
 'qa-foundations':[video('mF9hS9hvej8','Playwright with TypeScript — Getting Started and First Test')],
 'design-foundations':[video('WqWldGvZdNw','Learn Complete Figma in 3 Hours — Full Course for Beginners 2026 · Saurabh Saini')],

 // Career-roadmap topics that previously pointed to broad search pages
 'kotlin-foundations':[
  video('EExSSotojVI','Learn Kotlin Programming — Full Course for Beginners · freeCodeCamp'),
  doc('Kotlin language documentation','https://kotlinlang.org/docs/home.html'),
  tutorial('Kotlin Tour — interactive guided lessons','https://kotlinlang.org/docs/kotlin-tour-welcome.html'),
 ],
 'mobile-project':[
  video('VPvVD8t02U8','Flutter — Build and Release a Cross-Platform Notes App · freeCodeCamp'),
  doc('Flutter documentation','https://docs.flutter.dev/'),
  tutorial('Flutter codelabs — build working app features','https://docs.flutter.dev/codelabs'),
 ],
 'swift-foundations':[
  video('8Xg7E9shq0U','Swift Programming — Full Course for Beginners · freeCodeCamp'),
  doc('The Swift Programming Language','https://docs.swift.org/swift-book/documentation/the-swift-programming-language/'),
  tutorial('Apple Develop in Swift tutorials','https://developer.apple.com/tutorials/develop-in-swift'),
 ],
 'dart-foundations':[
  video('Ej_Pcr4uC2Q','Dart Programming — Full Course for Beginners · freeCodeCamp'),
  doc('Dart language documentation','https://dart.dev/language'),
  tutorial('Dart codelabs — guided exercises','https://dart.dev/codelabs'),
 ],
 observability:[
  video('vf5MJLoXUG0','Grafana, Prometheus and Observability — Beginner Tutorial (2026)'),
  doc('OpenTelemetry documentation','https://opentelemetry.io/docs/'),
  tutorial('Grafana tutorials — dashboards, metrics and monitoring','https://grafana.com/tutorials/'),
 ],
 'devops-project':[
  video('3c-iBn73dDE','Docker — Containerize and Run a Practical Application · TechWorld with Nana'),
  doc('GitHub Actions documentation','https://docs.github.com/en/actions'),
  tutorial('GitHub Actions quickstart — create a CI workflow','https://docs.github.com/en/actions/get-started/quickstart'),
 ],
 'network-foundations':[
  video('3rfLhqRrBn0','Computer Networks — Animated Full Course for Beginners (2026)'),
  doc('Cloudflare Learning — computer networking fundamentals','https://www.cloudflare.com/learning/network-layer/what-is-a-computer-network/'),
  tutorial('Cisco Networking Basics learning course','https://skillsforall.com/course/networking-basics?courseLang=en-US'),
 ],
 'cloud-project':[
  video('NhDYbskXRgc','AWS Cloud Practitioner — Cloud Services and Deployment Foundations'),
  doc('AWS Well-Architected Framework','https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html'),
  tutorial('AWS hands-on tutorials and projects','https://aws.amazon.com/getting-started/hands-on/'),
 ],
 'data-visualization':[
  video('FwjaHCVNBWA','Power BI for Data Analytics — Full Course with Dashboard Projects · Luke Barousse'),
  doc('Microsoft Power BI documentation','https://learn.microsoft.com/en-us/power-bi/fundamentals/'),
  tutorial('Microsoft Learn — Power BI guided learning','https://learn.microsoft.com/en-us/training/powerplatform/power-bi/'),
 ],
 'analytics-project':[
  video('FwjaHCVNBWA','Power BI for Data Analytics — Build Two Dashboards · Luke Barousse'),
  doc('Pandas data analysis tutorials','https://pandas.pydata.org/docs/getting_started/intro_tutorials/'),
  tutorial('Kaggle Learn — hands-on data visualization','https://www.kaggle.com/learn/data-visualization'),
 ],
 'data-engineering':[
  video('PHsC_t0j1dU','Data Engineering — Full Beginner Course and Practical Pipeline Project'),
  doc('dbt documentation — data transformation workflows','https://docs.getdbt.com/docs/introduction'),
  tutorial('Data Engineering Zoomcamp — free hands-on curriculum','https://github.com/DataTalksClub/data-engineering-zoomcamp'),
 ],
 'data-project':[
  video('PHsC_t0j1dU','Data Engineering — Build a Practical Data Pipeline'),
  doc('DataTalksClub Data Engineering Zoomcamp','https://github.com/DataTalksClub/data-engineering-zoomcamp'),
  tutorial('Pandas getting-started tutorials','https://pandas.pydata.org/docs/getting_started/intro_tutorials/'),
 ],
 'ml-ops':[
  video('3c-iBn73dDE','Docker — Containers and Reproducible Deployments · TechWorld with Nana'),
  doc('Made With ML — MLOps documentation and guides','https://madewithml.com/'),
  tutorial('MLflow documentation — track and package ML runs','https://mlflow.org/docs/latest/index.html'),
 ],
 'ml-project':[
  video('i_LwzRVP7bg','Machine Learning for Everybody — Full Course · freeCodeCamp'),
  doc('Scikit-learn user guide','https://scikit-learn.org/stable/user_guide.html'),
  tutorial('Scikit-learn practical examples and exercises','https://scikit-learn.org/stable/auto_examples/index.html'),
 ],
 'security-project':[
  video('R-4_DbV1Su4','API Security Fundamentals — Practical Threats and Defenses · freeCodeCamp'),
  doc('OWASP Web Security Testing Guide','https://owasp.org/www-project-web-security-testing-guide/'),
  tutorial('OWASP Juice Shop — intentionally vulnerable practice app','https://owasp.org/www-project-juice-shop/'),
 ],
 'qa-project':[
  video('mF9hS9hvej8','Playwright with TypeScript — Create a Working Browser Test'),
  doc('Playwright test documentation','https://playwright.dev/docs/intro'),
  tutorial('Playwright test introduction — write a first test','https://playwright.dev/docs/test-intro'),
 ],
 'design-systems':[
  video('WqWldGvZdNw','Figma 2026 — Auto Layout, Components, Variables and Responsive Design'),
  doc('Material Design 3 guidelines','https://m3.material.io/'),
  tutorial('Figma community resources and reusable design files','https://www.figma.com/community'),
 ],
 'design-project':[
  video('WqWldGvZdNw','Figma 2026 — Design, Prototype and Share a Responsive Interface'),
  doc('Figma resource library','https://www.figma.com/resource-library/'),
  tutorial('Figma community — practice with real design files','https://www.figma.com/community'),
 ],
}

function isGenericSearchUrl(url:string):boolean{
 const normalized=url.toLowerCase()
 return normalized.includes('youtube.com/results?')||normalized.includes('youtube.com/results/')||normalized.includes('google.com/search?')
}

export function getCuratedTopicResources(canonicalId:string,stored:readonly CuratedLearningResource[]=[]):CuratedLearningResource[]{
 const selected=curated[canonicalId]??[]
 const selectedKinds=new Set(selected.map((item)=>item.kind))
 const usableStored=stored.filter((item)=>!isGenericSearchUrl(item.url))
 const documentation=selected.filter((item)=>item.kind==='documentation')
 const youtube=selected.filter((item)=>item.kind==='youtube')
 const tutorials=selected.filter((item)=>item.kind==='tutorial')
 const fallbackDocs=usableStored.filter((item)=>item.kind==='documentation'&&!selectedKinds.has('documentation'))
 const fallbackVideos=usableStored.filter((item)=>item.kind==='youtube'&&!selectedKinds.has('youtube'))
 const fallbackTutorials=usableStored.filter((item)=>item.kind==='tutorial'&&!selectedKinds.has('tutorial'))
 return [
  ...(documentation.length?documentation:fallbackDocs),
  ...(youtube.length?youtube:fallbackVideos.slice(0,1)),
  ...(tutorials.length?tutorials:fallbackTutorials),
 ]
}
