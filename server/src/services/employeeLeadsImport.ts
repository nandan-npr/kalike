import * as yauzl from 'yauzl'
import { SaxesParser } from 'saxes'
import { z } from 'zod'
import { HttpError } from '../http/errors.js'

export type EmployeeLeadBatch='batch_1'|'batch_2'

export type ImportedEmployeeLead={
  sourceLeadId:string
  name:string
  company:string
  companySegment:string
  designation:string
  experienceEvidence:string
  location:string
  linkedinUrl:string|null
  normalizedLinkedInUrl:string|undefined
  publicEmail:string|undefined
  normalizedPublicEmail:string|undefined
  publicEmailSourceUrl:string
  publicEmailType:string
  emailVerificationStatus:'not_obtained'|'not_tested'|'verified'|'undeliverable'
  researchBatch:EmployeeLeadBatch
  normalizedNameCompany:string
  evidenceNotes:string
}

export type InvalidEmployeeLeadRow={batch:EmployeeLeadBatch;row:number;message:string}
export type ParsedEmployeeLeadWorkbook={batch:EmployeeLeadBatch;records:ImportedEmployeeLead[];invalidRows:InvalidEmployeeLeadRow[]}

type WorkbookSheet={name:string;relationshipId:string}
type WorksheetCell={type:string;value:string;formula:boolean}
type WorksheetRow={number:number;cells:Map<number,WorksheetCell>}

const MAX_FILE_BYTES=5*1024*1024
const MAX_ARCHIVE_ENTRIES=100
const MAX_UNCOMPRESSED_BYTES=20*1024*1024
const MAX_XML_ENTRY_BYTES=8*1024*1024
const MAX_WORKSHEET_ROWS=1000
const BATCH_SHEET:Record<EmployeeLeadBatch,string>={batch_1:'Public Profile Leads',batch_2:'Email Leads'}

const rowSchema=z.object({
  sourceLeadId:z.string().trim().min(1).max(40),
  name:z.string().trim().min(2).max(140),
  company:z.string().trim().min(2).max(180),
  companySegment:z.string().trim().max(120),
  designation:z.string().trim().min(2).max(180),
  experienceEvidence:z.string().trim().max(500),
  location:z.string().trim().min(1).max(200),
  linkedinUrl:z.string().trim(),
  publicEmail:z.string().trim(),
  publicEmailSourceUrl:z.string().trim(),
  publicEmailType:z.string().trim().max(120),
  emailVerificationStatus:z.enum(['not_obtained','not_tested','verified','undeliverable']),
  evidenceNotes:z.string().trim().max(1000),
}).superRefine((record,ctx)=>{
  if(record.linkedinUrl&&!isLinkedInProfileUrl(record.linkedinUrl))ctx.addIssue({code:'custom',path:['linkedinUrl'],message:'Use a public HTTPS LinkedIn profile URL.'})
  if(!record.publicEmail)ctx.addIssue({code:'custom',path:['publicEmail'],message:'A public email address is required for employee directory imports.'})
  else if(!z.email().safeParse(record.publicEmail).success)ctx.addIssue({code:'custom',path:['publicEmail'],message:'The publicly listed email is invalid.'})
  if(record.publicEmailSourceUrl&&!isHttpsUrl(record.publicEmailSourceUrl))ctx.addIssue({code:'custom',path:['publicEmailSourceUrl'],message:'The public email source must be an HTTPS URL.'})
  if(record.publicEmail&&!record.publicEmailSourceUrl)ctx.addIssue({code:'custom',path:['publicEmailSourceUrl'],message:'A public source URL is required when importing a public email.'})
  if(!record.publicEmail&&record.emailVerificationStatus!=='not_obtained')ctx.addIssue({code:'custom',path:['emailVerificationStatus'],message:'A lead without a public email must use the not-obtained status.'})
  if(record.publicEmail&&record.emailVerificationStatus==='not_obtained')ctx.addIssue({code:'custom',path:['emailVerificationStatus'],message:'A public email must remain not tested until independently verified.'})
})

