import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Floyage — Trip Disruption Recovery',
  description: 'Automated rebooking, EU261 claims, and card insurance in 2.4 minutes.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
