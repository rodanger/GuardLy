// Tipos mínimos de Google Identity Services (https://accounts.google.com/gsi/client).
interface GoogleCredentialResponse { credential: string }

interface Window {
  google?: {
    accounts: {
      id: {
        initialize(options: {
          client_id: string
          callback: (r: GoogleCredentialResponse) => void
          ux_mode?: 'popup' | 'redirect'
          auto_select?: boolean
          cancel_on_tap_outside?: boolean
        }): void
        renderButton(parent: HTMLElement, options: Record<string, string | number>): void
        disableAutoSelect(): void
      }
    }
  }
}