function localName(name:string):string{return name.slice(name.lastIndexOf(':')+1)}
function normalizedHeader(value:string):string{return value.toLowerCase().replace(/[^a-z0-9]/g,'')}
function normalizeText(value:string):string{
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ')
}
export function normalizeLinkedInUrl(value:string):string{
  const url=new URL(value)
  return `linkedin.com${url.pathname.replace(/\/+$/,'').toLowerCase()}`
}
export function normalizeNameCompany(name:string,company:string):string{
  return `${normalizeText(name)}|${normalizeText(company)}`
}
function isHttpsUrl(value:string):boolean{
  try{return new URL(value).protocol==='https:'}catch{return false}
}
function isLinkedInProfileUrl(value:string):boolean{
  try{
    const url=new URL(value)
    return url.protocol==='https:'&&(url.hostname==='linkedin.com'||url.hostname.endsWith('.linkedin.com'))&&/^\/in\/[^/]+\/?$/i.test(url.pathname)
  }catch{return false}
}

function openZip(buffer:Buffer):Promise<yauzl.ZipFile>{
  return new Promise((resolve,reject)=>{
    yauzl.fromBuffer(buffer,{lazyEntries:true,validateEntrySizes:true,strictFileNames:true},(error,zip)=>{
      if(error||!zip){reject(error??new Error('The workbook archive could not be opened.'));return}
      resolve(zip)
    })
  })
}

async function readArchiveEntries(buffer:Buffer):Promise<Map<string,string>>{
  if(buffer.length<4||buffer[0]!==0x50||buffer[1]!==0x4b)throw new HttpError(415,'EMPLOYEE_LEADS_XLSX_INVALID','Upload a valid .xlsx workbook.')
  if(buffer.length>MAX_FILE_BYTES)throw new HttpError(413,'EMPLOYEE_LEADS_FILE_TOO_LARGE','Workbook must be 5 MB or smaller.')
  const zip=await openZip(buffer)
  return new Promise((resolve,reject)=>{
    const entries=new Map<string,string>()
    let entryCount=0
    let expandedBytes=0
    let settled=false
    const fail=(error:Error)=>{
      if(settled)return
      settled=true
      zip.close()
      reject(error)
    }
    zip.on('error',(error:Error)=>fail(error))
    zip.on('end',()=>{
      if(settled)return
      settled=true
      resolve(entries)
    })
    zip.on('entry',(entry)=>{
      entryCount++
      expandedBytes+=entry.uncompressedSize
      if(entryCount>MAX_ARCHIVE_ENTRIES||expandedBytes>MAX_UNCOMPRESSED_BYTES){
        fail(new HttpError(422,'EMPLOYEE_LEADS_WORKBOOK_TOO_LARGE','The workbook archive exceeds the allowed size.'))
        return
      }
      if(entry.fileName.startsWith('/')||entry.fileName.split('/').includes('..')||entry.isEncrypted()){
        fail(new HttpError(422,'EMPLOYEE_LEADS_XLSX_INVALID','The workbook contains an unsafe archive entry.'))
        return
      }
      if(!entry.fileName.endsWith('.xml')&&!entry.fileName.endsWith('.rels')){
        zip.readEntry()
        return
      }
      if(entry.uncompressedSize>MAX_XML_ENTRY_BYTES){
        fail(new HttpError(422,'EMPLOYEE_LEADS_WORKBOOK_TOO_LARGE','A workbook XML entry exceeds the allowed size.'))
        return
      }
      zip.openReadStream(entry,(error,stream)=>{
        if(error||!stream){fail(error??new Error('A workbook entry could not be read.'));return}
        const chunks:Buffer[]=[]
        let bytes=0
        stream.on('data',(chunk:Buffer)=>{
          bytes+=chunk.length
          if(bytes>MAX_XML_ENTRY_BYTES){stream.destroy(new Error('Workbook XML entry exceeds the allowed size.'));return}
          chunks.push(chunk)
        })
        stream.on('error',(streamError:Error)=>fail(streamError))
        stream.on('end',()=>{
          if(settled)return
          entries.set(entry.fileName,Buffer.concat(chunks).toString('utf8'))
          zip.readEntry()
        })
      })
    })
    zip.readEntry()
  })
}

function parseXml(xml:string,onOpen:(name:string,attributes:Record<string,string>)=>void,onText:(value:string)=>void,onClose:(name:string)=>void):void{
  const parser=new SaxesParser({xmlns:false})
  parser.on('opentag',(tag)=>onOpen(localName(tag.name),tag.attributes as Record<string,string>))
  parser.on('text',onText)
  parser.on('cdata',onText)
  parser.on('closetag',(tag)=>onClose(localName(tag.name)))
  parser.on('doctype',()=>{throw new Error('DOCTYPE declarations are not accepted in workbook XML.')})
  parser.on('error',(error)=>{throw error})
  parser.write(xml.replace(/^\uFEFF/,'')).close()
}

