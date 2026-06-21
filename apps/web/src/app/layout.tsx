import type { Metadata } from 'next'
import { ClerkProvider, SignInButton, SignUpButton, SignedIn, SignedOut, UserButton } from '@clerk/nextjs'
import './globals.css'

export const metadata: Metadata = {
  title: 'Floyage — Trip Disruption Recovery',
  description: 'Automated rebooking, EU261 claims, and card insurance in 2.4 minutes.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html lang="en">
        <body>
          <header style={{
            position: 'fixed',
            top: 0,
            right: 0,
            padding: '1rem',
            zIndex: 50,
            display: 'flex',
            gap: '0.5rem',
          }}>
            <SignedOut>
              <SignInButton mode="redirect" />
              <SignUpButton mode="redirect" />
            </SignedOut>
            <SignedIn>
              <UserButton afterSignOutUrl="/" />
            </SignedIn>
          </header>
          {children}
        </body>
      </html>
    </ClerkProvider>
  )
}
