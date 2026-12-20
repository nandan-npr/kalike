import { create } from 'zustand'

type PreferenceStore = {
  theme: 'light'|'dark'
  productUpdates: boolean
  careerUpdates: boolean
  setTheme: (theme:'light'|'dark')=>void
  setProductUpdates: (enabled:boolean)=>void
  setCareerUpdates: (enabled:boolean)=>void
}

export const usePreferenceStore=create<PreferenceStore>((set)=>({
  theme:'light',productUpdates:false,careerUpdates:false,
  setTheme:(theme)=>set({theme}),
  setProductUpdates:(productUpdates)=>set({productUpdates}),
  setCareerUpdates:(careerUpdates)=>set({careerUpdates}),
}))
