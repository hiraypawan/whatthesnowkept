import { useEffect, useRef, useState } from 'react'
import { MEMORY_LINES, SHARE_LINE, SnowGame, type UiSnapshot } from './game/engine'
import './index.css'

const initialUi: UiSnapshot = {
  state: 'TITLE',
  variantName: '',
  dailyRouteName: '',
  daily: false,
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

const GUIDE_KEY = 'wtsk:guide-seen'

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<SnowGame | null>(null)
  const [ui, setUi] = useState<UiSnapshot>(initialUi)
  const [guideOpen, setGuideOpen] = useState(false)
  const [dailyUnlocked, setDailyUnlocked] = useState(false)

  useEffect(() => {
    if (!mountRef.current) return
    const game = new SnowGame(mountRef.current, setUi)
    gameRef.current = game
    return () => {
      game.dispose()
      gameRef.current = null
    }
  }, [])

  // campaign unlock + first-visit guide
  useEffect(() => {
    try {
      setDailyUnlocked(localStorage.getItem('wtsk:campaign-finished') === 'true')
      if (localStorage.getItem(GUIDE_KEY) !== '1') setGuideOpen(true)
    } catch {
      /* noop */
    }
  }, [ui.state])

  const closeGuide = () => {
    setGuideOpen(false)
    try {
      localStorage.setItem(GUIDE_KEY, '1')
    } catch {
      /* noop */
    }
  }

  const startStory = () => {
    setGuideOpen(false)
    gameRef.current?.startStory()
  }

  const startDaily = () => {
    const current = gameRef.current
    if (!current) return
    const next = current.startDaily()
    if (next !== current) gameRef.current = next
  }

  return (
    <div className="game-root" id="game-canvas-wrap" style={{ touchAction: 'none' }}>
      <div ref={mountRef} className="canvas-mount" />
      <div className="vignette" />
      <div className="grain" />

      {/* HUD during RUN */}
      {ui.state === 'RUN' && (
        <div className="hud">
          <div className="hud-left">
            <span className="hud-objective">Find what the snow kept</span>
            <div className="hud-pips">
              {[0, 1, 2].map((i) => (
                <span key={i} className={`hud-pip ${ui.memories.includes(i) ? 'found' : ''}`}>
                  ✦
                </span>
              ))}
            </div>
          </div>
          <div className="hud-timer">{ui.time.toFixed(1)}s</div>
        </div>
      )}

      {/* TITLE */}
      {ui.state === 'TITLE' && !guideOpen && (
        <div className="overlay title-overlay">
          <div className="title-block">
            <h1 className="game-title">
              WHAT THE SNOW <span>KEPT</span>
            </h1>
            <p className="title-tagline">
              The snow kept their footprints. Dig them up before the mountain takes them back.
            </p>
            <p className="title-tap">tap anywhere to begin</p>
            <button className="title-play" onClick={startStory}>
              PLAY
            </button>
          </div>
          <div className="title-actions">
            <button
              className="guide-btn"
              onClick={(e) => {
                e.stopPropagation()
                setGuideOpen(true)
              }}
            >
              HOW TO PLAY
            </button>
            <p className="title-keys">
              <b>WASD</b> / <b>arrow keys</b> walk · <b>Shift</b> run · <b>Space</b> jump · <b>E</b> dig ·{' '}
              <b>Enter</b> play
            </p>
          </div>
          <div className="today-route">
            <span className="today-label">TODAY’S ROUTE</span>
            <span className="today-name">{ui.dailyRouteName || ui.variantName}</span>
            {dailyUnlocked && (
              <button className="daily-btn" onClick={startDaily}>
                PLAY TODAY’S ROUTE
              </button>
            )}
          </div>
          <div className="credit">Made by Pawan</div>
        </div>
      )}

      {/* GUIDE */}
      {guideOpen && (
        <div className="overlay guide-overlay">
          <div className="guide-card">
            <span className="guide-tag">HOW TO PLAY</span>
            <ul className="guide-list">
              <li>
                <b>Dig the snow mounds.</b> Tap them twice (or swipe across) — a child’s footprints ignite in the snow.
              </li>
              <li>
                <b>Walk the amber trail.</b> Use <b>WASD</b> / arrow keys to walk. Stay on the lit prints — deep snow
                slows her.
              </li>
              <li>
                <b>Or play with one thumb.</b> Tap the snow to walk there, tap a mound to dig it.
              </li>
              <li>
                <b>Reach the cabin.</b> Each arrival gives back one memory. Three memories and the mountain answers.
              </li>
              <li>
                <b>Avoid the glowing crevasses.</b> A fall costs a moment, never a memory. Press <b>R</b> to rise and
                retry.
              </li>
              <li>
                <b>Shortcut or lanterns?</b> The lantern trail is safe; the crevasse shortcut hides a bonus shard.
              </li>
            </ul>
            <button className="guide-close" onClick={closeGuide}>
              GOT IT
            </button>
          </div>
        </div>
      )}

      {/* MISSION — GTA-style checklist, top right */}
      {(ui.state === 'RUN' || ui.state === 'MEMORY' || ui.state === 'ENDING') && (
        <div className="mission-panel" aria-live="polite">
          <div className="mission-title">
            <span className="mission-label">MISSION</span>
            {ui.mission.title}
          </div>
          <div className="mission-steps">
            {ui.mission.steps.map((s, i) => (
              <div key={i} className={`mission-step${s.done ? ' done' : ''}`}>
                <span className="mission-box">{s.done ? '✓' : ''}</span>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
          <div className="mission-mem">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`mem-dot${ui.memories.includes(i) ? ' on' : ''}`}>
                ✦
              </span>
            ))}
            <span className="mission-mem-count">{ui.memories.length} / 3 memories</span>
          </div>
        </div>
      )}

      {/* MEMORY */}
      {ui.state === 'MEMORY' && (
        <div className="overlay memory-overlay">
          <div className="letterbox top" />
          <div className="letterbox bottom" />
          <div className="memory-quote">
            <span className="memory-tag">MEMORY {Math.min(3, ui.memoryIndex + 1)}</span>
            <p>“{ui.quote || MEMORY_LINES[ui.memoryIndex]}”</p>
            <span className="memory-skip">{ui.canSkip ? 'tap to continue' : ''}</span>
          </div>
        </div>
      )}

      {/* FAIL HINT */}
      {ui.hint && ui.state === 'RUN' && (
        <div className="overlay hint-overlay">
          <div className="hint-card">
            <p>the snow keeps pointing the way</p>
            <span>tap to rise</span>
          </div>
        </div>
      )}

      {/* RESULTS */}
      {ui.state === 'RESULTS' && (
        <div className="overlay results-overlay">
          <div className="results-card">
            {ui.endingCard && (
              <div className="ending-card">
                <span className="ending-tag">THE MOUNTAIN REMEMBERS</span>
              </div>
            )}
            {!ui.endingCard && ui.memories.length < 3 && (
              <div className="ending-card">
                <span className="ending-tag chapter-tag">MEMORY {ui.memories.length} OF 3</span>
                <p className="results-next">
                  Not the end — {3 - ui.memories.length} {3 - ui.memories.length === 1 ? 'memory' : 'memories'} still
                  buried in the snow.
                </p>
              </div>
            )}
            <div className="results-memories" aria-label={ui.memories.length + ' memories found'}>
              {[0, 1, 2].map((i) => (
                <span key={i} className={`mem-icon ${ui.memories.includes(i) ? 'found' : ''}`}>
                  {ui.memories.includes(i) ? '✦' : '·'}
                </span>
              ))}
            </div>
            <div className="results-time">{ui.time.toFixed(1)}s</div>
            <div className={`results-delta ${ui.pbDelta !== null && ui.pbDelta < 0 ? 'good' : ''}`}>
              {ui.pbDelta === null
                ? 'First journey'
                : ui.pbDelta < 0
                  ? `${ui.pbDelta.toFixed(1)}s · new best`
                  : `+${ui.pbDelta.toFixed(1)}s vs best`}
            </div>
            {ui.quote && <p className="results-quote">“{ui.quote}”</p>}
            <button className="retry-btn" onClick={() => gameRef.current?.retryRun()}>
              {ui.daily ? 'RETRY ROUTE' : 'RETRY STORY'}
            </button>
            {!ui.daily && dailyUnlocked && (
              <button className="title-btn" onClick={startDaily}>
                TODAY’S ROUTE · {ui.dailyRouteName} · {ui.variantName}
              </button>
            )}
            <div className="results-actions">
              <button className="title-btn" onClick={() => setGuideOpen(true)}>
                how to play
              </button>
              <button className="title-btn" onClick={() => gameRef.current?.toTitle()}>
                title
              </button>
            </div>
            <div className="share-line">{SHARE_LINE}</div>
          </div>
          <div className="credit">Made by Pawan</div>
        </div>
      )}
    </div>
  )
}