function parseWorkbookSheets(xml:string):WorkbookSheet[]{
  const sheets:WorkbookSheet[]=[]
  parseXml(xml,(name,attributes)=>{
    if(name==='sheet'&&attributes.name&&attributes['r:id'])sheets.push({name:attributes.name,relationshipId:attributes['r:id']})
  },()=>{},()=>{})
  return sheets
}

function parseWorkbookRelationships(xml:string):Map<string,string>{
  const relationships=new Map<string,string>()
  parseXml(xml,(name,attributes)=>{
    if(name!=='Relationship'||!attributes.Id||!attributes.Target||!attributes.Type?.endsWith('/worksheet'))return
    const target=attributes.Target.replace(/\\/g,'/')
    const normalized=target.startsWith('/')?target.slice(1):`xl/${target}`
    if(!normalized.startsWith('xl/'))throw new Error('Workbook worksheet relationship escapes the workbook directory.')
    relationships.set(attributes.Id,normalized)
  },()=>{},()=>{})
  return relationships
}

function parseSharedStrings(xml:string|undefined):string[]{
  if(!xml)return []
  const values:string[]=[]
  let current=''
  let inString=false
  let inText=false
  let inPhonetic=false
  parseXml(xml,(name)=>{
    if(name==='si'){current='';inString=true}
    else if(name==='rPh'||name==='phoneticPr')inPhonetic=true
    else if(name==='t'&&inString&&!inPhonetic)inText=true
  },(text)=>{if(inString&&inText)current+=text},(name)=>{
    if(name==='t')inText=false
    else if(name==='rPh'||name==='phoneticPr')inPhonetic=false
    else if(name==='si'){values.push(current);inString=false}
  })
  return values
}

function parseWorksheetRows(xml:string,sharedStrings:string[]):WorksheetRow[]{
  const rows:WorksheetRow[]=[]
  let row:WorksheetRow|undefined
  let cell:WorksheetCell&{column:number;inlineValue:string}|undefined
  let inValue=false
  let inInlineText=false
  let inFormula=false
  parseXml(xml,(name,attributes)=>{
    if(name==='row')row={number:Number(attributes.r)||rows.length+1,cells:new Map()}
    else if(name==='c'&&row){
      const ref=attributes.r??''
      const letters=ref.replace(/[0-9]/g,'')
      let column=0
      for(const letter of letters)column=column*26+letter.charCodeAt(0)-64
      cell={type:attributes.t??'n',value:'',inlineValue:'',formula:false,column}
    }else if(cell&&name==='v')inValue=true
    else if(cell&&name==='t'&&cell.type==='inlineStr')inInlineText=true
    else if(cell&&name==='f'){cell.formula=true;inFormula=true}
  },(text)=>{
    if(!cell||inFormula)return
    if(inValue)cell.value+=text
    if(inInlineText)cell.inlineValue+=text
  },(name)=>{
    if(name==='v')inValue=false
    else if(name==='t')inInlineText=false
    else if(name==='f')inFormula=false
    else if(name==='c'&&row&&cell){
      let value=cell.type==='inlineStr'?cell.inlineValue:cell.value
      if(cell.type==='s'){
        const index=Number(value)
        value=Number.isInteger(index)?sharedStrings[index]??'':''
      }
      row.cells.set(cell.column,{type:cell.type,value,formula:cell.formula})
      cell=undefined
    }else if(name==='row'&&row){
      rows.push(row)
      row=undefined
    }
  })
  return rows
}

function rawCell(row:WorksheetRow,column:number|undefined):string{
  if(!column)return ''
  const cell=row.cells.get(column)
  if(!cell)return ''
  if(cell.formula)throw new Error('Formula cells are not accepted in employee lead fields.')
  if(cell.type==='b')return cell.value==='1'?'true':'false'
  return cell.value.trim()
}

