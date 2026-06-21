'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'

type TraceEvent = {
  turn: number
  kind: 'thought' | 'action' | 'observation' | 'guardrail' | 'complete'
  message: string
  tool?: string
}

type AgentResult = {
  status: string
  summary: string
  turns: number
  toolsUsed: string[]
  trace: TraceEvent[]
}

type TurnGroup = {
  turn: number
  tool?: string
  thought?: string
  observation?: string
  complete?: string
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'
const TEMPORAL_UI_URL = process.env.NEXT_PUBLIC_TEMPORAL_UI_URL ?? 'http://localhost:8080'

function Icon({ name, className = 'h-4 w-4' }: { name: 'activity' | 'shield' | 'route' | 'brain' | 'clock' | 'arrow' | 'check' | 'external'; className?: string }) {
  const paths = {
    activity: <path d="M3 12h3l2-5 4 10 2-5h7" />,
    shield: <path d="M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6l-7-3Zm-3 9 2 2 4-4" />,
    route: <><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h2a4 4 0 0 0 4-4v-4a4 4 0 0 1 4-4" /></>,
    brain: <><path d="M9.5 4.5A3 3 0 0 0 5 7v1a3 3 0 0 0-1 5.2A3 3 0 0 0 7 18h2.5M14.5 4.5A3 3 0 0 1 19 7v1a3 3 0 0 1 1 5.2A3 3 0 0 1 17 18h-2.5M12 3v18" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    arrow: <path d="m9 18 6-6-6-6" />,
    check: <path d="m5 12 4 4L19 6" />,
    external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" /></>,
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>{paths[name]}</svg>
}

function formatTool(tool?: string) {
  if (!tool) return 'Recovery complete'
  return tool.split('_').map((part) => part[0].toUpperCase() + part.slice(1)).join(' ')
}

function groupTrace(trace: TraceEvent[]): TurnGroup[] {
  const groups = new Map<number, TurnGroup>()
  trace.forEach((event) => {
    const group = groups.get(event.turn) ?? { turn: event.turn }
    group.tool = group.tool ?? event.tool
    if (event.kind === 'thought') group.thought = event.message
    if (event.kind === 'observation') group.observation = event.message
    if (event.kind === 'complete' || event.kind === 'guardrail') group.complete = event.message
    groups.set(event.turn, group)
  })
  return Array.from(groups.values())
}

export default function AgentPage() {
  const [result, setResult] = useState<AgentResult | null>(null)
  const [running, setRunning] = useState(false)
  const [autoRecover, setAutoRecover] = useState(true)
  const [error, setError] = useState('')
  const turnGroups = useMemo(() => groupTrace(result?.trace ?? []), [result])

  const runAgent = async () => {
    setRunning(true)
    setError('')
    setResult(null)
    try {
      const response = await fetch(`${API_URL}/api/agent/demo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoRecover }),
      })
      if (!response.ok) throw new Error(`Agent API returned ${response.status}`)
      const data = await response.json()
      setResult(data.result)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to run the agent')
    } finally {
      setRunning(false)
    }
  }

  const completed = result?.status === 'completed'
  const statusLabel = running ? 'Reasoning' : result ? result.status.replace('_', ' ') : 'Ready'

  return (
    <main className="min-h-screen bg-[#F3F5F8] text-[#0C1D3A] antialiased">
      <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/95 backdrop-blur-xl">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between px-5 lg:px-8">
          <div className="flex items-center gap-10">
            <Link href="/" className="flex items-center gap-2.5" aria-label="Floyage home">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E8611A] font-serif text-lg font-bold text-white shadow-[0_6px_16px_rgba(232,97,26,.25)]">F</span>
              <span className="font-serif text-[22px] font-bold tracking-[-0.02em]">floyage<span className="text-[#E8611A]">.</span></span>
            </Link>
            <nav className="hidden items-center gap-1 md:flex">
              <Link href="/dashboard" className="rounded-lg px-3.5 py-2 text-sm font-semibold text-slate-500 transition hover:bg-slate-50 hover:text-[#0C1D3A]">Operations</Link>
              <Link href="/agent" className="rounded-lg bg-[#FFF0E8] px-3.5 py-2 text-sm font-bold text-[#D95511]">Recovery agent</Link>
              <a href="#architecture" className="rounded-lg px-3.5 py-2 text-sm font-semibold text-slate-500 transition hover:bg-slate-50 hover:text-[#0C1D3A]">Architecture</a>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-xs font-bold text-emerald-700 sm:flex">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>
              Runtime online
            </span>
            <a href={TEMPORAL_UI_URL} target="_blank" rel="noreferrer" className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-600 shadow-sm transition hover:border-slate-300 lg:flex">Temporal <Icon name="external" /></a>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden bg-[#0C1D3A] text-white">
        <div className="absolute inset-0 opacity-50 [background:radial-gradient(circle_at_82%_18%,#244978_0,transparent_32%),radial-gradient(circle_at_8%_100%,#172F55_0,transparent_38%)]" />
        <div className="relative mx-auto grid max-w-7xl gap-9 px-5 py-12 lg:grid-cols-[1.25fr_.75fr] lg:items-center lg:px-8 lg:py-14">
          <div>
            <div className="mb-4 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#FF9B66]"><Icon name="brain" className="h-4 w-4" /> Autonomous operations</div>
            <h1 className="max-w-3xl font-serif text-4xl font-bold leading-[1.05] tracking-[-0.035em] md:text-[52px]">Agentic disruption recovery, in real time.</h1>
            <p className="mt-4 max-w-2xl text-[15px] leading-7 text-slate-300">Floyage observes the live itinerary, chooses the next best tool, learns from every result, and stops at traveler-defined safety boundaries.</p>
          </div>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 shadow-2xl shadow-black/10">
            {[
              ['Agent state', statusLabel, 'activity'],
              ['Planner', 'Policy v1', 'brain'],
              ['Tool calls', String(result?.toolsUsed.length ?? 10), 'route'],
              ['Safety budget', `${result?.turns ?? 0} / 14`, 'shield'],
            ].map(([label, value, icon]) => (
              <div key={label} className="bg-[#152A4A]/90 p-5">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400"><Icon name={icon as 'activity'} className="h-3.5 w-3.5" />{label}</div>
                <div className="mt-2 font-serif text-xl font-bold capitalize text-white">{value}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-8 lg:px-8 lg:py-10">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Recovery workspace</p><h2 className="mt-1 font-serif text-2xl font-bold tracking-tight">Active disruption resolution</h2></div>
          <div className="hidden items-center gap-2 text-xs font-semibold text-slate-500 sm:flex"><span className="h-2 w-2 rounded-full bg-[#E8611A]" /> AA100 · detected moments ago</div>
        </div>

        <div className="grid gap-6 xl:grid-cols-[390px_1fr]">
          <aside className="space-y-5">
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_12px_35px_rgba(15,31,61,.07)]">
              <div className="flex items-center justify-between border-b border-orange-100 bg-[#FFF5EF] px-5 py-3.5">
                <span className="rounded-md bg-[#E8611A] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white">Cancelled</span>
                <span className="text-[11px] font-bold text-[#C14B0D]">ATC restrictions</span>
              </div>
              <div className="p-6">
                <div className="grid grid-cols-[1fr_120px_1fr] items-center gap-2">
                  <div><div className="font-serif text-3xl font-bold">JFK</div><div className="mt-1 text-[11px] font-semibold text-slate-500">New York</div></div>
                  <div className="text-center"><span className="rounded-full bg-orange-50 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-[#E8611A]">Disrupted</span><div className="mt-2 flex items-center"><span className="h-1.5 w-1.5 rounded-full bg-[#E8611A]" /><span className="h-px flex-1 bg-[#E8611A]" /><span className="mx-1 text-sm text-[#E8611A]">✈</span><span className="h-px flex-1 bg-[#E8611A]" /><span className="h-1.5 w-1.5 rounded-full bg-[#E8611A]" /></div></div>
                  <div className="text-right"><div className="font-serif text-3xl font-bold">LHR</div><div className="mt-1 text-[11px] font-semibold text-slate-500">London</div></div>
                </div>
                <div className="mt-6 grid grid-cols-3 gap-2 border-t border-slate-100 pt-4">
                  {[["Flight", "AA100"], ["Cabin", "Business"], ["Travelers", "2 adults"]].map(([label, value]) => <div key={label}><div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{label}</div><div className="mt-1 text-xs font-bold">{value}</div></div>)}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {['Hotel linked', 'Car linked', '2 contacts'].map((item) => <span key={item} className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600"><Icon name="check" className="h-3 w-3 text-emerald-600" />{item}</span>)}
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-[0_12px_35px_rgba(15,31,61,.06)]">
              <div className="flex items-start justify-between gap-4">
                <div><div className="flex items-center gap-2 text-sm font-black"><Icon name="shield" className="h-4 w-4 text-[#E8611A]" />Traveler authority</div><p className="mt-1 text-xs leading-5 text-slate-500">Allow booking when an option satisfies the recovery policy.</p></div>
                <label className="relative mt-1 inline-flex cursor-pointer items-center">
                  <input aria-label="Auto-rebook" type="checkbox" checked={autoRecover} onChange={(event) => setAutoRecover(event.target.checked)} className="peer sr-only" />
                  <span className="h-6 w-11 rounded-full bg-slate-200 transition peer-checked:bg-[#E8611A] after:absolute after:left-[3px] after:top-[3px] after:h-[18px] after:w-[18px] after:rounded-full after:bg-white after:shadow-sm after:transition peer-checked:after:translate-x-5" />
                </label>
              </div>
              <button onClick={runAgent} disabled={running} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#E8611A] px-5 py-3.5 text-sm font-black text-white shadow-[0_10px_22px_rgba(232,97,26,.22)] transition hover:-translate-y-0.5 hover:bg-[#D95511] disabled:translate-y-0 disabled:opacity-60">
                {running ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />Agent is reasoning</> : <>Run recovery agent <Icon name="arrow" /></>}
              </button>
              {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-600">{error}</p>}
            </div>

            <div id="architecture" className="grid grid-cols-3 overflow-hidden rounded-2xl border border-slate-200 bg-white text-center shadow-sm">
              {[["Memory", "Per run"], ["Runtime", "Temporal"], ["Limit", "14 turns"]].map(([label, value], index) => <div key={label} className={`p-3.5 ${index ? 'border-l border-slate-100' : ''}`}><div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{label}</div><div className="mt-1 text-[11px] font-black">{value}</div></div>)}
            </div>
          </aside>

          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_12px_35px_rgba(15,31,61,.07)]">
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-6 py-5 md:px-7">
              <div><div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400"><Icon name="activity" className="h-3.5 w-3.5" /> Live decision timeline</div><h2 className="mt-1 font-serif text-2xl font-bold">Agent working memory</h2></div>
              <span className={`rounded-full border px-3 py-1.5 text-[10px] font-black uppercase tracking-wider ${completed ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : result ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>{statusLabel}</span>
            </div>

            {!result && !running && (
              <div className="grid min-h-[510px] place-items-center px-6 py-12 text-center">
                <div>
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-orange-100 bg-[#FFF5EF] text-[#E8611A] shadow-sm"><Icon name="brain" className="h-8 w-8" /></div>
                  <h3 className="mt-5 font-serif text-xl font-bold">Ready to resolve AA100</h3>
                  <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">Start the agent to watch it inspect context, select tools, evaluate observations, and enforce traveler policy.</p>
                  <div className="mx-auto mt-8 flex max-w-lg items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400"><span className="rounded-lg border border-slate-200 px-3 py-2">Observe</span><Icon name="arrow" /><span className="rounded-lg border border-slate-200 px-3 py-2">Decide</span><Icon name="arrow" /><span className="rounded-lg border border-slate-200 px-3 py-2">Act</span></div>
                </div>
              </div>
            )}
            {running && <div className="grid min-h-[510px] place-items-center"><div className="text-center"><div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-orange-100 border-t-[#E8611A]" /><p className="mt-4 text-sm font-bold">Evaluating the next best action…</p></div></div>}

            {result && (
              <div className="px-5 py-5 md:px-7 md:py-6">
                <div className="mb-5 grid grid-cols-3 gap-3">
                  {[["Turns", result.turns], ["Tools used", result.toolsUsed.length], ["Policy", autoRecover ? "Auto" : "Approval"]].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3"><div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{label}</div><div className="mt-1 font-serif text-lg font-bold">{value}</div></div>)}
                </div>
                <div className="relative space-y-1 before:absolute before:bottom-5 before:left-[19px] before:top-5 before:w-px before:bg-slate-200">
                  {turnGroups.map((group, index) => {
                    const isFinal = Boolean(group.complete)
                    return (
                      <div key={group.turn} className="relative grid grid-cols-[40px_1fr] gap-3 py-2">
                        <div className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-4 border-white text-xs font-black ${isFinal ? completed ? 'bg-emerald-500 text-white' : 'bg-amber-400 text-[#684400]' : 'bg-[#EEF3F8] text-slate-600'}`}>{isFinal ? <Icon name={completed ? 'check' : 'shield'} className="h-4 w-4" /> : group.turn}</div>
                        <div className={`rounded-2xl border p-4 ${isFinal ? completed ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-200 bg-amber-50/60' : 'border-slate-150 bg-white'}`}>
                          <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><span className="text-[9px] font-black uppercase tracking-wider text-slate-400">Turn {group.turn}</span><span className="text-sm font-black">{formatTool(group.tool)}</span></div>{group.tool && <code className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-500">{group.tool}</code>}</div>
                          {group.thought && <p className="mt-2 text-xs leading-5 text-slate-500"><span className="font-bold text-slate-700">Decision: </span>{group.thought}</p>}
                          {group.observation && <div className="mt-2 flex gap-2 rounded-lg bg-emerald-50/70 px-3 py-2 text-xs leading-5 text-emerald-800"><Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{group.observation}</span></div>}
                          {group.complete && <p className="mt-2 text-sm font-bold leading-5">{group.complete}</p>}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-5">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 text-[11px] font-semibold text-slate-400 lg:px-8"><span>Floyage agent runtime · local safe demo</span><span>Observe → decide → act → verify</span></div>
      </footer>
    </main>
  )
}
