import Link from 'next/link'

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#0F1F3D] text-white flex flex-col items-center justify-center p-8">
      <h1 className="text-5xl font-bold mb-4">Floyage</h1>
      <p className="text-xl text-white/60 mb-8 italic">
        Trip disruption recovery — automated.
      </p>
      <div className="flex gap-4">
        <Link
          href="/sign-up"
          className="bg-[#E8611A] text-white px-8 py-3 rounded-full font-semibold hover:bg-[#FF7B35] transition"
        >
          Get started
        </Link>
        <Link
          href="/sign-in"
          className="border border-white/30 text-white px-8 py-3 rounded-full font-semibold hover:border-white/60 transition"
        >
          Sign in
        </Link>
      </div>
    </main>
  )
}