const aliases={
  sourceLeadId:['leadid'],
  name:['employeename'],
  company:['currentcompanyshown'],
  companySegment:['companysegment','companygroupindicative'],
  designation:['publiclystatedrolearea','rolestatedinsource'],
  experienceEvidence:['experienceevidencefrompublicprofile'],
  location:['locationshown'],
  linkedinUrl:['linkedinprofileurl'],
  publicEmail:['publiclyvisibleemail','professionalemail'],
  publicEmailType:['emailtype'],
  publicEmailSourceUrl:['publicsourceurl'],
  evidenceNotes:['evidencenote','evidencenotes'],
  emailVerificationStatus:['emaildeliverability'],
}

function findHeader(rows:WorksheetRow[]):{row:WorksheetRow;columns:Map<string,number>}|undefined{
  for(const row of rows.slice(0,30)){
    const columns=new Map<string,number>()
    for(const [column,cell] of row.cells){
      if(cell.formula)continue
      columns.set(normalizedHeader(cell.value),column)
    }
    const has=(key:string)=>aliases[key as keyof typeof aliases].some((alias)=>columns.has(alias))
    if(has('sourceLeadId')&&has('name')&&has('company')&&has('companySegment')&&has('designation')&&has('location')&&has('evidenceNotes'))return {row,columns}
  }
  return undefined
}

function columnFor(columns:Map<string,number>,field:keyof typeof aliases):number|undefined{
  return aliases[field].map((alias)=>columns.get(alias)).find((column)=>column!==undefined)
}

function verificationStatus(value:string,hasEmail:boolean):ImportedEmployeeLead['emailVerificationStatus']{
  if(!hasEmail)return 'not_obtained'
  const normalized=value.toLowerCase()
  if(normalized.includes('not tested')||normalized.includes('not verified')||normalized.includes('unknown'))return 'not_tested'
  if(normalized.includes('undeliverable')||normalized.includes('invalid'))return 'undeliverable'
  return 'not_tested'
}

function sourceRecord(row:WorksheetRow,columns:Map<string,number>,batch:EmployeeLeadBatch):ImportedEmployeeLead{
  const get=(field:keyof typeof aliases)=>rawCell(row,columnFor(columns,field))
  const publicEmail=get('publicEmail').toLowerCase()
  const publicSource=get('publicEmailSourceUrl')
  const linkedin=get('linkedinUrl')||null
  const raw={
    sourceLeadId:get('sourceLeadId'),
    name:get('name'),
    company:get('company'),
    companySegment:get('companySegment'),
    designation:get('designation'),
    experienceEvidence:get('experienceEvidence'),
    location:get('location'),
    linkedinUrl:linkedin??'',
    publicEmail,
    publicEmailSourceUrl:publicSource,
    publicEmailType:get('publicEmailType'),
    emailVerificationStatus:verificationStatus(get('emailVerificationStatus'),Boolean(publicEmail)),
    evidenceNotes:get('evidenceNotes'),
  }
  const parsed=rowSchema.safeParse(raw)
  if(!parsed.success)throw new Error(parsed.error.issues[0]?.message??'The row is invalid.')
  const normalizedLinkedInUrl=linkedin?normalizeLinkedInUrl(linkedin):undefined
  return {
    ...parsed.data,
    linkedinUrl:linkedin,
    normalizedLinkedInUrl,
    publicEmail:publicEmail||undefined,
    normalizedPublicEmail:publicEmail||undefined,
    researchBatch:batch,
    normalizedNameCompany:normalizeNameCompany(parsed.data.name,parsed.data.company),
  }
}

