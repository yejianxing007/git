import {useMemo} from 'react'

const COLORS = [
  '#FF8C42',
  '#FF9500',
  '#34C759',
  '#007AFF',
  '#FFD60A',
  '#FF2D55',
  '#AF52DE',
  '#5AC8FA',
]

export type ConfettiBurstProps = {
  /** 变化时重新喷射一批粒子 */
  burstId: number
  /** light=步骤切换 medium=勾选 success=完成大礼花 */
  intensity?: 'light' | 'medium' | 'success'
  className?: string
}

export function ConfettiBurst({burstId, intensity = 'medium', className = ''}: ConfettiBurstProps) {
  const count = intensity === 'success' ? 72 : intensity === 'medium' ? 36 : 18

  const particles = useMemo(() => {
    if (burstId <= 0) return []
    return Array.from({length: count}, (_, i) => {
      const fromTop = intensity === 'success' && i % 3 === 0
      return {
        id: `${burstId}-${i}`,
        left: 8 + Math.random() * 84,
        top: fromTop ? -8 - Math.random() * 12 : 20 + Math.random() * 40,
        delay: Math.random() * (intensity === 'success' ? 0.5 : 0.25),
        duration: 1.1 + Math.random() * 1.4,
        drift: (Math.random() - 0.5) * 120,
        rotate: Math.random() * 720,
        color: COLORS[i % COLORS.length],
        w: 5 + Math.floor(Math.random() * 7),
        h: 4 + Math.floor(Math.random() * 10),
        round: i % 4 === 0,
      }
    })
  }, [burstId, count, intensity])

  if (!particles.length) return null

  return (
    <div className={`pointer-events-none fixed inset-0 z-[45] overflow-hidden ${className}`}>
      {particles.map((p) => (
        <div
          key={p.id}
          className="absolute animate-confetti-fall"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: `${p.w}px`,
            height: `${p.h}px`,
            background: p.color,
            borderRadius: p.round ? '50%' : '2px',
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            ['--confetti-drift' as string]: `${p.drift}px`,
            ['--confetti-rotate' as string]: `${p.rotate}deg`,
          }}
        />
      ))}
    </div>
  )
}
