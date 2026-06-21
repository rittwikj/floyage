'use client'

import { ClerkProvider, UserButton, useUser } from '@clerk/nextjs'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

type RecoveryStep = {
  type: string
  status: 'pending' | 'running' | 'success' | 'failed'
  completedAt?: string
  result?: any
}

type RecoveryRun = {
  id: string
  status: string
  startedAt: string
  valueRecoveredCents: number
  disruption: {
    type: string
    reason?: string
    booking: {
      flightNum: string
      depAirport: string
      arrAirport: string
      depTime: string
      arrTime: string
      airline: string
      passengerCount: number
      cabinClass: string
    }
  }
  steps: RecoveryStep[]
}

type Claim = {
  id: string
  type: string
  amountCents: number
  currency: string
  status: string
  filedAt: string
  paidAt?: string
  booking: {
    flightNum: string
    depAirport: string
    arrAirport: string
    airline: string
  }
}

type Stats = {
  claimsFiled: number
  valueRecovered: string
  csatScore: string
  avgRecoveryTime: string
}

function DashboardContent() {
  const { isSignedIn, isLoaded, user } = useUser()
  const router = useRouter()

  const [stats, setStats] = useState<Stats>({
    claimsFiled: 0,
    valueRecovered: '$0.00',
    csatScore: '98%',
    avgRecoveryTime: '2.4 hours',
  })
  const [recoveries, setRecoveries] = useState<RecoveryRun[]>([])
  const [claims, setClaims] = useState<Claim[]>([])
  const [activeTab, setActiveTab] = useState<'recovery' | 'claims' | 'nlp'>('recovery')
  
  // NLP state
  const [nlpQuery, setNlpQuery] = useState('next Friday from JFK to LAX for 2 people in business class')
  const [nlpResult, setNlpResult] = useState<any>(null)
  const [nlpLoading, setNlpLoading] = useState(false)

  // Simulation state
  const [simFlightNum, setSimFlightNum] = useState('AA100')
  const [simType, setSimType] = useState('cancelled')
  const [simStatus, setSimStatus] = useState('')

  const getMockFlights = (params: any) => {
    const origin = params?.origin || 'JFK'
    const destination = params?.destination || 'LAX'
    const cabin = params?.cabinClass || 'economy'
    const count = params?.passengers || 1

    let basePrice = 280
    if (cabin === 'premium_economy') basePrice = 450
    if (cabin === 'business') basePrice = 1200
    if (cabin === 'first') basePrice = 2400

    return [
      {
        id: 'fl-1',
        airline: 'American Airlines',
        logo: '🇺🇸',
        flightNum: 'AA280',
        depTime: '08:00 AM',
        arrTime: '11:15 AM',
        duration: '6h 15m',
        stops: 'Nonstop',
        price: basePrice * count,
      },
      {
        id: 'fl-2',
        airline: 'Delta Air Lines',
        logo: '🔺',
        flightNum: 'DL452',
        depTime: '12:30 PM',
        arrTime: '03:50 PM',
        duration: '6h 20m',
        stops: 'Nonstop',
        price: (basePrice + 75) * count,
      },
      {
        id: 'fl-3',
        airline: 'United Airlines',
        logo: '🌐',
        flightNum: 'UA811',
        depTime: '05:45 PM',
        arrTime: '09:05 PM',
        duration: '6h 20m',
        stops: 'Nonstop',
        price: (basePrice - 20) * count,
      },
    ]
  }

  const fetchDashboardData = async () => {
    try {
      const clerkId = user?.id || 'mock-clerk-id'
      
      const statsRes = await fetch(`http://localhost:3001/api/dashboard/stats?clerkId=${clerkId}`)
      const statsData = await statsRes.json()
      setStats(statsData)

      const recRes = await fetch(`http://localhost:3001/api/dashboard/recoveries?clerkId=${clerkId}`)
      const recData = await recRes.json()
      setRecoveries(recData)

      const claimRes = await fetch(`http://localhost:3001/api/dashboard/claims?clerkId=${clerkId}`)
      const claimData = await claimRes.json()
      setClaims(claimData)
    } catch (err) {
      console.error('Error fetching dashboard data:', err)
    }
  }

  useEffect(() => {
    fetchDashboardData()
    const interval = setInterval(fetchDashboardData, 4000)
    return () => clearInterval(interval)
  }, [isLoaded, isSignedIn, user])

  const handleNlpSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    setNlpLoading(true)
    setNlpResult(null)
    try {
      const res = await fetch('http://localhost:3001/api/nlp-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: nlpQuery }),
      })
      const data = await res.json()
      setNlpResult(data)
    } catch (err: any) {
      setNlpResult({ error: err.message })
    } finally {
      setNlpLoading(false)
    }
  }

  const handleSimulateDisruption = async (e: React.FormEvent) => {
    e.preventDefault()
    setSimStatus('Simulating...')
    try {
      await fetch('http://localhost:3001/api/dashboard/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clerkId: user?.id || 'mock-clerk-id' }),
      })

      const res = await fetch('http://localhost:3001/webhooks/flightaware', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: simType,
          ident_iata: simFlightNum,
          departure_delay: simType === 'delayed' ? 3600 : undefined,
          reason: 'ATC Delay',
        }),
      })
      const data = await res.json()
      if (data.ok) {
        setSimStatus(`Disruption sent! Processing recovery.`)
        fetchDashboardData()
      } else {
        setSimStatus(`Simulation failed.`)
      }
    } catch (err: any) {
      setSimStatus(`Error: ${err.message}`)
    }
  }

  const handleResetDb = async () => {
    setSimStatus('Resetting...')
    try {
      const res = await fetch('http://localhost:3001/api/dashboard/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clerkId: user?.id || 'mock-clerk-id' }),
      })
      const data = await res.json()
      if (data.success) {
        setSimStatus('Database reset & seeded successfully.')
        fetchDashboardData()
      }
    } catch (err: any) {
      setSimStatus(`Error: ${err.message}`)
    }
  }

  const getStepStatusClass = (status: string) => {
    switch (status) {
      case 'success':
        return 'bg-green-500 text-white border-green-500'
      case 'running':
        return 'bg-orange text-white border-orange animate-pulse'
      case 'failed':
        return 'bg-red-500 text-white border-red-500'
      default:
        return 'bg-white text-gray-400 border-gray-200'
    }
  }

  const formatStepName = (type: string) => {
    return type
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
  }

  return (
    <main className="min-h-screen bg-[#F0F2F6] text-[#0F1F3D] font-sans antialiased">
      {/* Expedia-style Global Header */}
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-8">
            {/* Logo */}
            <div className="flex items-center gap-2 cursor-pointer">
              <span className="bg-orange text-white font-black text-lg w-9 h-9 rounded-xl flex items-center justify-center shadow-md">
                F
              </span>
              <span className="text-2xl font-black tracking-tight text-navy">
                floyage<span className="text-orange">.</span>
              </span>
            </div>
            {/* Nav links */}
            <nav className="hidden md:flex items-center gap-1">
              <button
                onClick={() => setActiveTab('recovery')}
                className={`px-4 py-2 text-sm font-bold rounded-lg transition ${
                  activeTab === 'recovery' ? 'bg-[#FFF0E8] text-orange' : 'text-[#5C6F84] hover:bg-gray-100'
                }`}
              >
                Disruptions
              </button>
              <button
                onClick={() => setActiveTab('claims')}
                className={`px-4 py-2 text-sm font-bold rounded-lg transition ${
                  activeTab === 'claims' ? 'bg-[#FFF0E8] text-orange' : 'text-[#5C6F84] hover:bg-gray-100'
                }`}
              >
                Claims & Payouts
              </button>
              <button
                onClick={() => setActiveTab('nlp')}
                className={`px-4 py-2 text-sm font-bold rounded-lg transition ${
                  activeTab === 'nlp' ? 'bg-[#FFF0E8] text-orange' : 'text-[#5C6F84] hover:bg-gray-100'
                }`}
              >
                Gemma AI search
              </button>
            </nav>
          </div>
          
          <div className="flex items-center gap-4">
            <button
              onClick={handleResetDb}
              className="px-4 py-2 text-xs font-bold text-navy hover:text-white border border-navy/20 bg-white hover:bg-navy rounded-xl transition shadow-sm"
            >
              Seed/Reset DB
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="bg-navy text-white py-12 px-4 shadow-inner">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight">
              Disruption Recovery Center
            </h2>
            <p className="text-white/70 text-sm md:text-base mt-2 max-w-xl font-medium">
              We monitor your flights 24/7. When disruptions occur, we rebook you and claim payouts automatically.
            </p>
          </div>
          {/* Quick Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-white/5 backdrop-blur-md rounded-2xl p-4 border border-white/10">
            {[
              { label: 'Claims filed', value: stats.claimsFiled },
              { label: 'Value recovered', value: stats.valueRecovered },
              { label: 'Success rate', value: stats.csatScore },
              { label: 'Avg recovery', value: stats.avgRecoveryTime },
            ].map(({ label, value }) => (
              <div key={label} className="px-2">
                <span className="text-[10px] text-white/50 font-bold uppercase tracking-wider block">
                  {label}
                </span>
                <span className="text-lg md:text-xl font-black text-white block mt-0.5">{value}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Main Content Area */}
      <section className="max-w-6xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left/Middle Columns: Tab Content */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* Active Recoveries Tab */}
          {activeTab === 'recovery' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-black tracking-tight text-navy">
                  Active disruption resolutions
                </h3>
                <span className="bg-[#FFF0E8] text-orange text-xs font-extrabold px-3 py-1 rounded-full border border-orange/10">
                  {recoveries.length} active
                </span>
              </div>

              {recoveries.length === 0 ? (
                <div className="bg-white rounded-3xl p-12 text-center border border-gray-200/80 shadow-sm">
                  <div className="text-5xl mb-4">✈️</div>
                  <h4 className="text-base font-bold text-navy">All flights on time</h4>
                  <p className="text-sm text-[#5C6F84] mt-1 max-w-sm mx-auto">
                    There are no current disruption events. Use the simulator panel on the right to fire a mock disruption.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {recoveries.map((run) => (
                    <div key={run.id} className="bg-white rounded-3xl overflow-hidden border border-gray-200/80 shadow-sm transition hover:shadow-md">
                      {/* Ticket-style Header */}
                      <div className="bg-[#FFF0E8] px-6 py-4 border-b border-orange/10 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                        <div className="flex items-center gap-3">
                          <span className="bg-orange text-white text-[10px] font-black uppercase px-2.5 py-1 rounded-md tracking-wider">
                            {run.disruption.type}
                          </span>
                          <span className="text-xs font-bold text-navy/60">
                            Run ID: {run.id.slice(-8).toUpperCase()}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-orange">
                          Reason: {run.disruption.reason || 'Not specified'}
                        </div>
                      </div>

                      {/* Flight Path Card (Expedia Style) */}
                      <div className="p-6 space-y-6">
                        <div className="flex flex-col sm:flex-row justify-between items-center gap-6 border-b border-gray-100 pb-6">
                          {/* Departure */}
                          <div className="text-center sm:text-left">
                            <span className="text-3xl font-black text-navy tracking-tight">
                              {run.disruption.booking.depAirport}
                            </span>
                            <span className="text-xs font-semibold text-[#5C6F84] block mt-1">
                              {run.disruption.booking.airline} • {run.disruption.booking.flightNum}
                            </span>
                          </div>

                          {/* Flight Arrow Indicator */}
                          <div className="flex-1 flex flex-col items-center justify-center px-4 max-w-xs">
                            <span className="text-[10px] font-bold text-orange uppercase tracking-widest bg-orange-pale px-2 py-0.5 rounded-full">
                              Disrupted
                            </span>
                            <div className="w-full flex items-center justify-between gap-1 mt-2 relative">
                              <span className="w-1.5 h-1.5 rounded-full bg-orange"></span>
                              <div className="flex-1 h-0.5 bg-orange border-dashed border-orange"></div>
                              <span className="text-lg rotate-90 sm:rotate-0">✈️</span>
                              <div className="flex-1 h-0.5 bg-orange border-dashed border-orange"></div>
                              <span className="w-1.5 h-1.5 rounded-full bg-orange"></span>
                            </div>
                          </div>

                          {/* Arrival */}
                          <div className="text-center sm:text-right">
                            <span className="text-3xl font-black text-navy tracking-tight">
                              {run.disruption.booking.arrAirport}
                            </span>
                            <span className="text-xs font-semibold text-[#5C6F84] block mt-1">
                              Class: {run.disruption.booking.cabinClass}
                            </span>
                          </div>
                        </div>

                        {/* Stepper progress (Expedia/Trivago Style) */}
                        <div className="space-y-4">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-[#5C6F84]">
                            Orchestrator resolution sequence:
                          </h4>
                          
                          {/* Visual Step Connection timeline */}
                          <div className="relative flex flex-col md:flex-row justify-between items-start md:items-center gap-6 pt-2">
                            {/* Connector line for large screens */}
                            <div className="absolute top-5 left-8 right-8 h-0.5 bg-gray-150 -z-10 hidden md:block"></div>

                            {run.steps.map((step, idx) => (
                              <div key={step.type} className="flex md:flex-col items-center gap-4 md:gap-2 w-full md:text-center relative">
                                <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center font-bold text-xs shadow-sm transition ${getStepStatusClass(step.status)}`}>
                                  {step.status === 'success' ? '✓' : step.status === 'failed' ? '✗' : idx + 1}
                                </div>
                                <div className="flex flex-col md:items-center text-left md:text-center">
                                  <span className="text-xs font-bold text-navy">
                                    {formatStepName(step.type)}
                                  </span>
                                  <span className={`text-[10px] font-bold ${
                                    step.status === 'running' ? 'text-orange' : step.status === 'success' ? 'text-green-600' : 'text-[#7A8BAA]'
                                  }`}>
                                    {step.status}
                                  </span>
                                  {step.result?.newFlightNum && (
                                    <span className="text-[10px] font-extrabold text-orange bg-orange-pale px-1.5 py-0.5 rounded mt-1">
                                      New: {step.result.newFlightNum}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Past Claims Tab */}
          {activeTab === 'claims' && (
            <div className="space-y-6">
              <h3 className="text-xl font-black tracking-tight text-navy">
                Compensation Claims & Insurance
              </h3>

              {claims.length === 0 ? (
                <div className="bg-white rounded-3xl p-12 text-center border border-gray-200/80 shadow-sm">
                  <div className="text-5xl mb-4">💳</div>
                  <h4 className="text-base font-bold text-navy">No claims logs</h4>
                  <p className="text-sm text-[#5C6F84] mt-1">
                    Once claims are filed for disrupted flights, they will show up here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {claims.map((claim) => (
                    <div
                      key={claim.id}
                      className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm flex flex-col justify-between gap-4 transition hover:shadow-md"
                    >
                      <div className="flex justify-between items-start">
                        <div>
                          <span className="text-[10px] font-bold text-[#5C6F84] uppercase tracking-wider block">
                            Claim Type
                          </span>
                          <span className="text-sm font-black text-navy capitalize mt-0.5 block">
                            {claim.type.replace('_', ' ')}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-black px-2.5 py-1 rounded-full uppercase border ${
                            claim.status === 'paid'
                              ? 'bg-green-50 text-green-700 border-green-200'
                              : 'bg-yellow-50 text-yellow-700 border-yellow-200'
                          }`}
                        >
                          {claim.status}
                        </span>
                      </div>

                      <div className="bg-gray-50 rounded-xl p-3 border border-gray-150/40 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] text-[#5C6F84] font-bold block">Flight Route</span>
                          <span className="text-xs font-extrabold text-navy">
                            {claim.booking.airline} • {claim.booking.flightNum}
                          </span>
                          <span className="text-[10px] text-navy/70 block font-semibold mt-0.5">
                            {claim.booking.depAirport} ➔ {claim.booking.arrAirport}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-[#5C6F84] font-bold block">Payout Value</span>
                          <span className="text-lg font-black text-navy">
                            {claim.currency} {(claim.amountCents / 100).toFixed(2)}
                          </span>
                        </div>
                      </div>

                      <div className="text-[10px] text-[#7A8BAA] font-semibold flex justify-between items-center pt-1">
                        <span>Filed: {new Date(claim.filedAt).toLocaleDateString()}</span>
                        {claim.paidAt && (
                          <span className="text-green-600 font-bold">
                            Paid: {new Date(claim.paidAt).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Gemma AI Search Tab */}
          {activeTab === 'nlp' && (
            <div className="space-y-6">
              <h3 className="text-xl font-black tracking-tight text-navy">
                Natural Language Flight Search
              </h3>
              
              <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm space-y-6">
                <div className="flex gap-3 items-start bg-green-50/50 border border-green-200/40 rounded-2xl p-4">
                  <span className="text-2xl">🤖</span>
                  <div>
                    <h4 className="text-xs font-bold text-green-800 uppercase tracking-wider">
                      Powered by Local Gemma (gemma4:12b)
                    </h4>
                    <p className="text-xs text-[#5C6F84] mt-1 leading-relaxed">
                      Enter travel search criteria below. Our local Gemma model parses relative dates and extracts structured trip parameters automatically.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleNlpSearch} className="space-y-4">
                  <div>
                    <label className="text-xs font-bold text-[#5C6F84] uppercase tracking-wider block mb-1">
                      Natural Language Search
                    </label>
                    <textarea
                      value={nlpQuery}
                      onChange={(e) => setNlpQuery(e.target.value)}
                      className="w-full h-24 p-4 text-sm border border-gray-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-green-500 font-medium"
                      placeholder="Type a travel request (e.g. Flight JFK to LHR next Monday for 2 people in business class)..."
                    />
                  </div>
                  
                  <button
                    type="submit"
                    disabled={nlpLoading}
                    className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-3 rounded-2xl text-sm transition shadow-sm disabled:opacity-50"
                  >
                    {nlpLoading ? 'Analyzing with Gemma...' : 'Search Flight Options'}
                  </button>
                </form>

                {nlpResult && (
                  <div className="space-y-6">
                    {nlpResult.ok ? (
                      <>
                        {/* Expedia-style Ticket Card for Search Result */}
                        <div className="bg-white rounded-3xl overflow-hidden border border-gray-200/80 shadow-sm">
                          {/* Ticket Header */}
                          <div className="bg-green-50/70 px-6 py-4 border-b border-green-200/40 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                            <div className="flex items-center gap-2">
                              <span className="bg-green-600 text-white text-[10px] font-black uppercase px-2.5 py-1 rounded-md tracking-wider">
                                Extracted Query
                              </span>
                              <span className="text-xs font-bold text-navy/70 line-clamp-1 max-w-md">
                                "{nlpResult.query || nlpQuery}"
                              </span>
                            </div>
                            <span className="text-xs font-black text-green-705">
                              Parsed by Gemma AI
                            </span>
                          </div>

                          {/* Flight Path Graphic */}
                          <div className="p-6 border-b border-gray-100">
                            <div className="flex flex-col sm:flex-row justify-between items-center gap-6">
                              <div className="text-center sm:text-left">
                                <span className="text-3xl font-black text-navy tracking-tight uppercase">
                                  {nlpResult.params?.origin || '???'}
                                </span>
                                <span className="text-xs font-semibold text-[#5C6F84] block mt-1">
                                  Origin Airport
                                </span>
                              </div>

                              <div className="flex-1 flex flex-col items-center justify-center px-4 max-w-xs">
                                <span className="text-[10px] font-bold text-green-600 uppercase tracking-widest bg-green-50 px-2 py-0.5 rounded-full">
                                  Flight Search
                                </span>
                                <div className="w-full flex items-center justify-between gap-1 mt-2 relative">
                                  <span className="w-1.5 h-1.5 rounded-full bg-green-600"></span>
                                  <div className="flex-1 h-0.5 bg-green-600 border-dashed border-green-500"></div>
                                  <span className="text-lg">✈️</span>
                                  <div className="flex-1 h-0.5 bg-green-600 border-dashed border-green-500"></div>
                                  <span className="w-1.5 h-1.5 rounded-full bg-green-600"></span>
                                </div>
                              </div>

                              <div className="text-center sm:text-right">
                                <span className="text-3xl font-black text-navy tracking-tight uppercase">
                                  {nlpResult.params?.destination || '???'}
                                </span>
                                <span className="text-xs font-semibold text-[#5C6F84] block mt-1">
                                  Destination Airport
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Parameters Grid */}
                          <div className="p-6 bg-gray-50/50 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs border-b border-gray-100">
                            <div>
                              <span className="text-[10px] text-[#5C6F84] font-bold uppercase tracking-wider block">
                                Departure Date
                              </span>
                              <span className="font-extrabold text-navy mt-0.5 block">
                                {nlpResult.params?.departDate ? new Date(nlpResult.params.departDate).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'Not specified'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#5C6F84] font-bold uppercase tracking-wider block">
                                Return Date
                              </span>
                              <span className="font-extrabold text-navy mt-0.5 block">
                                {nlpResult.params?.returnDate ? new Date(nlpResult.params.returnDate).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'One Way'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#5C6F84] font-bold uppercase tracking-wider block">
                                Cabin Class
                              </span>
                              <span className="font-extrabold text-navy mt-0.5 block capitalize">
                                {(nlpResult.params?.cabinClass || 'economy').replace('_', ' ')}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#5C6F84] font-bold uppercase tracking-wider block">
                                Travelers
                              </span>
                              <span className="font-extrabold text-navy mt-0.5 block">
                                {nlpResult.params?.passengers || 1} { (nlpResult.params?.passengers || 1) > 1 ? 'Passengers' : 'Passenger' }
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#5C6F84] font-bold uppercase tracking-wider block">
                                Seat Preference
                              </span>
                              <span className="font-extrabold text-navy mt-0.5 block capitalize">
                                {nlpResult.params?.seatPref || 'No preference'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#5C6F84] font-bold uppercase tracking-wider block">
                                Max Budget
                              </span>
                              <span className="font-extrabold text-navy mt-0.5 block">
                                {nlpResult.params?.maxBudget ? `$${nlpResult.params.maxBudget}` : 'No limit'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#5C6F84] font-bold uppercase tracking-wider block">
                                Add Hotel
                              </span>
                              <span className="font-extrabold text-navy mt-0.5 block">
                                {nlpResult.params?.addHotel ? 'Yes ✅' : 'No ❌'}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#5C6F84] font-bold uppercase tracking-wider block">
                                Add Rental Car
                              </span>
                              <span className="font-extrabold text-navy mt-0.5 block">
                                {nlpResult.params?.addCar ? 'Yes ✅' : 'No ❌'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Expedia-style Available Flights Section */}
                        <div className="space-y-4 pt-2">
                          <h4 className="text-sm font-black text-navy uppercase tracking-wider">
                            Available Flight Options ({getMockFlights(nlpResult.params).length})
                          </h4>

                          <div className="space-y-3">
                            {getMockFlights(nlpResult.params).map((flight) => (
                              <div
                                key={flight.id}
                                className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm hover:shadow-md transition duration-200 flex flex-col md:flex-row justify-between items-center gap-6"
                              >
                                {/* Airline Details */}
                                <div className="flex items-center gap-3 w-full md:w-auto">
                                  <span className="text-3xl bg-gray-50 w-12 h-12 rounded-2xl flex items-center justify-center border border-gray-100 shadow-inner">
                                    {flight.logo}
                                  </span>
                                  <div>
                                    <span className="text-sm font-black text-navy block">
                                      {flight.airline}
                                    </span>
                                    <span className="text-xs font-bold text-[#5C6F84]">
                                      {flight.flightNum} • {flight.stops}
                                    </span>
                                  </div>
                                </div>

                                {/* Flight Timeline */}
                                <div className="flex-1 flex items-center justify-between gap-6 w-full max-w-sm">
                                  <div className="text-left">
                                    <span className="text-sm font-black text-navy">{flight.depTime}</span>
                                    <span className="text-[10px] font-bold text-[#5C6F84] block uppercase">{nlpResult.params?.origin || 'JFK'}</span>
                                  </div>
                                  <div className="flex-1 flex flex-col items-center">
                                    <span className="text-[10px] text-[#5C6F84] font-bold">{flight.duration}</span>
                                    <div className="w-full h-0.5 bg-gray-200 relative mt-1">
                                      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-gray-300"></div>
                                    </div>
                                    <span className="text-[9px] text-[#7A8BAA] font-bold mt-1">Direct</span>
                                  </div>
                                  <div className="text-right">
                                    <span className="text-sm font-black text-navy">{flight.arrTime}</span>
                                    <span className="text-[10px] font-bold text-[#5C6F84] block uppercase">{nlpResult.params?.destination || 'LAX'}</span>
                                  </div>
                                </div>

                                {/* Booking Action */}
                                <div className="flex items-center justify-between md:justify-end gap-6 w-full md:w-auto border-t md:border-t-0 pt-4 md:pt-0 border-gray-100">
                                  <div className="text-left md:text-right">
                                    <span className="text-[10px] text-[#5C6F84] font-bold block">Total Price</span>
                                    <span className="text-xl font-black text-navy">
                                      ${flight.price}
                                    </span>
                                  </div>
                                  <button className="bg-[#0057B8] hover:bg-[#004799] text-white font-extrabold text-xs px-5 py-3 rounded-2xl transition shadow-sm hover:scale-[1.02] active:scale-[0.98]">
                                    Select
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Developer JSON View (Collapsible) */}
                        <details className="group border border-gray-200/60 rounded-2xl bg-gray-50 overflow-hidden mt-4">
                          <summary className="list-none flex justify-between items-center p-4 cursor-pointer select-none font-bold text-xs text-navy/70 hover:bg-gray-100 transition">
                            <span>Show Developer Raw JSON Output</span>
                            <span className="transition-transform group-open:rotate-180">▼</span>
                          </summary>
                          <div className="p-4 border-t border-gray-200/60 bg-[#1E293B]">
                            <pre className="text-xs text-green-300 font-mono overflow-auto max-h-64 leading-relaxed scrollbar-thin">
                              {JSON.stringify(nlpResult.params, null, 2)}
                            </pre>
                          </div>
                        </details>
                      </>
                    ) : (
                      <div className="bg-red-50 border border-red-200 rounded-3xl p-6 text-center">
                        <span className="text-3xl">⚠️</span>
                        <h4 className="text-base font-bold text-red-800 mt-2">Search Analysis Failed</h4>
                        <p className="text-xs text-red-600 mt-1">
                          Error: {nlpResult.error || 'Could not parse query.'}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

        </div>

        {/* Right Column: Simulator Control Panel */}
        <div className="space-y-6">
          <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm space-y-6">
            <div>
              <h3 className="text-lg font-black text-navy flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-orange animate-pulse"></span>
                Disruption Simulator
              </h3>
              <p className="text-xs text-[#7A8BAA] mt-1 font-semibold leading-relaxed">
                Test the automation engine by simulating real-time flight disruptions.
              </p>
            </div>

            <form onSubmit={handleSimulateDisruption} className="space-y-4">
              <div>
                <label className="text-[10px] font-bold text-[#7A8BAA] uppercase tracking-wide block mb-1">
                  Flight ID
                </label>
                <input
                  type="text"
                  value={simFlightNum}
                  onChange={(e) => setSimFlightNum(e.target.value)}
                  className="w-full p-3 text-xs border border-gray-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-orange font-bold text-navy"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-[#7A8BAA] uppercase tracking-wide block mb-1">
                  Alert Trigger Type
                </label>
                <select
                  value={simType}
                  onChange={(e) => setSimType(e.target.value)}
                  className="w-full p-3 text-xs border border-gray-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-orange font-bold text-navy bg-white"
                >
                  <option value="cancelled">Cancelled Webhook</option>
                  <option value="delayed">Delayed (&gt;30 mins)</option>
                  <option value="diverted">Diverted Webhook</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full bg-[#0057B8] hover:bg-[#004799] text-white font-bold py-3 rounded-2xl text-xs transition shadow-sm"
              >
                Fire Webhook Alert
              </button>
            </form>

            {simStatus && (
              <div className="text-center text-xs font-bold text-[#E8611A] bg-orange-pale/50 border border-orange-pale/60 rounded-xl py-3 px-2 leading-relaxed">
                {simStatus}
              </div>
            )}
          </div>
        </div>

      </section>
    </main>
  )
}

export default function DashboardPage() {
  return (
    <ClerkProvider>
      <div className="fixed right-4 top-4 z-50"><UserButton afterSignOutUrl="/" /></div>
      <DashboardContent />
    </ClerkProvider>
  )
}
