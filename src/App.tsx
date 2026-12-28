import { useEffect, useRef, useState } from 'react'
import { MEMORY_LINES, SnowGame, type UiSnapshot } from './game/engine'
import './index.css'

const initialUi: UiSnapshot = {
  state: 'TITLE',
  variantName: '',
  memories: [],
  memoryIndex: 0,
  quote: '',
  canSkip: false,
  time: 0,
  best: null,
  pbDelta: null,
  hint: false,
  endingCard: false,
  board: [],
  boardRank: null,
  mission: { title: 'Memory 1 of 3', steps: [] },
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<SnowGame | null>(null)
  const [ui, setUi] = useState<UiSnapshot>(initialUi)
  useEffect(() => {
    if (!mountRef.current) return
    const game = new SnowGame(mountRef.current, setUi)
    gameRef.current = game
    return () => { gameRef.current?.dispose(); gameRef.current = null }
  }, [])
  return (
    <div className="game-root" id="game-canvas-wrap" style={{ touchAction: 'none' }}>
      <div ref={mountRef} className="canvas-mount" />
      <div className="vignette" /><div className="grain" />
      {ui.state === 'TITLE' && <div className="overlay title-overlay" style={{ pointerEvents: 'none' }}>
        <div className="title-block"><h1 className="game-title">WHAT THE SNOW <span>KEPT</span></h1></div>
        <div className="credit">Made by Pawan</div>
      </div>}
      {ui.state === 'MEMORY' && <div className="overlay memory-overlay" style={{ pointerEvents: 'none' }}>
        <div className="letterbox top" /><div className="letterbox bottom" />
        <div className="memory-line" role="status"><p>“{ui.quote || MEMORY_LINES[ui.memoryIndex]}”</p></div>
      </div>}
      {ui.hint && ui.state === 'RUN' && <div className="overlay hint-overlay" style={{ pointerEvents: 'none' }}>
        <div className="hint-card">Tap to get back up</div>
      </div>}
      {ui.state === 'RESULTS' && <div className="overlay results-overlay"><div className="results-card">
        {ui.endingCard && <div className="ending-card"><span className="ending-tag">THE MOUNTAIN REMEMBERS</span></div>}
        <div className="results-memories" aria-label={ui.memories.length + ' memories found'}>✦ ✦ ✦</div>
        <div className="results-time">{ui.time.toFixed(1)}s</div>
        <div className="results-delta">{ui.pbDelta === null ? 'First journey' : (ui.pbDelta >= 0 ? '+' : '') + ui.pbDelta.toFixed(1) + 's vs best'}</div>
        <button className="retry-btn" onClick={() => gameRef.current?.retryRun()}>{ui.daily ? 'RETRY ROUTE' : 'RETRY STORY'}</button>
        {!ui.daily && <button className="title-btn" onClick={() => { if (gameRef.current) gameRef.current = gameRef.current.startDaily() }}>TODAY’S ROUTE · {ui.dailyRouteName} · {ui.variantName}</button>}
      </div></div>}
    </div>
  )
}
