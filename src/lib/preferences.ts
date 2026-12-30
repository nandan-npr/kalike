import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

export type WorkspaceStartPage='my-learning'|'roadmaps'|'study-planner'
type PreferenceStore = {
  theme: 'light'|'dark'
  defaultWorkspace: WorkspaceStartPage
  setTheme: (theme:'light'|'dark')=>void
  setDefaultWorkspace: (page:WorkspaceStartPage)=>void
}

export const usePreferenceStore=create<PreferenceStore>()(persist((set)=>({
  theme:'light',
  defaultWorkspace:'my-learning',
  setTheme:(theme)=>set({theme}),
  setDefaultWorkspace:(defaultWorkspace)=>set({defaultWorkspace}),
}),{
  name:'kalike-workspace-preferences',
  storage:createJSONStorage(()=>localStorage),
  partialize:(state)=>({theme:state.theme,defaultWorkspace:state.defaultWorkspace}),
}))
