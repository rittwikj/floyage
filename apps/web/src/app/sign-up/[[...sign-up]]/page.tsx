import { SignUp } from '@clerk/nextjs'

export default function SignUpPage() {
  return (
    <main className="min-h-screen bg-[#0F1F3D] flex items-center justify-center">
      <SignUp />
    </main>
  )
}
