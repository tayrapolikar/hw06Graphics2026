# Computer Graphics - Exercise 6 - Interactive Bowling Game

Group Members:
1. Tayra Polikar
2. Livia Wyler

How to Run:
1. Clone the repository to your local machine
2. Make sure Node.js is installed (`node -v` to check)
3. Install dependencies: `npm install`
4. Start the local web server: `node index.js`
5. Open your browser and go to: http://localhost:8000

Controls:

| Key / Mouse     | Action                                         |
|-----------------|------------------------------------------------|
| `← →` Arrows   | Move ball left/right along the foul line        |
| `↑ ↓` Arrows   | Adjust aim angle (left/right of straight)       |
| `Space` (1st)  | Start the oscillating power meter               |
| `Space` (2nd)  | Lock power and release the ball                 |
| `R`             | Reset pins / start a new game                  |
| `O`             | Toggle orbit camera on/off                     |
| `1`             | Full lane view (default)                       |
| `2`             | Pin close-up                                   |
| `3`             | Ball close-up                                  |
| `4`             | Side view                                      |
| Left-drag       | Orbit / rotate camera                          |
| Scroll          | Zoom in/out                                    |
| Right-drag      | Pan camera                                     |

Features Implemented:

From HW05 (static scene):
1. Full bowling lane (60 × 3.5 units) with maple wood coloring and glossy finish
2. Approach area (15 units, distinct color/shade from lane)
3. Foul line (white stripe across full width at Z=0)
4. Lane board lines (simplified wood plank texture)
5. Approach dots (two rows of 5 dots)
6. Targeting arrows (7 triangle markers at 15 units past foul line)
7. Gutters on both sides (slightly lower than lane surface, full length)
8. Pin deck at far end (distinct raised surface)
9. 10 bowling pins in regulation 1-2-3-4 triangular formation
   - Each pin: flat base, wide body, tapered neck, red stripe, rounded head
   - Cast and receive shadows
10. Bowling ball (pink, glossy, radius 0.45, finger holes visible)
11. Camera orbit controls (toggled with O key), 4 preset positions
12. Responsive resize handler
13. Layered lighting: ambient + hemisphere + directional + pin spotlight
14. Soft shadow maps (PCFSoftShadowMap)
15. UI framework: scorecard panel (10 frames) + controls panel

HW06 interactive additions:
1. Aiming system — move the ball along the foul line with arrow keys; adjust launch angle up to ±12°; pink aim guide line shows planned direction
2. Oscillating power meter — Space starts the sweep, Space again locks it and releases the ball; speed scales from 4 to 28 units/second
3. Ball physics — velocity + delta-time integration each frame; rolling friction; visual spin proportional to speed
4. Gutter detection — ball snaps into the gutter channel and scores 0 pins for that delivery
5. Pin collision — sphere-vs-cylinder distance test; ball loses ~12% speed per hit pin
6. Pin toppling animation — each hit pin rotates 90° around the impact axis over ~0.33 seconds
7. Pin-to-pin propagation — falling pins knock standing neighbours within ~0.95 units
8. 10-frame scoring — correct strike (X), spare (/), and open-frame scoring with bonus rules; running cumulative total shown live in the scorecard
9. Game flow — end-of-roll detection (ball stopped / gutter / pin deck); 1.8-second settle delay before counting pins; automatic frame and roll advancement; pins reset between frames (or after a strike); third ball in the 10th frame when earned
10. New game — R key resets score, pins, and ball at any time; game-over message with final score (and special message for a perfect 300)

Bonus Features:
1. Ball return track (trough + metal rails alongside right gutter)
2. Overhead scoring display screen (above approach area, blue-glow emissive material)
3. 4 camera preset positions (keys 1–4): full lane, pin close-up, ball close-up, side view
4. Side walls and back wall enclosing the lane

Known Issues / Limitations:
1. Finger holes are simulated with flattened spheres, not actual geometry cuts
2. Board lines are simple flat strips — no real texture mapping
3. Pin physics uses a 2D distance check (horizontal plane only); a ball that clips the very top or base of a pin without crossing the centre threshold will not register a hit
4. No sound effects

Sources & Assets:
1. Three.js r128 — 3D rendering library (CDN)
2. Three.js OrbitControls — camera interaction (vendored locally as `OrbitControls.js`)
3. Three.js Documentation — geometry, material, and lighting reference
4. Discover Three.js — shadow setup reference
5. Bowling lane and pin dimensions based on USBC specifications
6. Ten-pin bowling scoring rules — Wikipedia
7. No external image textures used — all materials are procedural (color + shininess)
