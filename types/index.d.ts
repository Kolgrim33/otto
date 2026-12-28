export type Outcome = 'pass' | 'fail' | 'unclear' | 'running'
export type Verdict = 'pass' | 'fail' | 'unsure'
export type Check = { command: string; outcome: Outcome; why?: string }
export type Proof = { verdict: Verdict; checks: Check[]; unverified: string[]; changed: number; still: string }

declare module 'claude-code' {
  interface PluginState {
    'proof-card': { proof: Proof | null }
  }
}
