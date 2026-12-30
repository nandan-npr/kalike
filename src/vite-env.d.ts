/// <reference types="vite/client" />

declare global {
  interface KalikeNativeBridge {
    postMessage(message: string): void
  }

  interface Window {
    KALIKENative?: KalikeNativeBridge
  }
}

export {}
