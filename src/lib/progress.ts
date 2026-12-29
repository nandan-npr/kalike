import { create } from 'zustand'
import { api } from './api'

export type ProgressStatus = 'locked' | 'available' | 'in-progress' | 'completed'
export const progressOptions: { value: ProgressStatus; label: string }[] = [
  { value: 'locked', label: 'Locked' },
  { value: 'available', label: 'Available' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
]

type ProgressRecord={topicId:string;status:ProgressStatus;updatedAt:string|null}
type ProgressStore={
  status:Record<string,ProgressStatus>
  setStatus:(topicId:string,status:ProgressStatus,roadmapSlug?:string)=>Promise<void>
  hydrate:(records:ProgressRecord[])=>void
  clear:()=>void
}
export const useProgressStore=create<ProgressStore>((set)=>({
  status:{},
  setStatus:async(topicId,status,roadmapSlug)=>{
    const query=roadmapSlug?'?roadmap='+encodeURIComponent(roadmapSlug):''
    await api('/progress/topics/'+encodeURIComponent(topicId)+query,{method:'PUT',body:{status}})
    set((state)=>({status:{...state.status,[topicId]:status}}))
  },
  hydrate:(records)=>set({status:Object.fromEntries(records.map((record)=>[record.topicId,record.status]))}),
  clear:()=>set({status:{}}),
}))
