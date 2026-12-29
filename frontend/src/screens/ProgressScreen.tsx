import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card } from '@/components/ui/card'
import * as api from '@/lib/api'
import { useSettings } from '@/lib/settings-context'
import type { DailyMetric, HistoryWorkout } from '@/lib/types'
import { cn } from '@/lib/utils'
import {
  bodyweightSeries,
  latestBodyweight,
  selectWindow,
  sessionCount,
  topExercises,
  weeklyVolume,
} from '@/lib/progress'
import { formatKg } from '@/lib/workout-utils'

// Chart palette (DESIGN.md §2): teal weight bars, violet reps/bodyweight,
// ticks #94a3b8, axis #334155, dark tooltip boxes.
const AXIS = '#334155'
const TICK = '#94a3b8'
const TEAL = '#2dd4bf'
const VIOLET = '#a78bfa'
const TOOLTIP_STYLE = {
  background: '#0f1b33',
  border: '1px solid #1e293b',
  borderRadius: 8,
  fontSize: 12,
}

function StatCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Card className="gap-1 border-slate-800 bg-[#0f1b33] py-3 ring-slate-800">
      <div className="px-4">
        <div className="text-xs text-slate-500">{label}</div>
        <div className="mt-1 text-xl font-semibold text-slate-100">{value}</div>
        <div className="mt-0.5 text-xs text-slate-500">{sub}</div>
      </div>
    </Card>
  )
}

/** yyyy-mm-dd → mm-dd for compact chart ticks. */
const dateTick = (d: string) => d.slice(5)

export function ProgressScreen() {
  // Fixed at mount (lazy initializer keeps render pure).
  const [now] = useState(() => new Date())
  const { settings } = useSettings()
  const [workouts, setWorkouts] = useState<HistoryWorkout[] | null>(null)
  const [metrics, setMetrics] = useState<DailyMetric[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    Promise.all([api.listWorkouts(), api.listDailyMetrics()]).then(([ws, ms]) => {
      if (!live) return
      setWorkouts(ws)
      setMetrics(ms)
    })
    return () => {
      live = false
    }
  }, [])

  const activeWindow = workouts ? selectWindow(workouts, now) : null
  const exercises = activeWindow ? topExercises(activeWindow.workouts) : []
  // Default to the most-done exercise; clicking a pill switches the chart.
  const selected = exercises.find((e) => e.exerciseId === selectedId) ?? exercises[0] ?? null
  const latest = latestBodyweight(metrics)
  const bwSeries = bodyweightSeries(metrics)

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-100">Progress</h1>

      {!workouts ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatCard
              label="Weekly volume"
              value={`${formatKg(weeklyVolume(workouts, now))} kg`}
              sub="last 7 days"
            />
            <StatCard
              label="Bodyweight"
              value={latest ? `${formatKg(latest.kg)} kg` : '—'}
              sub={latest ? `as of ${latest.date}` : 'no data yet'}
            />
            <StatCard
              label="Sessions"
              value={String(sessionCount(workouts, now))}
              sub={`last 4 weeks · goal ${settings.weeklyGoal * 4}`}
            />
          </div>

          <Card className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800">
            <div className="px-4">
              <h2 className="font-medium text-slate-100">Exercise improvement</h2>
              {activeWindow && activeWindow.days !== 90 && (
                <p className="mt-0.5 text-xs text-slate-500">
                  Showing the last {activeWindow.days} days
                </p>
              )}
            </div>
            {exercises.length === 0 ? (
              <p className="px-4 pb-2 text-sm text-slate-500">
                No workouts yet — log one on the Log tab.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2 px-4" role="group" aria-label="Exercises">
                  {exercises.map((ex) => {
                    const active = selected?.exerciseId === ex.exerciseId
                    return (
                      <button
                        key={ex.exerciseId}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedId(ex.exerciseId)}
                        className={cn(
                          'inline-flex h-9 items-center gap-2 rounded-full border px-3 text-sm transition-colors',
                          active
                            ? 'border-teal-500 bg-teal-500/15 text-teal-300'
                            : 'border-slate-700 bg-[#16243f] text-slate-300 hover:bg-slate-800',
                        )}
                      >
                        <span>{ex.name}</span>
                        <span
                          className={cn(
                            'text-xs font-medium',
                            ex.improvementPct == null
                              ? 'text-slate-500'
                              : ex.improvementPct > 0
                                ? 'text-emerald-400'
                                : ex.improvementPct < 0
                                  ? 'text-rose-400'
                                  : 'text-slate-400',
                          )}
                        >
                          {ex.improvementPct == null
                            ? '—'
                            : `${ex.improvementPct > 0 ? '+' : ''}${Math.round(ex.improvementPct)}%`}
                        </span>
                      </button>
                    )
                  })}
                </div>
                {selected && (
                  <div className="px-2 pb-2">
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart
                        data={selected.series}
                        margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid stroke={AXIS} vertical={false} />
                        <XAxis
                          dataKey="date"
                          tickFormatter={dateTick}
                          tick={{ fill: TICK, fontSize: 12 }}
                          axisLine={{ stroke: AXIS }}
                          tickLine={false}
                        />
                        <YAxis
                          yAxisId="kg"
                          orientation="left"
                          tick={{ fill: TICK, fontSize: 12 }}
                          axisLine={{ stroke: AXIS }}
                          tickLine={false}
                        />
                        <YAxis
                          yAxisId="reps"
                          orientation="right"
                          tick={{ fill: TICK, fontSize: 12 }}
                          axisLine={{ stroke: AXIS }}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          labelStyle={{ color: '#f1f5f9' }}
                          itemStyle={{ color: '#e2e8f0' }}
                          cursor={{ fill: '#16243f' }}
                        />
                        <Bar
                          yAxisId="kg"
                          dataKey="topKg"
                          name="Top set (kg)"
                          fill={TEAL}
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          yAxisId="reps"
                          dataKey="totalReps"
                          name="Total reps"
                          fill={VIOLET}
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                    <p className="px-2 text-xs text-slate-500">
                      {selected.name} · {selected.sessions} sessions · top-set kg (teal) + total
                      reps (violet)
                    </p>
                  </div>
                )}
              </>
            )}
          </Card>

          <Card className="gap-3 border-slate-800 bg-[#0f1b33] ring-slate-800">
            <div className="px-4">
              <h2 className="font-medium text-slate-100">Bodyweight trend</h2>
            </div>
            {bwSeries.length === 0 ? (
              <p className="px-4 pb-2 text-sm text-slate-500">
                No bodyweight data yet — add check-ins on the Daily tab.
              </p>
            ) : (
              <div className="px-2 pb-2">
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={bwSeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke={AXIS} vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={dateTick}
                      tick={{ fill: TICK, fontSize: 12 }}
                      axisLine={{ stroke: AXIS }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={['dataMin - 2', 'dataMax + 2']}
                      tick={{ fill: TICK, fontSize: 12 }}
                      axisLine={{ stroke: AXIS }}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelStyle={{ color: '#f1f5f9' }}
                      itemStyle={{ color: '#e2e8f0' }}
                      cursor={{ fill: '#16243f' }}
                    />
                    <Bar dataKey="kg" name="Bodyweight (kg)" fill={VIOLET} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  )
}
