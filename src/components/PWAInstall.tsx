import { useEffect, useState } from 'react'
import { Download, Share2, X } from 'lucide-react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const DISMISS_KEY = 'kalike:pwa-install-dismissed:v1'

function isAppleMobileDevice() {
  const userAgent = window.navigator.userAgent.toLowerCase()
  return /iphone|ipad|ipod/.test(userAgent)
    || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
}

function isRunningStandalone() {
  const navigatorWithStandalone = window.navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || navigatorWithStandalone.standalone === true
}

export default function PWAInstall() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [appleMobile, setAppleMobile] = useState(false)
  const [installed, setInstalled] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [installing, setInstalling] = useState(false)

  useEffect(() => {
    setInstalled(isRunningStandalone())
    setAppleMobile(isAppleMobileDevice())

    try {
      setDismissed(window.localStorage.getItem(DISMISS_KEY) === '1')
    } catch {
      // Installation remains available even when browser storage is restricted.
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const handleAppInstalled = () => {
      setInstalled(true)
      setInstallPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  const dismiss = () => {
    setDismissed(true)
    try {
      window.localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // Ignore storage errors; the close button still works for this visit.
    }
  }

  const install = async () => {
    if (!installPrompt || installing) return
    setInstalling(true)
    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice.outcome === 'accepted') setInstalled(true)
      setInstallPrompt(null)
    } finally {
      setInstalling(false)
    }
  }

  if (installed || dismissed || (!installPrompt && !appleMobile)) return null

  return (
    <aside className="pwa-install-prompt" aria-label="Install KALIKE">
      <div className="pwa-install-icon">
        <img src="/icons/kalike-192.png" alt="" />
      </div>
      <div className="pwa-install-copy">
        <strong className="pwa-install-title">Take KALIKE with you</strong>
        {appleMobile ? (
          <>
            <p>Install KALIKE from Safari for quick, app-like access.</p>
            <span className="pwa-ios-instructions"><Share2 size={14} aria-hidden="true" /> Tap Share, then “Add to Home Screen”.</span>
          </>
        ) : (
          <>
            <p>Install KALIKE on your device for quick access from your home screen.</p>
            {installPrompt && (
              <button className="button button-primary button-small pwa-install-button" type="button" onClick={() => void install()} disabled={installing}>
                <Download size={15} aria-hidden="true" /> {installing ? 'Opening…' : 'Install KALIKE'}
              </button>
            )}
          </>
        )}
      </div>
      <button className="pwa-install-dismiss" type="button" aria-label="Dismiss install message" onClick={dismiss}>
        <X size={17} aria-hidden="true" />
      </button>
    </aside>
  )
}
