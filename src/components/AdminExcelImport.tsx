import { useState } from 'react'
import { FileSpreadsheet, Upload, X } from 'lucide-react'
import { BackendNotice } from './Common'
import { apiRequest } from '../lib/api'

type ImportEntity='jobs'|'hr'|'referrals'
type RowStatus='ready'|'invalid'|'duplicate'
type ImportRow={sheet:string;row:number;status:RowStatus;message:string;display:Record<string,string>}
type SheetReport={name:string;headerRow:number;detectedColumns:string[];missingColumns:string[];examinedRows:number}
type Preview={entity:ImportEntity;fileName:string;sheets:SheetReport[];summary:{totalRows:number;ready:number;invalid:number;duplicates:number};previewRows:ImportRow[]}
type Result={entity:ImportEntity;fileName:string;summary:{totalRows:number;imported:number;duplicates:number;invalid:number;notImported:number};previewRows:ImportRow[];safety:{verified:boolean;published:boolean;consentConfirmed:boolean;availability:string}}
const config:Record<ImportEntity,{title:string;required:string;hint:string}>={
 jobs:{title:'Job listings',required:'Company, job title, description and application URL. If no separate source URL is provided, the application URL is used as the source.',hint:'Jobs are imported as Active, Needs review and Unpublished. Review the original links before verification and publication.'},
 hr:{title:'HR contacts',required:'Name, company, email and a public HTTPS verification source URL.',hint:'HR contacts are imported as Needs review. They will not appear to students until verified.'},
 referrals:{title:'Employee referrals',required:'Name, company, designation, total experience, company experience, location and email.',hint:'Employee referrals are imported as Unavailable, Unverified and Consent not confirmed. Confirm permission directly before making any referral available.'},
}
function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){
 return <div className="modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)onClose()}}><section className="admin-modal" role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button type="button" className="icon-button" aria-label="Close import dialog" onClick={onClose}><X size={19}/></button></header><div className="admin-modal-body">{children}</div></section></div>
}
export default function AdminExcelImport({entity,onImported}:{entity:ImportEntity;onImported:()=>void}){
 const [open,setOpen]=useState(false)
 const [file,setFile]=useState<File|null>(null)
 const [preview,setPreview]=useState<Preview|null>(null)
 const [result,setResult]=useState<Result|null>(null)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const close=()=>{setOpen(false);setFile(null);setPreview(null);setResult(null);setError('')}
 const send=async(mode:'preview'|'commit')=>{
  if(!file)return
  setBusy(true);setError('')
  try{
   const body=new FormData()
   body.append('file',file)
   const response=await apiRequest<Preview|Result>('/imports/'+entity+'/'+mode,{method:'POST',body})
   if(mode==='preview')setPreview(response.data as Preview)
   else{const imported=response.data as Result;setResult(imported);setPreview(null);if(imported.summary.imported>0)onImported()}
  }catch(failure){setError(failure instanceof Error?failure.message:'The workbook could not be processed.')}
  finally{setBusy(false)}
 }
 const summary=preview?.summary
 return <>
  <button type="button" className="button button-outline" onClick={()=>setOpen(true)}><FileSpreadsheet size={16}/> Import Excel</button>
  {open&&<Modal title={'Import '+config[entity].title} onClose={close}>
   <div className="admin-excel-import">
    <p>Upload an <b>.xlsx</b> workbook. The file name, worksheet name and column order do not need to match KALIKE's names. KALIKE scans visible worksheets and recognizes common heading variations.</p>
    <div className="admin-excel-required"><b>Required fields</b><p>{config[entity].required}</p></div>
    <label className="field admin-field">Excel workbook (.xlsx)<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event=>{setFile(event.target.files?.[0]??null);setPreview(null);setResult(null);setError('')}}/></label>
    {file&&<p className="admin-excel-file"><FileSpreadsheet size={15}/>{file.name} · {(file.size/1024).toFixed(1)} KB</p>}
    {error&&<BackendNotice>{error}</BackendNotice>}
    {preview&&<>
     <div className="admin-excel-summary">
      <div><b>{summary?.totalRows??0}</b><span>Rows checked</span></div><div><b>{summary?.ready??0}</b><span>Ready</span></div>
      <div><b>{summary?.duplicates??0}</b><span>Duplicates</span></div><div><b>{summary?.invalid??0}</b><span>Invalid</span></div>
     </div>
     <div className="admin-excel-sheets"><b>Worksheets detected</b>{preview.sheets.map(sheet=><div key={sheet.name}><span>{sheet.name} · header row {sheet.headerRow}</span><small>{sheet.detectedColumns.join(', ')}{sheet.missingColumns.length?' · Missing: '+sheet.missingColumns.join(', '):''}</small></div>)}</div>
     <div className="admin-excel-preview"><b>Row preview</b>
      {preview.previewRows.length===0?<p>No data rows found under the detected headings.</p>:preview.previewRows.slice(0,12).map(row=><div key={row.sheet+'-'+row.row} className="admin-excel-preview-row">
       <div><b>{row.sheet} · Row {row.row}</b><span className={'admin-excel-status '+row.status}>{row.status==='ready'?'Ready':row.status==='duplicate'?'Duplicate':'Invalid'}</span></div>
       <p>{Object.values(row.display).filter(Boolean).join(' · ')||'No recognized values'}</p>{row.status!=='ready'&&<small>{row.message}</small>}
      </div>)}
      {preview.previewRows.length>12&&<small>Showing the first 12 rows. All rows are included in the totals.</small>}
     </div>
     <p className="admin-excel-safety">{config[entity].hint}</p>
    </>}
    {result&&<>
     <div className="admin-excel-complete"><b>Import finished</b><p>{result.summary.imported} records added to KALIKE. {result.summary.duplicates} duplicates skipped and {result.summary.invalid} invalid rows skipped.</p></div>
     <div className="admin-excel-summary"><div><b>{result.summary.totalRows}</b><span>Rows checked</span></div><div><b>{result.summary.imported}</b><span>Imported</span></div><div><b>{result.summary.duplicates}</b><span>Duplicates</span></div><div><b>{result.summary.invalid}</b><span>Invalid</span></div></div>
     <p className="admin-excel-safety">{config[entity].hint}</p>
    </>}
    <div className="button-row">
     <button type="button" className="button button-outline" onClick={close}>Close</button>
     {!result&&<>
      <button type="button" className="button button-outline" disabled={!file||busy} onClick={()=>void send('preview')}>{busy?'Checking…':'Preview rows'}</button>
      <button type="button" className="button button-primary" disabled={!file||busy||!preview||preview.summary.ready===0} title={!preview?'Preview rows before importing':preview.summary.ready===0?'No valid rows to import':undefined} onClick={()=>void send('commit')}><Upload size={15}/>{busy?'Importing…':'Import valid rows'}</button>
     </>}
     {result&&<button type="button" className="button button-primary" onClick={close}>Done</button>}
    </div>
   </div>
  </Modal>}
 </>
}
