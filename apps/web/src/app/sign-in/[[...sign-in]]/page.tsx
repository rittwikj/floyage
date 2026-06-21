import { ClerkProvider, SignIn } from '@clerk/nextjs'

export default function SignInPage() {
  return (
    <ClerkProvider>
      <main className="min-h-screen bg-[#0F1F3D] flex items-center justify-center">
        <SignIn />
      </main>
    </ClerkProvider>
  )
}
