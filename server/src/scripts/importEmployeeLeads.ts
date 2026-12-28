import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { readFileSync } from 'node:fs'
import { AuditLog } from '../models/AuditLog.js'
import { EmployeeLead } from '../models/EmployeeLead.js'
import { User } from '../models/User.js'

const args=process.argv.slice(2)
const confirmed=args.includes('--confirm-atlas-import')
const workbookPaths=args.filter((arg)=>!arg.startsWith('--'))

function safeReason(error:unknown):string{
  return error instanceof Error?error.name:'UnknownError'
}

function safeMongoCode(error:unknown):{code?:number;codeName?:string;labels?:string[]}{
  if(!error||typeof error!=='object')return {}
  const details=error as {code?:unknown;codeName?:unknown;errorLabels?:unknown}
  return {
    ...(typeof details.code==='number'?{code:details.code}:{}),
    ...(typeof details.codeName==='string'?{codeName:details.codeName}:{}),
    ...(Array.isArray(details.errorLabels)?{labels:details.errorLabels.filter((item):item is string=>typeof item==='string')}:{}),
  }
}

function hasStringPartialFilter(index:{partialFilterExpression?:unknown}|undefined,field:string):boolean{
  const expression=index?.partialFilterExpression
  if(!expression||typeof expression!=='object')return false
  const predicate=(expression as Record<string,unknown>)[field]
  return Boolean(predicate&&typeof predicate==='object'&&(predicate as Record<string,unknown>).$type==='string')
}

async function ensureUniqueLeadIndex(field:'normalizedLinkedInUrl'|'normalizedNameCompany',partialString:boolean){
  const indexName=`${field}_1`
  const indexes=await EmployeeLead.collection.indexes()
  const existing=indexes.find((index)=>index.name===indexName)
  if(existing?.unique===true&&(!partialString||hasStringPartialFilter(existing,field)))return

  const duplicateValues=await EmployeeLead.collection.aggregate([
    {$match:partialString?{[field]:{$type:'string'}}:{}},
    {$group:{_id:`$${field}`,count:{$sum:1}}},
    {$match:{count:{$gt:1}}},
    {$limit:1},
  ]).toArray()
  if(duplicateValues.length)throw new Error(`Cannot create the unique ${field} index while duplicate values exist.`)

  if(existing)await EmployeeLead.collection.dropIndex(indexName)
  await EmployeeLead.collection.createIndex({[field]:1},{
    name:indexName,
    unique:true,
    ...(partialString?{partialFilterExpression:{[field]:{$type:'string'}}}:{}),
  })
}

async function main(){
  if(!confirmed)throw new Error('Pass --confirm-atlas-import to enable the explicitly approved EmployeeLead import.')
  if(workbookPaths.length<1||workbookPaths.length>2)throw new Error('Provide the Batch 2 .xlsx path, optionally with the Batch 1 workbook.')

  dotenv.config({path:'.env',override:true})
  const uri=process.env.MONGODB_URI
  if(!uri)throw new Error('MONGODB_URI is not configured.')
  const parsedUri=new URL(uri)
  if(!['mongodb:','mongodb+srv:'].includes(parsedUri.protocol)||!parsedUri.hostname.toLowerCase().endsWith('.mongodb.net')){
    throw new Error('Refusing import because the configured MongoDB host is not Atlas.')
  }

  const [{prepareImport},files]=await Promise.all([
    import('../routes/employeeLeads.routes.js'),
    Promise.resolve(workbookPaths.map((path)=>readFileSync(path))),
  ])
  await mongoose.connect(uri,{
    dbName:'kalike',
    autoIndex:false,
    serverSelectionTimeoutMS:15_000,
    appName:'KALIKE approved employee lead import',
  })
  if(mongoose.connection.name!=='kalike')throw new Error('Connected database did not match the expected application database.')
  await ensureUniqueLeadIndex('normalizedLinkedInUrl',true)
  await ensureUniqueLeadIndex('normalizedNameCompany',false)
  await EmployeeLead.createIndexes()

  const admin=await User.findOne({role:'admin',disabled:false}).select('_id').lean()
  if(!admin)throw new Error('No enabled administrator exists for employee-lead audit fields.')
  const plan=await prepareImport(files,true)

  let imported=0
  let duplicate=plan.summary.duplicate
  let manualReview=plan.summary.manualReview-plan.ready.length
  for(const record of plan.ready){
    try{
      const result=await EmployeeLead.updateOne(
        {sourceLeadId:record.sourceLeadId},
        {$setOnInsert:{
        ...record,
        leadStatus:'research_lead',
        employmentVerificationStatus:'pending',
        confirmedCompany:'',
        confirmedDesignation:'',
        verificationDate:null,
        confirmedTotalExperience:null,
        confirmedCompanyExperience:null,
        professionalEmail:undefined,
        normalizedProfessionalEmail:undefined,
        emailProvidedByEmployee:false,
        emailConfirmed:false,
        consentStatus:'not_obtained',
        consentConfirmedAt:null,
        consentConfirmedBy:null,
        referralAvailability:'unknown',
        studentVisible:true,
        promotedReferralId:null,
        createdBy:admin._id,
        updatedBy:admin._id,
        }},
        {upsert:true},
      )
      if(result.upsertedCount)imported++
      else duplicate++
    }catch(error){
      const details=error as {code?:number;keyPattern?:Record<string,unknown>}
      if(details.code===11000){
        if(details.keyPattern?.normalizedNameCompany)manualReview++
        else duplicate++
        continue
      }
      throw error
    }
  }

  manualReview+=imported
  await AuditLog.create({
    actorId:admin._id,
    action:'employeeLead.import',
    resourceType:'employeeLead',
    resourceId:'bulk-import',
    metadata:{
      totalExamined:plan.summary.totalExamined,
      imported,
      duplicate,
      invalid:plan.summary.invalid,
      manualReview,
      researchBatches:plan.workbooks.map((workbook)=>workbook.batch),
    },
    ipAddress:'import-script',
    userAgent:'KALIKE employee lead import script',
  })
  console.log(JSON.stringify({
    database:'kalike',
    collection:EmployeeLead.collection.collectionName,
    mode:'import',
    totalExamined:plan.summary.totalExamined,
    imported,
    duplicatesSkipped:duplicate,
    invalid:plan.summary.invalid,
    manualReview,
    batches:plan.workbooks.map((workbook)=>({batch:workbook.batch,valid:workbook.valid,invalid:workbook.invalid})),
    studentDirectoryProfilesPublished:imported,
    employeeReferralRecordsChanged:0,
  }))
}

main()
  .catch((error:unknown)=>{
    console.error(JSON.stringify({importFailed:true,reason:safeReason(error),...safeMongoCode(error),message:'Import did not complete successfully; check the EmployeeLead collection before retrying.'}))
    process.exitCode=1
  })
  .finally(async()=>{await mongoose.disconnect()})
