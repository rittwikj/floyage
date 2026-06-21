import { ClerkProvider, SignUp } from '@clerk/nextjs'

export default function SignUpPage() {
  return (
    <ClerkProvider>
      <main className="min-h-screen bg-[#0F1F3D] flex items-center justify-center">
        <SignUp />
      </main>
    </ClerkProvider>
  )
}
