import { create } from 'zustand'
import type { RecoveryRun, StepStatus, RecoveryStepType } from '@floyage/types'

interface RecoveryStore {
  run: RecoveryRun | null
  isRunning: boolean
  setRun: (run: RecoveryRun) => void
  updateStep: (stepType: RecoveryStepType, status: StepStatus) => void
  reset: () => void
}

export const useRecoveryStore = create<RecoveryStore>((set) => ({
  run: null,
  isRunning: false,

  setRun: (run) => set({ run, isRunning: run.status === 'running' }),

  updateStep: (stepType, status) =>
    set((state) => ({
      run: state.run
        ? {
            ...state.run,
            steps: state.run.steps.map((s) =>
              s.type === stepType ? { ...s, status } : s
            ),
          }
        : null,
    })),

  reset: () => set({ run: null, isRunning: false }),
}))