export async function parseEmployeeLeadWorkbook(buffer:Buffer):Promise<ParsedEmployeeLeadWorkbook>{
  let entries:Map<string,string>
  try{entries=await readArchiveEntries(buffer)}catch(error){
    if(error instanceof HttpError)throw error
    throw new HttpError(422,'EMPLOYEE_LEADS_XLSX_INVALID','The workbook could not be read. Upload a valid .xlsx file.')
  }
  const workbookXml=entries.get('xl/workbook.xml')
  const relationshipsXml=entries.get('xl/_rels/workbook.xml.rels')
  if(!workbookXml||!relationshipsXml)throw new HttpError(422,'EMPLOYEE_LEADS_XLSX_INVALID','The workbook is missing its worksheet manifest.')
  let sheets:WorkbookSheet[]
  let relationships:Map<string,string>
  try{
    sheets=parseWorkbookSheets(workbookXml)
    relationships=parseWorkbookRelationships(relationshipsXml)
  }catch{
    throw new HttpError(422,'EMPLOYEE_LEADS_XLSX_INVALID','The workbook worksheet manifest is invalid.')
  }
  const batch=sheets.find((sheet)=>Object.values(BATCH_SHEET).includes(sheet.name))
  if(!batch)throw new HttpError(422,'EMPLOYEE_LEADS_SHEET_MISSING','The workbook must contain either “Public Profile Leads” or “Email Leads”.')
  const batchKey=(Object.entries(BATCH_SHEET).find(([,name])=>name===batch.name)?.[0]) as EmployeeLeadBatch|undefined
  if(!batchKey)throw new HttpError(422,'EMPLOYEE_LEADS_SHEET_MISSING','The workbook has an unsupported employee lead sheet.')
  const target=relationships.get(batch.relationshipId)
  const worksheetXml=target?entries.get(target):undefined
  if(!worksheetXml)throw new HttpError(422,'EMPLOYEE_LEADS_SHEET_MISSING','The employee lead worksheet could not be found.')
  let rows:WorksheetRow[]
  try{rows=parseWorksheetRows(worksheetXml,parseSharedStrings(entries.get('xl/sharedStrings.xml')))}catch{
    throw new HttpError(422,'EMPLOYEE_LEADS_XLSX_INVALID','The employee lead worksheet contains invalid XML.')
  }
  if(rows.length>MAX_WORKSHEET_ROWS)throw new HttpError(422,'EMPLOYEE_LEADS_TOO_MANY_ROWS',`The employee lead sheet is limited to ${MAX_WORKSHEET_ROWS} rows.`)
  const header=findHeader(rows)
  if(!header)throw new HttpError(422,'EMPLOYEE_LEADS_HEADERS_INVALID','The employee lead sheet is missing required column headers.')
  const records:ImportedEmployeeLead[]=[]
  const invalidRows:InvalidEmployeeLeadRow[]=[]
  for(const row of rows){
    if(row.number<=header.row.number)continue
    try{
      const sourceLeadId=rawCell(row,columnFor(header.columns,'sourceLeadId'))
      if(!sourceLeadId&&[...row.cells.values()].every((cell)=>cell.value.trim()===''))continue
      records.push(sourceRecord(row,header.columns,batchKey))
    }catch(error){
      invalidRows.push({batch:batchKey,row:row.number,message:error instanceof Error?error.message:'The row is invalid.'})
    }
  }
  if(records.length===0&&invalidRows.length===0)throw new HttpError(422,'EMPLOYEE_LEADS_NO_RECORDS','The employee lead sheet contains no employee records.')
  return {batch:batchKey,records,invalidRows}
}

export async function parseEmployeeLeadWorkbooks(buffers:Buffer[]):Promise<{workbooks:ParsedEmployeeLeadWorkbook[];records:ImportedEmployeeLead[];invalidRows:InvalidEmployeeLeadRow[]}>{
  if(buffers.length<1||buffers.length>2)throw new HttpError(400,'EMPLOYEE_LEADS_WORKBOOK_COUNT_INVALID','Select the Batch 2 workbook, or both Batch 1 and Batch 2 workbooks.')
  const workbooks=await Promise.all(buffers.map((buffer)=>parseEmployeeLeadWorkbook(buffer)))
  const batches=new Set(workbooks.map((workbook)=>workbook.batch))
  if(buffers.length===1&&workbooks[0]?.batch!=='batch_2')throw new HttpError(422,'EMPLOYEE_LEADS_BATCH_PAIR_REQUIRED','Select the Batch 2 “Email Leads” workbook.')
  if(buffers.length===2&&batches.size!==2)throw new HttpError(422,'EMPLOYEE_LEADS_BATCH_PAIR_REQUIRED','Select one Batch 1 workbook and one Batch 2 workbook.')
  const invalidRows=workbooks.flatMap((workbook)=>workbook.invalidRows)
  return {workbooks,records:workbooks.flatMap((workbook)=>workbook.records),invalidRows}
}

export const employeeLeadImportLimits={fileSize:MAX_FILE_BYTES,archiveEntries:MAX_ARCHIVE_ENTRIES,totalExpandedBytes:MAX_UNCOMPRESSED_BYTES}
